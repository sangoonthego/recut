import { readFileSync } from 'node:fs';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { Client } from 'pg';
import { reconcileMigrationJournal } from '../../server/src/shared/database/migrate';

// This command never reads the application's DATABASE_URL or .env.
const raw = process.env.RECUT_LOCAL_DESIGN_DATABASE_URL;
if (!raw) throw new Error('Provide RECUT_LOCAL_DESIGN_DATABASE_URL for an isolated local database.');
if (!URL.canParse(raw)) throw new Error('Invalid local database URL.');
const url = new URL(raw);
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['127.0.0.1', '[::1]'].includes(url.hostname)
  || url.search || url.hash || !/^\/[a-zA-Z0-9_-]+$/.test(url.pathname) || !url.port) {
  throw new Error('A loopback PostgreSQL URL with explicit port, database and no query parameters is required.');
}
const client = new Client({
  host: url.hostname === '[::1]' ? '::1' : '127.0.0.1', port: Number(url.port), database: url.pathname.slice(1),
  user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
  connectionTimeoutMillis: 5_000, statement_timeout: 15_000,
});
const defaultsOnly = process.argv[2] === '--defaults-only';
if (process.argv.length > (defaultsOnly ? 3 : 2)) throw new Error('Only --defaults-only is supported.');
const source = 'database/candidates/design-ai/';
const journal = JSON.parse(readFileSync('database/migrations/meta/_journal.json', 'utf8'));
const candidate = JSON.parse(readFileSync(source + 'meta/_journal.json', 'utf8')).entries;
if (candidate.length !== 1 || candidate[0].tag !== '0012_design_ai_bindings'
    || candidate[0].idx !== journal.entries.length || journal.entries.at(-1)?.tag !== '0011_design_generation_runtime'
    || candidate[0].when <= journal.entries.at(-1).when) throw new Error('Unexpected Design migration sequence.');
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SET LOCAL search_path TO public, pg_catalog');
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('recut:design-ai:0012',0))");
  const history = await client.query('SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id');
  if (history.rowCount !== journal.entries.length) throw new Error('Local migrations through 0011 must be present.');
  reconcileMigrationJournal(journal, readMigrationFiles({ migrationsFolder: 'database/migrations' }), history.rows);
  if (defaultsOnly) {
    const dir = 'database/candidates/ai-defaults/';
    const entries = JSON.parse(readFileSync(dir + 'meta/_journal.json', 'utf8')).entries;
    if (entries.length !== 1 || entries[0].tag !== '0013_ai_defaults' || entries[0].idx !== candidate[0].idx + 1
      || entries[0].when <= candidate[0].when) throw new Error('Unexpected defaults migration sequence.');
    const ready = await client.query(`select to_regclass('public.design_ai_configs') is not null
      and to_regclass('public.design_ai_job_pins') is not null and to_regclass('public.design_ai_model_tests') is not null
      and exists(select 1 from pg_trigger where tgrelid='public.design_jobs'::regclass
        and tgname='design_ai_snapshot' and tgenabled in ('O','A')) as installed`);
    if (!ready.rows[0].installed) throw new Error('Install local extension 0012 before 0013.');
    await client.query(readFileSync(dir + '0013_ai_defaults.sql', 'utf8'));
  } else {
    await client.query(readFileSync(source + '0012_design_ai_bindings.sql', 'utf8'));
  }
  await client.query('COMMIT');
  console.log(defaultsOnly ? 'Installed local AI defaults 0013.' : 'Installed local Design AI 0012.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
