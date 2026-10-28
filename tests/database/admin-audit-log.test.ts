import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { databaseConfig } from '../../server/src/shared/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

// Never permit an inherited shared URL to become a test fixture.
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const username = 'recut_audit_runtime';
let container: StartedPostgreSqlContainer;
let runtime: DatabaseContext;
const actor = randomUUID(), target = randomUUID();

function contextFor(database: string): DatabaseContext {
  const uri = new URL(container.getConnectionUri());
  uri.pathname = '/' + database;
  // The exact runtime config -> client/Pool route, with only a container-owned URL.
  return createDatabaseContext(databaseConfig({ DATABASE_URL: uri.href, DATABASE_POOL_MAX: '4' }));
}
async function requireAudit(context = runtime) {
  const result = await context.pool.query("select to_regclass('public.admin_audit_log')::text as name");
  assert.equal(result.rows[0].name, 'admin_audit_log', 'Missing approved admin_audit_log table');
}
async function user(context: DatabaseContext, id: string) {
  await context.pool.query('insert into users (id,email,created_at,updated_at) values ($1,$2,now(),now())', [id, id + '@audit.test']);
}
async function insertAudit(overrides: Record<string, unknown> = {}) {
  const row = { id: randomUUID(), actor_user_id: actor, actor_kind: 'user', action: 'user.status_changed',
    target_user_id: target, before: { status: 'active' }, after: { status: 'disabled' }, reason: 'Approved audit fixture',
    request_id: null, created_at: new Date('2026-10-28T00:00:00Z'), ...overrides };
  await runtime.pool.query(`insert into admin_audit_log
    (id,actor_user_id,actor_kind,action,target_user_id,before,after,reason,request_id,created_at)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, Object.values(row));
  return row.id;
}

describe('Admin audit log — owned PostgreSQL and production database factory', { concurrency: false }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_audit_test').withUsername(username).withPassword('owned-audit-test-only').start();
    runtime = contextFor('recut_audit_test');
    await migrateDatabase(runtime);
    await user(runtime, actor); await user(runtime, target);
  });
  after(async () => { try { await runtime?.close(); } finally { await container?.stop(); } });

  it('ADM-D01: a fresh PostgreSQL 18 database applies exactly seven migrations and the audit table', async () => {
    assert.match((await runtime.pool.query('select version() as version')).rows[0].version, /PostgreSQL 18/);
    await requireAudit();
    assert.equal((await runtime.pool.query("select count(*)::int n from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")).rows[0].n, 24);
    assert.equal((await runtime.pool.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n, 7);
    await migrateDatabase(runtime);
    assert.equal((await runtime.pool.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n, 7);
  });

  it('ADM-D01: upgrading a real 0005 database preserves its applied prefix and existing user', async () => {
    await runtime.pool.query('create database recut_audit_upgrade');
    const upgrade = contextFor('recut_audit_upgrade');
    const tempRoot = realpathSync(tmpdir());
    const folder = mkdtempSync(join(tempRoot, 'recut-audit-prefix-'));
    try {
      mkdirSync(join(folder, 'meta'));
      const canonical = resolve('database/migrations');
      const journal = JSON.parse(readFileSync(join(canonical, 'meta/_journal.json'), 'utf8'));
      const prefix = { ...journal, entries: journal.entries.slice(0, 6) };
      assert.equal(prefix.entries[5].tag, '0005_006_export');
      writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(prefix));
      for (const entry of prefix.entries) copyFileSync(join(canonical, entry.tag + '.sql'), join(folder, entry.tag + '.sql'));
      await migrateDatabase(upgrade, folder);
      const oldRows = (await upgrade.pool.query('select hash,created_at from drizzle.__drizzle_migrations order by id')).rows;
      assert.equal(oldRows.length, 6);
      const oldUser = randomUUID(); await user(upgrade, oldUser);
      await migrateDatabase(upgrade);
      await requireAudit(upgrade);
      const rows = (await upgrade.pool.query('select hash,created_at from drizzle.__drizzle_migrations order by id')).rows;
      assert.equal(rows.length, 7);
      assert.deepEqual(rows.slice(0, 6), oldRows);
      assert.equal((await upgrade.pool.query('select id from users where id=$1', [oldUser])).rowCount, 1);
    } finally {
      await upgrade.close();
      assert.equal(dirname(realpathSync(folder)), tempRoot, 'Cleanup stays in owned OS temp root');
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('ADM-T63: direct UPDATE DELETE TRUNCATE are rejected for the runtime connection role, with identical data', async () => {
    await requireAudit();
    const role = (await runtime.pool.query(`select current_user as role, session_user as session_role,
      current_setting('application_name') as application, (select rolsuper from pg_roles where rolname=current_user) as superuser,
      (select pg_get_userbyid(relowner) from pg_class where oid='public.admin_audit_log'::regclass) as owner`)).rows[0];
    assert.deepEqual(role, { role: username, session_role: username, application: 'recut-api', superuser: true, owner: username });
    const auditId = await insertAudit();
    const snapshot = async () => (await runtime.pool.query('select * from admin_audit_log order by id')).rows;
    const before = await snapshot();
    for (const [statement, args] of [
      ['update admin_audit_log set reason=$2 where id=$1', [auditId, 'Changed audit reason']],
      ['delete from admin_audit_log where id=$1', [auditId]],
      ['truncate table admin_audit_log', []],
    ] as const) {
      await assert.rejects(runtime.pool.query(statement, [...args]), { code: 'P0001', message: 'admin_audit_log is append-only' });
      assert.deepEqual(await snapshot(), before);
    }
  });

  it('ADM-D02: all four CHECKs reject invalid data while reason boundaries and nullable targets remain valid', async () => {
    await requireAudit();
    await insertAudit({ reason: 'a'.repeat(10) });
    await insertAudit({ reason: 'a'.repeat(500), action: 'user.role_changed', actor_kind: 'system', actor_user_id: null, target_user_id: null });
    for (const change of [
      { actor_kind: 'other' }, { action: 'user.deleted' }, { reason: 'a'.repeat(9) }, { reason: 'a'.repeat(501) },
      { actor_kind: 'user', actor_user_id: null }, { actor_kind: 'system', actor_user_id: actor },
    ]) {
      const before = (await runtime.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n;
      await assert.rejects(insertAudit(change), { code: '23514' });
      assert.equal((await runtime.pool.query('select count(*)::int n from admin_audit_log')).rows[0].n, before);
    }
  });

  it('ADM-D03: both user references use RESTRICT and leave users/audit rows unchanged', async () => {
    await requireAudit();
    await insertAudit();
    const before = (await runtime.pool.query('select * from admin_audit_log order by id')).rows;
    for (const id of [actor, target]) {
      await assert.rejects(runtime.pool.query('delete from users where id=$1', [id]), { code: '23001' });
      assert.equal((await runtime.pool.query('select id from users where id=$1', [id])).rowCount, 1);
      assert.deepEqual((await runtime.pool.query('select * from admin_audit_log order by id')).rows, before);
    }
    const unrelated = randomUUID(); await user(runtime, unrelated);
    assert.equal((await runtime.pool.query('delete from users where id=$1', [unrelated])).rowCount, 1);
  });
});
