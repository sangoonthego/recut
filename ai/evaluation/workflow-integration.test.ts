import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import researchRuntime from '../kaggle-t4-runtime/runtime/runtime-config.json';
import { p0bCase, p0bWorkflowFixture, P0B_PROFILE_ID } from './workflow-integration-fixtures';
import { MockComfyTransport } from './mock-comfy-transport';
import { executeGenerationMock } from '../src/generation-preparation/workflow-integration';
import { ComfyUIClientAdapter } from '../src/generation-preparation/comfyui-client';
import { ModelCapabilityRegistry, type ApiGraph } from '../src/generation-preparation/model-adapter';
import { preflightBoundWorkflow } from '../src/generation-preparation/workflow-preflight';
import { compileAdaptiveGeneration, validateAdaptiveGenerationDraft } from '../src/generation-preparation/adaptive-compiler';
import { digest } from '../src/generation-preparation/generation-spec';
import { sha256 } from '../src/local-foundation/context';
import { generationProvider } from '../providers/generation';

const clientFor = (transport: MockComfyTransport, timeoutMs = 500) => new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://comfy.invalid', fetch: transport.fetch, timeoutMs });
for (const id of ['A', 'B', 'C', 'D'] as const) test(`P0B-${id}: persisted real Groq output → existing binder → typed API preflight → real client → mock completion`, async () => {
  const { input, row, template, target, evidence } = p0bCase(id), original = digest(row);
  const transport = new MockComfyTransport(template, target), client = clientFor(transport);
  let replayedProviderRequests = 0;
  const provider = generationProvider({ provider: 'groq', apiKey: 'offline-replay-only', model: row.providerModel, fetch: async url => {
    replayedProviderRequests++; assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
    return new Response(JSON.stringify({ model: row.providerModel, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(row.draft) } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } });
  } });
  const replayed = await compileAdaptiveGeneration(input.context, input.compilation, provider, () => new Date(row.spec.provenance.createdAt));
  assert.deepEqual(replayed, input.spec); assert.equal(replayedProviderRequests, 1);
  const result = await executeGenerationMock({ ...input, spec: replayed }, client);
  assert.equal(result.status, 'MOCK_EXECUTED', JSON.stringify(result.diagnostics));
  assert.deepEqual(result.states, { specValidated: true, workflowBound: true, mockExecuted: true, productionExecutionAuthorized: false });
  assert.equal(result.workflows.length, 3); assert.equal(result.executions.length, 3); assert.deepEqual(result.diagnostics, []);
  assert.equal(result.assets[0].adaptation, 'svg-to-png'); assert.notEqual(result.assets[0].executionSha256, result.assets[0].sourceSha256);
  assert.equal(result.assets[0].sourceSha256, row.input.context.assets[0].sha256);
  const submitted = transport.calls.filter(c => c.path === '/prompt'); assert.equal(submitted.length, 3);
  for (const [i, workflow] of result.workflows.entries()) {
    const shot = row.spec.shots[i], graph = submitted[i].graph!;
    assert.deepEqual(graph, workflow.graph); assert.equal(graph['55'].inputs.length, 125); assert.equal(graph['57'].inputs.fps, 25);
    assert.equal(workflow.generatedDurationSeconds, shot.targetDurationSeconds); assert.equal(workflow.trimTailSeconds, 0);
    assert.equal(workflow.provenance.startSeconds, shot.startSeconds); assert.equal(workflow.provenance.endSeconds, shot.endSeconds);
    assert.equal(workflow.provenance.sceneOrder, shot.order); assert.equal(workflow.provenance.sceneRole, shot.role);
    assert.equal(workflow.provenance.specSha256, evidence.sourceSpecSha256); assert.equal(workflow.provenance.requestedCapabilityId, row.spec.targetCapabilityId);
    assert.equal(workflow.provenance.selectedProfileId, P0B_PROFILE_ID); assert.deepEqual(workflow.provenance.compilerProvenance, row.spec.provenance);
    assert.equal(workflow.creative.objective, row.input.context.setup.objective);
    assert.ok(String(graph['6'].inputs.text).includes(shot.cameraMotion)); assert.ok(String(graph['6'].inputs.text).includes(shot.subjectMotion));
    assert.ok(String(graph['6'].inputs.text).includes(row.input.context.profile.facts.brand));
    assert.equal(graph['56'].inputs.image, result.assets[0].workerFile); assert.equal(workflow.submissionReady, false);
    assert.ok(result.executions[i].promptId.startsWith('mock-')); assert.ok(result.executions[i].outputs[0].filename.endsWith('.mock.json'));
  }
  const descriptor = await client.retrieve(result.executions[0].outputs[0]);
  assert.equal(JSON.parse(Buffer.from(descriptor.bytes).toString()).generatedVideo, false);
  assert.equal(descriptor.qualityValidated, false); assert.equal(digest(row), original);
  if (id === 'C') { assert.equal(row.spec.shots[0].subjectMotion, 'static'); assert.match(row.spec.shots[0].cameraMotion, /handheld/); }
});
test('P0B-DETERMINISM: independent runs bind equivalent graphs, provenance and deterministic mock IDs', async () => {
  const run = async () => { const { input, template, target } = p0bCase('A');
    return executeGenerationMock(input, clientFor(new MockComfyTransport(template, target))); };
  const a = await run(), b = await run();
  assert.deepEqual(a, b); assert.notEqual(a.workflows[0], b.workflows[0]);
});
test('P0B-APPROVAL: unapproved production execution and forged/serialized bindings cannot submit', async () => {
  const { input, template, target } = p0bCase('A'), server = new MockComfyTransport(template, target), client = clientFor(server);
  const denied = await executeGenerationMock({ ...input, binding: { ...input.binding, mode: 'production' } }, client);
  assert.equal(denied.status, 'REJECTED'); assert.equal(denied.diagnostics[0].code, 'GEN_EXECUTION_NOT_APPROVED'); assert.equal(server.calls.length, 0);
  const good = await executeGenerationMock(input, client);
  await assert.rejects(client.submit(structuredClone(good.workflows[0])), { code: 'COMFY_WORKFLOW_INVALID' });
  assert.equal((input.spec as { executionReady: boolean }).executionReady, false);
});
test('P0B-UNSUPPORTED: technical locks/audio/transitions/numeric camera and missing models reject explicitly', async () => {
  for (const capability of ['technical-product-lock', 'audio-generation', 'timeline-transitions', 'numeric-camera-control'] as const) {
    const { input, template, target } = p0bCase('B'), server = new MockComfyTransport(template, target);
    const result = await executeGenerationMock({ ...input, requiredCapabilities: [capability] }, clientFor(server));
    assert.equal(result.status, 'REJECTED'); assert.equal(result.diagnostics[0].code, 'GEN_CAPABILITY_UNSUPPORTED'); assert.equal(server.calls.length, 0);
  }
  const { input, template, target } = p0bCase('A'); delete target.models[template.profile.requiredCheckpoints[0]];
  const result = await executeGenerationMock(input, clientFor(new MockComfyTransport(template, target)));
  assert.equal(result.diagnostics[0].code, 'GEN_MODEL_MISSING');
});
test('P0B-GRAPH: typed source preflight diagnoses ranges, model refs, node inputs, link types and outputs', async () => {
  const { input, template, target } = p0bCase('A'), result = await executeGenerationMock(input, clientFor(new MockComfyTransport(template, target)));
  const valid = result.workflows[0], inventory = { ...target, images: result.assets.map(a => a.workerFile) };
  const edits: [((graph: ApiGraph) => void), string][] = [
    [g => { g['37'].inputs.unet_name = 'missing-secret-model'; }, 'GEN_MODEL_REFERENCE_INVALID'],
    [g => { g['3'].inputs.seed = -1; }, 'GEN_PARAMETER_RANGE_INVALID'],
    [g => { g['55'].inputs.width = 0; }, 'GEN_PARAMETER_RANGE_INVALID'],
    [g => { g['55'].inputs.length = '125'; }, 'GEN_PARAMETER_TYPE_INVALID'],
    [g => { g['3'].inputs.unknown = 1; }, 'GEN_INPUT_UNKNOWN'],
    [g => { delete g['3'].inputs.steps; }, 'GEN_INPUT_MISSING'],
    [g => { g['6'].inputs.clip = ['39', 0]; }, 'GEN_CONNECTION_TYPE_INVALID'],
    [g => { g['6'].inputs.clip = ['38', 9]; }, 'GEN_CONNECTION_TYPE_INVALID'],
    [g => { g['58'].class_type = 'CLIPTextEncode'; }, 'GEN_OUTPUT_NODE_INVALID'],
    [g => { delete g['58']; }, 'GEN_OUTPUT_NODE_INVALID'],
  ];
  for (const [edit, code] of edits) { const graph = structuredClone(valid.graph); edit(graph);
    assert.ok(preflightBoundWorkflow({ ...valid, graph }, template, inventory).some(d => d.code === code), code); }
  const disconnected = structuredClone(valid.graph); disconnected['3'].inputs.positive = ['7', 0];
  assert.ok(preflightBoundWorkflow({ ...valid, graph: disconnected }, template, inventory).some(d => d.code === 'GEN_BINDING_DISCONNECTED'));
});
test('P0B-TRANSPORT: submission, execution, missing metadata, malformed and timeout failures retain safe stage diagnostics', async () => {
  for (const failure of ['submission', 'execution', 'missing-output', 'malformed', 'timeout'] as const) {
    const { input, template, target } = p0bCase('A'), server = new MockComfyTransport(template, target, failure);
    const result = await executeGenerationMock(input, clientFor(server, 15));
    assert.equal(result.status, 'REJECTED'); assert.equal(result.states.mockExecuted, false); assert.equal(result.externalExecution, false);
    assert.equal(result.diagnostics.length, 1); assert.ok(result.diagnostics[0].code.startsWith('COMFY_'));
    assert.equal(result.states.productionExecutionAuthorized, false);
  }
});
test('P0B-DUPLICATES: mock rejects repeated graph locally, client does not auto retry or assert durable idempotency', async () => {
  const { input, template, target } = p0bCase('A'), server = new MockComfyTransport(template, target), client = clientFor(server);
  const result = await executeGenerationMock(input, client);
  await assert.rejects(client.submit(result.workflows[0]), { code: 'COMFY_HTTP_409' });
  assert.equal(server.calls.filter(c => c.path === '/prompt').length, 4);
});
test('P0B-INPUT: malformed specs, invalid source facts/timeline/assets, FPS/dimensions and extra fields reject', async () => {
  const { input, template, target } = p0bCase('A');
  for (const spec of [{}, { ...(input.spec as object), format: 'v999' }, { ...(input.spec as object), extra: true },
    { ...(input.spec as object), shots: [] }, { ...(input.spec as object), shots: 'invalid-type' }]) {
    const server = new MockComfyTransport(template, target), result = await executeGenerationMock({ ...input, spec }, clientFor(server));
    assert.equal(result.status, 'REJECTED'); assert.equal(result.diagnostics[0].stage, 'spec'); assert.equal(server.calls.length, 0);
  }
  const badAssets = await executeGenerationMock({ ...input, assets: [{ ...input.assets[0], bytes: Buffer.from('wrong') }] }, clientFor(new MockComfyTransport(template, target)));
  assert.equal(badAssets.diagnostics[0].code, 'GEN_ASSET_BYTES_INVALID');
  for (const change of [{ fps: 24 }, { width: 512 }]) {
    const result = await executeGenerationMock({ ...input, binding: { ...input.binding, ...change } }, clientFor(new MockComfyTransport(template, target)));
    assert.equal(result.status, 'REJECTED'); assert.ok(['GEN_FPS_UNSUPPORTED', 'GEN_RESOLUTION_UNSUPPORTED'].includes(result.diagnostics[0].code));
  }
  const limited = p0bWorkflowFixture(); limited.template.profile.maxFrames = 81;
  const limit = await executeGenerationMock({ ...input, registry: new ModelCapabilityRegistry([limited.template]) }, clientFor(new MockComfyTransport(limited.template, limited.target)));
  assert.equal(limit.diagnostics[0].code, 'GEN_DURATION_UNSUPPORTED');
});
test('P0B-IDENTITY: product replacement instructions must not reach a bound graph', () => {
  const { row } = p0bCase('A'), changed = structuredClone(row.draft);
  changed.shots[0].visualPrompt = 'Replace the product with a different brand.';
  const { provider, model, promptVersion, configurationVersion, simulated } = row.spec.provenance;
  assert.throws(() => validateAdaptiveGenerationDraft(row.input.context, { targetCapabilityId: row.spec.targetCapabilityId },
    { provider, model, promptVersion, configurationVersion, simulated }, changed), { code: 'GEN_IDENTITY_CONFLICT' });
});
test('P0B-REVIEW-PARAMETERS: executable graph values must match profile/metadata, including frame grid and sampling', async () => {
  const { input, template, target } = p0bCase('A'), result = await executeGenerationMock(input, clientFor(new MockComfyTransport(template, target)));
  const workflow = result.workflows[0], inventory = { ...target, images: result.assets.map(a => a.workerFile) };
  for (const [node, field, value, code] of [['57', 'fps', 30, 'GEN_FPS_UNSUPPORTED'], ['55', 'width', 640, 'GEN_RESOLUTION_UNSUPPORTED'],
    ['55', 'length', 126, 'GEN_FRAME_CONFIGURATION_INVALID'], ['55', 'length', 129, 'GEN_FRAME_CONFIGURATION_INVALID'],
    ['3', 'seed', 43, 'GEN_SAMPLING_CONFIGURATION_INVALID']] as const) {
    const graph = structuredClone(workflow.graph); graph[node].inputs[field] = value;
    assert.ok(preflightBoundWorkflow({ ...workflow, graph }, template, inventory).some(d => d.code === code));
  }
});
test('P0B-REVIEW-DECODE: header-valid but corrupt PNG is rejected before upload or submission', async () => {
  const { input, row, template, target } = p0bCase('A');
  const png = await sharp(input.assets[0].bytes).png().toBuffer(), truncated = png.subarray(0, 100);
  assert.equal((await sharp(truncated).metadata()).format, 'png');
  await assert.rejects(sharp(truncated).raw().toBuffer());
  const source = structuredClone(row.input.context); source.assets[0].sha256 = sha256(truncated); source.assets[0].mediaType = 'image/png';
  const { provider, model, promptVersion, configurationVersion, simulated } = row.spec.provenance;
  const spec = validateAdaptiveGenerationDraft(source, input.compilation, { provider, model, promptVersion, configurationVersion, simulated }, row.draft);
  const server = new MockComfyTransport(template, target);
  const result = await executeGenerationMock({ ...input, context: source, spec, assets: [{ assetId: source.assets[0].id, bytes: truncated }] }, clientFor(server));
  assert.equal(result.diagnostics[0].code, 'GEN_ASSET_BYTES_INVALID'); assert.equal(server.calls.length, 0);
});
test('P0B-REVIEW-ISOLATION: mock clients reject real-looking endpoints; no global network fallback is used', async () => {
  let unexpected = 0; const original = globalThis.fetch;
  globalThis.fetch = async () => { unexpected++; throw new Error('External network forbidden in P0-B.'); };
  try {
    assert.throws(() => new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://gpu.example.com', fetch: async () => new Response() }), { code: 'COMFY_CONFIGURATION' });
    assert.throws(() => new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://comfy.invalid', fetch: globalThis.fetch }), { code: 'COMFY_CONFIGURATION' });
    const { input, template, target } = p0bCase('C');
    const result = await executeGenerationMock(input, clientFor(new MockComfyTransport(template, target)));
    assert.equal(result.status, 'MOCK_EXECUTED'); assert.equal(unexpected, 0);
  } finally { globalThis.fetch = original; }
});
test('P0B-SEMANTICS: source facts/domain/timeline and generated claims/camera conflicts fail before transport', async () => {
  for (const edit of [(c: ReturnType<typeof p0bCase>['source']) => { c.profile.facts.name = ''; },
    (c: ReturnType<typeof p0bCase>['source']) => { Object.assign(c.profile.facts, { category: 'Automotive' }); },
    (c: ReturnType<typeof p0bCase>['source']) => { Object.assign(c.setup, { objective: 'Unapproved objective' }); },
    (c: ReturnType<typeof p0bCase>['source']) => { c.profile.facts.summary += ' Flexible squeeze tube.'; },
    (c: ReturnType<typeof p0bCase>['source']) => { c.approvedScript.content.scenes[1].startSeconds += 1; }]) {
    const { input, source, template, target } = p0bCase('A'), changed = structuredClone(source); edit(changed);
    const server = new MockComfyTransport(template, target), result = await executeGenerationMock({ ...input, context: changed }, clientFor(server));
    assert.equal(result.status, 'REJECTED'); assert.equal(result.diagnostics[0].stage, 'spec'); assert.equal(server.calls.length, 0);
  }
  for (const text of ['Guaranteed clinical cure.', 'Contains niacinamide.', 'Orbit the camera around the bottle.']) {
    const { input, row, template, target } = p0bCase('A'), changed = structuredClone(row.spec); changed.shots[0].visualPrompt = text;
    const server = new MockComfyTransport(template, target), result = await executeGenerationMock({ ...input, spec: changed }, clientFor(server));
    assert.equal(result.status, 'REJECTED'); assert.equal(result.diagnostics[0].stage, 'spec'); assert.equal(server.calls.length, 0);
  }
});
test('P0B-UNREPRESENTABLE: valid millisecond timeline fails exact frame timing instead of retiming', async () => {
  const { input, row, template, target } = p0bCase('A'), source = structuredClone(row.input.context);
  source.approvedScript.content.scenes[0].endSeconds = 5.001; source.approvedScript.content.scenes[1].startSeconds = 5.001;
  const { provider, model, promptVersion, configurationVersion, simulated } = row.spec.provenance;
  const spec = validateAdaptiveGenerationDraft(source, input.compilation, { provider, model, promptVersion, configurationVersion, simulated }, row.draft);
  const result = await executeGenerationMock({ ...input, context: source, spec }, clientFor(new MockComfyTransport(template, target)));
  assert.equal(result.diagnostics[0].code, 'GEN_DURATION_UNSUPPORTED'); assert.equal(spec.shots[0].endSeconds, 5.001);
});
test('P0B-SAFE-DIAGNOSTICS: invalid model values and unrelated graph keys do not echo secrets', async () => {
  const { input, template, target } = p0bCase('A'), result = await executeGenerationMock(input, clientFor(new MockComfyTransport(template, target)));
  const workflow = result.workflows[0], graph = structuredClone(workflow.graph), secret = 'do-not-expose-private-value';
  graph['37'].inputs.unet_name = secret; graph['3'].inputs[secret] = secret;
  const issues = preflightBoundWorkflow({ ...workflow, graph }, template, { ...target, images: result.assets.map(a => a.workerFile) });
  assert.ok(issues.length); assert.ok(!JSON.stringify(issues).includes(secret));
});
test('P0B-PINNED-RESEARCH: original448x768/24FPS/81frame configuration is not silently promoted for9:16/5s shots', async () => {
  const { input } = p0bCase('A'), { template, target } = p0bWorkflowFixture();
  const stage = researchRuntime.stages.B;
  template.profile.resolutions = [{ width: stage.width, height: stage.height }]; template.profile.fps = stage.fps;
  template.profile.maxFrames = stage.frames; target.fps = [stage.fps];
  const server = new MockComfyTransport(template, target);
  const result = await executeGenerationMock({ ...input, registry: new ModelCapabilityRegistry([template]), target,
    binding: { ...input.binding, width: stage.width, height: stage.height, fps: stage.fps } }, clientFor(server));
  assert.equal(result.status, 'REJECTED'); assert.equal(result.diagnostics[0].code, 'GEN_RESOLUTION_UNSUPPORTED');
  assert.equal(server.calls.filter(c => c.path === '/prompt').length, 0);
});
