import {
  DESIGN_WORKER_PROTOCOL,
  type StageReferenceInput,
  type WorkerCallOptions,
  type WorkerStageReceipt,
} from '../../../application/ports/design-worker';
import {
  SAFE_DESIGN_ID_PATTERN,
  SHA256_HEX_PATTERN,
  SUPPORTED_DESIGN_IMAGE_MIMES,
  sha256Hex,
} from '../../../domain/media';
import { DesignWorkerError } from './worker-errors';
import { assertIsoTimestampInFuture, parseWorkerSchemaOrFault, WORKER_JSON_LIMIT } from './worker-response';
import type { WorkerHttpTransport } from './worker-transport';

function validateStagePreconditions(input: StageReferenceInput): void {
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };
  if (!SAFE_DESIGN_ID_PATTERN.test(input.attemptId) || !SAFE_DESIGN_ID_PATTERN.test(input.workerEpoch)) {
    throw new DesignWorkerError({
      code: 'WORKER_INVALID_INPUT',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Staging attemptId or workerEpoch is invalid.',
      ...hint,
    });
  }
  if ((input.slot !== 1 && input.slot !== 2) || input.slot > input.profile.maxReferences) {
    throw new DesignWorkerError({
      code: 'WORKER_LIMIT',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Reference slot exceeds Worker profile maxReferences.',
      ...hint,
    });
  }
  if (!SUPPORTED_DESIGN_IMAGE_MIMES.includes(input.mime)) {
    throw new DesignWorkerError({
      code: 'WORKER_MEDIA_TYPE',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Reference MIME type is not supported by the Design Worker.',
      ...hint,
    });
  }
  if (!Buffer.isBuffer(input.bytes) || input.bytes.length < 1 || input.bytes.length > input.profile.maxReferenceBytes) {
    throw new DesignWorkerError({
      code: 'WORKER_LIMIT',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Reference byte size is empty or exceeds Worker profile maxReferenceBytes.',
      ...hint,
    });
  }
  if (!SHA256_HEX_PATTERN.test(input.sha256) || sha256Hex(input.bytes) !== input.sha256) {
    throw new DesignWorkerError({
      code: 'WORKER_INTEGRITY_FAILED',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Reference bytes do not match declared SHA-256 digest.',
      ...hint,
    });
  }
}

export async function stageWorkerReference(
  transport: WorkerHttpTransport,
  input: StageReferenceInput,
  nowMs: () => number,
  options?: WorkerCallOptions,
): Promise<WorkerStageReceipt> {
  validateStagePreconditions(input);
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };

  const response = await transport.send({
    operation: 'stageReference',
    method: 'PUT',
    path: `/worker/v1/staging/${input.attemptId}/${input.slot}`,
    headers: {
      'X-Worker-Epoch': input.workerEpoch,
      'X-Content-SHA256': input.sha256,
      'Content-Type': input.mime,
    },
    body: input.bytes,
    maxResponseBytes: WORKER_JSON_LIMIT,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
    reconciliationHint: hint,
  });

  const receipt = parseWorkerSchemaOrFault<WorkerStageReceipt>({
    response,
    schema: 'StageReceipt',
    expectedStatuses: [200, 201],
    operation: 'stageReference',
    hint,
  });

  if (
    receipt.protocol !== DESIGN_WORKER_PROTOCOL
    || receipt.attemptId !== input.attemptId
    || receipt.workerEpoch !== input.workerEpoch
    || receipt.staged.slot !== input.slot
    || receipt.staged.sha256 !== input.sha256
    || receipt.staged.mime !== input.mime
    || receipt.staged.sizeBytes !== input.bytes.length
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_STAGE_INVALID',
      category: 'DEFINITIVE_REJECTION',
      operation: 'stageReference',
      message: 'Worker staging receipt identity or checksum did not match staged reference.',
      ...hint,
    });
  }

  assertIsoTimestampInFuture(receipt.stageExpiresAt, nowMs(), 'WORKER_STAGE_INVALID', 'stageReference', hint);
  return receipt;
}

