import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, describe, it } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { composeBackend } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { validateContract } from '../../contracts/runtime';
import contract from '../../contracts/schemas/admin.json';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const from = '2026-10-30T00:00:00Z', to = '2026-10-31T00:00:00Z';
const middle = '2026-10-30T12:00:00Z';
const privateMarker = 'PRIVATE_OPS_SENTINEL';
const jid = (n: number) => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const rid = (n: number) => '20000000-0000-4000-8000-' + String(n).padStart(12, '0');
type Page = { items: Record<string, unknown>[]; total: number; page: number; pageSize: number };
describe('Admin ops — owned PostgreSQL, composeBackend HTTP and metadata-only SQL', { concurrency: false }, () => {
  let container: Awaited<ReturnType<InstanceType<typeof PostgreSqlContainer>['start']>>;
  let db: DatabaseContext;
  let app: ReturnType<typeof buildFastifyApp>;
  const actor = randomUUID(), ownerA = randomUUID(), ownerB = randomUUID(), reviewer = randomUUID(), disabled = randomUUID();
  const pA = randomUUID(), pA2 = randomUUID(), pB = randomUUID();
  const request = (route: string, query: Record<string, string> = {}, token = actor) =>
    app.inject({ url: '/api/v1/admin/' + route + '?' + new URLSearchParams(query), headers: { authorization: 'Bearer ' + token } });
  async function page(route: string, query: Record<string, string> = {}): Promise<Page> {
    const response = await request(route, query); assert.equal(response.statusCode, 200, response.body);
    validateContract(route === 'jobs' ? 'AdminJobPage' : 'AdminAiRunPage', response.json()); return response.json();
  }
  async function addJob(id: string, project: string, type: string, status: string, created: string) {
    await db.pool.query(`insert into jobs(id,project_id,job_type,status,stage,attempt,max_attempts,idempotency_key,
      error_code,created_at,updated_at,started_at,completed_at,payload,result,error_message)
      values($1,$2,$3,$4,null,1,3,$8,'SAFE_CODE',$5,$5,null,null,$6,$6,$7)`,
    [id, project, type, status, created, JSON.stringify({ private: privateMarker }), privateMarker, randomUUID()]);
  }
  async function addRun(n: number, config: unknown, capability: string | null = 'cap', provider: string | null = 'provider',
    status: string | null = 'succeeded', created = middle) {
    await db.pool.query(`insert into ai_runs(id,project_id,job_id,capability,provider,model,prompt_version,status,latency_ms,error_code,
      created_at,completed_at,config,input_snapshot,output_snapshot,cost_metadata)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,$14::jsonb,$14::jsonb)`,
    [rid(n), pA, n === 1 ? jid(1) : null, capability, provider, n === 1 ? 'model' : null, n === 1 ? 'v1' : null,
      status, n === 1 ? 25 : null, n === 1 ? 'SAFE_CODE' : null, created, n === 1 ? to : null,
      config === undefined ? null : JSON.stringify(config), JSON.stringify({ private: privateMarker })]);
  }
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_admin_ops_test').withUsername('recut_test').withPassword('owned-ops-only').start();
    db = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 5, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
    await migrateDatabase(db);
    for (const [id, role, status] of [[actor, 'admin', null], [ownerA, 'marketer', 'active'], [ownerB, 'marketer', 'active'],
      [reviewer, 'reviewer', 'active'], [disabled, 'admin', 'disabled']]) {
      await db.pool.query(`insert into users(id,email,role,status,created_at,updated_at) values($1,$2,$3,$4,$5,$5)`, [id, id + '@ops.test', role, status, from]);
    }
    for (const [id, owner] of [[pA, ownerA], [pA2, ownerA], [pB, ownerB]])
      await db.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at) values($1,$2,$5,$3,$4,$4)`, [id, owner, privateMarker, from, randomUUID()]);
    for (const [n, project, type, status, created] of [
      [1, pA, 'PRODUCT_PROFILE', 'QUEUED', from], [2, pA2, 'CONTROL_SCRIPT', 'RUNNING', middle],
      [3, pB, 'CONTROL_SCRIPT', 'SUCCEEDED', middle], [4, pA, 'CREATIVE_ANGLE', 'FAILED_FINAL', to],
      [5, pB, 'CONTROL_SCRIPT', 'FAILED_RETRYABLE', '2026-10-29T23:59:59.999999Z'],
      [6, pA2, 'CREATIVE_ANGLE', 'CANCELLED', '2026-10-30T00:00:00.000001Z'],
    ] as const) await addJob(jid(n), project, type, status, created);
    const configs = [{ simulated: true }, { simulated: false }, {}, { simulated: null }, undefined, null,
      { simulated: 'yes' }, { simulated: 1 }, { simulated: { x: true } }, { simulated: 'true' }, { simulated: 'false' }];
    for (const [i, config] of configs.entries()) await addRun(i + 1, config, 'cap', 'provider', ['succeeded', 'failed', 'running', null][i % 4]);
    await addRun(12, {}, null, null, null, from);
    await addRun(13, {}, 'Cap', 'Provider', 'failed', '2026-10-30T00:00:00.000001Z');
    await addRun(14, {}, 'cap_%', 'p_%', 'running', to);
    await addRun(15, {}, 'capABC', 'pABC', 'failed', '2026-10-29T23:59:59.999999Z');
    const foundation = new PostgresFoundationRepository(db.db);
    app = buildFastifyApp(composeBackend(db.db, foundation, {}).services, { mode: 'dev',
      verifier: { verify: async token => ({ kind: 'verified', principal: { subject: token } }) }, userRepository: foundation }, false);
  });
  after(async () => { try { await app?.close(); await db?.close(); } finally { await container?.stop(); } });
  it('ADM-T60: every job filter, combinations, owner joins, [from,to), stable order, totals and pages', async () => {
    const cases: [Record<string, string>, number[]][] = [
      [{}, [4, 3, 2, 6, 1, 5]], [{ type: 'CONTROL_SCRIPT' }, [3, 2, 5]],
      [{ status: 'QUEUED' }, [1]], [{ status: 'RUNNING' }, [2]], [{ status: 'SUCCEEDED' }, [3]],
      [{ status: 'FAILED_FINAL' }, [4]], [{ status: 'FAILED_RETRYABLE' }, [5]], [{ status: 'CANCELLED' }, [6]],
      [{ userId: ownerA }, [4, 2, 6, 1]], [{ userId: ownerB }, [3, 5]], [{ userId: randomUUID() }, []],
      [{ from }, [4, 3, 2, 6, 1]], [{ to }, [3, 2, 6, 1, 5]], [{ from, to }, [3, 2, 6, 1]],
      [{ type: 'CONTROL_SCRIPT', status: 'RUNNING', userId: ownerA, from, to }, [2]],
      [{ type: 'PRODUCT_PROFILE', userId: ownerB }, []],
      [{ from: '2026-10-30T00:00:00.0000004Z', to: '2026-10-30T00:00:00.0000014Z' }, [6]],
    ];
    for (const [query, expected] of cases) {
      const result = await page('jobs', query); assert.deepEqual(result.items.map(r => r.id), expected.map(jid), JSON.stringify(query));
      assert.equal(result.total, expected.length);
      for (const row of result.items) assert.equal(row.ownerUserId, row.projectId === pB ? ownerB : ownerA);
    }
    const second = await page('jobs', { from, to, page: '2', pageSize: '2' });
    assert.deepEqual(second.items.map(r => r.id), [jid(6), jid(1)]); assert.equal(second.total, 4);
    assert.deepEqual(await page('jobs', { from, to, page: '9', pageSize: '2' }), { items: [], total: 4, page: 9, pageSize: 2 });
    const first = (await page('jobs', { status: 'QUEUED' })).items[0];
    assert.equal(first.stage, null); assert.equal(first.startedAt, null); assert.equal(first.completedAt, null);
  });
  it('ADM-T79: exact case-sensitive filters, literal wildcards, NULL fields/status, provenance and stats agree', async () => {
    const all = await page('ai-runs'); assert.equal(all.total, 15);
    assert.deepEqual(all.items.map(r => r.id), [14, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 13, 12, 15].map(rid));
    const cases: [Record<string, string>, number[]][] = [
      [{ capability: 'cap' }, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]], [{ provider: 'provider' }, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]],
      [{ capability: 'Cap' }, [13]], [{ provider: 'Provider' }, [13]], [{ capability: 'CAP' }, []], [{ provider: 'PROVIDER' }, []],
      [{ capability: '' }, []], [{ provider: '' }, []], [{ capability: 'cap_%' }, [14]], [{ provider: 'p_%' }, [14]],
      [{ capability: "' OR true --" }, []], [{ provider: "' OR true --" }, []],
      [{ status: 'succeeded' }, [9, 5, 1]], [{ status: 'failed' }, [10, 6, 2, 13, 15]], [{ status: 'running' }, [14, 11, 7, 3]],
      [{ from }, [14, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 13, 12]],
      [{ to }, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 13, 12, 15]],
      [{ capability: 'cap', provider: 'provider', status: 'failed', from, to }, [10, 6, 2]],
      [{ from: '2026-10-30T00:00:00.0000004Z', to: '2026-10-30T00:00:00.0000014Z' }, [13]],
    ];
    for (const [query, expected] of cases) {
      const result = await page('ai-runs', query); assert.deepEqual(result.items.map(r => r.id), expected.map(rid), JSON.stringify(query)); assert.equal(result.total, expected.length);
    }
    assert.deepEqual(all.items.filter(r => r.provenance === 'simulated').map(r => r.id), [rid(10), rid(1)]);
    assert.deepEqual(all.items.filter(r => r.provenance === 'real').map(r => r.id), [rid(11), rid(2)]);
    assert.equal(all.items.filter(r => r.provenance === 'unknown').length, 11);
    const nullRow = all.items.find(r => r.id === rid(12))!;
    for (const key of ['jobId', 'capability', 'provider', 'model', 'promptVersion', 'status', 'latencyMs', 'errorCode', 'completedAt']) assert.equal(nullRow[key], null, key);
    const fullRow = all.items.find(r => r.id === rid(1))!;
    assert.equal(fullRow.jobId, jid(1)); assert.equal(fullRow.model, 'model'); assert.equal(fullRow.promptVersion, 'v1'); assert.equal(fullRow.latencyMs, 25); assert.equal(fullRow.completedAt, '2026-10-31T00:00:00.000Z');
    const rows = (await page('ai-runs', { from, to })).items;
    const stats = await new admin.PostgresAdminStatsReader(db.db).aiRunStats({ range: '24h', from: new Date(from), to: new Date(to) });
    const group = (row: Record<string, unknown>) => JSON.stringify([row.capability, row.provider, row.model, row.provenance]);
    const counts = new Map<string, number>(); for (const row of rows) counts.set(group(row), (counts.get(group(row)) ?? 0) + 1);
    assert.deepEqual([...counts].sort(), stats.map(row => [group({ ...row }), row.count]).sort());
    assert.deepEqual((await page('ai-runs', { page: '2', pageSize: '2' })).items.map(r => r.id), [rid(10), rid(9)]);
    assert.deepEqual(await page('ai-runs', { page: '99', pageSize: '2' }), { items: [], total: 15, page: 99, pageSize: 2 });
  });
  it('ADM-T61: schema whitelist exact keys and private seed contents absent on both real routes', async () => {
    for (const [route, rowSchema] of [['jobs', 'AdminJobRow'], ['ai-runs', 'AdminAiRunRow']] as const) {
      const response = await request(route); assert.equal(response.statusCode, 200);
      for (const row of response.json().items) assert.deepEqual(Object.keys(row).sort(), Object.keys(contract.$defs[rowSchema].properties).sort());
      for (const forbidden of [privateMarker, 'payload', 'result', 'errorMessage', 'inputSnapshot', 'outputSnapshot', 'costMetadata']) assert.ok(!response.body.includes(forbidden), forbidden);
    }
  });
  it('ADM-T86/T90: real auth rejects marketer/reviewer and disabled admin for both routes', async () => {
    for (const route of ['jobs', 'ai-runs']) for (const [token, status, code] of [[ownerA, 403, 'FORBIDDEN'], [reviewer, 403, 'FORBIDDEN'], [disabled, 401, 'UNAUTHORIZED']] as const) {
      const response = await request(route, {}, token); assert.equal(response.statusCode, status); assert.equal(response.json().code, code); assert.deepEqual(response.json().details, {});
    }
  });
  it('ADM-T61/D3: SQL logger proves whitelist, parameter binding, read-only repeatable-read and no DB writes', async () => {
    assert.equal(typeof admin.PostgresAdminOpsReader, 'function', 'Missing ops reader');
    const log: { query: string; params: unknown[] }[] = [];
    const reader = new admin.PostgresAdminOpsReader(drizzle(db.pool, { schema, logger: { logQuery: (query, params) => { log.push({ query, params }); } } }));
    const state = async () => (await db.pool.query(`select
      (select md5(string_agg(to_jsonb(j)::text, ',' order by id)) from jobs j) jobs,
      (select md5(string_agg(to_jsonb(a)::text, ',' order by id)) from ai_runs a) runs,
      (select count(*)::int from admin_audit_log) audit`)).rows;
    const before = await state();
    for (const [method, query] of [
      ['listJobs', { type: 'CONTROL_SCRIPT', status: 'RUNNING', userId: ownerA, from, to, page: 2, pageSize: 3 }],
      ['listAiRuns', { capability: "' OR true --", provider: 'p_%', status: 'succeeded', from, to, page: 2, pageSize: 3 }],
    ] as const) {
      log.length = 0; await reader[method](query);
      assert.equal(log.length, 4); assert.match(log[0].query, /begin.*isolation level repeatable read.*read only/i); assert.match(log[3].query, /commit/i);
      for (const statement of log.slice(1, 3)) {
        assert.match(statement.query, /select/i); assert.match(statement.query, /\$\d/); assert.ok(statement.params.length > 0);
        assert.ok(!/\bnow\s*\(|\b(payload|result|error_message|input_snapshot|output_snapshot|cost_metadata|insert|update|delete|truncate)\b/i.test(statement.query));
        assert.ok(!/select\s+\*/i.test(statement.query));
        assert.ok(!/\bconfig\b(?!"?\s*->>\s*'simulated')/i.test(statement.query));
        assert.ok(!statement.query.includes("' OR true --"));
      }
      assert.match(log[2].query, /order by.*created_at.*desc.*id.*desc/i);
      if (method === 'listAiRuns') assert.ok(log[1].params.includes("' OR true --"));
    }
    assert.deepEqual(await state(), before);
  });
  it('ADM-T60/T79: count and items retain one snapshot when another connection commits between them', async () => {
    assert.equal(typeof admin.PostgresAdminOpsReader, 'function', 'Missing ops reader');
    for (const method of ['listJobs', 'listAiRuns'] as const) {
      const client = await db.pool.connect(); let inserted = false; const id = randomUUID();
      const instrumented = Object.create(client) as typeof client;
      instrumented.query = (async (query: string | { text: string }, values?: unknown[]) => {
        const result = await client.query(query, values); const text = typeof query === 'string' ? query : query.text;
        if (/select count\(/i.test(text) && !inserted) {
          const settings = (await client.query(`select current_setting('transaction_isolation') isolation, current_setting('transaction_read_only') readonly`)).rows[0];
          assert.equal(settings.isolation, 'repeatable read'); assert.equal(settings.readonly, 'on');
          if (method === 'listJobs') await addJob(id, pA, 'CONTROL_SCRIPT', 'QUEUED', '2030-01-01T00:00:00Z');
          else await db.pool.query(`insert into ai_runs(id,project_id,created_at) values($1,$2,'2030-01-01')`, [id, pA]);
          inserted = true;
        }
        return result;
      }) as typeof client.query;
      try {
        const reader = new admin.PostgresAdminOpsReader(drizzle(instrumented, { schema }));
        const result = await reader[method]({ from: '2030-01-01T00:00:00Z', page: 1, pageSize: 20 });
        assert.equal(inserted, true); assert.equal(result.total, 0); assert.deepEqual(result.items, []);
        assert.equal((await reader[method]({ from: '2030-01-01T00:00:00Z', page: 1, pageSize: 20 })).total, 1);
      } finally { client.release(); await db.pool.query(method === 'listJobs' ? 'delete from jobs where id=$1' : 'delete from ai_runs where id=$1', [id]); }
    }
  });
  it('ADM-T61: unknown stored job_type is not silently excluded and send returns safe 500', async () => {
    const id = randomUUID(); await addJob(id, pA, 'PRIVATE_UNKNOWN_JOB', 'QUEUED', middle);
    try {
      const response = await request('jobs'); assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR'); assert.deepEqual(response.json().details, {});
      for (const marker of [privateMarker, 'PRIVATE_UNKNOWN_JOB', 'payload', 'result', 'error_message', 'ops.test']) assert.ok(!response.body.includes(marker));
    } finally { await db.pool.query('delete from jobs where id=$1', [id]); }
  });
});
