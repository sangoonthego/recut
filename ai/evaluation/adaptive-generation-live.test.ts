import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sha256 } from '../src/local-foundation/context';
import { adaptiveLiveFixture, evaluateAdaptiveGemini, LIVE_CASE_IDS, serializeAdaptiveLiveReport } from './adaptive-generation-live';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import type { GenerationContextView } from '../src/local-foundation/types';

const apiKey = 'mock-live-evaluation-secret', model = 'gemini-2.5-flash-lite';
const wireResponse: typeof globalThis.fetch = async (_url, init) => {
  const request = JSON.parse(String(init?.body));
  const context = JSON.parse(request.contents[0].parts[0].text).approvedContext as GenerationContextView;
  const shots = context.approvedScript.content.scenes.map(s => ({ sceneId: s.id, visualPrompt: s.visualDirection,
    cameraMotion: s.cameraDirection, subjectMotion: s.productDirection.action, pacing: 'Natural pace.', negativePrompt: '' }));
  return new Response(JSON.stringify({ modelVersion: model, candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ shots }) }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 200, totalTokenCount: 300 } }), { status: 200 });
};
test('AGL-001: four synthetic cases use canonical approvals, distinct anatomy/styles and actual reference-byte hashes', () => {
  for (const id of LIVE_CASE_IDS) {
    const fixture = adaptiveLiveFixture(id), normalized = normalizeAdaptiveContext(fixture.context, { targetCapabilityId: 'unavailable-live-evaluation-only' });
    assert.equal(fixture.context.source.kind, 'research-fixture');
    assert.equal(fixture.context.assets[0].sha256, sha256(Buffer.from(fixture.referenceSvg)));
    assert.equal(normalized.shots.length, 3); assert.equal(normalized.anatomy.kind, ['B', 'D'].includes(id) ? 'squeeze-tube' : 'dropper-bottle');
    assert.equal(fixture.context.profile.facts.brand, 'ReCut Synthetic');
  }
});
test('AGL-002: evaluation exercises existing SDK/compiler, captures usage and counts metadata without live network', async () => {
  const report = await evaluateAdaptiveGemini({ live: true, apiKey, model, fetch: wireResponse, priorMetadataRequests: 1 });
  assert.equal(report.mode, 'MOCK'); assert.equal(report.requestCount, 5); assert.equal(report.inferenceRequests, 4);
  assert.equal(report.retryCount, 0); assert.equal(report.cases.length, 4);
  assert.equal(report.status, 'STRUCTURALLY_VALID_PENDING_REVIEW', JSON.stringify(report.cases.map(c => ({ id: c.caseId, error: c.errorCode }))));
  assert.ok(report.cases.every(c => c.generationSpecValid && c.draftSchemaValid && c.spec?.reviewRequired));
  assert.deepEqual(report.cases[0].usage, { inputTokens: 100, outputTokens: 200, totalTokens: 300 });
  assert.equal(report.cases[1].spec?.shots[1].approvedProductAction,
    'With the blue flip cap open, gently squeeze a small amount of white cream onto a fingertip.');
});
test('AGL-003: opt-in/config/budget guards reject before requests and continuation cannot switch model', async () => {
  let calls = 0; const fetch: typeof globalThis.fetch = async (...args) => { calls++; return wireResponse(...args); };
  await assert.rejects(evaluateAdaptiveGemini({ live: false, apiKey, model, fetch }), { code: 'EVAL_LIVE_OPT_IN_REQUIRED' });
  await assert.rejects(evaluateAdaptiveGemini({ live: true, apiKey, model, fetch, priorMetadataRequests: 2 }), { code: 'EVAL_BUDGET_INVALID' });
  assert.equal(calls, 0);
  const prior = await evaluateAdaptiveGemini({ live: true, apiKey, model, fetch, priorMetadataRequests: 1 });
  await assert.rejects(evaluateAdaptiveGemini({ live: true, apiKey, model: 'gemini-other', fetch, prior }), { code: 'EVAL_PRIOR_INVALID' });
  await assert.rejects(evaluateAdaptiveGemini({ live: true, apiKey, model, fetch, prior }), { code: 'EVAL_BUDGET_EXHAUSTED' });
  const continued = await evaluateAdaptiveGemini({ live: true, apiKey, model, fetch, prior, caseIds: ['B'] });
  assert.equal(continued.retryCount, 1); assert.equal(continued.requestCount, 6);
  assert.equal(continued.cases.at(-1)?.attempt, 2);
});
test('AGL-004: access/quota failure stops following cases and retains sanitized measured failure', async () => {
  for (const status of [401, 403, 404, 429]) {
    let calls = 0;
    const report = await evaluateAdaptiveGemini({ live: true, apiKey, model, fetch: async () => {
      calls++; return new Response(JSON.stringify({ error: { message: apiKey + ' vendor stack' } }), { status });
    } });
    assert.equal(calls, 1); assert.equal(report.status, 'BLOCKED'); assert.equal(report.cases.length, 1);
    assert.equal(report.cases[0].httpStatus, status); assert.ok(!serializeAdaptiveLiveReport(report, apiKey).includes(apiKey));
  }
});
test('AGL-005: malformed or semantic-invalid output remains failed, not repaired or silently retried', async () => {
  const report = await evaluateAdaptiveGemini({ live: true, apiKey, model, caseIds: ['A'], fetch: async () =>
    new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{malformed' }] } }] }), { status: 200 }) });
  assert.equal(report.requestCount, 1); assert.equal(report.cases[0].jsonValid, false);
  assert.equal(report.cases[0].generationSpecValid, false); assert.equal(report.status, 'PARTIAL');
});
