import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GroqGenerationProvider, GROQ_GENERATION_MODEL, groqGenerationResponseSchema, validateGroqGenerationSchema } from '../providers/generation-groq';
import { generationProvider } from '../providers/generation';
import { adaptiveLiveFixture, LIVE_COMPILATION_OPTIONS } from './adaptive-generation-live';
import { compileAdaptiveGeneration, validateAdaptiveGenerationDraft } from '../src/generation-preparation/adaptive-compiler';
import capturedGroqReport from './adaptive-generation-groq-report.json';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { generationResponseSchema } from '../prompts/generation';

const key = 'mock-groq-generation-key';
const context = () => normalizeAdaptiveContext(adaptiveLiveFixture('A').context, LIVE_COMPILATION_OPTIONS);
function draft(id: 'A' | 'B' | 'C' | 'D' = 'A') {
  return { shots: adaptiveLiveFixture(id).context.approvedScript.content.scenes.map(s => ({ sceneId: s.id,
    visualPrompt: s.visualDirection, cameraMotion: s.cameraDirection!, subjectMotion: s.productDirection.action,
    pacing: 'Natural pace.', negativePrompt: '' })) };
}
const completion = (value: unknown = draft()) => ({ id: 'mock-groq', model: GROQ_GENERATION_MODEL,
  choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } }] });
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
test('GGP-001: Groq default/explicit factory configuration is injected, bounded and never falls back to Gemini', async () => {
  let calls = 0;
  const provider = generationProvider({ apiKey: key, fetch: async url => {
    calls++; assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions'); return response(completion());
  } });
  assert.equal(provider.descriptor.provider, 'groq'); assert.equal(provider.descriptor.model, GROQ_GENERATION_MODEL);
  await provider.compile(context()); assert.equal(calls, 1);
  assert.throws(() => generationProvider({ provider: 'groq', apiKey: '' }), { code: 'GEN_GROQ_KEY_MISSING' });
  assert.throws(() => generationProvider({ provider: 'groq', apiKey: key, model: 'another-model' }), { code: 'GEN_GROQ_MODEL_UNSUPPORTED' });
  for (const config of [{ timeoutMs: Infinity }, { timeoutMs: 120001 }, { maxCompletionTokens: 0 }, { maxCompletionTokens: 8193 }])
    assert.throws(() => new GroqGenerationProvider({ apiKey: key, ...config }), { code: 'GEN_GROQ_CONFIGURATION' });
});
test('GGP-002: SDK sends strict closed required schema, selected model and conservative token budget without tools/streaming', async () => {
  const provider = new GroqGenerationProvider({ apiKey: key, maxCompletionTokens: 3072, fetch: async (url, init) => {
    assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
    assert.equal(new Headers(init?.headers).get('Authorization'), `Bearer ${key}`);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, GROQ_GENERATION_MODEL); assert.equal(body.stream, false); assert.equal(body.tools, undefined);
    assert.equal(body.max_completion_tokens, 3072); assert.equal(body.reasoning_effort, 'low');
    assert.deepEqual(body.response_format, { type: 'json_schema', json_schema: { name: 'recut_generation_spec_v1', strict: true, schema: groqGenerationResponseSchema } });
    assert.ok(body.messages[0].content.includes('approved')); assert.ok(body.messages[1].content.includes('synthetic-a-script'));
    return response(completion());
  } });
  await provider.compile(context()); assert.match(provider.descriptor.configurationVersion, /tokens-3072:retries-0/);
  assert.deepEqual(groqGenerationResponseSchema, generationResponseSchema);
});
test('GGP-003: strict compatibility rejects omitted requirements and open nested objects before inference', () => {
  validateGroqGenerationSchema(groqGenerationResponseSchema);
  const omitted = structuredClone(groqGenerationResponseSchema); omitted.properties.shots.items.required.pop();
  assert.throws(() => validateGroqGenerationSchema(omitted), { code: 'GEN_GROQ_SCHEMA_INCOMPATIBLE' });
  const open = structuredClone(groqGenerationResponseSchema); open.properties.shots.items.additionalProperties = true;
  assert.throws(() => validateGroqGenerationSchema(open), { code: 'GEN_GROQ_SCHEMA_INCOMPATIBLE' });
});
test('GGP-004: actual compiler accepts Groq mocks for all four products/styles, preserving canonical source fields', async () => {
  for (const id of ['A', 'B', 'C', 'D'] as const) {
    const input = adaptiveLiveFixture(id).context;
    const spec = await compileAdaptiveGeneration(input, LIVE_COMPILATION_OPTIONS,
      new GroqGenerationProvider({ apiKey: key, fetch: async () => response(completion(draft(id))) }));
    assert.equal(spec.provenance.provider, 'groq'); assert.equal(spec.provenance.simulated, false);
    assert.deepEqual(spec.shots.map(s => [s.sceneId, s.order, s.role, s.startSeconds, s.endSeconds]),
      input.approvedScript.content.scenes.map(s => [s.id, s.order, s.functionalRole, s.startSeconds, s.endSeconds]));
    assert.equal(spec.shots[0].camera.instruction, input.approvedScript.content.scenes[0].cameraDirection);
    assert.equal(spec.executionReady, false); assert.equal(spec.reviewRequired, true);
  }
});
test('GGP-005: malformed/missing/wrong/extra content, empty completion, refusal and truncation reject', async () => {
  const malformed = completion(); malformed.choices[0].message.content = '{bad';
  const empty = completion(); empty.choices[0].message.content = '';
  const refusal = completion(); Object.assign(refusal.choices[0].message, { refusal: 'No.' });
  const length = completion(); length.choices[0].finish_reason = 'length';
  const wrongModel = { ...completion(), model: 'another-model' };
  const missing = draft(); delete (missing.shots[0] as Partial<typeof missing.shots[0]>).cameraMotion;
  const wrong = draft(); Object.assign(wrong.shots[0], { pacing: 7 });
  const extra = draft(); Object.assign(extra.shots[0], { startSeconds: 123 });
  for (const [body, code] of [[malformed, 'GEN_GROQ_MALFORMED_OUTPUT'], [empty, 'GEN_GROQ_EMPTY_OUTPUT'], [refusal, 'GEN_GROQ_REFUSAL'],
    [length, 'GEN_GROQ_INCOMPLETE'], [wrongModel, 'GEN_GROQ_MODEL_MISMATCH'], [completion(missing), 'GEN_DRAFT_INVALID'],
    [completion(wrong), 'GEN_DRAFT_INVALID'], [completion(extra), 'GEN_DRAFT_INVALID'], [{ ...completion(), choices: [] }, 'GEN_GROQ_INCOMPLETE']] as const)
    await assert.rejects(new GroqGenerationProvider({ apiKey: key, fetch: async () => response(body) }).compile(context()), { code });
});
test('GGP-006: HTTP status errors are distinct and sanitized with zero SDK retries', async () => {
  for (const [status, code] of [[400, 'GEN_GROQ_REQUEST_INVALID'], [401, 'GEN_GROQ_AUTHENTICATION'], [403, 'GEN_GROQ_PERMISSION'],
    [404, 'GEN_GROQ_MODEL_ACCESS'], [429, 'GEN_GROQ_RATE_LIMIT'], [503, 'GEN_GROQ_PROVIDER_ERROR']] as const) {
    let calls = 0;
    const provider = new GroqGenerationProvider({ apiKey: key, fetch: async () => {
      calls++; return response({ error: { message: `${key} vendor private stack` } }, status);
    } });
    await assert.rejects(provider.compile(context()), (error: Error & { code?: string }) => {
      assert.equal(error.code, code); assert.ok(!JSON.stringify(error).includes(key)); assert.ok(!error.message.includes('vendor')); return true;
    }); assert.equal(calls, 1);
  }
  await assert.rejects(new GroqGenerationProvider({ apiKey: key, fetch: async () => response({ error: { code: 'invalid_json_schema' } }, 400) }).compile(context()),
    { code: 'GEN_GROQ_SCHEMA_UNSUPPORTED' });
});
test('GGP-007: timeout and network failures are bounded and normalized', async () => {
  let calls = 0;
  const provider = new GroqGenerationProvider({ apiKey: key, timeoutMs: 15, fetch: async (_url, init) => {
    calls++; return new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError'))));
  } });
  await assert.rejects(provider.compile(context()), { code: 'GEN_GROQ_TIMEOUT' }); assert.equal(calls, 1);
  await assert.rejects(new GroqGenerationProvider({ apiKey: key, fetch: async () => { throw new TypeError('private network detail'); } }).compile(context()), { code: 'GEN_GROQ_TRANSPORT' });
});
test('GGP-008: Groq schema-valid output still undergoes claim, anatomy and camera semantic validation', async () => {
  for (const [text, code] of [['Guaranteed cure for acne.', 'GEN_UNSUPPORTED_CLAIM'], ['Squeeze the tube.', 'GEN_ANATOMY_CONFLICT'],
    ['Dolly forward.', 'GEN_CAMERA_CONFLICT']]) {
    const value = draft(); value.shots[0].visualPrompt = text;
    await assert.rejects(compileAdaptiveGeneration(adaptiveLiveFixture('A').context, LIVE_COMPILATION_OPTIONS,
      new GroqGenerationProvider({ apiKey: key, fetch: async () => response(completion(value)) })), { code });
  }
});
test('GGP-009: captured live C stationary subject under approved handheld camera revalidates without a provider call', () => {
  const row = capturedGroqReport.cases.find(c => c.caseId === 'C')!;
  assert.equal(row.errorCode, 'GEN_CAMERA_CONFLICT'); assert.equal(row.httpStatus, 200);
  const spec = validateAdaptiveGenerationDraft(row.input.context, LIVE_COMPILATION_OPTIONS, { provider: 'groq', model: row.providerModel,
    promptVersion: row.compilerPromptVersion, configurationVersion: row.providerConfigurationVersion, simulated: false }, row.draft);
  assert.equal(spec.shots[0].subjectMotion, 'static'); assert.equal(spec.shots[0].cameraMotion, 'steady handheld');
  assert.equal(spec.provenance.providerCalls, 1); assert.equal(spec.provenance.simulated, false);
});
test('GGP-010: explicit camera-directed clauses in subject motion or pacing still reject conflicting movement', async () => {
  for (const field of ['subjectMotion', 'pacing'] as const) {
    const value = draft(); value.shots[0][field] = 'The camera begins a dolly forward.';
    await assert.rejects(compileAdaptiveGeneration(adaptiveLiveFixture('A').context, LIVE_COMPILATION_OPTIONS,
      new GroqGenerationProvider({ apiKey: key, fetch: async () => response(completion(value)) })), { code: 'GEN_CAMERA_CONFLICT' });
  }
});
