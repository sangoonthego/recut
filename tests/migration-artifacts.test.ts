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

test('AIK-T21 / ADM-D04: a clean package includes all twelve ordered migrations (0006..0011)', () => {
  assert.equal(journal.version, '7');
  assert.equal(journal.dialect, 'postgresql');
  assert.deepEqual(journal.entries.map((entry: { tag: string }) => entry.tag), [
    '0000_001_foundation', '0001_002_product', '0002_003_creative',
    '0003_004_pattern_reasoning', '0004_005_controlled_variant', '0005_006_export',
    '0006_007_admin_audit_log', '0007_product_media', '0008_ai_provider_keys',
    '0009_ai_connections', '0010_control_video_runtime', '0011_design_generation_runtime',
  ]);
  const root = resolve(tmpdir());
  const cleanFolder = mkdtempSync(join(root, 'recut-migration-test-'));
  try {
    mkdirSync(join(cleanFolder, 'meta'));
    copyFileSync(join(folder, 'meta', '_journal.json'), join(cleanFolder, 'meta', '_journal.json'));
    for (const entry of journal.entries) copyFileSync(join(folder, entry.tag + '.sql'), join(cleanFolder, entry.tag + '.sql'));
    assert.deepEqual(readMigrationFiles({ migrationsFolder: cleanFolder }), migrations);
    assert.equal(migrations.length, 12);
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
    'database/migrations/meta/0006_snapshot.json', 'database/migrations/meta/0007_snapshot.json',
    'database/migrations/meta/0008_snapshot.json', 'database/migrations/meta/0009_snapshot.json']) {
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

test('AIK-T21: snapshot 0008 retains the original provider tables and snapshot 0009 matches the shared 36-table Drizzle schema', async () => {
  const snapshot = JSON.parse(readFileSync(join(folder, 'meta', '0008_snapshot.json'), 'utf8')) as DrizzleSnapshotJSON;
  assert.equal(Object.keys(snapshot.tables).length, 27);
  for (const table of [
    'public.ai_provider_credentials',
    'public.ai_provider_credential_events',
    'public.ai_provider_health',
  ]) {
    assert.ok(snapshot.tables[table], `Snapshot 0008 must contain ${table}`);
  }
  const current = JSON.parse(readFileSync(join(folder, 'meta', '0009_snapshot.json'), 'utf8')) as DrizzleSnapshotJSON;
  assert.equal(current.prevId, snapshot.id);
  assert.equal(Object.keys(current.tables).length, 36);
  for (const table of Object.keys(snapshot.tables)) assert.ok(current.tables[table], table);
  assert.deepEqual(await generateMigration(current, generateDrizzleJson(schema, current.id)), []);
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

test('AIK-T21: 0008_ai_provider_keys trigger function remains whole across statement breakpoints and attaches only to events', () => {
  assert.equal(journal.entries[8]?.tag, '0008_ai_provider_keys', 'Missing approved migration 0008_ai_provider_keys');
  const migration = migrations[8];
  assert.ok(migration, 'Missing parsed migration 0008');
  const statements = migration.sql;
  const functions = statements.filter(statement => /CREATE FUNCTION/i.test(statement));
  assert.equal(functions.length, 1);
  assert.equal((functions[0].match(/\$\$/g) ?? []).length, 2, 'Both dollar delimiters belong to the same statement');
  assert.match(functions[0], /public"\."ai_provider_credential_events_reject_mutation|public\.ai_provider_credential_events_reject_mutation/i);
  assert.match(functions[0], /BEGIN[\s\S]*RAISE EXCEPTION 'ai_provider_credential_events is append-only'[\s\S]*END;/i);

  const triggers = statements.filter(statement => /CREATE TRIGGER/i.test(statement));
  assert.equal(triggers.length, 2);
  assert.ok(triggers.some(s => /ai_provider_credential_events_no_update_delete/.test(s)
    && /BEFORE UPDATE OR DELETE ON "public"\."ai_provider_credential_events"/.test(s)
    && /FOR EACH ROW/.test(s)));
  assert.ok(triggers.some(s => /ai_provider_credential_events_no_truncate/.test(s)
    && /BEFORE TRUNCATE ON "public"\."ai_provider_credential_events"/.test(s)
    && /FOR EACH STATEMENT/.test(s)));
  assert.ok(triggers.every(s => !/ai_provider_credentials\b|ai_provider_health\b/.test(s)));

  for (const rawStatement of statements) {
    const statement = rawStatement.trim();
    assert.ok(
      /^CREATE TABLE "(?:ai_provider_credentials|ai_provider_credential_events|ai_provider_health)"/i.test(statement)
      || /^ALTER TABLE "(?:ai_provider_credentials|ai_provider_credential_events)" ADD CONSTRAINT "[^"]+" FOREIGN KEY/i.test(statement)
      || /^CREATE INDEX "ai_provider_credential_events_provider_created_idx" ON "ai_provider_credential_events"/i.test(statement)
      || /^CREATE FUNCTION "public"\."ai_provider_credential_events_reject_mutation"/i.test(statement)
      || /^CREATE TRIGGER "ai_provider_credential_events_no_(?:update_delete|truncate)"/i.test(statement),
      `Unexpected DDL statement in 0008: ${statement}`,
    );
  }
});

test('0009_ai_connections keeps trigger functions whole across breakpoints and accepts the shared-dev legacy hash only at index 9', () => {
  assert.equal(journal.entries[9]?.tag, '0009_ai_connections');
  const statements = migrations[9].sql;
  const functions = statements.filter(statement => /CREATE OR REPLACE FUNCTION/i.test(statement));
  assert.equal(functions.length, 2);
  for (const fn of functions) {
    assert.equal((fn.match(/\$function\$/g) ?? []).length, 2, 'Function body must not split across breakpoints');
  }
  assert.equal(statements.filter(statement => /CREATE TRIGGER/i.test(statement)).length, 17);

  const neon10Applied = migrations.slice(0, 10).map((migration, index) => ({
    hash: index === 9
      ? 'f770118177e6c28d85d109a6fdb796a148a44e57f6a3cb254b4010c1a8233745'
      : migration.hash,
    created_at: String(journal.entries[index].when),
  }));
  const reconciled = reconcileMigrationJournal(journal, migrations, neon10Applied);
  assert.equal(reconciled.entries.length, 12);

  // Legacy hash reconciliation MUST NOT weaken index 0..8 or arbitrary unknown hashes at index 9
  const badIndex0 = structuredClone(neon10Applied);
  badIndex0[0] = { ...badIndex0[0], hash: 'f770118177e6c28d85d109a6fdb796a148a44e57f6a3cb254b4010c1a8233745' };
  assert.throws(() => reconcileMigrationJournal(journal, migrations, badIndex0), /does not match/);

  const badIndex9 = structuredClone(neon10Applied);
  badIndex9[9] = { ...badIndex9[9], hash: '0'.repeat(64) };
  assert.throws(() => reconcileMigrationJournal(journal, migrations, badIndex9), /does not match/);
});

test('AIK-T21: scripts/db/inspect.ts expects exact 49 tables (27 canonical + 9 AI connections + 1 control video + 12 design) and legacy 0000-0007 retain baseline bytes', () => {
  const inspectSource = readFileSync(resolve('scripts/db/inspect.ts'), 'utf8');
  const match = inspectSource.match(/const expectedTables = \[([\s\S]*?)\]\.sort\(\);/);
  assert.ok(match, 'Could not find expectedTables in scripts/db/inspect.ts');
  const inspectTables = [...match[1]!.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort();
  assert.equal(inspectTables.length, 49);
  assert.deepEqual(inspectTables, [
    'admin_audit_log', 'ai_connection_audit', 'ai_connection_commands', 'ai_connection_versions',
    'ai_connections', 'ai_job_execution_configs', 'ai_model_catalogs', 'ai_model_selections',
    'ai_model_tests', 'ai_project_configs', 'ai_provider_credential_events', 'ai_provider_credentials',
    'ai_provider_health', 'ai_runs', 'assets', 'control_video_revocations', 'creative_angles',
    'creative_setup_versions', 'design_analyses', 'design_asset_attempts', 'design_asset_slots',
    'design_asset_versions', 'design_campaigns', 'design_content_versions', 'design_generations',
    'design_idempotency_keys', 'design_jobs', 'design_pinned_references', 'design_review_events',
    'design_visual_profiles', 'evidence_items', 'experiments', 'exports', 'intervention_candidates',
    'jobs', 'pattern_embeddings', 'pattern_retrievals', 'patterns', 'product_media',
    'product_profile_versions', 'product_sources', 'products', 'projects', 'renders',
    'script_scenes', 'scripts', 'users', 'variant_validations', 'variants',
  ]);

  const legacyBaselineLfHashes: Record<string, string> = {
    '0000_001_foundation.sql': '2223c7b1693de09389dfa5e72e064c7abb04643e99e453260668164817a76d1f',
    '0001_002_product.sql': '6bdbc6bab33a1aca992c8ea9721b0f0a9f989b3f233c95c6797c4ec41b8bcba9',
    '0002_003_creative.sql': '8f457ced182539e510083c2740bb07982bc19f758d3e0921a461e44ef0d218d8',
    '0003_004_pattern_reasoning.sql': 'cf4b7bb981512b3b26ee4799ddcc73d03a5b1b3f447b15dec73be02ef1c10e21',
    '0004_005_controlled_variant.sql': 'da733da7d75dc62b61b5431b467fa5527cbcc688ea83c2726278f8a6205dab9e',
    '0005_006_export.sql': '3666623b19a3cd158671a3b7a3990cdb5de442b5433683aec4812601124dd6f5',
    '0006_007_admin_audit_log.sql': '339c36d677ff7f0f4ed92bec3e034b24b0a13c7a7034413ca65c14be17732815',
    '0007_product_media.sql': 'a8d3f2d2126a0f2005384a5d98c63e3a4d552cf17c70aa68f90f093b2130ea99',
    'meta/0000_snapshot.json': '2e66d84f6ba9eb6a088ef1f4afa81e0b1ae113be476e6e6d9a86a0bc6a41f87d',
    'meta/0001_snapshot.json': '04a9fb4148cc5e38b751a3c2c199da014f250200dea8248209dd0f376af31e98',
    'meta/0002_snapshot.json': '7d13618fee4421ec8aa9d08128dbbd8d10ad4b68597d7ba8939c56799abcd605',
    'meta/0003_snapshot.json': '54b950f9f8128035ccdd84e2234881a5f2799ecc2fd056ae409c53229d4ffe1c',
    'meta/0004_snapshot.json': '64bb35d537eed70bf13a343c3f016b9d8dba87500d3263f1d2fd74c25bb81470',
    'meta/0005_snapshot.json': '37a5c56dc01daa21c2655014090247a8d7e0a7e66c844984c799018e09e509a7',
    'meta/0006_snapshot.json': 'bb9d18667ab373d3a3edb5d93ae07fc42b5163b76ea8a6586303119d32d78c1c',
    'meta/0007_snapshot.json': 'e9c3f41c4c844c817d83983b63e73860db3af7940b75794b91c9be2fdc1919b2',
  };
  for (const [rel, expectedLfHash] of Object.entries(legacyBaselineLfHashes)) {
    const content = readFileSync(join(folder, rel), 'utf8').replace(/\r\n/g, '\n');
    const actualHash = createHash('sha256').update(content).digest('hex');
    assert.equal(actualHash, expectedLfHash, `Legacy artifact changed: ${rel}`);
  }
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
