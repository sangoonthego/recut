import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, type TestContext } from 'node:test';
import { setTimeout as pollDelay } from 'node:timers/promises';
import type { PoolClient } from 'pg';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { components } from '../../contracts/generated/public';
import { validateContract } from '../../contracts/runtime';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { FakeProductIntelligenceProvider, type ProductIntelligenceProvider } from '../../server/src/integrations/ai/product-intelligence';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from '../../server/src/shared/persistence/postgresProductProfileRepository';
import { ProductProfileApplicationService, productIntelligenceInput } from '../../server/src/workflows/generate-product-profile/service';

// This suite owns its container and awaits actors/workers before stopping it.
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
type Dto = components['schemas'];
type DbRow = Record<string, unknown>;
interface JobRow extends DbRow {
  id: string; project_id: string; status: Dto['Job']['state']; stage: string | null;
  attempt: number; max_attempts: number; payload: DbRow; result: DbRow | null;
  error_code: string | null; error_message: string | null;
  created_at: string; updated_at: string; started_at: string | null; completed_at: string | null;
}
interface Snapshot {
  jobs: JobRow[]; runs: DbRow[]; profiles: DbRow[]; projects: DbRow[]; products: DbRow[]; sources: DbRow[];
}
interface Response { statusCode: number; body: string; json<T>(): T }
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ownerA = id(1);
const ownerB = id(2);
const authA = { authorization: 'Bearer token-user-a' };
const authB = { authorization: 'Bearer token-user-b' };
const input: Dto['ProductInput'] = {
  name: 'Nuvia Cream', brand: 'Nuvia', category: 'Skincare', productType: 'Cream',
  description: 'A user-provided barrier cream brief.', benefits: ['Barrier support'],
  ingredients: ['Ceramide NP'], claims: ['Fragrance free'], targetAudience: 'Sensitive skin',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

async function bounded<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Timeout: ${label}`)), 8_000);
    })]);
  } finally { clearTimeout(timer); }
}

function expectJob(response: Response, jobId: string, state: Dto['Job']['state'], attempt: number) {
  assert.equal(response.statusCode, 200, response.body);
  const job = response.json<Dto['Job']>();
  validateContract('Job', job);
  assert.equal(job.id, jobId);
  assert.equal(job.state, state);
  assert.equal(job.attempt, attempt);
  if (!['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(state)) assert.equal(Object.hasOwn(job, 'error'), false);
  if (state !== 'SUCCEEDED') assert.equal(Object.hasOwn(job, 'result'), false);
  if (state === 'RUNNING') assert.equal(job.stage, 'ANALYZING');
  return job;
}

function expectError(response: Response, status: number, code: string) {
  assert.equal(response.statusCode, status, response.body);
  const error = response.json<Dto['Error']>();
  validateContract('Error', error);
  assert.equal(error.code, code);
  assert.deepEqual(error.details, {});
  assert.match(error.requestId, /^[a-zA-Z0-9_-]{1,100}$/);
  assert.doesNotMatch(response.body, /schemaPath|instancePath|stack|select\s|postgres|provider timeout/i);
  if (status === 409) assert.equal(error.retryable, false);
}

function jobRow(snapshot: Snapshot, jobId: string) {
  const row = snapshot.jobs.find(row => row.id === jobId);
  assert.ok(row, `Target Job ${jobId} must exist`);
  return row;
}

function onlyJobFieldsChanged(before: Snapshot, after: Snapshot, jobId: string, fields: string[]) {
  const expected = structuredClone(before);
  const oldRow = jobRow(expected, jobId);
  const newRow = jobRow(after, jobId);
  for (const field of fields) oldRow[field] = newRow[field];
  assert.deepEqual(after, expected, 'Only authorized target Job fields may change; history/input/artifacts must remain intact');
}

describe('Job Regression — owned PostgreSQL / real service and HTTP', { concurrency: false, timeout: 120_000 }, () => {
  let container: StartedPostgreSqlContainer;
  let context: DatabaseContext;
  let foundation: PostgresFoundationRepository;
  let repository: PostgresProductProfileRepository;
  let service: ProductProfileApplicationService;
  let app: ReturnType<typeof buildFastifyApp>;
  const providerCalls: string[] = [];
  const fake = new FakeProductIntelligenceProvider();
  const provider: ProductIntelligenceProvider = {
    descriptor: fake.descriptor,
    async analyze(request) { providerCalls.push(request.taskId); return fake.analyze(request); },
  };

  function newContext(poolMax = 1) {
    // Always THIS owned Testcontainer URI; no .env/default/shared URL.
    return createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax,
      idleTimeoutMs: 60_000, statementTimeoutMs: 20_000 });
  }
  function newService(ctx: DatabaseContext, adapter = provider) {
    return new ProductProfileApplicationService(new PostgresFoundationRepository(ctx.db),
      new PostgresProductProfileRepository(ctx.db), adapter);
  }
  function newApp(application: ProductProfileApplicationService) {
    return buildFastifyApp(application, new Map([['token-user-a', ownerA], ['token-user-b', ownerB]]), false);
  }

  before(async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_job_regression_test').withUsername('recut_test').withPassword('recut-test-password').start();
    context = newContext(4);
    await migrateDatabase(context);
    foundation = new PostgresFoundationRepository(context.db);
    repository = new PostgresProductProfileRepository(context.db);
    service = newService(context);
    app = newApp(service);
    await foundation.createUser({ id: ownerA, email: 'user-a@recut.test' });
    await foundation.createUser({ id: ownerB, email: 'user-b@recut.test' });
  });
  beforeEach(async () => {
    assert.ok(container, 'Never reset a database without an owned container');
    const owned = await context.pool.query<{ name: string }>('select current_database() as name');
    assert.equal(owned.rows[0].name, 'recut_job_regression_test');
    // Delete mutable per-test fixtures without cascading TRUNCATE onto immutable ai_* tables.
    await context.pool.query('delete from product_profile_versions; delete from ai_runs; delete from jobs; delete from product_sources; delete from products; delete from projects');
    providerCalls.length = 0;
    const queued = await context.pool.query<{ count: number }>("select count(*)::int as count from jobs where status = 'QUEUED'");
    assert.equal(queued.rows[0].count, 0, 'JRR-TC-003: prior ownership fixtures must not reach the next worker');
  });
  after(async () => {
    try { await app?.close(); } finally {
      try { await context?.close(); } finally { await container?.stop(); }
    }
  });

  async function snapshot(): Promise<Snapshot> {
    // Complete rows and timestamp precision, rather than selected fields or zero-to-zero counts.
    const result = await context.pool.query<{ value: Snapshot }>(`select jsonb_build_object(
      'jobs', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from jobs t),
      'runs', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from ai_runs t),
      'profiles', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from product_profile_versions t),
      'projects', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from projects t),
      'products', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from products t),
      'sources', (select coalesce(jsonb_agg(to_jsonb(t) order by id), '[]') from product_sources t)
    ) as value`);
    return result.rows[0].value;
  }

  async function queuedFixture() {
    const projectId = id(100);
    await foundation.createProject({ id: projectId, ownerUserId: ownerA, idempotencyKey: 'project-fixture', title: 'Regression fixture' });
    const product = await service.putProduct(ownerA, projectId, input);
    const accepted = await service.startGeneration(ownerA, product.id, 'job-fixture', { reason: 'Regression fixture' });
    return { projectId, productId: product.id, jobId: accepted.jobId, product };
  }
  async function failedFixture() {
    const fixture = await queuedFixture();
    const claimed = await repository.claimNextProductProfileJob();
    assert.equal(claimed?.id, fixture.jobId);
    assert.ok(claimed);
    assert.equal(claimed.status, 'RUNNING');
    const request = productIntelligenceInput(fixture.jobId, fixture.product);
    const run = await repository.createProductIntelligenceRun(claimed, request, fake.descriptor);
    await repository.failProductProfileJob(claimed, run.id, 'AI_PROVIDER_ERROR',
      'Product Intelligence provider is temporarily unavailable.', true, 5);
    const seeded = await snapshot();
    const row = jobRow(seeded, fixture.jobId);
    assert.equal(row.status, 'FAILED_RETRYABLE');
    assert.equal(row.attempt, 1);
    assert.equal(row.max_attempts, 3);
    assert.equal(row.error_code, 'AI_PROVIDER_ERROR');
    assert.ok(row.error_message);
    assert.deepEqual(row.payload, { productId: fixture.productId, reason: 'Regression fixture' });
    assert.equal(seeded.runs.length, 1);
    assert.equal(seeded.runs[0].status, 'failed');
    assert.deepEqual(seeded.runs[0].input_snapshot, request);
    validateContract('ProductIntelligenceInput', seeded.runs[0].input_snapshot);
    return fixture;
  }
  async function addFinal(fixture: Awaited<ReturnType<typeof failedFixture>>) {
    const final = await repository.createProductProfileJob({ projectId: fixture.projectId,
      productId: fixture.productId, idempotencyKey: 'final-fixture' });
    const claimed = await repository.claimNextProductProfileJob();
    assert.equal(claimed?.id, final.value.id);
    assert.ok(claimed);
    const run = await repository.createProductIntelligenceRun(claimed, productIntelligenceInput(claimed.id, fixture.product), fake.descriptor);
    await repository.failProductProfileJob(claimed, run.id, 'AI_SCHEMA_INVALID', 'Product Intelligence output was rejected.', false, 5);
    return final.value.id;
  }
  const command = (jobId: string, operation: 'cancel' | 'retry', headers = authA) =>
    app.inject({ method: 'POST', url: `/api/v1/jobs/${jobId}/${operation}`, headers });

  function assertCancelled(before: Snapshot, after: Snapshot, jobId: string) {
    const row = jobRow(after, jobId);
    assert.equal(row.status, 'CANCELLED');
    assert.equal(row.stage, null);
    assert.equal(row.error_code, null);
    assert.equal(row.error_message, null);
    assert.ok(row.completed_at);
    assert.equal(row.updated_at, row.completed_at);
    onlyJobFieldsChanged(before, after, jobId, ['status', 'stage', 'error_code', 'error_message', 'updated_at', 'completed_at']);
  }

  it('JR-TC-001 / JRR-TC-004: failed cancel clears errors and preserves non-empty AI history/input', async () => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 1);
    assertCancelled(before, await snapshot(), jobId);
    assert.deepEqual(providerCalls, []);
  });
  it('JR-TC-002: recover actual cancellation through Job and Profile-state reads without writes', async () => {
    const { jobId, projectId } = await failedFixture();
    expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 1);
    const before = await snapshot();
    expectJob(await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: authA }), jobId, 'CANCELLED', 1);
    const response = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-profile`, headers: authA });
    assert.equal(response.statusCode, 200, response.body);
    const state = response.json<Dto['ProductProfileState']>();
    validateContract('ProductProfileState', state);
    assert.equal(state.job?.id, jobId);
    assert.equal(state.job?.state, 'CANCELLED');
    assert.equal(Object.hasOwn(state.job!, 'error'), false);
    assert.equal(Object.hasOwn(state.job!, 'result'), false);
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-003: queued cancel retains attempt=0 and never calls AI or creates artifacts', async () => {
    const { jobId } = await queuedFixture();
    const before = await snapshot();
    expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 0);
    assertCancelled(before, await snapshot(), jobId);
    assert.deepEqual(providerCalls, []);
  });
  it('JR-TC-004 / JRR-TC-004: CANCELLED replay preserves timestamps and non-empty history', async () => {
    const { jobId } = await failedFixture();
    const first = expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 1);
    const before = await snapshot();
    assert.deepEqual(expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 1), first);
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-005: RUNNING cancel rejects and preserves stage/attempt/history/input', async () => {
    const { jobId } = await failedFixture();
    expectJob(await command(jobId, 'retry'), jobId, 'QUEUED', 1);
    assert.equal((await repository.claimNextProductProfileJob())?.id, jobId);
    const before = await snapshot();
    assert.equal(jobRow(before, jobId).attempt, 2);
    expectError(await command(jobId, 'cancel'), 409, 'JOB_NOT_CANCELLABLE');
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-006 / JRR-TC-004: persisted success ArtifactRef and FAILED_FINAL reject cancellation unchanged', async () => {
    const fixture = await failedFixture();
    expectJob(await command(fixture.jobId, 'retry'), fixture.jobId, 'QUEUED', 1);
    assert.equal(await service.processNext(), true);
    const succeeded = expectJob(await app.inject({ method: 'GET', url: `/api/v1/jobs/${fixture.jobId}`, headers: authA }), fixture.jobId, 'SUCCEEDED', 2);
    const profile = await service.getProfile(ownerA, succeeded.result!.id);
    validateContract('ProductProfile', profile);
    assert.deepEqual(succeeded.result, { kind: 'PRODUCT_PROFILE', id: profile.id, version: profile.version });
    const finalId = await addFinal(fixture);
    const before = await snapshot();
    assert.equal(before.profiles.length, 1);
    assert.equal(before.runs.filter(run => run.status === 'failed').length, 2);
    for (const target of [fixture.jobId, finalId]) expectError(await command(target, 'cancel'), 409, 'JOB_NOT_CANCELLABLE');
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-007 / JRR-TC-003 / JRR-TC-010: foreign/missing/wrong-type guards leave queued fixtures unchanged', async () => {
    const { jobId, projectId, productId } = await failedFixture();
    // Intentionally leave a queued ownership fixture to verify beforeEach isolation.
    const queued = await repository.createProductProfileJob({ projectId, productId, idempotencyKey: 'leftover-queued' });
    await context.pool.query(`insert into jobs (id, project_id, job_type, status, attempt, max_attempts, idempotency_key, payload, created_at, updated_at)
      values ($1,$2,'CREATIVE_ANGLE','QUEUED',0,3,'wrong-type',$3::jsonb,now(),now())`, [id(900), projectId, JSON.stringify({ productId })]);
    const before = await snapshot();
    for (const [target, headers] of [[jobId, authB], [queued.value.id, authB], [id(999), authA], [id(900), authA]] as const) {
      expectError(await app.inject({ method: 'GET', url: `/api/v1/jobs/${target}`, headers }), 404, 'NOT_FOUND');
      for (const operation of ['cancel', 'retry'] as const) expectError(await command(target, operation, headers), 404, 'NOT_FOUND');
    }
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-008 (DB): missing/invalid auth leaves seeded rows unchanged', async () => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    for (const headers of [{}, { authorization: 'Bearer wrong-token' }]) {
      expectError(await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers }), 401, 'UNAUTHORIZED');
      for (const operation of ['cancel', 'retry']) expectError(await app.inject({ method: 'POST', url: `/api/v1/jobs/${jobId}/${operation}`, headers }), 401, 'UNAUTHORIZED');
    }
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-009 / JRR-TC-004: legacy CANCELLED stale errors remain stored through both clean reads', async () => {
    const { jobId, projectId } = await failedFixture();
    expectJob(await command(jobId, 'cancel'), jobId, 'CANCELLED', 1);
    // Explicit legacy corruption fixture, never a fabricated success artifact.
    await context.pool.query("update jobs set error_code='LEGACY_ERR', error_message='Old safe failure' where id=$1", [jobId]);
    const before = await snapshot();
    expectJob(await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: authA }), jobId, 'CANCELLED', 1);
    const response = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-profile`, headers: authA });
    assert.equal(response.statusCode, 200, response.body);
    const state = response.json<Dto['ProductProfileState']>();
    validateContract('ProductProfileState', state);
    assert.equal(state.job?.id, jobId);
    assert.equal(state.job?.state, 'CANCELLED');
    assert.equal(Object.hasOwn(state.job!, 'error'), false);
    assert.deepEqual(await snapshot(), before);
    assert.equal(jobRow(before, jobId).error_code, 'LEGACY_ERR');
    assert.equal(jobRow(before, jobId).error_message, 'Old safe failure');
  });
  it('JR-TC-011 / JRR-TC-004: failed-state GET retains error/retryability without writing history', async () => {
    const fixture = await failedFixture();
    const finalId = await addFinal(fixture);
    const before = await snapshot();
    for (const [target, state, code, retryable] of [[fixture.jobId, 'FAILED_RETRYABLE', 'AI_PROVIDER_ERROR', true],
      [finalId, 'FAILED_FINAL', 'AI_SCHEMA_INVALID', false]] as const) {
      const job = expectJob(await app.inject({ method: 'GET', url: `/api/v1/jobs/${target}`, headers: authA }), target, state, 1);
      assert.equal(job.error?.code, code);
      assert.equal(job.error?.message, jobRow(before, target).error_message);
      assert.equal(job.error?.retryable, retryable);
      assert.equal(Object.hasOwn(job, 'result'), false);
    }
    assert.deepEqual(await snapshot(), before);
  });
  it('JR-TC-012 / JRR-TC-003 / JRR-TC-005: full retry replay QUEUED → RUNNING → SUCCEEDED preserves identity/input/history', async () => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    expectJob(await command(jobId, 'retry'), jobId, 'QUEUED', 1);
    const queued = await snapshot();
    onlyJobFieldsChanged(before, queued, jobId, ['status', 'stage', 'error_code', 'error_message', 'updated_at']);
    assert.equal(jobRow(queued, jobId).error_code, null);
    assert.equal(jobRow(queued, jobId).error_message, null);
    assert.equal(jobRow(queued, jobId).stage, null);
    expectJob(await command(jobId, 'retry'), jobId, 'QUEUED', 1);
    assert.deepEqual(await snapshot(), queued);
    const entered = deferred<string>();
    const release = deferred<void>();
    const paused: ProductIntelligenceProvider = {
      descriptor: fake.descriptor,
      async analyze(request) { entered.resolve(request.taskId); await bounded(release.promise, 'fake provider release'); return provider.analyze(request); },
    };
    const worker = newService(context, paused).processNext();
    void worker.catch(() => {});
    try {
      assert.equal(await bounded(entered.promise, 'exact worker target after claim'), jobId);
      const running = await snapshot();
      assert.equal(jobRow(running, jobId).status, 'RUNNING');
      assert.equal(jobRow(running, jobId).attempt, 2);
      assert.equal(jobRow(running, jobId).max_attempts, 3);
      assert.equal(jobRow(running, jobId).stage, 'ANALYZING');
      assert.equal(jobRow(running, jobId).error_code, null);
      assert.equal(jobRow(running, jobId).error_message, null);
      assert.equal(jobRow(running, jobId).created_at, jobRow(before, jobId).created_at);
      assert.deepEqual(jobRow(running, jobId).payload, jobRow(before, jobId).payload);
      assert.equal(running.runs.length, 2);
      assert.deepEqual(running.runs.find(run => run.id === before.runs[0].id), before.runs[0]);
      const activeRun = running.runs.find(run => run.id !== before.runs[0].id)!;
      assert.equal(activeRun.status, 'running');
      assert.equal(activeRun.job_id, jobId);
      assert.deepEqual(activeRun.input_snapshot, before.runs[0].input_snapshot);
      expectJob(await command(jobId, 'retry'), jobId, 'RUNNING', 2);
      assert.deepEqual(await snapshot(), running);
    } finally { release.resolve(); await worker; }
    const succeeded = await snapshot();
    const row = jobRow(succeeded, jobId);
    assert.equal(row.status, 'SUCCEEDED');
    assert.equal(row.attempt, 2);
    assert.equal(row.max_attempts, 3);
    assert.deepEqual(row.payload, jobRow(before, jobId).payload);
    assert.equal(row.created_at, jobRow(before, jobId).created_at);
    assert.equal(row.error_code, null);
    assert.equal(row.error_message, null);
    assert.equal(succeeded.jobs.length, 1);
    assert.equal(succeeded.profiles.length, 1);
    assert.equal(succeeded.runs.length, 2);
    assert.deepEqual(succeeded.runs.find(run => run.id === before.runs[0].id), before.runs[0]);
    assert.equal(succeeded.runs.filter(run => run.status === 'succeeded').length, 1);
    const result = expectJob(await app.inject({ method: 'GET', url: `/api/v1/jobs/${jobId}`, headers: authA }), jobId, 'SUCCEEDED', 2).result!;
    assert.deepEqual(result, { kind: 'PRODUCT_PROFILE', id: succeeded.profiles[0].id, version: 1 });
    validateContract('ProductProfile', await service.getProfile(ownerA, result.id));
    assert.deepEqual(expectJob(await command(jobId, 'retry'), jobId, 'SUCCEEDED', 2).result, result);
    assert.deepEqual(await snapshot(), succeeded);
    assert.deepEqual(providerCalls, [jobId]);
    assert.equal(await service.processNext(), false);
    assert.deepEqual(await snapshot(), succeeded);
  });
  it('JR-TC-013 / JRR-TC-004 / JRR-TC-010: CANCELLED and FAILED_FINAL retry rejects with no writes', async () => {
    const fixture = await failedFixture();
    expectJob(await command(fixture.jobId, 'cancel'), fixture.jobId, 'CANCELLED', 1);
    const finalId = await addFinal(fixture);
    const before = await snapshot();
    for (const target of [fixture.jobId, finalId]) expectError(await command(target, 'retry'), 409, 'JOB_NOT_RETRYABLE');
    assert.deepEqual(await snapshot(), before);
  });

  interface Actor { context: DatabaseContext; repository: PostgresProductProfileRepository; app: ReturnType<typeof buildFastifyApp>; pid: number }
  interface LockObservation {
    pid: number; wait_event_type: string | null; query: string; blockers: number[];
    locks: { locktype: string; mode: string; granted: boolean; relation: string | null }[];
  }
  async function actor(): Promise<Actor> {
    const ctx = newContext();
    try {
      const result = await ctx.pool.query<{ pid: number }>('select pg_backend_pid() as pid');
      await ctx.pool.query("set lock_timeout = '15s'");
      return { context: ctx, pid: result.rows[0].pid, repository: new PostgresProductProfileRepository(ctx.db), app: newApp(newService(ctx)) };
    } catch (error) { await ctx.close(); throw error; }
  }
  async function observe(pid: number): Promise<LockObservation> {
    const result = await context.pool.query<LockObservation>(`select a.pid, a.wait_event_type, a.query, pg_blocking_pids(a.pid) as blockers,
      (select coalesce(jsonb_agg(jsonb_build_object('locktype', l.locktype, 'mode', l.mode, 'granted', l.granted,
        'relation', l.relation::regclass::text)), '[]') from pg_locks l where l.pid=a.pid) as locks
      from pg_stat_activity a where a.pid=$1`, [pid]);
    assert.ok(result.rows[0], `Actor PID ${pid} must remain connected`);
    return result.rows[0];
  }
  async function waitForLock(t: TestContext, jobId: string, target: Actor, blockerPid: number, updateOnly = false) {
    const deadline = performance.now() + 8_000;
    let seen: LockObservation | undefined;
    while (performance.now() < deadline) {
      seen = await observe(target.pid);
      const phase = updateOnly ? /^update\s/i.test(seen.query) : /for update|^update\s/i.test(seen.query);
      if (seen.wait_event_type === 'Lock' && seen.blockers.includes(blockerPid) && phase
        && seen.locks.some(lock => lock.relation === 'jobs') && seen.locks.some(lock => !lock.granted)) {
        t.diagnostic(JSON.stringify({ jobId, pid: target.pid, blockerPid, blockers: seen.blockers,
          phase: /^update\s/i.test(seen.query) ? 'UPDATE' : 'LOCKING SELECT', locks: seen.locks }));
        return seen;
      }
      // Poll a database condition; delay itself never proves ordering.
      await pollDelay(10);
    }
    throw new Error(`Observed-lock timeout: ${JSON.stringify({ jobId, pid: target.pid, blockerPid, seen })}`);
  }
  async function withActors(t: TestContext, jobId: string, work: (race: {
    first: Actor; second: Actor; coordinator: PoolClient; coordinatorPid: number;
    track<T>(operation: Promise<T>): Promise<T>; release(): Promise<void>;
  }) => Promise<void>) {
    const actors: Actor[] = [];
    const pending: Promise<unknown>[] = [];
    let coordinator: PoolClient | undefined;
    let released = false;
    try {
      actors.push(await actor());
      actors.push(await actor());
      coordinator = await context.pool.connect();
      const coordinatorPid = (await coordinator.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0].pid;
      assert.equal(new Set([coordinatorPid, ...actors.map(actor => actor.pid)]).size, 3);
      await coordinator.query('begin');
      t.diagnostic(JSON.stringify({ jobId, coordinatorPid, firstPid: actors[0].pid, secondPid: actors[1].pid }));
      await work({ first: actors[0], second: actors[1], coordinator, coordinatorPid,
        track<T>(operation: Promise<T>) { pending.push(operation); void operation.catch(() => {}); return operation; },
        async release() { await coordinator!.query('commit'); released = true; },
      });
    } finally {
      // Release before awaiting blocked actors even when observation/assertion fails.
      try { if (coordinator && !released) await coordinator.query('rollback'); } finally {
        coordinator?.release();
        await Promise.allSettled(pending);
        for (const actor of actors) { try { await actor.app.close(); } finally { await actor.context.close(); } }
      }
    }
  }
  const actorCommand = (target: Actor, jobId: string, operation: 'cancel' | 'retry') =>
    target.app.inject({ method: 'POST', url: `/api/v1/jobs/${jobId}/${operation}`, headers: authA });

  it('JRR-TC-006: observed cancel-first retry race must reject stale resurrection on PostgreSQL', async t => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    await withActors(t, jobId, async race => {
      await race.coordinator.query('select id from jobs where id=$1 for update', [jobId]);
      const cancel = race.track(actorCommand(race.first, jobId, 'cancel'));
      await waitForLock(t, jobId, race.first, race.coordinatorPid);
      const retry = race.track(actorCommand(race.second, jobId, 'retry'));
      await waitForLock(t, jobId, race.second, race.first.pid);
      await race.release();
      const [cancelled, retried] = await Promise.all([cancel, retry]);
      const after = await snapshot();
      t.diagnostic(JSON.stringify({ jobId, cancelHttp: cancelled.statusCode, retryHttp: retried.statusCode,
        retryState: retried.json<{ state?: string }>().state, finalState: jobRow(after, jobId).status }));
      expectJob(cancelled, jobId, 'CANCELLED', 1);
      // Actual persisted-state assertion supplies behavioral RED before the runtime repair.
      assert.equal(jobRow(after, jobId).status, 'CANCELLED', 'Stale retry must never resurrect a committed CANCELLED Job');
      expectError(retried, 409, 'JOB_NOT_RETRYABLE');
      assertCancelled(before, after, jobId);
    });
  });
  it('JRR-TC-007: observed retry-first cancellation retains QUEUED response and terminal CANCELLED state', async t => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    await withActors(t, jobId, async race => {
      await race.coordinator.query('select id from jobs where id=$1 for update', [jobId]);
      const retry = race.track(actorCommand(race.first, jobId, 'retry'));
      await waitForLock(t, jobId, race.first, race.coordinatorPid);
      const cancel = race.track(actorCommand(race.second, jobId, 'cancel'));
      await waitForLock(t, jobId, race.second, race.first.pid);
      await race.release();
      expectJob(await retry, jobId, 'QUEUED', 1);
      expectJob(await cancel, jobId, 'CANCELLED', 1);
      assertCancelled(before, await snapshot(), jobId);
    });
  });
  it('JR-TC-015 / JRR-TC-008: observed real claim owns target before overlapping cancellation', async t => {
    const { jobId } = await queuedFixture();
    const before = await snapshot();
    await withActors(t, jobId, async race => {
      // SHARE permits the actual claim FOR UPDATE SELECT but pauses its UPDATE.
      await race.coordinator.query('lock table jobs in share mode');
      const claim = race.track(race.first.repository.claimNextProductProfileJob());
      await waitForLock(t, jobId, race.first, race.coordinatorPid, true);
      const cancel = race.track(actorCommand(race.second, jobId, 'cancel'));
      await waitForLock(t, jobId, race.second, race.first.pid);
      await race.release();
      const claimed = await claim;
      assert.equal(claimed?.id, jobId);
      assert.ok(claimed);
      assert.equal(claimed.status, 'RUNNING');
      assert.equal(claimed.attempt, 1);
      expectError(await cancel, 409, 'JOB_NOT_CANCELLABLE');
      const after = await snapshot();
      assert.equal(jobRow(after, jobId).status, 'RUNNING');
      assert.equal(jobRow(after, jobId).attempt, 1);
      assert.equal(jobRow(after, jobId).stage, 'ANALYZING');
      assert.ok(jobRow(after, jobId).started_at);
      onlyJobFieldsChanged(before, after, jobId, ['status', 'stage', 'attempt', 'started_at', 'updated_at']);
      assert.deepEqual(providerCalls, []);
    });
  });
  it('JR-TC-015 / JRR-TC-009: observed cancellation owns target so real SKIP LOCKED claim returns none', async t => {
    const { jobId } = await queuedFixture();
    const before = await snapshot();
    await withActors(t, jobId, async race => {
      await race.coordinator.query('lock table jobs in share mode');
      const cancel = race.track(actorCommand(race.first, jobId, 'cancel'));
      await waitForLock(t, jobId, race.first, race.coordinatorPid, true);
      // Cancel holds the only target row at UPDATE; SKIP LOCKED can finish immediately.
      const claim = race.track(race.second.repository.claimNextProductProfileJob());
      assert.equal(await bounded(claim, 'SKIP LOCKED claim while cancellation owns target'), undefined);
      const stillBlocked = await observe(race.first.pid);
      assert.equal(stillBlocked.wait_event_type, 'Lock');
      assert.ok(stillBlocked.blockers.includes(race.coordinatorPid));
      t.diagnostic(JSON.stringify({ jobId, claimPid: race.second.pid, skippedTarget: true, cancelStillBlocked: true }));
      await race.release();
      expectJob(await cancel, jobId, 'CANCELLED', 0);
      assertCancelled(before, await snapshot(), jobId);
      assert.equal(await race.second.repository.claimNextProductProfileJob(), undefined);
      assert.deepEqual(providerCalls, []);
    });
  });
  it('JRR-TC-010: two observed overlapping retries replay same QUEUED Job without extra attempts/artifacts', async t => {
    const { jobId } = await failedFixture();
    const before = await snapshot();
    await withActors(t, jobId, async race => {
      await race.coordinator.query('select id from jobs where id=$1 for update', [jobId]);
      const first = race.track(actorCommand(race.first, jobId, 'retry'));
      await waitForLock(t, jobId, race.first, race.coordinatorPid);
      const second = race.track(actorCommand(race.second, jobId, 'retry'));
      await waitForLock(t, jobId, race.second, race.first.pid);
      await race.release();
      const firstDto = expectJob(await first, jobId, 'QUEUED', 1);
      assert.deepEqual(expectJob(await second, jobId, 'QUEUED', 1), firstDto);
      const after = await snapshot();
      onlyJobFieldsChanged(before, after, jobId, ['status', 'stage', 'error_code', 'error_message', 'updated_at']);
      expectJob(await command(jobId, 'retry'), jobId, 'QUEUED', 1);
      assert.deepEqual(await snapshot(), after);
      assert.deepEqual(providerCalls, []);
    });
  });
});
