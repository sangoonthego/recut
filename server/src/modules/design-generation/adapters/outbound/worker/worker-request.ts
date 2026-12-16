import {
  designDigest,
  validateDesign,
  type ImageSpec,
} from '../../../../../../../ai/src/design-generation/contract';
import type { components as workerContract } from '../../../../../../../contracts/generated/internal-ai-design-generation-worker-v1';
import {
  DESIGN_WORKER_PROTOCOL,
  type WorkerJobRequest,
  type WorkerProfileCapabilities,
  type WorkerStagedReference,
} from '../../../application/ports/design-worker';
import { SAFE_DESIGN_ID_PATTERN, sha256Hex } from '../../../domain/media';
import { DesignWorkerError } from './worker-errors';

type _AssertRequestParity = workerContract['schemas']['Request'] extends WorkerJobRequest ? true : never;
const _requestParity: _AssertRequestParity = true;
void _requestParity;

export interface BuildWorkerRequestInput {
  readonly spec: ImageSpec;
  readonly stagedReferences: readonly WorkerStagedReference[];
  readonly profile: WorkerProfileCapabilities;
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly deadlineAt: string;
}

export interface BuiltWorkerRequest {
  readonly request: WorkerJobRequest;
  readonly wireBody: Buffer;
}

function rejectRequest(code: 'WORKER_INVALID_INPUT' | 'WORKER_PROFILE_MISMATCH' | 'WORKER_LIMIT' | 'WORKER_INTEGRITY_FAILED', message: string, input: {
  readonly attemptId: string;
  readonly workerEpoch: string;
}): never {
  throw new DesignWorkerError({
    code,
    category: 'DEFINITIVE_REJECTION',
    operation: 'submitJob',
    message,
    attemptId: input.attemptId,
    workerEpoch: input.workerEpoch,
  });
}

function verifySpecAndReferences(input: BuildWorkerRequestInput): ImageSpec {
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };
  if (!SAFE_DESIGN_ID_PATTERN.test(input.attemptId) || !SAFE_DESIGN_ID_PATTERN.test(input.workerEpoch)) {
    rejectRequest('WORKER_INVALID_INPUT', 'attemptId or workerEpoch is invalid.', hint);
  }
  let spec: ImageSpec;
  try {
    spec = validateDesign<ImageSpec>('ImageGenerationSpec', input.spec, 'ai');
  } catch {
    rejectRequest('WORKER_INVALID_INPUT', 'ImageGenerationSpec failed schema validation.', hint);
  }
  const { specDigest, ...unsignedSpec } = spec;
  if (
    designDigest(unsignedSpec) !== specDigest
    || sha256Hex(Buffer.from(spec.prompt.text, 'utf8')) !== spec.prompt.textDigest
  ) {
    rejectRequest('WORKER_INTEGRITY_FAILED', 'ImageGenerationSpec digest or prompt textDigest mismatch.', hint);
  }
  if (
    spec.modelProfileId !== input.profile.id
    || spec.modelDigest !== input.profile.modelDigest
    || spec.workflowDigest !== input.profile.workflowDigest
  ) {
    rejectRequest('WORKER_PROFILE_MISMATCH', 'ImageGenerationSpec does not match selected Worker profile.', hint);
  }

  const promptBytes = Buffer.byteLength(spec.prompt.text, 'utf8');
  const totalRefBytes = input.stagedReferences.reduce((sum, ref) => sum + ref.sizeBytes, 0);
  const sizeSupported = input.profile.sizes.some(
    size => size.width === spec.inference.width && size.height === spec.inference.height,
  );
  if (
    promptBytes > input.profile.maxPromptBytes
    || !sizeSupported
    || input.stagedReferences.length !== spec.bindings.length
    || input.stagedReferences.length < 1
    || input.stagedReferences.length > input.profile.maxReferences
    || totalRefBytes > input.profile.maxTotalReferenceBytes
  ) {
    rejectRequest('WORKER_LIMIT', 'Spec prompt, dimensions, or staged references exceed Worker profile limits.', hint);
  }

  for (let index = 0; index < spec.bindings.length; index++) {
    const binding = spec.bindings[index]!;
    const staged = input.stagedReferences[index]!;
    if (
      binding.slot !== index + 1
      || staged.slot !== binding.slot
      || staged.sha256 !== binding.sha256
      || staged.sizeBytes > input.profile.maxReferenceBytes
    ) {
      rejectRequest('WORKER_INTEGRITY_FAILED', 'Staged references do not match spec reference bindings in slot order.', hint);
    }
  }
  return spec;
}

/**
 * Projects a validated S7.2 ImageGenerationSpec + S7.4A staged references into the exact
 * design-worker.v1 Request envelope with RFC 8785 JCS requestDigest (matching client.py).
 */
export function buildCanonicalWorkerRequest(input: BuildWorkerRequestInput): BuiltWorkerRequest {
  const hint = { attemptId: input.attemptId, workerEpoch: input.workerEpoch };
  const spec = verifySpecAndReferences(input);

  const unsignedRequest = {
    protocol: DESIGN_WORKER_PROTOCOL,
    attemptId: input.attemptId,
    generationId: spec.generationId,
    slotId: spec.slotId,
    effectiveRole: spec.effectiveRole,
    specDigest: spec.specDigest,
    expectedWorkerEpoch: input.workerEpoch,
    profileId: input.profile.id,
    workflowDigest: input.profile.workflowDigest,
    modelDigest: input.profile.modelDigest,
    prompt: spec.prompt.text,
    inference: { ...spec.inference },
    references: input.stagedReferences.map(ref => ({
      slot: ref.slot,
      stageId: ref.stageId,
      sha256: ref.sha256,
      sizeBytes: ref.sizeBytes,
      mime: ref.mime,
    })),
    deadlineAt: input.deadlineAt,
  };

  const requestDigest = designDigest(unsignedRequest);
  let request: WorkerJobRequest;
  try {
    request = validateDesign<WorkerJobRequest>(
      'Request',
      { ...unsignedRequest, requestDigest },
      'worker',
    );
  } catch {
    rejectRequest('WORKER_INVALID_INPUT', 'Constructed Worker request failed schema validation.', hint);
  }

  const wireBody = Buffer.from(JSON.stringify(request), 'utf8');
  return { request: Object.freeze(request), wireBody };
}
