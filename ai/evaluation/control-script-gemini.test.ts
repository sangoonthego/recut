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
import frozenScript from '../../contracts/fixtures/control-script-v1.json';
import foundation from '../../contracts/schemas/foundation.json';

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

// Exact synthetic live capture, 2026-10-26; original UTF-8 SHA256 is asserted below.
// Embedded here so regression never depends on a machine-local TEMP path.
const capturedMalformedText = String.raw`{
  "title": "Trải nghiệm Nuvia Cream",
  "language": "vi",
  "durationSeconds": 15,
  "cta": "Tìm hiểu sản phẩm",
  "scenes": [
    {
      "id": "scene_hook_01",
      "order": 0,
      "startSeconds": 0,
      "endSeconds": 4,
      "functionalRole": "HOOK",
.      "voiceOver": "Cùng nhìn gần hơn vào Nuvia Cream.",
      "onScreenText": "Nuvia Cream",
      "visualDirection": "Cận cảnh bao bì Nuvia Cream trên tay người giới thiệu, góc máy quay rõ nét nhãn sản phẩm.",
      "cameraDirection": "Góc máy cận, tĩnh vững",
      "productDirection": {
        "visible": true,
        "action": "Giữ và xoay nhẹ hộp sản phẩm"
      },
      "isCTA": false,
      "evidence": [
        {
          "source": "product-profile",
          "field": "/facts/name",
          "value": "Nuvia Cream"
        }
      ]
    },
    {
      "id": "scene_demo_02",
      "order": 1,
      "startSeconds": 4,
      "endSeconds": 11,
      "functionalRole": "DEMO",
      "voiceOver": "Sản phẩm mang lại khả năng hỗ trợ dưỡng ẩm cho routine.",
      "onScreenText": "Hỗ trợ dưỡng ẩm",
      "visualDirection": "Thao tác mở nắp và lấy một lượng sản phẩm lên tay để minh họa kết cấu trực quan.",
      "cameraDirection": "Góc quay từ trên xuống rõ chi tiết tay và chất kem",
      "productDirection": {
        "visible": true,
        "action": "Mở nắp và lấy kem ra đầu ngón tay"
      },
      "isCTA": false,
      "evidence": [
        {
          "source": "product-profile",
          "field": "/facts/benefits/0",
          "value": "Hỗ trợ dưỡng ẩm"
        }
      ]
    },
    {
      "id": "scene_cta_03",
      "order": 2,
      "startSeconds": 11,
      "endSeconds": 15,
      "functionalRole": "CTA",
      "voiceOver": "Tìm hiểu sản phẩm",
      "onScreenText": "Tìm hiểu sản phẩm",
      "visualDirection": "Đặt lọ Nuvia Cream gọn gàng giữa khung hình với thông tin kêu gọi hành động.",
      "cameraDirection": "Góc quay chính diện sản phẩm",
      "productDirection": {
        "visible": true,
        "action": "Đặt lọ kem đứng vững trên bàn"
      },
      "isCTA": true,
      "evidence": [
        {
          "source": "creative-setup",
          "field": "/cta",
          "value": "Tìm hiểu sản phẩm"
        }
      ]
    }
  ]
}`;

test('GEM-REL-001: exact captured HTTP200/STOP response remains malformed and is rejected without repair or retry', async () => {
  assert.equal(createHash('sha256').update(capturedMalformedText, 'utf8').digest('hex'),
    '7d825e7af9baa40fcccf832364896918f9fc9c3b68923dc369624169e8813fcd');
  assert.equal(capturedMalformedText.indexOf('.      "voiceOver"'), 262);
  assert.equal(capturedMalformedText.split('\n')[12], '.      "voiceOver": "Cùng nhìn gần hơn vào Nuvia Cream.",');
  assert.throws(() => JSON.parse(capturedMalformedText), SyntaxError);
  let calls = 0;
  const provider = new GeminiControlScriptProvider({ apiKey: key, model: 'gemini-3.5-flash-lite',
    outputMode: 'prompt', fetch: async () => {
      calls++;
      return response({ candidates: [{ finishReason: 'STOP', content: { role: 'model',
        parts: [{ text: capturedMalformedText }] } }] });
    } });
  await assert.rejects(generateControlScript(controlScriptFixture(), provider), (error: unknown) => {
    assert.ok(error instanceof GeminiControlScriptError);
    assert.equal(error.kind, 'malformed-output');
    assert.equal(error.transient, false);
    assert.deepEqual(error.diagnostic, { provider: 'gemini', category: 'malformed-output', retryable: false });
    assert.ok(!error.message.includes('Nuvia'));
    return true;
  });
  assert.equal(calls, 1);
});

test('GEM-REL-002: schema request uses only the documented JSON Schema field and retains closed nested constraints', async () => {
  const provider = new GeminiControlScriptProvider({ apiKey: key, model: 'gemini-3.5-flash-lite',
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.contents.at(-1).role, 'user');
      assert.equal(Object.hasOwn(body.generationConfig, 'responseSchema'), false);
      assert.equal(Object.hasOwn(body.generationConfig, 'temperature'), false);
      assert.equal(Object.hasOwn(body.generationConfig, 'topP'), false);
      assert.equal(Object.hasOwn(body.generationConfig, 'topK'), false);
      assert.deepEqual(body.generationConfig.responseJsonSchema, controlScriptGeminiSchema);
      const schema = body.generationConfig.responseJsonSchema;
      assert.equal(schema.additionalProperties, false);
      assert.equal(schema.properties.scenes.maxItems, 20);
      assert.equal(schema.properties.scenes.items.additionalProperties, false);
      assert.equal(schema.properties.scenes.items.properties.evidence.maxItems, 8);
      assert.equal(schema.properties.scenes.items.properties.evidence.items.additionalProperties, false);
      return response(sdkResponse(await content()));
    } });
  const result = await generateControlScript(controlScriptFixture(), provider);
  validateContract('ControlScriptGenerationResult', result);
});

const badRequest = (fieldViolations: unknown) => ({
  '@type': 'type.googleapis.com/google.rpc.BadRequest', fieldViolations,
});

test('GEM-REL-003: HTTP400 retains deduplicated allowlisted field identifiers without vendor descriptions or retry', async () => {
  let calls = 0;
  const provider = new GeminiControlScriptProvider({ apiKey: key, model, fetch: async () => {
    calls++;
    return response({ error: { status: 'INVALID_ARGUMENT', message: 'Private vendor message ' + key,
      details: [badRequest([
        { field: 'generationConfig.responseJsonSchema', description: 'Private description ' + key },
        { field: 'generationConfig.responseJsonSchema', reason: key },
        ...['model', 'contents', 'systemInstruction', 'generationConfig.responseMimeType',
          'generationConfig.maxOutputTokens'].map(field => ({ field })),
        { field: key }, { field: 'generationConfig.responseJsonSchema.properties.' + key },
      ])] } }, 400);
  } });
  await assert.rejects(generateControlScript(controlScriptFixture(), provider), (error: unknown) => {
    assert.ok(error instanceof GeminiControlScriptError);
    assert.deepEqual(error.diagnostic, { provider: 'gemini', category: 'configuration', retryable: false,
      httpStatus: 400, errorCode: 'INVALID_ARGUMENT', requestId: 'request_mock',
      invalidFields: ['generationConfig.responseJsonSchema', 'model', 'contents', 'systemInstruction',
        'generationConfig.responseMimeType', 'generationConfig.maxOutputTokens'] });
    assert.equal(error.kind, 'provider-configuration');
    assert.equal(error.transient, false);
    assert.ok(!JSON.stringify(error).includes(key));
    assert.ok(!error.stack?.includes(key));
    return true;
  });
  assert.equal(calls, 1);
});

test('GEM-REL-004: absent, malformed, unknown or secret field identifiers and non400 details remain private', () => {
  const cases: Array<[number, unknown]> = [
    [400, undefined], [400, {}], [400, [null, 7, {}, badRequest(null), badRequest({})]],
    [400, [badRequest([{ field: 'unknown' }, { field: 'generation_config.temperature' },
      { field: 'generation_config.response_json_schema.properties.secret' },
      { field: 'generationConfig.responseJsonSchema.properties.secret' }, { field: key },
      { field: 7 }, { field: null }, 'generationConfig.responseJsonSchema'])]],
    [400, [{ '@type': 'wrong-type', fieldViolations: [{ field: 'generationConfig.responseJsonSchema' }] }]],
    [503, [badRequest([{ field: 'generationConfig.responseJsonSchema' }])]],
  ];
  for (const [status, details] of cases) {
    const diagnostic = geminiHttpDiagnostic(status, { error: { status: status === 400 ? 'INVALID_ARGUMENT' : 'UNAVAILABLE',
      message: key, details } }, undefined, key);
    assert.equal(Object.hasOwn(diagnostic, 'invalidFields'), false);
    assert.ok(!JSON.stringify(diagnostic).includes(key));
  }
  const secretAsField = geminiHttpDiagnostic(400, { error: {
    details: [badRequest([{ field: 'generationConfig.responseJsonSchema' }])] } },
  undefined, 'generationConfig.responseJsonSchema');
  assert.equal(Object.hasOwn(secretAsField, 'invalidFields'), false);
});

test('GEM-REL-006: proto snake_case request identifiers normalize to the same canonical identifiers', () => {
  const diagnostic = geminiHttpDiagnostic(400, { error: { status: 'INVALID_ARGUMENT', message: key,
    details: [badRequest([
      { field: 'generation_config.response_json_schema', description: key },
      { field: 'generationConfig.responseJsonSchema' },
      { field: 'system_instruction' }, { field: 'generation_config.response_mime_type' },
      { field: 'generation_config.max_output_tokens' }, { field: 'model' }, { field: 'contents' },
      { field: 'generation_config.temperature' },
      { field: 'generation_config.response_json_schema.properties.' + key },
    ])] } }, undefined, key);
  assert.deepEqual(diagnostic.invalidFields, ['generationConfig.responseJsonSchema', 'systemInstruction',
    'generationConfig.responseMimeType', 'generationConfig.maxOutputTokens', 'model', 'contents']);
  assert.ok(!JSON.stringify(diagnostic).includes(key));
});

test('GEM-REL-005: runner observation preserves only allowlisted bad-request field identifiers', async () => {
  const body = { error: { status: 'INVALID_ARGUMENT', message: 'Private vendor message ' + key,
    details: [badRequest([{ field: 'generationConfig.responseJsonSchema', description: key },
      { field: key }])] } };
  const observation = observeGeminiResponse(400, body, undefined, key);
  assert.deepEqual(observation, { httpStatus: 400, failure: 'configuration', retryable: false,
    errorCode: 'INVALID_ARGUMENT', invalidFields: ['generationConfig.responseJsonSchema'] });
  let calls = 0;
  const report = await verifyControlScriptLive({ provider: 'gemini', apiKey: key, model, cases: ['serum'],
    fetch: async () => { calls++; return response(body, 400); } });
  assert.equal(calls, 1);
  const serialized = serializeLiveReport(report, key);
  assert.deepEqual(JSON.parse(serialized).cases[0].observation.invalidFields, ['generationConfig.responseJsonSchema']);
  assert.ok(!serialized.includes(key));
  assert.ok(!serialized.includes('Private vendor'));
});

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

test('prompt JSON mode sends no vendor schema and includes the exact marked frozen example and textual contract', async () => {
  let calls = 0;
  const input = controlScriptFixture();
  const value = await content();
  const provider = controlScriptProvider({ provider: 'gemini', apiKey: key, model, outputMode: 'prompt', fetch: async (_url, init) => {
    calls++;
    const body = JSON.parse(String(init?.body));
    assert.equal(Object.hasOwn(body.generationConfig, 'responseJsonSchema'), false);
    assert.equal(Object.hasOwn(body.generationConfig, 'responseSchema'), false);
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), input);
    const prompt: string = body.systemInstruction.parts[0].text;
    assert.ok(prompt.startsWith(CONTROL_SCRIPT_SYSTEM_PROMPT));
    assert.match(prompt, /MẪU/);
    assert.match(prompt, /do not copy/i);
    const example = /BEGIN_EXAMPLE_JSON\n([\s\S]*?)\nEND_EXAMPLE_JSON/.exec(prompt);
    assert.ok(example, 'An input/output example must be clearly delimited');
    assert.deepEqual(JSON.parse(example[1]), { input: frozenScript.input, output: frozenScript.result.content });
    for (const name of Object.keys(foundation.$defs.ControlScriptContent.properties)) assert.ok(prompt.includes(name), name);
    for (const name of Object.keys(foundation.$defs.ControlScriptScene.properties)) assert.ok(prompt.includes(name), name);
    const bounds = {
      title: foundation.$defs.ControlScriptContent.properties.title,
      language: foundation.$defs.ControlScriptContent.properties.language,
      cta: foundation.$defs.ControlScriptContent.properties.cta,
      id: foundation.$defs.Id,
      voiceOver: foundation.$defs.ControlScriptScene.properties.voiceOver,
      onScreenText: foundation.$defs.ControlScriptScene.properties.onScreenText,
      visualDirection: foundation.$defs.ControlScriptScene.properties.visualDirection,
      cameraDirection: foundation.$defs.ControlScriptScene.properties.cameraDirection,
      action: foundation.$defs.ControlScriptProductDirection.properties.action,
      field: foundation.$defs.ControlScriptEvidence.properties.field,
      value: foundation.$defs.ControlScriptEvidence.properties.value,
    };
    for (const [name, rule] of Object.entries(bounds))
      assert.ok(prompt.includes(name + ': string, length ' + rule.minLength + '..' + rule.maxLength), name);
    assert.ok(prompt.includes(foundation.$defs.ControlScriptFunctionalRole.enum.join(', ')));
    for (const reminder of ['SECONDS', 'milliseconds', 'expectedRevision', 'functionalRole', 'exact CTA', 'gaps', 'overlaps', 'evidence'])
      assert.ok(prompt.includes(reminder), reminder);
    return response(sdkResponse(value));
  } });
  const result = await generateControlScript(input, provider);
  assert.equal(calls, 1);
  assert.deepEqual(result.content, value);
  assert.equal(result.provenance.promptVersion, 'control-script-openai-v1+gemini-prompt-json-v1');
  assert.equal(result.provenance.configurationVersion, 'control-script-gemini-prompt-json-v1');
  assert.equal(result.provenance.inputDigest, createHash('sha256').update(JSON.stringify(input)).digest('hex'));
  assert.equal(result.provenance.simulated, false);
});

test('prompt JSON mode identifies its configured prompt and configuration versions', () => {
  const provider = new GeminiControlScriptProvider({ apiKey: key, model, outputMode: 'prompt' });
  assert.equal(provider.descriptor.promptVersion, 'control-script-openai-v1+gemini-prompt-json-v1');
  assert.equal(provider.descriptor.configurationVersion, 'control-script-gemini-prompt-json-v1');
});

test('explicit schema mode preserves the exact default request and descriptor', async () => {
  const requests: unknown[] = [];
  const input = controlScriptFixture(), value = await content();
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    return response(sdkResponse(value));
  };
  const implicit = new GeminiControlScriptProvider({ apiKey: key, model, fetch });
  const explicit = new GeminiControlScriptProvider({ apiKey: key, model, fetch, outputMode: 'schema' });
  await generateControlScript(input, implicit); await generateControlScript(input, explicit);
  assert.deepEqual(requests[1], requests[0]);
  assert.deepEqual(explicit.descriptor, implicit.descriptor);
});

test('an unsupported output mode is rejected as configuration before transport', () => {
  let calls = 0;
  for (const outputMode of ['repair', '', null]) {
    const config = { apiKey: key, model, outputMode, fetch: async () => { calls++; return response({}); } } as unknown as
      ConstructorParameters<typeof GeminiControlScriptProvider>[0];
    assert.throws(() => new GeminiControlScriptProvider(config), (error: unknown) => error instanceof GeminiControlScriptError
      && error.kind === 'provider-configuration' && !error.transient);
  }
  assert.equal(calls, 0);
});

test('prompt JSON mode refuses extra, renamed and missing fields without output repair', async () => {
  const value = await content();
  const extraRoot = { ...value, expectedRevision: 1 };
  const extraRootRole = { ...value, role: 'model' };
  const extraScene = structuredClone(value); Object.assign(extraScene.scenes[0], { role: 'HOOK' });
  const renamed = structuredClone(value);
  Object.assign(renamed.scenes[0], { role: renamed.scenes[0].functionalRole });
  Reflect.deleteProperty(renamed.scenes[0], 'functionalRole');
  const missing = structuredClone(value); Reflect.deleteProperty(missing, 'cta');
  for (const invalid of [extraRoot, extraRootRole, extraScene, renamed, missing]) {
    let calls = 0;
    await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
      outputMode: 'prompt', fetch: async () => { calls++; return response(sdkResponse(invalid)); } })),
    (error: unknown) => error instanceof GeminiControlScriptError && error.diagnostic.category === 'invalid-output');
    assert.equal(calls, 1);
  }
});

test('prompt JSON mode rejects markdown and malformed JSON instead of extracting or repairing it', async () => {
  const value = await content();
  for (const text of ['not JSON', '```json\n' + JSON.stringify(value) + '\n```', JSON.stringify(value) + '\nexplanation']) {
    let calls = 0;
    const body = sdkResponse(value); body.candidates[0].content.parts[0].text = text;
    await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
      outputMode: 'prompt', fetch: async () => { calls++; return response(body); } })),
    (error: unknown) => error instanceof GeminiControlScriptError && error.diagnostic.category === 'malformed-output');
    assert.equal(calls, 1);
  }
});

test('prompt JSON mode preserves valid content and optional omissions exactly', async () => {
  const value = await content();
  delete value.scenes[1].cameraDirection;
  value.scenes[0].onScreenText = '';
  const result = await generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
    outputMode: 'prompt', fetch: async () => response(sdkResponse(value)) }));
  assert.deepEqual(result.content, value);
  assert.equal(Object.hasOwn(result.content.scenes[1], 'cameraDirection'), false);
  assert.equal(result.content.scenes[0].onScreenText, '');
});

test('prompt JSON mode retains semantic timing, exact CTA and evidence validation', async () => {
  const changes = [
    (value: ControlScriptResult['content']) => { value.scenes[0].endSeconds += 0.5; },
    (value: ControlScriptResult['content']) => { value.cta = 'Different CTA'; },
    (value: ControlScriptResult['content']) => { value.scenes[0].evidence[0].value = 'Invented'; },
  ];
  for (const change of changes) {
    const invalid = await content(); change(invalid); let calls = 0;
    await assert.rejects(generateControlScript(controlScriptFixture(), new GeminiControlScriptProvider({ apiKey: key, model,
      outputMode: 'prompt', fetch: async () => { calls++; return response(sdkResponse(invalid)); } })),
    (error: unknown) => error instanceof ControlScriptError && error.kind === 'invalid-output');
    assert.equal(calls, 1);
  }
});
