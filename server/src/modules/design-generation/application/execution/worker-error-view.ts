import type { PersistedAssetFailure } from '../../domain/campaign/asset-state';
import type { WorkerFailureCategory, WorkerRemoteErrorCode } from '../ports/design-worker';

export interface InspectedWorkerError {
  readonly code: string;
  readonly category: WorkerFailureCategory | 'LOCAL_ERROR';
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly httpStatus?: number;
  readonly remoteCode?: WorkerRemoteErrorCode;
  readonly message: string;
}

const KNOWN_CATEGORIES: ReadonlySet<string> = new Set<WorkerFailureCategory>([
  'DEFINITIVE_REJECTION',
  'NETWORK_FAILURE_BEFORE_SUBMISSION',
  'AMBIGUOUS_SUBMISSION',
  'WORKER_EPOCH_MISMATCH',
  'REMOTE_EXECUTION_FAILURE',
  'OUTPUT_UNAVAILABLE',
  'OUTPUT_INTEGRITY_FAILURE',
]);

/**
 * Inspects errors thrown across port boundaries without importing concrete adapter error classes.
 * Returns only credential-safe structured fields.
 */
export function inspectPortError(error: unknown): InspectedWorkerError {
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    const code = typeof record.code === 'string' && record.code.length > 0 ? record.code : 'CAMPAIGN_INTERNAL_ERROR';
    const rawCategory = typeof record.category === 'string' ? record.category : 'LOCAL_ERROR';
    const category = KNOWN_CATEGORIES.has(rawCategory)
      ? (rawCategory as WorkerFailureCategory)
      : 'LOCAL_ERROR';
    const retryable = typeof record.retryable === 'boolean' ? record.retryable : false;
    const retryAfterMs = typeof record.retryAfterMs === 'number' && Number.isFinite(record.retryAfterMs)
      ? record.retryAfterMs
      : undefined;
    const httpStatus = typeof record.httpStatus === 'number' && Number.isFinite(record.httpStatus)
      ? record.httpStatus
      : undefined;
    const remoteCode = typeof record.remoteCode === 'string'
      ? (record.remoteCode as WorkerRemoteErrorCode)
      : undefined;
    const message = error instanceof Error && error.message.length > 0
      ? error.message.slice(0, 240)
      : code;

    return { code, category, retryable, retryAfterMs, httpStatus, remoteCode, message };
  }

  return {
    code: 'CAMPAIGN_INTERNAL_ERROR',
    category: 'LOCAL_ERROR',
    retryable: false,
    message: 'Unexpected execution failure.',
  };
}

export function toPersistedFailure(error: unknown, observedAt: string): PersistedAssetFailure {
  const inspected = inspectPortError(error);
  return Object.freeze({
    code: inspected.code,
    category: inspected.category,
    retryable: inspected.retryable,
    message: inspected.message,
    observedAt,
  });
}

export function isArtifactAlreadyExistsError(error: unknown): boolean {
  return inspectPortError(error).code === 'DESIGN_ARTIFACT_EXISTS';
}

export function isWorkerNotFoundError(error: unknown): boolean {
  const inspected = inspectPortError(error);
  return inspected.httpStatus === 404 || inspected.remoteCode === 'WORKER_NOT_FOUND' || inspected.code === 'WORKER_NOT_FOUND';
}
