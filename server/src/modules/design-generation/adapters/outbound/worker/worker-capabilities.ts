import type { components as workerContract } from '../../../../../../../contracts/generated/internal-ai-design-generation-worker-v1';
import {
  DESIGN_WORKER_PROTOCOL,
  type WorkerCallOptions,
  type WorkerCancellationMode,
  type WorkerCapabilities,
  type WorkerHealth,
  type WorkerProfileCapabilities,
} from '../../../application/ports/design-worker';
import { DesignWorkerError } from './worker-errors';
import { parseWorkerSchemaOrFault, WORKER_JSON_LIMIT } from './worker-response';
import type { WorkerHttpTransport } from './worker-transport';

// Compile-time parity assertions: generated contract wire payloads satisfy our readonly port types.
type _AssertHealthParity = workerContract['schemas']['Health'] extends WorkerHealth ? true : never;
type _AssertCapsParity = workerContract['schemas']['Capabilities'] extends WorkerCapabilities ? true : never;
const _parityCheck: [_AssertHealthParity, _AssertCapsParity] = [true, true];
void _parityCheck;

export interface ExpectedWorkerProfile {
  readonly profileId: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly runtimeRevision?: string;
  readonly requiredSize?: { readonly width: number; readonly height: number };
  readonly requiredCancellation?: WorkerCancellationMode;
  readonly minReferences?: number;
  readonly minPromptBytes?: number;
  readonly minOutputBytes?: number;
}

export async function fetchWorkerHealth(
  transport: WorkerHttpTransport,
  options?: WorkerCallOptions,
): Promise<WorkerHealth> {
  const response = await transport.send({
    operation: 'health',
    method: 'GET',
    path: '/worker/v1/health',
    maxResponseBytes: WORKER_JSON_LIMIT,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
  });
  return parseWorkerSchemaOrFault<WorkerHealth>({
    response,
    schema: 'Health',
    expectedStatuses: [200],
    operation: 'health',
  });
}

export async function fetchWorkerCapabilities(
  transport: WorkerHttpTransport,
  options?: WorkerCallOptions,
): Promise<WorkerCapabilities> {
  const response = await transport.send({
    operation: 'capabilities',
    method: 'GET',
    path: '/worker/v1/capabilities',
    maxResponseBytes: WORKER_JSON_LIMIT,
    timeoutMs: options?.timeoutMs,
    signal: options?.signal,
  });
  return parseWorkerSchemaOrFault<WorkerCapabilities>({
    response,
    schema: 'Capabilities',
    expectedStatuses: [200, 503],
    operation: 'capabilities',
  });
}

/**
 * Verifies readiness, protocol version, epoch agreement between health and capabilities,
 * and exact pinned profile / modelDigest / workflowDigest / size / limit compatibility.
 */
export function selectVerifiedWorkerProfile(
  health: WorkerHealth,
  capabilities: WorkerCapabilities,
  expected: ExpectedWorkerProfile,
): WorkerProfileCapabilities {
  if (health.protocol !== DESIGN_WORKER_PROTOCOL || capabilities.protocol !== DESIGN_WORKER_PROTOCOL) {
    throw new DesignWorkerError({
      code: 'WORKER_PROTOCOL_MISMATCH',
      category: 'DEFINITIVE_REJECTION',
      operation: 'capabilities',
      message: 'Worker reported an unsupported protocol version.',
    });
  }
  if (health.workerEpoch !== capabilities.workerEpoch) {
    throw new DesignWorkerError({
      code: 'WORKER_EPOCH_MISMATCH',
      category: 'WORKER_EPOCH_MISMATCH',
      operation: 'capabilities',
      message: 'Worker epoch changed between health and capabilities responses.',
      workerEpoch: capabilities.workerEpoch,
    });
  }
  if (!health.ready || !capabilities.ready) {
    throw new DesignWorkerError({
      code: 'WORKER_UNAVAILABLE',
      category: 'DEFINITIVE_REJECTION',
      operation: 'capabilities',
      message: 'Design Worker is not ready.',
      retryable: true,
      workerEpoch: capabilities.workerEpoch,
    });
  }

  const matches = capabilities.profiles.filter(
    profile =>
      profile.id === expected.profileId
      && profile.modelDigest === expected.modelDigest
      && profile.workflowDigest === expected.workflowDigest,
  );
  if (matches.length !== 1) {
    throw new DesignWorkerError({
      code: 'WORKER_PROFILE_MISMATCH',
      category: 'DEFINITIVE_REJECTION',
      operation: 'capabilities',
      message: 'Worker does not advertise the exact pinned profile, modelDigest, and workflowDigest.',
      workerEpoch: capabilities.workerEpoch,
    });
  }

  const profile = matches[0]!;
  if (
    (expected.runtimeRevision && profile.runtimeRevision !== expected.runtimeRevision)
    || (expected.requiredCancellation && profile.cancellation !== expected.requiredCancellation)
    || (expected.minReferences && profile.maxReferences < expected.minReferences)
    || (expected.minPromptBytes && profile.maxPromptBytes < expected.minPromptBytes)
    || (expected.minOutputBytes && profile.maxOutputBytes < expected.minOutputBytes)
    || (expected.requiredSize && !profile.sizes.some(
      size => size.width === expected.requiredSize!.width && size.height === expected.requiredSize!.height,
    ))
    || profile.maxConcurrency < 1
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_PROFILE_MISMATCH',
      category: 'DEFINITIVE_REJECTION',
      operation: 'capabilities',
      message: 'Worker profile limits, runtime revision, cancellation mode, or supported sizes are incompatible.',
      workerEpoch: capabilities.workerEpoch,
    });
  }

  return profile;
}
