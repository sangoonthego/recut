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

test('WP2-01/WP3-01 Groq Angle propagates full product context, accepts distinct authored fields, and repairs sparse grounding once', async () => {
  const { input } = realAngleFixture('moisturizer');
  input.profile.facts.name = 'IMAGE MD restoring power-C serum';
  input.profile.facts.brand = 'IMAGE MD';
  input.profile.facts.summary = 'Chai serum thủy tinh trụ màu hổ phách 30 mL, nắp ống nhỏ giọt màu đen, nhãn xanh tím.';
  input.profile.facts.targetAudience = 'Người trưởng thành tìm hiểu serum chăm sóc da hàng ngày';
  input.profile.facts.benefits = [];
  input.profile.facts.ingredients = [];
  input.profile.facts.claims = [];
  let calls = 0;
  let capturedPayload: Record<string, unknown> | undefined;
  const badAttempt = {
    choices: [
      { angleType: 'demo', title: 'Cận cảnh chai hổ phách', whyFits: 'Giới thiệu vitamin C trong chai thủy tinh hổ phách giúp làm sáng da ngay ở cảnh đầu.' },
      { angleType: 'routine', title: 'Góc bàn chăm sóc', whyFits: 'Đặt sản phẩm trong góc chăm sóc hàng ngày để tạo cảm giác gần gũi và tinh tế.' },
      { angleType: 'problem-solution', title: 'Chọn serum tinh gọn', whyFits: 'Mở bằng câu hỏi chọn serum phù hợp cho người bận rộn muốn tìm hiểu bao bì trước khi quyết định.' },
    ],
  };
  const repairedAttempt = {
    choices: [
      {
        angleType: 'demo',
        title: 'Cận cảnh chai hổ phách & ống nhỏ giọt',
        targetProblem: 'Người xem muốn quan sát trực quan thiết kế chai và đầu ống nhỏ giọt trước khi cân nhắc.',
        hookDirection: 'Mở bằng cú máy macro chậm lướt qua thân chai thủy tinh hổ phách và nắp ống nhỏ giọt đen.',
        proofDirection: 'Tập trung quay thật bao bì, nhãn xanh tím IMAGE MD và cơ chế ống nhỏ giọt gọn gàng.',
        emotionalDriver: 'Sự tin cậy từ chi tiết chế tác tinh xảo',
        whyFits: 'Khung hình cận cảnh tập trung vào chai thủy tinh hổ phách 30 mL và nắp ống nhỏ giọt đen giúp người xem nhận diện ngay sản phẩm cao cấp.',
      },
      {
        angleType: 'routine',
        title: 'Nhịp chăm sóc tối giản mỗi ngày',
        targetProblem: 'Khán giả trưởng thành muốn hình dung chai serum hòa hợp thế nào trong không gian chăm sóc da hàng ngày.',
        hookDirection: 'Mở khung hình trên bàn gương tối giản với ánh sáng ấm chạm lên thân chai thủy tinh hổ phách.',
        proofDirection: 'Đặt sản phẩm trong bối cảnh bàn chăm sóc cá nhân gọn gàng, tập trung vào thiết kế bao bì.',
        emotionalDriver: 'Cảm giác thư thái và tinh tế trong routine',
        whyFits: 'Bối cảnh routine tối giản tôn lên sắc hổ phách của chai serum, phù hợp với khán giả trưởng thành yêu phong cách cao cấp.',
      },
      {
        angleType: 'problem-solution',
        title: 'Điểm cần xem trước khi chọn serum',
        targetProblem: 'Người mới tìm hiểu serum thường băn khoăn nên quan sát chi tiết nào trên bao bì trước khi quyết định.',
        hookDirection: 'Mở bằng câu hỏi ngắn về cách nhận diện thiết kế ống nhỏ giọt gọn gàng trên chai serum.',
        proofDirection: 'Hiển thị rõ nhãn xanh tím IMAGE MD, dung tích 30 mL và đầu ống nhỏ giọt thực tế.',
        emotionalDriver: 'Sự chủ động và minh bạch khi cân nhắc',
        whyFits: 'Đặt câu hỏi trực diện kết hợp góc quay rõ nhãn và thiết kế ống nhỏ giọt giúp người xem có dữ liệu cụ thể để tìm hiểu tiếp.',
      },
    ],
  };
  const provider = new QwenCreativeAngleProvider({
    apiKey: 'offline',
    transport: 'groq',
    fetch: async (_url, init) => {
      calls++;
      const body = JSON.parse(String(init?.body));
      capturedPayload = JSON.parse(body.messages[1].content);
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(calls === 1 ? badAttempt : repairedAttempt) } }] });
    },
  });
  const result = await executeValidatedCreativeAngles(provider, input);
  assert.equal(calls, 2);
  assert.equal((capturedPayload?.product as Record<string, unknown>)?.brand, 'IMAGE MD');
  assert.match(String((capturedPayload?.product as Record<string, unknown>)?.summary), /ống nhỏ giọt/);
  assert.equal((capturedPayload?.product as Record<string, unknown>)?.targetAudience, input.profile.facts.targetAudience);
  assert.equal(result.candidates[0].title, 'Cận cảnh chai hổ phách & ống nhỏ giọt');
  assert.match(result.candidates[0].hookDirection, /macro/i);
  assert.equal(new Set(result.candidates.map(c => c.title)).size, 3);
});

test('WP3-03 Groq Control Script repairs visibility contradiction once and accepts legitimate short CTA repetition', async () => {
  const input = controlScriptFixture('moisturizer');
  const { snapshot } = createScriptSnapshot(input);
  const { content } = await new DeterministicControlScriptProvider().generate(input);
  const broken = structuredClone(content);
  broken.scenes[0].productDirection = { visible: false, action: '' };
  broken.scenes[0].visualDirection = 'Cận cảnh nắp ống nhỏ giọt và chai serum trên bàn đá.';
  const fixed = structuredClone(content);
  const ctaScene = fixed.scenes.find(s => s.isCTA)!;
  ctaScene.voiceOver = input.setup.cta!;
  ctaScene.onScreenText = input.setup.cta!;
  let calls = 0;
  const provider = new QwenControlScriptProvider({
    apiKey: 'offline',
    transport: 'groq',
    fetch: async () => {
      calls++;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(calls === 1 ? broken : fixed) } }] });
    },
  });
  const result = await provider.generate(input);
  assert.equal(calls, 2);
  validateScriptContent(result.content, snapshot.setup, snapshot);
  // Short legitimate CTA repetition passes on attempt 1 without triggering repair
  let cleanCalls = 0;
  const cleanProvider = new QwenControlScriptProvider({
    apiKey: 'offline',
    transport: 'groq',
    fetch: async () => {
      cleanCalls++;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(fixed) } }] });
    },
  });
  await cleanProvider.generate(input);
  assert.equal(cleanCalls, 1);
});
