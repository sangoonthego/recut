import assert from 'node:assert/strict';
import { test } from 'node:test';
import base from './fixtures/generation-context-v1/serum-minimal/generation-context.json';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { compileAdaptiveGeneration } from '../src/generation-preparation/adaptive-compiler';
import { digest } from '../src/generation-preparation/generation-spec';
import { adaptGenerationSpec, BUILTIN_MODEL_STATUS, ModelCapabilityRegistry, validateApiGraph,
  type ApiGraph, type ModelCapabilityProfile, type WorkflowTemplate } from '../src/generation-preparation/model-adapter';
import { ComfyUIClientAdapter } from '../src/generation-preparation/comfyui-client';

/** Invented protocol fixture, never a WAN/LTX graph or a runnable model claim. */
function template(): WorkflowTemplate {
  const api: ApiGraph = {
    settings: { class_type: 'FixtureVideoSettings', inputs: { prompt: '', width: 360, height: 640, frames: 60, fps: 24, seed: 42,
      steps: 20, sampler: 'fixture-sampler', scheduler: 'fixture-scheduler', negative: '', image: 'product.png' } },
    output: { class_type: 'FixtureVideoOutput', inputs: { source: ['settings', 0], prefix: 'mock-video' } },
  };
  const binding = (input: string, type: 'string' | 'number' = 'number') => ({ nodeId: 'settings', classType: 'FixtureVideoSettings', input, type });
  const profile: ModelCapabilityProfile = { id: 'fixture-video-v1', model: 'fixture-only', checkpointRevision: 'fixture-revision', templateVersion: 'fixture-v1',
    verification: 'fixture', evidence: ['Hand-authored offline binding fixture; no real model/node/runtime evidence.'], templateSha256: digest(api),
    capabilities: { textToVideo: false, imageToVideo: true, maxReferences: 1, negativePrompt: true,
      audio: false, multiShot: false, firstLastFrame: false, cameraControl: 'prompt-only' },
    resolutions: [{ width: 360, height: 640 }], fps: 24, minFrames: 1, maxFrames: 200, frameStep: 1, frameOffset: 0,
    sampling: { seed: 42, steps: 20, sampler: 'fixture-sampler', scheduler: 'fixture-scheduler' }, requiredCustomNodes: ['FixtureVideoSettings', 'FixtureVideoOutput'],
    requiredCheckpoints: ['fixture-only-no-checkpoint'], outputNodes: [{ nodeId: 'output', classType: 'FixtureVideoOutput' }],
    bindings: { prompt: binding('prompt', 'string'), width: binding('width'), height: binding('height'), frames: binding('frames'), fps: binding('fps'),
      seed: binding('seed'), steps: binding('steps'), sampler: binding('sampler', 'string'), scheduler: binding('scheduler', 'string'),
      negativePrompt: binding('negative', 'string'), reference: binding('image', 'string') } };
  return { api, profile };
}
async function input() {
  const source = structuredClone(base);
  source.approvedScript.content.scenes.forEach(s => {
    Object.assign(s, { visualDirection: 'Show source product.', cameraDirection: 'Static camera.' }); s.productDirection.action = 'Hold still.';
  });
  const options = { targetCapabilityId: 'fixture-video-v1' }, context = normalizeAdaptiveContext(source, options);
  const spec = await compileAdaptiveGeneration(source, options, { descriptor: { provider: 'fixture', model: 'fixture', promptVersion: 'v1', configurationVersion: 'v1', simulated: true },
    compile: async c => ({ shots: c.source.approvedScript.content.scenes.map(s => ({ sceneId: s.id, visualPrompt: 'Show source product.',
      cameraMotion: 'Static camera.', subjectMotion: 'Hold still.', pacing: 'Natural.', negativePrompt: '' })) }) });
  const config = { width: 360, height: 640, timing: 'exact' as const, mode: 'fixture' as const };
  const assets = source.assets.map(a => ({ assetId: a.id, sha256: a.sha256!, workerFile: 'product.png' }));
  return { source, context, spec, config, assets };
}
async function workflows() {
  const i = await input(); return adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), i.config, i.assets);
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const output = { filename: 'test.mp4', subfolder: 'recut', type: 'output' as const };
const client = (fetch: typeof globalThis.fetch, timeoutMs = 1000) => new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://worker.invalid', fetch,
  bearerToken: 'mock-secret', timeoutMs });

test('MA-001: deterministic graph bindings include supported prompt, camera, motion, sampling and byte-bound assets', async () => {
  const i = await input(), t = template(), registry = new ModelCapabilityRegistry([t]);
  const before = digest(t), a = adaptGenerationSpec(i.spec, i.context, registry, i.config, i.assets);
  const b = adaptGenerationSpec(i.spec, i.context, registry, i.config, i.assets);
  assert.deepEqual(a, b); assert.equal(digest(t), before);
  assert.equal(a.length, i.spec.shots.length); assert.equal(a[0].frames, 60); assert.equal(a[0].trimTailSeconds, 0);
  assert.match(String(a[0].graph.settings.inputs.prompt), /Camera: Static camera/);
  assert.match(String(a[0].graph.settings.inputs.prompt), /Subject motion: Hold still/);
  assert.equal(a[0].graph.settings.inputs.image, 'product.png'); assert.equal(a[0].graph.settings.inputs.steps, 20);
  assert.equal(a[0].graph.settings.inputs.sampler, 'fixture-sampler'); assert.equal(a[0].submissionReady, false);
  assert.equal(a[0].fixture, true); assert.equal(Object.isFrozen(a[0].graph.settings.inputs), true);
});
test('MA-002: empty production registry, missing models and fixture routes never silently execute or switch', async () => {
  const i = await input(); assert.ok(BUILTIN_MODEL_STATUS.every(p => p.status === 'UNAVAILABLE'));
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry(), i.config, i.assets), { code: 'GEN_MODEL_UNAVAILABLE' });
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), { ...i.config, mode: 'production' }, i.assets), { code: 'GEN_WORKFLOW_UNVERIFIED' });
});
test('MA-003: hash, output node, missing binding node, wrong class/input/type and duplicate binding mismatch reject', async () => {
  const i = await input();
  for (const mutate of [
    (t: WorkflowTemplate) => { t.profile.bindings.prompt.nodeId = 'missing'; },
    (t: WorkflowTemplate) => { t.profile.bindings.prompt.classType = 'WrongClass'; },
    (t: WorkflowTemplate) => { t.profile.bindings.prompt.input = 'missing'; },
    (t: WorkflowTemplate) => { t.profile.bindings.width.type = 'string'; },
    (t: WorkflowTemplate) => { t.profile.bindings.negativePrompt = t.profile.bindings.prompt; },
  ]) {
    const t = template(); mutate(t);
    assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([t]), i.config, i.assets), /GEN_BINDING/);
  }
  const wrongHash = template(); wrongHash.api.settings.inputs.width = 1;
  assert.throws(() => new ModelCapabilityRegistry([wrongHash]), { code: 'GEN_TEMPLATE_HASH_MISMATCH' });
  const wrongOutput = template(); wrongOutput.profile.outputNodes[0].classType = 'Wrong';
  assert.throws(() => new ModelCapabilityRegistry([wrongOutput]), { code: 'GEN_OUTPUT_NODE_INVALID' });
});
test('MA-004: unsupported resolution/aspect, negative channel, multiple references and corrupted assets reject', async () => {
  const i = await input();
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), { ...i.config, width: 512 }, i.assets), { code: 'GEN_RESOLUTION_UNSUPPORTED' });
  const negative = structuredClone(i.spec); negative.shots[0].negativePrompt = 'blur';
  const t = template(); t.profile.capabilities.negativePrompt = false;
  assert.throws(() => adaptGenerationSpec(negative, i.context, new ModelCapabilityRegistry([t]), i.config, i.assets), { code: 'GEN_CAPABILITY_UNSUPPORTED' });
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), i.config, []), { code: 'GEN_ASSET_UNRESOLVED' });
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), i.config, [{ ...i.assets[0], sha256: 'bad' }]), { code: 'GEN_ASSET_UNRESOLVED' });
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([template()]), i.config, [{ ...i.assets[0], workerFile: '../secret' }]), { code: 'GEN_WORKER_FILE_INVALID' });
  const bad = template(); bad.profile.capabilities.imageToVideo = false;
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([bad]), i.config, i.assets), { code: 'GEN_CAPABILITY_UNSUPPORTED' });
});
test('MA-005: frame constraints require explicit tail trim without retiming original storyboard', async () => {
  const i = await input(), t = template(); t.profile.frameStep = 4; t.profile.frameOffset = 1;
  const registry = new ModelCapabilityRegistry([t]);
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, registry, i.config, i.assets), { code: 'GEN_DURATION_UNSUPPORTED' });
  const r = adaptGenerationSpec(i.spec, i.context, registry, { ...i.config, timing: 'trim-tail' }, i.assets);
  assert.equal(r[0].frames, 61); assert.equal(r[0].targetDurationSeconds, 2.5); assert.ok(r[0].trimTailSeconds > 0);
  assert.equal(i.spec.shots[0].endSeconds, 2.5);
  const short = template(); short.profile.maxFrames = 10;
  assert.throws(() => adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([short]), i.config, i.assets), { code: 'GEN_DURATION_UNSUPPORTED' });
});
test('MA-006: malformed UI graphs, dangling edges and cycles fail graph validation', () => {
  for (const graph of [{ nodes: [] }, {}, { a: { class_type: 'Fixture', inputs: { x: ['missing', 0] } } },
    { a: { class_type: 'Fixture', inputs: { x: ['a', 0] } } }, { a: { class_type: 'Fixture', inputs: { x: Infinity } } }])
    assert.throws(() => validateApiGraph(graph));
});
test('CT-001: injected mock upload → submit → bounded history → retrieve records bytes without video quality claims', async () => {
  const calls: string[] = [], bound = (await workflows())[0]; let polls = 0;
  const c = client(async (url, init) => {
    const path = new URL(String(url)).pathname; calls.push(path);
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer mock-secret'); assert.equal(init?.redirect, 'error');
    if (path === '/upload/image') { assert.ok(init?.body instanceof FormData); return json({ name: 'product.png', subfolder: '', type: 'input' }); }
    if (path === '/prompt') { assert.deepEqual(JSON.parse(String(init?.body)), { prompt: bound.graph }); return json({ prompt_id: 'mock-prompt', number: 0, node_errors: {} }); }
    if (path.startsWith('/history')) { polls++; return json(polls === 1 ? {} : { 'mock-prompt': { status: { completed: true, status_str: 'success' }, outputs: { output: { videos: [output] } } } }); }
    return new Response(new Uint8Array([1, 2, 3]));
  });
  const upload = await c.uploadImage(new Uint8Array([3, 2, 1]), 'product.png'); assert.equal(upload.mock, true);
  const accepted = await c.submit(bound); assert.equal(accepted.promptId, 'mock-prompt');
  const outputs = await c.waitForOutputs(accepted.promptId, bound.outputNodeIds, { maxPolls: 3, intervalMs: 0 });
  assert.deepEqual(outputs, [output]); const artifact = await c.retrieve(outputs[0]);
  assert.equal(artifact.bytes.length, 3); assert.equal(artifact.qualityValidated, false); assert.equal(artifact.mock, true);
  assert.deepEqual(calls, ['/upload/image', '/prompt', '/history/mock-prompt', '/history/mock-prompt', '/view']);
});
test('CT-002: transport errors sanitize secrets, never retry submission, reject node errors and unbound graphs', async () => {
  const bound = (await workflows())[0];
  for (const status of [401, 429, 500]) {
    let count = 0;
    await assert.rejects(client(async () => { count++; return json({ error: 'mock-secret raw stack' }, status); }).submit(bound), { code: `COMFY_HTTP_${status}` });
    assert.equal(count, 1);
  }
  await assert.rejects(client(async () => json({ prompt_id: 'id', number: 0, node_errors: { '1': { stack: 'secret' } } })).submit(bound), { code: 'COMFY_GRAPH_REJECTED' });
  await assert.rejects(client(async () => json({})).submit({ ...bound, graphSha256: 'bad' }), { code: 'COMFY_WORKFLOW_INVALID' });
});
test('CT-003: polling is bounded and failed/missing/malformed outputs are never returned as success', async () => {
  let count = 0, pauses = 0;
  await assert.rejects(client(async () => { count++; return json({}); }).waitForOutputs('id', ['output'], { maxPolls: 3, intervalMs: 0 }, async () => { pauses++; }), { code: 'COMFY_POLL_EXHAUSTED' });
  assert.equal(count, 3); assert.equal(pauses, 2);
  for (const [entry, code] of [
    [{ status: { completed: false, status_str: 'error' }, outputs: {} }, 'COMFY_EXECUTION_FAILED'],
    [{ status: { completed: true, status_str: 'success' }, outputs: { output: {} } }, 'COMFY_OUTPUT_MISSING'],
    [{ status: { completed: true, status_str: 'success' }, outputs: { output: { videos: [{ ...output, filename: '../secret' }] } } }, 'COMFY_OUTPUT_INVALID'],
  ] as const) await assert.rejects(client(async () => json({ id: entry })).waitForOutputs('id', ['output'], { maxPolls: 1, intervalMs: 0 }), { code });
});
test('CT-004: configured timeout aborts requests; unsafe endpoints and poll budgets reject before fetch', async () => {
  const c = client(async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError')));
  }), 15);
  await assert.rejects(c.waitForOutputs('id', ['output'], { maxPolls: 1, intervalMs: 0 }), { code: 'COMFY_TIMEOUT' });
  for (const endpoint of ['http://worker.invalid', 'https://user:secret@worker.invalid', 'https://worker.invalid?secret=true'])
    assert.throws(() => new ComfyUIClientAdapter({ mode: 'mock', endpoint, fetch: async () => json({}) }), { code: 'COMFY_CONFIGURATION' });
  await assert.rejects(c.waitForOutputs('id', ['output'], { maxPolls: Infinity, intervalMs: 0 }), { code: 'COMFY_POLL_BUDGET_INVALID' });
});
test('CT-005: response size and malformed JSON fail closed', async () => {
  const c = new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://worker.invalid', fetch: async () => new Response('too-large'), maxResponseBytes: 2 });
  await assert.rejects(c.waitForOutputs('id', ['output'], { maxPolls: 1, intervalMs: 0 }), { code: 'COMFY_RESPONSE_TOO_LARGE' });
  await assert.rejects(client(async () => new Response('not-json')).waitForOutputs('id', ['output'], { maxPolls: 1, intervalMs: 0 }), { code: 'COMFY_RESPONSE_INVALID' });
});
test('MA-REVIEW-01: unaligned minimum frame count is rounded up to profile congruence', async () => {
  const i = await input(), t = template(); t.profile.minFrames = 62; t.profile.frameStep = 4; t.profile.frameOffset = 1;
  const result = adaptGenerationSpec(i.spec, i.context, new ModelCapabilityRegistry([t]), { ...i.config, timing: 'trim-tail' }, i.assets);
  assert.equal(result[0].frames, 65); assert.equal((result[0].frames - 1) % 4, 0);
});
test('CT-REVIEW-01: ignored fetch abort and stalled response body settle at the configured deadline', async () => {
  for (const fetch of [async () => new Promise<Response>(() => {}),
    async () => new Response(new ReadableStream<Uint8Array>({ start() {} }))]) {
    await assert.rejects(client(fetch, 10).retrieve(output), { code: 'COMFY_TIMEOUT' });
  }
});
