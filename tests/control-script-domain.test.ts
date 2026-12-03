import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { components as AiComponents } from '../contracts/generated/internal-ai';
import type { components as PublicComponents } from '../contracts/generated/public';

// CS-MVP-M1 Test Contract v2 — pure domain rules (CS-MVP-017 content corpus, context digest).
// G1 originals are preserved in Git at 6b9a9eb; this file is the MVP rebase.
type Ai = AiComponents['schemas'];
type Public = PublicComponents['schemas'];
type Input = Ai['ControlScriptGenerationInput'];
type Content = Ai['ControlScriptContent'];
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  input: Input; result: Ai['ControlScriptGenerationResult']; draft: Public['ControlScript'];
};
const copy = <T>(value: T): T => structuredClone(value);

interface DomainRules {
  toMilliseconds(seconds: number): number;
  validateScriptContent(content: Content, setup: Input['setup'], sources: Pick<Input, 'profile' | 'setup' | 'angle'>): void;
  scriptContextDigest(projectId: string, context: Public['ControlScriptContext']): string;
}

// The module's public entry is the only seam; a missing module is UNAVAILABLE, never behavioral RED.
async function rules(): Promise<DomainRules> {
  const target = new URL('../server/src/modules/control-script/index.ts', import.meta.url);
  if (!existsSync(target)) throw new Error('UNAVAILABLE_RUNTIME_SEAM: control-script/index.ts');
  let module: Record<string, unknown>;
  try { module = await import(target.href); }
  catch (cause) { throw new Error('UNAVAILABLE_SETUP: importing control-script/index.ts', { cause }); }
  for (const name of ['toMilliseconds', 'validateScriptContent', 'scriptContextDigest']) {
    if (typeof module[name] !== 'function') throw new Error('UNAVAILABLE_RUNTIME_SEAM: control-script/index.ts#' + name);
  }
  return module as unknown as DomainRules;
}

test('[CS-MVP-017] frozen valid content is accepted without mutating accepted input', async () => {
  const domain = await rules(), before = copy(fixture);
  assert.doesNotThrow(() => domain.validateScriptContent(fixture.result.content, fixture.input.setup, fixture.input));
  assert.deepEqual(fixture, before);
});

for (const [seconds, milliseconds] of [[0, 0], [1.001, 1001], [27.333, 27333], [15, 15000], [1.0010000005, 1001]]) {
  test('[CS-MVP-017] exact integer milliseconds: ' + seconds, async () => {
    assert.equal((await rules()).toMilliseconds(seconds!), milliseconds);
  });
}
for (const value of [NaN, Infinity, -Infinity, 1.0001, 1.001000002, -0.001]) {
  test('[CS-MVP-017] invalid millisecond input is rejected: ' + value, async () => {
    const domain = await rules();
    assert.throws(() => domain.toMilliseconds(value));
  });
}

const invalidContent: [string, (content: Content) => void][] = [
  ['no scenes', c => { c.scenes = []; }],
  ['21 scenes', c => { c.scenes = Array.from({ length: 21 }, () => copy(c.scenes[0]!)); }],
  ['first start is not zero', c => { c.scenes[0]!.startSeconds = 0.001; }],
  ['end exceeds Setup', c => { c.scenes.at(-1)!.endSeconds = 15.001; }],
  ['last end before Setup', c => { c.scenes.at(-1)!.endSeconds = 14.999; }],
  ['gap', c => { c.scenes[1]!.startSeconds = 3.001; }],
  ['overlap', c => { c.scenes[1]!.startSeconds = 2.999; }],
  ['zero interval', c => { c.scenes[0]!.endSeconds = 0; }],
  ['reversed interval', c => { c.scenes[1]!.endSeconds = 2; }],
  ['sub-millisecond', c => { c.scenes[0]!.endSeconds = 3.0001; }],
  ['order does not start at zero', c => { c.scenes[0]!.order = 1; }],
  ['non-contiguous order', c => { c.scenes[1]!.order = 2; }],
  ['duplicate logical id', c => { c.scenes[1]!.id = c.scenes[0]!.id; }],
  ['blank visual direction', c => { c.scenes[0]!.visualDirection = ' '; }],
  ['no product visible', c => { c.scenes.forEach(s => { s.productDirection.visible = false; }); }],
  ['language override', c => { c.language = 'en'; }],
  ['duration override', c => { c.durationSeconds = 16; }],
  ['invented CTA', c => { c.cta = 'Giảm giá 90%'; }],
  ['missing exact CTA quote', c => { c.scenes[2]!.voiceOver = ''; c.scenes[2]!.onScreenText = ''; }],
  ['CTA role without marker', c => { c.scenes[2]!.isCTA = false; }],
  ['unknown evidence pointer', c => { c.scenes[0]!.evidence[0]!.field = '/facts/unknown'; }],
  ['evidence value mismatch', c => { c.scenes[0]!.evidence[0]!.value = 'Another product'; }],
  ['pointer must be JSON pointer', c => { c.scenes[0]!.evidence[0]!.field = 'facts.name'; }],
  ['malformed pointer escape', c => { c.scenes[0]!.evidence[0]!.field = '/facts/na~2me'; }],
  ['inherited property is not evidence', c => { c.scenes[0]!.evidence[0]!.field = '/facts/toString'; }],
  ['unsafe ungrounded clinical claim in speech', c => { c.scenes[0]!.voiceOver = 'Chữa khỏi mụn vĩnh viễn, đã chứng minh lâm sàng.'; }],
  ['unsupported proof role', c => { c.scenes[0]!.functionalRole = 'PROOF'; c.scenes[0]!.evidence = []; }],
];
for (const [variant, change] of invalidContent) {
  test('[CS-MVP-017] reject ' + variant, async () => {
    const domain = await rules(), content = copy(fixture.result.content);
    change(content);
    assert.throws(() => domain.validateScriptContent(content, fixture.input.setup, fixture.input), Error);
  });
}
test('[CS-MVP-017] visual-only scene with valid CTA elsewhere is accepted', async () => {
  const domain = await rules(), content = copy(fixture.result.content);
  content.scenes[0]!.voiceOver = ''; content.scenes[0]!.onScreenText = '';
  assert.doesNotThrow(() => domain.validateScriptContent(content, fixture.input.setup, fixture.input));
});
test('[CS-MVP-017] Setup without CTA permits no invented CTA and retains one visible scene', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  delete input.setup.cta; content.cta = '';
  content.scenes[2]!.functionalRole = 'DEMO'; content.scenes[2]!.isCTA = false;
  content.scenes[2]!.voiceOver = ''; content.scenes[2]!.onScreenText = ''; content.scenes[2]!.evidence = [];
  assert.doesNotThrow(() => domain.validateScriptContent(content, input.setup, input));
  content.scenes[2]!.isCTA = true;
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
});
test('[CS-MVP-017] one scene and twenty contiguous scenes are valid at the exact bounds', async () => {
  const domain = await rules();
  for (const count of [1, 20]) {
    const content = copy(fixture.result.content);
    content.scenes = Array.from({ length: count }, (_, order) => ({
      ...copy(fixture.result.content.scenes[0]!), id: 'scene-' + order, order,
      startSeconds: order * 15 / count, endSeconds: (order + 1) * 15 / count,
      functionalRole: order === count - 1 ? 'CTA' : 'DEMO', isCTA: order === count - 1,
      voiceOver: order === count - 1 ? content.cta : '', evidence: [],
    }));
    assert.doesNotThrow(() => domain.validateScriptContent(content, fixture.input.setup, fixture.input));
  }
});
test('[CS-MVP-017] 1.001 and 27.333 second boundaries fit a 30-second Setup', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  input.setup.durationSeconds = 30; content.durationSeconds = 30;
  content.scenes[0]!.endSeconds = 1.001;
  content.scenes[1]!.startSeconds = 1.001; content.scenes[1]!.endSeconds = 27.333;
  content.scenes[2]!.startSeconds = 27.333; content.scenes[2]!.endSeconds = 30;
  assert.doesNotThrow(() => domain.validateScriptContent(content, input.setup, input));
});
for (const field of ['voiceOver', 'onScreenText', 'visualDirection', 'cameraDirection', 'productAction'] as const) {
  test('[CS-MVP-017] supplied unsafe literal is rejected in every textual direction: ' + field, async () => {
    const domain = await rules(), content = copy(fixture.result.content);
    const unsafe = 'Chữa khỏi 100% trong 2 ngày, đã chứng minh lâm sàng.';
    if (field === 'productAction') content.scenes[0]!.productDirection.action = unsafe;
    else content.scenes[0]![field] = unsafe;
    assert.throws(() => domain.validateScriptContent(content, fixture.input.setup, fixture.input));
  });
}
// SOT: declared user claims cannot become clinical/performance proof, so repeating one is still rejected.
test('[CS-MVP-017] an unverified Profile claim does not license the same unsafe assertion', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  input.profile.facts.claims = ['Đã chứng minh lâm sàng, chữa khỏi mụn vĩnh viễn'];
  content.scenes[0]!.voiceOver = 'Đã chứng minh lâm sàng, chữa khỏi mụn vĩnh viễn';
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
});
test('[CS-MVP-017] escaped JSON-pointer and exact nonstring evidence are accepted; unescaped path is rejected', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  input.setup.voiceConfig = { 'creator/name': 'visible', enabled: true };
  content.scenes[0]!.evidence = [
    { source: 'creative-setup', field: '/voiceConfig/creator~1name', value: 'visible' },
    { source: 'creative-setup', field: '/durationSeconds', value: '15' },
    { source: 'creative-setup', field: '/voiceConfig/enabled', value: 'true' },
  ];
  assert.doesNotThrow(() => domain.validateScriptContent(content, input.setup, input));
  content.scenes[0]!.evidence[0]!.field = '/voiceConfig/creator/name';
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
});
test('[WP3-01] product visibility contradictions fail while negated product-absent scenes pass', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  // Contradiction: visible=false while camera explicitly shoots bottle & dropper cap
  content.scenes[0]!.productDirection = { visible: false, action: '' };
  content.scenes[0]!.visualDirection = 'Cận cảnh nắp ống nhỏ giọt và chai serum thủy tinh hổ phách.';
  content.scenes[0]!.cameraDirection = 'Cận cảnh logo trên chai';
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
  // Valid product-absent scene with negation
  content.scenes[0]!.visualDirection = 'Bối cảnh bàn trang điểm tối giản dưới ánh sáng ấm, chưa hiện sản phẩm.';
  content.scenes[0]!.cameraDirection = 'Cảnh trung tĩnh, không thấy chai sản phẩm';
  assert.doesNotThrow(() => domain.validateScriptContent(content, input.setup, input));
  // Contradiction: visible=false with nonempty product action
  content.scenes[0]!.productDirection = { visible: false, action: 'Cầm chai serum' };
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
});
test('[WP3-02] unsupported liquid-color hallucination is rejected while amber bottle color is preserved', async () => {
  const domain = await rules(), input = copy(fixture.input), content = copy(fixture.result.content);
  content.scenes[1]!.visualDirection = 'Cận cảnh chai thủy tinh màu hổ phách đặt trên nền đá tối giản.';
  assert.doesNotThrow(() => domain.validateScriptContent(content, input.setup, input));
  content.scenes[1]!.visualDirection = 'Quay chậm chất lỏng từ ống nhỏ giọt, nhấn mạnh màu sắc trong suốt.';
  assert.throws(() => domain.validateScriptContent(content, input.setup, input));
});

test('[CS-MVP-016] context digest is the frozen tuple and changes with every member', async () => {
  const domain = await rules(), context = fixture.draft.context;
  const expected = createHash('sha256').update(JSON.stringify(['control-script-v1', fixture.input.projectId,
    context.profileId, context.profileVersion, context.setupId, context.setupVersion,
    context.angleId, context.angleBatch, context.angleGenerationId])).digest('hex');
  assert.equal(domain.scriptContextDigest(fixture.input.projectId, context), expected);
  assert.equal(expected, 'ca04a9f1c3e1a57a1d17c6576d5310048deb1669b85fb995db2c40fdc565cf02');
  assert.equal(domain.scriptContextDigest(fixture.input.projectId, { ...context, contextDigest: 'ignored' }), expected);
  for (const field of ['profileId', 'profileVersion', 'setupId', 'setupVersion', 'angleId', 'angleBatch', 'angleGenerationId'] as const) {
    const changed = copy(context);
    Object.assign(changed, { [field]: typeof changed[field] === 'number' ? Number(changed[field]) + 1 : String(changed[field]) + '-changed' });
    assert.notEqual(domain.scriptContextDigest(fixture.input.projectId, changed), expected, field);
  }
});
