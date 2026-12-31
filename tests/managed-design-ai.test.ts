import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import designFixtures from '../contracts/fixtures/design-generation-v1.json';
import { withManagedDesign } from '../server/src/app/composition/managed-design-ai';
import {
  ConnectionError, type ConnectionTransport, type DesignCapability, EncryptedConnectionCipher, ManagedModelRunner,
} from '../server/src/modules/ai-connections';
import {
  DesignAiBaselineAdapter, type CampaignPlannerInput, type MarketingContentInput, type ProductUnderstandingInput,
} from '../server/src/modules/design-generation';

const key = 'synthetic-design-key';
const versionId = randomUUID();
const version = { id: versionId, connectionId: randomUUID(), revision: 1, baseUrl: 'https://design.example/v1',
  ...new EncryptedConnectionCipher(Buffer.alloc(32, 7)).seal(versionId, key),
  protocol: 'openai_chat_completions' as const, createdBy: randomUUID(), createdAt: new Date().toISOString() };
const selection = { id: randomUUID(), connectionVersionId: version.id, catalogId: randomUUID(), modelId: 'example',
  createdBy: version.createdBy, createdAt: version.createdAt, name: 'Fixture' };
const example = <T>(schema: string) => structuredClone(designFixtures.valid.find(item => item.schema === schema)!.value) as unknown as T;
const chat = (payload: object) => ({ status: 200, body: { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(payload) } }] } });
const responses = (payload: object) => ({ status: 200, body: { status: 'completed', output: [{ type: 'message', content: [
  { type: 'output_text', text: JSON.stringify(payload) },
] }] } });

test('STEP1-DIAG-02 separates local budget denial from upstream 429 with one transport invocation', async () => {
  const binding = { configId: randomUUID(), selection, key, version };
  const options = { ownerScope: randomUUID(), jobId: randomUUID() };
  const fixture = example<ProductUnderstandingInput>('ProductUnderstandingInput');
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).jpeg().toBuffer();
  const ref = { ...fixture.references[0], width: 8, height: 8, sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex') };
  const input = { ...fixture, primaryMediaId: ref.mediaId, references: [ref] };
  for (const kind of ['local_budget', 'provider_rate_limit', 'provider_quota', 'provider_http_429'] as const) {
    let transportCalls = 0;
    let providerCalls = 0;
    const ai = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: async () => binding }, {
      async request() {
        transportCalls++;
        if (kind === 'local_budget') throw new ConnectionError(429, 'AI_LOCAL_BUDGET_EXHAUSTED');
        providerCalls++;
        return { status: 429, body: null, throttle: { status: 429, category: kind, retryAfterMs: 30_000 } };
      },
    });
    await assert.rejects(ai.understandProduct(input, [{ ...ref, bytes }], options), {
      category: 'RATE_LIMIT', retryable: true, throttleKind: kind,
      retryAfterMs: kind === 'local_budget' ? undefined : 30_000,
    });
    assert.equal(transportCalls, 1);
    assert.equal(providerCalls, kind === 'local_budget' ? 0 : 1);
  }
});

test('DGA-06 model probes exercise vision and structured text separately for both protocols', async () => {
  let calls = 0;
  const transport: ConnectionTransport = { request: async (url, secret, suffix, body) => {
    calls++;
    assert.equal(url, version.baseUrl);
    assert.equal(secret, key);
    assert.ok(!JSON.stringify(body).includes(key));
    const content = (body as { messages: { content: Array<{ image_url: { url: string } }> }[] }).messages?.[1].content;
    if (Array.isArray(content)) {
      const pixels = await sharp(Buffer.from(content[1].image_url.url.split(',')[1], 'base64')).raw().toBuffer();
      const [r,g,b] = pixels;
      return chat({ color: b ? 'blue' : r && g ? 'yellow' : r ? 'red' : 'green' });
    }
    if (suffix === '/responses') return responses({ fields: 'wrong-shape' });
    return chat({ slotId: 's1', requestedRole: 'hero', effectiveRole: 'hero', scene: 'Ảnh sản phẩm' });
  }};
  const runner = new ManagedModelRunner(transport);
  assert.equal(await runner.test(version, key, selection, 'capability', 'product_understanding', 4096), 'ok');
  assert.equal(await runner.test(version, key, selection, 'capability', 'campaign_planner', 4096), 'ok');
  assert.equal(await runner.test({ ...version, protocol: 'openai_responses' }, key, selection, 'capability', 'marketing_content', 4096), 'output_invalid');
  assert.equal(calls, 3);
});

test('DGA-07 all three Design steps use the pinned model, canonical validators and server provenance', async () => {
  const options = { ownerScope: randomUUID(), jobId: randomUUID() };
  const configId = randomUUID();
  const lookup = async (jobId: string, projectId: string, capability: DesignCapability) => {
    assert.equal(jobId, options.jobId);
    assert.equal(projectId, options.ownerScope);
    return { configId, selection: { ...selection, modelId: 'model-' + capability }, key,
      version: { ...version, protocol: capability === 'marketing_content' ? 'openai_responses' as const : version.protocol } };
  };
  const calls: string[] = [];
  const transport: ConnectionTransport = { request: async (_, secret, suffix, body, signal) => {
    assert.equal(secret, key);
    assert.equal(signal?.aborted, false);
    assert.equal(JSON.stringify(body).includes(key), false);
    const model = (body as { model: string }).model;
    calls.push(model);
    const type = model.endsWith('understanding') ? 'ProductUnderstandingResult'
      : model.endsWith('planner') ? 'CampaignPlannerResult' : 'MarketingContentResult';
    const output = example<Record<string, unknown>>(type);
    delete output.provenance;
    if (type === 'ProductUnderstandingResult') assert.match(JSON.stringify(body), /data:image\/jpeg;base64,/);
    else assert.doesNotMatch(JSON.stringify(body), /data:image/);
    return suffix === '/responses' ? responses(output) : chat(output);
  }};
  const ai = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, transport);
  const input = example<ProductUnderstandingInput>('ProductUnderstandingInput');
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).jpeg().toBuffer();
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const ref = { ...input.references[0], width: 8, height: 8, sizeBytes: bytes.length, sha256 };
  const result = await ai.understandProduct({ ...input, references: [ref] }, [{ ...ref, bytes }], options);
  assert.equal(result.references[0].sha256, sha256);
  const plan = await ai.planCampaign(example<CampaignPlannerInput>('CampaignPlannerInput'), options);
  const copy = await ai.writeMarketingContent(example<MarketingContentInput>('MarketingContentInput'), options);
  assert.deepEqual(calls, ['model-product_understanding', 'model-campaign_planner', 'model-marketing_content']);
  for (const [i, value] of [result, plan, copy].entries()) {
    assert.equal(value.provenance.simulated, false);
    assert.equal(value.provenance.model, calls[i]);
    assert.equal(value.provenance.configurationVersion, configId + ':' + version.id);
    assert.ok(!JSON.stringify(value).includes(key));
  }
  const broken = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup },
    { request: async () => chat({ provenance: { simulated: true }, plan: {} }) });
  await assert.rejects(broken.planCampaign(example<CampaignPlannerInput>('CampaignPlannerInput'), options),
    { category: 'BAD_OUTPUT' });
});

test('DGA-08 normalizes unambiguous plain-string evidence while preserving provenance and rejecting ambiguous/invalid mediaIds', async () => {
  const options = { ownerScope: randomUUID(), jobId: randomUUID() };
  const configId = randomUUID();
  const lookup = async () => ({ configId, selection: { ...selection, modelId: 'qwen/qwen3.8-27b' }, key, version });
  const input = example<ProductUnderstandingInput>('ProductUnderstandingInput');
  const bytes1 = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).jpeg().toBuffer();
  const bytes2 = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } }).jpeg().toBuffer();
  const sha1 = createHash('sha256').update(bytes1).digest('hex');
  const sha2 = createHash('sha256').update(bytes2).digest('hex');
  const ref1 = { ...input.references[0], mediaId: 'med_ref_01', attachmentId: 'att_1', width: 8, height: 8, sizeBytes: bytes1.length, sha256: sha1 };
  const ref2 = { ...input.references[0], mediaId: 'med_ref_02', attachmentId: 'att_2', width: 8, height: 8, sizeBytes: bytes2.length, sha256: sha2 };

  // 1. Single-image: plain string on references[].evidence and facts[].evidence is unambiguous and normalized losslessly
  const singleAi = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, {
    request: async () => chat({
      facts: [
        { factId: 'fact_001', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: ['Brand printed on front label.'] },
      ],
      references: [
        { mediaId: ref1.mediaId, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: ['Primary product shot clearly displaying the front label.'] },
      ],
      missingFields: [],
    }),
  });
  const singleResult = await singleAi.understandProduct(
    { ...input, primaryMediaId: ref1.mediaId, references: [ref1] },
    [{ ...ref1, bytes: bytes1 }],
    options,
  );
  assert.deepEqual(singleResult.references[0].evidence, [
    { mediaId: ref1.mediaId, observation: 'Primary product shot clearly displaying the front label.' },
  ]);
  assert.deepEqual(singleResult.facts[0].evidence, [
    { mediaId: ref1.mediaId, observation: 'Brand printed on front label.' },
  ]);

  // 2. Multiple images: per-reference string & mixed evidence map strictly to each reference's own mediaId;
  // already-canonical fact evidence objects are preserved verbatim
  const multiAi = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, {
    request: async () => chat({
      facts: [
        {
          factId: 'fact_001',
          field: 'brand',
          value: 'Good Molecules',
          origin: 'OBSERVED',
          evidence: [{ mediaId: ref2.mediaId, observation: 'Printed on outer carton.' }],
        },
      ],
      references: [
        {
          mediaId: ref1.mediaId,
          roles: ['FRONT'],
          identityMatch: 'MATCH',
          quality: 'USABLE',
          evidence: [
            'Front bottle view.',
            { mediaId: ref1.mediaId, observation: 'Dropper cap clearly visible.' },
          ],
        },
        {
          mediaId: ref2.mediaId,
          roles: ['PACKAGING'],
          identityMatch: 'MATCH',
          quality: 'USABLE',
          evidence: ['Yellow paper box clearly visible.'],
        },
      ],
      missingFields: [],
    }),
  });
  const multiResult = await multiAi.understandProduct(
    { ...input, primaryMediaId: ref1.mediaId, references: [ref1, ref2] },
    [{ ...ref1, bytes: bytes1 }, { ...ref2, bytes: bytes2 }],
    options,
  );
  assert.deepEqual(multiResult.references[0].evidence, [
    { mediaId: ref1.mediaId, observation: 'Front bottle view.' },
    { mediaId: ref1.mediaId, observation: 'Dropper cap clearly visible.' },
  ]);
  assert.deepEqual(multiResult.references[1].evidence, [
    { mediaId: ref2.mediaId, observation: 'Yellow paper box clearly visible.' },
  ]);
  assert.deepEqual(multiResult.facts[0].evidence, [
    { mediaId: ref2.mediaId, observation: 'Printed on outer carton.' },
  ]);

  // 3. Multiple images + ambiguous plain-string facts[].evidence -> MUST NOT fabricate primaryMediaId; rejected conservatively
  const ambiguousFactAi = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, {
    request: async () => chat({
      facts: [
        { factId: 'fact_001', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: ['Ambiguous unattributed observation.'] },
      ],
      references: [
        { mediaId: ref1.mediaId, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: ['Front bottle view.'] },
        { mediaId: ref2.mediaId, roles: ['PACKAGING'], identityMatch: 'MATCH', quality: 'USABLE', evidence: ['Box view.'] },
      ],
      missingFields: [],
    }),
  });
  await assert.rejects(
    ambiguousFactAi.understandProduct(
      { ...input, primaryMediaId: ref1.mediaId, references: [ref1, ref2] },
      [{ ...ref1, bytes: bytes1 }, { ...ref2, bytes: bytes2 }],
      options,
    ),
    { category: 'BAD_OUTPUT' },
  );

  // 4. Unknown / invalid mediaId in reference or fact evidence -> strictly rejected (never rewritten to valid mediaId)
  const unknownMediaAi = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, {
    request: async () => chat({
      facts: [
        { factId: 'fact_001', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: 'med_unknown_99', observation: 'Hallucinated ref.' }] },
      ],
      references: [
        { mediaId: 'med_unknown_99', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: ['Unknown image.'] },
      ],
      missingFields: [],
    }),
  });
  await assert.rejects(
    unknownMediaAi.understandProduct(
      { ...input, primaryMediaId: ref1.mediaId, references: [ref1] },
      [{ ...ref1, bytes: bytes1 }],
      options,
    ),
    { category: 'BAD_OUTPUT' },
  );
});

test('P0-G06 managed marketing_content projects authoritativeProductBrief, brandVoice, requiredCta, creativeBrief, secondary visualContextPolicy and groundingRepair to the LLM', async () => {
  const options = { ownerScope: randomUUID(), jobId: randomUUID() };
  const configId = randomUUID();
  const lookup = async () => ({
    configId,
    selection: { ...selection, modelId: 'model-marketing_content' },
    key,
    version,
  });

  let capturedSystem = '';
  const captured: { payload: Record<string, unknown> | null } = { payload: null };
  const transport: ConnectionTransport = {
    async request(_url, _secret, _suffix, body) {
      const messages = (body as { messages: Array<{ role: string; content: string }> }).messages;
      capturedSystem = messages[0]?.content ?? '';
      captured.payload = JSON.parse(messages[1]?.content ?? '{}') as Record<string, unknown>;
      return chat({
        fields: {
          headline: 'Đánh thức vẻ rạng rỡ khoa học cùng IMAGE MD Restoring Power-C Serum',
          caption:
            'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa tinh tế dành cho làn da xỉn màu, không đều màu.',
          cta: 'Discover Your Radiance.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        factIds: ['fact_name'],
      });
    },
  };

  const ai = withManagedDesign(new DesignAiBaselineAdapter(), { designExecution: lookup }, transport);
  const baseInput = example<MarketingContentInput>('MarketingContentInput');
  const input: MarketingContentInput = {
    ...baseInput,
    patternVersion: 'marketing-copy.v2',
    brandVoice: 'premium, scientific, sophisticated, trustworthy',
    preferredCta: 'Discover Your Radiance',
    creativeBrief: 'Focus on radiance and antioxidant skincare value.',
    validationFeedback: ['/fields/caption: Unsupported fragrance or scent claim'],
    context: {
      ...baseInput.context,
      approvedFacts: [
        { factId: 'fact_container', field: 'container', value: 'Amber glass cylindrical bottle' },
        { factId: 'fact_name', field: 'name', value: 'IMAGE MD Restoring Power-C Serum' },
      ],
      profile: {
        ...baseInput.context.profile,
        facts: {
          ...baseInput.context.profile.facts,
          brand: 'IMAGE MD',
          name: 'IMAGE MD Restoring Power-C Serum',
          benefits: ['brightening', 'radiance enhancement', 'antioxidant care'],
          targetAudience: 'adults concerned with dull skin and uneven skin tone',
        },
      },
    },
  };

  const result = await ai.writeMarketingContent(input, options);
  assert.equal(result.provenance.templateVersion, 'marketing-copy.v2');
  assert.match(capturedSystem, /authoritativeProductBrief/);
  assert.match(capturedSystem, /30–70 từ tiếng Việt/);
  assert.match(capturedSystem, /3–6 hashtag/);
  assert.match(capturedSystem, /hương nước hoa|hương đại dương/);
  assert.match(capturedSystem, /không có hộp giấy/);
  assert.match(capturedSystem, /thân thiện môi trường/);
  assert.match(capturedSystem, /giúp da thở/);

  assert.ok(captured.payload !== null);
  const brief = captured.payload.authoritativeProductBrief as Record<string, unknown>;
  assert.equal(brief.fullProductName, 'IMAGE MD Restoring Power-C Serum');
  assert.deepEqual(brief.approvedBenefits, ['brightening', 'radiance enhancement', 'antioxidant care']);
  assert.equal(brief.targetAudience, 'adults concerned with dull skin and uneven skin tone');
  assert.equal(brief.brandVoice, 'premium, scientific, sophisticated, trustworthy');
  assert.equal(brief.requiredCta, 'Discover Your Radiance');
  assert.equal(brief.creativeBrief, 'Focus on radiance and antioxidant skincare value.');
  assert.equal(
    (captured.payload.visualContextPolicy as Record<string, unknown>)?.role,
    'SECONDARY_ARTISTIC_SUPPORT_ONLY',
  );
  assert.equal(
    ((captured.payload.groundingRepair as Record<string, unknown>)?.violations as string[])?.[0],
    '/fields/caption: Unsupported fragrance or scent claim',
  );
});
