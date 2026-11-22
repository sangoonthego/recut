import assert from 'node:assert/strict';
import { test } from 'node:test';
import base from './fixtures/generation-context-v1/serum-minimal/generation-context.json';
import type { GenerationContextView } from '../src/local-foundation/types';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { compileAdaptiveGeneration, validateGenerationSpec, type GenerationPromptProvider } from '../src/generation-preparation/adaptive-compiler';
import { digest, type PromptDraft } from '../src/generation-preparation/generation-spec';

const options = { targetCapabilityId: 'fixture-video-v1' };
const now = () => new Date('2026-11-22T00:00:00.000Z');
function fixture(kind = 'dropper', style = 'premium studio', count = 3, duration = 15) {
  const c = structuredClone(base) as GenerationContextView;
  c.profile.facts.name = kind === 'tube' ? 'Mock Moisturizer' : 'Mock Serum';
  c.profile.facts.summary = kind === 'tube' ? 'Flexible squeeze tube, cap, cream.' : 'Glass dropper bottle, cap, liquid.';
  c.profile.facts.evidence = [{ field: 'summary', value: c.profile.facts.summary, source: 'product-input' }];
  c.setup.tone = style; c.setup.durationSeconds = duration; c.setup.cta = ''; c.setup.creativeConstraints = [];
  c.approvedScript.content.durationSeconds = duration; c.approvedScript.content.cta = '';
  c.approvedScript.content.scenes = Array.from({ length: count }, (_, i) => ({ id: `shot-${i}`, order: i,
    startSeconds: Math.round(i * duration / count * 1000) / 1000, endSeconds: Math.round((i + 1) * duration / count * 1000) / 1000,
    functionalRole: i === 0 ? 'PRODUCT_REVEAL' : 'DEMO', voiceOver: '', onScreenText: '',
    visualDirection: `${style} presentation of the ${kind === 'tube' ? 'squeeze tube' : 'dropper bottle'}.`, cameraDirection: 'Static camera.',
    productDirection: { visible: true, action: i === 1 ? kind === 'tube' ? 'Dispense cream from the squeeze tube.' : 'Lift the dropper above the bottle.' : 'Hold the product still.' },
    isCTA: false, evidence: [] }));
  return c;
}
const descriptor = { provider: 'mock', model: 'fixture-model', promptVersion: 'mock-v1', configurationVersion: 'mock-v1', simulated: true };
function draft(c: ReturnType<typeof normalizeAdaptiveContext>): PromptDraft {
  return { shots: c.source.approvedScript.content.scenes.map((s, i) => ({ sceneId: s.id,
    visualPrompt: `${s.visualDirection} ${s.productDirection.action}`, cameraMotion: c.shots[i].camera.instruction,
    subjectMotion: s.productDirection.action, pacing: 'Follow the approved action.', negativePrompt: '' })) };
}
const provider: GenerationPromptProvider = { descriptor, compile: async c => draft(c) };
const fails = async (c: GenerationContextView, code: string) => assert.rejects(compileAdaptiveGeneration(c, options, provider), { code });

for (const [kind, style, label] of [['dropper', 'premium studio', 'A serum dropper'], ['tube', 'natural UGC', 'B moisturizer UGC'],
  ['dropper', 'natural UGC', 'C serum UGC'], ['tube', 'premium studio', 'D moisturizer premium']]) {
  test(`AG-${label}: structure and creative style follow approved context independently`, async () => {
    const c = fixture(kind, style), result = await compileAdaptiveGeneration(c, options, provider, now);
    assert.equal(result.shots.length, 3); assert.equal(result.output.durationSeconds, 15);
    assert.equal(result.provenance.simulated, true); assert.equal(result.executionReady, false); assert.equal(result.reviewRequired, true);
    assert.match(result.shots[1].visualPrompt, new RegExp(kind === 'tube' ? 'squeeze tube' : 'dropper'));
    assert.ok(result.shots.every(s => s.visualPrompt.includes(style)));
    assert.deepEqual(result.shots.map(s => [s.sceneId, s.order, s.startSeconds, s.endSeconds, s.approvedProductAction]),
      c.approvedScript.content.scenes.map(s => [s.id, s.order, s.startSeconds, s.endSeconds, s.productDirection.action]));
    assert.equal(result.context.scriptRevision, c.approvedScript.revision);
    assert.equal(result.provenance.createdAt, now().toISOString());
    assert.deepEqual(validateGenerationSpec(result, normalizeAdaptiveContext(c, options)), result);
  });
}
test('AG-E: missing required references reject before any model call, without fabrication', async () => {
  let calls = 0; const c = fixture();
  await assert.rejects(compileAdaptiveGeneration(c, { ...options, shotAssets: { 'shot-1': ['unavailable-hand-reference'] } },
    { descriptor, compile: async () => { calls++; return {}; } }), { code: 'GEN_ASSET_MISSING' });
  assert.equal(calls, 0);
  c.assets = []; await fails(c, 'GEN_CONTEXT_INVALID');
});
test('AG-F: approved camera wins; absent camera defaults explicitly and never from category', () => {
  const c = fixture(); c.approvedScript.content.scenes[0].cameraDirection = 'Track left.';
  delete c.approvedScript.content.scenes[1].cameraDirection;
  const n = normalizeAdaptiveContext(c, options);
  assert.deepEqual(n.shots[0].camera, { instruction: 'Track left.', origin: 'EXPLICIT' });
  assert.deepEqual(n.shots[1].camera, { instruction: 'Static camera.', origin: 'DEFAULTED' });
});
test('AG-H: hallucinated claims, ingredients, wrong anatomy, injected style and camera conflicts reject', async () => {
  for (const [text, code] of [['Cures acne permanently.', 'GEN_UNSUPPORTED_CLAIM'], ['Contains niacinamide.', 'GEN_UNGROUNDED_INGREDIENT'],
    ['Squeeze the tube.', 'GEN_ANATOMY_CONFLICT'], ['Luxury splash background.', 'GEN_STYLE_INJECTION'], ['Dolly forward.', 'GEN_CAMERA_CONFLICT']]) {
    const p: GenerationPromptProvider = { descriptor, compile: async c => { const d = draft(c); d.shots[0].visualPrompt = text; return d; } };
    await assert.rejects(compileAdaptiveGeneration(fixture(), options, p), { code });
  }
});
test('AG-INPUT: rejected approval, unsupported claims, contradictory structure, gaps/overlaps/order preserve sources', async () => {
  const edits: [((c: GenerationContextView) => void), string][] = [
    [c => { c.profile.status = 'draft'; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.setup.status = 'draft'; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.selectedAngle.status = 'candidate'; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.approvedScript.status = 'draft'; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.approvedScript.content.scenes[1].startSeconds += 0.1; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.approvedScript.content.scenes[1].startSeconds -= 0.1; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.approvedScript.content.scenes[1].order = 0; }, 'GEN_CONTEXT_INVALID'],
    [c => { c.approvedScript.content.scenes[0].onScreenText = 'Guaranteed cure'; }, 'GEN_UNSUPPORTED_CLAIM'],
    [c => { c.approvedScript.content.scenes[0].productDirection.action = 'Squeeze the bottle'; }, 'GEN_ANATOMY_CONFLICT'],
    [c => { c.profile.facts.summary += ' and flexible tube'; }, 'GEN_ANATOMY_CONFLICT'],
  ];
  for (const [edit, code] of edits) { const c = fixture(); edit(c); await fails(c, code); }
});
test('AG-TIMING: multiple shot counts and durations preserve exact approved millisecond boundaries and copy', async () => {
  for (const [count, duration] of [[1, 5], [4, 17], [7, 30]]) {
    const c = fixture('tube', 'natural UGC', count, duration);
    c.approvedScript.content.scenes[0].voiceOver = 'Sản phẩm trên tay.';
    c.approvedScript.content.scenes[0].onScreenText = 'Bao bì';
    const r = await compileAdaptiveGeneration(c, options, provider);
    assert.equal(r.shots.length, count); assert.equal(r.shots.at(-1)?.endSeconds, duration);
    assert.equal(r.shots[0].voiceOver, 'Sản phẩm trên tay.'); assert.equal(r.shots[0].onScreenText, 'Bao bì');
  }
});
test('AG-UNKNOWN: category does not invent anatomy and interactions block with unknown structure', async () => {
  const c = fixture(); c.profile.facts.summary = 'Product identity only.'; c.profile.facts.evidence = [];
  assert.equal(normalizeAdaptiveContext({ ...c, approvedScript: { ...c.approvedScript,
    content: { ...c.approvedScript.content, scenes: c.approvedScript.content.scenes.map(s => ({ ...s,
      visualDirection: 'Show supplied packaging.', productDirection: { visible: true, action: 'Hold still.' } })) } } }, options).anatomy.kind, 'unknown');
  await fails(c, 'GEN_ANATOMY_UNKNOWN');
});
test('AG-OUTPUT: malformed, missing, extra and reordered provider shots are never promoted', async () => {
  for (const mutate of [(d: PromptDraft) => { d.shots.pop(); }, (d: PromptDraft) => { d.shots.reverse(); },
    (d: PromptDraft) => { Object.assign(d.shots[0], { startSeconds: 123 }); }]) {
    await assert.rejects(compileAdaptiveGeneration(fixture(), options, { descriptor, compile: async c => { const d = draft(c); mutate(d); return d; } }));
  }
});
test('AG-BINDING: tampered spec metadata, source context and limitations reject', async () => {
  const c = fixture(), n = normalizeAdaptiveContext(c, options), r = await compileAdaptiveGeneration(c, options, provider, now);
  for (const mutate of [(s: typeof r) => { s.shots[0].endSeconds = 4; }, (s: typeof r) => { s.shots[0].voiceOver = 'new copy'; },
    (s: typeof r) => { s.context.scriptRevision++; }, (s: typeof r) => { s.limitations.pop(); },
    (s: typeof r) => { s.shots[0].referenceAssetIds = []; }]) {
    const changed = structuredClone(r); mutate(changed);
    assert.throws(() => validateGenerationSpec(changed, n), { code: 'GEN_SPEC_SOURCE_MISMATCH' });
  }
});
test('AG-SNAPSHOT: caller mutation during provider await cannot change accepted context or provenance', async () => {
  const c = fixture(), original = digest(c);
  const promise = compileAdaptiveGeneration(c, options, { descriptor, compile: async n => {
    await Promise.resolve(); assert.equal(digest(n.source), original); return draft(n);
  } }, now);
  c.profile.facts.name = 'changed';
  const r = await promise;
  assert.equal(r.provenance.compilerInputDigest, digest({ source: fixture(), options: { ...options, shotAssets: {} } }));
  assert.equal(Object.isFrozen(r.shots[0]), true);
});
test('AG-REVIEW-01: moving camera direction, product visibility and negative conditioning cannot contradict approved intent', async () => {
  const camera = fixture(); camera.approvedScript.content.scenes[0].cameraDirection = 'Pan left.';
  await assert.rejects(compileAdaptiveGeneration(camera, options, { descriptor, compile: async c => {
    const d = draft(c); d.shots[0].cameraMotion = 'Pan right.'; return d;
  } }), { code: 'GEN_CAMERA_CONFLICT' });
  const hidden = fixture(); hidden.approvedScript.content.scenes[1].productDirection = { visible: false, action: '' };
  hidden.approvedScript.content.scenes[1].visualDirection = 'A view of the empty background.';
  await assert.rejects(compileAdaptiveGeneration(hidden, options, { descriptor, compile: async c => {
    const d = draft(c); d.shots[1].visualPrompt = 'Show the product bottle.'; d.shots[1].subjectMotion = 'Background remains still.'; return d;
  } }), { code: 'GEN_VISIBILITY_CONFLICT' });
  await assert.rejects(compileAdaptiveGeneration(fixture(), options, { descriptor, compile: async c => {
    const d = draft(c); d.shots[0].negativePrompt = 'dropper, brand identity, premium studio'; return d;
  } }), { code: 'GEN_NEGATIVE_UNSUPPORTED' });
});
test('AG-REVIEW-02: negative/uncertain summary mentions never authorize ingredients', async () => {
  const c = fixture(); c.profile.facts.summary += ' Product without niacinamide.';
  c.profile.facts.missingFields = ['retinol'];
  for (const phrase of ['Contains niacinamide.', 'Contains retinol.']) await assert.rejects(compileAdaptiveGeneration(c, options, {
    descriptor, compile: async n => { const d = draft(n); d.shots[0].visualPrompt = phrase; return d; },
  }), { code: 'GEN_UNGROUNDED_INGREDIENT' });
});
test('AG-REVIEW-03: visibility is screened across all executed prompt fields, including subject motion', async () => {
  const hidden = fixture(); hidden.approvedScript.content.scenes[1].productDirection = { visible: false, action: '' };
  hidden.approvedScript.content.scenes[1].visualDirection = 'An empty background.';
  await assert.rejects(compileAdaptiveGeneration(hidden, options, { descriptor, compile: async c => {
    const d = draft(c); d.shots[1].visualPrompt = 'An empty background.';
    d.shots[1].subjectMotion = 'Move the product bottle across the frame.'; return d;
  } }), { code: 'GEN_VISIBILITY_CONFLICT' });
});
