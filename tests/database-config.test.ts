import assert from 'node:assert/strict';
import { test } from 'node:test';
import { databaseConfig, describeDatabase } from '../server/src/shared/database/config';
import { createDatabaseContext } from '../server/src/shared/database/client';

test('database configuration is explicit, bounded, and safe to describe', () => {
  const config = databaseConfig({
    DATABASE_URL: 'postgresql://recut:super-secret@127.0.0.1:55432/recut_test',
    DATABASE_POOL_MAX: '7',
    DATABASE_IDLE_TIMEOUT_MS: '9000',
    DATABASE_STATEMENT_TIMEOUT_MS: '12000',
  });
  assert.equal(config.poolMax, 7);
  assert.equal(config.idleTimeoutMs, 9_000);
  assert.equal(config.statementTimeoutMs, 12_000);
  const description = describeDatabase(config.connectionString);
  assert.equal(description, 'postgresql://127.0.0.1:55432/recut_test');
  assert.doesNotMatch(description, /super-secret|recut@/);
});

test('database configuration rejects missing URLs, wrong protocols, and invalid pool limits', () => {
  assert.throws(() => databaseConfig({}), /DATABASE_URL is required/);
  assert.throws(() => databaseConfig({ DATABASE_URL: 'https://example.test/db' }), /postgres or postgresql/);
  assert.throws(() => databaseConfig({
    DATABASE_URL: 'postgresql://localhost/recut_test', DATABASE_POOL_MAX: '0',
  }), /DATABASE_POOL_MAX must be a positive integer/);
});

test('database context always owns an idle-pool error listener', async () => {
  const context = createDatabaseContext({
    connectionString: 'postgresql://localhost/recut_test',
    poolMax: 1,
    idleTimeoutMs: 1_000,
    statementTimeoutMs: 1_000,
  }, () => undefined);
  assert.equal(context.pool.listenerCount('error'), 1);
  await context.close();
});
