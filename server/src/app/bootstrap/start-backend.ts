import { buildFastifyApp, type FastifyAppServices } from '../../fastify-app';
import { createDatabaseContext, type DatabaseContext, type DatabasePoolErrorHandler, type RecutDatabase } from '../../infrastructure/database/client';
import { databaseConfig } from '../../infrastructure/database/config';
import { runtimeConfig } from '../../infrastructure/config/runtime';
import { intervalScheduler, startDispatcher, type IntervalScheduler } from '../../infrastructure/queue/dispatcher';
import type { FoundationRepository } from '../../modules/foundation';
import { composeBackend, createFoundationRepository, type BackendComposition } from '../composition/backend';

type Signal = 'SIGINT' | 'SIGTERM';
interface RuntimeServer {
  listen(options: { port: number; host: string }): Promise<unknown>;
  close(): Promise<void>;
  log: { error(context: Record<string, unknown>, message: string): void };
}

/** Bootstrap seams for owned-resource tests, not a service locator. */
export interface BootstrapDependencies {
  createDatabase(env: NodeJS.ProcessEnv, onError: DatabasePoolErrorHandler): Pick<DatabaseContext, 'db' | 'check' | 'close'>;
  createFoundation(database: RecutDatabase): FoundationRepository;
  compose(database: RecutDatabase, foundation: FoundationRepository, env: NodeJS.ProcessEnv): BackendComposition;
  createServer(services: FastifyAppServices, identities: ReadonlyMap<string, string>): RuntimeServer;
  schedule: IntervalScheduler;
  signals: { on(signal: Signal, callback: () => void): void; off(signal: Signal, callback: () => void): void };
}

const defaultDependencies: BootstrapDependencies = {
  createDatabase: (env, onError) => createDatabaseContext(databaseConfig(env), onError),
  createFoundation: createFoundationRepository,
  compose: composeBackend,
  createServer: buildFastifyApp,
  schedule: intervalScheduler,
  signals: process,
};

/** Explicit startup only: main calls this, never the injectable HTTP factory. */
export async function startBackend(options: { env?: NodeJS.ProcessEnv; dependencies?: BootstrapDependencies } = {}) {
  const env = options.env ?? process.env;
  const dependencies = options.dependencies ?? defaultDependencies;
  const config = runtimeConfig(env);
  let reportPoolError: DatabasePoolErrorHandler = error => {
    process.stderr.write(`${JSON.stringify({ level: 'error', event: 'postgres_pool_error', errorClass: error.name, message: error.message })}\n`);
  };
  const database = dependencies.createDatabase(env, error => reportPoolError(error));
  let app: RuntimeServer | undefined;
  let dispatcher: ReturnType<typeof startDispatcher> | undefined;
  let closing: Promise<void> | undefined;
  let signalsAttached = false;
  const signalClose = () => { void close().catch(error => app?.log.error({ err: error, event: 'shutdown_failed' }, 'Backend shutdown failed')); };
  const close = (): Promise<void> => {
    if (!closing) closing = (async () => {
      if (signalsAttached) {
        dependencies.signals.off('SIGINT', signalClose);
        dependencies.signals.off('SIGTERM', signalClose);
        signalsAttached = false;
      }
      const drain = dispatcher?.stop();
      try { await app?.close(); }
      finally {
        try { await drain; }
        finally { await database.close(); }
      }
    })();
    return closing;
  };
  try {
    await database.check();
    const foundation = dependencies.createFoundation(database.db);
    if (!await foundation.findUser(config.ownerId)) {
      await foundation.createUser({ id: config.ownerId, email: 'local-developer@recut.invalid', fullName: 'Local ReCut Developer' });
    }
    const composition = dependencies.compose(database.db, foundation, env);
    app = dependencies.createServer(composition.services, new Map([[config.token, config.ownerId]]));
    const server = app;
    reportPoolError = error => server.log.error({ err: error, event: 'postgres_pool_error' }, 'unexpected PostgreSQL pool failure');
    for (const worker of composition.workers) await worker.recoverInterruptedJobs();
    dispatcher = startDispatcher(composition.workers.map(worker => ({ jobType: worker.jobType, run: () => worker.processNext() })),
      (error, jobType) => server.log.error({ err: error, jobType, event: 'worker_iteration_failed' }, 'Generation worker iteration failed'), dependencies.schedule);
    await app.listen({ port: config.port, host: '127.0.0.1' });
    dependencies.signals.on('SIGINT', signalClose);
    dependencies.signals.on('SIGTERM', signalClose);
    signalsAttached = true;
    return { app, close };
  } catch (error) {
    try { await close(); }
    catch (cleanupError) { app?.log.error({ err: cleanupError, event: 'startup_cleanup_failed' }, 'Backend startup cleanup failed'); }
    throw error;
  }
}
