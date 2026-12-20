import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { startDispatcher, type DispatcherHandle } from '../../server/src/infrastructure/queue/dispatcher';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

const token = 'design-workspace-browser-test-owner';
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext | undefined;
let runtime: Awaited<ReturnType<typeof composeApp>> | undefined;
let dispatcher: DispatcherHandle | undefined;
let closing: Promise<void> | undefined;
const close = () => closing ??= (async () => {
  await dispatcher?.stop();
  await runtime?.app.close();
  await database?.close();
  await container?.stop();
  if (process.connected) process.disconnect();
})();
process.on('message', message => { if (message === 'close') void close(); });
process.on('disconnect', () => { void close(); });

try {
  process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm').start();
  database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 5,
    idleTimeoutMs: 5_000, statementTimeoutMs: 20_000 });
  await migrateDatabase(database);
  runtime = await composeApp({
    database,
    env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token, RECUT_MEDIA_STORAGE: 'memory',
      RECUT_AI_PROVIDER: 'fake', RECUT_SCRIPT_PROVIDER: 'fake', NODE_ENV: 'test',
      RECUT_DESIGN_WORKSPACE_ENABLED: 'true', RECUT_DEV_DESIGN_ANALYSIS_ONLY: 'true' },
    logger: false,
  });
  const baseUrl = await runtime.app.listen({ host: '127.0.0.1', port: 0 });
  const actor = runtime.composition.workers.find(worker => worker.jobType === 'DESIGN_GENERATION')!;
  await actor.recoverInterruptedJobs();
  dispatcher = startDispatcher([{ jobType: actor.jobType, run: () => actor.processNext() }],
    error => process.send?.({ error: String(error) }));
  process.send?.({ baseUrl });
} catch (error) {
  process.send?.({ error: String(error) });
  await close();
  process.exitCode = 1;
}
