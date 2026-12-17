import { isAbsolute } from 'node:path';
import type { Pool } from 'pg';
import liveFluxProfileDoc from '../../../../ai/design-worker/flux3-int8-convrot-profile.json';
import mockProfileDoc from '../../../../ai/design-worker/mock-profile.json';
import type { RecutDatabase } from '../../infrastructure/database/client';
import {
  BaselineAiPreparationAdapter,
  createDesignWorkerHttpClient,
  DESIGN_CAMPAIGN_JOB_TYPE,
  DesignGenerationFacade,
  executeNextCampaignJob,
  InProcessWorkerLease,
  openLocalDesignArtifactStore,
  openLocalFileDesignDraftRepository,
  openLocalProductMediaBlobStore,
  parseDesignWorkerEnv,
  PostgresAdvisoryWorkerLease,
  PostgresCampaignJobRepository,
  PostgresDesignArtifactRepository,
  PostgresProjectProductReader,
  ProductMediaReaderAdapter,
  recoverInterruptedCampaigns,
  SharpReferenceProcessor,
  type CampaignJobRepository,
  type DesignArtifactRepository,
  type DesignArtifactStore,
  type DesignDraftRepository,
  type DesignWorker,
  type ProductMediaReader,
  type ProjectProductReader,
  type WorkerExecutionLease,
  type WorkerProfileCapabilities,
} from '../../modules/design-generation';
import type { MediaBlobStore, ProductMediaService } from '../../modules/product-media';
import type { BackgroundWorker } from './backend';

export interface DesignGenerationFeatureConfig {
  readonly enabled: true;
  readonly storage: 'local';
  readonly storageRoot: string;
  readonly simulated: boolean;
  readonly workerConfig: ReturnType<typeof parseDesignWorkerEnv>;
  readonly profile: WorkerProfileCapabilities;
  readonly sampling: {
    readonly steps: number;
    readonly guidance: number;
    readonly sampler: string;
    readonly scheduler: string;
  };
}

export interface DesignGenerationComposition {
  readonly facade: DesignGenerationFacade;
  readonly worker: BackgroundWorker;
  readonly simulated: boolean;
  readonly storageRoot: string;
}

export interface ComposeDesignGenerationOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly database?: RecutDatabase;
  readonly pool?: Pool;
  readonly productMedia?: Pick<ProductMediaService, 'getContent' | 'listMedia'>;
  readonly holderId?: string;
  readonly pollIntervalMs?: number;
  readonly repositoryRoot?: string;
  // Isolated test seams (never activated implicitly in production).
  readonly worker?: DesignWorker;
  readonly draftRepository?: DesignDraftRepository;
  readonly campaignRepository?: CampaignJobRepository;
  readonly artifactStore?: DesignArtifactStore;
  readonly artifactRepository?: DesignArtifactRepository;
  readonly lease?: WorkerExecutionLease;
  readonly projectProductReader?: ProjectProductReader;
  readonly mediaReader?: ProductMediaReader;
}

function normalizeFlag(raw: string | undefined): string {
  return (raw ?? '').trim().toLowerCase();
}

function loadPinnedProfile(simulated: boolean): {
  readonly profile: WorkerProfileCapabilities;
  readonly sampling: DesignGenerationFeatureConfig['sampling'];
} {
  const doc = simulated ? mockProfileDoc : liveFluxProfileDoc;
  return {
    profile: doc.capabilities as WorkerProfileCapabilities,
    sampling: doc.settings,
  };
}

/**
 * Parses and validates feature-gated Design Generation runtime configuration.
 * - Disabled by default (returns `undefined` unless `RECUT_DESIGN_GENERATION_ENABLED=true`).
 * - Rejects activation in `NODE_ENV=production` (development-only temporary integration).
 * - Never falls back silently from live HTTPS mode to simulated loopback mode.
 */
export function parseDesignGenerationFeatureConfig(
  env: NodeJS.ProcessEnv = process.env,
): DesignGenerationFeatureConfig | undefined {
  const flag = normalizeFlag(env.RECUT_DESIGN_GENERATION_ENABLED);
  if (flag === '' || flag === 'false' || flag === '0') {
    return undefined;
  }
  if (flag !== 'true' && flag !== '1') {
    throw new Error('RECUT_DESIGN_GENERATION_ENABLED must be true or false.');
  }
  if (normalizeFlag(env.NODE_ENV) === 'production') {
    throw new Error('Design Generation candidate integration cannot be enabled when NODE_ENV=production.');
  }

  const storage = normalizeFlag(env.RECUT_DESIGN_STORAGE);
  if (storage !== 'local') {
    throw new Error('RECUT_DESIGN_STORAGE must be set to "local" when RECUT_DESIGN_GENERATION_ENABLED=true.');
  }
  const storageRoot = (env.RECUT_DESIGN_STORAGE_ROOT ?? '').trim();
  if (!storageRoot || !isAbsolute(storageRoot)) {
    throw new Error('RECUT_DESIGN_STORAGE_ROOT must be an explicit absolute external directory path.');
  }

  const workerMode = normalizeFlag(env.RECUT_DESIGN_WORKER_MODE);
  if (workerMode !== '' && workerMode !== 'remote' && workerMode !== 'simulated') {
    throw new Error('RECUT_DESIGN_WORKER_MODE must be "remote" or "simulated".');
  }
  const simulated = workerMode === 'simulated';
  const workerConfig = parseDesignWorkerEnv(env, { allowLoopbackHttp: simulated });
  const { profile, sampling } = loadPinnedProfile(simulated);

  return Object.freeze({
    enabled: true,
    storage: 'local',
    storageRoot,
    simulated,
    workerConfig,
    profile,
    sampling,
  });
}

/**
 * Opens the external local-disk MediaBlobStore for ProductMediaService when
 * local Design Generation integration is explicitly enabled.
 */
export async function openDesignLocalProductMediaBlobStore(
  config: DesignGenerationFeatureConfig,
  repositoryRoot?: string,
): Promise<MediaBlobStore> {
  return openLocalProductMediaBlobStore({
    root: config.storageRoot,
    repositoryRoot,
  });
}

/**
 * Composes the feature-gated Design Generation application facade and sequential
 * BackgroundWorker reusing verified S7.2, S7.3, S7.4A, and S7.4B modules.
 */
export async function composeDesignGeneration(
  config: DesignGenerationFeatureConfig,
  options: ComposeDesignGenerationOptions,
): Promise<DesignGenerationComposition> {
  const artifactStore = options.artifactStore ?? await openLocalDesignArtifactStore({
    root: config.storageRoot,
    repositoryRoot: options.repositoryRoot,
  });
  const draftRepository = options.draftRepository ?? await openLocalFileDesignDraftRepository({
    root: config.storageRoot,
    repositoryRoot: options.repositoryRoot,
  });

  if (!options.campaignRepository && !options.database) {
    throw new Error('composeDesignGeneration requires database or campaignRepository.');
  }
  if (!options.artifactRepository && !options.database) {
    throw new Error('composeDesignGeneration requires database or artifactRepository.');
  }
  if (!options.projectProductReader && (!options.database || !options.productMedia)) {
    throw new Error('composeDesignGeneration requires database + productMedia or projectProductReader.');
  }
  if (!options.mediaReader && !options.productMedia) {
    throw new Error('composeDesignGeneration requires productMedia or mediaReader.');
  }

  const campaignRepository: CampaignJobRepository =
    options.campaignRepository ?? new PostgresCampaignJobRepository(options.database!);
  const artifactRepository: DesignArtifactRepository =
    options.artifactRepository ?? new PostgresDesignArtifactRepository(options.database!);
  const projectProductReader: ProjectProductReader =
    options.projectProductReader ?? new PostgresProjectProductReader(options.database!, options.productMedia!);
  const mediaReader: ProductMediaReader =
    options.mediaReader ?? new ProductMediaReaderAdapter(options.productMedia!);
  const lease: WorkerExecutionLease =
    options.lease ?? (options.pool ? new PostgresAdvisoryWorkerLease(options.pool) : new InProcessWorkerLease());
  const workerClient: DesignWorker = options.worker ?? createDesignWorkerHttpClient(config.workerConfig);
  const referenceProcessor = new SharpReferenceProcessor();
  const aiPreparation = new BaselineAiPreparationAdapter();
  const holderId = options.holderId ?? `recut-dg-worker-${process.pid}`;

  const facade = new DesignGenerationFacade({
    draftRepository,
    campaignRepository,
    projectProductReader,
    mediaReader,
    referenceProcessor,
    artifactStore,
    artifactRepository,
    aiPreparation,
    worker: workerClient,
    profile: config.profile,
    simulated: config.simulated,
    sampling: config.sampling,
  });

  const worker: BackgroundWorker = {
    jobType: DESIGN_CAMPAIGN_JOB_TYPE,
    async recoverInterruptedJobs(): Promise<number> {
      const summary = await recoverInterruptedCampaigns({
        repository: campaignRepository,
        artifactStore,
        artifactRepository,
        worker: workerClient,
        lease,
        holderId: `${holderId}-recovery`,
        pollIntervalMs: options.pollIntervalMs,
      });
      return summary.reconciledJobIds.length;
    },
    async processNext(): Promise<boolean> {
      const outcome = await executeNextCampaignJob({
        repository: campaignRepository,
        artifactStore,
        artifactRepository,
        aiPreparation,
        worker: workerClient,
        lease,
        holderId,
        pollIntervalMs: options.pollIntervalMs,
      });
      return outcome.kind === 'PROCESSED';
    },
  };

  return {
    facade,
    worker,
    simulated: config.simulated,
    storageRoot: config.storageRoot,
  };
}
