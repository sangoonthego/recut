import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { sql } from 'drizzle-orm';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as admin from '../../server/src/modules/admin';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { composeBackend } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { validateContract } from '../../contracts/runtime';
import type { AdminOverviewReader } from '../../server/src/modules/admin';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const now = new Date('2026-10-30T12:00:00Z'), from = '2026-10-29T12:00:00Z';
async function owned(t: { after(action: () => Promise<void>): void }) {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_overview_test').withUsername('recut_test').withPassword('owned-overview-only').start();
  const db = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 6, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
  t.after(async () => { try { await db.close(); } finally { await container.stop(); } }); await migrateDatabase(db); return db;
}
async function user(db: DatabaseContext, role = 'admin', created = '2000-01-01T00:00:00Z') {
  const id = randomUUID(); await db.pool.query(`insert into users(id,email,role,status,created_at,updated_at) values($1,$2,$3,null,$4,$4)`, [id, id + '@overview.test', role, created]); return id;
}
async function project(db: DatabaseContext, owner: string, status: string | null = null, created = '2000-01-01T00:00:00Z') {
  const id = randomUUID(); await db.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,status,created_at,updated_at) values($1,$2,$3,'PRIVATE project',$4,$5,$5)`, [id, owner, randomUUID(), status, created]); return id;
}
function http(db: DatabaseContext) {
  const foundation = new PostgresFoundationRepository(db.db), composition = composeBackend(db.db, foundation, {});
  return buildFastifyApp(composition.services, { mode: 'dev', verifier: { verify: async token => ({ kind: 'verified', principal: { subject: token } }) }, userRepository: foundation }, false);
}
function feature(db: DatabaseContext) {
  assert.equal(typeof admin.GetOverview, 'function', 'Missing GetOverview');
  assert.equal(typeof admin.PostgresAdminStatsReader.prototype.aiRunStats, 'function', 'Missing AI read model');
  return new admin.GetOverview(new admin.PostgresAdminStatsReader(db.db), () => new Date(now));
}
test('ADM-T20: real composeBackend HTTP admin-only overview and timeseries both 200 with exact empty statistics', { timeout: 60000 }, async t => {
  const db = await owned(t), actor = await user(db), app = http(db); t.after(() => app.close());
  const headers = { authorization: `Bearer ${actor}` };
  const overview = await app.inject({ url: '/api/v1/admin/stats/overview?range=24h', headers });
  assert.equal(overview.statusCode, 200); const result = overview.json(); validateContract('AdminOverview', result);
  assert.deepEqual(result.users, { total: 1, newInRange: 0, disabled: 0, activeInRange: 0, byRole: { marketer: 0, reviewer: 0, admin: 1 } });
  assert.deepEqual(result.projects, { total: 0, newInRange: 0, byStatus: {} });
  assert.deepEqual(result.jobs, { byType: [], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: null }); assert.deepEqual(result.aiRuns, []);
  assert.equal(result.generatedAt, result.to); assert.equal(Date.parse(result.to) - Date.parse(result.from), 86400000); assert.match(result.to, /Z$/);
  assert.ok(!/token|cost|snapshot/i.test(overview.body));
  const timeseries = await app.inject({ url: '/api/v1/admin/stats/timeseries?metric=jobs_created&range=24h', headers });
  assert.equal(timeseries.statusCode, 200); validateContract('AdminTimeseries', timeseries.json()); assert.deepEqual(timeseries.json().points, []);
});
test('ADM-T21: real use case/reader fixed clock assembles all four nonempty groups with common boundaries', { timeout: 60000 }, async t => {
  const db = await owned(t), actor = await user(db), owner = await user(db, 'marketer');
  await user(db, 'reviewer', from); await user(db, 'marketer', now.toISOString());
  const p = await project(db, owner, 'DRAFT', from); await project(db, actor);
  for (const created of [from, now.toISOString()]) {
    await db.pool.query(`insert into jobs(id,project_id,job_type,status,attempt,idempotency_key,created_at,updated_at,started_at,completed_at)
      values($1,$2,'PRODUCT_PROFILE','SUCCEEDED',1,$3,$4,$4,$5,$6)`, [randomUUID(), p, randomUUID(), created,
      new Date(Date.parse(created) + 100).toISOString(), new Date(Date.parse(created) + 300).toISOString()]);
  }
  for (const [status, latency, created] of [['succeeded', 100, from], ['failed', 300, '2026-10-30T09:00:00Z'], ['failed', 9999, now.toISOString()]] as const)
    await db.pool.query(`insert into ai_runs(id,project_id,capability,provider,model,status,latency_ms,config,created_at) values($1,$2,'cap','p','m',$3,$4,'{"simulated":true}',$5)`, [randomUUID(), p, status, latency, created]);
  const result = await feature(db).execute('24h'); validateContract('AdminOverview', result);
  assert.deepEqual(result, { range: '24h', from: '2026-10-29T12:00:00.000Z', to: now.toISOString(), generatedAt: now.toISOString(),
    users: { total: 4, newInRange: 1, disabled: 0, activeInRange: 1, byRole: { marketer: 2, reviewer: 1, admin: 1 } },
    projects: { total: 2, newInRange: 1, byStatus: { UNKNOWN: 1, DRAFT: 1 } },
    jobs: { byType: [{ jobType: 'PRODUCT_PROFILE', byStatus: { SUCCEEDED: 1 }, successRate: 1,
      waitMs: { p50: 100, p95: 100, sampleCount: 1 }, runMs: { p50: 200, p95: 200, sampleCount: 1 } }], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: 0 },
    aiRuns: [{ capability: 'cap', provider: 'p', model: 'm', provenance: 'simulated', count: 2, succeeded: 1, failed: 1, running: 0,
      unknownStatus: 0, failureRate: 0.5, latencyMs: { p50: 200, p95: 290, sampleCount: 2 } }],
  });
});
test('Overview snapshot is repeatable read/read only: second connection commits between queries, later groups do not see inserts', { timeout: 60000 }, async t => {
  const db = await owned(t), actor = await user(db), p = await project(db, actor);
  assert.equal(typeof admin.GetOverview, 'function'); assert.equal(typeof admin.PostgresAdminStatsReader.prototype.withOverviewSnapshot, 'function');
  type Tx = Parameters<Parameters<typeof db.db.transaction>[0]>[0]; let captured: Tx | undefined; let rootExecutions = 0;
  const inspected = new Proxy(db.db, { get(target, key, receiver) {
    if (key === 'transaction') return <T>(action: (tx: Tx) => Promise<T>, config?: Parameters<typeof db.db.transaction>[1]) =>
      target.transaction(tx => { captured = tx; return action(tx); }, config);
    if (key === 'execute') return (...args: Parameters<typeof db.db.execute>) => { rootExecutions++; return target.execute(...args); };
    const value = Reflect.get(target, key, receiver); return typeof value === 'function' ? value.bind(target) : value;
  } });
  const real = new admin.PostgresAdminStatsReader(inspected), writer = await db.pool.connect(); const events: string[] = []; let snapshotPid: unknown;
  try {
    const writerPid = (await writer.query('select pg_backend_pid() pid')).rows[0].pid;
    const wrapper: AdminOverviewReader = { withOverviewSnapshot: action => real.withOverviewSnapshot(queries => action({
      userAndProjectStats: async period => {
        events.push('core'); const result = await queries.userAndProjectStats(period); assert.ok(captured);
        const info = (await captured.execute(sql`select pg_backend_pid() pid, current_setting('transaction_isolation') isolation, current_setting('transaction_read_only') readonly`)).rows[0];
        snapshotPid = info.pid; assert.notEqual(snapshotPid, writerPid); assert.equal(info.isolation, 'repeatable read'); assert.equal(info.readonly, 'on');
        await writer.query('begin');
        try {
          await writer.query(`insert into jobs(id,project_id,job_type,status,idempotency_key,created_at,updated_at) values($1,$2,'CONTROL_SCRIPT','QUEUED',$3,$4,$4)`, [randomUUID(), p, randomUUID(), from]);
          await writer.query(`insert into ai_runs(id,project_id,status,created_at) values($1,$2,'running',$3)`, [randomUUID(), p, from]);
          await writer.query('commit'); events.push('writer-commit');
        } catch (error) { await writer.query('rollback'); throw error; }
        return result;
      },
      jobStats: async period => { events.push('jobs'); assert.ok(captured); assert.equal((await captured.execute(sql`select pg_backend_pid() pid`)).rows[0].pid, snapshotPid); return queries.jobStats(period); },
      aiRunStats: async period => { events.push('ai'); assert.ok(captured); assert.equal((await captured.execute(sql`select pg_backend_pid() pid`)).rows[0].pid, snapshotPid); return queries.aiRunStats(period); },
    })) };
    const result = await new admin.GetOverview(wrapper, () => new Date(now)).execute('24h');
    assert.deepEqual(events, ['core', 'writer-commit', 'jobs', 'ai']); assert.equal(rootExecutions, 0, 'all overview queries must use tx-bound executor');
    assert.equal(result.users.activeInRange, 0); assert.deepEqual(result.jobs.byType, []); assert.equal(result.jobs.queued, 0); assert.deepEqual(result.aiRuns, []);
    const fresh = new admin.PostgresAdminStatsReader(db.db);
    assert.equal((await fresh.jobStats({ range: '24h', from: new Date(from), to: now })).queued, 1);
    assert.equal((await fresh.aiRunStats({ range: '24h', from: new Date(from), to: now }))[0].count, 1);
  } finally { writer.release(); }
});
test('BE-08 unknown stored job_type yields safe HTTP 500 via complete composition, without private data leakage', { timeout: 60000 }, async t => {
  const db = await owned(t), actor = await user(db), p = await project(db, actor);
  const created = new Date().toISOString();
  await db.pool.query(`insert into jobs(id,project_id,job_type,status,idempotency_key,created_at,updated_at,payload,result,error_message)
    values($1,$2,'PRIVATE_UNKNOWN_JOB','QUEUED',$3,$4,$4,'{"private":"payload"}','{"private":"result"}','PRIVATE error')`, [randomUUID(), p, randomUUID(), created]);
  const app = http(db); t.after(() => app.close()); const response = await app.inject({ url: '/api/v1/admin/stats/overview?range=24h', headers: { authorization: `Bearer ${actor}` } });
  assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR'); assert.deepEqual(response.json().details, {});
  for (const marker of ['PRIVATE', 'payload', 'result', 'error_message', 'snapshot', 'cost', 'token']) assert.ok(!response.body.includes(marker));
});
