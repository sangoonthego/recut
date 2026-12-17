import assert from 'node:assert/strict';
import { test } from 'node:test';
import { p0bCase } from './workflow-integration-fixtures';
import { MockComfyTransport } from './mock-comfy-transport';
import { ComfyUIClientAdapter } from '../src/generation-preparation/comfyui-client';
import { executeGenerationMock } from '../src/generation-preparation/workflow-integration';
import { compileAdaptiveGeneration } from '../src/generation-preparation/adaptive-compiler';
import { canonicalHandoffJson, createTechnicalHandoff, validateTechnicalHandoff, type TechnicalHandoffInput } from '../src/generation-preparation/technical-handoff';
import { generationProvider } from '../providers/generation';
import { digest, GenerationError } from '../src/generation-preparation/generation-spec';
import { sha256 } from '../src/local-foundation/context';
import { ModelCapabilityRegistry } from '../src/generation-preparation/model-adapter';

// C1 independent technical Test Contract, rev1: prompt §§4.1,8–11,14,19.
// No persistence/HTTP/authorization double is used to claim Backend acceptance.
// C1-01..04: saved real A–D → existing compiler/binder/mock → immutable technical candidate.
// C1-05..12: JSONB roundtrip/pinned integrity, source/spec/provider/assets, unsupported approval,
// semantic conflicts and source mutation; zero business writes, worker or provider network calls.
const rejected = (run: () => unknown, code: string) => assert.throws(run,
  error => error instanceof GenerationError && error.code === code);
function inputFor(id: 'A' | 'B' | 'C' | 'D' = 'A'): TechnicalHandoffInput {
  const { input } = p0bCase(id);
  return { context: input.context, compilation: input.compilation, spec: input.spec,
    provider: generationProvider({ provider: 'groq', apiKey: 'unused-offline' }).descriptor, assets: input.assets };
}
for (const [i, id] of (['A', 'B', 'C', 'D'] as const).entries()) test(`C1-0${i + 1}: ${id} existing compiler/binder/mock preserves immutable technical lineage without approval`, async () => {
  const { input, row, template, target } = p0bCase(id);
  const provider = generationProvider({ provider: 'groq', apiKey: 'offline-replay', fetch: async () =>
    new Response(JSON.stringify({ model: row.providerModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(row.draft) } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }) });
  const spec = await compileAdaptiveGeneration(input.context, input.compilation, provider, () => new Date(row.spec.provenance.createdAt));
  assert.deepEqual(spec, row.spec);
  const transport = new MockComfyTransport(template, target);
  const client = new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://comfy.invalid', fetch: transport.fetch });
  const executed = await executeGenerationMock({ ...input, spec }, client);
  assert.equal(executed.status, 'MOCK_EXECUTED');
  const candidate = createTechnicalHandoff({ ...inputFor(id), spec, workflow: { registry: input.registry, binding: input.binding,
    workerAssets: executed.assets.map(asset => ({ assetId: asset.assetId, sha256: asset.sourceSha256, workerFile: asset.workerFile })) } });
  assert.deepEqual(JSON.parse(candidate.payload.workflow!.boundJson), executed.workflows);
  assert.equal(candidate.payload.workflow!.compatibility, 'UNKNOWN');
  assert.equal(candidate.payload.gate.backendAuthorization, 'PENDING');
  assert.equal(candidate.payload.gate.executionAllowed, false);
  assert.equal(candidate.payload.assets[0].verification, 'bytes-matched');
  assert.equal(candidate.payload.assets[0].observedSha256, row.input.context.assets[0].sha256);
  assert.equal(JSON.parse(candidate.payload.specJson).executionReady, false);
  assert.equal(JSON.parse(candidate.payload.specJson).reviewRequired, true);
  assert.deepEqual(validateTechnicalHandoff(JSON.parse(JSON.stringify(candidate)), candidate.integrity.payloadSha256, provider.descriptor, input.registry), candidate);
  assert.ok(Object.isFrozen(candidate.payload.assets[0]));
});
test('C1-05: canonical JSON has specified key ordering, primitive encoding and rejects non-JSON behavior', () => {
  assert.equal(canonicalHandoffJson({ z: [3, { b: false, a: 'é' }], A: -0, a: null }), '{"A":0,"a":null,"z":[3,{"a":"é","b":false}]}');
  assert.equal(canonicalHandoffJson({ b: 2, a: 1 }), canonicalHandoffJson({ a: 1, b: 2 }));
  assert.notEqual(canonicalHandoffJson([1, 2]), canonicalHandoffJson([2, 1]));
  const cycle: unknown[] = []; cycle.push(cycle);
  const sparse = new Array<unknown>(2); sparse[1] = 1;
  let invoked = false;
  const getter = Object.defineProperty({}, 'value', { enumerable: true, get: () => { invoked = true; return 1; } });
  for (const value of [undefined, NaN, Infinity, 1n, new Date(), new Map(), { a: undefined }, sparse, cycle, getter,
    { toJSON: () => 1 }, Object.assign([1], { extra: 2 }), { [Symbol('hidden')]: 1 }])
    rejected(() => canonicalHandoffJson(value), 'GEN_HANDOFF_JSON_INVALID');
  assert.equal(invoked, false);
});
test('C1-06: JSONB object-key reorder retains integrity; compiler JSON bytes/digests remain intact', () => {
  const input = inputFor(), candidate = createTechnicalHandoff(input);
  const reorder = (value: unknown): unknown => Array.isArray(value) ? value.map(reorder)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).reverse().map(([key, child]) => [key, reorder(child)])) : value;
  assert.deepEqual(validateTechnicalHandoff(reorder(candidate), candidate.integrity.payloadSha256, input.provider), candidate);
  assert.equal(JSON.parse(candidate.payload.specJson).provenance.compilerInputDigest, (input.spec as { provenance: { compilerInputDigest: string } }).provenance.compilerInputDigest);
  assert.equal(candidate.integrity.contextSha256, sha256(canonicalHandoffJson(input.context)));
});
test('C1-07: independently retained pin rejects changed snapshot/spec/manifest/workflow/state and self-rehashed forgeries', () => {
  const input = inputFor(), candidate = createTechnicalHandoff(input);
  for (const mutate of [
    (copy: typeof candidate) => { copy.payload.contextJson = copy.payload.contextJson.replace('synthetic-a-project', 'other-project'); },
    (copy: typeof candidate) => { copy.payload.specJson = copy.payload.specJson.replace('synthetic-a-project', 'other-project'); },
    (copy: typeof candidate) => { copy.payload.assets[0].observedSha256 = 'f'.repeat(64); },
  ]) {
    const copy = structuredClone(candidate); mutate(copy);
    copy.integrity.payloadSha256 = sha256(canonicalHandoffJson(copy.payload));
    rejected(() => validateTechnicalHandoff(copy, candidate.integrity.payloadSha256, input.provider), 'GEN_HANDOFF_INTEGRITY_MISMATCH');
  }
  const approval = structuredClone(candidate); Object.assign(approval.payload.gate, { backendAuthorization: 'AUTHORIZED', executionAllowed: true });
  rejected(() => validateTechnicalHandoff(approval, candidate.integrity.payloadSha256, input.provider), 'GEN_HANDOFF_INVALID');
  rejected(() => validateTechnicalHandoff(candidate, '', input.provider), 'GEN_HANDOFF_PIN_REQUIRED');
});
test('C1-08: stale source/spec identity and mismatched configured provider fail source validation', () => {
  const input = inputFor(), bad = structuredClone(input.spec) as { context: { scriptRevision: number } };
  bad.context.scriptRevision++;
  rejected(() => createTechnicalHandoff({ ...input, spec: bad }), 'GEN_SPEC_SOURCE_MISMATCH');
  rejected(() => createTechnicalHandoff({ ...input, provider: { ...input.provider, model: 'different-configured-model' } }), 'GEN_HANDOFF_PROVIDER_MISMATCH');
});
test('C1-09: bytes mismatch/duplicate/unknown assets reject; unavailable bytes stay explicitly metadata-only', () => {
  const input = inputFor();
  for (const assets of [[{ ...input.assets[0], bytes: new Uint8Array([1]) }], [...input.assets, ...input.assets],
    [{ ...input.assets[0], assetId: 'another-user-asset' }]])
    rejected(() => createTechnicalHandoff({ ...input, assets }), 'GEN_HANDOFF_ASSET_MISMATCH');
  const candidate = createTechnicalHandoff({ ...input, assets: [] });
  assert.equal(candidate.payload.assets[0].verification, 'metadata-only');
  assert.equal(candidate.payload.assets[0].observedSha256, null);
  assert.equal(candidate.payload.gate.assetAccess, 'NOT_VERIFIED');
  assert.equal(candidate.payload.workflow, null);
});
test('C1-10: structural spec validity cannot promote changed timing, claims or camera semantics', () => {
  for (const [field, value, code] of [['targetDurationSeconds', 4, 'GEN_SPEC_SOURCE_MISMATCH'],
    ['visualPrompt', 'Clinically proven acne treatment.', 'GEN_UNSUPPORTED_CLAIM'],
    ['cameraMotion', 'Orbit camera.', 'GEN_CAMERA_CONFLICT']] as const) {
    const input = inputFor(), spec = structuredClone(input.spec) as { shots: Record<string, unknown>[] };
    spec.shots[0][field] = value;
    rejected(() => createTechnicalHandoff({ ...input, spec }), code);
  }
});
test('C1-11: backend-approved source marker is never treated as authenticated owner/freshness or execution authority', async () => {
  const { row } = p0bCase('A'), input = inputFor();
  const context = structuredClone(input.context) as { source: unknown };
  context.source = { kind: 'backend-approved', approvalBasis: 'backend-confirmation' };
  const spec = await compileAdaptiveGeneration(context, input.compilation, { descriptor: input.provider, compile: async () => row.draft },
    () => new Date(row.spec.provenance.createdAt));
  const candidate = createTechnicalHandoff({ ...input, context, spec });
  assert.deepEqual(candidate.payload.gate, { state: 'TECHNICAL_CANDIDATE', backendAuthorization: 'PENDING',
    assetAccess: 'NOT_VERIFIED', snapshotFreshness: 'NOT_VERIFIED', executionAllowed: false });
});
test('C1-12: input mutation after snapshot cannot replace original lineage; repeat creation is deterministic without claiming Job idempotency', () => {
  const input = inputFor(), mutable = structuredClone(input.context) as { profile: { facts: { name: string } } };
  const first = createTechnicalHandoff({ ...input, context: mutable }), before = digest(first);
  assert.deepEqual(createTechnicalHandoff(input), first);
  mutable.profile.facts.name = 'Changed later product';
  assert.equal(digest(first), before);
  assert.notEqual(JSON.parse(first.payload.contextJson).profile.facts.name, mutable.profile.facts.name);
  rejected(() => createTechnicalHandoff({ ...input, context: mutable }), 'GEN_SPEC_SOURCE_MISMATCH');
});
test('C1-13: pinned workflow metadata detects altered bindings and requires the same configured registry', () => {
  const input = inputFor(), fixture = p0bCase('A');
  const workerAssets = [{ assetId: input.assets[0].assetId, sha256: sha256(input.assets[0].bytes), workerFile: 'offline-reference.png' }];
  const candidate = createTechnicalHandoff({ ...input, workflow: { registry: fixture.input.registry, binding: fixture.input.binding, workerAssets } });
  const copy = structuredClone(candidate);
  copy.payload.workflow!.boundJson = copy.payload.workflow!.boundJson.replace('"seed":42', '"seed":43');
  rejected(() => validateTechnicalHandoff(copy, candidate.integrity.payloadSha256, input.provider, fixture.input.registry), 'GEN_HANDOFF_INTEGRITY_MISMATCH');
  rejected(() => validateTechnicalHandoff(candidate, candidate.integrity.payloadSha256, input.provider), 'GEN_HANDOFF_REGISTRY_REQUIRED');
  const changed = structuredClone(fixture.template); changed.profile.templateVersion += ':changed';
  rejected(() => validateTechnicalHandoff(candidate, candidate.integrity.payloadSha256, input.provider, new ModelCapabilityRegistry([changed])), 'GEN_HANDOFF_TEMPLATE_MISMATCH');
  rejected(() => createTechnicalHandoff({ ...input, workflow: { registry: fixture.input.registry, binding: fixture.input.binding,
    workerAssets: [...workerAssets, { ...workerAssets[0], assetId: 'unrelated-asset' }] } }), 'GEN_HANDOFF_ASSET_MISMATCH');
});
test('C1-14: technical creation/validation has no global network fallback, approval transition or business Job identity', () => {
  const previous = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('network forbidden'); };
  try {
    const input = inputFor(), candidate = createTechnicalHandoff(input);
    validateTechnicalHandoff(candidate, candidate.integrity.payloadSha256, input.provider);
    assert.equal(calls, 0); assert.equal('jobId' in candidate.payload, false);
    const injected = structuredClone(candidate); Object.assign(injected.payload, { authorizationStatus: true, actorId: 'owner' });
    rejected(() => validateTechnicalHandoff(injected, candidate.integrity.payloadSha256, input.provider), 'GEN_HANDOFF_INVALID');
  } finally { globalThis.fetch = previous; }
});
test('C1-15: byte inventory snapshots real Uint8Array/Buffer content and rejects spoofed non-byte inputs', () => {
  const input = inputFor(), bytes = new Uint8Array(input.assets[0].bytes), actualSize = bytes.byteLength;
  Object.defineProperty(bytes, 'length', { value: 1 });
  Object.defineProperty(bytes, 'byteLength', { value: 1 });
  const candidate = createTechnicalHandoff({ ...input, assets: [{ assetId: input.assets[0].assetId, bytes }] });
  assert.equal(candidate.payload.assets[0].sizeBytes, actualSize);
  assert.equal(candidate.payload.assets[0].observedSha256, sha256(input.assets[0].bytes));
  for (const value of ['not bytes', new Uint16Array([1]), {}, null])
    rejected(() => createTechnicalHandoff({ ...input, assets: [{ assetId: input.assets[0].assetId, bytes: value as Uint8Array }] }), 'GEN_HANDOFF_ASSET_MISMATCH');
  rejected(() => createTechnicalHandoff({ ...input, assets: {} as TechnicalHandoffInput['assets'] }), 'GEN_HANDOFF_ASSET_MISMATCH');
  const oversized = new Uint8Array(10_000_001); Object.defineProperty(oversized, 'byteLength', { value: 1 });
  rejected(() => createTechnicalHandoff({ ...input, assets: [{ assetId: input.assets[0].assetId, bytes: oversized }] }), 'GEN_HANDOFF_ASSET_MISMATCH');
  bytes.fill(0); assert.equal(candidate.payload.assets[0].sizeBytes, actualSize);
});
test('WP4-01: Vietnamese dropper packaging and bilingual slow-motion/luxury translation pass GenerationSpec and Technical Handoff', async () => {
  const { input, row } = p0bCase('A');
  const viContext = structuredClone(input.context) as {
    profile: { facts: { summary: string } };
    setup: { tone: string };
    approvedScript: { content: { scenes: Array<{ visualDirection: string }> } };
  };
  viContext.profile.facts.summary = 'Chai serum thủy tinh trụ màu hổ phách 30 mL, nắp ống nhỏ giọt màu đen, nhãn xanh tím.';
  viContext.setup.tone = 'Luxury';
  viContext.approvedScript.content.scenes[0].visualDirection = 'Quay chậm cận cảnh chai thủy tinh hổ phách và ống nhỏ giọt màu đen với ánh sáng studio cao cấp.';
  const draft = structuredClone(row.draft);
  draft.shots[0].visualPrompt = 'Slow motion studio close-up of the amber glass serum bottle with black dropper cap in refined luxury lighting.';
  const provider = generationProvider({ provider: 'groq', apiKey: 'offline-replay', fetch: async () =>
    new Response(JSON.stringify({ model: row.providerModel, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(draft) } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }) });
  const spec = await compileAdaptiveGeneration(viContext, input.compilation, provider, () => new Date(row.spec.provenance.createdAt));
  const candidate = createTechnicalHandoff({ ...inputFor('A'), context: viContext, spec });
  assert.deepEqual(validateTechnicalHandoff(JSON.parse(JSON.stringify(candidate)), candidate.integrity.payloadSha256, provider.descriptor), candidate);
  assert.equal(candidate.payload.assets[0].verification, 'bytes-matched');
});
