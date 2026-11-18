import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import react from '@vitejs/plugin-react';
import { build, preview } from 'vite';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { intervalScheduler } from '../../server/src/infrastructure/queue/dispatcher';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { startBackend } from '../../server/src/app/bootstrap/start-backend';
import { composeBackend, createFoundationRepository } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { FakeCreativeAngleProvider } from '../../server/src/integrations/ai/creative-angle';
import { hasActiveScriptWork } from '../../server/src/modules/control-script';
import { PostgresCreativeAngleRepository } from '../../server/src/shared/persistence/postgresCreativeAngleRepository';
import { CreativeAngleApplicationService } from '../../server/src/workflows/creative-angle/service';

const token = 'recut-script-e2e-local-token-2026';
const otherOwner = randomUUID();
const otherToken = randomBytes(24).toString('hex');
const backendPort = Number(process.env.RECUT_SCRIPT_E2E_BACKEND_PORT ?? 3001);
if (!Number.isInteger(backendPort) || backendPort < 1024 || backendPort > 65535)
  throw new Error('Invalid Script E2E backend port.');
let container: StartedPostgreSqlContainer | undefined;
let backend: Awaited<ReturnType<typeof startBackend>> | undefined;
let frontend: Awaited<ReturnType<typeof preview>> | undefined;
let bundleDirectory: string | undefined;
let closing: Promise<void> | undefined;

async function removeOwnedBundle() {
  if (!bundleDirectory) return;
  const root = path.resolve(tmpdir()), target = path.resolve(bundleDirectory);
  const stat = await lstat(target);
  if (path.dirname(target) !== root || !path.basename(target).startsWith('recut-script-e2e-bundle-')
    || !stat.isDirectory() || stat.isSymbolicLink() || path.dirname(await realpath(target)) !== await realpath(root))
    throw new Error('Refusing an unexpected temporary bundle path.');
  await rm(target, { recursive: true });
  bundleDirectory = undefined;
}

function close() {
  if (!closing) closing = (async () => {
    const failures: unknown[] = [];
    try { await frontend?.close(); } catch (error) { failures.push(error); }
    try { await backend?.close(); } catch (error) { failures.push(error); }
    try { await container?.stop(); } catch (error) { failures.push(error); }
    if (failures.length) throw failures[0];
    // Teardown treats the bundle's removal as proof that all resources closed.
    await removeOwnedBundle();
  })();
  return closing;
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  void close().then(() => process.exit(0), () => process.exit(1));
  setTimeout(() => process.exit(1), 5000).unref();
});

try {
  bundleDirectory = await mkdtemp(path.join(tmpdir(), 'recut-script-e2e-bundle-'));
  await build({ configFile: false, envFile: false, plugins: [react()],
    resolve: { alias: { '@': path.resolve('src') } },
    define: { 'import.meta.env.VITE_AUTH_MODE': JSON.stringify('dev') },
    build: { outDir: bundleDirectory, emptyOutDir: false }, logLevel: 'warn' });
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_script_fe_e2e_test').withUsername('recut_test')
    .withPassword('script-fe-owned-test-only').start();
  const connectionString = container.getConnectionUri();
  const target = new URL(connectionString);
  if (!['localhost', '127.0.0.1'].includes(target.hostname) || target.pathname !== '/recut_script_fe_e2e_test'
    || Number(target.port) <= 1024 || ['5432', '54322'].includes(target.port))
    throw new Error('Refusing a non-owned E2E database target.');
  const migration = createDatabaseContext({ connectionString, poolMax: 3,
    idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
  try {
    const result = await migration.pool.query<{ name: string }>('select current_database() as name');
    if (result.rows[0]?.name !== 'recut_script_fe_e2e_test') throw new Error('Unexpected E2E database identity.');
    await migrateDatabase(migration);
    await createFoundationRepository(migration.db).createUser({ id: otherOwner, email: 'other-e2e-owner@recut.invalid' });
  }
  finally { await migration.close(); }
  const fake = new FakeCreativeAngleProvider();
  const fail = new FakeCreativeAngleProvider('provider-error');
  const failedJobs = new Set<string>();
  backend = await startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token,
    DATABASE_URL: connectionString, PORT: String(backendPort), NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
    RECUT_AI_PROVIDER: 'fake', RECUT_ANGLE_PROVIDER: 'fake', RECUT_SCRIPT_PROVIDER: 'fake',
    DATABASE_POOL_MAX: '5', DATABASE_IDLE_TIMEOUT_MS: '5000', DATABASE_STATEMENT_TIMEOUT_MS: '20000' },
    dependencies: {
      createDatabase: (env, onError) => createDatabaseContext(databaseConfig(env), onError),
      createFoundation: createFoundationRepository,
      compose(database, foundation, env) {
        const composition = composeBackend(database, foundation, env);
        const creativeAngle = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database, hasActiveScriptWork), {
          descriptor: fake.descriptor,
          generate(input) {
            if (input.profile.facts.name.startsWith('[E2E retry] ') && !failedJobs.has(input.taskId)) {
              failedJobs.add(input.taskId);
              return fail.generate(input);
            }
            return fake.generate(input);
          },
        });
        return { services: { ...composition.services, creativeAngle },
          workers: composition.workers.map(worker => worker.jobType === 'CREATIVE_ANGLE' ? {
            jobType: worker.jobType, recoverInterruptedJobs: () => creativeAngle.recoverInterruptedJobs(),
            processNext: () => creativeAngle.processNext(),
          } : worker) };
      },
      createServer(services, identities) {
        if (!(identities instanceof Map)) throw new Error('The owned harness requires dev test identities.');
        return buildFastifyApp(services, new Map([...identities, [otherToken, otherOwner]]), false);
      },
      schedule: intervalScheduler,
      signals: process,
    } });
  frontend = await preview({ configFile: false, envFile: false, plugins: [{
    name: 'owned-script-e2e-identity',
    configurePreviewServer(server) {
      server.middlewares.use('/__e2e/identity', (_request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ purpose: 'FE-CONTROL-SCRIPT-01', database: 'owned-container', provider: 'fake' }));
      });
      server.middlewares.use('/__e2e/shutdown', (request, response) => {
        if (request.method !== 'POST' || request.headers['x-recut-test-token'] !== token || !bundleDirectory) {
          response.statusCode = 403;
          response.end();
          return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.setHeader('Connection', 'close');
        response.end(JSON.stringify({ bundle: path.basename(bundleDirectory) }));
        setImmediate(() => { void close().then(() => process.exit(0), () => process.exit(1)); });
      });
    },
  }], build: { outDir: bundleDirectory },
    preview: { host: '127.0.0.1', port: 4177, strictPort: true, proxy: { '/api': {
      target: `http://127.0.0.1:${backendPort}`, changeOrigin: true,
      configure(proxy) {
        proxy.on('proxyReq', (request, incoming) => {
          const identity = incoming.headers['x-recut-test-identity'];
          request.removeHeader('x-recut-test-identity');
          request.removeHeader('Authorization');
          if (identity !== 'anonymous') request.setHeader('Authorization', `Bearer ${identity === 'other' ? otherToken : token}`);
        });
      },
    } } },
  });
  console.log('Owned Control Script E2E ready at http://127.0.0.1:4177');
} catch (error) {
  await close();
  throw error;
}
