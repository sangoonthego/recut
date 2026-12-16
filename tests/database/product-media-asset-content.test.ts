import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import type { components } from '../../contracts/generated/public';

// BE-ASSET-CONTENT-01 Test Contract (DB level) ACB-BE-010..014: the asset content route over real PostgreSQL and the
// real GenerationContext export, on an owned PostgreSQL 18 container (Testcontainers only, fake providers).
// Fixtures mirror tests/database/generation-context.test.ts, which is a test file and cannot be imported.
type Public = components['schemas'];
const owners = ['00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000d2'] as const;
const tokens = ['ac-db-owner-a-token-0000000001', 'ac-db-owner-b-token-0000000002'] as const;
const auth = { authorization: 'Bearer ' + tokens[0] };
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let assembled: Awaited<ReturnType<typeof composeApp>>;
const environment: NodeJS.ProcessEnv = {
  AUTH_MODE: 'dev', RECUT_DEV_TOKEN: tokens[0], RECUT_AI_PROVIDER: 'fake', RECUT_MEDIA_STORAGE: 'memory', NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
};
const verifier = () => new DevIdentityVerifier(new Map(tokens.map((token, i) => [token, owners[i]!])));
const setupBody = (tone = 'Tự nhiên') => ({
  platform: 'TikTok' as const, objective: 'Chuyển đổi' as const, durationSeconds: 15, aspectRatio: '9:16' as const,
  language: 'vi', tone, cta: 'Tìm hiểu sản phẩm',
  claimSafetyConstraints: ['Không thêm tuyên bố lâm sàng hay cam kết hiệu quả'],
});
const PRODUCT_NAME = 'AC Secret Cream';

async function pngBytes(width: number, height: number, red: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: red, g: 50, b: 100 } } }).png().toBuffer();
}

/** Same upstream chain the Script suite uses, through the existing services and the fake providers. */
async function readyProject(owner: string = owners[0]) {
  const key = randomUUID();
  const project = await assembled.service.createProject(owner, key, { name: 'AC DB ' + key });
  const product = await assembled.service.putProduct(owner, project.id, {
    name: PRODUCT_NAME, brand: 'Nuvia', category: 'Skincare', description: 'Hồ sơ do người dùng cung cấp',
    benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [],
  });
  await assembled.service.startGeneration(owner, product.id, key + '-profile', {});
  assert.equal(await assembled.service.processNext(), true, 'UNAVAILABLE_SETUP: Profile worker');
  const draft = (await assembled.service.getState(owner, project.id)).profile;
  assert.ok(draft, 'UNAVAILABLE_SETUP: Profile output');
  const profile = await assembled.service.confirmProfile(owner, draft.id);
  const setups = assembled.creativeSetupService!, angles = assembled.creativeAngleService!;
  const setup = await setups.confirmSetup(owner, (await setups.saveSetup(owner, project.id, setupBody())).id);
  await angles.generate(owner, project.id, key + '-angles', {});
  assert.equal(await angles.processNext(), true, 'UNAVAILABLE_SETUP: Angle worker');
  const angle = await angles.confirm(owner, (await angles.getState(owner, project.id)).candidates[1]!.id);
  return { project, product, profile, setup, angle };
}

async function approveScript(projectId: string) {
  const generated = await assembled.app.inject({ method: 'POST', url: '/api/v1/projects/' + projectId + '/control-scripts/generate',
    payload: {}, headers: { ...auth, 'idempotency-key': randomUUID() } });
  assert.equal(generated.statusCode, 202, 'UNAVAILABLE_SETUP: Script generation: ' + generated.body);
  const worker = assembled.composition.workers.find(item => item.jobType === 'CONTROL_SCRIPT');
  assert.ok(worker, 'UNAVAILABLE_SETUP: CONTROL_SCRIPT worker');
  assert.equal(await worker.processNext(), true, 'UNAVAILABLE_SETUP: Script worker');
  const state = (await assembled.app.inject({ url: '/api/v1/projects/' + projectId + '/control-script', headers: auth }))
    .json<Public['ControlScriptState']>();
  assert.ok(state.script, 'UNAVAILABLE_SETUP: Script draft');
  const confirmed = await assembled.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + state.script.id + '/confirm',
    headers: auth, payload: { expectedRevision: state.script.revision } });
  assert.equal(confirmed.statusCode, 200, 'UNAVAILABLE_SETUP: Script confirm: ' + confirmed.body);
  return confirmed.json<Public['ControlScript']>();
}

async function projectWithProduct(name: string) {
  const project = await assembled.service.createProject(owners[0], randomUUID(), { name });
  await assembled.service.putProduct(owners[0], project.id, {
    name: PRODUCT_NAME, brand: 'Nuvia', category: 'Skincare', description: 'Hồ sơ do người dùng cung cấp',
    benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [],
  });
  return project;
}

async function tableCounts(projectId: string) {
  const result = await database.pool.query(
    'select jsonb_build_object('
    + "'project',(select to_jsonb(p) from projects p where p.id=$1),"
    + "'product',(select to_jsonb(pr) from products pr where pr.project_id=$1),"
    + "'assets',(select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]'::jsonb) from assets a where a.project_id=$1),"
    + "'productMedia',(select coalesce(jsonb_agg(to_jsonb(pm) order by pm.id), '[]'::jsonb) from product_media pm join products pr on pr.id=pm.product_id where pr.project_id=$1),"
    + "'jobs',(select count(*) from jobs where project_id=$1),"
    + "'runs',(select count(*) from ai_runs where project_id=$1),"
    + "'scripts',(select count(*) from scripts where project_id=$1),"
    + "'scenes',(select count(*) from script_scenes c join scripts s on s.id=c.script_id where s.project_id=$1),"
    + "'setups',(select count(*) from creative_setup_versions where project_id=$1),"
    + "'angles',(select count(*) from creative_angles where project_id=$1),"
    + "'sources',(select count(*) from product_sources ps join products p on p.id=ps.product_id where p.project_id=$1)"
    + ') as snapshot', [projectId]);
  return result.rows[0]!.snapshot as Record<string, unknown>;
}

describe('BE-ASSET-CONTENT-01: asset content route on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    try {
      process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
      const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_asset_content_test').withUsername('recut_test').withPassword('ac-owned-api-test').start();
      database = createDatabaseContext({ connectionString: container.getConnectionUri(),
        poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
      await migrateDatabase(database);
      const foundation = new PostgresFoundationRepository(database.db);
      for (let i = 0; i < owners.length; i++) await foundation.createUser({ id: owners[i], email: 'ac-db-' + i + '@recut.test' });
      assembled = await composeApp({ database, env: environment, verifier: verifier(), logger: false });
    } catch (cause) { throw new Error('UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness', { cause }); }
  });
  after(async () => {
    try { await assembled?.app.close(); }
    finally { try { await database?.close(); } finally { await container?.stop(); } }
  });
  beforeEach(async () => {
    assert.ok(container);
    assert.equal(new URL(container.getConnectionUri()).pathname, '/recut_asset_content_test');
    // Delete mutable per-test project fixtures without cascading TRUNCATE onto immutable ai_* tables.
    await database.pool.query(
      'delete from script_scenes; delete from scripts; delete from creative_angles; delete from creative_setup_versions; delete from product_profile_versions; delete from product_media; delete from product_sources; delete from products; delete from ai_runs; delete from jobs; delete from assets; delete from projects',
    );
  });


  const getAsset = (assetId: string, token: string = tokens[0]) =>
    assembled.app.inject({ url: '/api/v1/assets/' + assetId + '/content', headers: { authorization: 'Bearer ' + token } });
  async function assetIdOf(mediaId: string): Promise<string> {
    const result = await database.pool.query('select asset_id from product_media where id = $1', [mediaId]);
    return result.rows[0]!.asset_id as string;
  }

  it('ACB-BE-010: an uploaded image is returned byte-identical by assets.id with the integrity headers', async () => {
    const project = await projectWithProduct('AC Upload');
    const bytes = await pngBytes(9, 7, 120);
    const uploaded = await assembled.productMediaService.upload(owners[0], project.id, { idempotencyKey: 'acb-be-010', bytes });
    const response = await getAsset(await assetIdOf(uploaded.media.id));
    assert.equal(response.statusCode, 200, response.body);
    assert.ok(response.rawPayload.equals(bytes));
    assert.equal(response.headers['content-type'], 'image/png');
    assert.equal(response.headers['x-content-sha256'], createHash('sha256').update(bytes).digest('hex'));
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.equal((await getAsset(randomUUID())).statusCode, 404);
    assert.equal((await getAsset('not-a-uuid')).statusCode, 404);
  });

  it('ACB-BE-011: the GenerationContext asset reference resolves over HTTP to bytes whose SHA-256 equals the context sha256 and the header', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const bytes = await pngBytes(8, 8, 200);
    await assembled.productMediaService.upload(owners[0], ready.project.id, { idempotencyKey: 'acb-be-011', bytes });
    const exported = await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id + '/generation-context', headers: auth });
    assert.equal(exported.statusCode, 200, exported.body);
    const { context, report } = exported.json<{ context: { assets: Array<{ reference: { kind: string; assetId: string }; sha256: string; mediaType: string }> };
      report: { contractReady: boolean } }>();
    assert.equal(report.contractReady, true);
    const asset = context.assets[0]!;
    assert.equal(asset.reference.kind, 'backend-asset');
    const response = await getAsset(asset.reference.assetId);
    assert.equal(response.statusCode, 200, response.body);
    const digest = createHash('sha256').update(response.rawPayload).digest('hex');
    assert.equal(digest, asset.sha256);
    assert.equal(response.headers['x-content-sha256'], asset.sha256);
    assert.equal(String(response.headers['content-type']).split(';')[0], asset.mediaType);
    assert.ok(response.rawPayload.equals(bytes));
  });

  it('ACB-BE-012: another owner gets 404 identical to a missing asset, with no leak', async () => {
    const project = await projectWithProduct('AC Foreign');
    const uploaded = await assembled.productMediaService.upload(owners[0], project.id, { idempotencyKey: 'acb-be-012', bytes: await pngBytes(5, 5, 90) });
    const assetId = await assetIdOf(uploaded.media.id);
    const foreign = await getAsset(assetId, tokens[1]);
    const missing = await getAsset(randomUUID(), tokens[1]);
    assert.equal(foreign.statusCode, 404);
    assert.equal(missing.statusCode, 404);
    const shape = (body: { code: string; message: string }) => ({ code: body.code, message: body.message });
    assert.deepEqual(shape(foreign.json()), shape(missing.json()));
    for (const forbidden of [assetId, project.id, owners[0], 'recut/', 'storage_key']) assert.ok(!foreign.body.includes(forbidden));
  });

  it('ACB-BE-013: after the image is deleted the route returns 404', async () => {
    const project = await projectWithProduct('AC Deleted');
    const uploaded = await assembled.productMediaService.upload(owners[0], project.id, { idempotencyKey: 'acb-be-013', bytes: await pngBytes(6, 4, 60) });
    const assetId = await assetIdOf(uploaded.media.id);
    assert.equal((await getAsset(assetId)).statusCode, 200);
    await assembled.productMediaService.delete(owners[0], uploaded.media.id);
    const row = await database.pool.query('select status from assets where id = $1', [assetId]);
    assert.ok(row.rows.length === 0 || row.rows[0]!.status === 'deleted');
    assert.equal((await getAsset(assetId)).statusCode, 404);
  });

  it('ACB-BE-014: repeated GETs leave every row byte-identical', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const uploaded = await assembled.productMediaService.upload(owners[0], ready.project.id, { idempotencyKey: 'acb-be-014', bytes: await pngBytes(7, 7, 33) });
    const assetId = await assetIdOf(uploaded.media.id);
    const before = await tableCounts(ready.project.id);
    for (let i = 0; i < 3; i++) assert.equal((await getAsset(assetId)).statusCode, 200);
    assert.equal((await getAsset(assetId, tokens[1])).statusCode, 404);
    assert.deepEqual(await tableCounts(ready.project.id), before);
  });
});
