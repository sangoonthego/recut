import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq } from 'drizzle-orm';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { databaseConfig } from '../../server/src/shared/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import * as schema from '../../server/src/shared/database/schema';

// Never permit an inherited shared URL to become a test fixture.
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

const username = 'recut_aik_runtime';
const newTables = [
  'ai_provider_credentials',
  'ai_provider_credential_events',
  'ai_provider_health',
] as const;

const expected36Tables = [
  'ai_connections', 'ai_connection_versions', 'ai_model_catalogs', 'ai_model_selections', 'ai_model_tests', 'ai_project_configs', 'ai_job_execution_configs', 'ai_connection_commands', 'ai_connection_audit',
  'admin_audit_log',
  'ai_provider_credential_events',
  'ai_provider_credentials',
  'ai_provider_health',
  'ai_runs',
  'assets',
  'creative_angles',
  'creative_setup_versions',
  'evidence_items',
  'experiments',
  'exports',
  'intervention_candidates',
  'jobs',
  'pattern_embeddings',
  'pattern_retrievals',
  'patterns',
  'product_media',
  'product_profile_versions',
  'product_sources',
  'products',
  'projects',
  'renders',
  'script_scenes',
  'scripts',
  'users',
  'variant_validations',
  'variants',
];

let container: StartedPostgreSqlContainer;
let runtime: DatabaseContext;
const actor = randomUUID();

function contextFor(database: string): DatabaseContext {
  const uri = new URL(container.getConnectionUri());
  uri.pathname = '/' + database;
  // Exact runtime config -> client/Pool factory, with only a container-owned URL.
  return createDatabaseContext(databaseConfig({ DATABASE_URL: uri.href, DATABASE_POOL_MAX: '4' }));
}

async function requireTables(context = runtime) {
  for (const table of newTables) {
    const result = await context.pool.query<{ name: string | null }>(
      'select to_regclass($1)::text as name',
      [`public.${table}`],
    );
    assert.equal(result.rows[0]?.name, table, `Missing approved ${table} table`);
  }
}

async function createUser(context: DatabaseContext, id: string) {
  await context.pool.query(
    'insert into users (id, email, created_at, updated_at) values ($1, $2, now(), now())',
    [id, `${id}@aik.test`],
  );
}

async function insertCredential(overrides: Record<string, unknown> = {}) {
  const row = {
    provider: 'xkiro',
    ciphertext: Buffer.from('encrypted-key-bytes'),
    iv: Buffer.alloc(12, 0x11),
    auth_tag: Buffer.alloc(16, 0x22),
    key_version: 1,
    last4: 'a1b2',
    revision: 1,
    updated_by: actor,
    created_at: new Date('2026-11-16T00:00:00Z'),
    updated_at: new Date('2026-11-16T00:00:00Z'),
    ...overrides,
  };
  await runtime.pool.query(
    `insert into ai_provider_credentials
      (provider, ciphertext, iv, auth_tag, key_version, last4, revision, updated_by, created_at, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      row.provider,
      row.ciphertext,
      row.iv,
      row.auth_tag,
      row.key_version,
      row.last4,
      row.revision,
      row.updated_by,
      row.created_at,
      row.updated_at,
    ],
  );
  return row.provider as string;
}

async function insertEvent(overrides: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(),
    provider: 'xkiro',
    action: 'key.set',
    actor_user_id: actor,
    last4_before: null as string | null,
    last4_after: 'a1b2' as string | null,
    verified: true,
    reason: 'Initial provider key setup' as string | null,
    created_at: new Date('2026-11-16T00:00:00Z'),
    ...overrides,
  };
  await runtime.pool.query(
    `insert into ai_provider_credential_events
      (id, provider, action, actor_user_id, last4_before, last4_after, verified, reason, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      row.id,
      row.provider,
      row.action,
      row.actor_user_id,
      row.last4_before,
      row.last4_after,
      row.verified,
      row.reason,
      row.created_at,
    ],
  );
  return row.id;
}

async function insertHealth(overrides: Record<string, unknown> = {}) {
  const row = {
    provider: 'xkiro',
    state: 'ok',
    last_ok_at: new Date('2026-11-16T00:00:00Z') as Date | null,
    last_error_at: null as Date | null,
    last_error_category: null as string | null,
    updated_at: new Date('2026-11-16T00:00:00Z'),
    ...overrides,
  };
  await runtime.pool.query(
    `insert into ai_provider_health
      (provider, state, last_ok_at, last_error_at, last_error_category, updated_at)
     values ($1,$2,$3,$4,$5,$6)`,
    [
      row.provider,
      row.state,
      row.last_ok_at,
      row.last_error_at,
      row.last_error_category,
      row.updated_at,
    ],
  );
  return row.provider as string;
}

async function rowCount(table: string) {
  const res = await runtime.pool.query<{ n: number }>(`select count(*)::int as n from ${table}`);
  return res.rows[0]!.n;
}

describe('AI provider keys — physical migration 0008 on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_aik_test')
      .withUsername(username)
      .withPassword('owned-aik-test-only')
      .start();
    runtime = contextFor('recut_aik_test');
    await migrateDatabase(runtime);
    await createUser(runtime, actor);
  });

  after(async () => {
    try {
      await runtime?.close();
    } finally {
      await container?.stop();
    }
  });

  it('AIK-M01: fresh PostgreSQL 18 applies exactly 10 migrations and 36 tables including the three AIK tables, idempotently', async () => {
    const version = await runtime.pool.query<{ version: string }>('select version() as version');
    assert.match(version.rows[0]!.version, /PostgreSQL 18/);
    await requireTables();
    const tables = await runtime.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name",
    );
    assert.equal(tables.rowCount, 36);
    assert.deepEqual(tables.rows.map((row) => row.table_name), expected36Tables.sort());

    const migrationsBefore = await runtime.pool.query<{ id: number; hash: string; created_at: string }>(
      'select id, hash, created_at from drizzle.__drizzle_migrations order by id',
    );
    assert.equal(migrationsBefore.rowCount, 10);

    await migrateDatabase(runtime);
    const migrationsAfter = await runtime.pool.query<{ id: number; hash: string; created_at: string }>(
      'select id, hash, created_at from drizzle.__drizzle_migrations order by id',
    );
    assert.equal(migrationsAfter.rowCount, 10);
    assert.deepEqual(migrationsAfter.rows, migrationsBefore.rows);
    const tablesAfter = await runtime.pool.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema='public' and table_type='BASE TABLE'",
    );
    assert.equal(tablesAfter.rows[0]!.n, 36);
  });

  it('AIK-M02: upgrading a real 0007 database applies 0008, preserves the first 8 migration rows and existing user', async () => {
    await runtime.pool.query('create database recut_aik_upgrade');
    const upgrade = contextFor('recut_aik_upgrade');
    const tempRoot = realpathSync(tmpdir());
    const folder = mkdtempSync(join(tempRoot, 'recut-aik-prefix-'));
    try {
      mkdirSync(join(folder, 'meta'));
      const canonical = resolve('database/migrations');
      const journal = JSON.parse(readFileSync(join(canonical, 'meta/_journal.json'), 'utf8'));
      const prefix = { ...journal, entries: journal.entries.slice(0, 8) };
      assert.equal(prefix.entries.length, 8);
      assert.equal(prefix.entries[7].tag, '0007_product_media');
      writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(prefix));
      for (const entry of prefix.entries) {
        copyFileSync(join(canonical, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
      }

      await migrateDatabase(upgrade, folder);
      const oldRows = (await upgrade.pool.query('select hash, created_at from drizzle.__drizzle_migrations order by id')).rows;
      assert.equal(oldRows.length, 8);
      const existingUser = randomUUID();
      await createUser(upgrade, existingUser);

      await migrateDatabase(upgrade);
      await requireTables(upgrade);
      const rows = (await upgrade.pool.query('select hash, created_at from drizzle.__drizzle_migrations order by id')).rows;
      assert.equal(rows.length, 10);
      assert.deepEqual(rows.slice(0, 8), oldRows);
      assert.equal((await upgrade.pool.query('select id from users where id=$1', [existingUser])).rowCount, 1);
    } finally {
      await upgrade.close();
      assert.equal(dirname(realpathSync(folder)), tempRoot, 'Cleanup stays in owned OS temp root');
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('AIK-M03: columns, types, nullability and primary keys of the three tables match the frozen design exactly', async () => {
    await requireTables();
    const expectedColumns: Record<(typeof newTables)[number], Array<{
      column_name: string;
      data_type: string;
      character_maximum_length: number | null;
      is_nullable: 'YES' | 'NO';
      column_default: string | null;
    }>> = {
      ai_provider_credentials: [
        { column_name: 'provider', data_type: 'character varying', character_maximum_length: 32, is_nullable: 'NO', column_default: null },
        { column_name: 'ciphertext', data_type: 'bytea', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'iv', data_type: 'bytea', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'auth_tag', data_type: 'bytea', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'key_version', data_type: 'integer', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'last4', data_type: 'character varying', character_maximum_length: 4, is_nullable: 'NO', column_default: null },
        { column_name: 'revision', data_type: 'integer', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'updated_by', data_type: 'uuid', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'created_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'updated_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO', column_default: null },
      ],
      ai_provider_credential_events: [
        { column_name: 'id', data_type: 'uuid', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'provider', data_type: 'character varying', character_maximum_length: 32, is_nullable: 'NO', column_default: null },
        { column_name: 'action', data_type: 'character varying', character_maximum_length: 24, is_nullable: 'NO', column_default: null },
        { column_name: 'actor_user_id', data_type: 'uuid', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'last4_before', data_type: 'character varying', character_maximum_length: 4, is_nullable: 'YES', column_default: null },
        { column_name: 'last4_after', data_type: 'character varying', character_maximum_length: 4, is_nullable: 'YES', column_default: null },
        { column_name: 'verified', data_type: 'boolean', character_maximum_length: null, is_nullable: 'NO', column_default: null },
        { column_name: 'reason', data_type: 'text', character_maximum_length: null, is_nullable: 'YES', column_default: null },
        { column_name: 'created_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO', column_default: null },
      ],
      ai_provider_health: [
        { column_name: 'provider', data_type: 'character varying', character_maximum_length: 32, is_nullable: 'NO', column_default: null },
        { column_name: 'state', data_type: 'character varying', character_maximum_length: 24, is_nullable: 'NO', column_default: null },
        { column_name: 'last_ok_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'YES', column_default: null },
        { column_name: 'last_error_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'YES', column_default: null },
        { column_name: 'last_error_category', data_type: 'character varying', character_maximum_length: 32, is_nullable: 'YES', column_default: null },
        { column_name: 'updated_at', data_type: 'timestamp with time zone', character_maximum_length: null, is_nullable: 'NO', column_default: null },
      ],
    };

    const expectedPks: Record<(typeof newTables)[number], string[]> = {
      ai_provider_credentials: ['provider'],
      ai_provider_credential_events: ['id'],
      ai_provider_health: ['provider'],
    };

    for (const table of newTables) {
      const cols = await runtime.pool.query(
        `select column_name, data_type, character_maximum_length, is_nullable, column_default
         from information_schema.columns
         where table_schema = 'public' and table_name = $1
         order by ordinal_position`,
        [table],
      );
      assert.deepEqual(cols.rows, expectedColumns[table], `Column mismatch on ${table}`);

      const pk = await runtime.pool.query<{ attname: string }>(
        `select a.attname
         from pg_index i
         join pg_class c on c.oid = i.indrelid
         join pg_namespace n on n.oid = c.relnamespace
         join unnest(i.indkey) with ordinality as k(attnum, ord) on true
         join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
         where n.nspname = 'public' and c.relname = $1 and i.indisprimary
         order by k.ord`,
        [table],
      );
      assert.deepEqual(pk.rows.map((r) => r.attname), expectedPks[table], `PK mismatch on ${table}`);
    }
  });

  it('AIK-M04: exact 18 named CHECK constraints exist, reject invalid values with 23514 and accept boundaries', async () => {
    await requireTables();
    const checks = await runtime.pool.query<{ table_name: string; conname: string }>(
      `select c.relname as table_name, con.conname
       from pg_constraint con
       join pg_class c on c.oid = con.conrelid
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and con.contype = 'c'
         and c.relname = any($1::text[])
       order by c.relname, con.conname`,
      [[...newTables]],
    );
    const expectedCheckNames = [
      'ai_provider_credential_events_action_check',
      'ai_provider_credential_events_last4_after_check',
      'ai_provider_credential_events_last4_before_check',
      'ai_provider_credential_events_provider_check',
      'ai_provider_credential_events_reason_check',
      'ai_provider_credential_events_removed_last4_check',
      'ai_provider_credential_events_set_last4_check',
      'ai_provider_credentials_auth_tag_check',
      'ai_provider_credentials_ciphertext_check',
      'ai_provider_credentials_iv_check',
      'ai_provider_credentials_key_version_check',
      'ai_provider_credentials_last4_check',
      'ai_provider_credentials_provider_check',
      'ai_provider_credentials_revision_check',
      'ai_provider_health_error_category_check',
      'ai_provider_health_error_pair_check',
      'ai_provider_health_provider_check',
      'ai_provider_health_state_check',
    ].sort();
    assert.equal(checks.rowCount, 18);
    assert.deepEqual(checks.rows.map((r) => r.conname).sort(), expectedCheckNames);

    // Valid boundary inserts for ai_provider_credentials
    try {
      for (const provider of ['xkiro', 'groq', 'openai', 'gemini']) {
        await insertCredential({
          provider,
          ciphertext: Buffer.from([1]), // minimum 1 byte > 0
          iv: Buffer.alloc(12, 0xaa),
          auth_tag: Buffer.alloc(16, 0xbb),
          key_version: 1,
          last4: 'z9x0',
          revision: 1,
        });
      }
    } finally {
      await runtime.pool.query('delete from ai_provider_credentials');
    }

    // Invalid inputs for ai_provider_credentials
    const invalidCredentials: Array<[Record<string, unknown>, string]> = [
      [{ provider: 'anthropic' }, '23514'],
      [{ ciphertext: Buffer.alloc(0) }, '23514'],
      [{ iv: Buffer.alloc(11, 1) }, '23514'],
      [{ iv: Buffer.alloc(13, 1) }, '23514'],
      [{ auth_tag: Buffer.alloc(15, 2) }, '23514'],
      [{ auth_tag: Buffer.alloc(17, 2) }, '23514'],
      [{ key_version: 0 }, '23514'],
      [{ revision: 0 }, '23514'],
      [{ last4: 'abc' }, '23514'],
      [{ last4: 'abcde' }, '22001'],
    ];
    for (const [overrides, code] of invalidCredentials) {
      const before = await rowCount('ai_provider_credentials');
      await assert.rejects(insertCredential(overrides), { code });
      assert.equal(await rowCount('ai_provider_credentials'), before);
    }

    // Valid boundary inserts for ai_provider_credential_events
    for (const provider of ['xkiro', 'groq', 'openai', 'gemini']) {
      await insertEvent({ provider, action: 'key.set', last4_before: null, last4_after: '1234', reason: null });
    }
    await insertEvent({ action: 'key.set', last4_before: '1234', last4_after: '5678', reason: 'r' });
    await insertEvent({
      action: 'key.removed',
      last4_before: '5678',
      last4_after: null,
      verified: false,
      reason: 'r'.repeat(500),
    });

    // Invalid inputs for ai_provider_credential_events
    const invalidEvents: Array<[Record<string, unknown>, string]> = [
      [{ provider: 'anthropic' }, '23514'],
      [{ action: 'key.rotated' }, '23514'],
      [{ last4_before: 'abc' }, '23514'],
      [{ last4_before: 'abcde' }, '22001'],
      [{ last4_after: 'abc' }, '23514'],
      [{ last4_after: 'abcde' }, '22001'],
      [{ action: 'key.set', last4_after: null }, '23514'],
      [{ action: 'key.removed', last4_before: '1234', last4_after: '5678' }, '23514'],
      [{ action: 'key.removed', last4_before: null, last4_after: null }, '23514'],
      [{ reason: '' }, '23514'],
      [{ reason: 'r'.repeat(501) }, '23514'],
    ];
    for (const [overrides, code] of invalidEvents) {
      const before = await rowCount('ai_provider_credential_events');
      await assert.rejects(insertEvent(overrides), { code });
      assert.equal(await rowCount('ai_provider_credential_events'), before);
    }

    // Valid boundary inserts for ai_provider_health
    try {
      for (const state of ['ok', 'auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured']) {
        await runtime.pool.query('delete from ai_provider_health where provider=$1', ['xkiro']);
        await insertHealth({ provider: 'xkiro', state, last_error_at: null, last_error_category: null });
      }
      for (const category of ['auth_rejected', 'quota_limited', 'upstream_unavailable', 'not_configured']) {
        await runtime.pool.query('delete from ai_provider_health where provider=$1', ['groq']);
        await insertHealth({
          provider: 'groq',
          state: category,
          last_error_at: new Date('2026-11-16T01:00:00Z'),
          last_error_category: category,
        });
      }
    } finally {
      await runtime.pool.query('delete from ai_provider_health');
    }

    // Invalid inputs for ai_provider_health
    const invalidHealth: Array<[Record<string, unknown>, string]> = [
      [{ provider: 'anthropic' }, '23514'],
      [{ state: 'degraded' }, '23514'],
      [{ last_error_at: new Date('2026-11-16T01:00:00Z'), last_error_category: 'ok' }, '23514'],
      [{ last_error_at: new Date('2026-11-16T01:00:00Z'), last_error_category: 'unknown' }, '23514'],
      [{ last_error_at: new Date('2026-11-16T01:00:00Z'), last_error_category: null }, '23514'],
      [{ last_error_at: null, last_error_category: 'quota_limited' }, '23514'],
    ];
    for (const [overrides, code] of invalidHealth) {
      const before = await rowCount('ai_provider_health');
      await assert.rejects(insertHealth(overrides), { code });
      assert.equal(await rowCount('ai_provider_health'), before);
    }
  });

  it('AIK-M05: exact two RESTRICT FKs to users.id exist, block deleting referenced users, and no FKs exist between new tables', async () => {
    await requireTables();
    const fks = await runtime.pool.query<{
      conname: string;
      src_table: string;
      src_col: string;
      dst_table: string;
      dst_col: string;
      confdeltype: string;
    }>(
      `select
         con.conname,
         src.relname as src_table,
         a_src.attname as src_col,
         dst.relname as dst_table,
         a_dst.attname as dst_col,
         con.confdeltype::text as confdeltype
       from pg_constraint con
       join pg_class src on src.oid = con.conrelid
       join pg_namespace ns on ns.oid = src.relnamespace
       join pg_class dst on dst.oid = con.confrelid
       join pg_attribute a_src on a_src.attrelid = con.conrelid and a_src.attnum = con.conkey[1]
       join pg_attribute a_dst on a_dst.attrelid = con.confrelid and a_dst.attnum = con.confkey[1]
       where ns.nspname = 'public'
         and con.contype = 'f'
         and (src.relname = any($1::text[]) or dst.relname = any($1::text[]))
       order by con.conname`,
      [[...newTables]],
    );
    assert.deepEqual(fks.rows, [
      {
        conname: 'ai_provider_credential_events_actor_user_id_users_id_fk',
        src_table: 'ai_provider_credential_events',
        src_col: 'actor_user_id',
        dst_table: 'users',
        dst_col: 'id',
        confdeltype: 'r',
      },
      {
        conname: 'ai_provider_credentials_updated_by_users_id_fk',
        src_table: 'ai_provider_credentials',
        src_col: 'updated_by',
        dst_table: 'users',
        dst_col: 'id',
        confdeltype: 'r',
      },
    ]);

    const credUser = randomUUID();
    const eventUser = randomUUID();
    const unrelatedUser = randomUUID();
    await createUser(runtime, credUser);
    await createUser(runtime, eventUser);
    await createUser(runtime, unrelatedUser);

    await assert.rejects(insertCredential({ provider: 'gemini', updated_by: randomUUID() }), { code: '23503' });
    await assert.rejects(insertEvent({ provider: 'gemini', actor_user_id: randomUUID() }), { code: '23503' });

    await insertCredential({ provider: 'gemini', updated_by: credUser });
    try {
      // PostgreSQL raises 23001 (restrict_violation) for ON DELETE RESTRICT when deleting referenced parent.
      await assert.rejects(runtime.pool.query('delete from users where id=$1', [credUser]), { code: '23001' });
      assert.equal((await runtime.pool.query('select id from users where id=$1', [credUser])).rowCount, 1);
      assert.equal((await runtime.pool.query('select provider from ai_provider_credentials where provider=$1', ['gemini'])).rowCount, 1);
    } finally {
      await runtime.pool.query('delete from ai_provider_credentials where provider=$1', ['gemini']);
    }
    assert.equal((await runtime.pool.query('delete from users where id=$1', [credUser])).rowCount, 1);

    await insertEvent({ provider: 'gemini', actor_user_id: eventUser });
    await assert.rejects(runtime.pool.query('delete from users where id=$1', [eventUser]), { code: '23001' });
    assert.equal((await runtime.pool.query('select id from users where id=$1', [eventUser])).rowCount, 1);
    assert.equal((await runtime.pool.query('delete from users where id=$1', [unrelatedUser])).rowCount, 1);
  });

  it('AIK-M06: the three tables have exactly four indexes (three PKs and the non-unique events provider+created index)', async () => {
    await requireTables();
    const indexes = await runtime.pool.query<{
      table_name: string;
      index_name: string;
      is_unique: boolean;
      is_primary: boolean;
      columns: string[];
    }>(
      `select
         t.relname as table_name,
         idx.relname as index_name,
         i.indisunique as is_unique,
         i.indisprimary as is_primary,
         array_agg(a.attname::text order by k.ord) as columns
       from pg_index i
       join pg_class t on t.oid = i.indrelid
       join pg_class idx on idx.oid = i.indexrelid
       join pg_namespace n on n.oid = t.relnamespace
       join unnest(i.indkey) with ordinality as k(attnum, ord) on true
       join pg_attribute a on a.attrelid = t.oid and a.attnum = k.attnum
       where n.nspname = 'public' and t.relname = any($1::text[])
       group by t.relname, idx.relname, i.indisunique, i.indisprimary
       order by t.relname, idx.relname`,
      [[...newTables]],
    );

    assert.deepEqual(indexes.rows, [
      {
        table_name: 'ai_provider_credential_events',
        index_name: 'ai_provider_credential_events_pkey',
        is_unique: true,
        is_primary: true,
        columns: ['id'],
      },
      {
        table_name: 'ai_provider_credential_events',
        index_name: 'ai_provider_credential_events_provider_created_idx',
        is_unique: false,
        is_primary: false,
        columns: ['provider', 'created_at'],
      },
      {
        table_name: 'ai_provider_credentials',
        index_name: 'ai_provider_credentials_pkey',
        is_unique: true,
        is_primary: true,
        columns: ['provider'],
      },
      {
        table_name: 'ai_provider_health',
        index_name: 'ai_provider_health_pkey',
        is_unique: true,
        is_primary: true,
        columns: ['provider'],
      },
    ]);
  });

  it('AIK-M07: random Buffers round-trip byte-for-byte through Drizzle bytea columns on ai_provider_credentials', async () => {
    await requireTables();
    const aiProviderCredentials = (schema as unknown as {
      aiProviderCredentials?: typeof schema['aiProviderCredentials'];
    }).aiProviderCredentials;
    if (!aiProviderCredentials) {
      assert.fail('Missing aiProviderCredentials in Drizzle schema');
    }

    const ciphertext = Buffer.concat([Buffer.from([0x00, 0x5c, 0xff, 0x0a]), randomBytes(44)]);
    const iv = randomBytes(12);
    const authTag = randomBytes(16);
    const now = new Date('2026-11-16T02:00:00.000Z');

    try {
      await runtime.db.insert(aiProviderCredentials).values({
        provider: 'openai',
        ciphertext,
        iv,
        authTag,
        keyVersion: 1,
        last4: 'k9m2',
        revision: 1,
        updatedBy: actor,
        createdAt: now,
        updatedAt: now,
      });

      const rows = await runtime.db
        .select()
        .from(aiProviderCredentials)
        .where(eq(aiProviderCredentials.provider, 'openai'));
      assert.equal(rows.length, 1);
      const row = rows[0]!;
      assert.equal(Buffer.isBuffer(row.ciphertext), true);
      assert.equal(Buffer.isBuffer(row.iv), true);
      assert.equal(Buffer.isBuffer(row.authTag), true);
      assert.equal(Buffer.compare(row.ciphertext, ciphertext), 0);
      assert.equal(Buffer.compare(row.iv, iv), 0);
      assert.equal(Buffer.compare(row.authTag, authTag), 0);
      assert.equal(row.keyVersion, 1);
      assert.equal(row.last4, 'k9m2');
      assert.equal(row.revision, 1);
      assert.equal(row.updatedBy, actor);
      assert.equal(row.createdAt.toISOString(), now.toISOString());
      assert.equal(row.updatedAt.toISOString(), now.toISOString());
    } finally {
      await runtime.db.delete(aiProviderCredentials).where(eq(aiProviderCredentials.provider, 'openai'));
    }
  });

  it('AIK-M08: ai_provider_credentials and ai_provider_health have no append-only triggers and allow UPDATE and DELETE', async () => {
    await requireTables();
    const triggers = await runtime.pool.query<{ relname: string; tgname: string }>(
      `select c.relname, t.tgname
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public'
         and not t.tgisinternal
         and c.relname in ('ai_provider_credentials', 'ai_provider_health')`,
    );
    assert.equal(triggers.rowCount, 0);

    try {
      await insertCredential({ provider: 'groq', last4: '1111', revision: 1 });
      const newCipher = Buffer.from('rotated-encrypted-payload');
      const newIv = Buffer.alloc(12, 0x33);
      const newTag = Buffer.alloc(16, 0x44);
      const updatedCred = await runtime.pool.query(
        `update ai_provider_credentials
         set ciphertext = $2, iv = $3, auth_tag = $4, last4 = $5, revision = revision + 1, updated_at = now()
         where provider = $1
         returning last4, revision`,
        ['groq', newCipher, newIv, newTag, '2222'],
      );
      assert.deepEqual(updatedCred.rows, [{ last4: '2222', revision: 2 }]);
      const deletedCred = await runtime.pool.query('delete from ai_provider_credentials where provider = $1', ['groq']);
      assert.equal(deletedCred.rowCount, 1);
      assert.equal((await runtime.pool.query('select 1 from ai_provider_credentials where provider = $1', ['groq'])).rowCount, 0);

      await insertHealth({ provider: 'groq', state: 'not_configured', last_ok_at: null });
      const updatedHealth = await runtime.pool.query(
        `update ai_provider_health
         set state = 'quota_limited', last_error_at = now(), last_error_category = 'quota_limited', updated_at = now()
         where provider = $1
         returning state, last_error_category`,
        ['groq'],
      );
      assert.deepEqual(updatedHealth.rows, [{ state: 'quota_limited', last_error_category: 'quota_limited' }]);
      const deletedHealth = await runtime.pool.query('delete from ai_provider_health where provider = $1', ['groq']);
      assert.equal(deletedHealth.rowCount, 1);
      assert.equal((await runtime.pool.query('select 1 from ai_provider_health where provider = $1', ['groq'])).rowCount, 0);
    } finally {
      await runtime.pool.query('delete from ai_provider_credentials where provider = $1', ['groq']);
      await runtime.pool.query('delete from ai_provider_health where provider = $1', ['groq']);
    }
  });

  it('AIK-T17: direct UPDATE DELETE TRUNCATE on ai_provider_credential_events are rejected for runtime role while INSERT works', async () => {
    await requireTables();
    const role = (await runtime.pool.query(
      `select
         current_user as role,
         session_user as session_role,
         current_setting('application_name') as application,
         (select rolsuper from pg_roles where rolname = current_user) as superuser,
         (select pg_get_userbyid(relowner) from pg_class where oid = 'public.ai_provider_credential_events'::regclass) as owner`,
    )).rows[0];
    assert.deepEqual(role, {
      role: username,
      session_role: username,
      application: 'recut-api',
      superuser: true,
      owner: username,
    });

    const eventId = await insertEvent({ provider: 'openai', action: 'key.set', last4_before: null, last4_after: '7788' });
    const snapshot = async () => (await runtime.pool.query('select * from ai_provider_credential_events order by id')).rows;
    const before = await snapshot();

    for (const [statement, args] of [
      ['update ai_provider_credential_events set reason=$2 where id=$1', [eventId, 'Tampered reason']],
      ['delete from ai_provider_credential_events where id=$1', [eventId]],
      ['truncate table ai_provider_credential_events', []],
    ] as const) {
      await assert.rejects(
        runtime.pool.query(statement, [...args]),
        { code: 'P0001', message: 'ai_provider_credential_events is append-only' },
      );
      assert.deepEqual(await snapshot(), before);
    }
  });
});
