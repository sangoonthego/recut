import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { readMigrationFiles, type MigrationMeta } from 'drizzle-orm/migrator';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { DatabaseContext } from './client';

interface MigrationJournal {
  version: string;
  dialect: string;
  entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
}

interface AppliedMigration { hash: string; created_at: string | number }

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

/**
 * Approved checksum reconciliation for historical shared-dev migrations whose SQL DDL was
 * preserved on Neon before being extracted verbatim into canonical repository SQL.
 */
const RECONCILED_LEGACY_HASHES: Readonly<Record<string, readonly string[]>> = {
  '0009_ai_connections': ['f770118177e6c28d85d109a6fdb796a148a44e57f6a3cb254b4010c1a8233745'],
};

/** Restore missing packaging without rewriting SQL or the timestamps of already-applied rows. */
export function reconcileMigrationJournal(
  journal: MigrationJournal,
  migrations: readonly MigrationMeta[],
  applied: readonly AppliedMigration[],
): MigrationJournal {
  if (journal.entries.length !== migrations.length || applied.length > migrations.length) {
    throw new Error('Migration history is ahead of or inconsistent with this checkout.');
  }
  const result = structuredClone(journal);
  let lastWhen = -1;
  for (let index = 0; index < applied.length; index++) {
    const migration = migrations[index];
    const sql = migration.sql.join('--> statement-breakpoint').replace(/\r\n/g, '\n');
    const legacyHashes = RECONCILED_LEGACY_HASHES[journal.entries[index]?.tag] ?? [];
    const hashes = new Set([migration.hash, hash(sql), hash(sql.replace(/\n/g, '\r\n')), ...legacyHashes]);
    const row = applied[index];
    const when = Number(row.created_at);
    if (!hashes.has(row.hash)) {
      throw new Error('Applied migration ' + index + ' does not match the unchanged SQL in this checkout.');
    }
    if (row.created_at === null || row.created_at === '' || !Number.isSafeInteger(when) || when < 0 || when < lastWhen) {
      throw new Error('Applied migration timestamps are invalid or out of order.');
    }
    result.entries[index].when = when;
    lastWhen = when;
  }
  for (const entry of result.entries.slice(applied.length)) {
    if (!Number.isSafeInteger(entry.when) || entry.when <= lastWhen) {
      throw new Error('Pending migration timestamp must follow the existing applied history; recover the correct journal first.');
    }
    lastWhen = entry.when;
  }
  return result;
}

export async function migrateDatabase(context: DatabaseContext, migrationsFolder = resolve('database/migrations')): Promise<void> {
  const migrations = readMigrationFiles({ migrationsFolder });
  const journal = JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as MigrationJournal;
  const exists = await context.pool.query<{ name: string | null }>(
    "select to_regclass('drizzle.__drizzle_migrations')::text as name",
  );
  const applied = exists.rows[0]?.name
    ? (await context.pool.query<AppliedMigration>('select hash, created_at from drizzle.__drizzle_migrations order by id')).rows
    : [];
  const compatible = reconcileMigrationJournal(journal, migrations, applied);
  if (applied.length === migrations.length) return;
  if (compatible.entries.every((entry, index) => entry.when === journal.entries[index].when)) {
    await migrate(context.db, { migrationsFolder });
    return;
  }

  // The previous ignored journal may have different times. Feed Drizzle the recorded times for
  // its applied prefix and the canonical pending entries; never update existing ledger records.
  const temporaryRoot = resolve(tmpdir());
  const temporaryFolder = mkdtempSync(join(temporaryRoot, 'recut-migrations-'));
  if (dirname(resolve(temporaryFolder)) !== temporaryRoot || !basename(temporaryFolder).startsWith('recut-migrations-')) {
    throw new Error('Refusing an unexpected temporary migration path.');
  }
  try {
    mkdirSync(join(temporaryFolder, 'meta'));
    writeFileSync(join(temporaryFolder, 'meta', '_journal.json'), JSON.stringify(compatible));
    for (const entry of compatible.entries) {
      const source = resolve(migrationsFolder, entry.tag + '.sql');
      if (dirname(source) !== resolve(migrationsFolder)) throw new Error('Invalid migration tag.');
      copyFileSync(source, join(temporaryFolder, entry.tag + '.sql'));
    }
    await migrate(context.db, { migrationsFolder: temporaryFolder });
  } finally {
    rmSync(temporaryFolder, { recursive: true, force: true });
  }
}
