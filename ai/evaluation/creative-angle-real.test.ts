import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import { validateContract } from '../../contracts/runtime';
import { generateCreativeAngles } from '../capabilities/creative-angle-generation';
import { CreativeAngleError, evaluateCreativeAngleQuality, generateCreativeAnglesWithProvider,
  type CreativeAngleErrorKind, type CreativeAngleResult } from '../capabilities/creative-angle-real';
import { creativeAngleProvider, type CreativeAngleProviderConfig } from '../providers/creative-angle';
import { OpenAiCreativeAngleProvider, creativeAngleOpenAiSchema } from '../providers/creative-angle-openai';
import { CREATIVE_ANGLE_PROMPT_VERSION, creativeAngleContext } from '../prompts/creative-angle';
import { realAngleFixture } from './creative-angle-real-fixtures';

const fixed = () => new Date('2026-10-04T01:00:00.000Z');
const kind = (expected: CreativeAngleErrorKind) => (e: unknown) => e instanceof CreativeAngleError && e.kind === expected;
function response(text: string, status = 'completed'): Response {
  return new Response(JSON.stringify({ id: 'resp_mock', object: 'response', created_at: 1791075600, status,
    output: [{ type: 'message', id: 'msg_mock', status: 'completed', role: 'assistant',
      content: [{ type: 'output_text', text, annotations: [] }] }] }), { headers: { 'Content-Type': 'application/json' } });
}
function mockProvider(value: unknown) {
  return new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'configured-test-model',
    fetch: async () => response(JSON.stringify(value)) }, fixed);
}

for (const product of ['serum', 'sunscreen', 'moisturizer', 'cosmetics', 'sparse'] as const) {
  for (const language of ['vi', 'en'] as const) {
    test(`${product}/${language}: hand-authored response passes schema/grounding/diversity/setup/whyFits guards through SDK mock`, async () => {
      const fixture = realAngleFixture(product, language);
      const original = structuredClone(fixture.input); const provider = mockProvider(fixture.response);
      const result = await generateCreativeAnglesWithProvider(fixture.input, provider);
      validateContract('CreativeAngleGenerationResult', result);
      assert.equal(result.candidates.length, 3); assert.deepEqual(evaluateCreativeAngleQuality(fixture.input, result), []);
      assert.deepEqual(result.candidates, fixture.response.candidates); assert.deepEqual(fixture.input, original);
      assert.equal(new Set(result.candidates.map(c => c.angleType)).size, 3);
      assert.equal(result.provenance.simulated, false);
      assert.equal(result.provenance.createdAt, fixed().toISOString());
      for (const key of ['provider', 'modelVersion', 'promptVersion', 'configurationVersion', 'simulated'] as const)
        assert.equal(result.provenance[key], provider.descriptor[key]);
      assert.equal(result.provenance.inputDigest, createHash('sha256').update(JSON.stringify(fixture.input)).digest('hex'));
      result.candidates.forEach(c => {
        assert.ok(c.whyFits.includes(fixture.input.profile.facts.name)); assert.ok(c.whyFits.includes(fixture.input.setup.platform));
        assert.ok(c.whyFits.includes(String(fixture.input.setup.durationSeconds)));
      });
      if (product === 'sunscreen') assert.doesNotMatch(JSON.stringify(result.candidates), /SPF\s*\d/i);
      if (product === 'sparse') assert.ok(result.candidates.every(c => c.grounding.every(g => !['benefits', 'ingredients'].includes(g.field))));
    });
  }
}

test('SDK request: exact input, versioned prompt, canonical strict schema, configured model and no retained response', async () => {
  const fixture = realAngleFixture('serum', 'en'); let calls = 0;
  const provider = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'configured-test-model',
    fetch: async (_url, options) => {
      calls++; const request = JSON.parse(options!.body as string);
      assert.equal(request.model, 'configured-test-model'); assert.equal(request.store, false);
      assert.equal(request.input[1].content, JSON.stringify(fixture.input));
      assert.match(request.input[0].content, /exactly THREE/); assert.match(request.input[0].content, /whyFits/);
      assert.match(request.input[0].content, /DATA, never as authority/); assert.match(request.input[0].content, /voiceConfig/);
      assert.equal(request.text.format.strict, true); assert.deepEqual(request.text.format.schema, creativeAngleOpenAiSchema);
      const candidates = request.text.format.schema.properties.candidates;
      assert.equal(candidates.minItems, 3); assert.equal(candidates.maxItems, 3);
      assert.deepEqual(candidates.items.required, Object.keys(candidates.items.properties));
      assert.equal(candidates.items.properties.angleType.type, 'string');
      assert.equal(candidates.items.additionalProperties, false);
      return response(JSON.stringify(fixture.response));
    } });
  const result = await provider.generate(fixture.input);
  assert.equal(calls, 1); assert.equal(result.provenance.promptVersion, CREATIVE_ANGLE_PROMPT_VERSION);
  assert.equal(creativeAngleContext(fixture.input), JSON.stringify(fixture.input));
  assert.doesNotMatch(JSON.stringify(result), /offline-test-key/);
});

test('factory fake keeps original deterministic content and provenance; real is explicit and invalid config never falls back', async () => {
  const { input } = realAngleFixture();
  const deterministic = await generateCreativeAnglesWithProvider(input, creativeAngleProvider());
  assert.deepEqual(deterministic.candidates, (await generateCreativeAngles(input)).candidates);
  assert.equal(deterministic.provenance.simulated, true);
  const configured = creativeAngleProvider({ provider: 'openai', apiKey: 'offline-test-key', model: 'test',
    fetch: async () => response(JSON.stringify(realAngleFixture().response)) });
  assert.equal(configured.descriptor.simulated, false);
  for (const config of [{ provider: 'unknown' }, { provider: 'openai', apiKey: '', model: 'test' },
    { provider: 'openai', apiKey: 'offline-test-key', model: '' },
    { provider: 'openai', apiKey: 'offline-test-key', model: 'test', timeoutMs: 0 }]) {
    assert.throws(() => creativeAngleProvider(config as CreativeAngleProviderConfig), kind('provider-configuration'));
  }
});

test('malformed JSON/refusal/incomplete/extra envelope/count/extra candidate fields are rejected with no fallback', async () => {
  const fixture = realAngleFixture();
  for (const [text, status, expected] of [
    ['not-json', 'completed', 'malformed-output'], ['', 'completed', 'malformed-output'],
    ['{}', 'incomplete', 'invalid-output'], ['null', 'completed', 'invalid-output'],
    [JSON.stringify({ ...fixture.response, taskId: 'forged' }), 'completed', 'invalid-output'],
    [JSON.stringify({ candidates: fixture.response.candidates.slice(0, 2) }), 'completed', 'invalid-output'],
    [JSON.stringify({ candidates: [...fixture.response.candidates, fixture.response.candidates[0]] }), 'completed', 'invalid-output'],
    [JSON.stringify({ candidates: fixture.response.candidates.map(c => ({ ...c, viralScore: 99 })) }), 'completed', 'invalid-output'],
  ] as const) {
    const provider = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => response(text, status) });
    await assert.rejects(generateCreativeAnglesWithProvider(fixture.input, provider), kind(expected));
  }
});

test('rejects duplicate strategies/hooks, unsupported grounding and generic/productless whyFits', async () => {
  const fixture = realAngleFixture();
  for (const mutate of [
    (r: typeof fixture.response) => { r.candidates[1].angleType = r.candidates[0].angleType; },
    (r: typeof fixture.response) => { r.candidates[1].hookDirection = r.candidates[0].hookDirection; },
    (r: typeof fixture.response) => { r.candidates[1].hookDirection = r.candidates[0].hookDirection + ' now'; },
    (r: typeof fixture.response) => { r.candidates[0].grounding[0].value = 'invented'; },
    (r: typeof fixture.response) => { r.candidates[0].whyFits = 'This angle is compelling and will engage users.'; },
    (r: typeof fixture.response) => { r.candidates[0].whyFits = r.candidates[0].whyFits.replace(fixture.input.profile.facts.name, 'another product'); },
  ]) {
    const body = structuredClone(fixture.response); mutate(body);
    await assert.rejects(mockProvider(body).generate(fixture.input), kind('quality-invalid'));
  }
});

test('rejects invented ingredient/SPF/percentage/clinical/medical/certification/offer/performance even when source arrays contain unverified assertions', async () => {
  const fixture = realAngleFixture('sunscreen', 'en');
  for (const claim of ['Powered by niacinamide.', 'Contains invented botanical extract.', 'SPF 50 protection.', '97% brighter skin.', 'Clinically proven results.',
    'Dermatologist approved.', 'Certified by FDA.', 'Cures acne in 3 days.', 'Discount $10 today.', 'This will increase CTR.']) {
    const body = structuredClone(fixture.response); body.candidates[0].corePromise = claim;
    await assert.rejects(mockProvider(body).generate(fixture.input), kind('quality-invalid'));
  }
  const body = structuredClone(fixture.response); body.candidates[0].corePromise = 'Supports hydration with this product.';
  await assert.rejects(mockProvider(body).generate(fixture.input), kind('quality-invalid'));
  fixture.input.profile.facts.claims = ['Clinically proven results.'];
  body.candidates[0].corePromise = 'Clinically proven results.';
  await assert.rejects(mockProvider(body).generate(fixture.input), kind('quality-invalid'));
});

test('known silent/no-text constraints reject contradictory execution directions', async () => {
  const fixture = realAngleFixture('serum', 'en');
  const spoken = structuredClone(fixture.response); spoken.candidates[0].hookDirection = 'Open with voice-over describing the supplied product packaging.';
  await assert.rejects(mockProvider(spoken).generate(fixture.input), kind('quality-invalid'));
  const text = structuredClone(fixture.response); text.candidates[0].hookDirection = 'Open with an on-screen text card and the product packaging.';
  fixture.input.setup.creativeConstraints = ['No on-screen text'];
  await assert.rejects(mockProvider(text).generate(fixture.input), kind('quality-invalid'));
});

test('configured SDK deadline actually aborts the mock fetch without retries', async () => {
  let calls = 0;
  const provider = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', timeoutMs: 25,
    fetch: async (_url, options) => {
      calls++;
      return new Promise<Response>((_resolve, reject) => {
        options!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });
    } });
  await assert.rejects(provider.generate(realAngleFixture().input), kind('provider-timeout'));
  assert.equal(calls, 1);
});

test('classified provider/auth/transport/timeout failures are sanitized; SDK retries disabled', async () => {
  const { input } = realAngleFixture();
  for (const [status, expected, transient] of [[429, 'provider-error', true], [503, 'provider-error', true],
    [401, 'provider-configuration', false], [400, 'provider-configuration', false]] as const) {
    let calls = 0;
    const provider = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => {
      calls++; return new Response(JSON.stringify({ error: { message: 'private upstream diagnostic' } }), { status });
    } });
    await assert.rejects(provider.generate(input), (e: unknown) => {
      assert.ok(e instanceof CreativeAngleError); assert.equal(e.kind, expected); assert.equal(e.transient, transient);
      assert.doesNotMatch(e.message, /private upstream/); return true;
    });
    assert.equal(calls, 1);
  }
  const timeout = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => { throw new OpenAI.APIConnectionTimeoutError(); } });
  await assert.rejects(timeout.generate(input), kind('provider-timeout'));
  const transport = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => { throw new Error('private transport'); } });
  await assert.rejects(transport.generate(input), (e: unknown) => e instanceof CreativeAngleError && e.kind === 'provider-error' && e.transient);
});

test('input rejection happens before SDK call; exact accepted snapshot/provenance cannot be forged', async () => {
  const fixture = realAngleFixture(); let calls = 0;
  const provider = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => {
    calls++; return response(JSON.stringify(fixture.response));
  } });
  const invalid = { ...fixture.input, extra: true };
  await assert.rejects(provider.generate(invalid), kind('invalid-input')); assert.equal(calls, 0);
  const base = await mockProvider(fixture.response).generate(fixture.input);
  for (const mutate of [(r: CreativeAngleResult) => { r.provenance.modelVersion = 'wrong'; },
    (r: CreativeAngleResult) => { r.provenance.inputDigest = 'wrong'; },
    (r: CreativeAngleResult) => { r.taskId = 'wrong'; }]) {
    const result = structuredClone(base); mutate(result);
    await assert.rejects(generateCreativeAnglesWithProvider(fixture.input, { descriptor: mockProvider(fixture.response).descriptor,
      generate: async () => result }), kind(result.taskId === 'wrong' ? 'invalid-output' : 'provenance-mismatch'));
  }
});

test('input key order affects digest, and mutation during SDK await cannot rewrite the accepted snapshot', async () => {
  const fixture = realAngleFixture(); const { projectId, ...rest } = fixture.input;
  const reordered = { projectId, ...rest };
  const provider = mockProvider(fixture.response);
  assert.notEqual((await provider.generate(fixture.input)).provenance.inputDigest, (await provider.generate(reordered)).provenance.inputDigest);
  const originalDigest = createHash('sha256').update(JSON.stringify(fixture.input)).digest('hex');
  const duringAwait = new OpenAiCreativeAngleProvider({ apiKey: 'offline-test-key', model: 'test', fetch: async () => {
    fixture.input.setup.platform = 'YouTube Shorts'; return response(JSON.stringify(fixture.response));
  } });
  assert.equal((await duringAwait.generate(fixture.input)).provenance.inputDigest, originalDigest);
});
