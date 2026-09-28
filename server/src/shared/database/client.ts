import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { databaseConfig, type DatabaseConfig } from './config';
import * as schema from './schema';

export type RecutDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseContext {
  pool: Pool;
  db: RecutDatabase;
  close(): Promise<void>;
  check(): Promise<void>;
}

export function createDatabaseContext(config: DatabaseConfig = databaseConfig()): DatabaseContext {
  const pool = new Pool({
    connectionString: config.connectionString,
    max: config.poolMax,
    idleTimeoutMillis: config.idleTimeoutMs,
    statement_timeout: config.statementTimeoutMs,
    application_name: 'recut-api',
  });
  const db = drizzle(pool, { schema });
  return {
    pool,
    db,
    async close() { await pool.end(); },
    async check() { await pool.query('select 1'); },
  };
}
