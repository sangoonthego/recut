import { transitionSlot } from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  isTerminalCampaignStatus,
  replaceSlotRecord,
  updateCampaignState,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import type { CampaignJobRepository } from '../ports/campaign-repository';
import type { DesignWorker } from '../ports/design-worker';
import { inspectPortError } from '../execution/worker-error-view';

export interface CancelCampaignDeps {
  readonly repository: CampaignJobRepository;
  readonly worker?: DesignWorker;
  readonly now?: () => Date;
}

export interface CancelCampaignInput {
  readonly jobId: string;
  readonly ownerUserId: string;
  readonly signal?: AbortSignal;
}

export type RemoteCancelOutcome =
  | 'NOT_APPLICABLE'
  | 'CANCELLED_LOCALLY'
  | 'CANCELLED_REMOTELY'
  | 'RUNNING_NOT_CANCELLABLE'
  | 'CANCEL_DEFERRED';

export interface CancelCampaignResult {
  readonly state: PersistedCampaignJobState;
  readonly remoteCancelOutcome: RemoteCancelOutcome;
}

/**
 * Owner-scoped campaign cancellation:
 * - QUEUED locally: transitions immediately to CANCELLED (all slots CANCELLED).
 * - RUNNING: sets `cancelRequested = true` (`CANCEL_PENDING`), skips future PENDING slots,
 *   and requests Worker cancel ONLY for an ACCEPTED/QUEUED remote attempt.
 * - Never claims an actively running GPU attempt was aborted when Worker returns WORKER_NOT_CANCELLABLE.
 * - Already-COMPLETED artifacts are always preserved.
 */
export async function cancelCampaignGeneration(
  deps: CancelCampaignDeps,
  input: CancelCampaignInput,
): Promise<CancelCampaignResult> {
  const now = deps.now ?? (() => new Date());
  const existing = await deps.repository.findOwnedJob(input.jobId, input.ownerUserId);
  if (!existing) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Campaign generation job was not found.');
  }

  if (existing.dbStatus === 'CANCELLED') {
    return { state: existing, remoteCancelOutcome: 'NOT_APPLICABLE' };
  }

  if (isTerminalCampaignStatus(existing.dbStatus)) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_NOT_CANCELLABLE',
      `Campaign generation in terminal status ${existing.dbStatus} cannot be cancelled.`,
    );
  }

  const nowIso = now().toISOString();

  // Case 1: Job has not been claimed by an executor yet -> cancel locally right away.
  if (existing.dbStatus === 'QUEUED') {
    const cancelledSlots = existing.slots.map(slot =>
      slot.phase === 'PENDING' ? transitionSlot(slot, 'CANCELLED', {}, nowIso) : slot,
    );
    const next = updateCampaignState(
      existing,
      {
        dbStatus: 'CANCELLED',
        outcome: 'CANCELLED',
        cancelRequested: true,
        cancelRequestedAt: nowIso,
        completedAt: nowIso,
        errorCode: 'CAMPAIGN_CANCELLED',
        errorMessage: 'Campaign was cancelled while queued.',
        slots: Object.freeze(cancelledSlots),
      },
      nowIso,
    );
    const saved = await deps.repository.saveState(next, existing.stateVersion);
    return { state: saved, remoteCancelOutcome: 'CANCELLED_LOCALLY' };
  }

  // Case 2: Job is RUNNING -> durably record cancelRequested = true first.
  let state = existing;
  if (!state.cancelRequested) {
    const pending = updateCampaignState(
      state,
      {
        outcome: 'CANCEL_PENDING',
        cancelRequested: true,
        cancelRequestedAt: nowIso,
      },
      nowIso,
    );
    state = await deps.repository.saveState(pending, state.stateVersion);
  }

  // Check active remote slot to determine whether Worker cancellation is possible right now.
  const activeSlot = state.slots.find(
    slot => slot.phase === 'ACCEPTED' || slot.phase === 'RUNNING',
  );
  if (!activeSlot || !activeSlot.attemptId || !activeSlot.workerEpoch) {
    return { state, remoteCancelOutcome: 'CANCEL_DEFERRED' };
  }

  if (activeSlot.phase === 'RUNNING' && state.snapshot.cancellationMode === 'QUEUED') {
    // Current live FLUX Worker supports QUEUED-only cancellation; do not claim GPU abort.
    return { state, remoteCancelOutcome: 'RUNNING_NOT_CANCELLABLE' };
  }

  if (!deps.worker || state.snapshot.cancellationMode === 'NONE') {
    return { state, remoteCancelOutcome: 'CANCEL_DEFERRED' };
  }

  try {
    const status = await deps.worker.cancelJob(
      {
        attemptId: activeSlot.attemptId,
        workerEpoch: activeSlot.workerEpoch,
        expectedReceipt: activeSlot.receipt,
      },
      { signal: input.signal },
    );
    if (status.state === 'CANCELLED') {
      const cancelledSlot = transitionSlot(activeSlot, 'CANCELLED', { receipt: status.receipt }, now().toISOString());
      state = await deps.repository.saveState(
        replaceSlotRecord(state, cancelledSlot, now().toISOString()),
        state.stateVersion,
      );
      return { state, remoteCancelOutcome: 'CANCELLED_REMOTELY' };
    }
    return { state, remoteCancelOutcome: 'RUNNING_NOT_CANCELLABLE' };
  } catch (error) {
    const inspected = inspectPortError(error);
    if (inspected.remoteCode === 'WORKER_NOT_CANCELLABLE' || inspected.httpStatus === 409) {
      return { state, remoteCancelOutcome: 'RUNNING_NOT_CANCELLABLE' };
    }
    return { state, remoteCancelOutcome: 'CANCEL_DEFERRED' };
  }
}
