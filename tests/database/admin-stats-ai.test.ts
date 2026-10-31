import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createDatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import contract from '../../contracts/schemas/admin.json';
import type { AiRunStats } from '../../server/src/modules/admin';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const valid = new Ajv2020({ strict: false }).compile(contract.$defs.AdminOverview.properties.aiRuns);
const period = { range: '24h' as const, from: new Date('2026-10-29T12:00:00Z'), to: new Date('2026-10-30T12:00:00Z') };
interface RunFixture { capability: string | null; provider: string | null; model: string | null; status: string | null; latency: number | null; config: unknown; created: string }
async function owned(t: { after(action: () => Promise<void>): void }) {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_ai_stats_test').withUsername('recut_test').withPassword('owned-ai-stats-only').start();
  const db = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
  t.after(async () => { try { await db.close(); } finally { await container.stop(); } }); await migrateDatabase(db);
  let project: string | undefined;
  const add = async (value: Partial<RunFixture> = {}) => {
    if (!project) {
      const owner = randomUUID(); project = randomUUID();
      await db.pool.query(`insert into users(id,email,created_at,updated_at) values($1,$2,'2026-01-01','2026-01-01')`, [owner, owner + '@ai.test']);
      await db.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at) values($1,$2,$3,'PRIVATE project','2026-01-01','2026-01-01')`, [project, owner, randomUUID()]);
    }
    const r: RunFixture = { capability: 'cap', provider: 'provider', model: 'model', status: 'succeeded', latency: null, config: { simulated: true }, created: '2026-10-30T09:00:00Z', ...value };
    await db.pool.query(`insert into ai_runs(id,project_id,capability,provider,model,status,latency_ms,config,created_at,input_snapshot,output_snapshot,cost_metadata)
      values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,'{"private":"input"}','{"private":"output"}','{"private":"cost"}')`,
      [randomUUID(), project, r.capability, r.provider, r.model, r.status, r.latency, JSON.stringify(r.config), r.created]);
  };
  const reader = () => { assert.equal(typeof admin.PostgresAdminStatsReader.prototype.aiRunStats, 'function', 'Missing AI statistics query'); return new admin.PostgresAdminStatsReader(db.db); };
  return { db, add, reader };
}
function check(rows: AiRunStats[]) { assert.equal(valid(rows), true, JSON.stringify(valid.errors)); for (const row of rows) assert.equal(row.count, row.succeeded + row.failed + row.running + row.unknownStatus); }
function near(actual: number, expected: number) { assert.equal(typeof actual, 'number'); assert.ok(Math.abs(actual - expected) < 0.00001); }
test('ADM-T20: empty AI table returns []', { timeout: 60000 }, async t => { const f = await owned(t); assert.deepEqual(await f.reader().aiRunStats(period), []); });
test('ADM-T25/T31: NULL latency stays in count, every-status non-NULL sample contributes; linear quantiles and number rates', { timeout: 60000 }, async t => {
  const f = await owned(t);
  for (const [status, latency] of [['succeeded', 100], ['failed', 200], ['running', 300], [null, 400], ['failed', null]] as const) await f.add({ status, latency });
  await f.add({ capability: 'null-latency', status: 'running' });
  const result = await f.reader().aiRunStats(period); check(result); const row = result[0];
  assert.equal(row.count, 5); assert.equal(row.succeeded, 1); assert.equal(row.failed, 2); assert.equal(row.running, 1); assert.equal(row.unknownStatus, 1);
  near(row.failureRate!, 2 / 3); assert.ok(row.latencyMs); assert.equal(row.latencyMs.sampleCount, 4);
  near(row.latencyMs.p50, 250); near(row.latencyMs.p95, 385);
  assert.equal(result[1].latencyMs, null); assert.equal(result[1].failureRate, null); assert.equal(result[1].count, 1);
});
test('ADM-T26: ->> true/false provenance; missing, JSON null, SQL NULL, yes, numeric/object and Product Profile config are unknown', { timeout: 60000 }, async t => {
  const f = await owned(t);
  for (const config of [{ simulated: true }, { simulated: false }, {}, { simulated: null }, undefined, null,
    { simulated: 'yes' }, { configurationVersion: 'product-profile-v1' }, { simulated: 'true' }, { simulated: 'false' },
    { simulated: 1 }, { simulated: { invalid: true } }]) await f.add({ config });
  const result = await f.reader().aiRunStats(period); check(result);
  assert.deepEqual(result.map(row => [row.provenance, row.count]), [['real', 2], ['simulated', 2], ['unknown', 8]]);
});
test('ADM-T31: NULL dimensions retained, stable NULL-last order, running/NULL status not in denominator, [from,to) boundaries', { timeout: 60000 }, async t => {
  const f = await owned(t);
  await f.add({ capability: 'A', provider: 'A', model: 'A', status: 'running', created: period.from.toISOString() });
  await f.add({ capability: 'A', provider: 'A', model: 'B', status: null, config: { simulated: false }, latency: 400 });
  await f.add({ capability: 'A', provider: 'A', model: null, status: 'failed', config: {} });
  await f.add({ capability: 'A', provider: null, model: 'A', status: 'running', config: {} });
  await f.add({ capability: null, provider: 'A', model: 'A', status: null, config: {} });
  for (const status of ['running', null]) await f.add({ capability: null, provider: null, model: null, status, config: {} });
  for (const created of ['2026-10-29T11:59:59.999Z', period.to.toISOString()]) await f.add({ capability: '0_OUTSIDE', created });
  const result = await f.reader().aiRunStats(period); check(result);
  assert.deepEqual(result.map(row => [row.capability, row.provider, row.model, row.provenance]), [
    ['A', 'A', 'A', 'simulated'], ['A', 'A', 'B', 'real'], ['A', 'A', null, 'unknown'], ['A', null, 'A', 'unknown'],
    [null, 'A', 'A', 'unknown'], [null, null, null, 'unknown'],
  ]);
  assert.equal(result[0].failureRate, null); assert.equal(result[1].failureRate, null); near(result[2].failureRate!, 1);
  assert.deepEqual(result[1].latencyMs, { p50: 400, p95: 400, sampleCount: 1 });
  assert.equal(result[5].count, 2); assert.equal(result[5].running, 1); assert.equal(result[5].unknownStatus, 1); assert.equal(result[5].failureRate, null);
});
test('AI query one statement/bindings/metadata-only/no write; TimeZone-independent numbers and quantiles', { timeout: 60000 }, async t => {
  const f = await owned(t); for (const [status, latency] of [['succeeded', 100], ['succeeded', 200], ['failed', 300], ['running', 400]] as const) await f.add({ status, latency });
  assert.equal(typeof admin.PostgresAdminStatsReader.prototype.aiRunStats, 'function');
  const state = async () => (await f.db.pool.query('select id,status,latency_ms,created_at from ai_runs order by id')).rows;
  const before = await state(), connection = await f.db.pool.connect();
  try {
    const log: { query: string; params: unknown[] }[] = [];
    const repo = new admin.PostgresAdminStatsReader(drizzle(connection, { schema, logger: { logQuery: (query, params) => { log.push({ query, params }); } } }));
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
      await connection.query("select set_config('TimeZone',$1,false)", [zone]); log.length = 0;
      const result = await repo.aiRunStats(period); check(result); assert.equal(result.length, 1); assert.equal(result[0].count, 4);
      near(result[0].failureRate!, 1 / 3); assert.ok(result[0].latencyMs); near(result[0].latencyMs.p50, 250); near(result[0].latencyMs.p95, 385);
      assert.equal(result[0].latencyMs.sampleCount, 4); assert.equal(log.length, 1);
      assert.ok(log[0].params.includes(period.from.toISOString())); assert.ok(log[0].params.includes(period.to.toISOString()));
      assert.ok(!/\bnow\s*\(|\b(input_snapshot|output_snapshot|cost_metadata|insert|update|delete|truncate)\b/i.test(log[0].query));
      assert.ok(!/\bconfig\b(?!\s*->>)/i.test(log[0].query), 'config access is restricted to ->> simulated');
      assert.ok(!/token|cost|snapshot/i.test(JSON.stringify(result)));
    }
  } finally { connection.release(); }
  assert.deepEqual(await state(), before);
});
