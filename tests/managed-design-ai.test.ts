import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import designFixtures from '../contracts/fixtures/design-generation-v1.json';
import { withManagedDesign } from '../server/src/app/composition/managed-design-ai';
import {
  type ConnectionTransport, type DesignCapability, EncryptedConnectionCipher, ManagedModelRunner,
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
