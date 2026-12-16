import { DesignCampaignError } from './campaign-errors';

export type CampaignRequestedRole = 'hero' | 'packaging' | 'lifestyle' | 'artistic' | 'texture';
export type CampaignEffectiveRole = CampaignRequestedRole | 'alternate-hero';
export type CampaignThemeId =
  | 'sculptural-luxury'
  | 'optical-art'
  | 'botanical-editorial'
  | 'abstract-liquid'
  | 'clinical-science'
  | 'modern-bold';

/**
 * Explicit durable per-slot execution phases enabling crash recovery across every I/O boundary.
 */
export type AssetExecutionPhase =
  | 'PENDING'
  | 'ATTEMPT_ALLOCATED'
  | 'STAGING'
  | 'REQUEST_PERSISTED'
  | 'SUBMITTING'
  | 'ACCEPTED'
  | 'RUNNING'
  | 'REMOTE_SUCCEEDED'
  | 'ARTIFACT_STORED'
  | 'ARTIFACT_RECORDED'
  | 'COMPLETED'
  | 'FAILED'
  | 'OUTCOME_UNKNOWN'
  | 'CANCELLED';

export const TERMINAL_ASSET_PHASES: ReadonlySet<AssetExecutionPhase> = new Set([
  'COMPLETED',
  'FAILED',
  'OUTCOME_UNKNOWN',
  'CANCELLED',
]);

export const AMBIGUOUS_OR_INFLIGHT_PHASES: ReadonlySet<AssetExecutionPhase> = new Set([
  'SUBMITTING',
  'ACCEPTED',
  'RUNNING',
  'OUTCOME_UNKNOWN',
]);

export interface PersistedSlotSpec {
  readonly specDigest: string;
  readonly promptTextDigest: string;
  readonly width: number;
  readonly height: number;
  readonly bindingMediaIds: readonly string[];
  readonly specPayload: Readonly<Record<string, unknown>>;
}

export interface PersistedStagedRef {
  readonly slot: number;
  readonly stageId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly stageExpiresAt?: string;
}

export interface PersistedAttemptReceipt {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly workerEpoch: string;
  readonly remoteId: string;
  readonly acceptedAt: string;
  readonly receiptExpiresAt: string;
}

export interface PersistedRemoteOutput {
  readonly id: string;
  readonly mime: 'image/png';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly downloadExpiresAt: string;
  readonly inferenceMs: number;
}

export interface PersistedAssetFailure {
  readonly code: string;
  readonly category: string;
  readonly retryable: boolean;
  readonly message: string;
  readonly observedAt: string;
}

export interface SlotExecutionRecord {
  readonly slotId: string;
  readonly requestedRole: CampaignRequestedRole;
  readonly effectiveRole: CampaignEffectiveRole;
  readonly phase: AssetExecutionPhase;
  readonly spec: PersistedSlotSpec;
  readonly attemptId?: string;
  readonly workerEpoch?: string;
  readonly stagedReferences?: readonly PersistedStagedRef[];
  readonly requestDigest?: string;
  readonly canonicalRequest?: Readonly<Record<string, unknown>>;
  readonly deadlineAt?: string;
  readonly receipt?: PersistedAttemptReceipt;
  readonly remoteOutput?: PersistedRemoteOutput;
  readonly artifactId?: string;
  readonly artifactStorageKey?: string;
  readonly artifactSha256?: string;
  readonly artifactSizeBytes?: number;
  readonly failure?: PersistedAssetFailure;
  readonly updatedAt: string;
}

const ALLOWED_ASSET_TRANSITIONS: Readonly<Record<AssetExecutionPhase, readonly AssetExecutionPhase[]>> = {
  PENDING: ['ATTEMPT_ALLOCATED', 'CANCELLED', 'FAILED'],
  ATTEMPT_ALLOCATED: ['STAGING', 'CANCELLED', 'FAILED'],
  STAGING: ['REQUEST_PERSISTED', 'CANCELLED', 'FAILED'],
  REQUEST_PERSISTED: ['SUBMITTING', 'CANCELLED', 'FAILED'],
  SUBMITTING: ['ACCEPTED', 'RUNNING', 'REMOTE_SUCCEEDED', 'CANCELLED', 'FAILED', 'OUTCOME_UNKNOWN'],
  ACCEPTED: ['RUNNING', 'REMOTE_SUCCEEDED', 'CANCELLED', 'FAILED', 'OUTCOME_UNKNOWN'],
  RUNNING: ['RUNNING', 'REMOTE_SUCCEEDED', 'CANCELLED', 'FAILED', 'OUTCOME_UNKNOWN'],
  REMOTE_SUCCEEDED: ['ARTIFACT_STORED', 'FAILED', 'OUTCOME_UNKNOWN'],
  ARTIFACT_STORED: ['ARTIFACT_RECORDED', 'FAILED'],
  ARTIFACT_RECORDED: ['COMPLETED'],
  COMPLETED: [],
  FAILED: [],
  OUTCOME_UNKNOWN: [],
  CANCELLED: [],
};

export function assertValidAssetTransition(
  from: AssetExecutionPhase,
  to: AssetExecutionPhase,
  slotId: string,
): void {
  const allowed = ALLOWED_ASSET_TRANSITIONS[from];
  if (!allowed.includes(to)) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_STATE_INVALID',
      `Illegal asset transition for slot ${slotId}: ${from} -> ${to}.`,
    );
  }
}

export function transitionSlot(
  slot: SlotExecutionRecord,
  nextPhase: AssetExecutionPhase,
  patch: Partial<Omit<SlotExecutionRecord, 'slotId' | 'requestedRole' | 'effectiveRole' | 'spec' | 'phase'>>,
  nowIso: string,
): SlotExecutionRecord {
  assertValidAssetTransition(slot.phase, nextPhase, slot.slotId);
  return Object.freeze({
    ...slot,
    ...patch,
    phase: nextPhase,
    updatedAt: nowIso,
  });
}
