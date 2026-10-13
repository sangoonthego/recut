import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { databaseConfig, type DatabaseConfig } from './config';
import * as schema from '../../shared/database/schema';

export type RecutDatabase = NodePgDatabase<typeof schema>;

export interface DatabaseContext {
  pool: Pool;
  db: RecutDatabase;
  close(): Promise<void>;
  check(): Promise<void>;
}

export type DatabasePoolErrorHandler = (error: Error) => void;

const defaultPoolErrorHandler: DatabasePoolErrorHandler = (error) => {
  process.stderr.write(`${JSON.stringify({
    level: 'error',
    event: 'postgres_pool_error',
    errorClass: error.name,
    message: error.message,
  })}\n`);
};

export function createDatabaseContext(
  config: DatabaseConfig = databaseConfig(),
  onPoolError: DatabasePoolErrorHandler = defaultPoolErrorHandler,
): DatabaseContext {
  const pool = new Pool({
    connectionString: config.connectionString,
    max: config.poolMax,
    idleTimeoutMillis: config.idleTimeoutMs,
    statement_timeout: config.statementTimeoutMs,
    application_name: 'recut-api',
  });
  pool.on('error', onPoolError);
  const db = drizzle(pool, { schema });
  return {
    pool,
    db,
    async close() { await pool.end(); },
    async check() { await pool.query('select 1'); },
  };
}
