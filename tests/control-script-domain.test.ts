import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import type { components as AiComponents } from '../contracts/generated/internal-ai';
import type { components as PublicComponents } from '../contracts/generated/public';

type Ai = AiComponents['schemas'];
type Public = PublicComponents['schemas'];
type Input = Ai['ControlScriptGenerationInput'];
type Content = Ai['ControlScriptContent'];
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  input: Input; result: Ai['ControlScriptGenerationResult']; draft: Public['ControlScript'];
};
const copy = <T>(value: T): T => structuredClone(value);

async function seam<T>(relative: string, names: string[]): Promise<T> {
  const target = new URL('../server/src/modules/control-script/' + relative, import.meta.url);
  if (!existsSync(target)) throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative);
  let module: Record<string, unknown>;
  try {
    module = await import(target.href);
  } catch (cause) {
    throw new Error('UNAVAILABLE_SETUP: importing ' + relative, { cause });
  }
  for (const name of names) if (typeof module[name] !== 'function') {
    throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative + '#' + name);
  }
  return module as T;
}

interface ContentRules {
  toMilliseconds(seconds: number): number;
  validateScriptContent(content: Content, setup: Input['setup'], sources: Pick<Input, 'profile' | 'setup' | 'angle'>): void;
}
const contentRules = () => seam<ContentRules>('domain/content-validation.ts', ['toMilliseconds', 'validateScriptContent']);
interface SnapshotRules {
  prepareScriptInput(input: Input): Input;
  scriptInputDigest(input: Input): string;
  scriptContextDigest(projectId: string, context: Public['ControlScriptContext']): string;
}
const snapshotRules = () => seam<SnapshotRules>('application/input-snapshot.ts',
  ['prepareScriptInput', 'scriptInputDigest', 'scriptContextDigest']);

test('[CS-TC-009][CS-TC-028] frozen valid content is accepted without mutating accepted input', async () => {
  const rules = await contentRules(), before = copy(fixture);
  assert.doesNotThrow(() => rules.validateScriptContent(fixture.result.content, fixture.input.setup, fixture.input));
  assert.deepEqual(fixture, before);
});

for (const [seconds, milliseconds] of [[0, 0], [1.001, 1001], [27.333, 27333], [15, 15000], [1.0010000005, 1001]]) {
  test('[CS-TC-028] exact integer milliseconds: ' + seconds, async () => {
    assert.equal((await contentRules()).toMilliseconds(seconds!), milliseconds);
  });
}
for (const value of [NaN, Infinity, -Infinity, 1.0001, 1.001000002, -0.001]) {
  test('[CS-TC-028] invalid millisecond input is rejected: ' + value, async () => {
    const awaitedRules = await contentRules();
    assert.throws(() => awaitedRules.toMilliseconds(value));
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
  ['unsafe ungrounded clinical claim in speech', c => { c.scenes[0]!.voiceOver = 'Chữa khỏi mụn vĩnh viễn, đã chứng minh lâm sàng.'; }],
  ['unsupported proof role', c => { c.scenes[0]!.functionalRole = 'PROOF'; c.scenes[0]!.evidence = []; }],
];
for (const [variant, change] of invalidContent) {
  test('[CS-TC-024][CS-TC-028] reject ' + variant, async () => {
    const rules = await contentRules(), content = copy(fixture.result.content);
    change(content);
    assert.throws(() => rules.validateScriptContent(content, fixture.input.setup, fixture.input), Error);
  });
}
test('[CS-TC-028] visual-only scene with valid CTA elsewhere is accepted', async () => {
  const rules = await contentRules(), content = copy(fixture.result.content);
  content.scenes[0]!.voiceOver = ''; content.scenes[0]!.onScreenText = '';
  assert.doesNotThrow(() => rules.validateScriptContent(content, fixture.input.setup, fixture.input));
});
test('[CS-TC-028] Setup without CTA permits no invented CTA and retains one visible scene', async () => {
  const rules = await contentRules(), input = copy(fixture.input), content = copy(fixture.result.content);
  delete input.setup.cta; content.cta = '';
  content.scenes[2]!.functionalRole = 'DEMO'; content.scenes[2]!.isCTA = false;
  content.scenes[2]!.voiceOver = ''; content.scenes[2]!.onScreenText = ''; content.scenes[2]!.evidence = [];
  assert.doesNotThrow(() => rules.validateScriptContent(content, input.setup, input));
  content.scenes[2]!.isCTA = true;
  assert.throws(() => rules.validateScriptContent(content, input.setup, input));
});
test('[CS-TC-028] one scene and twenty contiguous scenes are valid at the exact bounds', async () => {
  const rules = await contentRules();
  for (const count of [1, 20]) {
    const content = copy(fixture.result.content);
    content.scenes = Array.from({ length: count }, (_, order) => ({
      ...copy(fixture.result.content.scenes[0]!), id: 'scene-' + order, order,
      startSeconds: order * 15 / count, endSeconds: (order + 1) * 15 / count,
      functionalRole: order === count - 1 ? 'CTA' : 'DEMO', isCTA: order === count - 1,
      voiceOver: order === count - 1 ? content.cta : '', evidence: [],
    }));
    assert.doesNotThrow(() => rules.validateScriptContent(content, fixture.input.setup, fixture.input));
  }
});
test('[CS-TC-028] 1.001 and27.333 second boundaries fit a30-second Setup without floating multipleOf rejection', async () => {
  const rules = await contentRules(), input = copy(fixture.input), content = copy(fixture.result.content);
  input.setup.durationSeconds = 30; content.durationSeconds = 30;
  content.scenes[0]!.endSeconds = 1.001;
  content.scenes[1]!.startSeconds = 1.001; content.scenes[1]!.endSeconds = 27.333;
  content.scenes[2]!.startSeconds = 27.333; content.scenes[2]!.endSeconds = 30;
  assert.doesNotThrow(() => rules.validateScriptContent(content, input.setup, input));
});
for (const field of ['voiceOver', 'onScreenText', 'visualDirection', 'cameraDirection', 'productAction'] as const) {
  test('[CS-TC-028] supplied unsafe literal is rejected in every textual direction: ' + field, async () => {
    const rules = await contentRules(), content = copy(fixture.result.content);
    const unsafe = 'Chữa khỏi 100% trong 2 ngày, đã chứng minh lâm sàng.';
    if (field === 'productAction') content.scenes[0]!.productDirection.action = unsafe;
    else content.scenes[0]![field] = unsafe;
    assert.throws(() => rules.validateScriptContent(content, fixture.input.setup, fixture.input));
  });
}
test('[CS-TC-028] escaped JSON-pointer and exact nonstring evidence are accepted; unescaped path is rejected', async () => {
  const rules = await contentRules(), input = copy(fixture.input), content = copy(fixture.result.content);
  input.setup.voiceConfig = { 'creator/name': 'visible', enabled: true };
  content.scenes[0]!.evidence = [
    { source: 'creative-setup', field: '/voiceConfig/creator~1name', value: 'visible' },
    { source: 'creative-setup', field: '/durationSeconds', value: '15' },
    { source: 'creative-setup', field: '/voiceConfig/enabled', value: 'true' },
  ];
  assert.doesNotThrow(() => rules.validateScriptContent(content, input.setup, input));
  content.scenes[0]!.evidence[0]!.field = '/voiceConfig/creator/name';
  assert.throws(() => rules.validateScriptContent(content, input.setup, input));
});

test('[CS-PM-003][CS-TC-010] frozen input digest hashes the exact snapshot, not a second canonical form', async () => {
  const rules = await snapshotRules();
  assert.equal(rules.scriptInputDigest(fixture.input), '600e6c09cf40e6e420ef2f9170c3f88f308039287a79cfb5fb7df1e0bd811889');
  assert.equal(rules.scriptInputDigest(fixture.input),
    createHash('sha256').update(JSON.stringify(fixture.input)).digest('hex'));
});
test('[CS-PM-004][CS-TC-019] context digest uses every frozen tuple member, independently of input digest', async () => {
  const rules = await snapshotRules(), context = fixture.draft.context;
  assert.equal(rules.scriptContextDigest(fixture.input.projectId, context),
    'ca04a9f1c3e1a57a1d17c6576d5310048deb1669b85fb995db2c40fdc565cf02');
  for (const field of ['profileId', 'profileVersion', 'setupId', 'setupVersion', 'angleId', 'angleBatch', 'angleGenerationId'] as const) {
    const changed = copy(context);
    Object.assign(changed, { [field]: typeof changed[field] === 'number' ? Number(changed[field]) + 1 : String(changed[field]) + '-changed' });
    assert.notEqual(rules.scriptContextDigest(fixture.input.projectId, changed), context.contextDigest, field);
  }
});
test('[CS-PM-002][CS-PM-003] input preparation is stable over object order and JSONB roundtrip, preserving arrays and absence', async () => {
  const rules = await snapshotRules(), input = copy(fixture.input);
  input.setup.voiceConfig = { z: 1, A: 2, a: 3, 'é': 4, '中': 5, nested: { b: ['second', 'first'], a: true } };
  const reverse = copy(input);
  reverse.setup.voiceConfig = { nested: { a: true, b: ['second', 'first'] }, '中': 5, 'é': 4, a: 3, A: 2, z: 1 };
  const before = copy(input), prepared = rules.prepareScriptInput(input);
  assert.equal(JSON.stringify(prepared), JSON.stringify(rules.prepareScriptInput(reverse)));
  assert.equal(JSON.stringify(prepared), JSON.stringify(rules.prepareScriptInput(JSON.parse(JSON.stringify(prepared)))));
  assert.deepEqual(input, before, 'Preparing acceptance must not mutate caller input');
  assert.deepEqual(Object.keys(prepared.setup.voiceConfig!), ['A', 'a', 'nested', 'z', 'é', '中'],
    'UTF-16 key order must not silently become localeCompare order');
  assert.equal(prepared.setup.voiceConfig!.A, 2);
  assert.deepEqual(prepared.setup.voiceConfig!.nested, { a: true, b: ['second', 'first'] });
  assert.equal(Object.hasOwn(prepared.setup, 'audienceOverride'), false);
});
for (const [offset, inputDigest, contextDigest] of [
  [101, 'cd4e6c1ed4b6ea69ca67f36abfa30cc9a4ed8885eac34420d9b72ec2fcdf7c8f', '4c36a6f4f49005d5bbc6c3718a6781417903d49db20c8a4955fe400729cafe7a'],
  [201, '6c97b5da2a67528da2d3b7d5269029ff123a9f8e91f288444bc9ea02dc703f8b', '748f642a472ea749871ecf13b11c608450caffaed5f407d31af5b3f001667abd'],
] as const) {
  test('[CS-PM-002] independent approved UUID/digest vector: ' + offset, async () => {
    const rules = await snapshotRules();
    const keys = ['project-1', 'product-1', 'profile-1', 'setup-1', 'angle-1', 'angle-job-1', 'script-job-1', 'script-1', 'script-2'];
    const map = new Map(keys.map((key, i) => [key, '00000000-0000-4000-8000-' + String(offset + i).padStart(12, '0')]));
    const translated = JSON.parse(JSON.stringify(fixture.input, (_key, value: unknown) =>
      typeof value === 'string' ? map.get(value) ?? value : value)) as Input;
    const context = JSON.parse(JSON.stringify(fixture.draft.context, (_key, value: unknown) =>
      typeof value === 'string' ? map.get(value) ?? value : value)) as Public['ControlScriptContext'];
    const prepared = rules.prepareScriptInput(translated);
    assert.equal(Buffer.byteLength(JSON.stringify(prepared)), 2610);
    assert.equal(rules.scriptInputDigest(prepared), inputDigest);
    assert.equal(rules.scriptContextDigest(prepared.projectId, context), contextDigest);
  });
}

interface ResultBoundary {
  assertInput(input: Input): void;
  parseResult(raw: unknown, expected: {
    acceptedInput: Input; inputDigest: string; descriptor: Record<string, string | boolean>;
  }): Ai['ControlScriptGenerationResult'];
}
const boundary = async () => (await seam<{ createScriptResultBoundary(): ResultBoundary }>('index.ts', ['createScriptResultBoundary'])).createScriptResultBoundary();
const expectation = () => ({
  acceptedInput: copy(fixture.input), inputDigest: fixture.result.provenance.inputDigest,
  descriptor: { provider: fixture.result.provenance.provider, model: 'fixture',
    modelVersion: fixture.result.provenance.modelVersion, promptVersion: fixture.result.provenance.promptVersion,
    configurationVersion: fixture.result.provenance.configurationVersion, simulated: true },
});
function hasCode(expected: string) {
  return (error: unknown) => error instanceof Error && 'code' in error && error.code === expected;
}
test('[CS-TC-008][CS-TC-009][CS-DS-001][CS-PM-012] raw provider output crosses the real independent BE boundary', async () => {
  const validator = await boundary();
  validator.assertInput(fixture.input);
  const result = validator.parseResult(copy(fixture.result), expectation());
  assert.deepEqual(result.content, fixture.result.content);
  assert.equal(result.taskId, fixture.input.taskId);
});
for (const [name, change, code] of [
  ['task identity', (r: Record<string, unknown>) => { r.taskId = 'other-run'; }, 'AI_IDENTITY_MISMATCH'],
  ['missing content', (r: Record<string, unknown>) => { delete r.content; }, 'AI_SCHEMA_INVALID'],
  ['unknown output field', (r: Record<string, unknown>) => { r.rawPrompt = 'private'; }, 'AI_SCHEMA_INVALID'],
] as const) {
  test('[CS-TC-010][CS-DS-003][CS-PM-012] boundary rejects ' + name, async () => {
    const validator = await boundary(), result: Record<string, unknown> = copy(fixture.result);
    change(result);
    assert.throws(() => validator.parseResult(result, expectation()), hasCode(code));
  });
}
for (const field of ['provider', 'modelVersion', 'promptVersion', 'configurationVersion', 'inputDigest', 'simulated'] as const) {
  test('[CS-TC-010][CS-DS-003][CS-PM-012] trusted descriptor/input rejects provenance mismatch: ' + field, async () => {
    const validator = await boundary(), result = copy(fixture.result);
    Object.assign(result.provenance, { [field]: field === 'simulated' ? false : 'untrusted' });
    assert.throws(() => validator.parseResult(result, expectation()), hasCode('AI_PROVENANCE_MISMATCH'));
  });
}
test('[CS-TC-010][CS-DS-003][CS-PM-012] malformed provider JSON is final schema failure', async () => {
  const validator = await boundary();
  assert.throws(() => validator.parseResult('{broken', expectation()), hasCode('AI_SCHEMA_INVALID'));
});
test('[CS-TC-024] otherwise shape-valid generated content beyond64KiB editable projection is unpublishable', async () => {
  const validator = await boundary(), result = copy(fixture.result);
  result.content.scenes = Array.from({ length: 20 }, (_, order) => ({
    ...copy(fixture.result.content.scenes[0]!), id: 'scene-' + order, order,
    startSeconds: order * 0.75, endSeconds: (order + 1) * 0.75,
    functionalRole: order === 19 ? 'CTA' : 'DEMO', isCTA: order === 19,
    voiceOver: order === 19 ? result.content.cta : 'ạ'.repeat(500),
    onScreenText: 'ạ'.repeat(300), visualDirection: 'ạ'.repeat(800), cameraDirection: 'ạ'.repeat(300),
    productDirection: { visible: true, action: 'ạ'.repeat(200) }, evidence: [],
  }));
  assert.ok(Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title: result.content.title, scenes: result.content.scenes })) > 65536);
  assert.throws(() => validator.parseResult(result, expectation()), hasCode('AI_SCRIPT_OUTPUT_INVALID'));
});
