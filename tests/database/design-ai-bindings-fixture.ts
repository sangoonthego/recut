import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../server/src/infrastructure/database/client';
import {
  AiConnectionsService, EncryptedConnectionCipher, PostgresConnectionStore, normalizeEndpoint,
} from '../../server/src/modules/ai-connections';

export async function verifyDesignBindings(db: RecutDatabase) {
  const actor = randomUUID(), project = randomUUID(), product = randomUUID(), campaign = randomUUID();
  const previousJob = randomUUID(), firstJob = randomUUID(), nextJob = randomUUID();
  const cipher = new EncryptedConnectionCipher(Buffer.alloc(32, 7));
  const store = new PostgresConnectionStore(db);
  const service = new AiConnectionsService(store, cipher, {
    request: async () => ({ status: 200, body: { data: [{ id: 'model-a' }, { id: 'model-b' }] } }),
  }, { test: async () => 'ok' }, normalizeEndpoint, () => new Date(), true);
  const write = () => ({ actor, key: randomUUID() });
  await db.execute(sql`insert into users(id,email,role,status,created_at,updated_at)
    values(${actor},'design-config@example.invalid','admin','active',now(),now())`);
  await db.execute(sql`insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at)
    values(${project},${actor},'design-fixture','Test project',now(),now())`);
  await db.execute(sql`insert into products(id,project_id,created_at,updated_at) values(${product},${project},now(),now())`);
  await db.execute(sql`insert into design_campaigns(id,project_id,product_id,state,title,reference_ids,settings,identity_digest,created_at,updated_at)
    values(${campaign},${project},${product},'DRAFT','Test','[]','{}',${'a'.repeat(64)},now(),now())`);
  const createJob = (id: string) => db.execute(sql`insert into design_jobs(id,campaign_id,operation,state,simulated,created_at,updated_at)
    values(${id},${campaign},'ANALYSIS','SUCCEEDED',true,now(),now())`);
  await createJob(previousJob);
  await assert.rejects(service.getDesignConfig(actor, project), { code: 'DESIGN_CONFIG_UNAVAILABLE' });
  const extension = readFileSync('database/candidates/design-ai/0012_design_ai_bindings.sql', 'utf8');
  await db.transaction(async tx => {
    for (const statement of extension.split('--> statement-breakpoint')) await tx.execute(sql.raw(statement));
  });
  assert.equal((await service.getDesignConfig(actor, project)).revision, 0);
  const reason = 'Test Design selection';
  const connection = await service.createConnection(write(), {
    name: 'Test', baseUrl: 'https://gateway.example/v1', apiKey: 'test-synthetic-key',
    protocol: 'openai_chat_completions', reason,
  });
  const catalog = await service.discover(write(), connection.latestVersion.id);
  const configure = async (modelId: string, expectedRevision: number) => {
    const selection = await service.selectModel(write(), { modelId, name: modelId, catalogId: catalog.id, reason });
    await service.testDesignModel(write(), selection.id, { capability: 'product_understanding', consentToProviderRequest: true });
    const checks = await service.getDesignChecks(actor, selection.id);
    assert.equal(checks.product_understanding?.result, 'ok');
    const config = await service.putDesignConfig(write(), project, { expectedRevision, reason,
      bindings: { product_understanding: selection.id, campaign_planner: null, marketing_content: null } });
    assert.equal(config.revision, expectedRevision + 1);
    assert.equal(config.executionEnabled, true);
  };
  await configure('model-a', 0);
  await createJob(firstJob);
  assert.equal((await db.execute(sql`select simulated from design_jobs where id=${firstJob}`)).rows[0].simulated, false);
  await configure('model-b', 1);
  await createJob(nextJob);
  const disabled = new AiConnectionsService(store, null, { request: async () => { throw new Error('Unexpected request'); } },
    { test: async () => 'ok' }, normalizeEndpoint);
  await assert.rejects(disabled.designExecution(firstJob, project, 'product_understanding'), { code: 'DESIGN_CONFIG_UNAVAILABLE' });
  assert.equal(await service.designExecution(previousJob, project, 'product_understanding'), null);
  assert.equal((await service.designExecution(firstJob, project, 'product_understanding'))?.selection.modelId, 'model-a');
  assert.equal((await service.designExecution(nextJob, project, 'product_understanding'))?.selection.modelId, 'model-b');
  assert.equal(await service.designExecution(firstJob, project, 'campaign_planner'), null);
  await assert.rejects(service.designExecution(firstJob, randomUUID(), 'product_understanding'), { code: 'NOT_FOUND' });
  assert.equal((await service.getConfig(actor, project)).revision, 0);
  await assert.rejects(db.execute(sql`delete from design_ai_job_pins where job_id=${firstJob}`),
    (error: Error) => (error.cause as { code?: string })?.code === '23514');

  // AID-03. A new project inherits once. Updating/clearing defaults cannot retarget prior jobs or projects.
  await assert.rejects(service.getDefaults(actor, 'video'), { code: 'AI_DEFAULTS_UNAVAILABLE' });
  const defaults = readFileSync('database/candidates/ai-defaults/0013_ai_defaults.sql', 'utf8');
  await db.transaction(async tx => {
    for (const statement of defaults.split('--> statement-breakpoint')) await tx.execute(sql.raw(statement));
  });
  const createProject = async () => {
    const id = randomUUID();
    await db.execute(sql`insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at)
      values(${id},${actor},${id},'New project',now(),now())`);
    return id;
  };
  const blank = await createProject();
  const [a,b] = await Promise.all(['model-a','model-b'].map(async modelId =>
    (await store.read(u => u.find('selections', { modelId })))[0].id));
  await service.testModel(write(), b, { mode:'capability', capability:'creative_angle', consentToProviderRequest:true });
  const video = { product_profile:null, creative_angle:b, control_script:null };
  const design = { product_understanding:a, campaign_planner:null, marketing_content:null };
  await service.putDefaults(write(), 'video', { expectedRevision:0, reason, bindings:video });
  await service.putDefaults(write(), 'design', { expectedRevision:0, reason, bindings:design });
  const inherited = await createProject();
  assert.equal((await service.getConfig(actor, blank)).revision, 0);
  assert.equal((await service.getDesignConfig(actor, blank)).revision, 0);
  const changed = { ...design, product_understanding:b };
  await service.putDefaults(write(), 'design', { expectedRevision:1, reason, bindings:changed });
  await service.putDefaults(write(), 'video', { expectedRevision:1, reason, bindings:{ ...video, creative_angle:null } });
  const latest = await createProject();
  const newProduct = randomUUID(), newCampaign = randomUUID(), newJob = randomUUID();
  await db.execute(sql`insert into products(id,project_id,created_at,updated_at) values(${newProduct},${inherited},now(),now())`);
  await db.execute(sql`insert into design_campaigns(id,project_id,product_id,state,title,reference_ids,settings,identity_digest,created_at,updated_at)
    values(${newCampaign},${inherited},${newProduct},'DRAFT','Inherited','[]','{}',${'b'.repeat(64)},now(),now())`);
  await db.execute(sql`insert into design_jobs(id,campaign_id,operation,state,simulated,created_at,updated_at)
    values(${newJob},${newCampaign},'ANALYSIS','SUCCEEDED',true,now(),now())`);
  assert.equal((await service.designExecution(newJob, inherited, 'product_understanding'))?.selection.modelId, 'model-a');
  assert.deepEqual((await service.getConfig(actor, inherited)).bindings, video);
  assert.deepEqual((await service.getDesignConfig(actor, inherited)).bindings, design);
  assert.deepEqual((await service.getDesignConfig(actor, latest)).bindings, changed);
  assert.equal((await service.getConfig(actor, latest)).revision, 0);
  assert.equal((await service.getDesignConfig(actor, project)).revision, 2);
  assert.equal((await service.designExecution(firstJob, project, 'product_understanding'))?.selection.modelId, 'model-a');
  await assert.rejects(db.execute(sql`delete from ai_system_defaults`),
    (error: Error) => (error.cause as { code?: string })?.code === '23514');
}
