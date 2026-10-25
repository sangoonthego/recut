import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { components as AiComponents } from '../contracts/generated/internal-ai';

// CS-MVP-M1 Test Contract v2 — application entry points through the module index:
// the branded snapshot factory (CS-MVP-016) and the independent result boundary (CS-MVP-005/017).
// Service/worker behavior is proven against real HTTP/PostgreSQL in the API and DB suites.
type Ai = AiComponents['schemas'];
type Input = Ai['ControlScriptGenerationInput'];
type Result = Ai['ControlScriptGenerationResult'];
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  input: Input; result: Result;
};
const copy = <T>(value: T): T => structuredClone(value);
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

interface ScriptSnapshot { readonly snapshot: Input; readonly inputDigest: string }
interface Descriptor {
  provider: string; model: string; modelVersion: string; promptVersion: string; configurationVersion: string; simulated: boolean;
}
interface ResultBoundary {
  parseResult(raw: unknown, expected: { snapshot: ScriptSnapshot; descriptor: Descriptor }): Result;
}
interface ModuleEntry {
  createScriptSnapshot(raw: Input): ScriptSnapshot;
  createScriptResultBoundary(): ResultBoundary;
}

async function entry(): Promise<ModuleEntry> {
  const target = new URL('../server/src/modules/control-script/index.ts', import.meta.url);
  if (!existsSync(target)) throw new Error('UNAVAILABLE_RUNTIME_SEAM: control-script/index.ts');
  let module: Record<string, unknown>;
  try { module = await import(target.href); }
  catch (cause) { throw new Error('UNAVAILABLE_SETUP: importing control-script/index.ts', { cause }); }
  for (const name of ['createScriptSnapshot', 'createScriptResultBoundary']) {
    if (typeof module[name] !== 'function') throw new Error('UNAVAILABLE_RUNTIME_SEAM: control-script/index.ts#' + name);
  }
  return module as unknown as ModuleEntry;
}
function hasCode(expected: string) {
  return (error: unknown) => error instanceof Error && 'code' in error && (error as { code: unknown }).code === expected;
}

test('[CS-MVP-016] factory digest is SHA-256 of JSON.stringify of its own snapshot', async () => {
  const { createScriptSnapshot } = await entry(), before = copy(fixture.input);
  const bundle = createScriptSnapshot(fixture.input);
  assert.equal(bundle.inputDigest, sha(JSON.stringify(bundle.snapshot)));
  assert.match(bundle.inputDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(fixture.input, before, 'The factory must not mutate caller input');
  assert.deepEqual(bundle.snapshot, fixture.input, 'Every accepted value is preserved');
});

test('[CS-MVP-016] key-reordered equivalent inputs and a JSONB roundtrip give the same bundle digest', async () => {
  const { createScriptSnapshot } = await entry(), input = copy(fixture.input);
  input.setup.voiceConfig = { z: 1, A: 2, a: 3, 'é': 4, '中': 5, nested: { b: ['second', 'first'], a: true } };
  const reversed = copy(input);
  reversed.setup.voiceConfig = { nested: { a: true, b: ['second', 'first'] }, '中': 5, 'é': 4, a: 3, A: 2, z: 1 };
  const reorderedTop = Object.fromEntries(Object.entries(copy(input)).reverse()) as Input;
  const bundle = createScriptSnapshot(input);
  assert.equal(createScriptSnapshot(reversed).inputDigest, bundle.inputDigest);
  assert.equal(createScriptSnapshot(reorderedTop).inputDigest, bundle.inputDigest);
  assert.equal(createScriptSnapshot(JSON.parse(JSON.stringify(bundle.snapshot)) as Input).inputDigest, bundle.inputDigest);
  // Deterministic UTF-16 key order, never localeCompare; arrays keep their order.
  assert.deepEqual(Object.keys(bundle.snapshot.setup.voiceConfig!), ['A', 'a', 'nested', 'z', 'é', '中']);
  assert.deepEqual((bundle.snapshot.setup.voiceConfig as Record<string, unknown>).nested, { a: true, b: ['second', 'first'] });
});

for (const [name, change] of [
  ['array order', (i: Input) => { i.profile.facts.benefits = ['Second', ...i.profile.facts.benefits]; }],
  ['array element order', (i: Input) => { i.profile.facts.benefits = [...i.profile.facts.benefits, 'Second'].reverse(); }],
  ['scalar value', (i: Input) => { i.setup.durationSeconds = 30; }],
  ['scalar type', (i: Input) => { (i.setup as Record<string, unknown>).durationSeconds = '15'; }],
  ['present versus absent', (i: Input) => { delete i.setup.cta; }],
] as const) {
  test('[CS-MVP-016] a real input change gives a different digest: ' + name, async () => {
    const { createScriptSnapshot } = await entry(), changed = copy(fixture.input);
    change(changed);
    assert.notEqual(createScriptSnapshot(changed).inputDigest, createScriptSnapshot(fixture.input).inputDigest);
  });
}

test('[CS-MVP-016] the bundle is immutable and detached from caller and provider copies', async () => {
  const { createScriptSnapshot } = await entry(), input = copy(fixture.input);
  const bundle = createScriptSnapshot(input);
  input.setup.tone = 'mutated after acceptance';
  assert.notEqual(bundle.snapshot.setup.tone, 'mutated after acceptance');
  assert.throws(() => { (bundle as { inputDigest: string }).inputDigest = 'forged'; });
  assert.throws(() => { (bundle.snapshot.setup as { tone: string }).tone = 'forged'; });
  assert.equal(bundle.inputDigest, sha(JSON.stringify(bundle.snapshot)));
});

for (const [name, value] of [
  ['function', () => undefined], ['undefined member', undefined], ['NaN', Number.NaN], ['Infinity', Infinity],
  ['bigint', BigInt(1)], ['symbol', Symbol('x')], ['Date object', new Date(0)],
] as const) {
  test('[CS-MVP-016] non-JSON data is rejected, never coerced: ' + name, async () => {
    const { createScriptSnapshot } = await entry(), input = copy(fixture.input) as Input & Record<string, unknown>;
    (input.setup as Record<string, unknown>).voiceConfig = { bad: value };
    assert.throws(() => createScriptSnapshot(input));
  });
}
test('[CS-MVP-016] cyclic data is rejected', async () => {
  const { createScriptSnapshot } = await entry(), input = copy(fixture.input);
  const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
  input.setup.voiceConfig = cyclic;
  assert.throws(() => createScriptSnapshot(input));
});

// Result boundary: the expectation is the accepted bundle plus the trusted provider descriptor.
const descriptor: Descriptor = { provider: fixture.result.provenance.provider, model: 'fixture',
  modelVersion: fixture.result.provenance.modelVersion, promptVersion: fixture.result.provenance.promptVersion,
  configurationVersion: fixture.result.provenance.configurationVersion, simulated: true };
async function accepted() {
  const module = await entry(), snapshot = module.createScriptSnapshot(fixture.input);
  const result = copy(fixture.result);
  result.provenance.inputDigest = snapshot.inputDigest;
  return { boundary: module.createScriptResultBoundary(), expected: { snapshot, descriptor }, result };
}

test('[CS-MVP-005][CS-MVP-004] valid provider output crosses the independent BE boundary as a detached copy', async () => {
  const { boundary, expected, result } = await accepted();
  const parsed = boundary.parseResult(result, expected);
  assert.deepEqual(parsed.content, fixture.result.content);
  assert.equal(parsed.taskId, fixture.input.taskId);
  assert.equal(parsed.provenance.inputDigest, expected.snapshot.inputDigest);
  result.content.title = 'mutated after parse';
  assert.notEqual(parsed.content.title, 'mutated after parse');
});
test('[CS-MVP-005] raw-hash provenance of an unprepared input is not the business digest', async () => {
  const { boundary, expected } = await accepted();
  assert.throws(() => boundary.parseResult(copy(fixture.result), expected), hasCode('AI_PROVENANCE_MISMATCH'));
});
for (const [name, change, code] of [
  ['task identity', (r: Record<string, unknown>) => { r.taskId = 'other-run'; }, 'AI_IDENTITY_MISMATCH'],
  ['missing content', (r: Record<string, unknown>) => { delete r.content; }, 'AI_SCHEMA_INVALID'],
  ['unknown output field', (r: Record<string, unknown>) => { r.rawPrompt = 'private'; }, 'AI_SCHEMA_INVALID'],
  ['semantic content', (r: Record<string, unknown>) => { (r.content as Ai['ControlScriptContent']).scenes[0]!.visualDirection = ' '; }, 'AI_SCRIPT_OUTPUT_INVALID'],
] as const) {
  test('[CS-MVP-005] boundary classifies ' + name + ' as ' + code, async () => {
    const { boundary, expected, result } = await accepted();
    change(result as unknown as Record<string, unknown>);
    assert.throws(() => boundary.parseResult(result, expected), hasCode(code));
  });
}
for (const field of ['provider', 'modelVersion', 'promptVersion', 'configurationVersion', 'inputDigest', 'simulated'] as const) {
  test('[CS-MVP-005] trusted descriptor/snapshot rejects provenance mismatch: ' + field, async () => {
    const { boundary, expected, result } = await accepted();
    Object.assign(result.provenance, { [field]: field === 'simulated' ? false : 'untrusted' });
    assert.throws(() => boundary.parseResult(result, expected), hasCode('AI_PROVENANCE_MISMATCH'));
  });
}
for (const raw of ['{broken', JSON.stringify(fixture.result), null, [], 42]) {
  test('[CS-MVP-005] non-object provider output is a final schema failure: ' + typeof raw + ' ' + String(raw).slice(0, 12), async () => {
    const { boundary, expected } = await accepted();
    assert.throws(() => boundary.parseResult(raw, expected), hasCode('AI_SCHEMA_INVALID'));
  });
}
test('[CS-MVP-005] failure precedence: schema beats identity, identity beats provenance, provenance beats semantics', async () => {
  const { boundary, expected, result } = await accepted();
  const schemaAndIdentity = copy(result) as unknown as Record<string, unknown>;
  schemaAndIdentity.taskId = 'other'; schemaAndIdentity.rawPrompt = 'private';
  assert.throws(() => boundary.parseResult(schemaAndIdentity, expected), hasCode('AI_SCHEMA_INVALID'));
  const identityAndProvenance = copy(result); identityAndProvenance.taskId = 'other'; identityAndProvenance.provenance.provider = 'x';
  assert.throws(() => boundary.parseResult(identityAndProvenance, expected), hasCode('AI_IDENTITY_MISMATCH'));
  const provenanceAndSemantic = copy(result); provenanceAndSemantic.provenance.provider = 'x';
  provenanceAndSemantic.content.scenes[0]!.visualDirection = ' ';
  assert.throws(() => boundary.parseResult(provenanceAndSemantic, expected), hasCode('AI_PROVENANCE_MISMATCH'));
});

// Editable projection budget: UTF-8 JSON.stringify({expectedRevision:1,title,scenes}) <= 65536 bytes.
// Multibyte text reaches the budget while every field stays inside its frozen maxLength.
function sized(result: Result, target: number) {
  const scenes = Array.from({ length: 20 }, (_, order) => ({
    ...copy(fixture.result.content.scenes[0]!), id: 'scene-' + order, order,
    startSeconds: order * 0.75, endSeconds: (order + 1) * 0.75,
    functionalRole: (order === 19 ? 'CTA' : 'DEMO') as Ai['ControlScriptContent']['scenes'][number]['functionalRole'],
    isCTA: order === 19, voiceOver: order === 19 ? result.content.cta : '', evidence: [],
    // cameraDirection is optional but minLength 1 when present; an empty value would fail the schema first.
    onScreenText: '', visualDirection: 'Cận cảnh', cameraDirection: 'Cận cảnh', productDirection: { visible: true, action: '' },
  }));
  result.content.scenes = scenes;
  const measure = () => Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title: result.content.title, scenes: result.content.scenes }));
  const limits = { visualDirection: 800, voiceOver: 500, onScreenText: 300, cameraDirection: 300 } as const;
  for (const scene of scenes.slice(0, 19)) {
    for (const [field, limit] of Object.entries(limits) as [keyof typeof limits, number][]) {
      const remaining = target - measure(), room = limit - [...scene[field]].length;
      if (remaining <= 0) break;
      const wide = Math.min(room, Math.floor(remaining / 3)), narrow = Math.min(room - wide, remaining - wide * 3);
      scene[field] += 'ạ'.repeat(wide) + 'a'.repeat(narrow);
    }
  }
  assert.equal(measure(), target, 'fixture must hit the exact projection size');
}
for (const [bytes, passes] of [[65536, true], [65537, false]] as const) {
  test('[CS-MVP-017][CS-MVP-005] editable projection of exactly ' + bytes + ' UTF-8 bytes ' + (passes ? 'passes' : 'fails'), async () => {
    const { boundary, expected, result } = await accepted();
    sized(result, bytes);
    if (passes) assert.doesNotThrow(() => boundary.parseResult(result, expected));
    else assert.throws(() => boundary.parseResult(result, expected), hasCode('AI_SCRIPT_OUTPUT_INVALID'));
  });
}
