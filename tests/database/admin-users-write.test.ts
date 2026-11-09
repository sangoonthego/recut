import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';
import * as admin from '../../server/src/modules/admin';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { composeBackend } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { validateContract } from '../../contracts/runtime';

delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
let container: StartedPostgreSqlContainer, context: DatabaseContext;
const reason = 'Private owned fixture reason';
async function owned() {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_admin_writes_test').withUsername('recut_test').withPassword('owned-admin-write-only').start();
  const context = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 15000 });
  await migrateDatabase(context); return { container, context };
}
async function user(db: DatabaseContext, role: string | null = 'marketer', status: string | null = 'active') {
  const id = randomUUID();
  await db.pool.query(`insert into users(id,email,full_name,role,status,created_at,updated_at)
    values($1,$2,'Private Name',$3,$4,'2026-01-01','2026-01-01')`, [id, id + '@private.test', role, status]);
  return id;
}
function feature(db = context, audit?: { append: admin.AdminAuditRepository<admin.AdminGovernanceTx>['append'] }) {
  assert.equal(typeof admin.PostgresAdminUserWriter, 'function', 'Missing users write adapter');
  assert.equal(typeof admin.ChangeUserStatus, 'function', 'Missing status use-case');
  assert.equal(typeof admin.ChangeUserRole, 'function', 'Missing role use-case');
  const writer = new admin.PostgresAdminUserWriter(db.db), reader = new admin.PostgresAdminUserReader(db.db);
  const repository = audit ?? new admin.PostgresAdminAuditRepository(db.db);
  return { writer, status: new admin.ChangeUserStatus(writer, repository, reader), role: new admin.ChangeUserRole(writer, repository, reader) };
}
const command = (actorId: string, targetUserId: string, value: string) => ({ actorId, targetUserId, value, reason, requestId: randomUUID() });
const rows = async (db: DatabaseContext, ids: string[]) => (await db.pool.query('select * from users where id=any($1::uuid[]) order by id', [ids])).rows;
const audits = async (db: DatabaseContext, target: string) => (await db.pool.query('select * from admin_audit_log where target_user_id=$1 order by created_at,id', [target])).rows;
function http(db = context) {
  const foundation = new PostgresFoundationRepository(db.db);
  const composition = composeBackend(db.db, foundation, {});
  return buildFastifyApp(composition.services, { mode: 'dev',
    verifier: { verify: async token => ({ kind: 'verified', principal: { subject: token } }) }, userRepository: foundation }, false);
}
describe('Admin writes — owned PostgreSQL and real HTTP user provisioning', { concurrency: false, timeout: 180000 }, () => {
  before(async () => { ({ container, context } = await owned()); });
  after(async () => { try { await context?.close(); } finally { await container?.stop(); } });
  it('ADM-T43/T44/T50/T51/T57/T64: status/role PATCH, next request auth, effective NULL audits and unchanged private columns', async t => {
    const actor = await user(context, 'admin', null), target = await user(context, null, null), other = await user(context, 'admin');
    const before = (await rows(context, [target]))[0]; const app = http(); t.after(() => app.close());
    for (const [kind, value, effective] of [['status', 'disabled', 'active'], ['status', 'active', 'disabled'],
      ['role', 'admin', 'marketer'], ['role', 'marketer', 'admin']] as const) {
      const requestId = randomUUID();
      const response = await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${target}/${kind}`,
        headers: { authorization: `Bearer ${actor}`, 'x-request-id': requestId }, payload: { [kind]: value, reason } });
      assert.equal(response.statusCode, 200); validateContract('AdminUserRow', response.json()); assert.equal(response.json()[kind], value);
      const entries = await audits(context, target); assert.equal(entries.length, kind === 'status' ? value === 'disabled' ? 1 : 2 : value === 'admin' ? 3 : 4);
      const entry = entries.at(-1)!;
      assert.deepEqual(entry.before, { [kind]: effective }); assert.deepEqual(entry.after, { [kind]: value });
      assert.equal(entry.actor_user_id, actor); assert.equal(entry.actor_kind, 'user'); assert.equal(entry.request_id, requestId);
      assert.equal(entry.action, `user.${kind}_changed`); assert.equal(entry.reason, reason);
      const next = await app.inject({ url: '/api/v1/me', headers: { authorization: `Bearer ${target}` } });
      assert.equal(next.statusCode, kind === 'status' && value === 'disabled' ? 401 : 200);
      const now = (await rows(context, [target]))[0];
      for (const key of ['id', 'email', 'full_name', 'avatar_url', 'created_at']) assert.deepEqual(now[key], before[key]);
      assert.ok(now.updated_at > before.updated_at);
    }
    const demoted = await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${other}/role`,
      headers: { authorization: `Bearer ${actor}` }, payload: { role: 'marketer', reason } });
    assert.equal(demoted.statusCode, 200); assert.equal((await audits(context, other)).length, 1);
    assert.equal((await context.pool.query(`select count(*)::int n from users where role='admin' and coalesce(status,'active')='active'`)).rows[0].n, 1);
    const log = await app.inject({ url: '/api/v1/admin/audit-log?targetUserId=' + target, headers: { authorization: `Bearer ${actor}` } });
    assert.equal(log.statusCode, 200); validateContract('AdminAuditLogPage', log.json()); assert.equal(log.json().total, 4);
  });
  it('ADM-T45/T47/T48/T53/T54/T55/T64: real SQL failures preserve both user rows and all audit rows', async t => {
    feature();
    const actor = await user(context, 'admin'), target = await user(context, null, null);
    const disabled = await user(context, 'admin', 'disabled'), marketer = await user(context);
    const app = http(); t.after(() => app.close());
    for (const [caller, id, kind, value, why, code, status] of [
      [disabled, target, 'role', 'admin', reason, 'UNAUTHORIZED', 401],
      [marketer, target, 'role', 'admin', reason, 'FORBIDDEN', 403],
      [actor, randomUUID(), 'role', 'admin', reason, 'NOT_FOUND', 404],
      [actor, actor, 'role', 'admin', reason, 'SELF_MODIFICATION_FORBIDDEN', 409],
      [actor, actor, 'status', 'active', reason, 'SELF_MODIFICATION_FORBIDDEN', 409],
      [actor, target, 'role', 'marketer', reason, 'ROLE_UNCHANGED', 409],
      [actor, target, 'status', 'active', reason, 'STATUS_UNCHANGED', 409],
      [actor, disabled, 'status', 'disabled', reason, 'STATUS_UNCHANGED', 409],
      [actor, target, 'role', 'reviewer', reason, 'VALIDATION_ERROR', 422],
      [actor, target, 'status', 'disabled', 'too short', 'VALIDATION_ERROR', 422],
      [actor, target, 'status', 'disabled', reason + '\u0000', 'VALIDATION_ERROR', 422],
    ] as const) {
      const before = await rows(context, [actor, target, disabled, marketer]);
      const auditBefore = (await context.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n;
      const response = await app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${id}/${kind}`,
        headers: { authorization: `Bearer ${caller}` }, payload: { [kind]: value, reason: why } });
      assert.equal(response.statusCode, status); assert.equal(response.json().code, code); assert.deepEqual(response.json().details, {});
      assert.deepEqual(await rows(context, [actor, target, disabled, marketer]), before);
      assert.equal((await context.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n, auditBefore);
    }
  });
  it('ADM-T56/T64: audit failure AFTER insert rolls back BOTH role/status updates and audit inserts', async () => {
    const actor = await user(context, 'admin'), target = await user(context, null, null);
    const realAudit = new admin.PostgresAdminAuditRepository(context.db);
    const f = feature(context, { append: async (tx, entry) => { await realAudit.append(tx, entry); throw new Error('Private audit failure'); } });
    for (const [kind, value] of [['role', 'admin'], ['status', 'disabled']] as const) {
      const before = await rows(context, [actor, target]); const previous = await audits(context, target);
      await assert.rejects(f[kind].execute(command(actor, target, value) as never), /Private audit failure/);
      assert.deepEqual(await rows(context, [actor, target]), before); assert.deepEqual(await audits(context, target), previous);
    }
  });
  it('ADM-T64/D12: actor is re-read in transaction, including missing/demoted/disabled actor before target access', async () => {
    const target = await user(context), missing = randomUUID(), disabled = await user(context, 'admin', 'disabled'), demoted = await user(context);
    for (const [actor, code] of [[missing, 'UNAUTHORIZED'], [disabled, 'UNAUTHORIZED'], [demoted, 'FORBIDDEN']] as const) {
      const f = feature(); const before = await rows(context, [target]);
      await assert.rejects(f.role.execute(command(actor, target, 'admin') as never), (error: unknown) => error instanceof admin.AdminUserChangeError && error.code === code);
      assert.deepEqual(await rows(context, [target]), before); assert.equal((await audits(context, target)).length, 0);
    }
  });
  it('ADM-T58: unchanged governance helper transaction uses READ COMMITTED', async () => {
    const isolation = await admin.withAdminGovernanceLock(context.db, async tx => (await tx.execute(sql`show transaction_isolation`)).rows[0].transaction_isolation);
    assert.equal(isolation, 'read committed');
  });
});

function deferred() { let resolve!: () => void; const promise = new Promise<void>(r => { resolve = r; }); return { promise, resolve }; }
for (const kind of ['status', 'role'] as const) {
  it(`ADM-${kind === 'status' ? 'T46' : 'T52'}/T58/T64: two actual connections, observed advisory waiter, 20 deterministic repetitions`, { timeout: 180000 }, async () => {
    const ownedDb = await owned(), db = ownedDb.context;
    try {
      feature(db);
      const a = await user(db, 'admin'), b = await user(db, 'admin');
      const one = await db.pool.connect(), two = await db.pool.connect();
      try {
        const pidA = (await one.query('select pg_backend_pid() pid')).rows[0].pid;
        const pidB = (await two.query('select pg_backend_pid() pid')).rows[0].pid; assert.notEqual(pidA, pidB);
        const sqlA: string[] = [], sqlB: string[] = [];
        const rootA = drizzle(one, { schema, logger: { logQuery: text => { sqlA.push(text); } } });
        const rootB = drizzle(two, { schema, logger: { logQuery: text => { sqlB.push(text); } } });
        const writerA = new admin.PostgresAdminUserWriter(rootA), writerB = new admin.PostgresAdminUserWriter(rootB);
        const audit = new admin.PostgresAdminAuditRepository(db.db), reader = new admin.PostgresAdminUserReader(db.db);
        const firstCase = kind === 'status' ? new admin.ChangeUserStatus(writerA, audit, reader) : new admin.ChangeUserRole(writerA, audit, reader);
        const secondCase = kind === 'status' ? new admin.ChangeUserStatus(writerB, audit, reader) : new admin.ChangeUserRole(writerB, audit, reader);
        for (let round = 0; round < 20; round++) {
          await db.pool.query(`update users set role='admin',status='active' where id=any($1::uuid[])`, [[a, b]]);
          const beforeA = (await rows(db, [a]))[0]; sqlA.length = 0; sqlB.length = 0;
          const entered = deferred(), release = deferred();
          let first: Promise<unknown> | undefined, second: Promise<unknown> | undefined;
          try {
            first = writerA.withGovernanceLock(async tx => {
              assert.equal((await tx.execute(sql`show transaction_isolation`)).rows[0].transaction_isolation, 'read committed');
              entered.resolve(); await release.promise;
              await firstCase.executeInTransaction(tx, command(a, b, kind === 'status' ? 'disabled' : 'marketer') as never);
            });
            await Promise.race([entered.promise, first.then(() => assert.fail('holder failed to enter'))]);
            second = secondCase.execute(command(b, a, kind === 'status' ? 'disabled' : 'marketer') as never);
            const rejected = assert.rejects(second, (error: unknown) => error instanceof admin.AdminUserChangeError
              && error.status === (kind === 'status' ? 401 : 403) && error.code === (kind === 'status' ? 'UNAUTHORIZED' : 'FORBIDDEN'));
            let observed = false;
            for (let attempt = 0; attempt < 1000; attempt++) {
              const locks = (await db.pool.query(`select pid,granted,classid::text hi,objid::text lo,objsubid
                from pg_locks where locktype='advisory' and pid=any($1::int[])`, [[pidA, pidB]])).rows;
              const holder = locks.find(row => row.pid === pidA && row.granted), waiter = locks.find(row => row.pid === pidB && !row.granted);
              if (holder && waiter) {
                assert.equal(holder.hi, waiter.hi); assert.equal(holder.lo, waiter.lo); assert.equal(holder.objsubid, 1);
                assert.equal(holder.hi, (admin.ADMIN_GOVERNANCE_LOCK >> 32n).toString());
                assert.equal(holder.lo, (admin.ADMIN_GOVERNANCE_LOCK & 0xffffffffn).toString()); observed = true; break;
              }
            }
            assert.equal(observed, true, `round ${round}: must observe ungranted advisory waiter`);
            release.resolve(); await first; await rejected;
            const lockIndex = sqlA.findIndex(text => text.includes('pg_advisory_xact_lock'));
            const targetIndex = sqlA.findIndex(text => /for update/i.test(text));
            const actorIndex = sqlA.findIndex(text => /from "users"/i.test(text) && !/for update/i.test(text));
            assert.ok(lockIndex >= 0 && actorIndex > lockIndex && targetIndex > actorIndex, 'lock then NEW actor statement then row lock');
            assert.ok(!sqlB.some(text => /for update/i.test(text)), 'loser fails fresh actor recheck before target lock');
            assert.equal((await db.pool.query(`select count(*)::int n from users where role='admin' and coalesce(status,'active')='active'`)).rows[0].n, 1);
            assert.deepEqual((await rows(db, [a]))[0], beforeA, 'losing operation never changes its target');
            assert.equal((await audits(db, a)).length, 0); assert.equal((await audits(db, b)).length, round + 1);
          } finally {
            release.resolve(); await Promise.allSettled([first, second].filter((p): p is Promise<unknown> => p !== undefined));
          }
        }
      } finally { one.release(); two.release(); }
    } finally { try { await db.close(); } finally { await ownedDb.container.stop(); } }
  });
}
