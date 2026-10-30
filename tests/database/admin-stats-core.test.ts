import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import adminContract from '../../contracts/schemas/admin.json';
import { validateContract } from '../../contracts/runtime';
import type { StatsPeriod, StatsMetric } from '../../server/src/modules/admin/domain/statistics';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const period: StatsPeriod = { range: '24h', from: new Date('2026-10-29T12:00:00Z'), to: new Date('2026-10-30T12:00:00Z') };
const ajv = new Ajv2020({ strict: false });
const validUsers = ajv.compile(adminContract.$defs.AdminOverview.properties.users);
const validProjects = ajv.compile(adminContract.$defs.AdminOverview.properties.projects);
const metrics: StatsMetric[] = ['users_created', 'projects_created', 'jobs_created', 'jobs_failed'];
async function owned(t: { after(action: () => Promise<void>): void }) {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_admin_stats_test').withUsername('recut_test').withPassword('owned-stats-only').start();
  const context = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
  t.after(async () => { try { await context.close(); } finally { await container.stop(); } });
  await migrateDatabase(context); return context;
}
function reader(db: DatabaseContext, log?: { query: string; params: unknown[] }[]) {
  assert.equal(typeof admin.PostgresAdminStatsReader, 'function', 'Missing statistics SQL reader');
  return new admin.PostgresAdminStatsReader(drizzle(db.pool, { schema, logger: log ? { logQuery: (query, params) => { log.push({ query, params }); } } : false }));
}
async function seed(db: DatabaseContext) {
  const users = Array.from({ length: 5 }, () => randomUUID()), projects = Array.from({ length: 5 }, () => randomUUID());
  const before = '2026-10-29T11:59:59.999Z', from = '2026-10-29T12:00:00Z', late = '2026-10-29T23:30:00Z';
  const to = '2026-10-30T12:00:00Z', after = '2026-10-30T12:00:00.001Z', old = '2026-10-28T12:00:00Z';
  for (const [n, role, status, created] of [[0, null, null, old], [1, 'marketer', 'disabled', from],
    [2, 'reviewer', 'active', late], [3, 'admin', null, to], [4, null, 'disabled', after]] as const) {
    await db.pool.query(`insert into users(id,email,role,status,created_at,updated_at) values($1,$2,$3,$4,$5,$5)`,
      [users[n], users[n] + '@stats.test', role, status, created]);
  }
  for (const [n, owner, status, created] of [[0, 0, null, before], [1, 0, 'DRAFT', from], [2, 1, 'ARCHIVED', to],
    [3, 2, 'DRAFT', late], [4, 3, 'FAILED', after]] as const) {
    await db.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,description,status,created_at,updated_at)
      values($1,$2,$3,'PRIVATE project','PRIVATE description',$4,$5,$5)`, [projects[n], users[owner], randomUUID(), status, created]);
  }
  for (const [project, status, created, completed] of [
    [0, 'SUCCEEDED', before, null], [0, 'SUCCEEDED', from, null], [1, 'FAILED_FINAL', old, late],
    [1, 'FAILED_RETRYABLE', late, '2026-10-30T01:00:00Z'], [3, 'FAILED_FINAL', late, to],
    [2, 'FAILED_FINAL', to, null], [2, 'FAILED_FINAL', old, from], [1, 'FAILED_FINAL', late, null],
    [4, 'FAILED_FINAL', after, after], [1, 'FAILED_FINAL', old, before], [2, 'RUNNING', '2026-10-30T01:00:00Z', null],
  ] as const) {
    await db.pool.query(`insert into jobs(id,project_id,job_type,status,idempotency_key,payload,result,created_at,updated_at,completed_at)
      values($1,$2,'PRODUCT_PROFILE',$3,$4,'{"private":"payload"}','{"private":"result"}',$5,$5,$6)`,
      [randomUUID(), projects[project], status, randomUUID(), created, completed]);
  }
}
const expectedPoints = {
  users_created: [{ date: '2026-10-29', value: 1 }, { date: '2026-10-30', value: 1 }],
  projects_created: [{ date: '2026-10-29', value: 1 }, { date: '2026-10-30', value: 1 }],
  jobs_created: [{ date: '2026-10-29', value: 1 }, { date: '2026-10-30', value: 4 }],
  jobs_failed: [{ date: '2026-10-29', value: 1 }, { date: '2026-10-30', value: 1 }],
};
test('ADM-T20: completely empty DB and admin-only outside period return exact zero counts/full byRole/sparse points', { timeout: 60000 }, async t => {
  const db = await owned(t), repo = reader(db);
  assert.deepEqual(await repo.userAndProjectStats(period), { users: { total: 0, newInRange: 0, disabled: 0, activeInRange: 0,
    byRole: { marketer: 0, reviewer: 0, admin: 0 } }, projects: { total: 0, newInRange: 0, byStatus: {} } });
  for (const metric of metrics) assert.deepEqual(await repo.timeseries(metric, period), []);
  await db.pool.query(`insert into users(id,email,role,status,created_at,updated_at) values($1,'fixture@stats.test','admin',null,'2026-01-01','2026-01-01')`, [randomUUID()]);
  const result = await repo.userAndProjectStats(period);
  assert.deepEqual(result, { users: { total: 1, newInRange: 0, disabled: 0, activeInRange: 0, byRole: { marketer: 0, reviewer: 0, admin: 1 } },
    projects: { total: 0, newInRange: 0, byStatus: {} } });
  assert.ok(validUsers(result.users)); assert.ok(validProjects(result.projects));
  for (const metric of metrics) assert.deepEqual(await repo.timeseries(metric, period), []);
});
test('ADM-T21/T27/T30: users/projects counts share ONE statement snapshot; NULL groups and distinct job owners match fixture', { timeout: 60000 }, async t => {
  const db = await owned(t); await seed(db); const log: { query: string; params: unknown[] }[] = [], repo = reader(db, log);
  const result = await repo.userAndProjectStats(period);
  assert.deepEqual(result, { users: { total: 5, newInRange: 2, disabled: 2, activeInRange: 3, byRole: { marketer: 3, reviewer: 1, admin: 1 } },
    projects: { total: 5, newInRange: 2, byStatus: { UNKNOWN: 1, DRAFT: 2, ARCHIVED: 1, FAILED: 1 } } });
  assert.ok(validUsers(result.users)); assert.ok(validProjects(result.projects));
  assert.equal(log.length, 1, 'all UserStats + ProjectStats counters use the same SQL snapshot');
  assert.ok(log[0].params.includes(period.from.toISOString())); assert.ok(log[0].params.includes(period.to.toISOString()));
  assert.ok(!log[0].query.includes(period.from.toISOString())); assert.ok(!/\bnow\s*\(/i.test(log[0].query));
  assert.ok(!/\b(payload|result|description|title|email|full_name|input_snapshot|output_snapshot)\b/i.test(log[0].query));
  const narrower = await repo.userAndProjectStats({ ...period, from: new Date('2026-10-29T23:30:00Z') });
  assert.equal(narrower.users.newInRange, 1); assert.equal(narrower.projects.newInRange, 1); assert.equal(narrower.users.activeInRange, 3);
});
test('ADM-T27/T28: all metrics honor [from,to), UTC+7 day order and completed_at-only FAILED_FINAL failures', { timeout: 60000 }, async t => {
  const db = await owned(t); await seed(db); const log: { query: string; params: unknown[] }[] = [], repo = reader(db, log);
  for (const metric of metrics) {
    log.length = 0; const points = await repo.timeseries(metric, period);
    assert.deepEqual(points, expectedPoints[metric]); validateContract('AdminTimeseries', { metric, range: period.range, points });
    assert.equal(log.length, 1); assert.ok(log[0].params.includes(period.from.toISOString())); assert.ok(log[0].params.includes(period.to.toISOString()));
    assert.ok(!/\bnow\s*\(/i.test(log[0].query));
    for (const point of points) { assert.equal(typeof point.date, 'string'); assert.match(point.date, /^\d{4}-\d{2}-\d{2}$/); }
  }
});
test('ADM-T28: UTC+7 buckets are unchanged across UTC, Los Angeles and Kiritimati session TimeZones', { timeout: 60000 }, async t => {
  const db = await owned(t); await seed(db);
  assert.equal(typeof admin.PostgresAdminStatsReader, 'function'); const connection = await db.pool.connect();
  try {
    const repo = new admin.PostgresAdminStatsReader(drizzle(connection, { schema }));
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      await connection.query("select set_config('TimeZone',$1,false)", [zone]);
      assert.equal((await connection.query("select current_setting('TimeZone') zone")).rows[0].zone, zone);
      for (const metric of metrics) assert.deepEqual(await repo.timeseries(metric, period), expectedPoints[metric]);
    }
  } finally { connection.release(); }
});
test('ADM-T20/T28: points stay sparse across a 30d window, without filling zero-data days', { timeout: 60000 }, async t => {
  const db = await owned(t); const repo = reader(db);
  await db.pool.query(`insert into users(id,email,created_at,updated_at) values($1,'sparse@stats.test','2026-10-20T23:30:00Z','2026-10-20T23:30:00Z')`, [randomUUID()]);
  assert.deepEqual(await repo.timeseries('users_created', { range: '30d', from: new Date('2026-09-30T12:00:00Z'), to: period.to }),
    [{ date: '2026-10-21', value: 1 }]);
});
