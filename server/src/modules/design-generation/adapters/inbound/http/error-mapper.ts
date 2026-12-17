import { AppError } from '../../../../../shared/errors';
import { inspectPortError } from '../../../application/execution/worker-error-view';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import { DesignMediaError } from '../../../domain/errors';

/**
 * Maps internal Design Generation domain/media/worker errors to credential-safe canonical
 * HTTP AppErrors using `DesignWireErrorCode` and foundation error codes.
 * Never exposes auth headers, tokens, filesystem paths, or private Worker URLs.
 */
export function mapDesignHttpError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof DesignCampaignError) {
    switch (error.code) {
      case 'DESIGN_CAMPAIGN_NOT_FOUND':
        return new AppError(404, 'NOT_FOUND', 'Requested Design Generation resource was not found.');
      case 'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT':
        return new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used with different inputs.');
      case 'DESIGN_CAMPAIGN_CONFLICT':
      case 'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT':
        return new AppError(409, 'DESIGN_REVISION_CONFLICT', 'Campaign draft revision or active job conflict.');
      case 'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH':
        return new AppError(409, 'DESIGN_ELIGIBILITY_CHANGED', 'Campaign confirmation or eligibility digest is stale.');
      case 'DESIGN_CAMPAIGN_FALLBACK_REQUIRED':
        return new AppError(422, 'DESIGN_FALLBACK_NOT_ACKNOWLEDGED', 'Explicit fallback acknowledgment is required for packaging.');
      case 'DESIGN_CAMPAIGN_ROLE_INELIGIBLE':
        return new AppError(422, 'DESIGN_REFERENCE_REQUIRED', 'One or more requested roles lack required verified reference evidence.');
      case 'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED':
        return new AppError(422, 'DESIGN_REFERENCE_REQUIRED', 'Authorized ready product reference media is required.');
      case 'DESIGN_CAMPAIGN_MEDIA_MISMATCH':
        return new AppError(409, 'DESIGN_INTEGRITY_FAILED', 'Product reference failed integrity verification.');
      case 'DESIGN_CAMPAIGN_NOT_CANCELLABLE':
        return new AppError(409, 'DESIGN_JOB_NOT_CANCELLABLE', 'Design job is already terminal and cannot be cancelled.');
      case 'DESIGN_CAMPAIGN_WORKER_UNAVAILABLE':
      case 'DESIGN_CAMPAIGN_LEASE_BUSY':
      case 'DESIGN_CAMPAIGN_LEASE_LOST':
        return new AppError(503, 'DESIGN_WORKER_UNAVAILABLE', 'Design image worker is temporarily unavailable.', {}, true);
      case 'DESIGN_CAMPAIGN_INVALID_INPUT':
      case 'DESIGN_CAMPAIGN_STATE_INVALID':
        return new AppError(422, 'VALIDATION_ERROR', error.message);
      case 'DESIGN_CAMPAIGN_STATE_CORRUPT':
        return new AppError(500, 'INTERNAL_ERROR', 'Persisted campaign state failed validation.');
    }
  }

  if (error instanceof DesignMediaError) {
    switch (error.code) {
      case 'DESIGN_ARTIFACT_NOT_FOUND':
        return new AppError(404, 'NOT_FOUND', 'Design artifact content was not found.');
      case 'DESIGN_ARTIFACT_INTEGRITY_FAILED':
      case 'DESIGN_ARTIFACT_DIMENSIONS_MISMATCH':
      case 'DESIGN_HANDOFF_DIGEST_MISMATCH':
        return new AppError(409, 'DESIGN_INTEGRITY_FAILED', 'Design artifact failed integrity verification.');
      case 'DESIGN_MEDIA_EMPTY':
      case 'DESIGN_MEDIA_LIMIT_EXCEEDED':
      case 'DESIGN_MEDIA_UNSUPPORTED_FORMAT':
      case 'DESIGN_MEDIA_MIME_MISMATCH':
      case 'DESIGN_MEDIA_CORRUPTED':
      case 'DESIGN_MEDIA_ANIMATED':
      case 'DESIGN_MEDIA_DIMENSIONS_EXCEEDED':
      case 'DESIGN_REFERENCE_LIMIT_EXCEEDED':
        return new AppError(422, 'VALIDATION_ERROR', 'Reference image failed technical validation.');
      default:
        return new AppError(500, 'INTERNAL_ERROR', 'Design storage operation failed.');
    }
  }

  const inspected = inspectPortError(error);
  if (inspected.category !== 'LOCAL_ERROR') {
    if (inspected.category === 'AMBIGUOUS_SUBMISSION' || inspected.category === 'WORKER_EPOCH_MISMATCH') {
      return new AppError(503, 'DESIGN_WORKER_OUTCOME_UNKNOWN', 'Remote worker outcome is unresolved.', {}, true);
    }
    if (inspected.category === 'OUTPUT_INTEGRITY_FAILURE') {
      return new AppError(409, 'DESIGN_INTEGRITY_FAILED', 'Generated image failed integrity verification.');
    }
    return new AppError(503, 'DESIGN_WORKER_UNAVAILABLE', 'Design worker request failed.', {}, inspected.retryable);
  }

  return new AppError(500, 'INTERNAL_ERROR', 'An internal Design Generation error occurred.');
}
