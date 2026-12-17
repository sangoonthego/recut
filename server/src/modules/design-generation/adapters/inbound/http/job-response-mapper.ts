import type { components } from '../../../../../../../contracts/generated/public';
import type { ReadDesignJobResult } from '../../../application/campaign/design-generation-facade';
import type { SlotExecutionRecord } from '../../../domain/campaign/asset-state';
import type { PersistedCampaignJobState } from '../../../domain/campaign/campaign-state';

type WireJob = components['schemas']['DesignJob'];
type WireAsset = components['schemas']['DesignAsset'];
type WireAssetWork = NonNullable<WireJob['assets']>[number];

export function mapSlotToWireState(slot: SlotExecutionRecord): WireAsset['jobState'] {
  switch (slot.phase) {
    case 'PENDING':
    case 'ATTEMPT_ALLOCATED':
    case 'STAGING':
    case 'REQUEST_PERSISTED':
    case 'SUBMITTING':
    case 'ACCEPTED':
      return 'QUEUED';
    case 'RUNNING':
      return 'RUNNING';
    case 'REMOTE_SUCCEEDED':
    case 'ARTIFACT_STORED':
    case 'ARTIFACT_RECORDED':
      return 'VERIFYING';
    case 'COMPLETED':
      // Technically verified PNG awaits human review; never auto-approved for commercial export.
      return 'REVIEW_REQUIRED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'OUTCOME_UNKNOWN':
      return 'FAILED_RETRYABLE';
    case 'FAILED':
      return slot.failure?.retryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL';
  }
}

export function resolveWireOutcome(job: PersistedCampaignJobState): WireJob['outcome'] | undefined {
  if (job.dbStatus === 'SUCCEEDED') {
    const completed = job.slots.filter(s => s.phase === 'COMPLETED').length;
    return completed > 0 ? 'REVIEW_REQUIRED' : 'FAILED';
  }
  if (job.dbStatus === 'CANCELLED') return 'CANCELLED';
  if (job.dbStatus === 'FAILED_FINAL') return 'FAILED';
  return undefined;
}

export function toWireJob(result: ReadDesignJobResult, requestId: string): WireJob {
  if (result.kind === 'ANALYSIS') {
    return {
      id: result.job.jobId,
      campaignId: result.job.campaignId,
      operation: 'ANALYSIS',
      generationId: null,
      state: 'SUCCEEDED',
      stage: null,
      attempt: 1,
      revision: result.job.revision,
      simulated: true,
      updatedAt: result.job.updatedAt,
      analysisId: result.job.analysisId,
    };
  }

  const job = result.job;
  const wireState: WireJob['state'] = job.dbStatus === 'RUNNING' && job.cancelRequested
    ? 'CANCEL_PENDING'
    : job.dbStatus;
  const assets: WireAssetWork[] = job.slots.map((slot) => {
    const state = mapSlotToWireState(slot);
    const base: WireAssetWork = {
      id: slot.attemptId ?? slot.slotId,
      slotId: slot.slotId,
      attempt: slot.attemptId ? 1 : 0,
      state,
    };
    if ((state === 'FAILED_RETRYABLE' || state === 'FAILED_FINAL') && slot.failure) {
      return {
        ...base,
        error: {
          code: slot.failure.code,
          message: slot.failure.message,
          details: {},
          requestId,
          retryable: slot.failure.retryable,
        },
      };
    }
    return base;
  });

  const progress = {
    total: assets.length,
    ready: assets.filter(a => a.state === 'READY').length,
    reviewRequired: assets.filter(a => a.state === 'REVIEW_REQUIRED').length,
    failed: assets.filter(a => a.state === 'FAILED_RETRYABLE' || a.state === 'FAILED_FINAL').length,
    cancelled: assets.filter(a => a.state === 'CANCELLED').length,
    pending: assets.filter(a => a.state === 'QUEUED' || a.state === 'RUNNING' || a.state === 'VERIFYING').length,
  };

  const stage: WireJob['stage'] =
    wireState === 'RUNNING' || wireState === 'CANCEL_PENDING' ? 'GENERATING' : null;
  const outcome = resolveWireOutcome(job);
  const needsError = wireState === 'FAILED_RETRYABLE' || wireState === 'FAILED_FINAL';

  return {
    id: job.jobId,
    campaignId: job.campaignId,
    operation: 'CAMPAIGN',
    generationId: job.generationId,
    state: wireState,
    stage,
    attempt: job.startedAt ? 1 : 0,
    revision: job.stateVersion,
    simulated: result.simulated,
    updatedAt: job.updatedAt,
    progress,
    assets,
    contentStatus: 'DISABLED',
    ...(outcome !== undefined ? { outcome } : {}),
    ...(needsError
      ? {
          error: {
            code: job.errorCode ?? 'DESIGN_WORKER_UNAVAILABLE',
            message: job.errorMessage ?? 'Design campaign generation failed.',
            details: {},
            requestId,
            retryable: wireState === 'FAILED_RETRYABLE',
          },
        }
      : {}),
  };
}

