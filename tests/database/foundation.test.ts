import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { DatabaseContext } from '../../server/src/shared/database/client';
import { createDatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PersistenceConflictError } from '../../server/src/modules/foundation/repository';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from '../../server/src/shared/persistence/postgresProductProfileRepository';
import { ProductProfileApplicationService } from '../../server/src/workflows/generate-product-profile/service';
import { FakeProductIntelligenceProvider } from '../../server/src/integrations/ai/product-intelligence';

// The suite owns and explicitly stops its container in `after`; avoid a privileged Docker-socket reaper dependency.
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
let container: StartedPostgreSqlContainer;
let context: DatabaseContext;
let repository: PostgresFoundationRepository;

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
    context = createDatabaseContext({
      connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5_000, statementTimeoutMs: 10_000,
    });
    await migrateDatabase(context);
    repository = new PostgresFoundationRepository(context.db);
  });

  after(async () => {
    await context?.close();
    await container?.stop();
  });

  it('applies all migrations to PostgreSQL 18 with exactly 23 business tables and pgvector', async () => {
    const version = await context.pool.query<{ version: string }>('select version()');
    assert.match(version.rows[0]!.version, /PostgreSQL 18/);
    const tables = await context.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE'",
    );
    assert.equal(tables.rowCount, 23);
    const extension = await context.pool.query("select 1 from pg_extension where extname='vector'");
    assert.equal(extension.rowCount, 1);
    const migrations = await context.pool.query('select count(*)::int as count from drizzle.__drizzle_migrations');
    assert.equal(migrations.rows[0].count, 6);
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
});
