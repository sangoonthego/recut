export { registerDesignGenerationRoutes } from './adapters/inbound/http/routes';
export { DesignGenerationFacade } from './application/campaign/design-generation-facade';
export type { DesignGenerationFacadeDeps } from './application/campaign/design-generation-facade';
export {
  createDesignCampaignDispatchActor,
  executeNextCampaignJob,
  type ExecuteCampaignDeps,
} from './application/campaign/execute-campaign';
export { recoverInterruptedCampaigns } from './application/recovery/recover-campaign';
export { BaselineAiPreparationAdapter } from './adapters/outbound/ai/baseline-preparation-adapter';
export { SharpReferenceProcessor } from './adapters/outbound/image/reference-normalizer';
export { ProductMediaReaderAdapter } from './adapters/outbound/media/product-media-reader-adapter';
export { PostgresProjectProductReader } from './adapters/outbound/media/project-product-reader-adapter';
export {
  InMemoryCampaignJobRepository,
  InProcessWorkerLease,
} from './adapters/outbound/persistence/in-memory-campaign-store';
export {
  InMemoryDesignDraftRepository,
  openLocalFileDesignDraftRepository,
} from './adapters/outbound/persistence/local-draft-repository';
export { PostgresDesignArtifactRepository } from './adapters/outbound/persistence/postgres-artifact-repository';
export { PostgresCampaignJobRepository } from './adapters/outbound/persistence/postgres-campaign-repository';
export { PostgresAdvisoryWorkerLease } from './adapters/outbound/persistence/postgres-execution-lease';
export { openLocalDesignArtifactStore } from './adapters/outbound/storage/local-artifact-store';
export { openLocalProductMediaBlobStore } from './adapters/outbound/storage/local-product-media-blob-store';
export { createDesignWorkerHttpClient } from './adapters/outbound/worker/design-worker-http-client';
export { parseDesignWorkerEnv } from './adapters/outbound/worker/worker-config';
export type { DesignWorker, WorkerProfileCapabilities } from './application/ports/design-worker';
export type { CampaignJobRepository } from './application/ports/campaign-repository';
export type { DesignArtifactRepository } from './application/ports/artifact-repository';
export type { DesignArtifactStore } from './application/ports/artifact-store';
export type { DesignDraftRepository } from './application/ports/draft-repository';
export type { WorkerExecutionLease } from './application/ports/execution-lease';
export type { ProductMediaReader } from './application/ports/product-media-reader';
export type { ProjectProductReader } from './application/ports/project-product-reader';
export { DESIGN_CAMPAIGN_JOB_TYPE } from './domain/campaign/campaign-state';
