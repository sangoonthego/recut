import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { prepareGeneration, readPackageDirectory } from './prepare-generation.mjs';
import { verifyExperimentPackage } from '../ai/src/generation-preparation/experiment-package.ts';
import { preparationScenario } from '../ai/evaluation/generation-preparation-fixtures.ts';
import { runGenerationPreparation } from '../ai/src/generation-preparation/pipeline.ts';
import { createBundleFiles, packKaggle, verifyBundleFiles } from './kaggle-pack.mjs';
import { createZip, crc32, digest, extractZip, readSafeFile, readSafeTree, readZip, within } from './kaggle-archive.mjs';

let sourceRoot, sourceFiles, experimentId, sandbox, runtimeRoot, packed, archiveFiles;
const generated = [];
const fresh = label => {
  const root = mkdtempSync(resolve(realpathSync(tmpdir()), 'recut-p0f-test-' + label + '-')); generated.push(root); return root;
};
const json = (files, key) => JSON.parse(Buffer.from(files[key]).toString('utf8'));
const expected = code => error => error.code === code;
function sourceCopy(label) {
  const parent = fresh(label), copy = resolve(parent, 'source'); cpSync(sourceRoot, copy, { recursive: true, errorOnExist: true }); return copy;
}
function runtimeCopy(label) {
  const parent = fresh(label), copy = resolve(parent, 'runtime-source'); cpSync(runtimeRoot, copy, { recursive: true }); return copy;
}
/** Synthetic payload isolates filesystem/ZIP behavior; it is never the delivered inference runtime. */
function createRuntimeFixture(root) {
  mkdirSync(resolve(root, 'runtime')); mkdirSync(resolve(root, 'kaggle'));
  for (const key of ['run_inference.py', 'verify_bundle.py', 'model_resolver.py'])
    writeFileSync(resolve(root, 'runtime', key), '"""Synthetic packaging test input; no GPU success claim."""\n');
  writeFileSync(resolve(root, 'runtime/requirements.txt'), '# Synthetic packaging test payload\n');
  writeFileSync(resolve(root, 'runtime/runtime-config.json'), '{"format":"synthetic-test-only","gpuRuntimeValidated":false}');
  writeFileSync(resolve(root, 'kaggle/recut_p0f_inference.ipynb'), JSON.stringify({ nbformat: 4, nbformat_minor: 5,
    metadata: {}, cells: [{ cell_type: 'code', source: ['# verify_bundle then run_inference; packaging test only\n'], metadata: {}, outputs: [], execution_count: null }] }));
}
before(async () => {
  const prior = resolve(realpathSync(tmpdir()), 'recut-generation-preparation-gtq4Mb');
  sourceRoot = existsSync(prior) ? prior : (await prepareGeneration()).outputDirectory;
  sourceFiles = readPackageDirectory(sourceRoot); assert.equal((await verifyExperimentPackage(sourceFiles)).valid, true);
  experimentId = json(sourceFiles, 'package-manifest.json').experimentId;
  sandbox = fresh('positive'); runtimeRoot = fresh('runtime'); createRuntimeFixture(runtimeRoot);
  packed = await packKaggle({ sourceRoot, runtimeRoot, exportRoot: sandbox, experimentId }); archiveFiles = readZip(readSafeFile(packed.zipPath));
});
after(() => {
  const temp = realpathSync(tmpdir());
  for (const root of generated) {
    // Remove only a directory created by this test, checked against canonical OS TEMP.
    assert.ok(root !== temp && within(temp, root) && !lstatSync(root).isSymbolicLink());
    assert.ok(within(temp, realpathSync(root))); rmSync(root, { recursive: true, force: true });
  }
});

test('P0F-EXP01 original S07 package verifies and persistent export preserves the exact authoritative inventory', async () => {
  const persistent = readPackageDirectory(packed.experimentDirectory), manifest = json(sourceFiles, 'package-manifest.json');
  assert.equal((await verifyExperimentPackage(persistent)).valid, true);
  assert.equal(Object.keys(persistent).length, Object.keys(manifest.files).length + 1);
  assert.deepEqual(persistent, sourceFiles); assert.equal(packed.experimentId, experimentId);
  assert.equal(packed.experimentDirectory, resolve(sandbox, 'experiments', experimentId));
});
test('P0F-EXP02 identical verified persistent exports and ZIP bytes are reused without replacement', async () => {
  const before = lstatSync(packed.zipPath, { bigint: true }), second = await packKaggle({ exportRoot: sandbox, runtimeRoot, experimentId });
  assert.deepEqual(second, packed); const current = lstatSync(packed.zipPath, { bigint: true });
  assert.equal(current.ino, before.ino); assert.equal(current.mtimeNs, before.mtimeNs);
});
test('P0F-EXP03 different existing experiment bytes are preserved and fail safely', async () => {
  const output = fresh('collision'), destination = resolve(output, 'experiments', experimentId);
  mkdirSync(resolve(output, 'experiments')); cpSync(sourceRoot, destination, { recursive: true });
  const target = resolve(destination, 'assets/model-input.png'); writeFileSync(target, 'existing-user-bytes');
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output }), /KAGGLE_EXPERIMENT_INVALID|KAGGLE_EXPERIMENT_COLLISION/);
  assert.equal(readFileSync(target, 'utf8'), 'existing-user-bytes');
});
test('P0F-EXP04 traversal experiment IDs and unauthorized output roots fail before publication', async () => {
  const output = fresh('traversal');
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output, experimentId: '../escape' }), expected('KAGGLE_EXPERIMENT_ID_INVALID'));
  assert.deepEqual(readdirSync(output), []);
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: resolve(process.cwd(), 'unauthorized-export') }), expected('KAGGLE_EXPORT_ROOT_INVALID'));
  const names = sourceCopy('invalid-name'); writeFileSync(resolve(names, 'invalid name.txt'), 'unsafe');
  await assert.rejects(packKaggle({ sourceRoot: names, runtimeRoot, exportRoot: output }), expected('KAGGLE_PATH_UNSAFE'));
});
test('P0F-EXP05 linked source roots/files and output junction parents cannot escape containment', async () => {
  const root = fresh('links'), sourceLink = resolve(root, 'source-link'); symlinkSync(sourceRoot, sourceLink, 'junction');
  await assert.rejects(packKaggle({ sourceRoot: sourceLink, runtimeRoot, exportRoot: resolve(root, 'out') }), expected('KAGGLE_PATH_UNSAFE'));
  const outside = fresh('link-target'), outputLink = resolve(root, 'output-link'); symlinkSync(outside, outputLink, 'junction');
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: resolve(outputLink, 'export') }), expected('KAGGLE_PATH_UNSAFE'));
  assert.deepEqual(readdirSync(outside), []);
  const copy = sourceCopy('linked-child'); symlinkSync(outside, resolve(copy, 'extra-link'), 'junction');
  assert.throws(() => readSafeTree(copy), expected('KAGGLE_PATH_UNSAFE')); assert.throws(() => readSafeFile(copy), expected('KAGGLE_FILE_UNSAFE'));
});
test('P0F-EXP06 interruption after staging leaves no partial final export and removes only owned staging', async () => {
  const output = fresh('stage-interrupt');
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output,
    hooks: { afterExperimentStage: () => { throw new Error('intentional-stage-interruption'); } } }), /intentional-stage-interruption/);
  assert.deepEqual(readdirSync(resolve(output, 'experiments')), []); assert.equal(existsSync(resolve(output, '.kaggle-pack.lock')), false);
  assert.deepEqual(readPackageDirectory(sourceRoot), sourceFiles);
});
test('P0F-EXP07 interrupted publication never exposes a valid partial package and rolls back owned files', async () => {
  const output = fresh('publish-interrupt'); let observed = 0;
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output, hooks: { afterExperimentFile: ({ key, destination }) => {
    observed++; assert.notEqual(key, 'package-manifest.json'); assert.equal(existsSync(resolve(destination, 'package-manifest.json')), false);
    if (observed === 2) throw new Error('intentional-publish-interruption');
  } } }), /intentional-publish-interruption/);
  assert.equal(observed, 2); assert.deepEqual(readdirSync(resolve(output, 'experiments')), []);
});
test('P0F-EXP08 concurrent directory collisions are not overwritten and exporters hold an exclusive lock', async () => {
  const output = fresh('concurrent-empty'); let collision;
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output, hooks: { afterExperimentStage: ({ destination }) => {
    collision = destination; mkdirSync(destination);
  } } }), error => error.code === 'EEXIST');
  assert.ok(existsSync(collision)); assert.deepEqual(readdirSync(collision), []);
  const locked = fresh('concurrent-lock'); let release, entered;
  const pause = new Promise(resolvePause => { release = resolvePause; }), started = new Promise(resolveStarted => { entered = resolveStarted; });
  const first = packKaggle({ sourceRoot, runtimeRoot, exportRoot: locked, hooks: { afterExperimentStage: async () => { entered(); await pause; } } });
  await started;
  try { await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: locked }), expected('KAGGLE_PACK_BUSY')); }
  finally { release(); }
  assert.equal((await first).experimentId, experimentId);
});
test('P0F-EXP09 a valid S07 package with another source photo cannot inherit the IMAGE MD research-rights confirmation', async () => {
  const input = await preparationScenario(), evidence = json(sourceFiles, 'context/evidence.json');
  evidence.contextSha256 = input.validated.identity.contextSha256;
  evidence.heroSha256 = evidence.packagingReference.assetSha256 = input.foundation.prepared.sourceSha256;
  const packageResult = await runGenerationPreparation({ ...input, contextBytes: Buffer.from(JSON.stringify(input.validated.context)), evidenceBytes: Buffer.from(JSON.stringify(evidence)) });
  assert.equal((await verifyExperimentPackage(packageResult.files)).valid, true);
  const source = fresh('unconfirmed-source'), output = fresh('unconfirmed-output');
  for (const [key, bytes] of Object.entries(packageResult.files)) {
    mkdirSync(dirname(resolve(source, key)), { recursive: true }); writeFileSync(resolve(source, key), bytes);
  }
  await assert.rejects(packKaggle({ sourceRoot: source, runtimeRoot, exportRoot: output }), expected('KAGGLE_RIGHTS_SCOPE_UNCONFIRMED'));
  assert.deepEqual(readdirSync(resolve(output, 'experiments')), []); assert.deepEqual(readdirSync(resolve(output, 'kaggle-bundles')), []);
});

test('P0F-ZIP01 actual persistent archive exists with byte-level SHA and complete portable target layout', () => {
  const bytes = readFileSync(packed.zipPath); assert.equal(bytes.length, packed.zipBytes); assert.equal(digest(bytes), packed.zipSha256);
  assert.equal(packed.zipPath, resolve(sandbox, 'kaggle-bundles', 'recut-p0f-' + experimentId + '.zip'));
  assert.equal(Object.keys(archiveFiles).length, Object.keys(sourceFiles).length + 9);
  assert.equal(packed.fileCount, Object.keys(archiveFiles).length);
  assert.ok(Object.keys(archiveFiles).every(key => key.startsWith('recut-p0f-bundle/')));
  for (const [key, value] of Object.entries(sourceFiles)) assert.deepEqual(archiveFiles['recut-p0f-bundle/experiment/' + key], value);
});
test('P0F-ZIP02 deterministic STORE encoding is independent of input order and has the standard CRC32 result', () => {
  const values = { 'root/b.txt': Buffer.from('second'), 'root/a.txt': Buffer.from('first') };
  assert.deepEqual(createZip(values), createZip(Object.fromEntries(Object.entries(values).reverse())));
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  assert.deepEqual(Object.keys(readZip(createZip(values))), ['root/a.txt', 'root/b.txt']);
});
test('P0F-ZIP03 safe isolated extraction verifies the entire experiment and refuses occupied destinations', async () => {
  const root = fresh('extract'), destination = resolve(root, 'new'), extracted = extractZip(readFileSync(packed.zipPath), destination);
  try {
    const files = readSafeTree(resolve(destination, 'recut-p0f-bundle'));
    assert.equal((await verifyBundleFiles(files)).experimentId, experimentId);
    assert.equal((await verifyExperimentPackage(readPackageDirectory(resolve(destination, 'recut-p0f-bundle/experiment')))).valid, true);
    assert.throws(() => extractZip(readFileSync(packed.zipPath), destination), error => error.code === 'EEXIST');
  } finally { extracted.cleanup(); }
  assert.equal(existsSync(destination), false);
});
test('P0F-ZIP04 corrupted data, truncation, trailing bytes and central/local disagreement fail closed', () => {
  const valid = createZip({ 'root/file.txt': Buffer.from('checksum payload') }), corrupted = Buffer.from(valid);
  corrupted[30 + Buffer.byteLength('root/file.txt')] ^= 1;
  assert.throws(() => readZip(corrupted), expected('KAGGLE_ZIP_CRC_MISMATCH'));
  for (const bytes of [valid.subarray(0, valid.length - 1), Buffer.concat([valid, Buffer.from('extra')])]) assert.throws(() => readZip(bytes));
  const wrongLocal = Buffer.from(valid); wrongLocal.writeUInt32LE(1, 18); assert.throws(() => readZip(wrongLocal));
});
function renamedArchive(original, beforeName, afterName) {
  assert.equal(beforeName.length, afterName.length); const bytes = Buffer.from(original), from = Buffer.from(beforeName), to = Buffer.from(afterName);
  for (let index = bytes.indexOf(from); index !== -1; index = bytes.indexOf(from, index + to.length)) to.copy(bytes, index);
  return bytes;
}
test('P0F-ZIP05 traversal/absolute/backslash/device paths reject before any extraction writes', () => {
  for (const name of ['../escape', '/absolute', 'C:/absolute', 'root\\escape', 'root/../file', 'root/NUL.txt', 'root/trailing.'])
    assert.throws(() => createZip({ [name]: Buffer.from('unsafe') }));
  const valid = createZip({ 'aa/bb.txt': Buffer.from('payload') });
  assert.throws(() => readZip(renamedArchive(valid, 'aa/bb.txt', '../bb.txt')), expected('KAGGLE_ZIP_PATH_UNSAFE'));
  const root = fresh('zip-traversal'); assert.throws(() => extractZip(renamedArchive(valid, 'aa/bb.txt', '../bb.txt'), resolve(root, 'extracted')));
  assert.deepEqual(readdirSync(root), []);
});
test('P0F-ZIP06 case-insensitive duplicates, file/directory conflicts and duplicate central entries reject', () => {
  assert.throws(() => createZip({ 'root/A.txt': Buffer.from('a'), 'root/a.txt': Buffer.from('b') }));
  assert.throws(() => createZip({ root: Buffer.from('a'), 'root/a.txt': Buffer.from('b') }));
  const valid = createZip({ 'root/a.txt': Buffer.from('a'), 'root/b.txt': Buffer.from('b') });
  assert.throws(() => readZip(renamedArchive(valid, 'root/b.txt', 'root/a.txt')), expected('KAGGLE_ZIP_PATH_UNSAFE'));
});
test('P0F-ZIP07 symlink mode, encrypted/compressed/ZIP64 profiles and resource excess are rejected', () => {
  const valid = createZip({ 'root/file.txt': Buffer.from('payload') }), central = valid.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  const link = Buffer.from(valid); link.writeUInt32LE((0o120777 << 16) >>> 0, central + 38); assert.throws(() => readZip(link));
  const encrypted = Buffer.from(valid); encrypted.writeUInt16LE(0x801, central + 8); assert.throws(() => readZip(encrypted));
  const compressed = Buffer.from(valid); compressed.writeUInt16LE(8, central + 10); assert.throws(() => readZip(compressed));
  const zip64 = Buffer.from(valid); zip64.writeUInt32LE(0xffffffff, central + 24); assert.throws(() => readZip(zip64));
  assert.throws(() => createZip({ 'root/oversize': Buffer.alloc(33 * 1024 * 1024) }), expected('KAGGLE_ZIP_SIZE_LIMIT'));
});
test('P0F-ZIP08 missing runtime/notebook/experiment artifacts and repinned incomplete payloads cannot verify', async () => {
  const files = Object.fromEntries(Object.entries(archiveFiles).map(([key, value]) => [key.slice('recut-p0f-bundle/'.length), value]));
  for (const missing of ['runtime/run_inference.py', 'kaggle/recut_p0f_inference.ipynb', 'README.md', 'experiment/assets/model-input.png']) {
    const copy = { ...files }; delete copy[missing]; await assert.rejects(verifyBundleFiles(copy));
    const manifest = json(copy, 'bundle-manifest.json'); delete manifest.files[missing]; copy['bundle-manifest.json'] = Buffer.from(JSON.stringify(manifest));
    await assert.rejects(verifyBundleFiles(copy));
  }
  const payload = Object.fromEntries(Object.entries(files).filter(([key]) => !key.startsWith('experiment/') && key !== 'bundle-manifest.json'));
  delete payload['runtime/run_inference.py']; assert.throws(() => createBundleFiles(sourceFiles, payload, experimentId));
});
test('P0F-ZIP09 runtime checksum, malformed notebook, personal paths and credentials are rejected', async () => {
  const files = Object.fromEntries(Object.entries(archiveFiles).map(([key, value]) => [key.slice('recut-p0f-bundle/'.length), value]));
  const wrongHash = { ...files, 'runtime/run_inference.py': Buffer.from('changed') }; await assert.rejects(verifyBundleFiles(wrongHash), expected('KAGGLE_BUNDLE_HASH_MISMATCH'));
  for (const [key, value, code] of [
    ['kaggle/recut_p0f_inference.ipynb', '{}', 'KAGGLE_NOTEBOOK_INVALID'],
    ['runtime/run_inference.py', 'SOURCE = "C:/Users/Developer/private"', 'KAGGLE_DEVELOPER_PATH_FORBIDDEN'],
    ['runtime/run_inference.py', 'KEY = "sk-' + 'A'.repeat(28) + '"', 'KAGGLE_CREDENTIAL_FORBIDDEN'],
  ]) {
    const runtime = runtimeCopy('unsafe-runtime'); writeFileSync(resolve(runtime, key), value);
    await assert.rejects(packKaggle({ sourceRoot, runtimeRoot: runtime, exportRoot: fresh('unsafe-out') }), expected(code));
  }
  const cli = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/kaggle-pack.mjs', '--unsupported'], { encoding: 'utf8', timeout: 30000 });
  assert.equal(cli.status, 2); assert.match(cli.stdout, /KAGGLE_CLI_ARGUMENT_INVALID/);
});
test('P0F-ZIP10 ZIP interruption and concurrent occupied-file collisions preserve existing output', async () => {
  const output = fresh('zip-interrupt');
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: output, hooks: { beforeZipPublish: () => { throw new Error('intentional-zip-interruption'); } } }), /intentional-zip-interruption/);
  assert.deepEqual(readdirSync(resolve(output, 'kaggle-bundles')), []);
  assert.equal((await verifyExperimentPackage(readPackageDirectory(resolve(output, 'experiments', experimentId)))).valid, true);
  const collisionRoot = fresh('zip-collision'); let collision;
  await assert.rejects(packKaggle({ sourceRoot, runtimeRoot, exportRoot: collisionRoot, hooks: { beforeZipPublish: ({ zipPath }) => {
    collision = zipPath; writeFileSync(zipPath, 'concurrent-user-archive', { flag: 'wx' });
  } } }), expected('KAGGLE_ZIP_COLLISION'));
  assert.equal(readFileSync(collision, 'utf8'), 'concurrent-user-archive');
  assert.deepEqual(readdirSync(resolve(collisionRoot, 'kaggle-bundles')), ['recut-p0f-' + experimentId + '.zip']);
});
