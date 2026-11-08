import assert from 'node:assert/strict';
import { test } from 'node:test';
import evidenceJson from './fixtures/generation-context-v1/serum-enriched-v2/evidence.json';
import { preparationScenario } from './generation-preparation-fixtures';
import { planShots } from '../src/generation-preparation/shot-planning';
import { compilePrompts } from '../src/generation-preparation/prompt-compiler';
import { auditWorkflows } from '../src/generation-preparation/workflow-audit';
import { buildExperimentPackage, jsonBytes, portablePath, verifyExperimentPackage,
  type PackageBuildInput, type PackageFiles, type ExperimentPackageManifest } from '../src/generation-preparation/experiment-package';
import { sha256 } from '../src/local-foundation/context';

export async function packageScenario(): Promise<PackageBuildInput> {
  const input = await preparationScenario(), shots = planShots(input), prompts = compilePrompts({ input, shots });
  const evidence = structuredClone(evidenceJson);
  evidence.contextSha256 = input.validated.identity.contextSha256;
  evidence.heroSha256 = evidence.packagingReference.assetSha256 = input.foundation.prepared.sourceSha256;
  return { input, shots, prompts, workflow: auditWorkflows({ prompts, assets: shots.assets }),
    contextBytes: jsonBytes(input.validated.context), evidenceBytes: jsonBytes(evidence), probeId: 'research-hero-01' };
}
const built = packageScenario().then(buildExperimentPackage);
const cloneFiles = (files: PackageFiles): PackageFiles => Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, Uint8Array.from(bytes)]));
function rehash(files: PackageFiles) {
  const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString()) as ExperimentPackageManifest;
  for (const [path, entry] of Object.entries(manifest.files)) if (files[path]) { entry.bytes = files[path].length; entry.sha256 = sha256(files[path]); }
  manifest.experimentId = 'research-' + sha256(jsonBytes(manifest.files)).slice(0, 24);
  files['package-manifest.json'] = jsonBytes(manifest);
}
test('S07-P01 complete package carries exact input bytes and independent hash domains', async () => {
  const { files, manifest } = await built;
  assert.equal((await verifyExperimentPackage(files)).valid, true);
  assert.equal(manifest.frozenContract.semanticDigest.length, 64);
  assert.equal(manifest.inputHashes.context, sha256(files['context/generation-context.json']));
  assert.notEqual(manifest.inputHashes.context, manifest.frozenContract.semanticDigest);
  assert.equal(manifest.files['package-manifest.json'], undefined);
  assert.deepEqual(files['assets/product-source.png'], files['assets/product-hero.png']);
});
test('S07-P02 source/prepared/mask are preserved and model transforms are separate', async () => {
  const { files } = await built, sharp = (await import('sharp')).default;
  assert.deepEqual(Object.fromEntries(await Promise.all(['assets/prepared-reference.png', 'assets/product-mask.png', 'assets/model-input.png', 'assets/model-mask.png']
    .map(async path => { const metadata = await sharp(files[path]).metadata(); return [path, [metadata.width, metadata.height, metadata.channels]]; }))), {
    'assets/prepared-reference.png': [720, 1280, 4], 'assets/product-mask.png': [720, 1280, 3],
    'assets/model-input.png': [704, 1280, 3], 'assets/model-mask.png': [704, 1280, 1] });
});
test('S07-P03 repeated identical preparation produces byte-identical complete packages', async () => {
  const first = await built, second = await buildExperimentPackage(await packageScenario());
  assert.deepEqual(second.files, first.files); assert.deepEqual(second.manifest, first.manifest);
});
test('S07-P04 all references portable and no machine-specific output path in contents', async () => {
  const { files } = await built;
  assert.ok(Object.keys(files).every(portablePath));
  for (const [path, bytes] of Object.entries(files)) if (path.endsWith('.json')) assert.doesNotMatch(Buffer.from(bytes).toString(), /[A-Za-z]:\\|file:\/\/|\/tmp\//);
});
test('S07-P05 research rights restrictions and runtime absence survive packaging', async () => {
  const { manifest, files } = await built;
  assert.equal(manifest.rights.externalUploadApproved, false); assert.equal(manifest.runtimeTested, false);
  assert.ok(manifest.absentArtifacts.includes('workflow/workflow-api.json'));
  assert.equal(files['workflow/workflow-api.json'], undefined);
  assert.equal(manifest.gpuHandoff, 'CONDITIONAL');
});
test('S07-P06 proposal records sampling span versus encoded duration and model provenance', async () => {
  const { files } = await built, config = JSON.parse(Buffer.from(files['workflow/inference-config.json']).toString());
  assert.equal(config.originalSceneDurationSeconds, 2.5); assert.equal(config.researchSamplingSpanSeconds, 5);
  assert.equal(config.encodedDurationSeconds, 121 / 24); assert.equal(config.status, 'PROPOSED_NOT_EXECUTABLE');
  assert.equal(config.configuration.checkpoint, null); assert.equal(config.configuration.seed, 42);
});
test('S07-P07 rubric has no invented scores and requires future observed video', async () => {
  const { files } = await built, rubric = JSON.parse(Buffer.from(files['evaluation/quality-rubric.json']).toString());
  assert.equal(rubric.videoScores, null); assert.equal(rubric.observedCtrCvrRoas, null);
  assert.ok(rubric.criteria.length >= 8); assert.ok(rubric.criteria.every((row: { result: string; gpuOutputRequired: boolean }) => row.result === 'NOT_EVALUATED' && row.gpuOutputRequired));
});
test('S07-N01 corrupt binary bytes invalidate exact-byte checksum', async () => {
  const files = cloneFiles((await built).files); files['assets/model-input.png'][20] ^= 1;
  assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N02 missing required file fails closed', async () => {
  const files = cloneFiles((await built).files); delete files['context/generation-context.json'];
  assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N03 additional unmanifested file is rejected', async () => {
  const files = cloneFiles((await built).files); files['extra.json'] = jsonBytes({}); assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N04 traversal and Windows path aliases are rejected', () => {
  for (const path of ['../a', '/tmp/a', 'C:/a', 'assets/../a', 'assets/a%2fb', 'assets/NUL.png', 'assets/a.', 'assets\\a']) assert.equal(portablePath(path), false, path);
});
test('S07-N05 rehashed absolute path leakage is still rejected', async () => {
  const files = cloneFiles((await built).files); files['workflow/media-adaptation.json'] = jsonBytes({ leaked: 'C:/Users/developer/image.png' }); rehash(files);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_ABSOLUTE_PATH_LEAK'));
});
test('S07-N06 rehashed credentials are still rejected', async () => {
  const files = cloneFiles((await built).files); files['workflow/media-adaptation.json'] = jsonBytes({ apiKey: 'test-only-placeholder' }); rehash(files);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_SECRET_DETECTED'));
});
test('S07-N07 manifest cannot grant external-upload or GPU authority', async () => {
  const files = cloneFiles((await built).files), manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString());
  manifest.rights.externalUploadApproved = true; files['package-manifest.json'] = jsonBytes(manifest);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_RIGHTS_PROMOTION'));
});
test('S07-N08 rehashed model configuration substitutions fail against audited proposal', async () => {
  const files = cloneFiles((await built).files), config = JSON.parse(Buffer.from(files['workflow/inference-config.json']).toString());
  config.configuration.seed = 999; files['workflow/inference-config.json'] = jsonBytes(config); rehash(files);
  assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N09 rehashed timeline retiming is rejected beyond checksums', async () => {
  const files = cloneFiles((await built).files), shots = JSON.parse(Buffer.from(files['planning/shot-manifest.json']).toString());
  shots.canonicalShots[0].endSeconds = 5; files['planning/shot-manifest.json'] = jsonBytes(shots); rehash(files);
  assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N10 rehashed rubric scores cannot turn missing GPU evidence into a pass', async () => {
  const files = cloneFiles((await built).files), rubric = JSON.parse(Buffer.from(files['evaluation/quality-rubric.json']).toString());
  rubric.videoScores = { fidelity: 100 }; files['evaluation/quality-rubric.json'] = jsonBytes(rubric); rehash(files);
  assert.equal((await verifyExperimentPackage(files)).valid, false);
});
test('S07-N11 mismatched raw context bytes are rejected before packaging', async () => {
  const input = await packageScenario(); input.contextBytes = jsonBytes({ ...input.input.validated.context, pinnedAt: '2026-10-27T12:00:00Z' });
  await assert.rejects(buildExperimentPackage(input));
});
test('S07-N12 unknown probe cannot produce a package', async () => {
  const input = await packageScenario(); input.probeId = 'missing-probe'; await assert.rejects(buildExperimentPackage(input));
});
test('S07-N13 independent review: rehashed probe/prompt/timing/reference substitutions fail semantic replay', async () => {
  for (const change of [{ promptId: 'absent-prompt' }, { researchSamplingSpanSeconds: 99 }, { modelInput: 'assets/prepared-reference.png' }, { probeId: 'unknown-probe' }]) {
    const files = cloneFiles((await built).files), config = JSON.parse(Buffer.from(files['workflow/inference-config.json']).toString());
    Object.assign(config, change); files['workflow/inference-config.json'] = jsonBytes(config); rehash(files);
    assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_INFERENCE_CONFIG_INVALID'));
  }
});
test('S07-N14 independent review: rehashed sidecar mismatch fails S03 replay', async () => {
  const files = cloneFiles((await built).files), evidence = JSON.parse(Buffer.from(files['context/evidence.json']).toString());
  evidence.contextSha256 = 'a'.repeat(64); files['context/evidence.json'] = jsonBytes(evidence);
  const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString());
  manifest.inputHashes.evidence = sha256(files['context/evidence.json']); files['package-manifest.json'] = jsonBytes(manifest); rehash(files);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_GROUNDING_REPLAY_MISMATCH'));
});
test('S07-N15 independent review: rehashed truncated PNG with intact header fails full decode', async () => {
  const files = cloneFiles((await built).files); files['assets/model-input.png'] = files['assets/model-input.png'].slice(0, 34);
  const adaptation = JSON.parse(Buffer.from(files['workflow/media-adaptation.json']).toString());
  adaptation.output.sha256 = sha256(files['assets/model-input.png']); files['workflow/media-adaptation.json'] = jsonBytes(adaptation);
  const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString());
  manifest.inputHashes.modelInput = sha256(files['assets/model-input.png']); files['package-manifest.json'] = jsonBytes(manifest); rehash(files);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_MEDIA_DECODE_INVALID'));
});
test('S07-N16 valid but unrelated model image cannot replace the declared derived transform', async () => {
  const files = cloneFiles((await built).files), sharp = (await import('sharp')).default;
  files['assets/model-input.png'] = await sharp({ create: { width: 704, height: 1280, channels: 3, background: '#000000' } }).png().toBuffer();
  const adaptation = JSON.parse(Buffer.from(files['workflow/media-adaptation.json']).toString());
  adaptation.output.sha256 = sha256(files['assets/model-input.png']); files['workflow/media-adaptation.json'] = jsonBytes(adaptation);
  const manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString());
  manifest.inputHashes.modelInput = sha256(files['assets/model-input.png']); files['package-manifest.json'] = jsonBytes(manifest); rehash(files);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_MEDIA_TRANSFORM_MISMATCH'));
});
test('S07-N17 independent review: package header cannot advertise a different candidate or erase issues', async () => {
  const files = cloneFiles((await built).files), manifest = JSON.parse(Buffer.from(files['package-manifest.json']).toString());
  manifest.configuration.candidateId = 'different-model'; files['package-manifest.json'] = jsonBytes(manifest);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_PACKAGE_CONFIG_MISMATCH'));
  manifest.configuration.candidateId = (await built).manifest.configuration.candidateId; manifest.issues = [];
  files['package-manifest.json'] = jsonBytes(manifest);
  assert.ok((await verifyExperimentPackage(files)).issues.some(row => row.code === 'PREP_PACKAGE_ISSUES_MISMATCH'));
});
