import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import { ChangeUserRole } from '../../server/src/modules/admin';
import { validateContract } from '../../contracts/runtime';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const cliUrl = new URL('../../server/src/modules/admin/adapters/inbound/cli/grant-first-admin.ts', import.meta.url);
async function owned(t: { after(action: () => Promise<void>): void }) {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_bootstrap_test').withUsername('recut_test').withPassword('owned-bootstrap-password').start();
  const context = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 6, idleTimeoutMs: 5000, statementTimeoutMs: 15000 });
  t.after(async () => { try { await context.close(); } finally { await container.stop(); } });
  await migrateDatabase(context); return { context, container };
}
async function user(db: DatabaseContext, role: string | null = null, status: string | null = null, email = randomUUID() + '@bootstrap.test') {
  const id = randomUUID(); await db.pool.query(`insert into users(id,email,full_name,role,status,created_at,updated_at)
    values($1,$2,'Private Name',$3,$4,'2026-01-01','2026-01-01')`, [id, email, role, status]); return id;
}
const snapshot = async (db: DatabaseContext) => ({ users: (await db.pool.query('select * from users order by id')).rows,
  audit: (await db.pool.query('select * from admin_audit_log order by id')).rows });
function feature(db: DatabaseContext, audit?: Pick<admin.AdminAuditRepository<admin.AdminGovernanceTx>, 'append'>) {
  assert.equal(typeof admin.GrantFirstAdmin, 'function', 'Missing GrantFirstAdmin use case');
  assert.equal(typeof admin.PostgresBootstrapUserWriter, 'function', 'Missing bootstrap SQL adapter');
  const writer = new admin.PostgresBootstrapUserWriter(db.db);
  return { writer, grant: new admin.GrantFirstAdmin(writer, audit ?? new admin.PostgresAdminAuditRepository(db.db)) };
}
async function cli() {
  assert.ok(existsSync(cliUrl), 'Missing grant-first-admin CLI entry');
  return import(cliUrl.href) as Promise<typeof import('../../server/src/modules/admin/adapters/inbound/cli/grant-first-admin')>;
}
function output() { const stdout: string[] = [], stderr: string[] = []; return { stdout, stderr,
  io: { stdout: (value: string) => { stdout.push(value); }, stderr: (value: string) => { stderr.push(value); } } }; }

test('ADM-T10/T12: CLI grants NULL role/status user, system audit validates; existing NULL-status admin prevents second grant', { timeout: 60000 }, async t => {
  const { context: db, container } = await owned(t); feature(db); const module = await cli();
  const target = await user(db), second = await user(db, 'reviewer', 'active'); const before = await snapshot(db); const out = output();
  assert.equal(await module.runGrantFirstAdmin(['--id', target], { DATABASE_URL: container.getConnectionUri() }, out.io), 0);
  assert.deepEqual(out.stdout, [target + '\n']); assert.deepEqual(out.stderr, []);
  const after = await snapshot(db); assert.equal(after.users.length, before.users.length); assert.equal(after.audit.length, 1);
  const changed = after.users.find(row => row.id === target)!; assert.equal(changed.role, 'admin'); assert.equal(changed.status, null);
  for (const key of ['id', 'email', 'full_name', 'avatar_url', 'created_at', 'status']) assert.deepEqual(changed[key], before.users.find(row => row.id === target)![key]);
  assert.ok(changed.updated_at > before.users.find(row => row.id === target)!.updated_at);
  const entry = after.audit[0]; assert.equal(entry.actor_kind, 'system'); assert.equal(entry.actor_user_id, null); assert.equal(entry.request_id, null);
  assert.equal(entry.target_user_id, target); assert.equal(entry.action, 'user.role_changed');
  assert.deepEqual(entry.before, { role: 'marketer' }); assert.deepEqual(entry.after, { role: 'admin' });
  validateContract('AuditEntry', { id: entry.id, actorId: null, actorKind: 'system', action: entry.action, targetUserId: target,
    before: entry.before, after: entry.after, reason: entry.reason, requestId: null, createdAt: entry.created_at.toISOString() });
  for (const id of [target, second]) {
    const previous = await snapshot(db), rejected = output();
    assert.equal(await module.runGrantFirstAdmin(['--id', id], { DATABASE_URL: container.getConnectionUri() }, rejected.io), 1);
    assert.deepEqual(await snapshot(db), previous); assert.deepEqual(rejected.stdout, []);
    assert.ok(!rejected.stderr.join('').includes(changed.email)); assert.ok(!rejected.stderr.join('').includes(target));
  }
});
test('ADM-T09/T11: nonexistent, disabled and ambiguous email fail without creation/unlock; email uses SQL bindings', { timeout: 60000 }, async t => {
  const { context: db } = await owned(t); const { grant } = feature(db);
  const disabled = await user(db, 'marketer', 'disabled');
  await user(db, 'marketer', 'active', 'Case@bootstrap.test'); await user(db, 'reviewer', 'active', 'case@bootstrap.test');
  for (const selector of [{ email: 'missing@bootstrap.test' }, { id: randomUUID() }, { id: disabled }, { email: 'CASE@bootstrap.test' }, { email: "' OR 1=1--" }]) {
    const before = await snapshot(db); await assert.rejects(grant.execute(selector)); assert.deepEqual(await snapshot(db), before);
  }
  const seen: { text: string; params: unknown[] }[] = [];
  const writer = new admin.PostgresBootstrapUserWriter(drizzle(db.pool, { schema, logger: { logQuery: (text, params) => { seen.push({ text, params }); } } }));
  const quoted = "' OR 1=1--";
  await assert.rejects(new admin.GrantFirstAdmin(writer, new admin.PostgresAdminAuditRepository(db.db)).execute({ email: quoted }));
  assert.ok(seen.some(row => row.params.includes(quoted))); assert.ok(seen.every(row => !row.text.includes(quoted)));
  assert.ok(seen.find(row => /for update/i.test(row.text))?.text.includes('order by'), 'ambiguous candidates are locked in deterministic id order');
});
test('ADM-T14: audit insert then exception rolls back grant, updated_at and audit row', { timeout: 60000 }, async t => {
  const { context: db } = await owned(t); const target = await user(db); const before = await snapshot(db);
  const real = new admin.PostgresAdminAuditRepository(db.db);
  const { grant } = feature(db, { append: async (tx, entry) => { await real.append(tx, entry); throw new Error('Private audit failure'); } });
  await assert.rejects(grant.execute({ id: target }), /Private audit failure/); assert.deepEqual(await snapshot(db), before);
});
test('ADM-T15: all existing admins disabled allows one active reviewer to become admin; no user is unlocked', { timeout: 60000 }, async t => {
  const { context: db } = await owned(t); const disabled = await user(db, 'admin', 'disabled');
  const target = await user(db, 'reviewer', 'active', 'reviewer@bootstrap.test'); const previous = await snapshot(db);
  assert.equal(await feature(db).grant.execute({ email: 'REVIEWER@bootstrap.test' }), target);
  const now = await snapshot(db); assert.deepEqual(now.users.find(row => row.id === disabled), previous.users.find(row => row.id === disabled));
  assert.equal(now.users.find(row => row.id === target)!.role, 'admin'); assert.equal(now.users.length, previous.users.length);
  assert.deepEqual(now.audit[0].before, { role: 'reviewer' }); assert.equal(now.audit.length, 1);
});
test('CLI real subprocess: explicit container-only env, actual success/refusal/usage exits, safe stdout/stderr', { timeout: 60000 }, async t => {
  const { context: db, container } = await owned(t); feature(db); await cli(); const target = await user(db);
  const uri = container.getConnectionUri(), parsed = new URL(uri);
  const env: NodeJS.ProcessEnv = { DATABASE_URL: uri };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']) if (process.env[key]) env[key] = process.env[key];
  const run = (args: string[]) => new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(cliUrl), ...args], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = ''; // @fastify/busboy augments stream.Readable with a 'limit' overload that hides 'data'; use the plain NodeJS stream interface.
    (child.stdout as NodeJS.ReadableStream).on('data', (chunk: Buffer) => { stdout += chunk; });
    (child.stderr as NodeJS.ReadableStream).on('data', (chunk: Buffer) => { stderr += chunk; });
    child.once('error', reject); child.once('close', code => { resolve({ code, stdout, stderr }); });
  });
  const success = await run(['--id', target]); assert.equal(success.code, 0); assert.equal(success.stdout, target + '\n'); assert.equal(success.stderr, '');
  const before = await snapshot(db); const refused = await run(['--id', target]); assert.equal(refused.code, 1); assert.equal(refused.stdout, '');
  const usage = await run(['--id', 'invalid']); assert.equal(usage.code, 2); assert.equal(usage.stdout, '');
  assert.deepEqual(await snapshot(db), before);
  for (const result of [success, refused, usage]) for (const secret of [uri, parsed.password, parsed.hostname, parsed.pathname.slice(1)])
    assert.ok(!result.stdout.includes(secret) && !result.stderr.includes(secret), 'subprocess must not expose connection details');
});
function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
for (const sessionDefault of ['repeatable read', 'serializable'] as const) {
  test(`ADM-T13 helper isolation: ${sessionDefault} session default still opens READ COMMITTED transaction`, { timeout: 60000 }, async t => {
    const { context: db } = await owned(t); const connection = await db.pool.connect();
    try {
      // Only the session default in this owned fixture changes; the expected
      // helper isolation must be independent of that default.
      await connection.query('set default_transaction_isolation to ' + "'" + sessionDefault + "'");
      assert.equal((await connection.query('show default_transaction_isolation')).rows[0].default_transaction_isolation, sessionDefault);
      const actual = await admin.withAdminGovernanceLock(drizzle(connection, { schema }), async tx =>
        (await tx.execute(sql`show transaction_isolation`)).rows[0].transaction_isolation);
      assert.equal(actual, 'read committed');
      assert.equal((await connection.query('show default_transaction_isolation')).rows[0].default_transaction_isolation, sessionDefault,
        'helper overrides its transaction only, not the session default');
    } finally { connection.release(); }
  });
}
test('ADM-T52/T58 API isolation regression: REPEATABLE READ waiter rechecks demoted actor and leaves one admin', { timeout: 60000 }, async t => {
  const { context: db } = await owned(t);
  const a = await user(db, 'admin', 'active'), b = await user(db, 'admin', 'active');
  const one = await db.pool.connect(), two = await db.pool.connect();
  const entered = deferred(), release = deferred(); let first: Promise<unknown> | undefined, second: Promise<unknown> | undefined;
  try {
    await two.query("set default_transaction_isolation to 'repeatable read'");
    assert.equal((await two.query('show default_transaction_isolation')).rows[0].default_transaction_isolation, 'repeatable read');
    const pidA = (await one.query('select pg_backend_pid() pid')).rows[0].pid, pidB = (await two.query('select pg_backend_pid() pid')).rows[0].pid;
    assert.notEqual(pidA, pidB);
    const writerA = new admin.PostgresAdminUserWriter(drizzle(one, { schema })), writerB = new admin.PostgresAdminUserWriter(drizzle(two, { schema }));
    const audit = new admin.PostgresAdminAuditRepository(db.db), reader = new admin.PostgresAdminUserReader(db.db);
    const roleA = new ChangeUserRole(writerA, audit, reader), roleB = new ChangeUserRole(writerB, audit, reader);
    const command = (actorId: string, targetUserId: string) => ({ actorId, targetUserId, value: 'marketer' as const,
      reason: 'Owned isolation regression fixture', requestId: randomUUID() });
    const beforeA = (await db.pool.query('select * from users where id=$1', [a])).rows[0];
    first = writerA.withGovernanceLock(async tx => { entered.resolve(); await release.promise; await roleA.executeInTransaction(tx, command(a, b)); });
    await Promise.race([entered.promise, first.then(() => assert.fail('Holder failed to enter'))]);
    second = roleB.execute(command(b, a)); const results = Promise.allSettled([first, second]);
    let observed = false;
    for (let attempt = 0; attempt < 1000; attempt++) {
      const locks = (await db.pool.query(`select pid,granted,classid::text hi,objid::text lo from pg_locks
        where locktype='advisory' and pid=any($1::int[])`, [[pidA, pidB]])).rows;
      const holder = locks.find(row => row.pid === pidA && row.granted), waiter = locks.find(row => row.pid === pidB && !row.granted);
      if (holder && waiter) {
        assert.equal(holder.hi, waiter.hi); assert.equal(holder.lo, waiter.lo);
        assert.equal(holder.hi, (admin.ADMIN_GOVERNANCE_LOCK >> 32n).toString());
        assert.equal(holder.lo, (admin.ADMIN_GOVERNANCE_LOCK & 0xffffffffn).toString()); observed = true; break;
      }
    }
    assert.equal(observed, true, 'Must observe the actual ungranted advisory waiter'); release.resolve();
    const settled = await results;
    const count = (await db.pool.query(`select count(*)::int n from users where role='admin' and coalesce(status,'active')='active'`)).rows[0].n;
    const auditRows = (await db.pool.query('select * from admin_audit_log')).rows;
    assert.equal(count, 1, JSON.stringify({ transactionResults: settled.map(result => result.status), activeAdmins: count, auditRows: auditRows.length }));
    assert.equal(settled[0].status, 'fulfilled'); assert.equal(settled[1].status, 'rejected');
    if (settled[1].status !== 'rejected') assert.fail('Waiting actor must be rejected after demotion');
    assert.ok(settled[1].reason instanceof admin.AdminUserChangeError, JSON.stringify({
      errorName: settled[1].reason?.name ?? null, errorCode: settled[1].reason?.code ?? settled[1].reason?.cause?.code ?? null,
    }));
    assert.equal(settled[1].reason.status, 403); assert.equal(settled[1].reason.code, 'FORBIDDEN');
    assert.deepEqual((await db.pool.query('select * from users where id=$1', [a])).rows[0], beforeA);
    assert.equal(auditRows.length, 1); assert.equal(auditRows[0].actor_user_id, a); assert.equal(auditRows[0].target_user_id, b);
    assert.deepEqual(auditRows[0].before, { role: 'admin' }); assert.deepEqual(auditRows[0].after, { role: 'marketer' });
  } finally {
    release.resolve(); await Promise.allSettled([first, second].filter((p): p is Promise<unknown> => p !== undefined)); one.release(); two.release();
  }
});
test('ADM-T13 isolation regression: REPEATABLE READ waiter must not grant a second active admin', { timeout: 60000 }, async t => {
  const { context: db } = await owned(t); feature(db);
  const a = await user(db), b = await user(db), one = await db.pool.connect(), two = await db.pool.connect();
  const entered = deferred(), release = deferred(); let first: Promise<unknown> | undefined, second: Promise<unknown> | undefined;
  try {
    // Owned fixture only: model a connection startup/session default which the
    // CLI accepts but the shared helper does not override. Never change shared DB.
    await two.query("set default_transaction_isolation to 'repeatable read'");
    assert.equal((await two.query('show transaction_isolation')).rows[0].transaction_isolation, 'repeatable read');
    const pidA = (await one.query('select pg_backend_pid() pid')).rows[0].pid, pidB = (await two.query('select pg_backend_pid() pid')).rows[0].pid;
    assert.notEqual(pidA, pidB);
    const writerA = new admin.PostgresBootstrapUserWriter(drizzle(one, { schema })), writerB = new admin.PostgresBootstrapUserWriter(drizzle(two, { schema }));
    const audit = new admin.PostgresAdminAuditRepository(db.db);
    const grantA = new admin.GrantFirstAdmin(writerA, audit), grantB = new admin.GrantFirstAdmin(writerB, audit);
    first = writerA.withGovernanceLock(async tx => { entered.resolve(); await release.promise; return grantA.executeInTransaction(tx, { id: a }); });
    await Promise.race([entered.promise, first.then(() => assert.fail('Holder failed to enter'))]);
    second = grantB.execute({ id: b });
    // Attach both rejection handlers before observing the waiter.
    const results = Promise.allSettled([first, second]);
    let observed = false;
    for (let attempt = 0; attempt < 1000; attempt++) {
      const locks = (await db.pool.query(`select pid,granted,classid::text hi,objid::text lo from pg_locks
        where locktype='advisory' and pid=any($1::int[])`, [[pidA, pidB]])).rows;
      const holder = locks.find(row => row.pid === pidA && row.granted), waiter = locks.find(row => row.pid === pidB && !row.granted);
      if (holder && waiter) { assert.equal(holder.hi, waiter.hi); assert.equal(holder.lo, waiter.lo); observed = true; break; }
    }
    assert.equal(observed, true, 'Must observe ungranted advisory waiter'); release.resolve();
    const settled = await results;
    const count = (await db.pool.query(`select count(*)::int n from users where role='admin' and coalesce(status,'active')='active'`)).rows[0].n;
    const auditCount = (await db.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n;
    assert.equal(count, 1, JSON.stringify({ transactionResults: settled.map(result => result.status), activeAdmins: count, auditRows: auditCount }));
    assert.equal(settled[0].status, 'fulfilled'); assert.equal(settled[1].status, 'rejected'); assert.equal(auditCount, 1);
  } finally {
    release.resolve(); await Promise.allSettled([first, second].filter((p): p is Promise<unknown> => p !== undefined)); one.release(); two.release();
  }
});
test('ADM-T13: two actual CLI transactions, observed advisory waiter, 20 deterministic repetitions', { timeout: 180000 }, async t => {
  const { context: db } = await owned(t); feature(db);
  const a = await user(db), b = await user(db); const one = await db.pool.connect(), two = await db.pool.connect();
  try {
    const pidA = (await one.query('select pg_backend_pid() pid')).rows[0].pid, pidB = (await two.query('select pg_backend_pid() pid')).rows[0].pid;
    assert.notEqual(pidA, pidB); const sqlA: string[] = [], sqlB: string[] = [];
    const writerA = new admin.PostgresBootstrapUserWriter(drizzle(one, { schema, logger: { logQuery: text => { sqlA.push(text); } } }));
    const writerB = new admin.PostgresBootstrapUserWriter(drizzle(two, { schema, logger: { logQuery: text => { sqlB.push(text); } } }));
    const audit = new admin.PostgresAdminAuditRepository(db.db);
    const firstCase = new admin.GrantFirstAdmin(writerA, audit), secondCase = new admin.GrantFirstAdmin(writerB, audit);
    for (let round = 0; round < 20; round++) {
      await db.pool.query(`update users set role=null where id=any($1::uuid[])`, [[a, b]]);
      const beforeB = (await db.pool.query('select * from users where id=$1', [b])).rows[0]; sqlA.length = 0; sqlB.length = 0;
      const entered = deferred(), release = deferred(); let first: Promise<unknown> | undefined, second: Promise<unknown> | undefined;
      try {
        first = writerA.withGovernanceLock(async tx => {
          assert.equal((await tx.execute(sql`show transaction_isolation`)).rows[0].transaction_isolation, 'read committed');
          entered.resolve(); await release.promise; return firstCase.executeInTransaction(tx, { id: a });
        });
        await Promise.race([entered.promise, first.then(() => assert.fail('Holder failed to enter'))]);
        second = secondCase.execute({ id: b }); const rejected = assert.rejects(second);
        let observed = false;
        for (let attempt = 0; attempt < 1000; attempt++) {
          const locks = (await db.pool.query(`select pid,granted,classid::text hi,objid::text lo,objsubid
            from pg_locks where locktype='advisory' and pid=any($1::int[])`, [[pidA, pidB]])).rows;
          const holder = locks.find(row => row.pid === pidA && row.granted), waiter = locks.find(row => row.pid === pidB && !row.granted);
          if (holder && waiter) {
            assert.equal(holder.hi, waiter.hi); assert.equal(holder.lo, waiter.lo); assert.equal(holder.objsubid, 1);
            assert.equal(holder.hi, (admin.ADMIN_GOVERNANCE_LOCK >> 32n).toString()); assert.equal(holder.lo, (admin.ADMIN_GOVERNANCE_LOCK & 0xffffffffn).toString());
            observed = true; break;
          }
        }
        assert.equal(observed, true, `round${round}: observe a real ungranted waiter`); release.resolve();
        assert.equal(await first, a); await rejected;
        for (const queries of [sqlA, sqlB]) {
          const lock = queries.findIndex(text => text.includes('pg_advisory_xact_lock')), target = queries.findIndex(text => /for update/i.test(text));
          const count = queries.findIndex(text => /count\(/i.test(text)); assert.ok(lock >= 0 && target > lock && count > target);
        }
        assert.equal((await db.pool.query(`select count(*)::int n from users where role='admin' and coalesce(status,'active')='active'`)).rows[0].n, 1);
        assert.deepEqual((await db.pool.query('select * from users where id=$1', [b])).rows[0], beforeB);
        assert.equal((await db.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n, round + 1);
        assert.equal((await db.pool.query('select count(*)::int n from admin_audit_log where target_user_id=$1', [b])).rows[0].n, 0);
      } finally { release.resolve(); await Promise.allSettled([first, second].filter((p): p is Promise<unknown> => p !== undefined)); }
    }
  } finally { one.release(); two.release(); }
});
