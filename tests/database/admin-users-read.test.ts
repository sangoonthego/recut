import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import type { UserListQuery } from '../../server/src/modules/admin/application/ports/user-reader';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
let container: StartedPostgreSqlContainer, context: DatabaseContext;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const query: UserListQuery = { page: 1, pageSize: 100, sort: 'createdAt_desc' };
const seen: { query: string; params: unknown[] }[] = [];
function reader() {
  assert.equal(typeof admin.PostgresAdminUserReader, 'function', 'Missing users SQL read-model');
  return new admin.PostgresAdminUserReader(drizzle(context.pool, { schema, logger: {
    logQuery: (query, params) => { seen.push({ query, params }); },
  } }));
}
const ids = async (q: UserListQuery) => (await reader().list(q)).items.map(row => row.id);
describe('Admin users read-model — owned PostgreSQL', { concurrency: false, timeout: 60000 }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_admin_users_test').withUsername('recut_test').withPassword('owned-users-only').start();
    context = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 4, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
    await migrateDatabase(context);
    // Tie creation time, case-folded email, and job activity deliberately. No TRUNCATE: append-only audit triggers forbid it.
    for (const [n, email, name, role, status, date] of [
      [1, 'Zed@users.test', 'Alpha Name', null, null, '2026-01-01'],
      [2, 'beta@users.test', 'BETA name', 'marketer', 'active', '2026-01-02'],
      [3, 'Beta@users.test', 'Gamma', 'reviewer', 'disabled', '2026-01-02'],
      [4, 'delta@users.test', null, 'admin', null, '2026-01-03'],
      [5, 'percent%literal@users.test', 'percent', null, 'disabled', '2026-01-04'],
      [6, 'under_score@users.test', 'under', 'reviewer', 'active', '2026-01-05'],
      [7, 'slash@users.test', 'Back\\Slash', 'admin', 'disabled', '2026-01-06'],
      [8, 'ordinary@users.test', 'ordinary', null, 'active', '2026-01-07'],
    ] as const) await context.pool.query(`insert into users(id,email,full_name,role,status,created_at,updated_at)
      values($1,$2,$3,$4,$5,$6,now())`, [id(n), email, name, role, status, date]);
    for (const [n, owner, status] of [[101, 1, 'DRAFT'], [102, 1, null], [103, 1, 'DRAFT'], [104, 2, 'ARCHIVED'], [105, 3, 'FAILED']] as const)
      await context.pool.query(`insert into projects(id,owner_user_id,idempotency_key,title,description,status,created_at,updated_at)
        values($1::uuid,$2,$1::text,'PRIVATE project','PRIVATE description',$3,now(),now())`, [id(n), id(owner), status]);
    for (const [project, status, date] of [[101, 'SUCCEEDED', '2026-10-01'], [101, 'FAILED_FINAL', '2026-10-04'],
      [102, 'FAILED_RETRYABLE', '2026-10-03'], [102, 'RUNNING', '2026-10-02'], [104, 'CANCELLED', '2026-10-05'],
      [105, 'QUEUED', '2026-10-05']] as const) await context.pool.query(`insert into jobs
        (id,project_id,job_type,status,idempotency_key,payload,result,error_message,created_at,updated_at)
        values($1::uuid,$2,'PRODUCT_PROFILE',$3,$1::text,'{"private":"payload"}','{"private":"result"}','PRIVATE error',$4,now())`,
      [randomUUID(), id(project), status, date]);
    for (const [project, status] of [[101, 'failed'], [101, 'succeeded'], [102, 'running'], [102, null], [105, 'failed']] as const)
      await context.pool.query(`insert into ai_runs(id,project_id,status,input_snapshot,output_snapshot,created_at)
        values($1,$2,$3,'{"private":"input"}','{"private":"output"}','2027-01-01')`, [randomUUID(), id(project), status]);
  });
  after(async () => { try { await context?.close(); } finally { await container?.stop(); } });

  it('ADM-T40/T69: email OR full_name case-insensitive search, literal percent underscore backslash and bound injection text', async () => {
    assert.deepEqual(await ids({ ...query, q: 'BETA' }), [id(2), id(3)]);
    assert.deepEqual(await ids({ ...query, q: 'alpha NAME' }), [id(1)]);
    for (const [q, expected] of [['%', [id(5)]], ['_', [id(6)]], ['\\', [id(7)]], ["' OR 1=1--", []]] as const) {
      seen.length = 0;
      assert.deepEqual(await ids({ ...query, q }), expected);
      assert.equal(seen.length, 1); assert.match(seen[0].query, /ilike.*escape/is);
      assert.ok(!seen[0].query.includes(q === '\\' ? 'Back\\Slash' : q === '%' ? 'percent%literal' : q === '_' ? 'under_score' : q));
      assert.ok(seen[0].params.some(value => typeof value === 'string' && value.includes(q === '\\' ? '\\\\' : q)), 'search remains a binding');
    }
    assert.equal((await reader().list({ ...query, q: 'BETA' })).total, 2);
    assert.equal((await reader().list({ ...query, q: '' })).total, 8);
  });
  it('ADM-T69: unrepresentable PostgreSQL NUL search is rejected before SQL binding, without stripping input', async () => {
    seen.length = 0;
    await assert.rejects(reader().list({ ...query, q: '\u0000' }));
    assert.equal(seen.length, 0, 'NUL must be rejected before any database query');
  });
  it('ADM-T41: SQL filters use effective NULL role/status, all enums and AND combination; bounded pagination', async () => {
    assert.deepEqual(await ids({ ...query, role: 'marketer' }), [id(8), id(5), id(2), id(1)]);
    assert.deepEqual(await ids({ ...query, role: 'reviewer' }), [id(6), id(3)]);
    assert.deepEqual(await ids({ ...query, role: 'admin' }), [id(7), id(4)]);
    assert.deepEqual(await ids({ ...query, status: 'active' }), [id(8), id(6), id(4), id(2), id(1)]);
    assert.deepEqual(await ids({ ...query, status: 'disabled' }), [id(7), id(5), id(3)]);
    const filtered = await reader().list({ ...query, role: 'marketer', status: 'active', q: 'users.test' });
    assert.deepEqual(filtered.items.map(row => row.id), [id(8), id(2), id(1)]); assert.equal(filtered.total, 3);
    assert.equal(filtered.items.at(-1)?.role, 'marketer'); assert.equal(filtered.items.at(-1)?.status, 'active');
    seen.length = 0;
    await assert.rejects(reader().list({ ...query, pageSize: 101 }));
    assert.equal(seen.length, 0, 'invalid size must fail before SQL');
  });
  it('ADM-T92: four SQL sorts, default, id ties and NULL last; activity is aggregated before page selection', async () => {
    const expected = {
      createdAt_desc: [8, 7, 6, 5, 4, 2, 3, 1], createdAt_asc: [1, 2, 3, 4, 5, 6, 7, 8],
      email_asc: [2, 3, 4, 8, 5, 7, 6, 1], lastActivityAt_desc: [2, 3, 1, 4, 5, 6, 7, 8],
    } as const;
    assert.deepEqual(await ids({ page: 1, pageSize: 100 }), expected.createdAt_desc.map(id));
    for (const sort of Object.keys(expected) as (keyof typeof expected)[]) {
      assert.deepEqual(await ids({ ...query, sort }), expected[sort].map(id));
      const pages: string[] = [];
      for (let page = 1; page <= 4; page++) {
        const result = await reader().list({ page, pageSize: 2, sort });
        assert.equal(result.total, 8); pages.push(...result.items.map(row => row.id));
      }
      assert.deepEqual(pages, expected[sort].map(id)); assert.equal(new Set(pages).size, 8);
    }
    const empty = await reader().list({ ...query, page: 2 }); assert.equal(empty.total, 8); assert.deepEqual(empty.items, []);
    seen.length = 0;
    await assert.rejects(reader().list({ ...query, sort: 'unknown' as UserListQuery['sort'] })); assert.equal(seen.length, 0);
  });
  it('ADM-T78: detail counts independent projects/jobs/AI without fanout, UNKNOWN group, UTC and no private contents', async () => {
    const detail = await reader().get(id(1)); assert.ok(detail);
    assert.deepEqual(detail, { id: id(1), email: 'Zed@users.test', fullName: 'Alpha Name', role: 'marketer', status: 'active',
      createdAt: new Date('2026-01-01Z'), lastActivityAt: new Date('2026-10-04Z'), projectCount: 3,
      projectsByStatus: { DRAFT: 2, UNKNOWN: 1 }, jobs: { total: 4, failed: 1 }, aiRuns: { total: 4, failed: 1 } });
    assert.ok(!JSON.stringify(detail).includes('PRIVATE')); assert.ok(!JSON.stringify(detail).includes('snapshot'));
    const empty = await reader().get(id(4)); assert.ok(empty); assert.equal(empty.fullName, null);
    assert.equal(empty.lastActivityAt, null); assert.equal(empty.projectCount, 0); assert.deepEqual(empty.projectsByStatus, {});
    assert.deepEqual(empty.jobs, { total: 0, failed: 0 }); assert.deepEqual(empty.aiRuns, { total: 0, failed: 0 });
    assert.equal(await reader().get(randomUUID()), null);
  });
  it('ADM-T78: page+total+projectCount+lastActivityAt execute one aggregate SQL statement for 1 and 8 users', async () => {
    for (const pageSize of [1, 100]) {
      seen.length = 0;
      const result = await reader().list({ ...query, sort: 'createdAt_asc', pageSize });
      assert.equal(seen.length, 1); assert.equal(result.total, 8);
      assert.equal(result.items[0].projectCount, 3); assert.deepEqual(result.items[0].lastActivityAt, new Date('2026-10-04Z'));
      assert.ok(!/\b(insert|update|delete|truncate)\b/i.test(seen[0].query));
      assert.ok(!/\b(payload|result|input_snapshot|output_snapshot|description|title|error_message)\b/i.test(seen[0].query));
    }
  });
});
