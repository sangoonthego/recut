import { createDatabaseContext, databaseConfig, describeDatabase, migrateDatabase } from '../../server/src/shared/database';

const config = databaseConfig();
const url = new URL(config.connectionString);
const databaseName = url.pathname.replace(/^\//, '');
const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
if (!localHosts.has(url.hostname)) throw new Error('Refusing reset: DATABASE_URL host is not local.');
if (!databaseName.endsWith('_dev') && !databaseName.endsWith('_test')) {
  throw new Error('Refusing reset: database name must end with _dev or _test.');
}
if (process.env.RECUT_CONFIRM_LOCAL_DB_RESET !== databaseName) {
  throw new Error(`Refusing reset: set RECUT_CONFIRM_LOCAL_DB_RESET=${databaseName}.`);
}

const context = createDatabaseContext(config);
try {
  await context.pool.query('drop schema if exists drizzle cascade');
  await context.pool.query('drop schema if exists public cascade');
  await context.pool.query('create schema public');
  await context.pool.query('grant all on schema public to public');
  await migrateDatabase(context);
  console.log(`Reset and migrated ${describeDatabase(config.connectionString)}.`);
} finally {
  await context.close();
}
