import { designDigest, validateDesign } from '../../../../../../../ai/src/design-generation/contract';
import {
  DESIGN_WORKER_PROTOCOL,
  type JobLookupInput,
  type SubmitJobInput,
  type WorkerCallOptions,
  type WorkerJobRequest,
  type WorkerJobStatus,
  type WorkerOperationName,
  type WorkerReceipt,
} from '../../../application/ports/design-worker';
import { SAFE_DESIGN_ID_PATTERN } from '../../../domain/media';
import { DesignWorkerError } from './worker-errors';
import { assertIsoTimestampInFuture, parseWorkerSchemaOrFault, WORKER_JSON_LIMIT } from './worker-response';
import type { WorkerHttpTransport } from './worker-transport';

function verifyRequestEnvelope(input: SubmitJobInput, operation: 'submitJob' | 'replaySameAttempt'): Buffer {
  const hint = {
    attemptId: input.request?.attemptId,
    workerEpoch: input.workerEpoch,
    requestDigest: input.request?.requestDigest,
  };
  let validated: WorkerJobRequest;
  try {
    validated = validateDesign<WorkerJobRequest>('Request', input.request, 'worker');
  } catch {
    throw new DesignWorkerError({
      code: 'WORKER_INVALID_INPUT',
      category: 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker job request failed schema validation before dispatch.',
      ...hint,
    });
  }
  const { requestDigest, ...unsigned } = validated;
  if (
    validated.expectedWorkerEpoch !== input.workerEpoch
    || designDigest(unsigned) !== requestDigest
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_INTEGRITY_FAILED',
      category: 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker job request digest or expectedWorkerEpoch mismatch.',
      ...hint,
    });
  }
  const wireBody = Buffer.from(JSON.stringify(validated), 'utf8');
  if (wireBody.length > WORKER_JSON_LIMIT) {
    throw new DesignWorkerError({
      code: 'WORKER_LIMIT',
      category: 'DEFINITIVE_REJECTION',
      operation,
      message: 'Serialized Worker request exceeds maximum 64 KiB JSON limit.',
      ...hint,
    });
  }
  return wireBody;
}

function verifyReceiptIdentity(
  receipt: WorkerReceipt,
  expected: {
    readonly attemptId: string;
    readonly workerEpoch: string;
    readonly specDigest?: string;
    readonly requestDigest?: string;
  },
  nowMs: number,
  operation: WorkerOperationName,
  requireFutureExpiry: boolean,
): void {
  const hint = {
    attemptId: expected.attemptId,
    workerEpoch: expected.workerEpoch,
    requestDigest: expected.requestDigest ?? receipt.requestDigest,
    lastReceipt: receipt,
  };
  if (
    receipt.protocol !== DESIGN_WORKER_PROTOCOL
    || receipt.attemptId !== expected.attemptId
    || receipt.workerEpoch !== expected.workerEpoch
    || (expected.specDigest !== undefined && receipt.specDigest !== expected.specDigest)
    || (expected.requestDigest !== undefined && receipt.requestDigest !== expected.requestDigest)
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_RECEIPT_IDENTITY',
      category: operation === 'submitJob' || operation === 'replaySameAttempt'
        ? 'AMBIGUOUS_SUBMISSION'
        : 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker receipt identity did not match expected attempt, epoch, or digests.',
      ...hint,
    });
  }
  if (requireFutureExpiry) {
    assertIsoTimestampInFuture(receipt.receiptExpiresAt, nowMs, 'WORKER_RECEIPT_IDENTITY', operation, hint);
  }
}

async function dispatchJobPut(
  transport: WorkerHttpTransport,
  input: SubmitJobInput,
  operation: 'submitJob' | 'replaySameAttempt',
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerReceipt> {
  const wireBody = verifyRequestEnvelope(input, operation);
  const { attemptId, specDigest, requestDigest } = input.request;
  const hint = { attemptId, workerEpoch: input.workerEpoch, requestDigest };

  const response = await transport.send({
    operation,
    method: 'PUT',
    path: `/worker/v1/jobs/${attemptId}`,
    headers: {
      'X-Worker-Epoch': input.workerEpoch,
      'Content-Type': 'application/json',
    },
    body: wireBody,
    maxResponseBytes: WORKER_JSON_LIMIT,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    reconciliationHint: hint,
  });

  const receipt = parseWorkerSchemaOrFault<WorkerReceipt>({
    response,
    schema: 'Receipt',
    expectedStatuses: [202],
    operation,
    hint,
  });

  verifyReceiptIdentity(
    receipt,
    { attemptId, workerEpoch: input.workerEpoch, specDigest, requestDigest },
    nowMs(),
    operation,
    true,
  );
  return receipt;
}

export async function submitWorkerJob(
  transport: WorkerHttpTransport,
  input: SubmitJobInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerReceipt> {
  return dispatchJobPut(transport, input, 'submitJob', nowMs, options);
}

/** Explicit reconciliation-only replay of an identical request (same attemptId, requestDigest, deadlineAt). */
export async function replayWorkerJobSameAttempt(
  transport: WorkerHttpTransport,
  input: SubmitJobInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerReceipt> {
  return dispatchJobPut(transport, input, 'replaySameAttempt', nowMs, options);
}

async function queryOrCancelJob(
  transport: WorkerHttpTransport,
  input: JobLookupInput,
  method: 'GET' | 'POST',
  suffix: '' | '/cancel',
  operation: 'getJob' | 'cancelJob',
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerJobStatus> {
  const hint = {
    attemptId: input.attemptId,
    workerEpoch: input.workerEpoch,
    requestDigest: input.expectedReceipt?.requestDigest,
  };
  if (!SAFE_DESIGN_ID_PATTERN.test(input.attemptId) || !SAFE_DESIGN_ID_PATTERN.test(input.workerEpoch)) {
    throw new DesignWorkerError({
      code: 'WORKER_INVALID_INPUT',
      category: 'DEFINITIVE_REJECTION',
      operation,
      message: 'Job lookup attemptId or workerEpoch is invalid.',
      ...hint,
    });
  }

  const response = await transport.send({
    operation,
    method,
    path: `/worker/v1/jobs/${input.attemptId}${suffix}`,
    headers: { 'X-Worker-Epoch': input.workerEpoch },
    maxResponseBytes: WORKER_JSON_LIMIT,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    reconciliationHint: hint,
  });

  const status = parseWorkerSchemaOrFault<WorkerJobStatus>({
    response,
    schema: 'Status',
    expectedStatuses: [200],
    operation,
    hint,
  });

  verifyReceiptIdentity(
    status.receipt,
    {
      attemptId: input.attemptId,
      workerEpoch: input.workerEpoch,
      specDigest: input.expectedReceipt?.specDigest,
      requestDigest: input.expectedReceipt?.requestDigest,
    },
    nowMs(),
    operation,
    false,
  );
  return status;
}

export async function readWorkerJobStatus(
  transport: WorkerHttpTransport,
  input: JobLookupInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerJobStatus> {
  return queryOrCancelJob(transport, input, 'GET', '', 'getJob', nowMs, options);
}

export async function cancelWorkerJob(
  transport: WorkerHttpTransport,
  input: JobLookupInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerJobStatus> {
  return queryOrCancelJob(transport, input, 'POST', '/cancel', 'cancelJob', nowMs, options);
}

