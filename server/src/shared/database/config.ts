export interface DatabaseConfig {
  connectionString: string;
  poolMax: number;
  idleTimeoutMs: number;
  statementTimeoutMs: number;
}

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

export function databaseConfig(env: NodeJS.ProcessEnv = process.env): DatabaseConfig {
  const connectionString = env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('DATABASE_URL is required.');
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('DATABASE_URL must use the postgres or postgresql protocol.');
  }
  return {
    connectionString,
    poolMax: positiveInteger(env.DATABASE_POOL_MAX, 10, 'DATABASE_POOL_MAX'),
    idleTimeoutMs: positiveInteger(env.DATABASE_IDLE_TIMEOUT_MS, 10_000, 'DATABASE_IDLE_TIMEOUT_MS'),
    statementTimeoutMs: positiveInteger(env.DATABASE_STATEMENT_TIMEOUT_MS, 15_000, 'DATABASE_STATEMENT_TIMEOUT_MS'),
  };
}

export function describeDatabase(connectionString: string): string {
  const url = new URL(connectionString);
  return `${url.protocol}//${url.hostname}:${url.port || '5432'}${url.pathname}`;
}
