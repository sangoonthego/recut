import assert from 'node:assert/strict';
import { test } from 'node:test';
import contextJson from './fixtures/generation-context-v1/serum-enriched-v2/generation-context.json';
import { validateGenerationContext } from '../src/local-foundation/context';
import { auditWorkflows, DEFAULT_WORKFLOW_CANDIDATES, validateWorkflowAudit,
  type WorkflowAuditInput, type WorkflowCandidate, type WorkflowGraphEvidence } from '../src/generation-preparation/workflow-audit';
import type { PreparedAssetReferences, PromptManifest } from '../src/generation-preparation/types';

/** S06 unit input: supplied S05-shaped data; no upstream semantic/GPU execution claim. */
function input(): WorkflowAuditInput {
  const assets: PreparedAssetReferences = {
    source: { path: 'assets/source.png', sha256: '1'.repeat(64), mediaType: 'image/png' },
    reference: { path: 'assets/prepared.png', sha256: '2'.repeat(64), width: 720, height: 1280, mediaType: 'image/png', channels: 4 },
    mask: { path: 'assets/mask.png', sha256: '3'.repeat(64), width: 720, height: 1280, mediaType: 'image/png', channels: 3, meaning: 'equal-rgb-alpha-intensity' },
  };
  const prompts: PromptManifest = { stage: 'S05', format: 'recut-prompt-manifest-v1', context: validateGenerationContext(contextJson).identity,
    inputHashes: {}, configuration: {}, readiness: 'NEEDS_REVIEW', issues: [], executionReady: false, shotManifestSha256: '4'.repeat(64),
    forbiddenSourceClaims: ['unapproved seller benefit'], anchor: { id: 'anchor', productId: contextJson.productId, name: contextJson.profile.facts.name,
      sourceImageSha256: assets.source.sha256, preparedImageSha256: assets.reference.sha256, locks: [], evidenceRefs: ['photo'],
      foreground: { referencePath: assets.reference.path, maskPath: assets.mask.path, meaning: 'equal-rgb-alpha-intensity' },
      confidence: 'source-bound-annotations', uncertainty: ['Formula unresolved'], formulaVersionStatus: 'UNRESOLVED', claimRestrictions: ['No clinical claims'] },
    prompts: [{ id: 'prompt', shotId: 'shot', parentSceneId: 'scene', anchorId: 'anchor', blocks: { subject: 'serum bottle', visualIdentity: 'amber/black/blue-purple',
      scene: 'product-only', composition: 'contained', motion: 'static product', lighting: 'soft', constraints: ['preserve identity'], evaluationExpectations: ['inspect label'] },
      positiveText: 'Serum bottle with static product.', negativeConstraints: ['no unapproved claim'], negativePromptSupport: 'workflow-must-decide',
      reference: { path: assets.reference.path, sha256: assets.reference.sha256, maskPath: assets.mask.path, maskSha256: assets.mask.sha256 },
      narration: '', captions: '', narrativeHandling: 'later-composition-only' }],
  };
  return { assets, prompts };
}
function candidate(): WorkflowCandidate { return structuredClone(DEFAULT_WORKFLOW_CANDIDATES[0]); }
function inspect(value: WorkflowCandidate) { return auditWorkflows({ ...input(), candidates: [value] }).candidates[0]; }
const codes = (value: WorkflowCandidate) => inspect(value).issues.map(item => item.code);

/** Synthetic API graph and object_info excerpts are injected test evidence, not invented production nodes. */
function graphCandidate(): WorkflowCandidate {
  const value = candidate(); value.configuration.precision = 'bf16';
  value.configuration.checkpoint = 'checkpoints/unit-model.safetensors'; value.configuration.checkpointRevision = 'unit-revision';
  value.checkpoint = { modelId: value.modelId, revision: 'unit-revision', path: value.configuration.checkpoint,
    sha256: '5'.repeat(64), architecture: value.architecture, precision: 'bf16', tensors: { 'unit.weight': [4, 4] } };
  value.resources.targetVramGiB = 24;
  const nodeDefinitions: NonNullable<WorkflowGraphEvidence['nodeDefinitions']> = {};
  for (const [name, inputs, outputs] of [['UnitModel', { ckpt_name: ['STRING'] }, ['MODEL']], ['UnitImage', { image: ['STRING'] }, ['IMAGE']],
    ['UnitConditioning', { image: ['IMAGE'] }, ['CONDITIONING']], ['UnitSampler', { model: ['MODEL'], conditioning: ['CONDITIONING'] }, ['IMAGE']],
    ['UnitOutput', { images: ['IMAGE'] }, []]] as const) nodeDefinitions[name] = { input: { required: inputs }, output: [...outputs] };
  value.graph = { api: {
    '1': { class_type: 'UnitModel', inputs: { ckpt_name: value.checkpoint.path } },
    '2': { class_type: 'UnitImage', inputs: { image: value.configuration.referencePath } },
    '3': { class_type: 'UnitConditioning', inputs: { image: ['2', 0] } },
    '4': { class_type: 'UnitSampler', inputs: { model: ['1', 0], conditioning: ['3', 0] } },
    '5': { class_type: 'UnitOutput', inputs: { images: ['4', 0] } },
  }, nodeDefinitions, bindings: { modelLoader: '1', imageLoader: '2', conditioning: '3', sampler: '4', output: '5',
    checkpointInput: 'ckpt_name', imageInput: 'image', imageConditioningInput: 'image', samplerConditioningInput: 'conditioning' },
  requiredCustomNodes: [], installedCustomNodes: [], definitionsRevision: 'synthetic-unit-only' };
  value.graph.controlBindings = {};
  for (const key of ['width', 'height', 'fps', 'frameCount', 'seed', 'sampler', 'scheduler', 'steps'] as const) {
    api(value)['4'].inputs[key] = value.configuration[key];
    nodeDefinitions.UnitSampler.input.required![key] = key === 'sampler' ? [['unipc', 'dpm++']]
      : key === 'scheduler' ? [['flow-matching']] : ['INT', { min: 0, max: 4096 }];
    value.graph.controlBindings[key] = { node: '4', input: key };
  }
  return value;
}
const api = (value: WorkflowCandidate) => value.graph!.api as Record<string, { class_type: string; inputs: Record<string, unknown> }>;

test('S06-P01 default report is valid, evidence-bound and explicit about conditional proposals', () => {
  const value = input(), report = auditWorkflows(value);
  assert.deepEqual(validateWorkflowAudit(report, value), []);
  assert.equal(report.gpuHandoff, 'CONDITIONAL'); assert.equal(report.recommendedCandidateId, 'wan22-ti2v5b-research-proposal');
  assert.equal(report.readiness, 'NEEDS_REVIEW'); assert.equal(report.runtimeTested, false); assert.equal(report.executionReady, false);
  const wan = report.candidates[0]; assert.equal(wan.metadataStatus, 'METADATA_VALIDATED');
  assert.equal(wan.gpuPreflight, 'GPU_PREFLIGHT_BLOCKED'); assert.equal(wan.staticWorkflowStatus, 'TODO VERIFY');
  assert.equal(wan.runnableArtifact, false); assert.equal(wan.configuration.checkpoint, null);
  assert.equal(wan.samplingSpanSeconds, 5); assert.equal(wan.encodedDurationSeconds, 121 / 24);
  assert.equal(report.candidates[1].compatibility, 'GPU_PREFLIGHT_BLOCKED');
});
test('S06-P02 supplied well-formed API graph earns static validation only, never runtime success', () => {
  const actual = inspect(graphCandidate()); assert.equal(actual.staticWorkflowStatus, 'STATIC_WORKFLOW_VALIDATED');
  assert.equal(actual.runtimeStatus, 'RUNTIME_NOT_TESTED'); assert.equal(actual.gpuPreflight, 'GPU_PREFLIGHT_BLOCKED');
});
test('S06-N01 malformed/UI graph is rejected as a runnable API graph', () => {
  const value = graphCandidate(); value.graph!.api = { nodes: [] };
  assert.ok(codes(value).includes('S06_GRAPH_INVALID')); assert.equal(inspect(value).staticWorkflowStatus, 'BLOCKED');
});
test('S06-N02 missing local checkpoint remains a hard GPU blocker despite official metadata', () => {
  assert.ok(codes(candidate()).includes('S06_CHECKPOINT_MISSING'));
});
test('S06-N03 wrong checkpoint family, architecture, revision or precision cannot pass identity checks', () => {
  for (const change of [(value: WorkflowCandidate) => { value.checkpoint!.modelId = 'Wrong/model'; },
    (value: WorkflowCandidate) => { value.checkpoint!.architecture = 'LTX-Video'; },
    (value: WorkflowCandidate) => { value.checkpoint!.revision = 'wrong'; },
    (value: WorkflowCandidate) => { value.checkpoint!.precision = 'GGUF'; }]) {
    const value = graphCandidate(); change(value); assert.ok(codes(value).includes('S06_CHECKPOINT_IDENTITY_MISMATCH'));
  }
});
test('S06-N04 product-ad LoRA is blocked without exact base-version, key/shape, loader and licence evidence', () => {
  assert.ok(inspect(structuredClone(DEFAULT_WORKFLOW_CANDIDATES[1])).issues.some(item => item.code === 'S06_LORA_MISSING'));
  const value = graphCandidate(); value.lora = { modelId: 'unit-lora', baseModelId: 'LTX-Video', baseRevision: 'wrong', architecture: 'old',
    sha256: '6'.repeat(64), loader: 'MissingLoader', licenseUrl: null, targetTensors: { 'wrong.weight': [9, 9] } };
  assert.ok(codes(value).includes('S06_LORA_INCOMPATIBLE'));
});
test('S06-N05 exact tensor-name matches still reject LoRA tensor-shape mismatch', () => {
  const value = graphCandidate(); value.lora = { modelId: 'unit-lora', baseModelId: value.modelId, baseRevision: value.checkpoint!.revision,
    architecture: value.architecture, sha256: '6'.repeat(64), loader: 'UnitLora', licenseUrl: 'https://example.invalid/unit-test-license', targetTensors: { 'unit.weight': [4, 5] } };
  assert.ok(codes(value).includes('S06_LORA_INCOMPATIBLE'));
});
test('S06-N06 missing custom nodes and unavailable object_info are explicit unknowns/blockers', () => {
  const value = graphCandidate(); value.graph!.requiredCustomNodes = ['NotInstalled']; assert.ok(codes(value).includes('S06_CUSTOM_NODE_MISSING'));
  const unknown = graphCandidate(); delete unknown.graph!.nodeDefinitions;
  const actual = inspect(unknown); assert.ok(actual.issues.some(item => item.code === 'S06_NODE_DEFINITION_MISSING'));
  assert.equal(actual.staticWorkflowStatus, 'TODO VERIFY');
});
test('S06-N07 unsupported RGBA/mask media metadata blocks the handoff', () => {
  const value = input(); (value.assets.reference as unknown as { channels: number }).channels = 3;
  const report = auditWorkflows(value); assert.equal(report.gpuHandoff, 'BLOCKED'); assert.equal(report.recommendedCandidateId, null);
  assert.ok(report.issues.some(item => item.code === 'S06_INPUT_MEDIA_UNSUPPORTED'));
});
test('S06-N08 invalid FPS/frame alignment/seed does not silently change the sampling plan', () => {
  for (const [field, bad] of [['fps', 0], ['fps', 30], ['frameCount', 120], ['seed', -1], ['frameCount', 1]] as const) {
    const value = candidate(); value.configuration[field] = bad; assert.ok(codes(value).includes('S06_FRAME_CONFIG_INVALID'));
  }
  const ltx = structuredClone(DEFAULT_WORKFLOW_CANDIDATES[1]); ltx.configuration.frameCount = 125;
  assert.ok(codes(ltx).includes('S06_FRAME_CONFIG_INVALID'));
});
test('S06-N09 model resolution constraints reject arbitrary original720width for WAN', () => {
  const value = candidate(); value.configuration.width = 720; assert.ok(codes(value).includes('S06_RESOLUTION_INVALID'));
  const ltx = structuredClone(DEFAULT_WORKFLOW_CANDIDATES[1]); ltx.configuration.width = 700; assert.ok(codes(ltx).includes('S06_RESOLUTION_INVALID'));
});
test('S06-N10 missing image conditioning, loader mismatch and disconnected save path fail static validation', () => {
  const value = graphCandidate(); api(value)['3'].inputs.image = ['1', 0]; assert.ok(codes(value).includes('S06_CONDITIONING_INVALID'));
  const loader = graphCandidate(); api(loader)['1'].inputs.ckpt_name = 'wrong.safetensors'; assert.ok(codes(loader).includes('S06_LOADER_MISMATCH'));
  const save = graphCandidate(); api(save)['5'].inputs.images = ['2', 0]; assert.ok(codes(save).includes('S06_CONDITIONING_INVALID'));
});
test('S06-N11 dangling connections, invalid output indices, unknown input names and graph cycles fail closed', () => {
  for (const link of [['missing', 0], ['2', 9], ['2', -1]]) {
    const value = graphCandidate(); api(value)['3'].inputs.image = link; assert.ok(codes(value).includes('S06_DANGLING_CONNECTION'));
  }
  const names = graphCandidate(); api(names)['3'].inputs.guessed_input = true; assert.ok(codes(names).includes('S06_NODE_INPUT_INVALID'));
  const cycle = graphCandidate(); api(cycle)['3'].inputs.image = ['4', 0]; assert.ok(codes(cycle).includes('S06_GRAPH_CYCLE'));
});
test('S06-N12 unmeasured T4 VRAM and inferred quantization cannot be labelled runtime ready', () => {
  const value = candidate(), actual = inspect(value);
  assert.ok(actual.issues.some(item => item.code === 'S06_VRAM_BELOW_OFFICIAL_FLOOR'));
  assert.ok(actual.issues.some(item => item.code === 'S06_VRAM_UNMEASURED')); assert.equal(actual.resources.measuredPeakVramGiB, null);
  (value.resources as unknown as { runtimeTested: boolean }).runtimeTested = true;
  assert.ok(codes(value).includes('S06_RUNTIME_CLAIM_FORBIDDEN'));
});
test('S06-N13 missing external metadata and empty candidates are safely blocked without network access', () => {
  const value = candidate(); value.evidence = []; assert.equal(inspect(value).metadataStatus, 'TODO VERIFY');
  const report = auditWorkflows({ ...input(), candidates: [] }); assert.equal(report.gpuHandoff, 'BLOCKED');
});
test('S06-N14 tampered manifest readiness, hashes, evidence and identity do not validate', () => {
  const value = input(), report = auditWorkflows(value);
  for (const change of [(copy: typeof report) => { copy.readiness = 'READY'; },
    (copy: typeof report) => { copy.context.productId = 'other'; },
    (copy: typeof report) => { copy.candidates[0].evidence[0].statement = 'GPU executed'; }]) {
    const copy = structuredClone(report); change(copy); assert.ok(validateWorkflowAudit(copy, value).some(item => item.code === 'S06_MANIFEST_MISMATCH'));
  }
});
test('S06-N15 unknown or mismatched graph controls cannot receive static workflow validation', () => {
  const absent = graphCandidate(); delete absent.graph!.controlBindings;
  assert.equal(inspect(absent).staticWorkflowStatus, 'TODO VERIFY');
  const mismatch = graphCandidate(); api(mismatch)['4'].inputs.fps = 30;
  assert.ok(codes(mismatch).includes('S06_GRAPH_CONTROL_MISMATCH'));
  assert.equal(inspect(mismatch).staticWorkflowStatus, 'BLOCKED');
});
test('S06-P05 static save paths may include intermediate decode nodes without invented node semantics', () => {
  const value = graphCandidate(); api(value)['6'] = { class_type: 'UnitDecode', inputs: { samples: ['4', 0] } };
  value.graph!.nodeDefinitions!.UnitDecode = { input: { required: { samples: ['IMAGE'] } }, output: ['IMAGE'] };
  api(value)['5'].inputs.images = ['6', 0];
  assert.equal(inspect(value).staticWorkflowStatus, 'STATIC_WORKFLOW_VALIDATED');
});
test('S06-N16 inspected connection data types and primitive/enum/range widgets cannot be ignored', () => {
  const wrongType = graphCandidate(); wrongType.graph!.nodeDefinitions!.UnitImage.output = ['MODEL'];
  assert.ok(codes(wrongType).includes('S06_CONNECTION_TYPE_MISMATCH'));
  assert.equal(inspect(wrongType).staticWorkflowStatus, 'BLOCKED');
  for (const [name, value] of [['steps', '50'], ['seed', 99999], ['sampler', 'invented']] as const) {
    const malformed = graphCandidate(); api(malformed)['4'].inputs[name] = value;
    assert.ok(codes(malformed).includes('S06_NODE_VALUE_INVALID'));
  }
  const enumMetadata = graphCandidate(); enumMetadata.graph!.nodeDefinitions!.UnitSampler.input.required!.sampler = [['euler']];
  assert.ok(codes(enumMetadata).includes('S06_NODE_VALUE_INVALID'));
  const unknown = graphCandidate(); unknown.graph!.nodeDefinitions!.UnitImage.output = ['*'];
  assert.equal(inspect(unknown).staticWorkflowStatus, 'TODO VERIFY');
});
test('S06-P03 model adaptations are separate, contained, grayscale-evaluation-only and provenance-labelled', () => {
  const value = candidate(), actual = inspect(value);
  assert.equal(actual.configuration.referencePath, 'assets/model-input.png'); assert.equal(actual.configuration.maskPath, 'assets/model-mask.png');
  assert.equal(actual.configuration.referenceChannels, 3); assert.equal(actual.configuration.maskChannels, 1);
  assert.equal(actual.configuration.maskConditioning, false); assert.equal(actual.configuration.compositeBackground, '#f2f2f2');
  assert.equal(actual.configuration.negativePromptSupport, 'official-interface-metadata-only');
  assert.ok(actual.adaptations.some(item => item.includes('without arbitrary crop')));
  value.configuration.maskConditioning = true; assert.ok(codes(value).includes('S06_CONDITIONING_INVALID'));
});
test('S06-P04 deterministic offline repeat and immutable inputs, without downloads or provider calls', t => {
  const forbidden = () => { throw new Error('Unexpected network call'); }, mock = t.mock.method(globalThis, 'fetch', forbidden);
  const value = input(), before = structuredClone(value), first = auditWorkflows(value);
  assert.deepEqual(auditWorkflows(value), first); assert.deepEqual(value, before); assert.equal(mock.mock.callCount(), 0);
  first.candidates[0].configuration.seed = 99; assert.notDeepEqual(first, auditWorkflows(value));
  assert.ok(Object.isFrozen(DEFAULT_WORKFLOW_CANDIDATES[0].configuration));
});
