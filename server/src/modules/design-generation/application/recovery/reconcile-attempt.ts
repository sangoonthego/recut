import {
  TERMINAL_ASSET_PHASES,
  transitionSlot,
  type SlotExecutionRecord,
} from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  replaceSlotRecord,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import type { WorkerJobRequest } from '../ports/design-worker';
import type { ExecutionLeaseHandle } from '../ports/execution-lease';
import { persistSlotOutput } from '../execution/persist-output';
import {
  applyWorkerStatus,
  pollAndPersistSlot,
  type PollAndPersistDeps,
} from '../execution/poll-and-persist';
import { toPersistedReceipt } from '../execution/stage-and-submit';
import { inspectPortError, isWorkerNotFoundError, toPersistedFailure } from '../execution/worker-error-view';

export interface ReconcileSlotInput {
  readonly state: PersistedCampaignJobState;
  readonly slotId: string;
  readonly currentWorkerEpoch: string;
  readonly leaseHandle: ExecutionLeaseHandle;
  readonly signal?: AbortSignal;
}

export interface ReconcileSlotResult {
  readonly state: PersistedCampaignJobState;
  readonly slot: SlotExecutionRecord;
  readonly leaseHandle: ExecutionLeaseHandle;
}

async function saveSlot(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  nowIso: string,
): Promise<PersistedCampaignJobState> {
  return deps.repository.saveState(replaceSlotRecord(state, slot, nowIso), state.stateVersion);
}

function findSlotOrThrow(state: PersistedCampaignJobState, slotId: string): SlotExecutionRecord {
  const slot = state.slots.find(item => item.slotId === slotId);
  if (!slot) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Slot ${slotId} not found.`);
  }
  return slot;
}

async function markOutcomeUnknown(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  code: string,
  message: string,
  leaseHandle: ExecutionLeaseHandle,
): Promise<ReconcileSlotResult> {
  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const unknown = transitionSlot(
    slot,
    'OUTCOME_UNKNOWN',
    {
      failure: {
        code,
        category: code === 'WORKER_EPOCH_MISMATCH' ? 'WORKER_EPOCH_MISMATCH' : 'AMBIGUOUS_SUBMISSION',
        retryable: true,
        message,
        observedAt: nowIso,
      },
    },
    nowIso,
  );
  return { state: await saveSlot(deps, state, unknown, nowIso), slot: unknown, leaseHandle };
}

async function reconcileSubmittingSlot(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  currentWorkerEpoch: string,
  leaseHandle: ExecutionLeaseHandle,
  signal?: AbortSignal,
): Promise<ReconcileSlotResult> {
  const now = deps.now ?? (() => new Date());
  if (!slot.attemptId || !slot.workerEpoch) {
    return markOutcomeUnknown(
      deps,
      state,
      slot,
      'WORKER_OUTCOME_UNKNOWN',
      'Submitting slot is missing attemptId or workerEpoch.',
      leaseHandle,
    );
  }
  if (slot.workerEpoch !== currentWorkerEpoch) {
    return markOutcomeUnknown(
      deps,
      state,
      slot,
      'WORKER_EPOCH_MISMATCH',
      'Worker epoch changed before submission outcome was confirmed.',
      leaseHandle,
    );
  }

  // Always poll first to see if Worker already accepted this exact attemptId.
  try {
    const status = await deps.worker.getJob(
      { attemptId: slot.attemptId, workerEpoch: slot.workerEpoch },
      { signal },
    );
    const applied = await applyWorkerStatus(deps, state, slot, status, signal);
    if (applied.done) {
      return { state: applied.state, slot: applied.slot, leaseHandle };
    }
    return pollAndPersistSlot(deps, { state: applied.state, slotId: slot.slotId, leaseHandle, signal });
  } catch (lookupError) {
    if (!isWorkerNotFoundError(lookupError)) {
      return markOutcomeUnknown(
        deps,
        state,
        slot,
        inspectPortError(lookupError).code,
        'Could not confirm whether the remote Worker accepted the submitted attempt.',
        leaseHandle,
      );
    }
  }

  // Worker confirmed 404 in the SAME epoch -> attempt was not registered.
  if (state.cancelRequested) {
    const cancelled = transitionSlot(slot, 'CANCELLED', {}, now().toISOString());
    return { state: await saveSlot(deps, state, cancelled, now().toISOString()), slot: cancelled, leaseHandle };
  }

  const deadlineMs = slot.deadlineAt ? Date.parse(slot.deadlineAt) : Number.NaN;
  if (!slot.canonicalRequest || !Number.isFinite(deadlineMs) || deadlineMs <= now().getTime()) {
    const expired = transitionSlot(
      slot,
      'FAILED',
      {
        failure: {
          code: 'WORKER_DEADLINE_EXPIRED',
          category: 'DEFINITIVE_REJECTION',
          retryable: true,
          message: 'Persisted attempt deadline expired before safe same-attempt replay.',
          observedAt: now().toISOString(),
        },
      },
      now().toISOString(),
    );
    return { state: await saveSlot(deps, state, expired, now().toISOString()), slot: expired, leaseHandle };
  }

  // Explicit same-attempt replay preserving exact canonicalRequest, requestDigest, and deadlineAt.
  try {
    const receipt = await deps.worker.replaySameAttempt(
      {
        request: slot.canonicalRequest as unknown as WorkerJobRequest,
        workerEpoch: slot.workerEpoch,
      },
      { signal },
    );
    const accepted = transitionSlot(slot, 'ACCEPTED', { receipt: toPersistedReceipt(receipt) }, now().toISOString());
    const saved = await saveSlot(deps, state, accepted, now().toISOString());
    return pollAndPersistSlot(deps, { state: saved, slotId: slot.slotId, leaseHandle, signal });
  } catch (replayError) {
    const inspected = inspectPortError(replayError);
    const nextPhase = inspected.category === 'DEFINITIVE_REJECTION' ? 'FAILED' : 'OUTCOME_UNKNOWN';
    const nextSlot = transitionSlot(slot, nextPhase, { failure: toPersistedFailure(replayError, now().toISOString()) }, now().toISOString());
    return { state: await saveSlot(deps, state, nextSlot, now().toISOString()), slot: nextSlot, leaseHandle };
  }
}

/**
 * Reconciles an interrupted or ambiguous slot across every durable crash boundary without
 * allocating a duplicate attemptId or silently treating network loss as non-execution.
 */
export async function reconcileSlotAttempt(
  deps: PollAndPersistDeps,
  input: ReconcileSlotInput,
): Promise<ReconcileSlotResult> {
  const now = deps.now ?? (() => new Date());
  const slot = findSlotOrThrow(input.state, input.slotId);

  if (TERMINAL_ASSET_PHASES.has(slot.phase) || slot.phase === 'PENDING') {
    return { state: input.state, slot, leaseHandle: input.leaseHandle };
  }

  // Local post-FS crash boundaries do not require the remote Worker epoch to still match.
  if (slot.phase === 'ARTIFACT_STORED' || slot.phase === 'ARTIFACT_RECORDED') {
    const persisted = await persistSlotOutput(deps, input.state, slot.slotId, input.signal);
    return { ...persisted, leaseHandle: input.leaseHandle };
  }

  // Pre-submission crash boundaries: PUT /jobs/{attemptId} was never sent.
  if (slot.phase === 'ATTEMPT_ALLOCATED' || slot.phase === 'STAGING' || slot.phase === 'REQUEST_PERSISTED') {
    const nextPhase = input.state.cancelRequested ? 'CANCELLED' : 'FAILED';
    const nextSlot = transitionSlot(
      slot,
      nextPhase,
      nextPhase === 'FAILED'
        ? {
            failure: {
              code: 'ATTEMPT_INTERRUPTED_PRE_SUBMIT',
              category: 'LOCAL_ERROR',
              retryable: true,
              message: `Execution was interrupted during ${slot.phase} before job submission.`,
              observedAt: now().toISOString(),
            },
          }
        : {},
      now().toISOString(),
    );
    return {
      state: await saveSlot(deps, input.state, nextSlot, now().toISOString()),
      slot: nextSlot,
      leaseHandle: input.leaseHandle,
    };
  }

  if (slot.phase === 'SUBMITTING') {
    return reconcileSubmittingSlot(
      deps,
      input.state,
      slot,
      input.currentWorkerEpoch,
      input.leaseHandle,
      input.signal,
    );
  }

  // Remote-active or remote-succeeded phases require matching Worker epoch.
  if (!slot.workerEpoch || slot.workerEpoch !== input.currentWorkerEpoch) {
    return markOutcomeUnknown(
      deps,
      input.state,
      slot,
      'WORKER_EPOCH_MISMATCH',
      `Worker epoch changed while slot ${slot.slotId} was in ${slot.phase}.`,
      input.leaseHandle,
    );
  }

  if (slot.phase === 'REMOTE_SUCCEEDED') {
    const persisted = await persistSlotOutput(deps, input.state, slot.slotId, input.signal);
    return { ...persisted, leaseHandle: input.leaseHandle };
  }

  // ACCEPTED or RUNNING: resume bounded polling; if receipt expired and Worker returns 404, mark OUTCOME_UNKNOWN.
  return pollAndPersistSlot(deps, {
    state: input.state,
    slotId: slot.slotId,
    leaseHandle: input.leaseHandle,
    signal: input.signal,
  });
}
