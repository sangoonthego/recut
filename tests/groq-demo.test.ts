import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modelRouteConfigs } from '../server/src/integrations/ai/model-route';
import { dispatchProvider } from '../server/src/shared/kernel/provider-route';
import { validateScriptContent } from '../server/src/modules/control-script/domain/content-validation';
import { createScriptSnapshot } from '../server/src/modules/control-script/application/input-snapshot';
import { QwenProductIntelligenceProvider } from '../server/src/integrations/ai/qwen-product-intelligence';
import { QwenCreativeAngleProvider } from '../ai/providers/creative-angle-qwen';
import { QwenControlScriptProvider } from '../ai/providers/control-script-qwen';
import { executeValidatedCreativeAngles } from '../server/src/integrations/ai/creative-angle';
import { realAngleFixture } from '../ai/evaluation/creative-angle-real-fixtures';
import { controlScriptFixture } from '../ai/evaluation/control-script-fixtures';
import { DeterministicControlScriptProvider, generateControlScript } from '../ai/capabilities/control-script-generation';

test('ROUTE-001 orders three real models by step and closes unavailable runs before switching', async () => {
  const env = { XKIRO_API_KEY: 'offline-q', GROQ_API_KEY: 'offline-g' };
  const route = modelRouteConfigs('angle', env);
  assert.deepEqual(route.map(c => c.transport ?? 'flash'), ['max', 'groq', 'flash']);
  assert.deepEqual(modelRouteConfigs('product', env).map(c => c.transport ?? 'flash'), ['flash', 'groq', 'max']);
  assert.deepEqual(modelRouteConfigs('script', env).map(c => c.transport ?? 'flash'), ['groq', 'max', 'flash']);
  const events: string[] = [];
  const result = await dispatchProvider(route[0], { backups: route.slice(1), close: async (id) => { events.push('close-' + id); } },
    async (config, started) => {
      const model = config.transport ?? 'flash';
      started(model);
      events.push(model);
      if (model !== 'flash') throw Object.assign(new Error(), { providerUnavailable: true });
      return model;
    });
  assert.equal(result, 'flash');
  assert.deepEqual(events, ['max', 'close-max', 'groq', 'close-groq', 'flash']);
  await assert.rejects(() => dispatchProvider(route[0], { backups: route.slice(1), close: async () => assert.fail() },
    async () => { throw new Error('invalid content'); }), /invalid content/);
});

test('ROUTE-003: both routed Qwen models author Angle rationales through the Backend validator', async () => {
  const { input, response } = realAngleFixture('sparse', 'en');
  const choices = response.candidates.map(({ angleType, whyFits }) => ({ angleType, whyFits }));
  const configs = modelRouteConfigs('angle', { XKIRO_API_KEY: 'offline' });
  for (const config of configs) {
    const expected = config.transport === 'max' ? 'qwen/qwen3.8-max:free' : 'qwen/qwen3.8-omni-flash:free';
    const provider = new QwenCreativeAngleProvider({ ...config, fetch: async (url, init) => {
      assert.equal(String(url), 'https://api.xkiro.com/v1/chat/completions');
      assert.equal(JSON.parse(String(init?.body)).model, expected);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ choices }) } }] });
    } });
    const result = await executeValidatedCreativeAngles(provider, input);
    assert.equal(result.provenance.modelVersion, expected);
    result.candidates.forEach((c, index) => assert.ok(c.whyFits.includes(choices[index].whyFits)));
  }
});

test('Groq demo preserves Product, Angle and Script validation and real provenance', async () => {
  let content = '{"uspIndices":[0]}';
  const config = { apiKey: 'offline', transport: 'groq' as const, fetch: async (url: unknown, options?: RequestInit) => {
    assert.equal(String(url), 'https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, 'openai/gpt-oss-20b');
    assert.equal(body.reasoning_effort, 'low');
    assert.ok(body.max_completion_tokens >= 2048);
    return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }),
      { headers: { 'Content-Type': 'application/json' } });
  } };
  const product = await new QwenProductIntelligenceProvider(config).analyze({ taskId: 'demo', input: {
    name: 'Demo', brand: 'Demo', category: 'Skincare', description: 'Fictional', benefits: ['Hydration'],
  } });
  assert.equal(product.provenance.provider, 'groq');
  assert.equal(product.provenance.simulated, false);
  const fixture = realAngleFixture();
  const choices = fixture.response.candidates.map(({ angleType, whyFits }) => ({ angleType, whyFits }));
  content = JSON.stringify({ choices });
  const angle = await executeValidatedCreativeAngles(new QwenCreativeAngleProvider(config), fixture.input);
  angle.candidates.forEach((c, index) => assert.ok(c.whyFits.includes(choices[index].whyFits)));
  assert.equal(angle.provenance.provider, 'groq');
  const input = controlScriptFixture();
  content = JSON.stringify((await new DeterministicControlScriptProvider().generate(input)).content);
  const script = await generateControlScript(input, new QwenControlScriptProvider(config));
  assert.equal(script.provenance.provider, 'groq');
  content = '{}';
  await assert.rejects(() => generateControlScript(input, new QwenControlScriptProvider(config)));
});

test('GROQ-003 rejects recycled explanations and unsupported claims, including at Backend ingress', async () => {
  const fixture = realAngleFixture('sparse', 'en');
  const choices = fixture.response.candidates.map(({ angleType, whyFits }) => ({ angleType, whyFits }));
  const provider = new QwenCreativeAngleProvider({ apiKey: 'offline', transport: 'groq', fetch: async (_url, options) => {
    const system = JSON.parse(String(options?.body)).messages[0].content;
    assert.match(system, /whyFits/);
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ choices }) } }] });
  } });
  const result = await executeValidatedCreativeAngles(provider, fixture.input);
  result.candidates.forEach((c, index) => assert.ok(c.whyFits.includes(choices[index].whyFits)));
  choices[1].whyFits = choices[0].whyFits + ' Choose this angle.';
  await assert.rejects(() => executeValidatedCreativeAngles(provider, fixture.input));
  result.candidates[1].whyFits += ' Guaranteed clinical results.';
  await assert.rejects(() => executeValidatedCreativeAngles({ descriptor: provider.descriptor, generate: async () => result }, fixture.input));
});

test('GROQ-004 preserves distinct reasons when the model omits platform and duration', async () => {
  const { input } = realAngleFixture('moisturizer');
  const choices = [
    { angleType: 'benefit', whyFits: 'Mở bằng câu hỏi về nhu cầu dưỡng ẩm để người xem nhận ra chủ đề ngay ở cảnh đầu.' },
    { angleType: 'ingredient', whyFits: 'Cận cảnh tên Ceramide NP trên nhãn giúp người xem đối chiếu một chi tiết cụ thể trước khi chọn.' },
    { angleType: 'routine', whyFits: 'Đặt sản phẩm cạnh gương trong một góc chăm sóc cá nhân để gợi ra một tình huống quen thuộc.' },
  ];
  const provider = new QwenCreativeAngleProvider({ apiKey: 'offline', transport: 'groq',
    fetch: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ choices }) } }] }) });
  const result = await executeValidatedCreativeAngles(provider, input);
  result.candidates.forEach((candidate, i) => {
    assert.ok(candidate.whyFits.includes(choices[i].whyFits));
    for (const value of [input.profile.facts.name, input.setup.platform, String(input.setup.durationSeconds)])
      assert.ok(candidate.whyFits.includes(value));
  });
  choices[0].whyFits = 'OK';
  await assert.rejects(() => executeValidatedCreativeAngles(provider, input));
});

test('ROUTE-004: Max regeneration accepts grounded hydration wording but rejects guarantees and missing evidence', async () => {
  const { input } = realAngleFixture('moisturizer');
  input.profile.facts.benefits = ['Cấp ẩm cho da khô đến rất khô'];
  const choices = [
    { angleType: 'demo', whyFits: 'Cảnh mở bằng thao tác lấy kem giúp người xem thấy rõ kết cấu sản phẩm mà không cần thêm cam kết hiệu quả.' },
    { angleType: 'problem-solution', whyFits: 'Mở đầu bằng câu hỏi làm sao chọn kem dưỡng ẩm phù hợp cho da khô để dẫn dắt người xem tìm hiểu thông tin.' },
    { angleType: 'ingredient', whyFits: 'Ceramide NP xuất hiện ở cảnh đầu khi quay cận nhãn, giúp người xem đối chiếu tên thành phần trước khi chọn.' },
  ];
  const provider = new QwenCreativeAngleProvider({ apiKey: 'offline', transport: 'max', routed: true,
    fetch: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ choices }) } }] }) });
  const generate = () => executeValidatedCreativeAngles(provider, input);
  const accepted = await generate();
  assert.doesNotMatch(accepted.candidates[0].whyFits, /cam kết/);
  const original = choices[0].whyFits;
  choices[0].whyFits = original.replace('mà không cần thêm cam kết hiệu quả', 'và cam kết hiệu quả');
  await assert.rejects(generate, { code: 'AI_ANGLE_GROUNDING_INVALID' });
  choices[0].whyFits = original;
  input.profile.facts.benefits = [];
  await assert.rejects(generate, { code: 'AI_ANGLE_GROUNDING_INVALID' });
});

test('GROQ-002 resolves selected source and CTA slots before Backend validation', async () => {
  const input = controlScriptFixture('moisturizer');
  const { snapshot } = createScriptSnapshot(input);
  const { content } = await new DeterministicControlScriptProvider().generate(input);
  const ctaScene = content.scenes.find(scene => scene.isCTA)!;
  ctaScene.voiceOver = '';
  ctaScene.onScreenText = '{{setup.cta}}';
  const reference = { source: 'product-profile' as const, field: '/facts/benefits/0', value: '{{source.value}}' };
  content.scenes[0].evidence = [reference];
  const provider = new QwenControlScriptProvider({ apiKey: 'offline', transport: 'groq',
    fetch: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] }) });
  const generate = async () => (await provider.generate(input)).content;
  const resolved = await generate();
  validateScriptContent(resolved, snapshot.setup, snapshot);
  assert.equal(resolved.scenes[0].evidence[0].value, input.profile.facts.benefits[0]);
  reference.value = 'fabricated';
  const fabricated = await generate();
  assert.throws(() => validateScriptContent(fabricated, snapshot.setup, snapshot));
  reference.value = '{{source.value}}';
  reference.field = '/facts/benefits/99';
  await assert.rejects(generate, /Unknown Script evidence reference/);
});

test('GROQ-005 rejects the unsupported END role observed in live output', async () => {
  const input = controlScriptFixture('moisturizer');
  const { content } = await new DeterministicControlScriptProvider().generate(input);
  const provider = new QwenControlScriptProvider({ apiKey: 'offline', transport: 'groq', fetch: async () =>
    Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] }) });
  await provider.generate(input);
  content.scenes[0] = Object.assign({}, content.scenes[0], { functionalRole: 'END' as never });
  await assert.rejects(() => provider.generate(input));
});
