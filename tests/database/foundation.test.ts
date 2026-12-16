import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { DatabaseContext } from '../../server/src/shared/database/client';
import { createDatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PersistenceConflictError } from '../../server/src/modules/foundation/repository';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from '../../server/src/shared/persistence/postgresProductProfileRepository';
import { PostgresCreativeSetupRepository } from '../../server/src/shared/persistence/postgresCreativeSetupRepository';
import { ProductProfileApplicationService } from '../../server/src/workflows/generate-product-profile/service';
import { CreativeSetupApplicationService } from '../../server/src/workflows/creative-setup/service';
import { FakeProductIntelligenceProvider } from '../../server/src/integrations/ai/product-intelligence';
import { AppError } from '../../server/src/shared/errors';
import type { CreativeSetupInputRecord } from '../../server/src/modules/creative-setup/repository';
import { PostgresCreativeAngleRepository } from '../../server/src/shared/persistence/postgresCreativeAngleRepository';
import { CreativeAngleApplicationService } from '../../server/src/workflows/creative-angle/service';
import { FakeCreativeAngleProvider, executeValidatedCreativeAngles } from '../../server/src/integrations/ai/creative-angle';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { startBackend, type BootstrapDependencies } from '../../server/src/app/bootstrap/start-backend';
import { composeBackend, createFoundationRepository } from '../../server/src/app/composition/backend';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { intervalScheduler } from '../../server/src/infrastructure/queue/dispatcher';
import { setTimeout as pollDelay } from 'node:timers/promises';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { components } from '../../contracts/generated/public';
import { validateContract } from '../../contracts/runtime';

// The suite owns and explicitly stops its container in `after`; avoid a privileged Docker-socket reaper dependency.
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
let container: StartedPostgreSqlContainer;
let context: DatabaseContext;
let repository: PostgresFoundationRepository;
type Dto = components['schemas'];

async function createOwnerProject(offset: number) {
  const userId = id(offset);
  const projectId = id(offset + 1);
  await repository.createUser({ id: userId, email: `owner-${offset}@recut.test` });
  await repository.createProject({
    id: projectId, ownerUserId: userId, idempotencyKey: `project-${offset}`, title: `Project ${offset}`,
  });
  return { userId, projectId };
}

async function createExperimentFixture(offset: number) {
  const { userId, projectId } = await createOwnerProject(offset);
  const scriptId = id(offset + 2);
  const interventionId = id(offset + 3);
  const experimentId = id(offset + 4);
  await context.pool.query(
    'insert into scripts (id, project_id, version_no, role, status, language, created_at) values ($1,$2,1,$3,$4,$5,now())',
    [scriptId, projectId, 'control', 'confirmed', 'vi'],
  );
  await context.pool.query(
    'insert into intervention_candidates (id, project_id, control_script_id, status, created_at) values ($1,$2,$3,$4,now())',
    [interventionId, projectId, scriptId, 'selected'],
  );
  await context.pool.query(
    `insert into experiments
      (id, project_id, control_script_id, intervention_candidate_id, hypothesis, changed_variable,
       changed_from, changed_to, locked_variables, status, created_by, created_at, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,now(),now())`,
    [experimentId, projectId, scriptId, interventionId, 'Earlier reveal improves attention', 'product_reveal_time',
      '"7s"', '"3s"', '["voiceover","offer"]', 'draft', userId],
  );
  return { userId, projectId, scriptId, experimentId };
}

describe('PostgreSQL foundation', { concurrency: false }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_test').withUsername('recut_test').withPassword('recut-test-password').start();
    const target = new URL(container.getConnectionUri());
    assert.ok(['localhost', '127.0.0.1'].includes(target.hostname));
    assert.equal(target.pathname, '/recut_test');
    assert.ok(Number(target.port) > 1024 && !['5432', '54322'].includes(target.port));
    context = createDatabaseContext({
      connectionString: target.href, poolMax: 4, idleTimeoutMs: 5_000, statementTimeoutMs: 10_000,
    });
    const identity = await context.pool.query<{ name: string }>('select current_database() name');
    assert.equal(identity.rows[0]?.name, 'recut_test');
    await migrateDatabase(context);
    repository = new PostgresFoundationRepository(context.db);
  });

  after(async () => {
    await context?.close();
    await container?.stop();
  });

  it('ADM-T65 / AIK-T21 / AICI08: applies exactly 36 approved business tables and ten migrations to PostgreSQL 18', async () => {
    const version = await context.pool.query<{ version: string }>('select version()');
    assert.match(version.rows[0]!.version, /PostgreSQL 18/);
    const tables = await context.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'",
    );
    assert.equal(tables.rowCount, 36);
    assert.deepEqual(tables.rows.map(row => row.table_name).sort(), [
      'ai_connections', 'ai_connection_versions', 'ai_model_catalogs', 'ai_model_selections', 'ai_model_tests',
      'ai_project_configs', 'ai_job_execution_configs', 'ai_connection_commands', 'ai_connection_audit',
      'admin_audit_log', 'ai_provider_credential_events', 'ai_provider_credentials', 'ai_provider_health',
      'ai_runs', 'assets', 'creative_angles', 'creative_setup_versions', 'evidence_items',
      'experiments', 'exports', 'intervention_candidates', 'jobs', 'pattern_embeddings', 'pattern_retrievals',
      'patterns', 'product_media', 'product_profile_versions', 'product_sources', 'products', 'projects',
      'renders', 'script_scenes', 'scripts', 'users', 'variant_validations', 'variants',
    ].sort());
    const extension = await context.pool.query("select 1 from pg_extension where extname='vector'");
    assert.equal(extension.rowCount, 1);
    const migrations = await context.pool.query('select count(*)::int as count from drizzle.__drizzle_migrations');
    assert.equal(migrations.rows[0].count, 10);
    const packaged = readMigrationFiles({ migrationsFolder: 'database/migrations' });
    assert.equal(packaged.length, 10);
    const applied = await context.pool.query('select hash from drizzle.__drizzle_migrations order by id');
    assert.deepEqual(applied.rows.map(row => row.hash), packaged.map(migration => migration.hash));
  });

  it('enforces ownership foreign keys and the project-product one-to-one invariant', async () => {
    await assert.rejects(
      context.pool.query('insert into products (id, project_id, created_at, updated_at) values ($1,$2,now(),now())', [id(100), id(101)]),
      (error: { code?: string }) => error.code === '23503',
    );
    await assert.rejects(
      context.pool.query(
        'insert into variants (id, experiment_id, version_no, created_at) values ($1,$2,1,now())',
        [id(102), id(103)],
      ),
      (error: { code?: string }) => error.code === '23503',
    );
    await assert.rejects(
      context.pool.query(
        'insert into renders (id, variant_id, created_at, updated_at) values ($1,$2,now(),now())',
        [id(104), id(105)],
      ),
      (error: { code?: string }) => error.code === '23503',
    );
    const { projectId } = await createOwnerProject(110);
    const first = await repository.createProduct({ id: id(112), projectId, name: 'Lumina Serum' });
    assert.equal(first.replayed, false);
    const replay = await repository.createProduct({ projectId, name: 'Lumina Serum' });
    assert.equal(replay.replayed, true);
    await assert.rejects(
      repository.createProduct({ projectId, name: 'Different product' }), PersistenceConflictError,
    );
    await assert.rejects(
      context.pool.query('delete from projects where id=$1', [projectId]),
      (error: { code?: string; constraint?: string }) => error.code === '23001'
        && error.constraint === 'products_project_id_projects_id_fk',
    );
  });

  it('allocates immutable Product Profile versions and preserves superseded approvals', async () => {
    const { userId, projectId } = await createOwnerProject(120);
    const product = (await repository.createProduct({ id: id(122), projectId, name: 'Barrier Cream' })).value;
    const first = await repository.appendProductProfile({ id: id(123), productId: product.id, name: 'Barrier Cream' });
    const second = await repository.appendProductProfile({ id: id(124), productId: product.id, name: 'Barrier Cream v2' });
    assert.deepEqual([first?.versionNo, second?.versionNo], [1, 2]);
    await repository.approveProductProfile(first!.id, userId);
    await repository.approveProductProfile(second!.id, userId);
    const rows = await context.pool.query('select id, status from product_profile_versions where product_id=$1 order by version_no', [product.id]);
    assert.deepEqual(rows.rows.map((row) => row.status), ['superseded', 'approved']);
    await assert.rejects(
      context.pool.query(
        'insert into product_profile_versions (id, product_id, version_no, created_at) values ($1,$2,2,now())',
        [id(125), product.id],
      ),
      (error: { code?: string }) => error.code === '23505',
    );
  });

  it('replays equivalent job commands and rejects conflicting idempotency payloads', async () => {
    const { projectId } = await createOwnerProject(130);
    const input = { id: id(132), projectId, jobType: 'PRODUCT_INTELLIGENCE', idempotencyKey: 'profile-130', payload: { url: 'https://example.test/p' } };
    const first = await repository.createJob(input);
    const replay = await repository.createJob({ ...input, id: undefined, payload: { url: 'https://example.test/p' } });
    assert.equal(first.replayed, false);
    assert.equal(replay.replayed, true);
    assert.equal(replay.value.id, first.value.id);
    await assert.rejects(repository.createJob({ ...input, payload: { url: 'https://example.test/other' } }), PersistenceConflictError);
    const other = await createOwnerProject(133);
    const sameKeyOtherProject = await repository.createJob({
      id: id(135), projectId: other.projectId, jobType: input.jobType,
      idempotencyKey: input.idempotencyKey, payload: input.payload,
    });
    assert.equal(sameKeyOtherProject.replayed, false);
  });

  it('enforces scene ordering and controlled variant version uniqueness', async () => {
    const fixture = await createExperimentFixture(140);
    await context.pool.query(
      'insert into script_scenes (id, script_id, sort_order, start_ms, end_ms, created_at) values ($1,$2,0,0,3000,now())',
      [id(145), fixture.scriptId],
    );
    await assert.rejects(
      context.pool.query(
        'insert into script_scenes (id, script_id, sort_order, start_ms, end_ms, created_at) values ($1,$2,0,3000,6000,now())',
        [id(146), fixture.scriptId],
      ),
      (error: { code?: string }) => error.code === '23505',
    );
    const secondScriptId = id(149);
    await context.pool.query(
      'insert into scripts (id, project_id, version_no, role, status, language, created_at) values ($1,$2,2,$3,$4,$5,now())',
      [secondScriptId, fixture.projectId, 'control', 'confirmed', 'vi'],
    );
    await context.pool.query(
      'insert into script_scenes (id, script_id, sort_order, start_ms, end_ms, created_at) values ($1,$2,0,0,3000,now())',
      [id(150), secondScriptId],
    );
    await context.pool.query(
      'insert into variants (id, experiment_id, label, kind, version_no, status, created_at) values ($1,$2,$3,$4,1,$5,now())',
      [id(147), fixture.experimentId, 'A', 'treatment', 'active'],
    );
    await assert.rejects(
      context.pool.query(
        'insert into variants (id, experiment_id, label, kind, version_no, status, created_at) values ($1,$2,$3,$4,1,$5,now())',
        [id(148), fixture.experimentId, 'A', 'treatment', 'active'],
      ),
      (error: { code?: string }) => error.code === '23505',
    );
    await context.pool.query(
      'insert into variants (id, experiment_id, label, kind, version_no, status, created_at) values ($1,$2,$3,$4,2,$5,now())',
      [id(151), fixture.experimentId, 'A', 'treatment', 'active'],
    );
  });

  it('stores auditable AI provenance and survives a pool restart', async () => {
    const { userId, projectId } = await createOwnerProject(160);
    const product = (await repository.createProduct({
      id: id(164), projectId, name: 'Restart Serum', brand: 'Lumina', category: 'serum',
    })).value;
    const profile = await repository.appendProductProfile({
      id: id(165), productId: product.id, name: 'Restart Serum', brand: 'Lumina',
      category: 'serum', sourceTrace: { name: 'manual-test-input' },
    });
    await repository.approveProductProfile(profile!.id, userId);
    await repository.updateProjectWorkflow(projectId, 'PROFILE_CONFIRMED', '3');
    const job = (await repository.createJob({
      id: id(162), projectId, jobType: 'PRODUCT_INTELLIGENCE', idempotencyKey: 'profile-160', payload: { source: 'manual' },
    })).value;
    const run = await repository.createAiRun({
      id: id(163), projectId, jobId: job.id, capability: 'PRODUCT_INTELLIGENCE', provider: 'test-provider',
      model: 'test-model', modelVersion: '2026-09', promptVersion: 'product-profile-v1',
      inputSnapshot: { name: 'Serum' }, config: { temperature: 0 },
    });
    await repository.completeAiRun(run.id, { category: 'serum' }, 42, { currency: 'USD', amount: 0 });
    await context.close();
    context = createDatabaseContext({
      connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5_000, statementTimeoutMs: 10_000,
    });
    repository = new PostgresFoundationRepository(context.db);
    const persisted = await repository.getAiRun(run.id);
    assert.equal((await repository.findUser(userId))?.id, userId);
    assert.equal((await repository.findOwnedProject(projectId, userId))?.currentStage, '3');
    assert.equal((await repository.getProductByProject(projectId))?.id, product.id);
    assert.equal((await repository.getLatestProductProfile(product.id))?.id, profile!.id);
    assert.equal((await repository.getApprovedProductProfile(product.id))?.status, 'approved');
    assert.equal(persisted?.status, 'succeeded');
    assert.deepEqual(persisted?.outputSnapshot, { category: 'serum' });
    assert.equal((await repository.getJob(job.id))?.id, job.id);
  });

  it('rolls back adapter transactions without partial state', async () => {
    const userId = id(170);
    await assert.rejects(repository.withTransaction(async (transactional) => {
      await transactional.createUser({ id: userId, email: 'rollback@recut.test' });
      throw new Error('intentional rollback');
    }), /intentional rollback/);
    const result = await context.pool.query('select 1 from users where id=$1', [userId]);
    assert.equal(result.rowCount, 0);
  });

  it('persists the complete Product Profile workflow, provenance, confirmation and refresh state', async () => {
    const { userId, projectId } = await createOwnerProject(200);
    const productRepository = new PostgresProductProfileRepository(context.db);
    const service = new ProductProfileApplicationService(repository, productRepository, new FakeProductIntelligenceProvider());
    const product = await service.putProduct(userId, projectId, {
      name: 'Nuvia Barrier Cream', brand: 'Nuvia', category: 'Skincare', productType: 'Cream',
      description: 'User-provided ceramide moisturizer brief.', benefits: ['Supports the skin barrier'],
      ingredients: ['Ceramide NP'], claims: ['Fragrance free'], targetAudience: 'Sensitive skin',
    });
    const accepted = await service.startGeneration(userId, product.id, 'profile-200', {});
    assert.equal((await service.getJob(userId, accepted.jobId)).state, 'QUEUED');
    assert.equal(await service.processNext(), true);
    const state = await service.getState(userId, projectId);
    assert.equal(state.job?.state, 'SUCCEEDED');
    assert.equal(state.profile?.version, 1);
    assert.equal(state.profile?.facts.ingredients[0], 'Ceramide NP');
    assert.equal(state.profile?.provenance.simulated, true);
    const confirmed = await service.confirmProfile(userId, state.profile!.id);
    assert.equal(confirmed.status, 'approved');
    const refreshed = await service.getState(userId, projectId);
    assert.equal(refreshed.profile?.id, state.profile?.id);
    assert.equal(refreshed.profile?.status, 'approved');
    const persisted = await context.pool.query(
      `select j.status as job_status, r.status as run_status, p.status as profile_status
       from jobs j join ai_runs r on r.job_id=j.id
       join product_profile_versions p on p.ai_run_id=r.id where j.id=$1`, [accepted.jobId],
    );
    assert.deepEqual(persisted.rows[0], { job_status: 'SUCCEEDED', run_status: 'succeeded', profile_status: 'approved' });
  });

  it('rejects schema-invalid AI output without a successful profile and records a final failure', async () => {
    const { userId, projectId } = await createOwnerProject(220);
    const productRepository = new PostgresProductProfileRepository(context.db);
    const service = new ProductProfileApplicationService(repository, productRepository,
      new FakeProductIntelligenceProvider('invalid-output'));
    const product = await service.putProduct(userId, projectId, {
      name: 'Lumina Serum', brand: 'Lumina', category: 'Skincare', description: 'User supplied brief.',
    });
    const accepted = await service.startGeneration(userId, product.id, 'profile-220', {});
    await service.processNext();
    const state = await service.getState(userId, projectId);
    assert.equal(state.job?.state, 'FAILED_FINAL');
    assert.equal(state.job?.error?.code, 'AI_SCHEMA_INVALID');
    assert.equal(state.profile, undefined);
    const counts = await context.pool.query(
      `select (select count(*)::int from product_profile_versions where product_id=$1) profiles,
              (select count(*)::int from ai_runs where job_id=$2 and status='failed') failed_runs`,
      [product.id, accepted.jobId],
    );
    assert.deepEqual(counts.rows[0], { profiles: 0, failed_runs: 1 });
  });

  const manualProduct: Dto['ProductInput'] = {
    name: 'Serum dưỡng ẩm', brand: 'QA Beauty', category: 'Skincare', description: 'Thông tin từ người dùng',
  };

  it('PI-02/04/10 invalid and foreign Product writes preserve boundary-value Unicode data', async t => {
    const { userId, projectId } = await createOwnerProject(700);
    const { userId: otherUser } = await createOwnerProject(710);
    const service = new ProductProfileApplicationService(repository, new PostgresProductProfileRepository(context.db), new FakeProductIntelligenceProvider());
    const app = buildFastifyApp(service, new Map([['product-owner', userId], ['product-other', otherUser]]), false);
    t.after(() => app.close());
    const headers = { authorization: 'Bearer product-owner' };
    const foreign = { authorization: 'Bearer product-other' };
    const url = `/api/v1/projects/${projectId}/product`;
    const payload = { ...manualProduct, name: 'đ🧴' + '🧴'.repeat(198), description: 'ắ🧴' + '🧴'.repeat(9998) };
    assert.equal([...payload.name].length, 200);
    assert.equal([...payload.description].length, 10000);
    const saved = await app.inject({ method: 'PUT', url, headers, payload });
    assert.equal(saved.statusCode, 200);
    const product = saved.json<Dto['Product']>();
    assert.equal(product.name, payload.name);
    assert.equal(product.description, payload.description);
    const reject = async (input: object) => {
      const response = await app.inject({ method: 'PUT', url, headers, payload: input });
      assert.equal(response.statusCode, 422);
      assert.equal(response.json().code, 'VALIDATION_ERROR');
      validateContract('Error', response.json());
    };
    for (const key of ['name', 'brand', 'category', 'description'] as const) {
      const missing: Partial<Dto['ProductInput']> = { ...manualProduct };
      delete missing[key];
      await reject(missing);
      await reject({ ...manualProduct, [key]: '' });
      await reject({ ...manualProduct, [key]: 123 });
    }
    await reject({ ...payload, name: payload.name + 'x' });
    await reject({ ...payload, description: payload.description + 'x' });
    for (const response of await Promise.all([
      app.inject({ url, headers: foreign }),
      app.inject({ method: 'PUT', url, headers: foreign, payload: manualProduct }),
      app.inject({ method: 'PATCH', url: `/api/v1/products/${product.id}`, headers: foreign, payload: { name: 'Foreign' } }),
    ])) {
      assert.equal(response.statusCode, 404);
      validateContract('Error', response.json());
      assert.equal(response.body.includes(product.id), false);
    }
    assert.equal((await app.inject({ url })).statusCode, 401);
    assert.deepEqual((await app.inject({ url, headers })).json(), product);
    const rows = await context.pool.query('select id from products where project_id=$1', [projectId]);
    assert.deepEqual(rows.rows, [{ id: product.id }]);
  });

  for (const offset of [720, 722, 724]) {
    it(`PI-09 overlapping identical first Product PUTs and Profile replay on fresh project ${offset}`, async t => {
      const { userId, projectId } = await createOwnerProject(offset);
      const service = new ProductProfileApplicationService(repository, new PostgresProductProfileRepository(context.db), new FakeProductIntelligenceProvider());
      const app = buildFastifyApp(service, new Map([['product-owner', userId]]), false);
      t.after(() => app.close());
      const origin = await app.listen({ host: '127.0.0.1', port: 0 });
      const headers = { authorization: 'Bearer product-owner', 'content-type': 'application/json' };
      const url = new URL(`/api/v1/projects/${projectId}/product`, origin);
      const payload = { ...manualProduct, productType: 'Serum', benefits: ['Dưỡng ẩm'] };
      const put = () => fetch(url, { method: 'PUT', headers, body: JSON.stringify(payload) });
      const holder = await context.pool.connect();
      let writes: Promise<Response[]> | undefined;
      let blockedWrites = 0;
      try {
        // Hold inserts while allowing reads, then verify both requests reached the barrier.
        await holder.query('begin');
        const { rows: [barrier] } = await holder.query<{ pid: number }>('select pg_backend_pid() pid');
        await holder.query('lock table products in share mode');
        writes = Promise.all([put(), put()]);
        const deadline = performance.now() + 5_000;
        while (performance.now() < deadline) {
          const { rows: [waiting] } = await context.pool.query<{ n: number }>(
            `select count(*)::int n from pg_stat_activity where datname=current_database()
             and wait_event_type='Lock' and $1 = any(pg_blocking_pids(pid))`, [barrier.pid],
          );
          blockedWrites = waiting.n;
          if (blockedWrites === 2) break;
          await pollDelay(20);
        }
      } finally {
        try { await holder.query('rollback'); } finally { holder.release(); }
      }
      assert.ok(writes);
      const responses = await writes;
      assert.equal(blockedWrites, 2, 'both Product PUTs must overlap at the database write barrier');
      const bodies = await Promise.all(responses.map(response => response.json()));
      const putResults = responses.map((response, index) => [response.status, bodies[index].code ?? 'OK']);

      const saved = await fetch(url, { headers });
      assert.equal(saved.status, 200);
      const product: Dto['Product'] = await saved.json();
      validateContract('Product', product);
      const { id: productId, projectId: savedProjectId, createdAt, updatedAt, ...savedInput } = product;
      assert.equal(savedProjectId, projectId);
      assert.ok(Date.parse(createdAt) <= Date.parse(updatedAt));
      assert.deepEqual(savedInput, { ...payload, ingredients: [], claims: [] });

      const generate = () => fetch(new URL(`/api/v1/products/${productId}/product-profile-jobs`, origin), {
        method: 'POST', headers: { ...headers, 'idempotency-key': 'pi-09-profile' }, body: '{}',
      });
      const jobs = await Promise.all([generate(), generate()]);
      assert.deepEqual(jobs.map(response => response.status), [202, 202]);
      const [firstJob, secondJob] = await Promise.all(jobs.map(response => response.json()));
      assert.equal(firstJob.jobId, secondJob.jobId);
      assert.equal(await service.processNext(), true);
      const { rows: [counts] } = await context.pool.query(
        `select (select count(*)::int from products where project_id=$1) products,
          (select count(*)::int from product_sources where product_id=$2) sources,
          (select count(*)::int from jobs where project_id=$1) jobs,
          (select count(*)::int from product_profile_versions where product_id=$2) profiles`, [projectId, productId],
      );
      const { rows: sources } = await context.pool.query(
        'select created_by, raw_payload from product_sources where product_id=$1', [productId],
      );
      t.diagnostic(JSON.stringify({ projectId, blockedWrites, putResults, productId, jobId: firstJob.jobId, counts }));
      assert.deepEqual(counts, { products: 1, sources: 1, jobs: 1, profiles: 1 });
      assert.deepEqual(sources, [{ created_by: userId, raw_payload: payload }]);
      assert.deepEqual(putResults, [[200, 'OK'], [200, 'OK']]);
      for (const body of bodies) {
        validateContract('Product', body);
        assert.deepEqual(body, { ...product, updatedAt: body.updatedAt });
      }
    });
  }

  it('PI-14 same-Job retry preserves an approved Profile and commits one new version', async t => {
    const { userId, projectId } = await createOwnerProject(730);
    const fake = new FakeProductIntelligenceProvider();
    const failure = new FakeProductIntelligenceProvider('provider-error');
    let failNext = false;
    const service = new ProductProfileApplicationService(repository, new PostgresProductProfileRepository(context.db), {
      descriptor: fake.descriptor,
      analyze(input) {
        if (!failNext) return fake.analyze(input);
        failNext = false;
        return failure.analyze(input);
      },
    });
    const app = buildFastifyApp(service, new Map([['product-owner', userId]]), false);
    t.after(() => app.close());
    const product = await service.putProduct(userId, projectId, manualProduct);
    await service.startGeneration(userId, product.id, 'approved-pi-14', {});
    assert.equal(await service.processNext(), true);
    const original = (await service.getState(userId, projectId)).profile!;
    const approved = await service.confirmProfile(userId, original.id);
    const job = await service.startGeneration(userId, product.id, 'retry-pi-14', {});
    failNext = true;
    assert.equal(await service.processNext(), true);
    const headers = { authorization: 'Bearer product-owner' };
    const failed = (await app.inject({ url: job.statusUrl, headers })).json<Dto['Job']>();
    assert.equal(failed.state, 'FAILED_RETRYABLE');
    assert.equal(failed.error?.retryable, true);
    assert.doesNotMatch(JSON.stringify(failed), /Simulated provider failure/);
    assert.deepEqual(await service.getProfile(userId, approved.id), approved);
    const versions = async () => (await context.pool.query(
      'select id, status from product_profile_versions where product_id=$1 order by version_no', [product.id],
    )).rows;
    assert.deepEqual(await versions(), [{ id: approved.id, status: 'approved' }]);
    const retry = await app.inject({ method: 'POST', url: job.statusUrl + '/retry', headers });
    assert.equal(retry.statusCode, 200);
    assert.equal(retry.json().id, job.jobId);
    assert.equal(await service.processNext(), true);
    const done = (await app.inject({ url: job.statusUrl, headers })).json<Dto['Job']>();
    assert.equal(done.state, 'SUCCEEDED');
    assert.equal(done.attempt, 2);
    assert.equal(done.result?.version, 2);
    assert.deepEqual(await service.getProfile(userId, approved.id), approved);
    assert.deepEqual(await versions(), [{ id: approved.id, status: 'approved' }, { id: done.result?.id, status: 'draft' }]);
    const runs = await context.pool.query('select status from ai_runs where job_id=$1 order by created_at', [job.jobId]);
    assert.deepEqual(runs.rows, [{ status: 'failed' }, { status: 'succeeded' }]);
  });

  it('validates declared vector dimensions and creates no premature ANN index', async () => {
    const patternId = id(180);
    await context.pool.query('insert into patterns (id, summary, created_at) values ($1,$2,now())', [patternId, 'Skincare hook']);
    await context.pool.query(
      'insert into pattern_embeddings (id, pattern_id, embedding, embedding_model, embedding_dim, created_at) values ($1,$2,$3::vector,$4,2,now())',
      [id(181), patternId, '[0.1,0.2]', 'test-embedding'],
    );
    await assert.rejects(
      context.pool.query(
        'insert into pattern_embeddings (id, pattern_id, embedding, embedding_model, embedding_dim, created_at) values ($1,$2,$3::vector,$4,3,now())',
        [id(182), patternId, '[0.1,0.2]', 'test-embedding'],
      ),
      (error: { code?: string }) => error.code === '23514',
    );
    const ann = await context.pool.query(
      "select 1 from pg_indexes where schemaname='public' and (indexdef ilike '%hnsw%' or indexdef ilike '%ivfflat%')",
    );
    assert.equal(ann.rowCount, 0);
  });

  it('persists the complete Creative Setup workflow, versioning, prerequisite check, confirmation and refresh recovery on PostgreSQL', async () => {
    const { userId, projectId } = await createOwnerProject(300);
    const productRepository = new PostgresProductProfileRepository(context.db);
    const profileService = new ProductProfileApplicationService(repository, productRepository, new FakeProductIntelligenceProvider());
    const creativeRepo = new PostgresCreativeSetupRepository(context.db);
    const creativeService = new CreativeSetupApplicationService(repository, creativeRepo);

    const setupInput: CreativeSetupInputRecord = {
      platform: 'TikTok',
      objective: 'Chuyển đổi',
      durationSeconds: 30,
      aspectRatio: '9:16',
      language: 'vi',
      tone: 'Chuyên nghiệp',
      cta: 'Mua ngay nhận ưu đãi',
      creativeConstraints: ['Xuất hiện sản phẩm trong 3s đầu'],
      claimSafetyConstraints: ['Không cam kết 100%'],
      notes: 'Tập trung da nhạy cảm',
    };

    // 1. Trying to save setup before profile exists/approved fails with 409 PROFILE_NOT_CONFIRMED
    await assert.rejects(
      creativeService.saveSetup(userId, projectId, setupInput),
      (err: unknown) => err instanceof AppError && err.status === 409 && err.code === 'PROFILE_NOT_CONFIRMED',
    );

    // 2. Put product and generate/confirm profile
    const product = await profileService.putProduct(userId, projectId, {
      name: 'Nuvia Moisturizer', brand: 'Nuvia', category: 'Skincare', description: 'Moisturizer brief.',
      benefits: ['Hydration'], ingredients: ['Water'], claims: ['Safe'],
    });
    await profileService.startGeneration(userId, product.id, 'profile-300', {});
    await profileService.processNext();
    const profileState = await profileService.getState(userId, projectId);
    await profileService.confirmProfile(userId, profileState.profile!.id);

    // 3. Now profile is confirmed -> Creative Setup save succeeds as draft v1
    const v1 = await creativeService.saveSetup(userId, projectId, setupInput);
    assert.equal(v1.version, 1);
    assert.equal(v1.status, 'draft');

    let setupState = await creativeService.getState(userId, projectId);
    assert.equal(setupState.creativeAngleReady, false);
    assert.equal(setupState.setup?.id, v1.id);

    // 4. Confirm v1 -> status approved, project status becomes SETUP_READY, stage 3
    const v1Confirmed = await creativeService.confirmSetup(userId, v1.id);
    assert.equal(v1Confirmed.status, 'approved');

    setupState = await creativeService.getState(userId, projectId);
    assert.equal(setupState.creativeAngleReady, true);
    assert.equal(setupState.setup?.status, 'approved');

    const projectRow = await repository.findOwnedProject(projectId, userId);
    assert.equal(projectRow?.status, 'SETUP_READY');
    assert.equal(projectRow?.currentStage, '3');

    // 5. Subsequent edit creates v2 draft, leaving v1 immutable in PostgreSQL
    const v2 = await creativeService.saveSetup(userId, projectId, { ...setupInput, tone: 'Luxury' });
    assert.equal(v2.version, 2);
    assert.equal(v2.status, 'draft');
    assert.equal(v2.tone, 'Luxury');

    const historicalV1 = await creativeService.getSetup(userId, v1.id);
    assert.equal(historicalV1.version, 1);
    assert.equal(historicalV1.status, 'approved');
    assert.equal(historicalV1.tone, 'Chuyên nghiệp');

    // 6. Confirm v2 -> v1 becomes superseded, v2 becomes approved
    const v2Confirmed = await creativeService.confirmSetup(userId, v2.id);
    assert.equal(v2Confirmed.status, 'approved');

    const historicalV1After = await creativeService.getSetup(userId, v1.id);
    assert.equal(historicalV1After.status, 'superseded');

    // 7. Verify directly in PostgreSQL table creative_setup_versions
    const dbRows = await context.pool.query(
      `select version_no, status, platform, tone from creative_setup_versions where project_id=$1 order by version_no asc`,
      [projectId],
    );
    assert.equal(dbRows.rowCount, 2);
    assert.deepEqual(dbRows.rows, [
      { version_no: 1, status: 'superseded', platform: 'TikTok', tone: 'Chuyên nghiệp' },
      { version_no: 2, status: 'approved', platform: 'TikTok', tone: 'Luxury' },
    ]);

    // 8. Historical superseded versions cannot be promoted back into the active approved slot
    await assert.rejects(
      creativeService.confirmSetup(userId, v1.id),
      (err: unknown) => err instanceof AppError && err.status === 409 && err.code === 'SETUP_NOT_CONFIRMABLE',
    );

    // 9. Ownership remains authoritative for setup IDs as well as project IDs
    const { userId: otherUserId } = await createOwnerProject(400);
    await assert.rejects(
      creativeService.getSetup(otherUserId, v2.id),
      (err: unknown) => err instanceof AppError && err.status === 404 && err.code === 'NOT_FOUND',
    );
    await assert.rejects(
      creativeService.confirmSetup(otherUserId, v2.id),
      (err: unknown) => err instanceof AppError && err.status === 404 && err.code === 'NOT_FOUND',
    );

    // 10. Project serialization prevents duplicate version allocation under concurrent saves
    const concurrent = await Promise.all([
      creativeService.saveSetup(userId, projectId, { ...setupInput, tone: 'Clinical' }),
      creativeService.saveSetup(userId, projectId, { ...setupInput, tone: 'Tối giản' }),
    ]);
    assert.deepEqual(concurrent.map((setup) => setup.version), [3, 3]);
    const latestRows = await context.pool.query(
      `select version_no, status, tone from creative_setup_versions where project_id=$1 and version_no=3`,
      [projectId],
    );
    assert.equal(latestRows.rowCount, 1);
    assert.equal(latestRows.rows[0].status, 'draft');
    assert.ok(['Clinical', 'Tối giản'].includes(latestRows.rows[0].tone));
  });

  async function angleFixture(offset: number, behavior: 'valid' | 'invalid-output' | 'provider-error' = 'valid') {
    const { userId, projectId } = await createOwnerProject(offset);
    const profiles = new ProductProfileApplicationService(repository, new PostgresProductProfileRepository(context.db), new FakeProductIntelligenceProvider());
    const setups = new CreativeSetupApplicationService(repository, new PostgresCreativeSetupRepository(context.db));
    const repo = new PostgresCreativeAngleRepository(context.db);
    const provider = new FakeCreativeAngleProvider(behavior);
    const angles = new CreativeAngleApplicationService(repo, provider);
    const product = await profiles.putProduct(userId, projectId, { name: 'Nuvia Barrier Cream', brand: 'Nuvia', category: 'Skincare',
      description: 'Thông tin do người dùng cung cấp', benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'] });
    await profiles.startGeneration(userId, product.id, `profile-${offset}`, {});
    await profiles.processNext();
    const profile = (await profiles.getState(userId, projectId)).profile!;
    await profiles.confirmProfile(userId, profile.id);
    const setupInput: CreativeSetupInputRecord = { platform: 'Meta Reels', objective: 'Nhận biết', durationSeconds: 28,
      aspectRatio: '1:1', language: 'vi', tone: 'Tự nhiên', claimSafetyConstraints: ['Không suy diễn hiệu quả'] };
    const setup = await setups.saveSetup(userId, projectId, setupInput);
    await setups.confirmSetup(userId, setup.id);
    return { userId, projectId, repo, provider, angles, profiles, setups, setupInput, product };
  }

  it('CS-03/04/06/08 Setup validates required fields and boundaries, denies foreign writes and preserves approval', async t => {
    const owner = await angleFixture(740);
    const other = await angleFixture(750);
    const app = buildFastifyApp({ productProfile: owner.profiles, creativeSetup: owner.setups },
      new Map([['setup-owner', owner.userId], ['setup-other', other.userId]]), false);
    t.after(() => app.close());
    const url = `/api/v1/projects/${owner.projectId}/creative-setup`;
    const headers = { authorization: 'Bearer setup-owner' };
    const foreign = { authorization: 'Bearer setup-other' };
    const before = (await app.inject({ url, headers })).json<Dto['CreativeSetupState']>();
    const otherBefore = await other.setups.getState(other.userId, other.projectId);
    const invalid: object[] = [
      { ...owner.setupInput, platform: 'Unsupported' }, { ...owner.setupInput, objective: 'Unsupported' },
      { ...owner.setupInput, aspectRatio: '2:1' }, { ...owner.setupInput, durationSeconds: 4 },
      { ...owner.setupInput, durationSeconds: 301 }, { ...owner.setupInput, notes: 'x'.repeat(2001) },
      { ...owner.setupInput, unknown: "'); DROP TABLE creative_setup_versions; --" },
    ];
    for (const key of ['platform', 'objective', 'durationSeconds', 'aspectRatio', 'language', 'tone'] as const) {
      const missing: Partial<CreativeSetupInputRecord> = { ...owner.setupInput };
      delete missing[key];
      invalid.push(missing);
    }
    for (const payload of invalid) {
      const response = await app.inject({ method: 'PUT', url, headers, payload });
      assert.equal(response.statusCode, 422);
      assert.equal(response.json().code, 'VALIDATION_ERROR');
      validateContract('Error', response.json());
      assert.doesNotMatch(response.body, /DROP TABLE|node_modules|SELECT \*/);
    }
    const denied = await app.inject({ method: 'PUT', url, headers: foreign, payload: {
      ...owner.setupInput, notes: '<script>alert(1)</script>',
    } });
    assert.equal(denied.statusCode, 404);
    validateContract('Error', denied.json());
    assert.doesNotMatch(denied.body, /alert\(1\)|node_modules/);
    assert.equal((await app.inject({ url, headers: foreign })).statusCode, 404);
    assert.deepEqual((await app.inject({ url, headers })).json(), before);
    const notes = "'; SELECT 1; --".padEnd(2000, 'x');
    const edited = await app.inject({ method: 'PUT', url, headers, payload: { ...owner.setupInput, notes } });
    assert.equal(edited.statusCode, 200);
    const draft = edited.json<Dto['CreativeSetup']>();
    assert.equal(draft.notes, notes);
    assert.notEqual(draft.id, before.setup?.id);
    assert.equal(draft.version, (before.setup?.version ?? 0) + 1);
    assert.equal(draft.status, 'draft');
    assert.deepEqual((await app.inject({ url, headers })).json<Dto['CreativeSetupState']>().setup, draft);
    assert.deepEqual(await owner.setups.getSetup(owner.userId, before.setup!.id), before.setup);
    assert.deepEqual(await other.setups.getState(other.userId, other.projectId), otherBefore);
  });

  it('CA-02/04/09/14 Creative Angle HTTP/DB validates prerequisites, ownership, schema and ONE selection', async () => {
    const f = await angleFixture(500);
    const app = buildFastifyApp({ productProfile: f.profiles, creativeSetup: f.setups, creativeAngle: f.angles },
      new Map([['angle-owner', f.userId], ['other-owner', id(400)]]), false);
    const headers = { authorization: 'Bearer angle-owner' };
    try {
      const { userId, projectId } = await createOwnerProject(510);
      await assert.rejects(f.angles.generate(userId, projectId, 'no-profile', {}), (e: unknown) => e instanceof AppError && e.code === 'PROFILE_NOT_CONFIRMED');
      const path = `/api/v1/projects/${f.projectId}/creative-angles`;
      const draft = await f.setups.saveSetup(f.userId, f.projectId, { ...f.setupInput, tone: 'Draft tone' });
      const rejected = await app.inject({ method: 'POST', url: path + '/generate',
        headers: { ...headers, 'idempotency-key': 'draft-setup' }, payload: {} });
      assert.equal(rejected.statusCode, 409);
      assert.equal(rejected.json().code, 'CREATIVE_SETUP_NOT_CONFIRMED');
      const malformed = await app.inject({ method: 'POST', url: path + '/generate',
        headers: { ...headers, 'idempotency-key': 'malformed' }, payload: { unexpected: true } });
      assert.equal(malformed.statusCode, 422);
      const rejectedJobs = await context.pool.query("select id from jobs where project_id=$1 and job_type='CREATIVE_ANGLE'", [f.projectId]);
      assert.equal(rejectedJobs.rowCount, 0);
      await f.setups.confirmSetup(f.userId, draft.id);
      assert.equal((await app.inject({ method: 'GET', url: path })).statusCode, 401);
      assert.equal((await app.inject({ method: 'GET', url: path, headers: { authorization: 'Bearer other-owner' } })).statusCode, 404);
      const accepted = await app.inject({ method: 'POST', url: path + '/generate', headers: { ...headers, 'idempotency-key': 'first' }, payload: {} });
      assert.equal(accepted.statusCode, 202);
      const jobId = accepted.json().jobId;
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers })).json().state, 'QUEUED');
      await f.angles.processNext();
      const state = (await app.inject({ method: 'GET', url: path, headers })).json();
      validateContract('CreativeAngleState', state);
      assert.equal(state.candidates.length, 3);
      assert.equal(state.controlScriptReady, false);
      assert.equal(state.setup.platform, 'Meta Reels'); // Confirmed values override default TikTok/9:16/15s.
      assert.equal(state.setup.durationSeconds, 28);
      assert.equal(state.setup.aspectRatio, '1:1');
      assert.ok(state.candidates.every((a: { profileId: string; setupId: string; generationId: string }) =>
        a.profileId === state.profile.id && a.setupId === state.setup.id && a.generationId === jobId));
      const chosenId = state.candidates[1].id;
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/creative-angles/${chosenId}/confirm`, headers: { authorization: 'Bearer other-owner' } })).statusCode, 404);
      const multi = await app.inject({ method: 'POST', url: `/api/v1/creative-angles/${chosenId}/confirm`, headers,
        payload: { angleIds: [state.candidates[0].id, chosenId] } });
      assert.equal(multi.statusCode, 422);
      assert.deepEqual((await app.inject({ url: path, headers })).json(), state);
      const confirmed = await app.inject({ method: 'POST', url: `/api/v1/creative-angles/${chosenId}/confirm`, headers });
      assert.equal(confirmed.json().status, 'selected');
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/creative-angles/${chosenId}/confirm`, headers })).json().confirmedAt, confirmed.json().confirmedAt);
      const reloaded = await new PostgresCreativeAngleRepository(context.db).getState(f.projectId, f.userId);
      assert.deepEqual(reloaded.candidates.map(a => a.id), state.candidates.map((a: { id: string }) => a.id));
      assert.equal(reloaded.candidates.filter(a => a.status === 'selected').length, 1);
      assert.equal(reloaded.controlScriptReady, true);
      const project = await repository.findOwnedProject(f.projectId, f.userId);
      assert.equal(project?.status, 'ANGLE_SELECTED');
      const runs = await context.pool.query('select input_snapshot, output_snapshot, config, status from ai_runs where job_id=$1', [jobId]);
      assert.equal(runs.rows[0].status, 'succeeded');
      assert.equal(runs.rows[0].input_snapshot.profile.id, state.profile.id);
      assert.equal(runs.rows[0].output_snapshot.candidates.length, 3);
      assert.equal(runs.rows[0].config.simulated, true);
      const scripts = await context.pool.query('select count(*)::int n from scripts where project_id=$1', [f.projectId]);
      assert.equal(scripts.rows[0].n, 0);
    } finally { await app.close(); }
  });

  it('CA-08/09/12 Creative Angle serializes duplicate generation, competing confirmations and regeneration', async () => {
    const f = await angleFixture(520);
    const requests = await Promise.all([f.angles.generate(f.userId, f.projectId, 'double-a', {}), f.angles.generate(f.userId, f.projectId, 'double-a', {})]);
    assert.equal(requests[0].jobId, requests[1].jobId);
    await assert.rejects(f.angles.generate(f.userId, f.projectId, 'double-b', {}), (e: unknown) => e instanceof AppError && e.code === 'ANGLE_GENERATION_ACTIVE');
    assert.equal((await f.angles.generate(f.userId, f.projectId, 'double-a', {})).jobId, requests[0].jobId);
    await f.angles.processNext();
    const first = await f.angles.getState(f.userId, f.projectId);
    const created = await context.pool.query(
      `select (select count(*)::int from jobs where project_id=$1 and job_type='CREATIVE_ANGLE') jobs,
        (select count(*)::int from creative_angles where project_id=$1) candidates`, [f.projectId],
    );
    assert.deepEqual(created.rows[0], { jobs: 1, candidates: 3 });
    const results = await Promise.allSettled([f.angles.confirm(f.userId, first.candidates[0].id), f.angles.confirm(f.userId, first.candidates[1].id)]);
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    const old = (await f.angles.getState(f.userId, f.projectId)).candidates.find(a => a.status === 'selected')!;
    const race = await Promise.allSettled([f.angles.generate(f.userId, f.projectId, 'second', {}), f.angles.confirm(f.userId, old.id)]);
    assert.equal(race[0].status, 'fulfilled');
    await assert.rejects(f.angles.confirm(f.userId, old.id), (e: unknown) => e instanceof AppError && e.code === 'ANGLE_NOT_CONFIRMABLE');
    const running = await f.angles.getState(f.userId, f.projectId);
    assert.equal(running.controlScriptReady, false);
    assert.equal(running.history[0].confirmedAt, old.confirmedAt);
    await f.angles.processNext();
    const second = await f.angles.getState(f.userId, f.projectId);
    assert.equal(second.candidates[0].batch, 2);
    await f.angles.confirm(f.userId, second.candidates[2].id);
    const final = await f.angles.getState(f.userId, f.projectId);
    assert.equal(final.history[0].id, old.id);
    assert.equal(final.history[0].status, 'selected');
    assert.equal(final.controlScriptReady, true);
    const count = await context.pool.query('select count(*)::int n from creative_angles where project_id=$1', [f.projectId]);
    assert.equal(count.rows[0].n, 6);
  });

  it('Creative Angle rejects stale setup/profile context at confirmation and completion without persisting artifacts', async () => {
    const f = await angleFixture(540);
    const pending = await f.angles.generate(f.userId, f.projectId, 'stale-run', {});
    const job = (await f.repo.claim())!;
    const runId = await f.repo.beginRun(job, f.provider.descriptor);
    const output = await executeValidatedCreativeAngles(f.provider, job.input);
    const newSetup = await f.setups.saveSetup(f.userId, f.projectId, { ...f.setupInput, tone: 'Tối giản' });
    await assert.rejects(f.angles.getState(f.userId, f.projectId), (e: unknown) => e instanceof AppError && e.code === 'CREATIVE_SETUP_NOT_CONFIRMED');
    await f.setups.confirmSetup(f.userId, newSetup.id);
    await assert.rejects(f.repo.complete(job, runId, output, 1));
    await f.repo.fail(job, runId, 'ANGLE_CONTEXT_STALE', false, 1);
    const state = await f.angles.getState(f.userId, f.projectId);
    assert.equal(state.candidates.length, 0);
    assert.equal(state.job?.id, pending.jobId);
    assert.equal(state.contextCurrent, false);
    await f.angles.generate(f.userId, f.projectId, 'current-context', {});
    await f.angles.processNext();
    const generated = await f.angles.getState(f.userId, f.projectId);
    const newerSetup = await f.setups.saveSetup(f.userId, f.projectId, { ...f.setupInput, durationSeconds: 20 });
    await f.setups.confirmSetup(f.userId, newerSetup.id);
    await assert.rejects(f.angles.confirm(f.userId, generated.candidates[0].id), (e: unknown) => e instanceof AppError && e.code === 'ANGLE_CONTEXT_STALE');
    await f.profiles.startGeneration(f.userId, f.product.id, 'new-profile', {});
    await f.profiles.processNext();
    await assert.rejects(f.angles.generate(f.userId, f.projectId, 'profile-draft', {}), (e: unknown) => e instanceof AppError && e.code === 'PROFILE_NOT_CONFIRMED');
    const profile = (await f.profiles.getState(f.userId, f.projectId)).profile!;
    await f.profiles.confirmProfile(f.userId, profile.id);
    assert.equal((await f.angles.getState(f.userId, f.projectId)).controlScriptReady, false);
  });

  it('CA-04 Creative Angle invalid output fails finally and atomically creates no candidates', async () => {
    const f = await angleFixture(560, 'invalid-output');
    const accepted = await f.angles.generate(f.userId, f.projectId, 'invalid', {});
    await f.angles.processNext();
    const state = await f.angles.getState(f.userId, f.projectId);
    assert.equal(state.job?.state, 'FAILED_FINAL');
    assert.equal(state.job?.error?.code, 'AI_SCHEMA_INVALID');
    assert.equal(state.candidates.length, 0);
    assert.equal((await context.pool.query('select id from creative_angles where project_id=$1', [f.projectId])).rowCount, 0);
    const runs = await context.pool.query('select status, error_code, output_snapshot from ai_runs where job_id=$1', [accepted.jobId]);
    assert.equal(runs.rows[0].status, 'failed');
    assert.equal(runs.rows[0].output_snapshot, null);
  });

  it('CA-03 Creative Angle interruption and retry reuse identity and failed attempts never publish candidates', async () => {
    const f = await angleFixture(580);
    const accepted = await f.angles.generate(f.userId, f.projectId, 'interrupted', {});
    const job = (await f.repo.claim())!;
    await f.repo.beginRun(job, f.provider.descriptor);
    assert.equal(await f.angles.recoverInterruptedJobs(), 1);
    assert.equal((await f.angles.getJob(f.userId, accepted.jobId)).state, 'FAILED_RETRYABLE');
    const interruptedRuns = await context.pool.query('select status, error_code from ai_runs where job_id=$1', [accepted.jobId]);
    assert.equal(interruptedRuns.rows[0].error_code, 'WORKER_INTERRUPTED');
    const retries = await Promise.all([f.angles.retryJob(f.userId, accepted.jobId), f.angles.retryJob(f.userId, accepted.jobId)]);
    assert.ok(retries.every(j => j.id === accepted.jobId));
    await f.angles.processNext();
    assert.equal((await f.angles.getState(f.userId, f.projectId)).candidates.length, 3);
    const failed = new CreativeAngleApplicationService(f.repo, new FakeCreativeAngleProvider('provider-error'));
    const errorJob = await failed.generate(f.userId, f.projectId, 'provider-error', {});
    for (let attempt = 1; attempt <= 3; attempt++) {
      await failed.processNext();
      const state = await failed.getJob(f.userId, errorJob.jobId);
      assert.equal(state.attempt, attempt);
      assert.equal(state.state, attempt === 3 ? 'FAILED_FINAL' : 'FAILED_RETRYABLE');
      const artifacts = await context.pool.query(
        'select a.id from creative_angles a join ai_runs r on r.id=a.ai_run_id where r.job_id=$1', [errorJob.jobId],
      );
      assert.equal(artifacts.rowCount, 0);
      if (attempt < 3) await failed.retryJob(f.userId, errorJob.jobId);
    }
    await assert.rejects(failed.retryJob(f.userId, errorJob.jobId), (e: unknown) => e instanceof AppError && e.code === 'JOB_NOT_RETRYABLE');
    const cancelled = await f.angles.generate(f.userId, f.projectId, 'cancelled', {});
    assert.equal((await f.angles.cancelJob(f.userId, cancelled.jobId)).state, 'CANCELLED');
    assert.equal((await f.angles.cancelJob(f.userId, cancelled.jobId)).state, 'CANCELLED');
    assert.equal(await f.angles.processNext(), false);
  });

  it('BA-TC-003/006/009: concrete composition bootstraps owned PostgreSQL, serves HTTP, dispatches and closes', async () => {
    // Only the container-owned URI; no process.env/.env database or paid provider.
    const token = 'owned-bootstrap-test-token-24-chars';
    let runtimeDatabase: DatabaseContext | undefined;
    let http: ReturnType<typeof buildFastifyApp> | undefined;
    const beforeSignals = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    const dependencies: BootstrapDependencies = {
      createDatabase: (env, onError) => { runtimeDatabase = createDatabaseContext(databaseConfig(env), onError); return runtimeDatabase; },
      createFoundation: createFoundationRepository,
      compose: composeBackend,
      createServer: (services, identities) => {
        http = buildFastifyApp(services, identities, false);
        const app = http;
        return { log: app.log, close: () => app.close(),
          listen: options => app.listen({ ...options, port: 0 }) }; // OS-owned loopback port for isolation.
      },
      schedule: intervalScheduler,
      signals: process,
    };
    const runtime = await startBackend({ dependencies, env: {
      AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token, DATABASE_URL: container.getConnectionUri(),
      RECUT_AI_PROVIDER: 'fake', DATABASE_POOL_MAX: '2',
    } });
    try {
      assert.ok(http!.server.listening);
      const headers = { authorization: `Bearer ${token}`, 'idempotency-key': 'architecture-bootstrap' };
      const created = await http!.inject({ method: 'POST', url: '/api/v1/projects', headers,
        payload: { name: 'Architecture Serum' } });
      assert.equal(created.statusCode, 201, created.body);
      const replay = await http!.inject({ method: 'POST', url: '/api/v1/projects', headers,
        payload: { name: 'Architecture Serum' } });
      assert.deepEqual(replay.json(), created.json());
      const projectId = created.json().id;
      const product = await http!.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product`, headers,
        payload: { name: 'Lumina Serum', brand: 'Lumina', category: 'Skincare', description: 'Owner-supplied serum brief',
          benefits: ['Hydration'], ingredients: [], claims: [] } });
      assert.equal(product.statusCode, 200, product.body);
      const accepted = await http!.inject({ method: 'POST', url: `/api/v1/products/${product.json().id}/product-profile-jobs`,
        headers, payload: {} });
      assert.equal(accepted.statusCode, 202, accepted.body);
      assert.equal(accepted.json().simulated, true);
      let job;
      const deadline = Date.now() + 10_000;
      do {
        const response = await http!.inject({ method: 'GET', url: accepted.json().statusUrl, headers });
        assert.equal(response.statusCode, 200, response.body);
        job = response.json();
        if (job.state === 'SUCCEEDED') break;
        assert.ok(['QUEUED', 'RUNNING'].includes(job.state), 'Unexpected worker terminal state');
        await pollDelay(25);
      } while (Date.now() < deadline);
      assert.equal(job.state, 'SUCCEEDED');
      assert.equal(job.attempt, 1);
      assert.equal(job.result.kind, 'PRODUCT_PROFILE');
      const profile = await http!.inject({ method: 'GET', url: `/api/v1/product-profiles/${job.result.id}`, headers });
      assert.equal(profile.statusCode, 200);
      assert.equal(profile.json().projectId, projectId);
      assert.equal(profile.json().version, 1);
      assert.equal(profile.json().provenance.simulated, true);
    } finally { await Promise.all([runtime.close(), runtime.close()]); }
    assert.equal(http!.server.listening, false);
    assert.equal(runtimeDatabase!.pool.totalCount, 0);
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], beforeSignals);
  });
});
