import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { generateDrizzleJson, generateMigration, type DrizzleSnapshotJSON } from 'drizzle-kit/api';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrateDatabase, reconcileMigrationJournal } from '../server/src/shared/database/migrate';
import type { DatabaseContext } from '../server/src/shared/database/client';
import * as schema from '../server/src/shared/database/schema';

const folder = resolve('database/migrations');
const journal = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8'));
const migrations = readMigrationFiles({ migrationsFolder: folder });

test('ADM-D04: a clean package includes exactly eight ordered migrations (admin audit 0006 and forward product media 0007)', () => {
  assert.equal(journal.version, '7');
  assert.equal(journal.dialect, 'postgresql');
  assert.deepEqual(journal.entries.map((entry: { tag: string }) => entry.tag), [
    '0000_001_foundation', '0001_002_product', '0002_003_creative',
    '0003_004_pattern_reasoning', '0004_005_controlled_variant', '0005_006_export',
    '0006_007_admin_audit_log', '0007_product_media',
  ]);
  const root = resolve(tmpdir());
  const cleanFolder = mkdtempSync(join(root, 'recut-migration-test-'));
  try {
    mkdirSync(join(cleanFolder, 'meta'));
    copyFileSync(join(folder, 'meta', '_journal.json'), join(cleanFolder, 'meta', '_journal.json'));
    for (const entry of journal.entries) copyFileSync(join(folder, entry.tag + '.sql'), join(cleanFolder, entry.tag + '.sql'));
    assert.deepEqual(readMigrationFiles({ migrationsFolder: cleanFolder }), migrations);
    assert.equal(migrations.length, 8);
    for (let index = 0; index < journal.entries.length; index++) {
      assert.equal(journal.entries[index].idx, index);
      assert.ok(Number.isSafeInteger(journal.entries[index].when));
      if (index > 0) assert.ok(journal.entries[index].when > journal.entries[index - 1].when);
    }
  } finally {
    assert.equal(dirname(resolve(cleanFolder)), root);
    assert.ok(basename(cleanFolder).startsWith('recut-migration-test-'));
    rmSync(cleanFolder, { recursive: true, force: true });
  }
});

test('Git includes required journal and snapshot metadata for newly pulled checkouts', () => {
  for (const path of ['database/migrations/meta/_journal.json', 'database/migrations/meta/0005_snapshot.json',
    'database/migrations/meta/0006_snapshot.json', 'database/migrations/meta/0007_snapshot.json']) {
    const result = spawnSync('git', ['-c', 'safe.directory=' + resolve('.').replace(/\\/g, '/'),
      'check-ignore', '--no-index', '--quiet', path], { encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr || 'Migration metadata is still ignored: ' + path);
  }
});

test('ADM-D04: snapshot 0006 matches the 24-table Drizzle schema without replacement DDL', async () => {
  const file = join(folder, 'meta', '0006_snapshot.json');
  assert.ok(existsSync(file), 'Missing approved snapshot 0006');
  const snapshot = JSON.parse(readFileSync(file, 'utf8')) as DrizzleSnapshotJSON;
  assert.equal(Object.keys(snapshot.tables).length, 24);
  const audit = snapshot.tables['public.admin_audit_log'];
  assert.ok(audit, 'Snapshot must contain the exact admin_audit_log table');
  assert.deepEqual(Object.keys(audit.columns).sort(), [
    'id', 'actor_user_id', 'actor_kind', 'action', 'target_user_id', 'before', 'after', 'reason', 'request_id', 'created_at',
  ].sort());
  assert.equal(Object.keys(audit.checkConstraints).length, 4);
  assert.equal(Object.keys(audit.foreignKeys).length, 2);
  assert.deepEqual(Object.keys(audit.indexes).sort(), ['admin_audit_log_created_at_idx', 'admin_audit_log_target_created_idx']);
  // 0006 is the accepted admin migration (already applied to shared-dev); the schema now also contains forward 0007,
  // so the full schema comparison belongs to the latest snapshot below.
});

test('latest snapshot (0007 after the forward product media migration) matches the schema without replacement tables', async () => {
  const snapshot = JSON.parse(readFileSync(join(folder, 'meta', '0007_snapshot.json'), 'utf8')) as DrizzleSnapshotJSON;
  assert.equal(Object.keys(snapshot.tables).length, 24);
  assert.deepEqual(await generateMigration(snapshot, generateDrizzleJson(schema, snapshot.id)), []);
});

test('ADM-D04: the trigger function remains whole across actual migrator statement breakpoints', () => {
  assert.ok(journal.entries.some((entry: { tag: string }) => entry.tag === '0006_007_admin_audit_log'), 'Missing approved migration 0006');
  const statements = migrations[6].sql;
  const functions = statements.filter(statement => /CREATE FUNCTION/i.test(statement));
  assert.equal(functions.length, 1);
  assert.equal((functions[0].match(/\$\$/g) ?? []).length, 2, 'Both dollar delimiters belong to the same statement');
  assert.match(functions[0], /BEGIN[\s\S]*RAISE EXCEPTION[\s\S]*END;/i);
  assert.equal(statements.filter(statement => /CREATE TRIGGER/i.test(statement)).length, 2);
});

test('reconciliation preserves recorded timestamps and leaves the journal/history untouched', () => {
  const applied = migrations.slice(0, 2).map((migration, index) => ({
    hash: migration.hash, created_at: String(journal.entries[index].when - 1_000),
  }));
  const originalJournal = structuredClone(journal);
  const originalApplied = structuredClone(applied);
  const result = reconcileMigrationJournal(journal, migrations, applied);
  assert.equal(result.entries[0].when, Number(applied[0].created_at));
  assert.equal(result.entries[1].when, Number(applied[1].created_at));
  assert.deepEqual(result.entries.slice(2), journal.entries.slice(2));
  assert.deepEqual(journal, originalJournal);
  assert.deepEqual(applied, originalApplied);
});

test('the same unchanged SQL is recognized across Git LF/CRLF checkouts', () => {
  const sql = migrations[0].sql.join('--> statement-breakpoint').replace(/\r\n/g, '\n');
  const hash = createHash('sha256').update(sql.replace(/\n/g, '\r\n')).digest('hex');
  assert.doesNotThrow(() => reconcileMigrationJournal(journal, migrations, [{ hash, created_at: journal.entries[0].when }]));
});

test('unknown, reordered, ahead-of-checkout or unsafe timestamp history fails before writes', () => {
  assert.throws(() => reconcileMigrationJournal(journal, migrations, [{ hash: 'unknown', created_at: 1 }]), /does not match/);
  assert.throws(() => reconcileMigrationJournal(journal, migrations, [{ hash: migrations[1].hash, created_at: 1 }]), /does not match/);
  const ahead = Array.from({ length: migrations.length + 1 }, () => ({ hash: migrations[0].hash, created_at: 1 }));
  assert.throws(() => reconcileMigrationJournal(journal, migrations, ahead), /ahead/);
  assert.throws(() => reconcileMigrationJournal(journal, migrations,
    [{ hash: migrations[0].hash, created_at: journal.entries[1].when }]), /Pending migration timestamp/);
});

test('an already-complete legacy database is a read-only no-op even after journal restoration', async () => {
  const calls: string[] = [];
  const applied = migrations.map((migration, index) => ({ hash: migration.hash, created_at: String(index + 1) }));
  const context = {
    pool: {
      async query(sql: string) {
        calls.push(sql);
        return sql.includes('to_regclass') ? { rows: [{ name: 'drizzle.__drizzle_migrations' }] } : { rows: applied };
      },
    },
    db: new Proxy({}, { get() { throw new Error('An already-migrated DB must not execute DDL.'); } }),
  } as unknown as DatabaseContext;
  await migrateDatabase(context);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(sql => sql.startsWith('select')));
});
