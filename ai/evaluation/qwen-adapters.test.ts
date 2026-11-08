import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creativeAngleProvider } from '../providers/creative-angle';
import { controlScriptProvider } from '../providers/control-script';
import { QWEN_BASE_URL, QWEN_MODEL } from '../providers/qwen-chat';
import { qwenAngleTemplate, eligibleAngleTypes } from '../capabilities/creative-angle-generation';
import { realAngleFixture } from './creative-angle-real-fixtures';
import { controlScriptFixture } from './control-script-fixtures';
import { ControlScriptError, DeterministicControlScriptProvider, generateControlScript } from '../capabilities/control-script-generation';
import { generateCreativeAnglesWithProvider, CreativeAngleError } from '../capabilities/creative-angle-real';

function response(content: string, finishReason = 'stop', status = 200): Response {
  return new Response(status === 200 ? JSON.stringify({ id: 'offline', object: 'chat.completion', created: 1,
    model: QWEN_MODEL, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }] })
    : JSON.stringify({ error: { message: 'private upstream diagnostic' } }),
  { status, headers: { 'Content-Type': 'application/json' } });
}

test('QAI-TC-002: Qwen selects three eligible fixed templates without supplying candidate prose', async () => {
  const fixture = realAngleFixture('serum', 'vi');
  const original = structuredClone(fixture.input);
  let calls = 0;
  const provider = creativeAngleProvider({ provider: 'qwen', apiKey: 'offline-only', fetch: async (url, options) => {
    calls++;
    assert.equal(String(url), `${QWEN_BASE_URL}/chat/completions`);
    const request = JSON.parse(String(options?.body));
    assert.equal(request.model, QWEN_MODEL);
    assert.deepEqual(request.response_format, { type: 'json_object' });
    assert.ok(request.max_tokens <= 500);
    assert.equal(request.messages[1].content, JSON.stringify(original));
    assert.match(request.messages[0].content, /three distinct eligible template types/);
    return response(JSON.stringify({ angleTypes: ['demo', 'benefit', 'ingredient'] }));
  } });
  const result = await generateCreativeAnglesWithProvider(fixture.input, provider);
  assert.equal(calls, 1);
  assert.deepEqual(result.candidates.map(c => c.angleType), ['demo', 'benefit', 'ingredient']);
  assert.deepEqual(result.candidates, ['demo', 'benefit', 'ingredient'].map(type => qwenAngleTemplate(fixture.input,
    type as 'demo' | 'benefit' | 'ingredient')));
  assert.ok(result.candidates.every(c => eligibleAngleTypes(fixture.input).includes(c.angleType)));
  assert.equal(result.provenance.provider, 'xkiro-qwen');
  assert.equal(result.provenance.simulated, false);
  assert.deepEqual(fixture.input, original);
  assert.doesNotMatch(JSON.stringify(result), /offline-only/);
});

test('Qwen Script preserves frozen structure and rejects truncated provider content', async () => {
  const input = controlScriptFixture();
  const content = (await new DeterministicControlScriptProvider().generate(input)).content;
  const provider = controlScriptProvider({ provider: 'qwen', apiKey: 'offline-only', fetch: async (_url, options) => {
    const request = JSON.parse(String(options?.body));
    assert.equal(request.model, QWEN_MODEL);
    assert.equal(request.max_tokens, 12000);
    assert.match(request.messages[0].content, /Do not return expectedRevision/);
    assert.match(request.messages[0].content, /ControlScriptContent JSON object/);
    return response(JSON.stringify(content));
  } });
  const result = await generateControlScript(input, provider);
  assert.deepEqual(result.content, content);
  assert.equal(result.provenance.provider, 'xkiro-qwen');
  assert.equal(result.provenance.simulated, false);

  const truncated = controlScriptProvider({ provider: 'qwen', apiKey: 'offline-only',
    fetch: async () => response(JSON.stringify(content), 'length') });
  await assert.rejects(generateControlScript(input, truncated), (error: unknown) =>
    error instanceof Error && 'kind' in error && error.kind === 'invalid-output');
});

test('QAI-TC-004: Qwen Script projects only a complete one-based scene order sequence', async () => {
  const input = controlScriptFixture();
  const canonical = (await new DeterministicControlScriptProvider().generate(input)).content;
  const oneBased = structuredClone(canonical);
  oneBased.scenes.forEach((scene, index) => { scene.order = index + 1; });
  const provider = controlScriptProvider({ provider: 'qwen', apiKey: 'offline-only',
    fetch: async () => response(JSON.stringify(oneBased)) });
  const result = await generateControlScript(input, provider);
  assert.deepEqual(result.content, canonical);
  assert.deepEqual(oneBased.scenes.map(scene => scene.order), canonical.scenes.map(scene => scene.order + 1));
  assert.equal(result.provenance.configurationVersion, 'control-script-qwen-chat-v3');

  for (const orders of [[0, 0, 2], [1, 3, 2], [2, 1, 3]]) {
    const invalid = structuredClone(canonical);
    orders.forEach((order, index) => { invalid.scenes[index].order = order; });
    const rejected = controlScriptProvider({ provider: 'qwen', apiKey: 'offline-only',
      fetch: async () => response(JSON.stringify(invalid)) });
    await assert.rejects(generateControlScript(input, rejected), (error: unknown) =>
      error instanceof ControlScriptError && error.kind === 'invalid-output');
  }
});

test('QAI-TC-003: Qwen Angle rejects invalid selections and sanitizes failures without fallback', async () => {
  const { input } = realAngleFixture();
  for (const [body, expected] of [['not-json', 'malformed-output'],
    ['{"angleTypes":["demo","demo","ingredient"]}', 'invalid-output'],
    ['{"angleTypes":["demo","benefit","not-a-template"]}', 'invalid-output'],
    ['{"angleTypes":["demo","benefit","ingredient"],"prose":"invented"}', 'invalid-output']] as const) {
    const provider = creativeAngleProvider({ provider: 'qwen', apiKey: 'offline-only', fetch: async () => response(body) });
    await assert.rejects(generateCreativeAnglesWithProvider(input, provider),
      (error: unknown) => error instanceof CreativeAngleError && error.kind === expected);
  }
  for (const [status, kind, transient] of [[401, 'provider-configuration', false], [429, 'provider-error', true]] as const) {
    const provider = creativeAngleProvider({ provider: 'qwen', apiKey: 'offline-only', fetch: async () => response('', 'stop', status) });
    await assert.rejects(generateCreativeAnglesWithProvider(input, provider), (error: unknown) => {
      assert.ok(error instanceof CreativeAngleError);
      assert.equal(error.kind, kind); assert.equal(error.transient, transient);
      assert.doesNotMatch(error.message, /private upstream/);
      return true;
    });
  }
  assert.throws(() => creativeAngleProvider({ provider: 'qwen', apiKey: '' }),
    (error: unknown) => error instanceof CreativeAngleError && error.kind === 'provider-configuration');
});
