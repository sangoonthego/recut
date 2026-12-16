import type { PersistedCampaignJobState } from '../../domain/campaign/campaign-state';

export interface CreateCampaignJobResult {
  readonly state: PersistedCampaignJobState;
  readonly replayed: boolean;
}

/**
 * Durable campaign job repository port behind which zero-migration `jobs` JSONB
 * or future dedicated Design Generation tables can be swapped cleanly.
 */
export interface CampaignJobRepository {
  /**
   * Idempotently inserts a QUEUED campaign job under `(projectId, DESIGN_CAMPAIGN, idempotencyKey)`.
   * Replays identical `inputDigest`; throws DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT on digest mismatch.
   */
  createQueuedJob(state: PersistedCampaignJobState): Promise<CreateCampaignJobResult>;

  /** Owner-scoped read (`undefined` for unknown or foreign owner). */
  findOwnedJob(jobId: string, ownerUserId: string): Promise<PersistedCampaignJobState | undefined>;

  /** Internal worker read by jobId. */
  findJobById(jobId: string): Promise<PersistedCampaignJobState | undefined>;

  /** Claims the oldest QUEUED campaign job atomically (marks RUNNING), returning undefined if none. */
  claimNextQueuedJob(nowIso: string): Promise<PersistedCampaignJobState | undefined>;

  /** Lists all non-terminal RUNNING jobs for startup/restart recovery. */
  listInterruptedRunningJobs(): Promise<readonly PersistedCampaignJobState[]>;

  /** Returns true if any non-terminal campaign currently holds an unresolved/in-flight Worker attempt. */
  hasAnyActiveRemoteAttempt(excludeJobId?: string): Promise<boolean>;

  /**
   * Optimistically persists the next versioned campaign state (`expectedStateVersion` CAS).
   * Throws DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT if stateVersion diverged.
   */
  saveState(
    nextState: PersistedCampaignJobState,
    expectedStateVersion: number,
  ): Promise<PersistedCampaignJobState>;
}
