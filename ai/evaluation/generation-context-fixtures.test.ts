import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { validateContract } from '../../contracts/runtime';
import { inspectGenerationContext } from '../../contracts/generation-context';
import { buildGoldenContext, GOLDEN_PRODUCT_INPUT } from './build-golden-serum-fixture';
import { decodeFixturePng, GOLDEN_FIXTURE_ROOT, GoldenPackageError, verifyGoldenPackage } from './generation-context-package';

const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
const loadContext = () => JSON.parse(readFileSync(join(GOLDEN_FIXTURE_ROOT, 'generation-context.json'), 'utf8')) as Awaited<ReturnType<typeof buildGoldenContext>>;
const loadManifest = (root = GOLDEN_FIXTURE_ROOT) => JSON.parse(readFileSync(join(root, 'package-manifest.json'), 'utf8'));
const heroPath = 'assets/product-hero.png';
function temporaryPackage(t: TestContext): string {
  const parent = realpathSync(tmpdir());
  const root = mkdtempSync(join(parent, 'recut-golden-fixture-'));
  cpSync(GOLDEN_FIXTURE_ROOT, root, { recursive: true });
  t.after(() => {
    assert.equal(dirname(root), parent);
    assert.ok(basename(root).startsWith('recut-golden-fixture-'));
    assert.equal(realpathSync(root), root);
    rmSync(root, { recursive: true, force: true });
  });
  return root;
}
function rewriteContext(root: string, mutate: (context: ReturnType<typeof loadContext>) => void) {
  const value = JSON.parse(readFileSync(join(root, 'generation-context.json'), 'utf8'));
  mutate(value);
  const bytes = Buffer.from(JSON.stringify(value));
  writeFileSync(join(root, 'generation-context.json'), bytes);
  const manifest = loadManifest(root);
  manifest.context.sha256 = sha(bytes); manifest.context.bytes = bytes.length;
  writeFileSync(join(root, 'package-manifest.json'), JSON.stringify(manifest));
}
function failure(root: string, code: string, contractCode?: string) {
  assert.throws(() => verifyGoldenPackage(root), (error: unknown) => error instanceof GoldenPackageError
    && error.code === code && (!contractCode || error.contractCodes.includes(contractCode)));
}
function replaceAsset(root: string, bytes: Buffer) {
  writeFileSync(join(root, heroPath), bytes);
  rewriteContext(root, context => { context.assets[0].sha256 = sha(bytes); });
  const manifest = loadManifest(root); manifest.assets[0].sha256 = sha(bytes); manifest.assets[0].bytes = bytes.length;
  writeFileSync(join(root, 'package-manifest.json'), JSON.stringify(manifest));
}

test('GC-FIX-P01 — canonical schema validity', () => {
  assert.doesNotThrow(() => validateContract('GenerationContextV1', loadContext()));
});
test('GC-FIX-P02 — semantic readiness preserves execution deferrals', () => {
  const actual = inspectGenerationContext(loadContext());
  assert.equal(actual.schemaValid, true); assert.equal(actual.semanticValid, true);
  assert.equal(actual.contractReady, true); assert.equal(actual.executionReady, false);
  assert.deepEqual(actual.issues, []);
  assert.ok(actual.deferredChecks.includes('asset-bytes-and-resolution'));
  assert.equal(verifyGoldenPackage().executionReady, false);
});
test('GC-FIX-P03 — explicitly simulated research source and provenance', () => {
  const value = loadContext(), manifest = loadManifest();
  assert.deepEqual(value.source, { kind: 'research-fixture', approvalBasis: 'fixture-simulation', fixtureId: 'serum-minimal', fixtureVersion: 1 });
  assert.equal(manifest.researchOnly, true);
  assert.equal(manifest.provenance.sourceKind, 'user-supplied-product-photo');
  assert.equal(manifest.provenance.assetSynthetic, false); assert.equal(manifest.provenance.externalRightsVerified, false);
  assert.equal(value.profile.facts.name, 'IMAGE MD restoring power-C serum');
  assert.deepEqual(value.profile.facts.benefits, []);
  for (const artifact of [value.profile, value.selectedAngle, value.approvedScript]) {
    assert.equal(artifact.provenance.provider, 'deterministic-local'); assert.equal(artifact.provenance.simulated, true);
  }
});
test('GC-FIX-P04 — actual source-input and identity digests, not placeholders', () => {
  const c = loadContext(), angle = c.selectedAngle, script = c.approvedScript;
  assert.equal(c.profile.productId, c.productId); assert.equal(angle.profileId, c.profile.id); assert.equal(angle.setupId, c.setup.id);
  assert.equal(c.profile.provenance.inputDigest, sha(JSON.stringify(GOLDEN_PRODUCT_INPUT)));
  assert.equal(angle.provenance.inputDigest, sha(JSON.stringify({ taskId: angle.generationId, projectId: c.projectId,
    profile: { id: c.profile.id, version: c.profile.version, facts: c.profile.facts }, setup: c.setup })));
  assert.equal(script.provenance.inputDigest, sha(JSON.stringify({ schemaVersion: 'control-script-v1', taskId: script.jobId,
    projectId: c.projectId, profile: c.profile, setup: c.setup, angle })));
  assert.equal(script.context.contextDigest, sha(JSON.stringify(['control-script-v1', c.projectId,
    c.profile.id, c.profile.version, c.setup.id, c.setup.version, angle.id, angle.batch, angle.generationId])));
});
test('GC-FIX-P05 — actual deterministic storyboard covers fifteen seconds', () => {
  const scenes = loadContext().approvedScript.content.scenes;
  assert.equal(scenes.length, 6); assert.equal(scenes[0].startSeconds, 0); assert.equal(scenes.at(-1)?.endSeconds, 15);
  scenes.forEach((scene, index) => {
    assert.equal(scene.order, index); assert.ok(scene.endSeconds > scene.startSeconds);
    if (index) assert.equal(scene.startSeconds, scenes[index - 1].endSeconds);
  });
  assert.ok(scenes.some(scene => scene.isCTA && scene.voiceOver === 'Tìm hiểu sản phẩm'));
});
test('GC-FIX-P06 — portable required hero reference and actual PNG decode', () => {
  const c = loadContext(); assert.equal(c.assets.length, 1);
  assert.equal(c.assets[0].role, 'hero'); assert.equal(c.assets[0].required, true);
  assert.deepEqual(c.assets[0].reference, { kind: 'package-relative', path: heroPath });
  const decoded = decodeFixturePng(readFileSync(join(GOLDEN_FIXTURE_ROOT, heroPath)));
  assert.equal(decoded.width, 2000); assert.equal(decoded.height, 2000);
  assert.equal(decoded.alpha.min, 0); assert.equal(decoded.alpha.max, 255); assert.equal(decoded.alpha.transparentPixels, 3396545);
  assert.equal(decoded.rgbaSha256, '5fe8ebbd07514b55d1d3d759daa6d170c16d8d5c09960519b819f9f8ff166640');
});
test('GC-FIX-P07 — asset SHA-256 matches actual bytes and both declarations', () => {
  const bytes = readFileSync(join(GOLDEN_FIXTURE_ROOT, heroPath));
  assert.equal(bytes.length, 1555273);
  assert.equal(sha(bytes), '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc');
  assert.equal(sha(bytes), loadContext().assets[0].sha256);
  assert.equal(sha(bytes), loadManifest().assets[0].sha256); assert.equal(verifyGoldenPackage().assets[0].sha256, sha(bytes));
});
test('GC-FIX-P08 — context hash is exact bytes and newline-independent checkout is deliberate', () => {
  const bytes = readFileSync(join(GOLDEN_FIXTURE_ROOT, 'generation-context.json'));
  assert.equal(sha(bytes), loadManifest().context.sha256); assert.equal(bytes.length, loadManifest().context.bytes);
  assert.equal(bytes.includes(10), false); assert.equal(bytes.includes(13), false); assert.notEqual(bytes[0], 0xef);
});
test('GC-FIX-P09 — frozen object and package files are not mutated', () => {
  const value = loadContext(); const before = JSON.stringify(value);
  const freeze = (node: object) => { Object.values(node).filter(v => v && typeof v === 'object').forEach(freeze); Object.freeze(node); };
  freeze(value); const files = ['generation-context.json', 'package-manifest.json', heroPath];
  const hashes = files.map(path => sha(readFileSync(join(GOLDEN_FIXTURE_ROOT, path))));
  inspectGenerationContext(value); verifyGoldenPackage();
  assert.equal(JSON.stringify(value), before);
  assert.deepEqual(files.map(path => sha(readFileSync(join(GOLDEN_FIXTURE_ROOT, path)))), hashes);
});
test('GC-FIX-P10 — repeated verification and deterministic context reconstruction agree', async () => {
  const first = verifyGoldenPackage(); assert.deepEqual(verifyGoldenPackage(), first);
  const generated = await buildGoldenContext(first.assets[0].sha256);
  assert.deepEqual(generated, await buildGoldenContext(first.assets[0].sha256));
  assert.deepEqual(generated, loadContext());
  assert.equal(sha(JSON.stringify(generated)), first.contextSha256);
});
test('GC-FIX-P11 — offline with network entry points forbidden and no backend imports', async t => {
  const forbidden = () => { throw new Error('Unexpected network call in Golden Fixture'); };
  const mocks = [t.mock.method(globalThis, 'fetch', forbidden), t.mock.method(http, 'request', forbidden),
    t.mock.method(https, 'request', forbidden), t.mock.method(net, 'connect', forbidden), t.mock.method(net, 'createConnection', forbidden)];
  const checked = verifyGoldenPackage(); await buildGoldenContext(checked.assets[0].sha256);
  mocks.forEach(mock => assert.equal(mock.mock.callCount(), 0));
  for (const file of ['generation-context-package.ts', 'build-golden-serum-fixture.ts']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.doesNotMatch(text, /from\s+['"][^'"]*(?:server\/|pg['"]|providers\/[^d])|process\.env/);
  }
});
test('GC-FIX-P12 — optional canonical fields and empty claims remain supported', () => {
  const value = loadContext(); assert.deepEqual(value.profile.facts.claims, []); assert.deepEqual(value.profile.facts.ingredients, []);
  assert.ok(value.profile.facts.missingFields.includes('claims')); assert.ok(value.profile.facts.missingFields.includes('ingredients'));
  value.setup.voiceConfig = { fixtureOnlyOption: 'neutral' };
  value.approvedScript.content.scenes[0].cameraDirection = 'Static approved-looking fixture camera';
  assert.doesNotThrow(() => validateContract('GenerationContextV1', value));
  assert.equal(inspectGenerationContext(value).contractReady, true);
});

test('GC-FIX-N01 — unsupported contract version', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { value.schemaVersion = 'generation-context-v2' as typeof value.schemaVersion; });
  failure(root, 'GF_CONTEXT_SCHEMA_INVALID');
});
test('GC-FIX-N02 — conflicting source and production promotion', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { (value.source as Record<string, unknown>).kind = 'backend-approved'; });
  failure(root, 'GF_CONTEXT_SCHEMA_INVALID');
  const promoted = temporaryPackage(t); rewriteContext(promoted, value => {
    (value as unknown as Record<string, unknown>).source = { kind: 'backend-approved', approvalBasis: 'backend-confirmation' };
  });
  failure(promoted, 'GF_SOURCE_INVALID');
});
test('GC-FIX-N03 — missing required context', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { delete (value as Partial<typeof value>).profile; });
  failure(root, 'GF_CONTEXT_SCHEMA_INVALID');
});
test('GC-FIX-N04 — relationship mismatch', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { value.profile.productId = 'wrong-product'; });
  failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_RELATIONSHIP_MISMATCH');
});
test('GC-FIX-N05 — invalid selected angle', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { (value.selectedAngle as { status: string }).status = 'candidate'; });
  failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_NOT_APPROVED');
});
test('GC-FIX-N06 — draft unconfirmed Script', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => {
    (value.approvedScript as { status: string }).status = 'draft'; delete (value.approvedScript as Partial<typeof value.approvedScript>).confirmedAt;
  });
  failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_NOT_APPROVED');
});
test('GC-FIX-N07 — timeline gap and overlap', t => {
  for (const delta of [0.1, -0.1]) {
    const root = temporaryPackage(t); rewriteContext(root, value => { value.approvedScript.content.scenes[1].startSeconds += delta; });
    failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_TIMELINE_INVALID');
  }
});
test('GC-FIX-N08 — final duration mismatch', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { value.approvedScript.content.scenes.at(-1)!.endSeconds = 16; });
  failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_TIMELINE_INVALID');
});
test('GC-FIX-N09 — absolute/traversal references', t => {
  for (const path of ['C:/private.png', '../private.png', '/tmp/private.png']) {
    const root = temporaryPackage(t); rewriteContext(root, value => { value.assets[0].reference.path = path; });
    failure(root, 'GF_CONTEXT_SCHEMA_INVALID');
  }
});
test('GC-FIX-N10 — missing hero file in temporary copy', t => {
  const root = temporaryPackage(t); rmSync(join(root, heroPath)); failure(root, 'GF_ASSET_MISSING');
});
test('GC-FIX-N11 — altered asset bytes', t => {
  const root = temporaryPackage(t); const path = join(root, heroPath);
  writeFileSync(path, Buffer.concat([readFileSync(path), Buffer.from([0])])); failure(root, 'GF_ASSET_HASH_MISMATCH');
});
test('GC-FIX-N12 — altered exact context bytes', t => {
  const root = temporaryPackage(t); const path = join(root, 'generation-context.json');
  writeFileSync(path, Buffer.concat([readFileSync(path), Buffer.from(' ')])); failure(root, 'GF_CONTEXT_HASH_MISMATCH');
});
test('GC-FIX-N13 — invalid PNG signature and CRC even after expected hashes are updated', t => {
  const root = temporaryPackage(t); replaceAsset(root, Buffer.from('not a PNG')); failure(root, 'GF_MEDIA_INVALID');
  const corrupt = temporaryPackage(t), bytes = readFileSync(join(corrupt, heroPath));
  bytes[29] ^= 1; replaceAsset(corrupt, bytes); failure(corrupt, 'GF_MEDIA_INVALID');
});
test('GC-FIX-N14 — missing fixture identity and package provenance', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { delete (value.source as Partial<typeof value.source>).fixtureId; });
  failure(root, 'GF_CONTEXT_SCHEMA_INVALID');
  const metadata = temporaryPackage(t), manifest = loadManifest(metadata); delete manifest.provenance;
  writeFileSync(join(metadata, 'package-manifest.json'), JSON.stringify(manifest)); failure(metadata, 'GF_PROVENANCE_MISSING');
});
test('GC-FIX-N15 — actual existing unsafe-copy guard', t => {
  const root = temporaryPackage(t); rewriteContext(root, value => { value.approvedScript.content.scenes[0].voiceOver = '100%'; });
  failure(root, 'GF_CONTEXT_SEMANTIC_INVALID', 'GC_SCRIPT_CONTENT_INVALID');
});
