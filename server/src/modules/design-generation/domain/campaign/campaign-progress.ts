import { AMBIGUOUS_OR_INFLIGHT_PHASES, TERMINAL_ASSET_PHASES, type SlotExecutionRecord } from './asset-state';
import type { CampaignOutcome, PersistedCampaignJobState, PersistedJobDbStatus } from './campaign-state';

export interface CampaignProgressSummary {
  readonly total: number;
  readonly completed: number;
  readonly failed: number;
  readonly outcomeUnknown: number;
  readonly cancelled: number;
  readonly running: number;
  readonly queued: number;
  readonly activeSlotId: string | null;
  readonly allTerminal: boolean;
}

/** Computes real slot-level campaign progress without fabricating GPU sampling percentages. */
export function computeCampaignProgress(slots: readonly SlotExecutionRecord[]): CampaignProgressSummary {
  let completed = 0;
  let failed = 0;
  let outcomeUnknown = 0;
  let cancelled = 0;
  let running = 0;
  let queued = 0;
  let activeSlotId: string | null = null;

  for (const slot of slots) {
    if (slot.phase === 'COMPLETED') {
      completed++;
    } else if (slot.phase === 'FAILED') {
      failed++;
    } else if (slot.phase === 'OUTCOME_UNKNOWN') {
      outcomeUnknown++;
    } else if (slot.phase === 'CANCELLED') {
      cancelled++;
    } else if (slot.phase === 'PENDING') {
      queued++;
    } else {
      running++;
      if (activeSlotId === null) activeSlotId = slot.slotId;
    }
  }

  return Object.freeze({
    total: slots.length,
    completed,
    failed,
    outcomeUnknown,
    cancelled,
    running,
    queued,
    activeSlotId,
    allTerminal: slots.every(slot => TERMINAL_ASSET_PHASES.has(slot.phase)),
  });
}

export function hasUnresolvedWorkerAttempt(slots: readonly SlotExecutionRecord[]): boolean {
  return slots.some(slot => AMBIGUOUS_OR_INFLIGHT_PHASES.has(slot.phase));
}

export function resolveFinalCampaignOutcome(
  state: PersistedCampaignJobState,
): {
  readonly dbStatus: PersistedJobDbStatus;
  readonly outcome: CampaignOutcome;
  readonly errorCode?: string;
  readonly errorMessage?: string;
} {
  const progress = computeCampaignProgress(state.slots);

  if (progress.outcomeUnknown > 0) {
    return {
      dbStatus: 'FAILED_RETRYABLE',
      outcome: 'SUSPENDED_UNKNOWN',
      errorCode: 'WORKER_OUTCOME_UNKNOWN',
      errorMessage: 'One or more generation attempts ended with an unresolved remote Worker outcome.',
    };
  }

  if (progress.completed === progress.total && progress.total > 0) {
    return { dbStatus: 'SUCCEEDED', outcome: 'COMPLETED' };
  }

  if (progress.completed > 0) {
    return {
      dbStatus: 'SUCCEEDED',
      outcome: 'PARTIAL',
      errorCode: state.cancelRequested ? 'CAMPAIGN_CANCELLED_PARTIAL' : 'CAMPAIGN_PARTIAL_FAILURE',
      errorMessage: state.cancelRequested
        ? 'Campaign was cancelled after completing a subset of assets.'
        : 'Campaign completed with one or more failed assets.',
    };
  }

  if (state.cancelRequested && progress.failed === 0) {
    return {
      dbStatus: 'CANCELLED',
      outcome: 'CANCELLED',
      errorCode: 'CAMPAIGN_CANCELLED',
      errorMessage: 'Campaign was cancelled before completing any asset.',
    };
  }

  const anyRetryable = state.slots.some(slot => slot.failure?.retryable === true);
  return {
    dbStatus: anyRetryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
    outcome: 'FAILED',
    errorCode: state.slots.find(slot => slot.failure)?.failure?.code ?? 'CAMPAIGN_FAILED',
    errorMessage: 'Campaign failed without producing any verified assets.',
  };
}
