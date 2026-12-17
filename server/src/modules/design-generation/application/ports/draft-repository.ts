import type {
  DesignAnalysisJobRecord,
  DesignCampaignDraftRecord,
} from '../../domain/draft/draft-state';

export interface EnsureDraftResult {
  readonly draft: DesignCampaignDraftRecord;
  readonly created: boolean;
}

export interface SaveAnalysisJobResult {
  readonly job: DesignAnalysisJobRecord;
  readonly replayed: boolean;
}

/**
 * Persistence port for editable pre-generation Design Campaign drafts and baseline analysis jobs.
 * Kept strictly separate from executable generation `jobs` rows.
 */
export interface DesignDraftRepository {
  ensureDraft(initial: DesignCampaignDraftRecord): Promise<EnsureDraftResult>;
  findByProject(projectId: string, ownerUserId: string): Promise<DesignCampaignDraftRecord | undefined>;
  findOwnedById(campaignId: string, ownerUserId: string): Promise<DesignCampaignDraftRecord | undefined>;

  /** Optimistically saves a draft update (`expectedRevision` CAS). */
  saveDraft(
    nextDraft: DesignCampaignDraftRecord,
    expectedRevision: number,
  ): Promise<DesignCampaignDraftRecord>;

  /** Idempotently records a baseline analysis job by `(campaignId, idempotencyKey)`. */
  saveAnalysisJob(job: DesignAnalysisJobRecord): Promise<SaveAnalysisJobResult>;
  findOwnedAnalysisJob(jobId: string, ownerUserId: string): Promise<DesignAnalysisJobRecord | undefined>;
}

