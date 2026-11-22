import assert from 'node:assert/strict';
import { test } from 'node:test';
import base from './fixtures/generation-context-v1/serum-minimal/generation-context.json';
import { GeminiGenerationProvider } from '../providers/generation-gemini';
import { compileAdaptiveGeneration } from '../src/generation-preparation/adaptive-compiler';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { GENERATION_PROMPT_VERSION } from '../prompts/generation';

const key = 'mock-generation-key', model = 'gemini-3.8-flash'; // Existing test convention, not a live model assertion.
function fixture() {
  const c = structuredClone(base);
  for (const scene of c.approvedScript.content.scenes) {
    Object.assign(scene, { visualDirection: 'Show the supplied product packaging.', cameraDirection: 'Static camera.' });
    scene.productDirection.action = 'Hold still.';
  }
  return c;
}
const options = { targetCapabilityId: 'fixture-video-v1' };
const content = () => ({ shots: fixture().approvedScript.content.scenes.map(s => ({ sceneId: s.id,
  visualPrompt: 'Show the supplied product packaging.', cameraMotion: 'Static camera.',
  subjectMotion: 'Hold still.', pacing: 'Natural pacing.', negativePrompt: '' })) });
const sdk = (value: unknown = content()) => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(value) }] } }] });
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

test('GG-001: installed SDK uses existing config, full context, JSON schema and one attempt; real descriptor stays honest under mock fetch', async () => {
  let calls = 0;
  const provider = new GeminiGenerationProvider({ apiKey: key, model, fetch: async (url, init) => {
    calls++; assert.match(String(url), /generativelanguage.googleapis.com/);
    assert.equal(new Headers(init?.headers).get('x-goog-api-key'), key);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
    assert.ok(JSON.stringify(body.contents).includes(fixture().approvedScript.id));
    assert.ok(JSON.stringify(body.systemInstruction).includes('Do not infer style from product category'));
    return response(sdk());
  } });
  const result = await compileAdaptiveGeneration(fixture(), options, provider);
  assert.equal(calls, 1); assert.equal(result.provenance.provider, 'gemini');
  assert.equal(result.provenance.model, model); assert.equal(result.provenance.promptVersion, GENERATION_PROMPT_VERSION);
  assert.equal(result.provenance.simulated, false); assert.equal(result.executionReady, false);
});
test('GG-002: invalid context/configuration makes no requests', async () => {
  for (const config of [{ apiKey: '', model }, { apiKey: key, model: '' }, { apiKey: key, model, timeoutMs: Infinity },
    { apiKey: key, model, timeoutMs: 120001 }]) assert.throws(() => new GeminiGenerationProvider(config), { code: 'GEN_GEMINI_CONFIGURATION' });
  let calls = 0;
  const provider = new GeminiGenerationProvider({ apiKey: key, model, fetch: async () => { calls++; return response(sdk()); } });
  await assert.rejects(compileAdaptiveGeneration({}, options, provider), { code: 'GEN_CONTEXT_INVALID' });
  assert.equal(calls, 0);
});
test('GG-003: malformed/truncated/blocked/multiple/nontext/schema-invalid output rejects with no repair', async () => {
  const cases: [unknown, string][] = [
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{bad' }] } }] }, 'GEN_GEMINI_MALFORMED_OUTPUT'],
    [{ candidates: [{ finishReason: 'MAX_TOKENS' }] }, 'GEN_GEMINI_INCOMPLETE'],
    [{ promptFeedback: { blockReason: 'SAFETY' } }, 'GEN_GEMINI_SAFETY_BLOCKED'],
    [{ candidates: [...sdk().candidates, ...sdk().candidates] }, 'GEN_GEMINI_INCOMPLETE'],
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AA==' } }] } }] }, 'GEN_GEMINI_INVALID_OUTPUT'],
    [sdk({ shots: [], extra: 'untrusted' }), 'GEN_DRAFT_INVALID'],
  ];
  for (const [body, code] of cases) {
    let calls = 0;
    const provider = new GeminiGenerationProvider({ apiKey: key, model, fetch: async () => { calls++; return response(body); } });
    await assert.rejects(compileAdaptiveGeneration(fixture(), options, provider), { code }); assert.equal(calls, 1);
  }
});
test('GG-004: HTTP errors are sanitized and SDK retries disabled', async () => {
  for (const status of [400, 401, 403, 404, 429, 503]) {
    let calls = 0;
    const provider = new GeminiGenerationProvider({ apiKey: key, model, fetch: async () => {
      calls++; return response({ error: { message: key + ' secret vendor stack' } }, status);
    } });
    await assert.rejects(provider.compile(normalizeAdaptiveContext(fixture(), options)), (error: Error) => {
      assert.ok(!JSON.stringify(error).includes(key)); assert.ok(!error.message.includes('vendor'));
      return error.message.startsWith('GEN_GEMINI_');
    });
    assert.equal(calls, 1);
  }
});
test('GG-005: SDK timeout aborts injected transport with one request', async () => {
  let calls = 0;
  const provider = new GeminiGenerationProvider({ apiKey: key, model, timeoutMs: 15, fetch: async (_url, init) => {
    calls++;
    return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  } });
  await assert.rejects(compileAdaptiveGeneration(fixture(), options, provider), { code: 'GEN_GEMINI_TIMEOUT' }); assert.equal(calls, 1);
});
test('GG-006: schema-valid hallucinations are rejected after SDK response and never become specs', async () => {
  const draft = content(); draft.shots[0].visualPrompt = 'A guaranteed cure with niacinamide.';
  const provider = new GeminiGenerationProvider({ apiKey: key, model, fetch: async () => response(sdk(draft)) });
  await assert.rejects(compileAdaptiveGeneration(fixture(), options, provider), { code: 'GEN_UNSUPPORTED_CLAIM' });
});
