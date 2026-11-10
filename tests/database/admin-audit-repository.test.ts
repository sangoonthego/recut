import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import type { AuditEntryRecord } from '../../server/src/modules/admin/application/ports/audit-repository';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
let container: StartedPostgreSqlContainer, context: DatabaseContext;
const actorA = randomUUID(), actorB = randomUUID(), targetA = randomUUID(), targetB = randomUUID();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (change: Partial<AuditEntryRecord> = {}): AuditEntryRecord => ({ id: randomUUID(), actorId: actorA,
  actorKind: 'user', action: 'user.status_changed', targetUserId: targetA, before: { status: 'active' }, after: { status: 'disabled' },
  reason: 'Owned audit transaction fixture', requestId: null, createdAt: new Date('2000-01-01T00:00:00Z'), ...change });
function feature() {
  assert.equal(typeof admin.PostgresAdminAuditRepository, 'function', 'Missing Postgres audit adapter');
  assert.equal(typeof admin.withAdminGovernanceLock, 'function', 'Missing admin governance transaction helper');
  return { repo: new admin.PostgresAdminAuditRepository(context.db), lock: admin.withAdminGovernanceLock };
}
function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }

describe('Admin audit repository — owned SQL proof', { concurrency: false, timeout: 60000 }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_audit_repository_test').withUsername('recut_test').withPassword('owned-audit-only').start();
    context = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 6, idleTimeoutMs: 5000, statementTimeoutMs: 10000 });
    await migrateDatabase(context);
    for (const user of [actorA, actorB, targetA, targetB]) await context.pool.query(
      'insert into users (id,email,created_at,updated_at) values ($1,$2,now(),now())', [user, user + '@audit.test']);
  });
  after(async () => { try { await context?.close(); } finally { await container?.stop(); } });

  it('ADM-T67: append uses the caller transaction; rollback removes audit while commit persists it', async () => {
    const { repo, lock } = feature(); const rolledBack = record();
    await assert.rejects(lock(context.db, async tx => {
      await repo.append(tx, rolledBack);
      assert.equal((await tx.select().from(schema.adminAuditLog).where(eq(schema.adminAuditLog.id, rolledBack.id))).length, 1);
      assert.equal((await context.pool.query('select id from admin_audit_log where id=$1', [rolledBack.id])).rowCount, 0);
      throw new Error('intentional caller rollback');
    }), /intentional caller rollback/);
    assert.equal((await context.pool.query('select id from admin_audit_log where id=$1', [rolledBack.id])).rowCount, 0);
    const committed = record(); await lock(context.db, tx => repo.append(tx, committed));
    assert.equal((await context.pool.query('select id from admin_audit_log where id=$1', [committed.id])).rowCount, 1);
  });

  it('ADM-T68: two real connections serialize on one advisory key, proven by granted/waiting pg_locks', async () => {
    const { lock } = feature();
    const one = await context.pool.connect(), two = await context.pool.connect();
    const firstEntered = deferred(), release = deferred(); let secondEntered = false;
    let first: Promise<unknown> | undefined, second: Promise<unknown> | undefined;
    try {
      const pidA = (await one.query('select pg_backend_pid() pid')).rows[0].pid;
      const pidB = (await two.query('select pg_backend_pid() pid')).rows[0].pid;
      assert.notEqual(pidA, pidB);
      first = lock(drizzle(one, { schema }), async tx => {
        assert.equal((await tx.execute(sql`select pg_backend_pid() pid`)).rows[0].pid, pidA);
        firstEntered.resolve(); await release.promise;
      });
      await Promise.race([firstEntered.promise, first.then(() => assert.fail('First callback did not hold transaction'))]);
      second = lock(drizzle(two, { schema }), async () => { secondEntered = true; });
      let observed = false;
      for (let attempt = 0; attempt < 1000; attempt++) {
        const rows = (await context.pool.query(`select pid,granted,classid::text hi,objid::text lo,objsubid
          from pg_locks where locktype='advisory' and pid=any($1::int[])`, [[pidA, pidB]])).rows;
        const holder = rows.find(row => row.pid === pidA && row.granted);
        const waiter = rows.find(row => row.pid === pidB && !row.granted);
        if (holder && waiter) {
          assert.equal(holder.hi, waiter.hi); assert.equal(holder.lo, waiter.lo);
          assert.equal(holder.objsubid, 1); assert.equal(waiter.objsubid, 1);
          assert.equal(holder.hi, (admin.ADMIN_GOVERNANCE_LOCK >> 32n).toString());
          assert.equal(holder.lo, (admin.ADMIN_GOVERNANCE_LOCK & 0xffffffffn).toString());
          assert.equal(secondEntered, false); observed = true; break;
        }
      }
      assert.equal(observed, true, 'Must observe a real advisory holder and ungranted waiter; no sleep/time inference');
      release.resolve(); await Promise.all([first, second]); assert.equal(secondEntered, true);
    } finally {
      release.resolve(); await Promise.allSettled([first, second].filter((p): p is Promise<unknown> => p !== undefined));
      one.release(); two.release();
    }
  });

  it('ADM-T68: an existing transaction cannot enter the governance helper after taking earlier locks', async () => {
    const { lock } = feature(); let entered = false;
    await context.db.transaction(async tx => {
      await assert.rejects(lock(tx as unknown as typeof context.db, async () => { entered = true; }), /root database context/);
    });
    assert.equal(entered, false);
  });

  it('ADM-T62: real SQL applies all filters, stable ordering, [from,to) boundaries and pagination with bindings', async () => {
    const { repo, lock } = feature();
    const entries = [
      record({ id: id(101), createdAt: new Date('2026-01-01T23:59:59Z') }),
      record({ id: id(102), createdAt: new Date('2026-01-02T00:00:00Z') }),
      record({ id: id(103), createdAt: new Date('2026-01-02T12:00:00Z') }),
      record({ id: id(104), createdAt: new Date('2026-01-02T12:00:00Z') }),
      record({ id: id(105), actorId: actorB, targetUserId: targetB, action: 'user.role_changed', createdAt: new Date('2026-01-02T18:00:00Z') }),
      record({ id: id(106), actorKind: 'system', actorId: null, action: 'user.role_changed', createdAt: new Date('2026-01-02T21:00:00Z') }),
      record({ id: id(107), createdAt: new Date('2026-01-03T00:00:00Z') }),
    ];
    await lock(context.db, async tx => { for (const entry of entries) await repo.append(tx, entry); });
    const query = { from: '2026-01-02T00:00:00Z', to: '2026-01-03T00:00:00Z', page: 1, pageSize: 2 };
    assert.deepEqual((await repo.list(query)).items.map(row => row.id), [id(106), id(105)]);
    const page2 = await repo.list({ ...query, page: 2 });
    assert.equal(page2.total, 5); assert.deepEqual(page2.items.map(row => row.id), [id(104), id(103)]);
    assert.deepEqual((await repo.list({ ...query, page: 3 })).items.map(row => row.id), [id(102)]);
    const empty = await repo.list({ ...query, page: 4 }); assert.equal(empty.total, 5); assert.deepEqual(empty.items, []);
    const all = { ...query, pageSize: 100 };
    assert.deepEqual((await repo.list({ ...all, actorId: actorA })).items.map(row => row.id), [id(104), id(103), id(102)]);
    assert.deepEqual((await repo.list({ ...all, targetUserId: targetB })).items.map(row => row.id), [id(105)]);
    assert.deepEqual((await repo.list({ ...all, action: 'user.status_changed' })).items.map(row => row.id), [id(104), id(103), id(102)]);
    assert.deepEqual((await repo.list({ ...all, actorId: actorA, targetUserId: targetA, action: 'user.status_changed' })).items.map(row => row.id), [id(104), id(103), id(102)]);
    assert.equal((await repo.list(all)).items[0].actorId, null);
    const seen: { query: string; params: unknown[] }[] = [];
    const reader = new admin.PostgresAdminAuditRepository(drizzle(context.pool, { schema, logger: {
      logQuery: (text, params) => { seen.push({ query: text, params }); },
    } }));
    await reader.list({ ...all, actorId: actorA });
    assert.ok(seen.some(item => item.params.includes(actorA) && /\$\d/.test(item.query)));
    assert.ok(seen.every(item => !item.query.includes(actorA)), 'Filter values are bindings, never SQL text');
  });

  it('ADM-T62: sub-microsecond bounds preserve exact interval membership instead of timestamp rounding', async () => {
    const { repo, lock } = feature();
    assert.equal((await context.pool.query(`select datetime_precision from information_schema.columns
      where table_schema='public' and table_name='admin_audit_log' and column_name='created_at'`)).rows[0].datetime_precision, 6);
    for (const [rowId, timestamp] of [
      [id(201), '2031-01-01T00:00:00.000000Z'], [id(202), '2031-01-01T00:00:00.000001Z'],
      [id(203), '2031-01-02T00:00:00.000000Z'], [id(204), '2031-01-01T23:59:59.999999Z'],
    ]) {
      await lock(context.db, tx => tx.insert(schema.adminAuditLog).values({ id: rowId, actorUserId: actorA,
        actorKind: 'user', action: 'user.status_changed', targetUserId: targetA, before: { status: 'active' },
        after: { status: 'disabled' }, reason: 'Owned microsecond boundary fixture', createdAt: sql`${timestamp}::timestamptz` }));
    }
    const query = { page: 1, pageSize: 20 };
    assert.deepEqual((await repo.list({ ...query, from: '2031-01-01T00:00:00.0000004Z',
      to: '2031-01-01T00:00:00.0000014Z' })).items.map(row => row.id), [id(202)]);
    assert.deepEqual((await repo.list({ ...query, from: '2031-01-01T23:59:59.9999994Z',
      to: '2031-01-02T00:00:00.0000004Z' })).items.map(row => row.id), [id(203)]);
    assert.deepEqual((await repo.list({ ...query, from: '2031-01-01T00:00:00.000000000Z',
      to: '2031-01-01T00:00:00.000001000Z' })).items.map(row => row.id), [id(201)]);
  });
});
