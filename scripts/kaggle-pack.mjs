import { closeSync, constants, fstatSync, linkSync, lstatSync, mkdtempSync, openSync, readdirSync,
  realpathSync, rmdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareGeneration, readPackageDirectory } from './prepare-generation.mjs';
import { verifyExperimentPackage } from '../ai/src/generation-preparation/experiment-package.ts';
import { bundleReadme, kaggleSetup } from './kaggle-docs.mjs';
import { absent, assertSafeAncestors, cleanupOwned, createZip, digest, ensureSafeDirectory, extractZip,
  KagglePackError, ownedDirectory, ownedFile, readSafeFile, readSafeTree, safeRelativePath, within } from './kaggle-archive.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_EXPORT = resolve(REPO_ROOT, 'ai/export'), DEFAULT_RUNTIME = resolve(REPO_ROOT, 'ai/kaggle-runtime');
const ID = /^research-[a-f0-9]{24}$/;
const RESEARCH_PRODUCT = 'golden-serum-product-v1';
const RESEARCH_PHOTO = '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc';
const RUNTIME_FILES = ['runtime/run_inference.py', 'runtime/verify_bundle.py', 'runtime/model_resolver.py',
  'runtime/requirements.txt', 'runtime/runtime-config.json', 'kaggle/recut_p0f_inference.ipynb'];
const PAYLOAD_FILES = [...RUNTIME_FILES, 'README.md', 'kaggle/KAGGLE_SETUP.md'];
const fail = code => { throw new KagglePackError(code); };
const jsonBytes = value => Buffer.from(JSON.stringify(value));
const sameFiles = (first, second) => {
  const keys = Object.keys(first).sort();
  return JSON.stringify(keys) === JSON.stringify(Object.keys(second).sort()) && keys.every(key => Buffer.from(first[key]).equals(Buffer.from(second[key])));
};
const identity = files => {
  try {
    const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString('utf8'));
    if (!ID.test(manifest.experimentId)) fail('KAGGLE_EXPERIMENT_ID_INVALID'); return manifest.experimentId;
  } catch (error) { if (error instanceof KagglePackError) throw error; fail('KAGGLE_EXPERIMENT_INVALID'); }
};
async function verifiedSource(root) {
  const snapshot = readSafeTree(root), existingReader = readPackageDirectory(root);
  if (!sameFiles(snapshot, existingReader)) fail('KAGGLE_SOURCE_CHANGED');
  if (!(await verifyExperimentPackage(snapshot)).valid) fail('KAGGLE_EXPERIMENT_INVALID');
  return { files: snapshot, experimentId: identity(snapshot), root };
}
function assertResearchScenario(files) {
  try {
    const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString('utf8'));
    const shots = JSON.parse(Buffer.from(files['planning/shot-manifest.json']).toString('utf8'));
    if (manifest.context.productId !== RESEARCH_PRODUCT || manifest.inputHashes.source !== RESEARCH_PHOTO
      || digest(files[shots.assets.source.path]) !== RESEARCH_PHOTO) fail('KAGGLE_RIGHTS_SCOPE_UNCONFIRMED');
  } catch (error) { if (error instanceof KagglePackError) throw error; fail('KAGGLE_RIGHTS_SCOPE_UNCONFIRMED'); }
}
function assertExportRoot(root) {
  const absolute = resolve(root), temp = realpathSync(tmpdir());
  if (absolute !== DEFAULT_EXPORT && (!within(temp, absolute) || absolute === temp)) fail('KAGGLE_EXPORT_ROOT_INVALID');
  return ensureSafeDirectory(absolute);
}
async function findSource(options, experiments) {
  if (options.sourceRoot) return verifiedSource(options.sourceRoot);
  if (options.experimentId && !absent(resolve(experiments, options.experimentId)))
    return verifiedSource(resolve(experiments, options.experimentId));
  if (!options.experimentId) {
    const existing = [];
    for (const name of readdirSync(experiments).sort().filter(name => ID.test(name))) {
      // An invalid persistent experiment is a collision, never a reason to overwrite/regenerate.
      existing.push(await verifiedSource(resolve(experiments, name)));
    }
    if (existing.length > 1) fail('KAGGLE_EXPERIMENT_AMBIGUOUS');
    if (existing.length === 1) return existing[0];
  }
  const temp = realpathSync(tmpdir()), preferred = 'recut-generation-preparation-gtq4Mb';
  const names = readdirSync(temp).filter(name => /^recut-generation-preparation-[A-Za-z0-9_-]+$/.test(name))
    .sort((a, b) => a === preferred ? -1 : b === preferred ? 1 : a < b ? -1 : a > b ? 1 : 0);
  for (const name of names) {
    try {
      const source = await verifiedSource(resolve(temp, name));
      if (!options.experimentId || source.experimentId === options.experimentId) return source;
    } catch { /* A historical TEMP package may be incomplete; it is never changed. */ }
  }
  const regenerated = await prepareGeneration({ fixture: 'serum-enriched-v2', shot: 'research-hero-01' });
  return verifiedSource(regenerated.outputDirectory);
}

function validateRuntimePayload(files) {
  for (const key of PAYLOAD_FILES) if (!files[key]?.length) fail('KAGGLE_RUNTIME_FILE_MISSING');
  if (Object.keys(files).some(key => !key.startsWith('experiment/') && key !== 'bundle-manifest.json' && !PAYLOAD_FILES.includes(key))) fail('KAGGLE_RUNTIME_FILE_UNEXPECTED');
  let notebook, config;
  try { notebook = JSON.parse(files['kaggle/recut_p0f_inference.ipynb'].toString('utf8')); config = JSON.parse(files['runtime/runtime-config.json'].toString('utf8')); }
  catch { fail('KAGGLE_RUNTIME_JSON_INVALID'); }
  if (!config || typeof config !== 'object' || Array.isArray(config) || notebook.nbformat !== 4 || !Array.isArray(notebook.cells)
    || notebook.cells.length === 0 || notebook.cells.some(cell => !['code', 'markdown', 'raw'].includes(cell.cell_type)
      || !(typeof cell.source === 'string' || Array.isArray(cell.source) && cell.source.every(line => typeof line === 'string')))) fail('KAGGLE_NOTEBOOK_INVALID');
  const notebookText = notebook.cells.map(cell => Array.isArray(cell.source) ? cell.source.join('') : cell.source).join('\n');
  if (!notebookText.includes('verify_bundle') || !notebookText.includes('run_inference')) fail('KAGGLE_NOTEBOOK_INVALID');
  for (const [key, bytes] of Object.entries(files)) {
    if (!key.startsWith('runtime/') && !key.startsWith('kaggle/') && key !== 'README.md') continue;
    const value = bytes.toString('utf8');
    if (/[A-Za-z]:[\\/](?:Users|saves)[\\/]|\/Users\/[^/]+\/|\/home\/[^/]+\//.test(value)) fail('KAGGLE_DEVELOPER_PATH_FORBIDDEN');
    if (/\b(?:sk-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,})\b|(?:api_key|access_token|authorization)\s*[:=]\s*["'][A-Za-z0-9_-]{16,}["']/i.test(value)) fail('KAGGLE_CREDENTIAL_FORBIDDEN');
  }
}
function runtimePayload(root) {
  assertSafeAncestors(root); const canonical = realpathSync(root), files = {};
  for (const key of RUNTIME_FILES) {
    const path = resolve(root, key); assertSafeAncestors(path);
    if (!within(canonical, realpathSync(path))) fail('KAGGLE_PATH_UNSAFE'); files[key] = readSafeFile(path);
  }
  files['README.md'] = Buffer.from(bundleReadme); files['kaggle/KAGGLE_SETUP.md'] = Buffer.from(kaggleSetup);
  validateRuntimePayload(files); return files;
}

/** Exclusive directory reservation + manifest-last commit avoids rename-over-empty-directory races. */
async function persistExperiment(source, experiments, hooks) {
  const destination = resolve(experiments, source.experimentId);
  if (!absent(destination)) {
    const existing = await verifiedSource(destination);
    if (!sameFiles(existing.files, source.files)) fail('KAGGLE_EXPERIMENT_COLLISION'); return destination;
  }
  const stagingOwned = [], publishedOwned = [], stage = resolve(experiments, '.stage-' + randomUUID());
  let complete = false;
  try {
    ownedDirectory(stage, stagingOwned);
    // Stage all bytes and verify before exposing any final experiment path.
    for (const key of Object.keys(source.files).sort()) writeNewTreeFile(stage, key, source.files[key], stagingOwned);
    if (!sameFiles((await verifiedSource(stage)).files, source.files)) fail('KAGGLE_SOURCE_CHANGED');
    await hooks?.afterExperimentStage?.({ stage, destination });
    assertSafeAncestors(experiments); ownedDirectory(destination, publishedOwned);
    const order = Object.keys(source.files).sort().filter(key => key !== 'package-manifest.json'); order.push('package-manifest.json');
    for (const key of order) {
      const target = treeTarget(destination, key, publishedOwned); assertSafeAncestors(dirname(target));
      // link is atomic and refuses every occupied target; staging lives on the same filesystem.
      linkSync(resolve(stage, key), target);
      publishedOwned.push({ path: target, info: lstatSync(target, { bigint: true }), directory: false, hash: digest(source.files[key]) });
      await hooks?.afterExperimentFile?.({ key, destination });
    }
    if (!sameFiles((await verifiedSource(destination)).files, source.files)) fail('KAGGLE_EXPORT_VERIFY_FAILED');
    complete = true; return destination;
  } finally { if (!complete) cleanupOwned(publishedOwned); cleanupOwned(stagingOwned); }
}
function treeTarget(root, key, owned) {
  if (!safeRelativePath(key)) fail('KAGGLE_PATH_UNSAFE');
  const path = resolve(root, key); if (!within(root, path)) fail('KAGGLE_PATH_UNSAFE');
  let current = root;
  for (const part of key.split('/').slice(0, -1)) {
    current = resolve(current, part);
    if (absent(current)) ownedDirectory(current, owned);
    else { assertSafeAncestors(current); if (!lstatSync(current).isDirectory()) fail('KAGGLE_PATH_UNSAFE'); }
  }
  return path;
}
function writeNewTreeFile(root, key, bytes, owned) { ownedFile(treeTarget(root, key, owned), bytes, owned); }

export function createBundleFiles(experimentFiles, payload, experimentId) {
  assertResearchScenario(experimentFiles);
  const files = {};
  for (const [key, value] of Object.entries(experimentFiles)) {
    if (!safeRelativePath(key)) fail('KAGGLE_PATH_UNSAFE'); files['experiment/' + key] = Buffer.from(value);
  }
  for (const [key, value] of Object.entries(payload)) {
    if (!safeRelativePath(key) || key.startsWith('experiment/') || key === 'bundle-manifest.json') fail('KAGGLE_PATH_UNSAFE'); files[key] = Buffer.from(value);
  }
  validateRuntimePayload(files);
  const inventory = Object.fromEntries(Object.keys(files).sort().map(key => [key, { bytes: files[key].length, sha256: digest(files[key]) }]));
  files['bundle-manifest.json'] = jsonBytes({ format: 'recut-kaggle-bundle-v1', experimentId, files: inventory,
    rights: { researchScenarioUseConfirmed: true, scope: 'user-confirmed IMAGE MD research scenario only; no general redistribution licence',
      productId: RESEARCH_PRODUCT, sourceImageSha256: RESEARCH_PHOTO },
    runtimeConfigHash: digest(files['runtime/runtime-config.json']), tools: { archive: 'recut-store-zip-v1' },
    readiness: { localIntegrity: 'VERIFIED', gpuRuntimeValidated: false, videoGenerated: false } });
  return files;
}
export async function verifyBundleFiles(files) {
  try {
    const manifest = JSON.parse(Buffer.from(files['bundle-manifest.json']).toString('utf8'));
    if (manifest.format !== 'recut-kaggle-bundle-v1' || !ID.test(manifest.experimentId)
      || manifest.rights?.researchScenarioUseConfirmed !== true
      || manifest.rights?.scope !== 'user-confirmed IMAGE MD research scenario only; no general redistribution licence') fail('KAGGLE_BUNDLE_MANIFEST_INVALID');
    const actual = Object.keys(files).filter(key => key !== 'bundle-manifest.json').sort(), declared = Object.keys(manifest.files).sort();
    if (JSON.stringify(actual) !== JSON.stringify(declared)) fail('KAGGLE_BUNDLE_INVENTORY_MISMATCH');
    for (const key of actual) if (!safeRelativePath(key) || manifest.files[key].sha256 !== digest(files[key]) || manifest.files[key].bytes !== files[key].length)
      fail('KAGGLE_BUNDLE_HASH_MISMATCH');
    validateRuntimePayload(files);
    if (manifest.runtimeConfigHash !== digest(files['runtime/runtime-config.json']) || manifest.readiness?.localIntegrity !== 'VERIFIED' || manifest.readiness?.gpuRuntimeValidated !== false
      || manifest.readiness?.videoGenerated !== false) fail('KAGGLE_BUNDLE_MANIFEST_INVALID');
    const experiment = Object.fromEntries(actual.filter(key => key.startsWith('experiment/')).map(key => [key.slice(11), files[key]]));
    if (identity(experiment) !== manifest.experimentId || !(await verifyExperimentPackage(experiment)).valid) fail('KAGGLE_EXPERIMENT_INVALID');
    assertResearchScenario(experiment);
    if (manifest.rights.productId !== RESEARCH_PRODUCT || manifest.rights.sourceImageSha256 !== RESEARCH_PHOTO) fail('KAGGLE_RIGHTS_SCOPE_UNCONFIRMED');
    return manifest;
  } catch (error) { if (error instanceof KagglePackError) throw error; throw new KagglePackError('KAGGLE_BUNDLE_INVALID'); }
}

async function verifyArchive(bytes) {
  const temp = realpathSync(tmpdir()), parent = mkdtempSync(resolve(temp, 'recut-kaggle-verify-'));
  let extracted;
  try {
    extracted = extractZip(bytes, resolve(parent, 'extracted'));
    const prefix = 'recut-p0f-bundle/', actual = readSafeTree(resolve(parent, 'extracted'));
    if (Object.keys(actual).some(key => !key.startsWith(prefix))) fail('KAGGLE_ZIP_ROOT_INVALID');
    const files = Object.fromEntries(Object.entries(actual).map(([key, value]) => [key.slice(prefix.length), value]));
    await verifyBundleFiles(files);
    const experiment = await verifiedSource(resolve(parent, 'extracted/recut-p0f-bundle/experiment'));
    return { files, experimentId: experiment.experimentId };
  } finally {
    extracted?.cleanup(); assertSafeAncestors(parent);
    if (!within(temp, parent) || parent === temp) fail('KAGGLE_PATH_UNSAFE'); rmdirSync(parent);
  }
}

export async function packKaggle(options = {}) {
  if (options.experimentId !== undefined && !ID.test(options.experimentId)) fail('KAGGLE_EXPERIMENT_ID_INVALID');
  const exportRoot = assertExportRoot(options.exportRoot ?? DEFAULT_EXPORT), lock = resolve(exportRoot, '.kaggle-pack.lock'), lockOwned = [];
  let lockFd;
  try {
    try { lockFd = openSync(lock, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600); }
    catch (error) { if (error.code === 'EEXIST') fail('KAGGLE_PACK_BUSY'); throw error; }
    lockOwned.push({ path: lock, info: fstatSync(lockFd, { bigint: true }), directory: false, hash: digest(Buffer.alloc(0)) });
    const experiments = ensureSafeDirectory(resolve(exportRoot, 'experiments')), bundles = ensureSafeDirectory(resolve(exportRoot, 'kaggle-bundles'));
    const source = await findSource(options, experiments);
    if (options.experimentId && options.experimentId !== source.experimentId) fail('KAGGLE_EXPERIMENT_ID_MISMATCH');
    assertResearchScenario(source.files);
    const payload = runtimePayload(options.runtimeRoot ?? DEFAULT_RUNTIME);
    const experimentDirectory = await persistExperiment(source, experiments, options.hooks);
    const files = createBundleFiles(source.files, payload, source.experimentId); await verifyBundleFiles(files);
    const zipBytes = createZip(Object.fromEntries(Object.entries(files).map(([key, value]) => ['recut-p0f-bundle/' + key, value])));
    const extracted = await verifyArchive(zipBytes);
    if (!sameFiles(extracted.files, files)) fail('KAGGLE_ZIP_VERIFY_FAILED');
    const zipPath = resolve(bundles, 'recut-p0f-' + source.experimentId + '.zip'), stagedOwned = [];
    try {
      const stage = resolve(bundles, '.zip-' + randomUUID() + '.stage'); ownedFile(stage, zipBytes, stagedOwned);
      await options.hooks?.beforeZipPublish?.({ stage, zipPath }); assertSafeAncestors(bundles);
      if (!absent(zipPath)) { if (!readSafeFile(zipPath).equals(zipBytes)) fail('KAGGLE_ZIP_COLLISION'); }
      else {
        try { linkSync(stage, zipPath); }
        catch (error) {
          if (error.code !== 'EEXIST' || !readSafeFile(zipPath).equals(zipBytes)) fail('KAGGLE_ZIP_COLLISION');
        }
      }
      if (!readSafeFile(zipPath).equals(zipBytes)) fail('KAGGLE_ZIP_VERIFY_FAILED');
      return { experimentDirectory, zipPath, zipBytes: zipBytes.length, zipSha256: digest(zipBytes), fileCount: Object.keys(files).length, experimentId: source.experimentId };
    } finally { cleanupOwned(stagedOwned); }
  } finally { if (lockFd !== undefined) closeSync(lockFd); cleanupOwned(lockOwned); }
}

export async function runKagglePackCli(args) {
  try {
    if (args.length !== 0 && (args.length !== 2 || args[0] !== '--experiment')) fail('KAGGLE_CLI_ARGUMENT_INVALID');
    console.log(JSON.stringify(await packKaggle(args.length ? { experimentId: args[1] } : {}))); return 0;
  } catch (error) { console.log(JSON.stringify({ error: error instanceof KagglePackError ? error.code : 'KAGGLE_PACK_FAILED' })); return 2; }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await runKagglePackCli(process.argv.slice(2));
