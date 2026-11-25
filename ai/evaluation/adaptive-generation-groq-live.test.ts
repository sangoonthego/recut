import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateAdaptiveGroq, historicalAdaptiveBudgetEvidence, serializeAdaptiveLiveReport } from './adaptive-generation-live';
import { GROQ_GENERATION_MODEL } from '../providers/generation-groq';
import type { GenerationContextView } from '../src/local-foundation/types';

const key = 'mock-groq-live-key', model = GROQ_GENERATION_MODEL;
const wire: typeof globalThis.fetch = async (url, init) => {
  assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
  const body = JSON.parse(String(init?.body));
  const c = JSON.parse(body.messages[1].content).approvedContext as GenerationContextView;
  const shots = c.approvedScript.content.scenes.map(s => ({ sceneId: s.id, visualPrompt: s.visualDirection,
    cameraMotion: s.cameraDirection, subjectMotion: s.productDirection.action, pacing: 'Natural pace.', negativePrompt: '' }));
  return new Response(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify({ shots }) } }],
    usage: { prompt_tokens: 100, completion_tokens: 200, total_tokens: 300, completion_tokens_details: { reasoning_tokens: 80 } } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
test('GGL-001: Groq evaluation carries historical2 + current4, observes usage and exercises canonical compiler', async () => {
  const report = await evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: historicalAdaptiveBudgetEvidence(), fetch: wire });
  assert.equal(report.mode, 'MOCK'); assert.equal(report.provider, 'groq'); assert.equal(report.requestCount, 6);
  assert.equal(report.inferenceRequests, 5); assert.equal(report.currentRequestCount, 4); assert.equal(report.retryCount, 0);
  assert.equal(report.status, 'STRUCTURALLY_VALID_PENDING_REVIEW');
  assert.ok(report.cases.every(c => c.generationSpecValid && c.spec?.provenance.provider === 'groq'));
  assert.deepEqual(report.cases[0].usage, { inputTokens: 100, outputTokens: 200, totalTokens: 300, thinkingTokens: 80 });
});
test('GGL-002: no opt-in/no prior, forged budget, alternate model and out-of-order smoke send no requests', async () => {
  let calls = 0; const fetch: typeof globalThis.fetch = async (...args) => { calls++; return wire(...args); };
  const invalid: [Partial<Parameters<typeof evaluateAdaptiveGroq>[0]>, string][] = [[{ live: false }, 'EVAL_LIVE_OPT_IN_REQUIRED'], [{ prior: undefined }, 'EVAL_PRIOR_REQUIRED'],
    [{ prior: { ...(historicalAdaptiveBudgetEvidence() as object), requestCount: 0 } }, 'EVAL_PRIOR_INVALID'],
    [{ model: 'other' }, 'EVAL_CONFIGURATION'], [{ caseIds: ['B'] }, 'EVAL_CASE_SEQUENCE_INVALID']];
  for (const [config, code] of invalid) {
    await assert.rejects(evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: historicalAdaptiveBudgetEvidence(), fetch,
      ...config }), { code });
  }
  assert.equal(calls, 0);
});
test('GGL-003: continuation preserves budget and forbids repeats, mode/model switches and count tampering', async () => {
  const first = await evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: historicalAdaptiveBudgetEvidence(), fetch: wire, caseIds: ['A'] });
  const continued = await evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: first, fetch: wire, caseIds: ['B', 'C', 'D'] });
  assert.equal(continued.requestCount, 6); assert.equal(continued.retryCount, 0);
  await assert.rejects(evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: first, fetch: wire, caseIds: ['A'] }), { code: 'EVAL_CASE_SEQUENCE_INVALID' });
  for (const edit of [{ requestCount: 2 }, { model: 'other' }, { mode: 'LIVE' }, { retryCount: 1 }, { priorEvidenceDigest: 'wrong' }])
    await assert.rejects(evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: { ...first, ...edit }, fetch: wire, caseIds: ['B'] }), { code: 'EVAL_PRIOR_INVALID' });
});
test('GGL-004: access/schema/rate failures stop immediately; no fallback or automatic retry', async () => {
  for (const status of [400, 401, 403, 404, 429]) {
    let calls = 0;
    const report = await evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: historicalAdaptiveBudgetEvidence(), fetch: async () => {
      calls++; return new Response(JSON.stringify({ error: { message: key + ' private stack' } }), { status });
    } });
    assert.equal(calls, 1); assert.equal(report.requestCount, 3); assert.equal(report.status, 'BLOCKED');
    assert.equal(report.cases.length, 1); assert.equal(report.cases[0].generationSpecValid, false);
    assert.ok(!serializeAdaptiveLiveReport(report, key).includes(key));
  }
});
test('GGL-005: malformed or semantic-invalid first smoke prevents B-D and is never repaired', async () => {
  let calls = 0;
  const report = await evaluateAdaptiveGroq({ live: true, apiKey: key, model, prior: historicalAdaptiveBudgetEvidence(), fetch: async () => {
    calls++; return new Response(JSON.stringify({ model, choices: [{ finish_reason: 'stop', message: { content: '{bad' } }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } });
  assert.equal(calls, 1); assert.equal(report.status, 'PARTIAL'); assert.equal(report.requestCount, 3);
  assert.equal(report.cases[0].errorCode, 'GEN_GROQ_MALFORMED_OUTPUT');
});
