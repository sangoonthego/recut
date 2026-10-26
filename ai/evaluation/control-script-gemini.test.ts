import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import Ajv from 'ajv/dist/2020.js';
import { validateContract } from '../../contracts/runtime';
import { ControlScriptError, DeterministicControlScriptProvider, generateControlScript, type ControlScriptResult } from '../capabilities/control-script-generation';
import { controlScriptProvider } from '../providers/control-script';
import { CONTROL_SCRIPT_GEMINI_PROMPT, CONTROL_SCRIPT_GEMINI_PROMPT_VERSION, controlScriptGeminiSchema,
  GeminiControlScriptError, GeminiControlScriptProvider, geminiHttpDiagnostic } from '../providers/control-script-gemini';
import { CONTROL_SCRIPT_SYSTEM_PROMPT } from '../prompts/control-script';
import { controlScriptFixture } from './control-script-fixtures';
import { observeGeminiResponse, serializeLiveReport, verifyControlScriptLive } from './control-script-live';

const model = 'gemini-3.8-flash', key = 'offline-gemini-test-key';
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status,
  headers: { 'Content-Type': 'application/json', 'x-request-id': 'request_mock' } });
const content = async (name: 'serum' | 'sunscreen' | 'moisturizer' = 'serum') => {
  const result = await new DeterministicControlScriptProvider().generate(controlScriptFixture(name));
  result.content.scenes.forEach(scene => { scene.cameraDirection = 'Máy quay cố định theo khung dọc, cận cảnh sản phẩm.'; });
  return result.content;
};
const sdkResponse = (value: ControlScriptResult['content']) => ({ modelVersion: model, responseId: 'response_mock',
  candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: JSON.stringify(value) }] } }],
  usageMetadata: { promptTokenCount: 200, candidatesTokenCount: 100, thoughtsTokenCount: 50, totalTokenCount: 350 } });
const errorInfo = (reason: string) => ({ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason });
const quota = (quotaId: string, quotaValue?: string) => ({ '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
  violations: [{ quotaId, ...(quotaValue ? { quotaValue } : {}) }] });

test('official Gemini SDK sends full frozen context and structured Content; trusted provenance uses the configured model', async () => {
  let calls = 0;
  const input = controlScriptFixture();
  const provider = new GeminiControlScriptProvider({ apiKey: key, model, fetch: async (url, init) => {
    calls++;
    assert.equal(String(url), `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), input);
    assert.equal(body.systemInstruction.parts[0].text, CONTROL_SCRIPT_GEMINI_PROMPT);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(body.generationConfig.responseJsonSchema, controlScriptGeminiSchema);
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.equal(body.generationConfig.candidateCount, undefined);
    assert.equal(body.generationConfig.temperature, undefined);
    return response(sdkResponse(await content()));
  } }, () => new Date('2026-10-09T00:00:00.000Z'));
  const result = await generateControlScript(input, provider);
  validateContract('ControlScriptGenerationResult', result);
  assert.equal(calls, 1);
  assert.deepEqual(result.provenance, { provider: 'gemini', modelVersion: model,
    promptVersion: CONTROL_SCRIPT_GEMINI_PROMPT_VERSION, configurationVersion: 'control-script-gemini-generate-content-v1',
    simulated: false, createdAt: '2026-10-09T00:00:00.000Z', inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex') });
  assert.equal(result.content.scenes[0].startSeconds, 0);
  assert.equal(result.content.scenes.at(-1)?.endSeconds, 15);
  assert.ok(CONTROL_SCRIPT_GEMINI_PROMPT.startsWith(CONTROL_SCRIPT_SYSTEM_PROMPT));
  assert.ok(!JSON.stringify(result).includes(key));
});

test('derived Gemini projection accepts canonical Content and preserves optionality/closed objects; canonical Ajv enforces dropped keywords', async () => {
  const validateVendor = new Ajv({ strict: false }).compile(controlScriptGeminiSchema);
  const value = await content();
  delete value.scenes[0].cameraDirection;
  assert.equal(validateVendor(value), true);
  validateContract('ControlScriptContent', value);
  const schema = JSON.stringify(controlScriptGeminiSchema);
  for (const keyword of ['$ref', '$defs', 'minLength', 'maxLength', 'pattern', 'exclusiveMinimum']) assert.ok(!schema.includes(`"${keyword}"`));
  const invalid = structuredClone(value); invalid.scenes[0].endSeconds = 0; invalid.scenes[0].visualDirection = '';
  assert.equal(validateVendor(invalid), true); // Documented vendor subset cannot enforce these canonical constraints.
  assert.throws(() => validateContract('ControlScriptContent', invalid));
  await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
    fetch: async () => response(sdkResponse(invalid)) })), (error: unknown) => error instanceof GeminiControlScriptError && error.diagnostic.category === 'invalid-output');
  assert.equal(validateVendor({ ...value, job: 'invented' }), false);
});

test('factory retains offline/OpenAI and explicitly selects Gemini without environment defaults or fallback', async () => {
  assert.equal(controlScriptProvider().descriptor.simulated, true);
  assert.equal(controlScriptProvider({ provider: 'openai', apiKey: key, model: 'gpt-4.1-mini' }).descriptor.provider, 'openai');
  assert.equal(controlScriptProvider({ provider: 'gemini', apiKey: key, model }).descriptor.provider, 'gemini');
  for (const config of [{ apiKey: '', model }, { apiKey: key, model: '' }, { apiKey: key, model: key }, { apiKey: key, model, timeoutMs: 0 }]) {
    assert.throws(() => controlScriptProvider({ provider: 'gemini', ...config }), (error: unknown) =>
      error instanceof GeminiControlScriptError && error.kind === 'provider-configuration' && !error.transient && !error.message.includes(key));
  }
});

test('canonical timing/order/CTA/evidence are enforced for Gemini results, including seconds versus milliseconds', async () => {
  const changes = [
    (value: ControlScriptResult['content']) => { value.scenes.at(-1)!.endSeconds = 15000; },
    (value: ControlScriptResult['content']) => { value.scenes[0].endSeconds += 0.5; },
    (value: ControlScriptResult['content']) => { value.scenes[1].order = 0; },
    (value: ControlScriptResult['content']) => { value.cta = 'Wrong CTA'; },
    (value: ControlScriptResult['content']) => { value.scenes[0].evidence[0].value = 'Invented'; },
  ];
  for (const change of changes) {
    const value = await content(); change(value); let calls = 0;
    await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
      fetch: async () => { calls++; return response(sdkResponse(value)); } })), (error: unknown) => error instanceof ControlScriptError && error.kind === 'invalid-output');
    assert.equal(calls, 1);
  }
});

test('malformed, empty, blocked, truncated, multiple-candidate and non-text responses fail without substitution', async () => {
  const cases = [
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not JSON' }] } }] }, 'malformed-output'],
    [{ candidates: [] }, 'empty-output'],
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [] } }] }, 'empty-output'],
    [{ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }, 'safety-blocked'],
    [{ candidates: [{ finishReason: 'SAFETY' }] }, 'safety-blocked'],
    [{ candidates: [{ finishReason: 'MAX_TOKENS' }] }, 'incomplete-output'],
    [{ candidates: [{ finishReason: 'STOP' }, { finishReason: 'STOP' }] }, 'incomplete-output'],
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [{ functionCall: { name: 'unexpected' } }] } }] }, 'invalid-output'],
  ] as const;
  for (const [body, category] of cases) {
    let calls = 0;
    await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
      fetch: async () => { calls++; return response(body); } })), (error: unknown) => error instanceof GeminiControlScriptError
      && error.diagnostic.category === category && !error.transient && !error.message.includes(key));
    assert.equal(calls, 1);
  }
});

test('malformed successful HTTP JSON is classified as malformed output and does not retry', async () => {
  let calls = 0;
  await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
    fetch: async () => { calls++; return new Response('not JSON', { status: 200, headers: { 'Content-Type': 'application/json' } }); } })),
  (error: unknown) => error instanceof GeminiControlScriptError && error.diagnostic.category === 'malformed-output' && !error.transient);
  assert.equal(calls, 1);
});

test('auth/permission/model/schema/quota/rate/server errors have sanitized evidence and actual SDK attempts stay at one', async () => {
  const cases = [
    [401, 'UNAUTHENTICATED', [], 'authentication', false],
    [400, 'INVALID_ARGUMENT', [errorInfo('API_KEY_INVALID')], 'authentication', false],
    [403, 'PERMISSION_DENIED', [], 'permission', false],
    [404, 'NOT_FOUND', [], 'model-access', false],
    [429, 'RESOURCE_EXHAUSTED', [quota('GenerateContentRequestsPerDayPerProjectPerModel')], 'quota', false],
    [429, 'RESOURCE_EXHAUSTED', [quota('GenerateContentRequestsPerMinutePerProjectPerModel', '0')], 'quota', false],
    [429, 'RESOURCE_EXHAUSTED', [quota('GenerateContentRequestsPerMinutePerProjectPerModel')], 'rate-limit', true],
    [429, 'RESOURCE_EXHAUSTED', [errorInfo('RATE_LIMIT_EXCEEDED')], 'rate-limit', true],
    [429, 'RESOURCE_EXHAUSTED', [], 'rate-limit-or-quota', false],
    [400, 'INVALID_ARGUMENT', [], 'strict-schema', false],
    [503, 'UNAVAILABLE', [], 'provider', true],
  ] as const;
  for (const [status, code, details, category, retryable] of cases) {
    let calls = 0;
    const provider = new GeminiControlScriptProvider({ apiKey: key, model, fetch: async () => { calls++;
      return response({ error: { code: status, status: code, details,
        message: `${category === 'strict-schema' ? 'Invalid response_json_schema' : 'rejected'} ${key}`, headers: { authorization: key } } }, status);
    } });
    await assert.rejects(generateControlScript(controlScriptFixture(), provider), (error: unknown) => {
      assert.ok(error instanceof GeminiControlScriptError);
      assert.equal(error.diagnostic.category, category); assert.equal(error.transient, retryable);
      assert.equal(error.diagnostic.httpStatus, status); assert.equal(error.diagnostic.errorCode, code);
      assert.equal(error.diagnostic.requestId, 'request_mock');
      assert.ok(!JSON.stringify(error).includes(key)); assert.ok(!error.stack?.includes(key));
      return true;
    });
    assert.equal(calls, 1);
  }
  const unknown = geminiHttpDiagnostic(429, { error: { status: key, message: key, details: [{ reason: key }] } }, new Headers({ 'x-request-id': key }), key);
  assert.deepEqual(unknown, { provider: 'gemini', category: 'rate-limit-or-quota', retryable: false, httpStatus: 429 });
});

test('actual SDK timeout aborts injected fetch without retry; unknown failures are not declared transient', async () => {
  let calls = 0;
  const provider = new GeminiControlScriptProvider({ apiKey: key, model, timeoutMs: 40, fetch: async (_url, init) => {
    calls++;
    return new Promise((_resolve, reject) => {
      // Node's SDK deadline uses an unref'd timer; emulate a real transport's active socket.
      const activeTransport = setTimeout(() => reject(new Error('SDK did not abort the mock transport.')), 500);
      const stop = () => { clearTimeout(activeTransport); reject(init?.signal?.reason ?? new DOMException('Aborted', 'AbortError')); };
      if (init?.signal?.aborted) stop(); else init?.signal?.addEventListener('abort', stop, { once: true });
    });
  } });
  await assert.rejects(generateControlScript(controlScriptFixture(), provider), (error: unknown) =>
    error instanceof GeminiControlScriptError && error.diagnostic.category === 'timeout' && error.transient);
  assert.equal(calls, 1);
  await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
    fetch: async () => { throw new Error(key); } })), (error: unknown) => error instanceof GeminiControlScriptError
      && error.diagnostic.category === 'transport' && !error.transient && !error.message.includes(key));
});

test('accepted input is snapshotted before network await and invalid input sends zero requests', async () => {
  const input = controlScriptFixture(), snapshot = structuredClone(input); let calls = 0;
  const provider = new GeminiControlScriptProvider({ apiKey: key, model, fetch: async () => {
    calls++; input.profile.facts.name = 'Mutated after dispatch'; return response(sdkResponse(await content()));
  } });
  const result = await provider.generate(input);
  assert.equal(result.provenance.inputDigest, createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'));
  const invalid = controlScriptFixture(); Object.assign(invalid.profile, { status: 'draft' });
  await assert.rejects(generateControlScript(invalid, provider), (error: unknown) => error instanceof ControlScriptError && error.kind === 'invalid-input');
  assert.equal(calls, 1);
});

test('Gemini live helper records truthful usage/MOCK and continuation enforces provider/model/three-request budget', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    calls++; const input = JSON.parse(JSON.parse(String(init?.body)).contents[0].parts[0].text);
    return response(sdkResponse(await content(input.taskId.replace('script_', ''))));
  };
  const smoke = await verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['serum'], fetch });
  assert.equal(smoke.status, 'PASS'); assert.equal(smoke.taskId, 'CS-AI-GEMINI-01'); assert.equal(smoke.provider, 'gemini');
  assert.equal(smoke.mode, 'MOCK'); assert.equal(smoke.contentQualityReview, 'PENDING HUMAN REVIEW'); assert.equal(smoke.beE2e, 'NOT VERIFIED');
  assert.deepEqual(smoke.cases[0].observation.usage, { inputTokens: 200, outputTokens: 100, thinkingTokens: 50, totalTokens: 350 });
  assert.equal(smoke.cases[0].estimatedCostUsd, undefined); assert.equal(smoke.cases[0].observation.requestId, 'response_mock');
  const report = await verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['sunscreen', 'moisturizer'], fetch, prior: smoke });
  assert.equal(calls, 3); assert.equal(report.requestCount, 3); assert.equal(report.status, 'PASS');
  assert.ok(!serializeLiveReport(report, key).includes(key));
  for (const options of [
    { cases: ['serum', 'sunscreen'] as const }, { cases: ['sunscreen'] as const },
    { cases: ['serum'] as const, prior: smoke }, { cases: ['sunscreen'] as const, prior: report },
    { cases: ['sunscreen'] as const, prior: { ...smoke, provider: 'openai' as const } },
  ]) await assert.rejects(verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, fetch, ...options, cases: [...options.cases] }));
  assert.equal(calls, 3);
});

test('Gemini live failure stops on first response and failed capture cannot continue', async () => {
  let calls = 0;
  const report = await verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['serum'], fetch: async () => {
    calls++; return response({ error: { status: 'RESOURCE_EXHAUSTED', details: [quota('GenerateContentRequestsPerDayPerProjectPerModel')], message: key } }, 429);
  } });
  assert.equal(calls, 1); assert.equal(report.status, 'FAIL'); assert.equal(report.cases[0].failure, 'quota');
  assert.equal(report.cases[0].validation, 'NOT_RUN');
  await assert.rejects(verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['sunscreen'], prior: report, fetch: async () => { calls++; return response({}); } }));
  assert.equal(calls, 1); assert.ok(!serializeLiveReport(report, key).includes(key));
});

test('unsupported factual claims are detected even in schema-valid Gemini copy; canonical pass is distinguished from creative failure', async () => {
  const value = await content(); value.scenes[0].onScreenText = 'SPF 50, dưỡng ẩm, retinol, hiệu quả 100%';
  const report = await verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['serum'], fetch: async () => response(sdkResponse(value)) });
  assert.equal(report.requestCount, 1); assert.equal(report.status, 'FAIL'); assert.equal(report.cases[0].validation, 'PASS');
  assert.equal(report.cases[0].failure, 'invalid-output'); assert.equal(report.cases[0].quality?.unsupportedClaimFlags.length, 4);
});

test('Gemini observation discards raw fields/unknown counters and only retains API-reported usage', () => {
  assert.deepEqual(observeGeminiResponse(200, { modelVersion: key, responseId: key, usageMetadata: { promptTokenCount: -1 }, headers: { authorization: key } }, undefined, key), { httpStatus: 200 });
  assert.deepEqual(observeGeminiResponse(429, {}), { httpStatus: 429, failure: 'rate-limit-or-quota', retryable: false });
  assert.deepEqual(observeGeminiResponse(200, { usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3, totalTokenCount: 5 } }).usage,
    { inputTokens: 2, outputTokens: 3, totalTokens: 5 });
});
