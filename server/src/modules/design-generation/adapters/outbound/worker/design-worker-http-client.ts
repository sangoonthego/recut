import type {
  DesignWorker,
  JobLookupInput,
  RetrieveOutputInput,
  StageReferenceInput,
  SubmitJobInput,
  WorkerCallOptions,
  WorkerCapabilities,
  WorkerHealth,
  WorkerJobStatus,
  WorkerReceipt,
  WorkerStageReceipt,
} from '../../../application/ports/design-worker';
import type { VerifiedGeneratedPng } from '../../../application/ports/reference-processor';
import { fetchWorkerCapabilities, fetchWorkerHealth } from './worker-capabilities';
import {
  validateDesignWorkerConfig,
  type DesignWorkerConfigInput,
  type ValidatedDesignWorkerConfig,
} from './worker-config';
import {
  cancelWorkerJob,
  readWorkerJobStatus,
  replayWorkerJobSameAttempt,
  submitWorkerJob,
} from './worker-jobs';
import { retrieveWorkerOutput } from './worker-output';
import { stageWorkerReference } from './worker-staging';
import { createNodeWorkerTransport, type WorkerHttpTransport } from './worker-transport';

export interface DesignWorkerClientDependencies {
  readonly transport?: WorkerHttpTransport;
  readonly nowMs?: () => number;
}

/**
 * Thin HTTP client facade implementing the DesignWorker application port over design-worker.v1.
 * Composes validated configuration, proxy/redirect-safe transport, schema checks, and S7.3 PNG verification.
 */
export function createDesignWorkerHttpClient(
  configInput: DesignWorkerConfigInput | ValidatedDesignWorkerConfig,
  dependencies?: DesignWorkerClientDependencies,
): DesignWorker {
  const config: ValidatedDesignWorkerConfig =
    'origin' in configInput ? configInput : validateDesignWorkerConfig(configInput);
  const transport = dependencies?.transport ?? createNodeWorkerTransport(config);
  const nowMs = dependencies?.nowMs ?? Date.now;

  return {
    health(options?: WorkerCallOptions): Promise<WorkerHealth> {
      return fetchWorkerHealth(transport, options);
    },

    capabilities(options?: WorkerCallOptions): Promise<WorkerCapabilities> {
      return fetchWorkerCapabilities(transport, options);
    },

    stageReference(input: StageReferenceInput, options?: WorkerCallOptions): Promise<WorkerStageReceipt> {
      return stageWorkerReference(transport, input, nowMs, options);
    },

    submitJob(input: SubmitJobInput, options?: WorkerCallOptions): Promise<WorkerReceipt> {
      return submitWorkerJob(transport, input, nowMs, options);
    },

    replaySameAttempt(input: SubmitJobInput, options?: WorkerCallOptions): Promise<WorkerReceipt> {
      return replayWorkerJobSameAttempt(transport, input, nowMs, options);
    },

    getJob(input: JobLookupInput, options?: WorkerCallOptions): Promise<WorkerJobStatus> {
      return readWorkerJobStatus(transport, input, nowMs, options);
    },

    cancelJob(input: JobLookupInput, options?: WorkerCallOptions): Promise<WorkerJobStatus> {
      return cancelWorkerJob(transport, input, nowMs, options);
    },

    retrieveOutput(input: RetrieveOutputInput, options?: WorkerCallOptions): Promise<VerifiedGeneratedPng> {
      return retrieveWorkerOutput(transport, input, nowMs, options);
    },
  };
}

