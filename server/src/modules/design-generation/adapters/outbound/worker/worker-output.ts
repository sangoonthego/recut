import type {
  RetrieveOutputInput,
  WorkerCallOptions,
  WorkerRemoteFault,
} from '../../../application/ports/design-worker';
import type { VerifiedGeneratedPng } from '../../../application/ports/reference-processor';
import { validateDesign } from '../../../../../../../ai/src/design-generation/contract';
import { SAFE_DESIGN_ID_PATTERN, SHA256_HEX_PATTERN } from '../../../domain/media';
import { verifyGeneratedPngBytes } from '../image/generated-png-verifier';
import { classifyRemoteFault, DesignWorkerError } from './worker-errors';
import { assertIsoTimestampInFuture } from './worker-response';
import type { WorkerHttpTransport } from './worker-transport';

function validateOutputPreconditions(input: RetrieveOutputInput, nowMs: number): void {
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };
  if (
    !SAFE_DESIGN_ID_PATTERN.test(input.attemptId)
    || !SAFE_DESIGN_ID_PATTERN.test(input.workerEpoch)
    || !SAFE_DESIGN_ID_PATTERN.test(input.output.id)
    || !SHA256_HEX_PATTERN.test(input.output.sha256)
    || input.output.mime !== 'image/png'
    || !Number.isSafeInteger(input.output.sizeBytes)
    || input.output.sizeBytes < 1
    || input.output.sizeBytes > input.maxOutputBytes
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_INVALID_INPUT',
      category: 'DEFINITIVE_REJECTION',
      operation: 'retrieveOutput',
      message: 'Output retrieval metadata or limits are invalid.',
      ...hint,
    });
  }
  assertIsoTimestampInFuture(
    input.output.downloadExpiresAt,
    nowMs,
    'WORKER_OUTPUT_EXPIRED',
    'retrieveOutput',
    hint,
  );
}

/**
 * Downloads a verified Worker output PNG, checks response headers, and delegates
 * signature, SHA-256, dimension, and full-decode verification to S7.3 verifyGeneratedPngBytes().
 * Exact original PNG bytes are returned unmodified.
 */
export async function retrieveWorkerOutput(
  transport: WorkerHttpTransport,
  input: RetrieveOutputInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<VerifiedGeneratedPng> {
  validateOutputPreconditions(input, nowMs());
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };

  const response = await transport.send({
    operation: 'retrieveOutput',
    method: 'GET',
    path: `/worker/v1/jobs/${input.attemptId}/outputs/${input.output.id}`,
    headers: { 'X-Worker-Epoch': input.workerEpoch },
    maxResponseBytes: input.maxOutputBytes,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    reconciliationHint: hint,
  });

  if (response.status !== 200) {
    const contentType = response.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
    if (contentType === 'application/json') {
      try {
        const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(response.body));
        const fault = validateDesign<WorkerRemoteFault>('Error', parsed, 'worker');
        throw classifyRemoteFault('retrieveOutput', response.status, fault, hint);
      } catch (error) {
        if (error instanceof DesignWorkerError) throw error;
      }
    }
    throw new DesignWorkerError({
      code: 'WORKER_OUTPUT_UNAVAILABLE',
      category: 'OUTPUT_UNAVAILABLE',
      operation: 'retrieveOutput',
      message: `Worker output download failed with HTTP ${response.status}.`,
      httpStatus: response.status,
      retryable: response.status >= 500,
      ...hint,
    });
  }

  const contentType = response.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  const headerSha = response.headers['x-content-sha256'];
  const headerLength = response.headers['content-length'];
  if (
    contentType !== 'image/png'
    || headerSha !== input.output.sha256
    || headerLength !== String(input.output.sizeBytes)
    || response.body.length !== input.output.sizeBytes
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_INTEGRITY_FAILED',
      category: 'OUTPUT_INTEGRITY_FAILURE',
      operation: 'retrieveOutput',
      message: 'Worker output headers or byte count did not match expected receipt metadata.',
      httpStatus: response.status,
      ...hint,
    });
  }

  try {
    return await verifyGeneratedPngBytes(response.body, {
      expectedSha256: input.output.sha256,
      expectedWidth: input.expectedWidth,
      expectedHeight: input.expectedHeight,
      maxOutputBytes: input.maxOutputBytes,
    });
  } catch {
    throw new DesignWorkerError({
      code: 'WORKER_INTEGRITY_FAILED',
      category: 'OUTPUT_INTEGRITY_FAILURE',
      operation: 'retrieveOutput',
      message: 'Downloaded Worker PNG failed S7.3 integrity, dimension, or decode verification.',
      httpStatus: response.status,
      ...hint,
    });
  }
}

