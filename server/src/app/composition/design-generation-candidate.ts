import type { FastifyInstance } from 'fastify';
import type { RecutDatabase } from '../../infrastructure/database/client';
import type { ProviderHealthRecorder, ProviderKeyResolver } from '../../modules/ai-credentials';
import {
  DesignAiDigestCache,
  DesignCampaignService,
  DesignCapabilityError,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  GuardedDesignAiCapabilities,
  HttpDesignWorkerAdapter,
  MockDesignAiCapabilities,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  readDesignWorkerToken,
  registerDesignGenerationRoutes,
  type DesignAiCapabilitiesPort,
  type DesignGenerationService,
  type DesignJobOrchestratorOptions,
  type DesignJobOrchestratorPort,
  type DesignMediaPort,
  type DesignRuntimeConfig,
  type DesignWorkerPort,
  type HttpDesignWorkerAdapterOptions,
  type WorkerEligibilityPolicy,
} from '../../modules/design-generation';
import { CloudinaryMediaBlobStore, type MediaBlobStore } from '../../modules/product-media';
import { PostgresProductMediaStore } from '../../modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../modules/product-media/adapters/outbound/storage/memory-media-blob-store';

export interface DesignGenerationCandidateOptions {
  readonly service?: DesignGenerationService;
  readonly orchestrator?: DesignJobOrchestratorPort;
  readonly ai?: DesignAiCapabilitiesPort;
  readonly worker?: DesignWorkerPort;
  readonly wrapAi?: (inner: DesignAiCapabilitiesPort) => DesignAiCapabilitiesPort;
  readonly wrapWorker?: (inner: DesignWorkerPort) => DesignWorkerPort;
  readonly blobStore?: MediaBlobStore;
  readonly blobProvider?: string;
  readonly storageEnvironment?: string;
  readonly media?: DesignMediaPort;
  readonly clock?: () => Date;
  readonly workerPolicy?: WorkerEligibilityPolicy;
  readonly runtimeConfig?: DesignRuntimeConfig;
  readonly workerHttp?: HttpDesignWorkerAdapterOptions;
  readonly providerKeyResolver?: Pick<ProviderKeyResolver, 'resolve'>;
  readonly providerHealthRecorder?: ProviderHealthRecorder;
  readonly aiCache?: DesignAiDigestCache;
  readonly orchestratorOptions?: Omit<DesignJobOrchestratorOptions, 'clock'>;
}

export interface DesignGenerationCandidateComposition {
  readonly service: DesignGenerationService;
  readonly orchestrator: DesignJobOrchestratorPort;
  registerRoutes(app: FastifyInstance): void;
}

function resolveBaseWorker(options: DesignGenerationCandidateOptions): DesignWorkerPort {
  if (options.worker) return options.worker;
  if (options.workerHttp) return new HttpDesignWorkerAdapter(options.workerHttp);
  if (options.runtimeConfig?.workerMode === 'http') {
    const httpCfg = options.runtimeConfig.workerHttp;
    const token = readDesignWorkerToken(options.runtimeConfig);
    if (!httpCfg || !token) {
      throw new DesignCapabilityError(
        'CONFIG',
        false,
        'HTTP worker mode requires complete URL, expected hostname, and bearer token.',
      );
    }
    return new HttpDesignWorkerAdapter({
      baseUrl: httpCfg.baseUrl,
      expectedHostname: httpCfg.expectedHostname,
      bearerToken: token,
      allowLoopbackHttp: httpCfg.allowLoopbackHttp,
    });
  }
  return new MockDesignWorker({ clock: options.clock });
}

function resolveBaseAi(options: DesignGenerationCandidateOptions): DesignAiCapabilitiesPort {
  const aiMode = options.runtimeConfig?.aiMode ?? 'fake';
  if (aiMode === 'live' && !options.ai) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      'Live AI mode requires an explicit live DesignAiCapabilitiesPort implementation.',
    );
  }
  const inner = options.ai ?? new MockDesignAiCapabilities({ clock: options.clock });
  const shouldGuard =
    options.runtimeConfig !== undefined
    || options.providerKeyResolver !== undefined
    || options.providerHealthRecorder !== undefined
    || options.aiCache !== undefined;
  if (!shouldGuard) {
    return inner;
  }
  return new GuardedDesignAiCapabilities(inner, {
    mode: aiMode,
    services: options.runtimeConfig?.aiConfig,
    keyResolver: options.providerKeyResolver,
    healthRecorder: options.providerHealthRecorder,
    cache: options.aiCache,
    clock: options.clock,
  });
}

/**
 * Composition factory for Design Generation used by composeBackend and test harnesses.
 */
export function composeDesignGenerationCandidate(
  database: RecutDatabase,
  options: DesignGenerationCandidateOptions = {},
): DesignGenerationCandidateComposition {
  const store = new PostgresDesignGenerationStore(database);
  const blobStore = options.blobStore ?? new MemoryMediaBlobStore();
  const blobProvider =
    options.blobProvider
    ?? (blobStore instanceof CloudinaryMediaBlobStore ? 'cloudinary' : 'memory');
  const media =
    options.media
    ?? new DesignMediaAdapter(new PostgresProductMediaStore(database), blobStore, {
      storageEnvironment: options.storageEnvironment ?? 'test',
      blobProvider,
    });

  const baseAi = resolveBaseAi(options);
  const ai = options.wrapAi ? options.wrapAi(baseAi) : baseAi;

  const baseWorker = resolveBaseWorker(options);
  const worker = options.wrapWorker ? options.wrapWorker(baseWorker) : baseWorker;

  const service =
    options.service
    ?? new DesignCampaignService(store, media, {
      clock: options.clock,
      workerPolicy: options.workerPolicy,
    });
  const orchestrator =
    options.orchestrator
    ?? new DesignJobOrchestrator(store, media, ai, worker, {
      ...options.orchestratorOptions,
      clock: options.clock,
    });

  return {
    service,
    orchestrator,
    registerRoutes(app: FastifyInstance) {
      registerDesignGenerationRoutes(app, service);
    },
  };
}
