import { DesignCampaignError } from './campaign-errors';
import type {
  CampaignRequestedRole,
  CampaignThemeId,
  SlotExecutionRecord,
} from './asset-state';

export const DESIGN_CAMPAIGN_JOB_TYPE = 'DESIGN_CAMPAIGN' as const;
export const DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION = 1 as const;

/** Maps directly to existing `jobs.status` CHECK constraint values. */
export type PersistedJobDbStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED_RETRYABLE'
  | 'FAILED_FINAL'
  | 'CANCELLED';

/** Maps directly to existing `jobs.stage` CHECK constraint values. */
export type PersistedJobDbStage = 'ANALYZING' | 'PLANNING' | 'GENERATING' | 'VALIDATING' | 'RENDERING';

export type CampaignOutcome =
  | 'QUEUED'
  | 'RUNNING'
  | 'CANCEL_PENDING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'SUSPENDED_UNKNOWN'
  | 'CANCELLED';

export interface SnapshotDerivativeRef {
  readonly mediaId: string;
  readonly derivativeAssetId: string;
  readonly storageKey: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly width: number;
  readonly height: number;
  readonly sourceSha256: string;
}

/**
 * Immutable generation snapshot frozen prior to job admission.
 * Editing the campaign draft while inference is running cannot mutate this snapshot.
 */
export interface GenerationSnapshot {
  readonly generationId: string;
  readonly campaignId: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly draftRevision?: number;
  readonly themeId: CampaignThemeId;
  readonly requestedRoles: readonly CampaignRequestedRole[];
  readonly acknowledgedFallbackRoles: readonly CampaignRequestedRole[];
  readonly eligibilityDigest: string;
  readonly planDigest: string;
  readonly preparationDigest: string;
  readonly modelProfileId: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly runtimeRevision: string;
  readonly maxOutputBytes: number;
  readonly maxReferenceBytes: number;
  readonly maxReferences: number;
  readonly cancellationMode: 'QUEUED' | 'COOPERATIVE' | 'NONE';
  readonly derivatives: readonly SnapshotDerivativeRef[];
  readonly planningProvenance: Readonly<Record<string, unknown>> | null;
  readonly createdAt: string;
}

export interface PersistedCampaignJobState {
  readonly schemaVersion: 1;
  readonly stateVersion: number;
  readonly jobId: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly campaignId: string;
  readonly generationId: string;
  readonly idempotencyKey: string;
  readonly inputDigest: string;
  readonly dbStatus: PersistedJobDbStatus;
  readonly dbStage: PersistedJobDbStage;
  readonly outcome: CampaignOutcome;
  readonly cancelRequested: boolean;
  readonly cancelRequestedAt?: string;
  readonly workerEpoch?: string;
  readonly snapshot: GenerationSnapshot;
  readonly slots: readonly SlotExecutionRecord[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly startedAt?: string;
  readonly completedAt?: string;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export function isTerminalCampaignStatus(status: PersistedJobDbStatus): boolean {
  return (
    status === 'SUCCEEDED'
    || status === 'FAILED_RETRYABLE'
    || status === 'FAILED_FINAL'
    || status === 'CANCELLED'
  );
}

export function replaceSlotRecord(
  state: PersistedCampaignJobState,
  updatedSlot: SlotExecutionRecord,
  nowIso: string,
  extra?: Partial<Pick<PersistedCampaignJobState, 'dbStatus' | 'dbStage' | 'outcome' | 'workerEpoch' | 'cancelRequested' | 'cancelRequestedAt' | 'startedAt' | 'completedAt' | 'errorCode' | 'errorMessage'>>,
): PersistedCampaignJobState {
  const index = state.slots.findIndex(slot => slot.slotId === updatedSlot.slotId);
  if (index < 0) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Unknown slotId ${updatedSlot.slotId}.`);
  }
  const nextSlots = [...state.slots];
  nextSlots[index] = updatedSlot;
  return Object.freeze({
    ...state,
    ...extra,
    stateVersion: state.stateVersion + 1,
    slots: Object.freeze(nextSlots),
    updatedAt: nowIso,
  });
}

export function updateCampaignState(
  state: PersistedCampaignJobState,
  patch: Partial<Pick<PersistedCampaignJobState, 'dbStatus' | 'dbStage' | 'outcome' | 'workerEpoch' | 'cancelRequested' | 'cancelRequestedAt' | 'startedAt' | 'completedAt' | 'errorCode' | 'errorMessage' | 'slots'>>,
  nowIso: string,
): PersistedCampaignJobState {
  return Object.freeze({
    ...state,
    ...patch,
    stateVersion: state.stateVersion + 1,
    updatedAt: nowIso,
  });
}
