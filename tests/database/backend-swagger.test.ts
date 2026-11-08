import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

test('SWG-006: canonical composition gates local documentation and documentation reads leave owned PostgreSQL unchanged', { timeout: 120_000 }, async t => {
  const container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_swagger_test').withUsername('recut_test').withPassword('owned-swagger-fixture').start();
  const database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 3, idleTimeoutMs: 5_000, statementTimeoutMs: 10_000 });
  const apps: Awaited<ReturnType<typeof composeApp>>['app'][] = [];
  t.after(async () => {
    try { await Promise.all(apps.map(app => app.close())); }
    finally { try { await database.close(); } finally { await container.stop(); } }
  });
  await migrateDatabase(database);
  const env = { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'swagger-fixture-token-1234567890', RECUT_AI_PROVIDER: 'fake', RECUT_MEDIA_STORAGE: 'memory', NODE_ENV: 'development' };
  const assembled = await composeApp({ env, database, logger: false });
  apps.push(assembled.app);
  const snapshot = () => database.pool.query('select (select count(*)::int from users) as users, (select count(*)::int from projects) as projects, (select count(*)::int from jobs) as jobs');
  const before = (await snapshot()).rows;
  assert.equal(assembled.app.server.listening, false);
  for (const url of ['/docs/', '/docs/json', '/docs/static/swagger-ui.css']) {
    assert.equal((await assembled.app.inject({ url })).statusCode, 200, url);
  }
  assert.deepEqual((await snapshot()).rows, before);
  assert.equal((await assembled.app.inject({ url: '/api/v1/projects/00000000-0000-4000-8000-000000000002' })).statusCode, 401);
  for (const override of [{ SWAGGER_ENABLED: 'false' }, { NODE_ENV: 'production' }]) {
    const disabled = await composeApp({ env: { ...env, ...override }, database, logger: false });
    apps.push(disabled.app);
    assert.equal((await disabled.app.inject({ url: '/docs/json' })).statusCode, 401);
    assert.equal((await disabled.app.inject({ url: '/docs/json', headers: { authorization: `Bearer ${env.RECUT_DEV_TOKEN}` } })).statusCode, 404);
  }
});
