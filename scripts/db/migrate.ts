import { createDatabaseContext, databaseConfig, describeDatabase, migrateDatabase } from '../../server/src/shared/database';

const config = databaseConfig();
const context = createDatabaseContext(config);
try {
  await migrateDatabase(context);
  console.log(`Database migrations applied to ${describeDatabase(config.connectionString)}.`);
} finally {
  await context.close();
}
