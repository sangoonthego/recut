import type {
  WorkerFailureCategory,
  WorkerOperationName,
  WorkerReceipt,
  WorkerReconciliationContext,
  WorkerRemoteErrorCode,
  WorkerRemoteFault,
} from '../../../application/ports/design-worker';

export type LocalWorkerErrorCode =
  | WorkerRemoteErrorCode
  | 'WORKER_CONFIG_INVALID'
  | 'WORKER_ORIGIN_INVALID'
  | 'WORKER_HOST_MISSING'
  | 'WORKER_HOST_MISMATCH'
  | 'WORKER_TOKEN_INVALID'
  | 'WORKER_REDIRECT_REJECTED'
  | 'WORKER_TRANSPORT_FAILED'
  | 'WORKER_TRANSFER_TIMEOUT'
  | 'WORKER_ABORTED'
  | 'WORKER_RESPONSE_INVALID'
  | 'WORKER_RESPONSE_LIMIT'
  | 'WORKER_PROTOCOL_MISMATCH'
  | 'WORKER_PROFILE_MISMATCH'
  | 'WORKER_STAGE_INVALID'
  | 'WORKER_RECEIPT_IDENTITY'
  | 'WORKER_OUTPUT_EXPIRED'
  | 'WORKER_OUTPUT_UNAVAILABLE';

export interface DesignWorkerErrorOptions {
  readonly code: LocalWorkerErrorCode;
  readonly category: WorkerFailureCategory;
  readonly operation: WorkerOperationName;
  readonly message: string;
  readonly retryable?: boolean;
  readonly retryAfterMs?: number;
  readonly httpStatus?: number;
  readonly remoteCode?: WorkerRemoteErrorCode;
  readonly attemptId?: string;
  readonly workerEpoch?: string;
  readonly requestDigest?: string;
  readonly lastReceipt?: WorkerReceipt;
}

/**
 * Credential-safe structured error for Design Worker transport, schema, and protocol failures.
 * Never embeds tokens, Authorization headers, or raw remote response bodies.
 */
export class DesignWorkerError extends Error {
  readonly code: LocalWorkerErrorCode;
  readonly category: WorkerFailureCategory;
  readonly operation: WorkerOperationName;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly httpStatus?: number;
  readonly remoteCode?: WorkerRemoteErrorCode;
  readonly reconciliation: WorkerReconciliationContext;

  constructor(options: DesignWorkerErrorOptions) {
    super(options.message);
    this.name = 'DesignWorkerError';
    this.code = options.code;
    this.category = options.category;
    this.operation = options.operation;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.httpStatus = options.httpStatus;
    this.remoteCode = options.remoteCode;
    this.reconciliation = Object.freeze({
      operation: options.operation,
      category: options.category,
      attemptId: options.attemptId,
      workerEpoch: options.workerEpoch,
      requestDigest: options.requestDigest,
      lastReceipt: options.lastReceipt,
      remoteCode: options.remoteCode,
      httpStatus: options.httpStatus,
      retryable: this.retryable,
      retryAfterMs: options.retryAfterMs,
    });
  }
}

export function classifyRemoteFault(
  operation: WorkerOperationName,
  status: number,
  fault: WorkerRemoteFault,
  context?: {
    readonly attemptId?: string;
    readonly workerEpoch?: string;
    readonly requestDigest?: string;
    readonly lastReceipt?: WorkerReceipt;
  },
): DesignWorkerError {
  const isSubmission = operation === 'submitJob' || operation === 'replaySameAttempt';
  let category: WorkerFailureCategory;

  if (fault.code === 'WORKER_EPOCH_MISMATCH') {
    category = 'WORKER_EPOCH_MISMATCH';
  } else if (operation === 'retrieveOutput' && (status === 404 || fault.code === 'WORKER_NOT_FOUND')) {
    category = 'OUTPUT_UNAVAILABLE';
  } else if (fault.code === 'WORKER_INTEGRITY_FAILED' && operation === 'retrieveOutput') {
    category = 'OUTPUT_INTEGRITY_FAILURE';
  } else if (fault.code === 'WORKER_INFERENCE_FAILED') {
    category = 'REMOTE_EXECUTION_FAILURE';
  } else if (fault.code === 'WORKER_OUTCOME_UNKNOWN' || (isSubmission && status >= 500)) {
    category = 'AMBIGUOUS_SUBMISSION';
  } else {
    category = 'DEFINITIVE_REJECTION';
  }

  return new DesignWorkerError({
    code: fault.code,
    category,
    operation,
    message: `Design Worker returned ${fault.code} (HTTP ${status}).`,
    retryable: fault.retryable,
    retryAfterMs: fault.retryAfterMs,
    httpStatus: status,
    remoteCode: fault.code,
    ...context,
  });
}

