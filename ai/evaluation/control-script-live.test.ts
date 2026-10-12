import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DeterministicControlScriptProvider, type ControlScriptResult } from '../capabilities/control-script-generation';
import { controlScriptFixture } from './control-script-fixtures';
import { observeResponse, reviewSignals, serializeLiveReport, verifyControlScriptLive } from './control-script-live';

const model = 'gpt-4.1-mini-2025-04-14';
const key = 'offline-test-key';
const content = async (name: 'serum' | 'sunscreen' | 'moisturizer' = 'serum') =>
  (await new DeterministicControlScriptProvider().generate(controlScriptFixture(name))).content;
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
const sdkResponse = (value: ControlScriptResult['content']) => ({ id: 'resp_mock', object: 'response', model, status: 'completed',
  usage: { input_tokens: 200, input_tokens_details: { cached_tokens: 100 }, output_tokens: 100, total_tokens: 300 },
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }] });

test('live helper uses existing SDK/provider, records allowlisted usage/cost and marks injected transport MOCK', async () => {
  let calls = 0;
  const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum'], fetch: async (_url, init) => {
    calls++;
    const request = JSON.parse(String(init?.body));
    assert.equal(request.store, false);
    assert.equal(request.text.format.strict, true);
    assert.deepEqual(JSON.parse(request.input[1].content), controlScriptFixture());
    assert.equal(process.env.OPENAI_LOG, 'off');
    return response(sdkResponse(await content()));
  } });
  assert.equal(calls, 1);
  assert.equal(report.status, 'PASS');
  assert.equal(report.mode, 'MOCK');
  assert.equal(report.contentQualityReview, 'PENDING HUMAN REVIEW');
  assert.equal(report.beE2e, 'NOT VERIFIED');
  assert.equal(report.cases[0].result?.provenance.simulated, false);
  assert.deepEqual(report.cases[0].observation.usage, { inputTokens: 200, cachedInputTokens: 100, outputTokens: 100, totalTokens: 300 });
  assert.equal(report.cases[0].estimatedCostUsd, 0.00021);
  assert.ok(!serializeLiveReport(report, key).includes(key));
  assert.throws(() => serializeLiveReport({ ...report, headers: { authorization: 'other-secret' } } as typeof report, key));
});

test('serum smoke precedes optional cases; continuation retains global budget and rejects a replay', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async (_url, init) => {
    calls++;
    const input = JSON.parse(JSON.parse(String(init?.body)).input[1].content);
    const name = input.taskId.replace('script_', '') as 'serum' | 'sunscreen' | 'moisturizer';
    return response(sdkResponse(await content(name)));
  };
  const smoke = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum'], fetch });
  const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['sunscreen', 'moisturizer'], fetch, prior: smoke });
  assert.equal(report.status, 'PASS');
  assert.equal(report.requestCount, 3);
  assert.equal(calls, 3);
  assert.deepEqual(report.cases.map(value => value.name), ['serum', 'sunscreen', 'moisturizer']);
  await assert.rejects(verifyControlScriptLive({ apiKey: key, model, cases: ['serum'], fetch, prior: smoke }));
  await assert.rejects(verifyControlScriptLive({ apiKey: key, model, cases: ['sunscreen'], fetch, prior: report }));
  assert.equal(calls, 3);
});

test('invalid plan/model refuses before any request', async () => {
  let calls = 0;
  const fetch: typeof globalThis.fetch = async () => { calls++; throw new Error('must not call'); };
  for (const cases of [['sunscreen'], ['serum', 'serum'], ['serum', 'sunscreen', 'moisturizer', 'serum']] as const) {
    await assert.rejects(verifyControlScriptLive({ apiKey: key, model, cases: [...cases], fetch }));
  }
  await assert.rejects(verifyControlScriptLive({ apiKey: key, model: key, cases: ['serum'], fetch }));
  assert.equal(calls, 0);
});

test('authentication, billing, access, strict schema, rate limit and transport failures stop without retry/fallback', async () => {
  for (const [status, code, failure] of [
    [401, 'invalid_api_key', 'authentication'], [429, 'insufficient_quota', 'billing'],
    [429, 'credit_balance_exhausted', 'billing'], [429, 'project_spend_limit_exceeded', 'billing'],
    [429, 'organization_spend_limit_exceeded', 'billing'], [429, 'organization_usage_limit_exceeded', 'quota'],
    [429, 'slow_down', 'rate-limit'],
    [404, 'model_not_found', 'model-access'], [400, 'invalid_json_schema', 'strict-schema'],
    [429, 'rate_limit_exceeded', 'rate-limit'], [429, 'untrusted-code', 'rate-limit-or-quota'],
    [503, 'untrusted-secret-code', 'provider'],
  ] as const) {
    let calls = 0;
    const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum', 'sunscreen', 'moisturizer'], fetch: async () => {
      calls++; return response({ error: { code, message: `Never retain ${key}; 'minLength' rejected.`, headers: { authorization: key } } }, status);
    } });
    assert.equal(calls, 1);
    assert.equal(report.cases.length, 1);
    assert.equal(report.status, 'FAIL');
    assert.equal(report.cases[0].failure, failure);
    assert.equal(report.cases[0].validation, 'NOT_RUN');
    assert.ok(!serializeLiveReport(report, key).includes(key));
    if (failure === 'strict-schema') assert.equal(report.cases[0].observation.unsupportedSchemaKeyword, 'minLength');
    await assert.rejects(verifyControlScriptLive({ apiKey: key, model, cases: ['sunscreen'], fetch: async () => { calls++; return response({}); }, prior: report }));
    assert.equal(calls, 1);
  }
  const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum', 'sunscreen'], fetch: async () => { throw new Error(key); } });
  assert.equal(report.requestCount, 1);
  assert.equal(report.cases[0].failure, 'transport');
  assert.ok(!serializeLiveReport(report, key).includes(key));
});

test('canonical output, timeline and actual SDK timeout failures retain sanitized evidence and stop', async () => {
  const malformed = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum'], fetch: async () =>
    response({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{}' }] }] }) });
  assert.equal(malformed.cases[0].failure, 'invalid-output');
  const inconsistent = await content(); inconsistent.scenes[0].endSeconds += 0.5;
  const timeline = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum', 'sunscreen'], fetch: async () => response(sdkResponse(inconsistent)) });
  assert.equal(timeline.requestCount, 1);
  assert.equal(timeline.cases[0].failure, 'invalid-output');
  assert.deepEqual(timeline.cases[0].observation.observedContent, inconsistent);
  const timedOut = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum', 'sunscreen'], timeoutMs: 50,
    fetch: async (_url, init) => new Promise((_resolve, reject) => {
      const abort = () => reject(new DOMException('Aborted', 'AbortError'));
      if (init?.signal?.aborted) abort(); else init?.signal?.addEventListener('abort', abort, { once: true });
    }) });
  assert.equal(timedOut.requestCount, 1);
  assert.equal(timedOut.cases[0].failure, 'timeout');
});

test('fixture creative review catches unsupported claims and does not imply human review', async () => {
  const input = controlScriptFixture();
  const result = await new DeterministicControlScriptProvider().generate(input);
  result.content.scenes[0].onScreenText += ' SPF 50, dưỡng ẩm, hiệu quả 100%, retinol';
  const review = reviewSignals(input, result);
  assert.deepEqual(review.unsupportedClaimFlags, ['numeric-efficacy-or-offer', 'unsupported-SPF', 'unsupplied-ingredient', 'unsupplied-benefit']);
  const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum', 'sunscreen'], fetch: async () => response(sdkResponse(result.content)) });
  assert.equal(report.requestCount, 1);
  assert.equal(report.cases[0].failure, 'invalid-output');
});

test('observation never retains raw unknown metadata, headers, messages or invalid usage', () => {
  const observation = observeResponse(400, { authorization: key, headers: { Authorization: key }, apiKey: key,
    model: key, status: key, error: { code: key, message: key },
    usage: { input_tokens: -1, output_tokens: key, total_tokens: 2 } });
  assert.deepEqual(observation, { httpStatus: 400, failure: 'configuration' });
  assert.deepEqual(observeResponse(429, {}), { httpStatus: 429, failure: 'rate-limit-or-quota' });
});

test('non-official SDK base URL is rejected before the credential-bearing transport is invoked', async () => {
  const previous = process.env.OPENAI_BASE_URL;
  process.env.OPENAI_BASE_URL = 'https://example.invalid/v1';
  let calls = 0;
  try {
    const report = await verifyControlScriptLive({ apiKey: key, model, cases: ['serum'], fetch: async () => { calls++; return response({}); } });
    assert.equal(calls, 0);
    assert.equal(report.requestCount, 0);
    assert.equal(report.cases[0].failure, 'configuration');
  } finally {
    if (previous === undefined) delete process.env.OPENAI_BASE_URL; else process.env.OPENAI_BASE_URL = previous;
  }
});
