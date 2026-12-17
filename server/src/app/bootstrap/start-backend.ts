import { buildFastifyApp, type FastifyAppServices, type UserProvisioner, type AuthConfig } from '../../fastify-app';
import type { FastifyServerOptions } from 'fastify';
import { createDatabaseContext, type DatabaseContext, type DatabasePoolErrorHandler, type RecutDatabase } from '../../infrastructure/database/client';
import { databaseConfig } from '../../infrastructure/database/config';
import { runtimeConfig, type RuntimeConfig } from '../../infrastructure/config/runtime';
import { intervalScheduler, startDispatcher, type IntervalScheduler } from '../../infrastructure/queue/dispatcher';
import type { FoundationRepository } from '../../modules/foundation';
import { composeBackend, createFoundationRepository, type BackendComposition } from '../composition/backend';
import {
  composeDesignGeneration,
  openDesignLocalProductMediaBlobStore,
  parseDesignGenerationFeatureConfig,
} from '../composition/design-generation';
import { composeProductMedia } from '../composition/product-media';
import { startProductMediaSweeper, type ProductMediaSweepTarget, type ProductMediaSweeperOptions } from './product-media-sweeper';
import type { IdentityVerifier } from '../../modules/auth/domain/identityVerifier';
import { DevIdentityVerifier } from '../../modules/auth/infrastructure/adapters/devIdentityVerifier';
import { SupabaseJwtVerifier } from '../../modules/auth/infrastructure/adapters/supabaseJwtVerifier';
import type { ControlScriptProvider } from '../../../../ai/capabilities/control-script-generation';

type Signal = 'SIGINT' | 'SIGTERM';
interface RuntimeServer {
  listen(options: { port: number; host: string }): Promise<unknown>;
  close(): Promise<void>;
  log: { error(context: Record<string, unknown>, message: string): void };
}

/** Bootstrap seams for owned-resource tests, not a service locator. */
export interface BootstrapDependencies {
  createDatabase(env: NodeJS.ProcessEnv, onError: DatabasePoolErrorHandler): Pick<DatabaseContext, 'db' | 'check' | 'close'>;
  createFoundation(database: RecutDatabase): FoundationRepository & UserProvisioner;
  compose(database: RecutDatabase, foundation: FoundationRepository, env: NodeJS.ProcessEnv): BackendComposition;
  createServer(services: FastifyAppServices, auth: AuthConfig): RuntimeServer;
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

export interface ComposeAppOptions {
  controlScript?: { provider?: ControlScriptProvider; timeoutMs?: number };
  env?: NodeJS.ProcessEnv;
  database?: DatabaseContext;
  verifier?: IdentityVerifier;
  logger?: FastifyServerOptions['logger'];
  onPoolError?: DatabasePoolErrorHandler;
  allowInsecureHttpForTesting?: boolean;
}

/** Shared production/Auth-DB assembly; it acquires resources but does not start a worker or listener. */
export async function composeApp(options: ComposeAppOptions = {}) {
  const env = options.env ?? process.env;
  const authConfig = runtimeConfig(env, { allowInsecureHttpForTesting: options.allowInsecureHttpForTesting });
  const database = options.database ?? createDatabaseContext(databaseConfig(env), options.onPoolError);
  let app: ReturnType<typeof buildFastifyApp> | undefined;
  try {
    await database.check();
    const foundation = createFoundationRepository(database.db);
    if (authConfig.mode === 'dev' && !await foundation.findUser(authConfig.ownerId)) {
      await foundation.createUser({ id: authConfig.ownerId, email: 'local-developer@recut.invalid', fullName: 'Local ReCut Developer' });
    }
    const designConfig = parseDesignGenerationFeatureConfig(env);
    const localMediaBlobStore = designConfig
      ? await openDesignLocalProductMediaBlobStore(designConfig)
      : undefined;
    const productMedia = composeProductMedia(database.db, env, localMediaBlobStore
      ? { blobStore: localMediaBlobStore, blobProvider: 'local' }
      : undefined);
    const composition = composeBackend(database.db, foundation, env, {
      controlScript: options.controlScript,
      productMedia: productMedia.productMedia,
      designGeneration: {
        blobStore: productMedia.blobStore,
        storageEnvironment: productMedia.storageEnvironment,
      },
    });
    const designGeneration = designConfig
      ? await composeDesignGeneration(designConfig, {
          env,
          database: database.db,
          pool: database.pool,
          productMedia: productMedia.productMedia,
        })
      : undefined;
    const workers = designGeneration && !composition.workers.some(w => w.jobType === designGeneration.worker.jobType)
      ? [...composition.workers, designGeneration.worker]
      : composition.workers;
    const finalComposition = designGeneration
      ? { ...composition, workers }
      : composition;
    const verifier = options.verifier ?? (authConfig.mode === 'supabase'
      ? new SupabaseJwtVerifier({ issuer: authConfig.issuer, audience: authConfig.audience,
        jwksUrl: authConfig.jwksUrl, clockTolerance: authConfig.clockTolerance })
      : new DevIdentityVerifier(new Map([[authConfig.token, authConfig.ownerId]])));
    app = buildFastifyApp({
      ...finalComposition.services,
      productMedia: productMedia.productMedia,
      generationContext: finalComposition.generationContext,
      ...(designGeneration ? { designGeneration: designGeneration.facade } : {}),
    },
      { verifier, mode: authConfig.mode, userRepository: foundation }, options.logger ?? true, undefined,
      { documentation: authConfig.mode === 'dev' && env.SWAGGER_ENABLED !== 'false', nodeEnv: env.NODE_ENV });
    return {
      app, authConfig, database, foundation, verifier, composition: finalComposition,
      service: finalComposition.services.productProfile,
      creativeSetupService: finalComposition.services.creativeSetup,
      creativeAngleService: finalComposition.services.creativeAngle,
      productMediaService: productMedia.productMedia,
      generationContext: finalComposition.generationContext,
      ...(designGeneration ? { designGeneration } : {}),
    };
  } catch (error) {
    if (!options.database) {
      // A failed close must not replace the original startup failure.
      try { await app?.close(); } catch { /* preserve original failure */ }
      try { await database.close(); } catch { /* preserve original failure */ }
    }
    throw error;
  }
}

/** Explicit startup only: main calls this, never the injectable HTTP factory. */
export async function startBackend(options: {
  env?: NodeJS.ProcessEnv;
  dependencies?: BootstrapDependencies;
  /** Timing seams for the orphan-blob sweeper (production path only). */
  productMediaSweeper?: Partial<Omit<ProductMediaSweeperOptions, 'onError'>>;
} = {}) {
  const env = options.env ?? process.env;
  const dependencies = options.dependencies ?? defaultDependencies;
  let reportPoolError: DatabasePoolErrorHandler = error => {
    process.stderr.write(`${JSON.stringify({ level: 'error', event: 'postgres_pool_error', errorClass: error.name, message: error.message })}\n`);
  };
  let database: Pick<DatabaseContext, 'db' | 'check' | 'close'> | undefined;
  let app: RuntimeServer | undefined;
  let dispatcher: ReturnType<typeof startDispatcher> | undefined;
  let mediaSweeper: { stop(): void } | undefined;
  let mediaSweepTarget: ProductMediaSweepTarget | undefined;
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
      mediaSweeper?.stop();
      const drain = dispatcher?.stop();
      try { await app?.close(); }
      finally {
        try { await drain; }
        finally { await database?.close(); }
      }
    })();
    return closing;
  };
  try {
    let config: RuntimeConfig;
    let composition: BackendComposition;
    if (options.dependencies) {
      // Existing injected bootstrap seam retains its observable order and dev-token compatibility.
      config = runtimeConfig(env);
      database = dependencies.createDatabase(env, error => reportPoolError(error));
      await database.check();
      const foundation = dependencies.createFoundation(database.db);
      if (config.mode === 'dev' && !await foundation.findUser(config.ownerId)) {
        await foundation.createUser({ id: config.ownerId, email: 'local-developer@recut.invalid', fullName: 'Local ReCut Developer' });
      }
      composition = dependencies.compose(database.db, foundation, env);
      const auth: AuthConfig = config.mode === 'dev'
        ? new Map([[config.token, config.ownerId]])
        : { mode: 'supabase', userRepository: foundation,
          verifier: new SupabaseJwtVerifier({ issuer: config.issuer, audience: config.audience,
            jwksUrl: config.jwksUrl, clockTolerance: config.clockTolerance }) };
      app = dependencies.createServer(composition.services, auth);
    } else {
      // Production uses the same Auth/database/application composition exercised by Auth TC-013.
      const assembled = await composeApp({ env, onPoolError: error => reportPoolError(error) });
      config = assembled.authConfig;
      database = assembled.database;
      composition = assembled.composition;
      app = assembled.app;
      mediaSweepTarget = assembled.productMediaService;
    }
    const server = app;
    reportPoolError = error => server.log.error({ err: error, event: 'postgres_pool_error' }, 'unexpected PostgreSQL pool failure');
    for (const worker of composition.workers) await worker.recoverInterruptedJobs();
    dispatcher = startDispatcher(composition.workers.map(worker => ({ jobType: worker.jobType, run: () => worker.processNext() })),
      (error, jobType) => server.log.error({ err: error, jobType, event: 'worker_iteration_failed' }, 'Generation worker iteration failed'), dependencies.schedule);
    await app.listen({ port: config.port, host: '127.0.0.1' });
    if (mediaSweepTarget) {
      // Started only after the listener is up, never awaited: a slow or failing sweep cannot block start or shutdown.
      mediaSweeper = startProductMediaSweeper(mediaSweepTarget, {
        ...options.productMediaSweeper,
        onError: error => server.log.error({ err: error, event: 'product_media_sweep_failed' }, 'Product media orphan sweep failed'),
      });
    }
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
