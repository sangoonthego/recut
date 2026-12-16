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
import { GenerationContextNotReadyError } from '../../server/src/modules/generation-context';
import { validateContract } from '../../contracts/runtime';
import type { components } from '../../contracts/generated/public';

// BE-GENCTX-01 / BE-GENCTX-02 Test Contract (DB level): the assembler against real persisted, approved
// Profile -> Setup -> Angle -> Script data + ProductMedia on an owned PostgreSQL 18 container. Fake providers only.
type Public = components['schemas'];
const owners = ['00000000-0000-4000-8000-0000000000c1', '00000000-0000-4000-8000-0000000000c2'] as const;
const tokens = ['gc-db-owner-a-token-0000000001', 'gc-db-owner-b-token-0000000002'] as const;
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
const PRODUCT_NAME = 'GC Secret Cream';

async function pngBytes(width: number, height: number, red: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: red, g: 50, b: 100 } } }).png().toBuffer();
}

/** Same upstream chain the Script suite uses, through the existing services and the fake providers. */
async function readyProject(owner: string = owners[0]) {
  const key = randomUUID();
  const project = await assembled.service.createProject(owner, key, { name: 'GC DB ' + key });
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

describe('BE-GENCTX-01 / BE-GENCTX-02: GenerationContextV1 assembly on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    try {
      process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
      const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_gc_assembly_test').withUsername('recut_test').withPassword('gc-owned-api-test').start();
      database = createDatabaseContext({ connectionString: container.getConnectionUri(),
        poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
      await migrateDatabase(database);
      const foundation = new PostgresFoundationRepository(database.db);
      for (let i = 0; i < owners.length; i++) await foundation.createUser({ id: owners[i], email: 'gc-db-' + i + '@recut.test' });
      assembled = await composeApp({ database, env: environment, verifier: verifier(), logger: false });
    } catch (cause) { throw new Error('UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness', { cause }); }
  });
  after(async () => {
    try { await assembled?.app.close(); }
    finally { try { await database?.close(); } finally { await container?.stop(); } }
  });
  beforeEach(async () => {
    assert.ok(container);
    assert.equal(new URL(container.getConnectionUri()).pathname, '/recut_gc_assembly_test');
    // Delete mutable per-test project fixtures without cascading TRUNCATE onto immutable ai_* tables.
    await database.pool.query(
      'delete from script_scenes; delete from scripts; delete from creative_angles; delete from creative_setup_versions; delete from product_profile_versions; delete from product_media; delete from product_sources; delete from products; delete from ai_runs; delete from jobs; delete from assets; delete from projects',
    );
  });

  it('GC-BE-001: persisted approved Profile, Setup, Angle and Script assemble into a relationship-consistent context', async () => {
    const ready = await readyProject();
    const script = await approveScript(ready.project.id);
    const { context, report } = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.equal(report.schemaValid, true);
    assert.deepEqual(report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }], JSON.stringify(report));
    assert.equal(report.contractReady, false);
    assert.equal(context.projectId, ready.project.id);
    assert.equal(context.productId, ready.product.id);
    assert.equal((context.profile as { id: string }).id, ready.profile.id);
    assert.equal((context.setup as { id: string }).id, ready.setup.id);
    assert.equal((context.selectedAngle as { id: string }).id, ready.angle.id);
    assert.equal((context.approvedScript as { id: string }).id, script.id);
    assert.doesNotThrow(() => validateContract('GenerationContextV1', context));
  });

  it('GC-BE-002: a project with a draft but no approved script is not ready', async () => {
    const ready = await readyProject();
    await assert.rejects(assembled.composition.generationContext.assemble(owners[0], ready.project.id),
      (error: unknown) => error instanceof GenerationContextNotReadyError && error.code === 'SCRIPT_NOT_APPROVED');
  });

  it('GC-BE-003: after the Setup is re-confirmed the old approval no longer produces a context', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const setups = assembled.creativeSetupService!;
    await setups.confirmSetup(owners[0], (await setups.saveSetup(owners[0], ready.project.id, setupBody('Changed ' + randomUUID()))).id);
    // The Script state only exposes an approval whose context digest equals the current context.
    await assert.rejects(assembled.composition.generationContext.assemble(owners[0], ready.project.id),
      (error: unknown) => error instanceof GenerationContextNotReadyError && error.code === 'SCRIPT_NOT_APPROVED');
  });

  it('GC-BE-005: another owner cannot assemble the project and learns nothing about it', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    await assert.rejects(assembled.composition.generationContext.assemble(owners[1], ready.project.id), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error instanceof GenerationContextNotReadyError, false);
      assert.ok(!error.message.includes(PRODUCT_NAME) && !error.message.includes(ready.project.id));
      assert.match(String((error as { code?: unknown }).code ?? error.message), /NOT_FOUND|not found/i);
      return true;
    });
  });

  it('GC-BE-008: assembling is read-only; no row is created or changed', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const before = await tableCounts(ready.project.id);
    await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.deepEqual(await tableCounts(ready.project.id), before);
  });

  it('GC-BE-017: full approved pipeline + real upload through ProductMediaService produces contractReady true with matching sha256 and assets.id', async () => {
    const emptyProject = await assembled.service.createProject(owners[0], randomUUID(), { name: 'GC Empty Project' });
    assert.deepEqual(await assembled.productMediaService.listGenerationImages(owners[0], emptyProject.id), []);

    const ready = await readyProject();
    assert.deepEqual(await assembled.productMediaService.listGenerationImages(owners[0], ready.project.id), []);
    await approveScript(ready.project.id);
    const heroBytes = await pngBytes(8, 8, 220);
    const expectedSha = createHash('sha256').update(heroBytes).digest('hex');
    const uploaded = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-017-hero',
      bytes: heroBytes,
      originalFilename: 'hero-serum.png',
    });
    assert.equal(uploaded.media.role, 'hero');

    const assetRowResult = await database.pool.query(
      'select a.id from assets a join product_media pm on pm.asset_id = a.id where pm.id = $1',
      [uploaded.media.id],
    );
    const realAssetId = assetRowResult.rows[0]!.id as string;

    const { context, report } = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.doesNotThrow(() => validateContract('GenerationContextV1', context));
    assert.equal(report.schemaValid, true);
    assert.equal(report.semanticValid, true);
    assert.equal(report.contractReady, true);
    assert.equal(report.executionReady, false);
    assert.deepEqual(report.issues, []);
    assert.ok(report.deferredChecks.includes('backend-asset-resolver'));

    const assets = context.assets as Array<Record<string, unknown>>;
    assert.equal(assets.length, 1);
    assert.deepEqual(assets[0], {
      id: realAssetId,
      role: 'hero',
      reference: { kind: 'backend-asset', assetId: realAssetId },
      mediaType: 'image/png',
      required: true,
      sha256: expectedSha,
    });
  });

  it('GC-BE-018: deleting the hero returns contractReady false with GC_ASSET_NOT_READY while keeping remaining gallery media', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const heroUpload = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-018-hero',
      bytes: await pngBytes(6, 6, 100),
    });
    const galleryUpload = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-018-gallery',
      bytes: await pngBytes(5, 5, 150),
    });

    await assembled.productMediaService.delete(owners[0], heroUpload.media.id);

    const { context, report } = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.equal(report.schemaValid, true);
    assert.equal(report.contractReady, false);
    assert.deepEqual(report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }]);
    const assets = context.assets as Array<Record<string, unknown>>;
    assert.equal(assets.length, 1);
    assert.equal(assets[0]!.role, 'gallery');
    assert.equal(assets[0]!.required, false);
    assert.equal(assets[0]!.sha256, galleryUpload.media.sha256);
  });

  it('GC-BE-019: swapping hero to another image keeps exactly one required hero first in assets', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const firstBytes = await pngBytes(4, 4, 50);
    const secondBytes = await pngBytes(7, 7, 180);
    const firstUpload = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-019-first',
      bytes: firstBytes,
    });
    const secondUpload = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-019-second',
      bytes: secondBytes,
    });

    await assembled.productMediaService.setRole(owners[0], secondUpload.media.id, 'hero');

    const { context, report } = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.equal(report.schemaValid, true);
    assert.equal(report.contractReady, true);
    assert.deepEqual(report.issues, []);
    const assets = context.assets as Array<Record<string, unknown>>;
    assert.equal(assets.length, 2);
    assert.equal(assets[0]!.role, 'hero');
    assert.equal(assets[0]!.required, true);
    assert.equal(assets[0]!.sha256, createHash('sha256').update(secondBytes).digest('hex'));
    assert.equal(assets[1]!.role, 'gallery');
    assert.equal(assets[1]!.required, false);
    assert.equal(assets[1]!.sha256, createHash('sha256').update(firstBytes).digest('hex'));
    assert.notEqual(firstUpload.media.id, secondUpload.media.id);
  });

  it('GC-BE-020: another owner still cannot assemble when product media exists (same NOT_FOUND, no leak of media)', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const heroBytes = await pngBytes(6, 6, 210);
    const heroSha = createHash('sha256').update(heroBytes).digest('hex');
    const uploaded = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-020-hero',
      bytes: heroBytes,
    });

    await assert.rejects(assembled.composition.generationContext.assemble(owners[1], ready.project.id), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error instanceof GenerationContextNotReadyError, false);
      const serialized = JSON.stringify(error) + ' ' + error.message;
      assert.ok(!serialized.includes(PRODUCT_NAME));
      assert.ok(!serialized.includes(ready.project.id));
      assert.ok(!serialized.includes(uploaded.media.id));
      assert.ok(!serialized.includes(heroSha));
      assert.match(String((error as { code?: unknown }).code ?? error.message), /NOT_FOUND|not found/i);
      return true;
    });
  });

  it('GC-BE-021: assembly with persisted product media remains strictly read-only across assets, product_media and pipeline tables', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-021-hero',
      bytes: await pngBytes(6, 6, 90),
    });
    await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gc-be-021-gallery',
      bytes: await pngBytes(4, 6, 130),
    });

    const before = await tableCounts(ready.project.id);
    const first = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    const second = await assembled.composition.generationContext.assemble(owners[0], ready.project.id);
    assert.equal(first.report.contractReady, true);
    assert.equal(second.report.contractReady, true);
    assert.deepEqual(await tableCounts(ready.project.id), before);
  });

  it('GCX-BE-009: GET /api/v1/projects/:projectId/generation-context after full approved pipeline + real upload returns 200, contractReady true, matching sha256, and contract-valid body with no storage details', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const heroBytes = await pngBytes(8, 8, 220);
    const expectedSha = createHash('sha256').update(heroBytes).digest('hex');
    const uploaded = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gcx-be-009-hero',
      bytes: heroBytes,
      originalFilename: 'hero-serum.png',
    });
    const assetRowResult = await database.pool.query(
      'select a.id from assets a join product_media pm on pm.asset_id = a.id where pm.id = $1',
      [uploaded.media.id],
    );
    const realAssetId = assetRowResult.rows[0]!.id as string;

    const response = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');

    const body = response.json() as {
      context: Record<string, unknown>;
      report: { schemaValid: boolean; semanticValid: boolean; contractReady: boolean; executionReady: boolean; issues: unknown[]; deferredChecks: string[] };
    };
    validateContract('GenerationContextExport', body);
    validateContract('GenerationContextV1', body.context);
    assert.equal(body.report.schemaValid, true);
    assert.equal(body.report.semanticValid, true);
    assert.equal(body.report.contractReady, true);
    assert.equal(body.report.executionReady, false);
    assert.deepEqual(body.report.issues, []);

    const assets = body.context.assets as Array<Record<string, unknown>>;
    assert.equal(assets.length, 1);
    assert.deepEqual(assets[0], {
      id: realAssetId,
      role: 'hero',
      reference: { kind: 'backend-asset', assetId: realAssetId },
      mediaType: 'image/png',
      required: true,
      sha256: expectedSha,
    });

    const serialized = JSON.stringify(body);
    for (const forbidden of ['recut/', 'storage_key', 'publicId', 'cloudinary']) {
      assert.equal(serialized.toLowerCase().includes(forbidden.toLowerCase()), false, `must not leak ${forbidden}`);
    }
  });

  it('GCX-BE-010: GET /api/v1/projects/:projectId/generation-context without a hero returns 200 with contractReady false and GC_ASSET_NOT_READY', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);

    const response = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');

    const body = response.json() as {
      context: Record<string, unknown>;
      report: { schemaValid: boolean; semanticValid: boolean; contractReady: boolean; executionReady: boolean; issues: Array<{ code: string; path: string }> };
    };
    validateContract('GenerationContextExport', body);
    assert.equal(body.report.schemaValid, true);
    assert.equal(body.report.semanticValid, false);
    assert.equal(body.report.contractReady, false);
    assert.equal(body.report.executionReady, false);
    assert.deepEqual(body.report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }]);
    assert.deepEqual(body.context.assets, []);
  });

  it('GCX-BE-011: GET /api/v1/projects/:projectId/generation-context without an approved script returns 409 SCRIPT_NOT_APPROVED', async () => {
    const ready = await readyProject();
    const response = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    assert.equal(response.statusCode, 409, response.body);
    const body = response.json() as { code: string };
    validateContract('Error', body);
    assert.equal(body.code, 'SCRIPT_NOT_APPROVED');
  });

  it('GCX-BE-012: GET /api/v1/projects/:projectId/generation-context after re-confirming Setup returns 409 SCRIPT_NOT_APPROVED', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const setups = assembled.creativeSetupService!;
    await setups.confirmSetup(owners[0], (await setups.saveSetup(owners[0], ready.project.id, setupBody('Changed ' + randomUUID()))).id);

    const response = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    assert.equal(response.statusCode, 409, response.body);
    const body = response.json() as { code: string };
    validateContract('Error', body);
    assert.equal(body.code, 'SCRIPT_NOT_APPROVED');
  });

  it('GCX-BE-013: GET /api/v1/projects/:projectId/generation-context by another owner returns 404 NOT_FOUND with no leak', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    const heroBytes = await pngBytes(6, 6, 210);
    const heroSha = createHash('sha256').update(heroBytes).digest('hex');
    const uploaded = await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gcx-be-013-hero',
      bytes: heroBytes,
    });

    const response = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: { authorization: 'Bearer ' + tokens[1] },
    });
    assert.equal(response.statusCode, 404, response.body);
    const body = response.json() as { code: string };
    validateContract('Error', body);
    assert.equal(body.code, 'NOT_FOUND');
    assert.equal(response.body.includes(PRODUCT_NAME), false);
    assert.equal(response.body.includes(ready.project.id), false);
    assert.equal(response.body.includes(uploaded.media.id), false);
    assert.equal(response.body.includes(heroSha), false);
  });

  it('GCX-BE-014: repeated GET /api/v1/projects/:projectId/generation-context calls leave all rows byte-identical', async () => {
    const ready = await readyProject();
    await approveScript(ready.project.id);
    await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gcx-be-014-hero',
      bytes: await pngBytes(6, 6, 90),
    });
    await assembled.productMediaService.upload(owners[0], ready.project.id, {
      idempotencyKey: 'gcx-be-014-gallery',
      bytes: await pngBytes(4, 6, 130),
    });

    const before = await tableCounts(ready.project.id);
    const first = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    const second = await assembled.app.inject({
      method: 'GET',
      url: '/api/v1/projects/' + ready.project.id + '/generation-context',
      headers: auth,
    });
    assert.equal(first.statusCode, 200, first.body);
    assert.equal(second.statusCode, 200, second.body);
    assert.equal((first.json() as { report: { contractReady: boolean } }).report.contractReady, true);
    assert.equal((second.json() as { report: { contractReady: boolean } }).report.contractReady, true);
    assert.deepEqual(await tableCounts(ready.project.id), before);
  });
});
