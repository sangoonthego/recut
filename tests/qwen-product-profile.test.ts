import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { validateContract } from '../contracts/runtime';
import { QWEN_BASE_URL, QWEN_MODEL } from '../ai/providers/qwen-chat';
import { productIntelligenceProvider } from '../server/src/integrations/ai/provider-factory';
import { executeValidatedProductIntelligence,
  ProductIntelligenceConfigurationError, ProductIntelligenceOutputError,
} from '../server/src/integrations/ai/product-intelligence';

const input = {
  taskId: 'synthetic-job-1',
  input: {
    name: 'Moc Cream', brand: 'Moc', category: 'Skincare' as const,
    description: 'A fictional fragrance-free cream with ceramide.',
    benefits: ['Supports the skin barrier', 'Fragrance free'],
    ingredients: ['Ceramide NP'], claims: ['Fragrance free'],
  },
};

function response(content: string, finishReason = 'stop', status = 200): Response {
  return new Response(status === 200 ? JSON.stringify({ id: 'offline', object: 'chat.completion', created: 1,
    model: QWEN_MODEL, choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: finishReason }] })
    : JSON.stringify({ error: { message: 'private upstream diagnostic' } }),
  { status, headers: { 'Content-Type': 'application/json' } });
}

async function withFetch<T>(fake: typeof globalThis.fetch, action: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await action(); }
  finally { globalThis.fetch = original; }
}

test('QBP-TC-001/002: fake and OpenAI selections remain; Qwen requires its own key', () => {
  assert.equal(productIntelligenceProvider({}).descriptor.provider, 'deterministic-local');
  assert.equal(productIntelligenceProvider({ RECUT_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'offline',
    RECUT_OPENAI_MODEL: 'offline-model' }).descriptor.provider, 'openai');
  assert.throws(() => productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen' }), /XKIRO_API_KEY/);
  const qwen = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' });
  assert.equal(qwen.descriptor.provider, 'xkiro-qwen');
  assert.equal(qwen.descriptor.simulated, false);
});

test('QBP-TC-003: one bounded Qwen call selects only supplied benefits and returns trusted provenance', async () => {
  let calls = 0;
  await withFetch(async (url, options) => {
    calls++;
    assert.equal(String(url), `${QWEN_BASE_URL}/chat/completions`);
    const request = JSON.parse(String(options?.body));
    assert.equal(request.model, QWEN_MODEL);
    assert.deepEqual(request.response_format, { type: 'json_object' });
    assert.ok(request.max_tokens <= 500);
    assert.match(request.messages[1].content, /Moc Cream/);
    assert.doesNotMatch(JSON.stringify(request), /offline-secret/);
    return response('{"uspIndices":[1,0]}');
  }, async () => {
    const provider = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline-secret' });
    const snapshot = structuredClone(input);
    const output = await executeValidatedProductIntelligence(provider, input);
    validateContract('ProductIntelligenceResult', output);
    assert.equal(calls, 1);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(output.facts.usps, ['Fragrance free', 'Supports the skin barrier']);
    assert.equal(output.facts.summary, input.input.description);
    assert.deepEqual(output.facts.claims, input.input.claims);
    assert.equal(output.provenance.provider, 'xkiro-qwen');
    assert.equal(output.provenance.inputDigest, createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'));
    assert.equal(output.provenance.simulated, false);
    assert.doesNotMatch(JSON.stringify(output), /offline-secret/);
  });
});

test('QBP-TC-004: malformed, extra, unsupported and truncated outputs fail closed', async () => {
  for (const [content, finishReason] of [
    ['not-json', 'stop'], ['{"uspIndices":[9]}', 'stop'],
    ['{"uspIndices":[0,0]}', 'stop'], ['{"uspIndices":[0],"inventedClaim":"cures acne"}', 'stop'],
    ['{"uspIndices":[0]}', 'length'],
  ]) {
    await withFetch(async () => response(content, finishReason), async () => {
      const provider = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' });
      await assert.rejects(executeValidatedProductIntelligence(provider, input),
        (error: unknown) => error instanceof ProductIntelligenceOutputError);
    });
  }
});

test('QBP-TC-005: authorization fails finally while rate limiting remains transient', async () => {
  for (const [status, final] of [[401, true], [429, false]] as const) {
    await withFetch(async () => response('', 'stop', status), async () => {
      const provider = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' });
      await assert.rejects(executeValidatedProductIntelligence(provider, input), (error: unknown) => {
        assert.equal(error instanceof ProductIntelligenceConfigurationError, final);
        assert.doesNotMatch(String(error), /private upstream diagnostic/);
        return true;
      });
    });
  }
});

test('PSR-001: one benefit is explicitly indexed and claims cannot become selectable benefits', async () => {
  const brief = structuredClone(input);
  brief.input.benefits = ['One supplied benefit'];
  brief.input.claims = ['Claim one', 'Claim two', 'Claim three', 'Claim four'];
  let calls = 0;
  await withFetch(async (_url, options) => {
    calls++;
    const request = JSON.parse(String(options?.body));
    const context = JSON.parse(request.messages[1].content);
    assert.deepEqual(context.benefits, [{ index: 0, text: 'One supplied benefit' }]);
    assert.equal(context.claims, undefined);
    assert.equal(context.ingredients, undefined);
    assert.match(request.messages[0].content, /Allowed indices: \[0\]/);
    return response('{"uspIndices":[0]}');
  }, async () => {
    const provider = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' });
    const output = await executeValidatedProductIntelligence(provider, brief);
    assert.deepEqual(output.facts.usps, brief.input.benefits);
    assert.deepEqual(output.facts.claims, brief.input.claims);
    assert.equal(calls, 1);
  });
});
