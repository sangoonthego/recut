import { test } from 'node:test';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { verifyDesignBindings } from './design-ai-bindings-fixture';

test('DGA-05 / AID-03 isolated database snapshots defaults on project creation and pins each job independently', { timeout: 120000 }, async () => {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm').start();
  try {
    const context = createDatabaseContext(databaseConfig({ DATABASE_URL: container.getConnectionUri() }));
    try {
      await migrateDatabase(context);
      await verifyDesignBindings(context.db);
    } finally { await context.close(); }
  } finally { await container.stop(); }
});
