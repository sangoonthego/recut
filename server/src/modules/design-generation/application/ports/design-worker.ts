import type { DesignImageMime } from '../../domain/media';
import type { VerifiedGeneratedPng } from './reference-processor';

export const DESIGN_WORKER_PROTOCOL = 'design-worker.v1' as const;

export type WorkerCancellationMode = 'QUEUED' | 'COOPERATIVE' | 'NONE';

export type WorkerRemoteErrorCode =
  | 'WORKER_AUTH_REQUIRED'
  | 'WORKER_NOT_FOUND'
  | 'WORKER_INVALID_INPUT'
  | 'WORKER_CONFLICT'
  | 'WORKER_EPOCH_MISMATCH'
  | 'WORKER_NOT_CANCELLABLE'
  | 'WORKER_LIMIT'
  | 'WORKER_MEDIA_TYPE'
  | 'WORKER_THROTTLED'
  | 'WORKER_UNAVAILABLE'
  | 'WORKER_INFERENCE_FAILED'
  | 'WORKER_INTEGRITY_FAILED'
  | 'WORKER_OUTCOME_UNKNOWN';

export type WorkerFailureCategory =
  | 'DEFINITIVE_REJECTION'
  | 'NETWORK_FAILURE_BEFORE_SUBMISSION'
  | 'AMBIGUOUS_SUBMISSION'
  | 'WORKER_EPOCH_MISMATCH'
  | 'REMOTE_EXECUTION_FAILURE'
  | 'OUTPUT_UNAVAILABLE'
  | 'OUTPUT_INTEGRITY_FAILURE';

export type WorkerOperationName =
  | 'health'
  | 'capabilities'
  | 'stageReference'
  | 'submitJob'
  | 'replaySameAttempt'
  | 'getJob'
  | 'cancelJob'
  | 'retrieveOutput';

export interface WorkerHealth {
  readonly protocol: 'design-worker.v1';
  readonly ready: boolean;
  readonly workerEpoch: string;
}

export interface WorkerProfileCapabilities {
  readonly id: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly runtimeRevision: string;
  readonly maxReferences: number;
  readonly maxConcurrency: number;
  readonly maxPromptBytes: number;
  readonly maxReferenceBytes: number;
  readonly maxTotalReferenceBytes: number;
  readonly maxOutputBytes: number;
  readonly sizes: readonly { readonly width: number; readonly height: number }[];
  readonly cancellation: WorkerCancellationMode;
}

export interface WorkerCapabilities {
  readonly protocol: 'design-worker.v1';
  readonly ready: boolean;
  readonly workerEpoch: string;
  readonly minimumReceiptRetentionSec: number;
  readonly profiles: readonly WorkerProfileCapabilities[];
}

export interface WorkerStagedReference {
  readonly slot: number;
  readonly stageId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly mime: DesignImageMime;
}

export interface WorkerStageReceipt {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly staged: WorkerStagedReference;
  readonly stageExpiresAt: string;
}

export interface WorkerInferenceSettings {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly steps: number;
  readonly sampler: string;
  readonly scheduler: string;
  readonly guidance: number;
}

export interface WorkerJobRequest {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly generationId: string;
  readonly slotId: string;
  readonly effectiveRole: 'hero' | 'packaging' | 'lifestyle' | 'artistic' | 'texture' | 'alternate-hero';
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly expectedWorkerEpoch: string;
  readonly profileId: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly prompt: string;
  readonly inference: WorkerInferenceSettings;
  readonly references: readonly WorkerStagedReference[];
  readonly deadlineAt: string;
}

export interface WorkerReceipt {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly workerEpoch: string;
  readonly remoteId: string;
  readonly acceptedAt: string;
  readonly receiptExpiresAt: string;
}

export interface WorkerOutputMeta {
  readonly id: string;
  readonly mime: 'image/png';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly downloadExpiresAt: string;
  readonly inferenceMs: number;
}

export interface WorkerRemoteFault {
  readonly code: WorkerRemoteErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
}

export type WorkerJobStatus =
  | { readonly receipt: WorkerReceipt; readonly state: 'QUEUED' | 'RUNNING' | 'CANCELLED' }
  | { readonly receipt: WorkerReceipt; readonly state: 'SUCCEEDED'; readonly output: WorkerOutputMeta }
  | { readonly receipt: WorkerReceipt; readonly state: 'FAILED'; readonly error: WorkerRemoteFault };

export interface WorkerCallOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export interface StageReferenceInput {
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly slot: 1 | 2;
  readonly bytes: Buffer;
  readonly mime: DesignImageMime;
  readonly sha256: string;
  readonly profile: Pick<WorkerProfileCapabilities, 'maxReferences' | 'maxReferenceBytes'>;
}

export interface SubmitJobInput {
  readonly request: WorkerJobRequest;
  readonly workerEpoch: string;
}

export interface JobLookupInput {
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly expectedReceipt?: Pick<WorkerReceipt, 'attemptId' | 'workerEpoch' | 'specDigest' | 'requestDigest'>;
}

export interface RetrieveOutputInput {
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly output: WorkerOutputMeta;
  readonly expectedWidth: number;
  readonly expectedHeight: number;
  readonly maxOutputBytes: number;
}

export interface WorkerReconciliationContext {
  readonly operation: WorkerOperationName;
  readonly category: WorkerFailureCategory;
  readonly attemptId?: string;
  readonly workerEpoch?: string;
  readonly requestDigest?: string;
  readonly lastReceipt?: WorkerReceipt;
  readonly remoteCode?: WorkerRemoteErrorCode;
  readonly httpStatus?: number;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
}

/**
 * Typed application port for the private design-worker.v1 protocol.
 * Every operation is independently callable so the orchestrator (S7.4B) controls
 * persistence, scheduling, receipt recording, and reconciliation between calls.
 */
export interface DesignWorker {
  health(options?: WorkerCallOptions): Promise<WorkerHealth>;
  capabilities(options?: WorkerCallOptions): Promise<WorkerCapabilities>;
  stageReference(input: StageReferenceInput, options?: WorkerCallOptions): Promise<WorkerStageReceipt>;
  submitJob(input: SubmitJobInput, options?: WorkerCallOptions): Promise<WorkerReceipt>;
  /** Explicit same-attempt replay preserving exact requestDigest and deadlineAt for reconciliation. */
  replaySameAttempt(input: SubmitJobInput, options?: WorkerCallOptions): Promise<WorkerReceipt>;
  getJob(input: JobLookupInput, options?: WorkerCallOptions): Promise<WorkerJobStatus>;
  cancelJob(input: JobLookupInput, options?: WorkerCallOptions): Promise<WorkerJobStatus>;
  retrieveOutput(input: RetrieveOutputInput, options?: WorkerCallOptions): Promise<VerifiedGeneratedPng>;
}

