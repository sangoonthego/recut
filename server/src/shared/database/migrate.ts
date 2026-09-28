import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { DatabaseContext } from './client';

export async function migrateDatabase(context: DatabaseContext, migrationsFolder = resolve('database/migrations')): Promise<void> {
  await migrate(context.db, { migrationsFolder });
}
