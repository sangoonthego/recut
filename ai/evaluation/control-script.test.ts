import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { validateContract } from '../../contracts/runtime';
import { ControlScriptError, DeterministicControlScriptProvider, generateControlScript,
  type ControlScriptProvider, type ControlScriptResult } from '../capabilities/control-script-generation';
import { controlScriptFixture } from './control-script-fixtures';
import OpenAI from 'openai';
import { OpenAiControlScriptProvider, controlScriptOpenAiSchema } from '../providers/control-script-openai';
import { controlScriptProvider, type ControlScriptProviderConfig } from '../providers/control-script';
import { CONTROL_SCRIPT_PROMPT_VERSION, controlScriptContext } from '../prompts/control-script';

const fixed = () => new Date('2026-10-04T01:00:00.000Z');
const provider = new DeterministicControlScriptProvider(fixed);
const errorKind = (kind: ControlScriptError['kind']) => (e: unknown) => e instanceof ControlScriptError && e.kind === kind;

for (const product of ['serum', 'sunscreen', 'moisturizer'] as const) {
  test(`${product}: frozen contract, selected direction, exact facts, CTA and contiguous ms timeline`, async () => {
    const input = controlScriptFixture(product);
    validateContract('ControlScriptGenerationInput', input);
    const output = await generateControlScript(input, provider);
    validateContract('ControlScriptGenerationResult', output);
    assert.equal(output.content.title, input.angle.candidate.title);
    for (const field of ['targetProblem', 'corePromise', 'productRole', 'hookDirection', 'proofDirection'] as const) {
      assert.ok(output.content.scenes.some(s => s.visualDirection.includes(input.angle.candidate[field])));
    }
    assert.ok(output.content.scenes.some(s => s.voiceOver === input.profile.facts.name));
    assert.ok(output.content.scenes.some(s => s.isCTA && s.onScreenText === input.setup.cta));
    let end = 0;
    output.content.scenes.forEach((s, i) => {
      assert.equal(s.startSeconds, end); assert.ok(s.endSeconds > s.startSeconds); assert.equal(s.order, i);
      assert.ok(Math.abs(s.endSeconds * 1000 - Math.round(s.endSeconds * 1000)) < 0.000001); end = s.endSeconds;
      for (const e of s.evidence) {
        let value: unknown = e.source === 'product-profile' ? input.profile : e.source === 'creative-setup' ? input.setup : input.angle;
        for (const key of e.field.slice(1).split('/')) value = (value as Record<string, unknown>)[key];
        assert.equal(e.value, typeof value === 'string' ? value : JSON.stringify(value));
      }
    });
    assert.equal(end, input.setup.durationSeconds);
    const spoken = output.content.scenes.map(s => s.voiceOver + s.onScreenText).join(' ');
    assert.doesNotMatch(spoken, /SPF|\d+%|clinical|bác sĩ|niacinamide|retinol|giảm giá|trị mụn/i);
    if (product === 'moisturizer') assert.ok(spoken.includes(input.profile.facts.benefits[0]));
    if (product === 'serum') assert.ok(output.content.scenes.filter(s => s.functionalRole === 'DEMO').length >= 2);
  });
}

test('reproducible content, descriptor equality, timestamp and key-order-sensitive digest', async () => {
  const input = controlScriptFixture(); const before = structuredClone(input);
  const a = await generateControlScript(input, provider); const b = await generateControlScript(input, provider);
  assert.deepEqual(a, b); assert.deepEqual(input, before);
  for (const key of ['provider', 'modelVersion', 'promptVersion', 'configurationVersion', 'simulated'] as const)
    assert.equal(a.provenance[key], provider.descriptor[key]);
  assert.equal(a.provenance.createdAt, fixed().toISOString());
  assert.equal(a.provenance.inputDigest, createHash('sha256').update(JSON.stringify(input)).digest('hex'));
  const { projectId, ...rest } = input;
  const reordered = { projectId, ...rest };
  assert.notEqual((await generateControlScript(reordered, provider)).provenance.inputDigest, a.provenance.inputDigest);
  assert.notDeepEqual(a.content, (await generateControlScript(controlScriptFixture('sunscreen'), provider)).content);
});

test('30s English/Meta/landscape/tone and disabled voice; missing facts remain absent', async () => {
  const input = controlScriptFixture();
  Object.assign(input.setup, { platform: 'Meta Reels', durationSeconds: 30, aspectRatio: '16:9', language: 'en-US',
    tone: 'Calm', cta: 'Learn more', creativeConstraints: ['Product shots only'], claimSafetyConstraints: ['No efficacy claims'], voiceConfig: { enabled: false } });
  Object.assign(input.angle.candidate, { title: 'Texture demo', targetProblem: 'Understand the supplied product.',
    corePromise: 'Learn about the product.', productRole: 'Introduce the product through its packaging.',
    hookDirection: 'Open with a product close-up.', proofDirection: 'Show packaging and the sample texture if available.' });
  input.profile.facts.name = 'Moc serum';
  const output = await generateControlScript(input, provider);
  assert.equal(output.content.language, 'en-US'); assert.equal(output.content.durationSeconds, 30);
  assert.equal(output.content.scenes.at(-1)?.endSeconds, 30);
  output.content.scenes.forEach(s => {
    assert.equal(s.voiceOver, ''); assert.match(s.visualDirection, /Meta Reels, 16:9/);
    assert.match(s.visualDirection, /Tone: Calm/); assert.match(s.visualDirection, /Product shots only/);
    assert.match(s.visualDirection, /No efficacy claims/);
  });
  assert.ok(output.content.scenes.some(s => s.onScreenText === 'Learn more'));
  assert.doesNotMatch(JSON.stringify(output.content), /niacinamide|retinol|SPF|clinically proven/i);
});

test('empty CTA has no CTA role; min/max durations retain coherence', async () => {
  for (const durationSeconds of [5, 300]) {
    const input = controlScriptFixture(); delete input.setup.cta; input.setup.durationSeconds = durationSeconds;
    const output = await generateControlScript(input, provider);
    assert.equal(output.content.cta, ''); assert.equal(output.content.scenes.at(-1)?.endSeconds, durationSeconds);
    assert.ok(output.content.scenes.every(s => !s.isCTA && s.functionalRole !== 'CTA'));
  }
});

test('unsafe supplied benefits are omitted; unsupported selected promise is rejected, never substituted', async () => {
  const input = controlScriptFixture('moisturizer'); input.profile.facts.benefits = ['Cures acne in 3 days'];
  const result = await generateControlScript(input, provider);
  assert.doesNotMatch(JSON.stringify(result.content), /Cures acne/);
  input.angle.candidate.corePromise = 'Cures acne in 3 days';
  await assert.rejects(generateControlScript(input, provider), errorKind('unsupported-configuration'));
});

test('claim constraint suppresses benefit copy and no-text retains exact spoken CTA', async () => {
  const input = controlScriptFixture('moisturizer');
  input.setup.claimSafetyConstraints = ['No benefit claims']; input.setup.creativeConstraints = ['No text'];
  const result = await generateControlScript(input, provider);
  assert.ok(result.content.scenes.every(s => s.onScreenText === ''));
  assert.ok(result.content.scenes.some(s => s.isCTA && s.voiceOver === input.setup.cta));
  assert.ok(result.content.scenes.every(s => !s.voiceOver.includes(input.profile.facts.benefits[0])));
});

test('long selected directions are preserved across scenes without truncation', async () => {
  const input = controlScriptFixture(); input.angle.candidate.hookDirection = 'Quan sát sản phẩm. '.repeat(50);
  const result = await generateControlScript(input, provider);
  assert.ok(result.content.scenes.filter(s => s.functionalRole === 'HOOK').length > 1);
  assert.ok(result.content.scenes.every(s => s.visualDirection.length <= 800));
  assert.equal(result.content.scenes.at(-1)?.endSeconds, 15);
  assert.ok(result.content.scenes.filter(s => s.functionalRole === 'HOOK').every(s =>
    s.evidence.some(e => e.field === '/candidate/hookDirection' && e.value === input.angle.candidate.hookDirection)));
});

test('unsupported offline brief/language and impossible CTA fail explicitly', async () => {
  const input = controlScriptFixture(); input.setup.language = 'ja';
  await assert.rejects(generateControlScript(input, provider), errorKind('unsupported-configuration'));
  input.setup.language = 'vi'; input.setup.voiceConfig = { enabled: false }; input.setup.creativeConstraints = ['No text'];
  await assert.rejects(generateControlScript(input, provider), errorKind('unsupported-configuration'));
});

test('unconfirmed input is rejected before invoking a provider', async () => {
  const input = controlScriptFixture(); delete input.profile.confirmedAt;
  let invoked = false;
  await assert.rejects(generateControlScript(input, { descriptor: provider.descriptor,
    generate: async () => { invoked = true; return {}; } }), errorKind('invalid-input'));
  assert.equal(invoked, false);
});

test('malformed shape, wrong provenance, timing, setup, CTA and evidence never masquerade as a result', async () => {
  const input = controlScriptFixture();
  await assert.rejects(generateControlScript(input, { descriptor: provider.descriptor, generate: async () => ({}) }), errorKind('invalid-output'));
  const mutations: [ControlScriptError['kind'], (r: ControlScriptResult) => void][] = [
    ['provenance-mismatch', r => { r.provenance.modelVersion = 'wrong'; }],
    ['provenance-mismatch', r => { r.provenance.inputDigest = 'wrong'; }],
    ['invalid-output', r => { r.content.scenes[1].startSeconds = 0; }],
    ['invalid-output', r => { r.content.scenes[0].endSeconds = 0.0001; }],
    ['invalid-output', r => { r.content.language = 'en'; }],
    ['invalid-output', r => { r.content.scenes.at(-1)!.isCTA = false; }],
    ['invalid-output', r => { r.content.scenes[0].evidence[0].value = 'invented'; }],
  ];
  for (const [kind, mutate] of mutations) {
    const fake: ControlScriptProvider = { descriptor: provider.descriptor, generate: async () => {
      const result = await provider.generate(input); mutate(result); return result;
    } };
    await assert.rejects(generateControlScript(input, fake), errorKind(kind));
  }
});

function response(text: string, status = 'completed'): Response {
  return new Response(JSON.stringify({ id: 'resp_mock', object: 'response', created_at: 1791075600, status,
    output: [{ type: 'message', id: 'msg_mock', status: 'completed', role: 'assistant',
      content: [{ type: 'output_text', text, annotations: [] }] }] }), { headers: { 'Content-Type': 'application/json' } });
}

test('OpenAI SDK request uses exact context/strict derived schema and trusted non-simulated provenance (mock transport)', async () => {
  const input = controlScriptFixture(); const content = (await provider.generate(input)).content;
  content.scenes.forEach(s => { s.cameraDirection = 'Static product shot'; });
  let calls = 0;
  const real = new OpenAiControlScriptProvider({ apiKey: 'offline-test-key', model: 'configured-test-model',
    fetch: async (_url, options) => {
      calls++;
      const request = JSON.parse(options!.body as string);
      assert.equal(request.model, 'configured-test-model'); assert.equal(request.store, false);
      assert.equal(request.input[1].content, JSON.stringify(input));
      assert.match(request.input[0].content, /Never invent ingredients/);
      assert.match(request.input[0].content, /selected angle/);
      assert.equal(request.text.format.strict, true); assert.deepEqual(request.text.format.schema, controlScriptOpenAiSchema);
      const schema = request.text.format.schema;
      assert.deepEqual(schema.required, Object.keys(schema.properties));
      assert.ok(schema.properties.scenes.items.required.includes('cameraDirection'));
      assert.equal(schema.properties.scenes.items.additionalProperties, false);
      assert.equal(schema.properties.scenes.items.properties.functionalRole.type, 'string');
      return response(JSON.stringify(content));
    } }, fixed);
  const result = await generateControlScript(input, real);
  assert.equal(calls, 1); assert.deepEqual(result.content, content);
  assert.equal(result.provenance.simulated, false); assert.equal(result.provenance.provider, 'openai');
  assert.equal(result.provenance.modelVersion, real.descriptor.modelVersion);
  assert.equal(result.provenance.promptVersion, CONTROL_SCRIPT_PROMPT_VERSION);
  assert.equal(result.provenance.configurationVersion, real.descriptor.configurationVersion);
  assert.equal(controlScriptContext(input), JSON.stringify(input));
});

test('real adapter refuses malformed JSON, invalid content, incomplete/refused response without fallback', async () => {
  for (const [text, status, kind] of [
    ['not-json', 'completed', 'malformed-output'], ['{}', 'completed', 'invalid-output'],
    ['', 'completed', 'malformed-output'], ['{}', 'incomplete', 'invalid-output'],
  ] as const) {
    const real = new OpenAiControlScriptProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => response(text, status) });
    await assert.rejects(generateControlScript(controlScriptFixture(), real), errorKind(kind));
  }
});

test('real SDK retry is disabled; classified transient/auth/timeout failures are safe and never fall back', async () => {
  for (const [status, kind, transient] of [[429, 'provider-error', true], [503, 'provider-error', true],
    [401, 'provider-configuration', false]] as const) {
    let calls = 0;
    const real = new OpenAiControlScriptProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => {
      calls++; return new Response(JSON.stringify({ error: { message: 'private upstream secret detail' } }), { status });
    } });
    await assert.rejects(generateControlScript(controlScriptFixture(), real), (error: unknown) => {
      assert.ok(error instanceof ControlScriptError); assert.equal(error.kind, kind); assert.equal(error.transient, transient);
      assert.doesNotMatch(error.message, /secret/); return true;
    });
    assert.equal(calls, 1);
  }
  const timeout = new OpenAiControlScriptProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => {
    throw new OpenAI.APIConnectionTimeoutError();
  } });
  await assert.rejects(generateControlScript(controlScriptFixture(), timeout), errorKind('provider-timeout'));
});

test('factory requires explicit valid provider configuration; default is offline and credentials never appear in result', async () => {
  assert.equal(controlScriptProvider().descriptor.simulated, true);
  assert.equal(controlScriptProvider({ provider: 'fake' }).descriptor.provider, 'deterministic-local');
  for (const config of [
    { provider: 'other' }, { provider: 'openai', apiKey: '', model: 'test' },
    { provider: 'openai', apiKey: 'offline-test-key', model: '' },
    { provider: 'openai', apiKey: 'offline-test-key', model: 'test', timeoutMs: 0 },
  ]) assert.throws(() => controlScriptProvider(config as ControlScriptProviderConfig), errorKind('provider-configuration'));
  const real = controlScriptProvider({ provider: 'openai', apiKey: 'offline-test-key', model: 'test',
    fetch: async () => response(JSON.stringify((await provider.generate(controlScriptFixture())).content)) });
  const result = await generateControlScript(controlScriptFixture(), real);
  assert.doesNotMatch(JSON.stringify(result), /offline-test-key/);
});

test('provider mutation cannot forge digest of an altered snapshot', async () => {
  const input = controlScriptFixture(); const original = structuredClone(input);
  await assert.rejects(generateControlScript(input, { descriptor: provider.descriptor, generate: async snapshot => {
    snapshot.setup.cta = 'changed'; return provider.generate(snapshot);
  } }), errorKind('provenance-mismatch'));
  assert.deepEqual(input, original);
});
