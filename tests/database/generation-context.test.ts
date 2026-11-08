import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { GenerationContextNotReadyError } from '../../server/src/modules/generation-context';
import { validateContract } from '../../contracts/runtime';
import type { components } from '../../contracts/generated/public';

// BE-GENCTX-01 Test Contract rev 1 (DB level): the assembler against real persisted, approved
// Profile -> Setup -> Angle -> Script data on an owned PostgreSQL 18 container. Fake providers only.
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

describe('BE-GENCTX-01: GenerationContextV1 assembly on owned PostgreSQL', { concurrency: false }, () => {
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
    // Only the suite-owned container database is ever truncated.
    await database.pool.query('truncate projects cascade');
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
});
