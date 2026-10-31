import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, resolve } from 'node:path';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import sharp from 'sharp';
import { sha256, validateGenerationContext } from '../src/local-foundation/context';
import { runLocalFoundation } from '../src/local-foundation/pipeline';
import { createPackageAssetResolver } from '../src/local-foundation/package-asset-resolver';
import { LocalFoundationError, type ProductResearchEvidence } from '../src/local-foundation/types';
import { ENRICHED_FIXTURE_ROOT, runResearchFoundation } from './local-foundation-runner';

const json = (root: string, file: string) => JSON.parse(readFileSync(resolve(root, file), 'utf8'));
const baselineRoot = new URL('./fixtures/generation-context-v1/serum-minimal/', import.meta.url);
function cleanup(t: TestContext, root: string, prefix: string) {
  const parent = realpathSync(tmpdir());
  t.after(() => {
    assert.equal(dirname(root), parent); assert.ok(basename(root).startsWith(prefix));
    assert.equal(realpathSync(root), root); rmSync(root, { recursive: true, force: true });
  });
}
function copyPackage(t: TestContext) {
  const root = mkdtempSync(resolve(realpathSync(tmpdir()), 'recut-local-e2e-'));
  cleanup(t, root, 'recut-local-e2e-'); cpSync(ENRICHED_FIXTURE_ROOT, root, { recursive: true });
  return root;
}

test('LF-E01: real enriched context executes canonical validation and S01-S03 into real artifacts', async t => {
  const run = await runResearchFoundation({ fixtureAnnotations: true }); cleanup(t, run.outputDirectory, 'recut-local-foundation-');
  assert.equal(run.result.context.fixtureVersion, 2);
  assert.equal(run.result.technicalStatus, 'PASS'); assert.equal(run.result.creativeReadiness, 'NEEDS_REVIEW');
  assert.equal(run.report.localE2EResult, 'CONDITIONAL'); assert.equal(run.result.productionExportReady, false);
  assert.equal(run.result.intake.assets[0].sha256, '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc');
  assert.equal(run.result.grounding.executionReady, false);
  assert.equal(run.result.grounding.formulaVersionStatus, 'UNRESOLVED');
  assert.ok(run.result.grounding.unsupportedClaims.length >= 2);
  for (const artifact of Object.values(run.report.artifacts)) {
    const bytes = readFileSync(resolve(run.outputDirectory, artifact.path));
    assert.equal(bytes.length, artifact.bytes); assert.equal(sha256(bytes), artifact.sha256);
  }
  const image = await sharp(run.result.prepared.referencePng).metadata(), mask = await sharp(run.result.prepared.maskPng).metadata();
  assert.deepEqual([image.width, image.height, mask.width, mask.height], [720, 1280, 720, 1280]);
  assert.equal(run.result.grounding.sourceImageSha256, run.result.prepared.sourceSha256);
  assert.equal(run.result.grounding.preparedImageSha256, run.result.prepared.imageSha256);
  assert.equal(run.result.grounding.maskSha256, run.result.prepared.maskSha256);
});

test('LF-E02: repeated actual processing has identical image/mask/transform/grounding hashes', async t => {
  const first = await runResearchFoundation({ fixtureAnnotations: true }), second = await runResearchFoundation({ fixtureAnnotations: true });
  cleanup(t, first.outputDirectory, 'recut-local-foundation-'); cleanup(t, second.outputDirectory, 'recut-local-foundation-');
  assert.deepEqual(first.report, second.report);
  assert.deepEqual(first.result.prepared.transform, second.result.prepared.transform);
  assert.deepEqual(first.result.grounding, second.result.grounding);
});

test('LF-E03: the full local path makes no network call and changes no V1/V2 input file', async t => {
  const files = ['generation-context.json', 'package-manifest.json', 'assets/product-hero.png'];
  const beforeV1 = files.map(file => sha256(readFileSync(new URL(file, baselineRoot))));
  const beforeV2 = [...files, 'evidence.json'].map(file => sha256(readFileSync(resolve(ENRICHED_FIXTURE_ROOT, file))));
  const denied = () => { throw new Error('Unexpected local processing network call'); };
  const mocks = [t.mock.method(globalThis, 'fetch', denied), t.mock.method(http, 'request', denied),
    t.mock.method(https, 'request', denied), t.mock.method(net, 'connect', denied), t.mock.method(net, 'createConnection', denied)];
  const run = await runResearchFoundation({ fixtureAnnotations: true }); cleanup(t, run.outputDirectory, 'recut-local-foundation-');
  for (const mock of mocks) assert.equal(mock.mock.callCount(), 0);
  assert.deepEqual(files.map(file => sha256(readFileSync(new URL(file, baselineRoot)))), beforeV1);
  assert.deepEqual([...files, 'evidence.json'].map(file => sha256(readFileSync(resolve(ENRICHED_FIXTURE_ROOT, file)))), beforeV2);
});

test('LF-E04: invalid context stops before asset resolution and exact context-byte mismatch fails', async () => {
  let calls = 0;
  await assert.rejects(runLocalFoundation({ context: {}, resolver: { async resolve() { calls++; return undefined; } } }),
    (error: unknown) => error instanceof LocalFoundationError && error.code === 'LF_CONTEXT_SCHEMA_INVALID');
  assert.equal(calls, 0);
  assert.throws(() => validateGenerationContext(json(ENRICHED_FIXTURE_ROOT, 'generation-context.json'), Buffer.from('{}')),
    (error: unknown) => error instanceof LocalFoundationError && error.code === 'LF_CONTEXT_BYTES_MISMATCH');
});

test('LF-E05: absent observations stay unknown and cannot become automatic product recognition', async () => {
  const contextBytes = readFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'generation-context.json'));
  const run = await runLocalFoundation({ context: JSON.parse(contextBytes.toString()), contextBytes,
    evidence: json(ENRICHED_FIXTURE_ROOT, 'evidence.json') as ProductResearchEvidence,
    resolver: createPackageAssetResolver(ENRICHED_FIXTURE_ROOT) });
  assert.equal(run.creativeReadiness, 'NEEDS_REVIEW');
  assert.ok(run.grounding.comparisons.every(row => row.status === 'UNKNOWN'));
  assert.deepEqual(run.grounding.observations, { source: [], prepared: [] });
});

test('LF-E06: changed source bytes, context bytes or sidecar bytes fail before a successful handoff', async t => {
  for (const file of ['assets/product-hero.png', 'generation-context.json', 'evidence.json']) {
    const root = copyPackage(t), path = resolve(root, file);
    writeFileSync(path, Buffer.concat([readFileSync(path), Buffer.from(' ')]));
    await assert.rejects(runResearchFoundation({ packageRoot: root, fixtureAnnotations: true }),
      (error: unknown) => error instanceof LocalFoundationError && ['LF_ASSET_HASH_MISMATCH', 'LF_PACKAGE_HASH_MISMATCH'].includes(error.code));
  }
});

test('LF-E07: repinned but unrelated evidence is rejected rather than silently accepted', async t => {
  const root = copyPackage(t), evidence = json(root, 'evidence.json'); evidence.contextSha256 = '0'.repeat(64);
  const bytes = Buffer.from(JSON.stringify(evidence)); writeFileSync(resolve(root, 'evidence.json'), bytes);
  const manifest = json(root, 'package-manifest.json'); manifest.evidence.sha256 = sha256(bytes); manifest.evidence.bytes = bytes.length;
  writeFileSync(resolve(root, 'package-manifest.json'), JSON.stringify(manifest));
  await assert.rejects(runResearchFoundation({ packageRoot: root, fixtureAnnotations: true }),
    (error: unknown) => error instanceof LocalFoundationError);
});

test('LF-E08: observation callbacks cannot mutate the validated context under its original byte hash', async () => {
  const bytes = readFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'generation-context.json'));
  const context = JSON.parse(bytes.toString());
  const original = JSON.stringify(context);
  await assert.rejects(runLocalFoundation({ context, contextBytes: bytes,
    resolver: createPackageAssetResolver(ENRICHED_FIXTURE_ROOT),
    evidence: json(ENRICHED_FIXTURE_ROOT, 'evidence.json') as ProductResearchEvidence,
    observe: ({ validated }) => {
      validated.context.profile.facts.usps.push('Clinically proven 99% improvement');
      return { source: [], prepared: [] };
    } }), TypeError);
  assert.equal(JSON.stringify(context), original);
  const validated = validateGenerationContext(context, bytes);
  assert.equal(validated.contextJsonSha256, sha256(JSON.stringify(context)));
  assert.ok(Object.isFrozen(validated) && Object.isFrozen(validated.identity)
    && Object.isFrozen(validated.context.profile.facts.usps));
});
