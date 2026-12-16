export type DesignCampaignErrorCode =
  | 'DESIGN_CAMPAIGN_NOT_FOUND'
  | 'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT'
  | 'DESIGN_CAMPAIGN_CONFLICT'
  | 'DESIGN_CAMPAIGN_INVALID_INPUT'
  | 'DESIGN_CAMPAIGN_STATE_INVALID'
  | 'DESIGN_CAMPAIGN_STATE_CORRUPT'
  | 'DESIGN_CAMPAIGN_NOT_CANCELLABLE'
  | 'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED'
  | 'DESIGN_CAMPAIGN_MEDIA_MISMATCH'
  | 'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH'
  | 'DESIGN_CAMPAIGN_FALLBACK_REQUIRED'
  | 'DESIGN_CAMPAIGN_ROLE_INELIGIBLE'
  | 'DESIGN_CAMPAIGN_LEASE_BUSY'
  | 'DESIGN_CAMPAIGN_LEASE_LOST'
  | 'DESIGN_CAMPAIGN_WORKER_UNAVAILABLE'
  | 'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT';

/** Credential-safe structured error for Design Generation campaign orchestration and recovery. */
export class DesignCampaignError extends Error {
  readonly code: DesignCampaignErrorCode;
  readonly retryable: boolean;

  constructor(code: DesignCampaignErrorCode, message?: string, retryable = false) {
    super(message ?? code);
    this.name = 'DesignCampaignError';
    this.code = code;
    this.retryable = retryable;
  }
}
