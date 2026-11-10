import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import contract from '../../contracts/schemas/admin.json';
import type { JobsStats, JobMeasurement } from '../../server/src/modules/admin/application/ports/stats-reader';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const valid = new Ajv2020({ strict: false }).compile(contract.$defs.AdminOverview.properties.jobs);
const period = { range: '24h' as const, from: new Date('2026-10-29T12:00:00Z'), to: new Date('2026-10-30T12:00:00Z') };
const base = Date.parse('2026-10-30T09:00:00Z');
const at = (ms: number) => new Date(base + ms).toISOString();
interface JobFixture { type: string; status: string; attempt: number; created: string; started: string | null; completed: string | null; code: string | null }
async function owned(t: { after(action: () => Promise<void>): void }) {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_job_stats_test').withUsername('recut_test').withPassword('owned-job-stats-only').start();
  const db = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
  t.after(async () => { try { await db.close(); } finally { await container.stop(); } }); await migrateDatabase(db);
  let project: string | undefined;
  const add = async (values: Partial<JobFixture> = {}) => {
    if (!project) {
      const owner = randomUUID(); project = randomUUID();
      await db.pool.query(`insert into users(id,email,created_at,updated_at) values($1,$2,'2026-01-01','2026-01-01')`, [owner, owner + '@jobs.test']);
      await db.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at)
        values($1,$2,$3,'PRIVATE project','2026-01-01','2026-01-01')`, [project, owner, randomUUID()]);
    }
    const j: JobFixture = { type: 'PRODUCT_PROFILE', status: 'SUCCEEDED', attempt: 1, created: at(0), started: null, completed: null, code: null, ...values };
    await db.pool.query(`insert into jobs(id,project_id,job_type,status,attempt,idempotency_key,created_at,updated_at,started_at,completed_at,error_code,payload,result,error_message)
      values($1,$2,$3,$4,$5,$6,$7,$7,$8,$9,$10,'{"private":"payload"}','{"private":"result"}','PRIVATE error')`,
      [randomUUID(), project, j.type, j.status, j.attempt, randomUUID(), j.created, j.started, j.completed, j.code]);
  };
  return { db, add };
}
function reader(db: DatabaseContext, log?: { query: string; params: unknown[] }[]) {
  assert.equal(typeof admin.PostgresAdminStatsReader.prototype.jobStats, 'function', 'Missing jobs stats SQL query');
  return new admin.PostgresAdminStatsReader(drizzle(db.pool, { schema, logger: log ? { logQuery: (query, params) => { log.push({ query, params }); } } : false }));
}
function schemaValid(value: JobsStats) { assert.equal(valid(value), true, JSON.stringify(valid.errors)); }
function closeTo(value: number, expected: number) { assert.equal(typeof value, 'number'); assert.ok(Math.abs(value - expected) < 0.00001, `${value} != ${expected}`); }
function measurement(value: JobMeasurement | null, count: number, p50: number, p95: number) {
  assert.ok(value); assert.equal(value.sampleCount, count); closeTo(value.p50, p50); closeTo(value.p95, p95);
}
test('ADM-T20: completely empty database returns empty groups, zero snapshot counts and NULL retry rate', { timeout: 60000 }, async t => {
  const { db } = await owned(t); const result = await reader(db).jobStats(period);
  assert.deepEqual(result, { byType: [], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: null }); schemaValid(result);
});
test('ADM-T21/T22: sparse types/statuses, boundaries, 3/4 success ratio and zero denominator', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  await add({ created: period.from.toISOString() }); await add(); await add();
  await add({ status: 'FAILED_FINAL' }); await add({ status: 'FAILED_RETRYABLE' });
  await add({ type: 'CREATIVE_ANGLE', status: 'QUEUED', attempt: 0 });
  await add({ type: 'CONTROL_SCRIPT', status: 'CANCELLED', attempt: 0 });
  for (const created of ['2026-10-29T11:59:59.999Z', period.to.toISOString(), '2026-10-30T12:00:00.001Z']) await add({ created });
  const result = await reader(db).jobStats(period); schemaValid(result);
  assert.deepEqual(result.byType, [
    { jobType: 'CONTROL_SCRIPT', byStatus: { CANCELLED: 1 }, successRate: null, waitMs: null, runMs: null },
    { jobType: 'CREATIVE_ANGLE', byStatus: { QUEUED: 1 }, successRate: null, waitMs: null, runMs: null },
    { jobType: 'PRODUCT_PROFILE', byStatus: { SUCCEEDED: 3, FAILED_FINAL: 1, FAILED_RETRYABLE: 1 }, successRate: 0.75, waitMs: null, runMs: null },
  ]);
  assert.equal(typeof result.byType[2].successRate, 'number'); assert.equal(result.retryRate, 0); assert.equal(typeof result.retryRate, 'number');
});
test('ADM-T23: percentile_cont linear interpolation 100,200,300,400 ms gives p50=250 p95=385; single and zero samples', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  for (const sample of [100, 200, 300, 400]) await add({ started: at(sample), completed: at(sample * 2) });
  await add({ type: 'CREATIVE_ANGLE', started: at(700), completed: at(1600) });
  await add({ type: 'CONTROL_SCRIPT', started: at(0), completed: at(0) });
  const result = await reader(db).jobStats(period); schemaValid(result);
  // Linear rank (n-1)*p: 1.5 => 250; 2.85 => 300 + .85*100 = 385.
  const profile = result.byType.find(row => row.jobType === 'PRODUCT_PROFILE')!;
  measurement(profile.waitMs, 4, 250, 385); measurement(profile.runMs, 4, 250, 385);
  const angle = result.byType.find(row => row.jobType === 'CREATIVE_ANGLE')!;
  measurement(angle.waitMs, 1, 700, 700); measurement(angle.runMs, 1, 900, 900);
  const script = result.byType.find(row => row.jobType === 'CONTROL_SCRIPT')!;
  measurement(script.waitMs, 1, 0, 0); measurement(script.runMs, 1, 0, 0);
});
test('ADM-T23: retry waits excluded, final-attempt run included, NULL/negative times filtered per measurement', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  await add({ started: null, completed: at(600000) });
  await add({ attempt: 2, started: '2026-10-30T10:00:00Z', completed: '2026-10-30T10:05:00Z' });
  await add({ status: 'FAILED_FINAL', started: at(-1000), completed: at(0) });
  await add({ started: at(100), completed: at(50) });
  await add({ status: 'RUNNING', started: at(200) });
  await add({ status: 'FAILED_RETRYABLE', started: at(300), completed: at(1000) });
  await add({ attempt: 0, started: at(0), completed: at(400) });
  const result = await reader(db).jobStats(period); schemaValid(result); const profile = result.byType[0];
  measurement(profile.waitMs, 3, 200, 290);
  // Runs sorted: 400, 1000, 300000 ms. Invalid wait does not invalidate a valid run.
  measurement(profile.runMs, 3, 1000, 270100);
  closeTo(profile.successRate!, 0.8); closeTo(result.retryRate!, 1 / 6);
});
test('ADM-T24: snapshot queued/running/stuck includes outside-period jobs; exactly 15 minutes and NULL start are not stuck', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  for (const started of ['2026-10-30T11:44:00Z', '2026-10-30T11:46:00Z', '2026-10-30T11:45:00Z', null])
    await add({ status: 'RUNNING', created: '2026-10-20T00:00:00Z', started });
  await add({ status: 'QUEUED', attempt: 0, created: '2026-10-20T00:00:00Z' });
  await add({ status: 'QUEUED', attempt: 0, created: period.to.toISOString() });
  const result = await reader(db).jobStats(period); schemaValid(result);
  assert.deepEqual(result, { byType: [], queued: 2, running: 4, stuck: 1, topErrorCodes: [], retryRate: null });
  assert.equal((await reader(db).jobStats({ ...period, to: new Date('2026-10-30T12:00:00.001Z') })).stuck, 2);
});
test('S-JOB-06/07: top five error codes tie by code, exclude NULL/non-errors/outside-period; attempts zero excluded from retry denominator', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  for (const [code, count, status] of [['A', 3, 'FAILED_FINAL'], ['B', 3, 'FAILED_RETRYABLE'], ['C', 2, 'FAILED_FINAL'],
    ['D', 2, 'FAILED_RETRYABLE'], ['E', 1, 'FAILED_FINAL'], ['F', 1, 'FAILED_RETRYABLE'], ['G', 1, 'FAILED_FINAL']] as const)
    for (let n = 0; n < count; n++) await add({ code, status, attempt: 0 });
  await add({ status: 'FAILED_FINAL', code: null, attempt: 0 }); await add({ status: 'FAILED_RETRYABLE', code: null, attempt: 0 });
  await add({ status: 'SUCCEEDED', code: 'IGNORE_SUCCESS', attempt: 1 }); await add({ status: 'RUNNING', code: 'IGNORE_RUNNING', attempt: 2 });
  await add({ status: 'QUEUED', attempt: 0 });
  for (let n = 0; n < 5; n++) await add({ status: 'FAILED_FINAL', code: 'A', attempt: 3, created: period.to.toISOString() });
  const result = await reader(db).jobStats(period); schemaValid(result);
  assert.deepEqual(result.topErrorCodes, [{ code: 'A', count: 3 }, { code: 'B', count: 3 }, { code: 'C', count: 2 }, { code: 'D', count: 2 }, { code: 'E', count: 1 }]);
  closeTo(result.retryRate!, 0.5);
});
test('SQL snapshot, number types, bindings/no private columns/no writes, and session TimeZone independence', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t);
  for (const sample of [100, 200, 300, 400]) await add({ started: at(sample), completed: at(sample * 2) });
  const state = async () => (await db.pool.query('select id,status,attempt,created_at,started_at,completed_at,error_code from jobs order by id')).rows;
  assert.equal(typeof admin.PostgresAdminStatsReader.prototype.jobStats, 'function');
  const before = await state(); const connection = await db.pool.connect();
  try {
    const log: { query: string; params: unknown[] }[] = [];
    const repo = new admin.PostgresAdminStatsReader(drizzle(connection, { schema, logger: { logQuery: (query, params) => { log.push({ query, params }); } } }));
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      await connection.query("select set_config('TimeZone',$1,false)", [zone]);
      assert.equal((await connection.query("select current_setting('TimeZone') zone")).rows[0].zone, zone);
      log.length = 0; const result = await repo.jobStats(period); schemaValid(result);
      assert.equal(result.byType.length, 1); assert.equal(result.byType[0].jobType, 'PRODUCT_PROFILE');
      assert.deepEqual(result.byType[0].byStatus, { SUCCEEDED: 4 }); assert.equal(result.byType[0].successRate, 1);
      assert.equal(result.queued, 0); assert.equal(result.running, 0); assert.equal(result.stuck, 0);
      assert.deepEqual(result.topErrorCodes, []); assert.equal(result.retryRate, 0);
      measurement(result.byType[0].waitMs, 4, 250, 385); measurement(result.byType[0].runMs, 4, 250, 385);
      assert.equal(typeof result.byType[0].successRate, 'number'); assert.equal(typeof result.retryRate, 'number');
      assert.equal(log.length, 1); assert.ok(log[0].params.includes(period.from.toISOString())); assert.ok(log[0].params.includes(period.to.toISOString()));
      assert.ok(!log[0].query.includes(period.from.toISOString()));
      assert.ok(!/\bnow\s*\(|\b(payload|result|error_message|insert|update|delete|truncate)\b/i.test(log[0].query));
    }
  } finally { connection.release(); }
  assert.deepEqual(await state(), before);
});
test('Unknown job_type is preserved by query and fails canonical jobs schema for BE-09, without silent filtering', { timeout: 60000 }, async t => {
  const { db, add } = await owned(t); await add({ type: 'LEGACY_JOB', status: 'QUEUED', attempt: 0 });
  const result = await reader(db).jobStats(period);
  assert.deepEqual(result.byType, [{ jobType: 'LEGACY_JOB', byStatus: { QUEUED: 1 }, successRate: null, waitMs: null, runMs: null }]);
  assert.equal(result.queued, 1); assert.equal(valid(result), false);
});
