import type { DesignWorkerRequest } from '../../domain/model';

export interface DesignWorkerHealth {
  readonly protocol: 'design-worker.v1';
  readonly ready: boolean;
  readonly workerEpoch: string;
}

export interface DesignWorkerProfile {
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
  readonly cancellation: 'QUEUED' | 'COOPERATIVE' | 'NONE';
}

export interface DesignWorkerCapabilities {
  readonly protocol: 'design-worker.v1';
  readonly ready: boolean;
  readonly workerEpoch: string;
  readonly minimumReceiptRetentionSec: number;
  readonly profiles: readonly DesignWorkerProfile[];
}

export interface StageDesignWorkerReferenceInput {
  readonly attemptId: string;
  readonly slot: 1 | 2;
  readonly workerEpoch: string;
  readonly sha256: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly bytes: Uint8Array;
}

export interface DesignWorkerStageReceipt {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly staged: {
    readonly slot: number;
    readonly stageId: string;
    readonly sha256: string;
    readonly sizeBytes: number;
    readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  };
  readonly stageExpiresAt: string;
}

export interface DesignWorkerReceipt {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly workerEpoch: string;
  readonly remoteId: string;
  readonly acceptedAt: string;
  readonly receiptExpiresAt: string;
}

export type DesignWorkerErrorCode =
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

export interface DesignWorkerErrorPayload {
  readonly code: DesignWorkerErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
}

export class DesignWorkerError extends Error {
  constructor(
    readonly code: DesignWorkerErrorCode,
    message: string,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'DesignWorkerError';
  }
}

export interface DesignWorkerOutputMeta {
  readonly id: string;
  readonly mime: 'image/png';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly downloadExpiresAt: string;
  readonly inferenceMs: number;
}

export type DesignWorkerStatus =
  | {
    readonly receipt: DesignWorkerReceipt;
    readonly state: 'QUEUED' | 'RUNNING' | 'CANCELLED';
  }
  | {
    readonly receipt: DesignWorkerReceipt;
    readonly state: 'SUCCEEDED';
    readonly output: DesignWorkerOutputMeta;
  }
  | {
    readonly receipt: DesignWorkerReceipt;
    readonly state: 'FAILED';
    readonly error: DesignWorkerErrorPayload;
  };

export interface DesignWorkerOutputBytes {
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly contentLength: number;
  readonly mime: 'image/png';
}

export interface SubmitDesignWorkerJobInput {
  readonly workerEpoch: string;
  readonly request: DesignWorkerRequest;
}

export interface ReadDesignWorkerJobInput {
  readonly attemptId: string;
  readonly workerEpoch: string;
}

export interface CancelDesignWorkerJobInput {
  readonly attemptId: string;
  readonly workerEpoch: string;
}

export interface ReadDesignWorkerOutputInput {
  readonly attemptId: string;
  readonly outputId: string;
  readonly workerEpoch: string;
}

/**
 * Seven image worker operations matching contracts/openapi/design-generation-worker-v1.json.
 */
export interface DesignWorkerPort {
  getHealth(): Promise<DesignWorkerHealth>;
  getCapabilities(): Promise<DesignWorkerCapabilities>;
  stageReference(input: StageDesignWorkerReferenceInput): Promise<DesignWorkerStageReceipt>;
  submitJob(input: SubmitDesignWorkerJobInput): Promise<DesignWorkerReceipt>;
  readJob(input: ReadDesignWorkerJobInput): Promise<DesignWorkerStatus>;
  cancelJob(input: CancelDesignWorkerJobInput): Promise<DesignWorkerStatus>;
  readOutput(input: ReadDesignWorkerOutputInput): Promise<DesignWorkerOutputBytes>;
}
