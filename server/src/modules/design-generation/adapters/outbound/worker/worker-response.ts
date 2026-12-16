import { validateDesign } from '../../../../../../../ai/src/design-generation/contract';
import type {
  WorkerOperationName,
  WorkerReceipt,
  WorkerRemoteFault,
} from '../../../application/ports/design-worker';
import { classifyRemoteFault, DesignWorkerError } from './worker-errors';
import type { WorkerTransportResponse } from './worker-transport';

export const WORKER_JSON_LIMIT = 65_536;

export interface ReconciliationHint {
  readonly attemptId?: string;
  readonly workerEpoch?: string;
  readonly requestDigest?: string;
  readonly lastReceipt?: WorkerReceipt;
}

function assertJsonContentType(
  response: WorkerTransportResponse,
  operation: WorkerOperationName,
  hint?: ReconciliationHint,
): void {
  const mime = response.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (mime !== 'application/json') {
    throw new DesignWorkerError({
      code: 'WORKER_RESPONSE_INVALID',
      category: operation === 'submitJob' || operation === 'replaySameAttempt'
        ? 'AMBIGUOUS_SUBMISSION'
        : 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker did not return application/json.',
      httpStatus: response.status,
      ...hint,
    });
  }
}

function parseStrictJsonObject(
  bytes: Buffer,
  operation: WorkerOperationName,
  status: number,
  hint?: ReconciliationHint,
): unknown {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new DesignWorkerError({
      code: 'WORKER_RESPONSE_INVALID',
      category: operation === 'submitJob' || operation === 'replaySameAttempt'
        ? 'AMBIGUOUS_SUBMISSION'
        : 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker JSON response was not valid UTF-8.',
      httpStatus: status,
      ...hint,
    });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new DesignWorkerError({
      code: 'WORKER_RESPONSE_INVALID',
      category: operation === 'submitJob' || operation === 'replaySameAttempt'
        ? 'AMBIGUOUS_SUBMISSION'
        : 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker response body was not valid JSON.',
      httpStatus: status,
      ...hint,
    });
  }
}

export function parseWorkerSchemaOrFault<T>(options: {
  readonly response: WorkerTransportResponse;
  readonly schema: 'Health' | 'Capabilities' | 'StageReceipt' | 'Receipt' | 'Status';
  readonly expectedStatuses: readonly number[];
  readonly operation: WorkerOperationName;
  readonly hint?: ReconciliationHint;
}): T {
  const { response, schema, expectedStatuses, operation, hint } = options;
  assertJsonContentType(response, operation, hint);
  const parsed = parseStrictJsonObject(response.body, operation, response.status, hint);

  if (!expectedStatuses.includes(response.status)) {
    let fault: WorkerRemoteFault;
    try {
      fault = validateDesign<WorkerRemoteFault>('Error', parsed, 'worker');
    } catch {
      throw new DesignWorkerError({
        code: 'WORKER_RESPONSE_INVALID',
        category: operation === 'submitJob' || operation === 'replaySameAttempt'
          ? 'AMBIGUOUS_SUBMISSION'
          : 'DEFINITIVE_REJECTION',
        operation,
        message: `Worker returned unexpected HTTP ${response.status} with non-conforming error body.`,
        httpStatus: response.status,
        ...hint,
      });
    }
    throw classifyRemoteFault(operation, response.status, fault, hint);
  }

  try {
    return validateDesign<T>(schema, parsed, 'worker');
  } catch {
    throw new DesignWorkerError({
      code: 'WORKER_RESPONSE_INVALID',
      category: operation === 'submitJob' || operation === 'replaySameAttempt'
        ? 'AMBIGUOUS_SUBMISSION'
        : 'DEFINITIVE_REJECTION',
      operation,
      message: `Worker response did not conform to ${schema} schema.`,
      httpStatus: response.status,
      ...hint,
    });
  }
}

export function assertIsoTimestampInFuture(
  isoValue: string,
  nowMs: number,
  code: 'WORKER_STAGE_INVALID' | 'WORKER_RECEIPT_IDENTITY' | 'WORKER_OUTPUT_EXPIRED',
  operation: WorkerOperationName,
  hint?: ReconciliationHint,
): void {
  const parsedMs = Date.parse(isoValue);
  if (!Number.isFinite(parsedMs) || parsedMs <= nowMs) {
    throw new DesignWorkerError({
      code,
      category: code === 'WORKER_OUTPUT_EXPIRED' ? 'OUTPUT_UNAVAILABLE' : 'DEFINITIVE_REJECTION',
      operation,
      message: `Worker timestamp is invalid or already expired (${code}).`,
      ...hint,
    });
  }
}

