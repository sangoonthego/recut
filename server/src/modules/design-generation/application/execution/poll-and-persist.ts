import {
  transitionSlot,
  type PersistedRemoteOutput,
  type SlotExecutionRecord,
} from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  replaceSlotRecord,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import type { WorkerJobStatus, WorkerOutputMeta } from '../ports/design-worker';
import type { ExecutionLeaseHandle, WorkerExecutionLease } from '../ports/execution-lease';
import { persistSlotOutput, type PersistOutputDeps } from './persist-output';
import { inspectPortError, toPersistedFailure } from './worker-error-view';

export const DEFAULT_POLL_INTERVAL_MS = 2_000;
export const DEFAULT_MAX_POLL_DURATION_MS = 10 * 60 * 1000;
export const DEFAULT_MAX_CONSECUTIVE_POLL_ERRORS = 5;
export const DEFAULT_LEASE_TTL_MS = 60_000;

export interface PollAndPersistDeps extends PersistOutputDeps {
  readonly lease: WorkerExecutionLease;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly pollIntervalMs?: number;
  readonly maxPollDurationMs?: number;
  readonly maxConsecutivePollErrors?: number;
  readonly leaseTtlMs?: number;
}

export interface PollAndPersistContext {
  readonly state: PersistedCampaignJobState;
  readonly slotId: string;
  readonly leaseHandle: ExecutionLeaseHandle;
  readonly signal?: AbortSignal;
}

export interface PollAndPersistResult {
  readonly state: PersistedCampaignJobState;
  readonly slot: SlotExecutionRecord;
  readonly leaseHandle: ExecutionLeaseHandle;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function findSlotOrThrow(state: PersistedCampaignJobState, slotId: string): SlotExecutionRecord {
  const slot = state.slots.find(item => item.slotId === slotId);
  if (!slot) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Slot ${slotId} not found in campaign state.`);
  }
  return slot;
}

function toPersistedOutput(output: WorkerOutputMeta): PersistedRemoteOutput {
  return Object.freeze({
    id: output.id,
    mime: output.mime,
    sizeBytes: output.sizeBytes,
    sha256: output.sha256,
    width: output.width,
    height: output.height,
    downloadExpiresAt: output.downloadExpiresAt,
    inferenceMs: output.inferenceMs,
  });
}

async function saveSlot(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  nowIso: string,
): Promise<PersistedCampaignJobState> {
  return deps.repository.saveState(replaceSlotRecord(state, slot, nowIso), state.stateVersion);
}

async function renewLeaseOrThrow(
  lease: WorkerExecutionLease,
  handle: ExecutionLeaseHandle,
  ttlMs: number,
): Promise<ExecutionLeaseHandle> {
  const renewed = await lease.renew(handle, ttlMs);
  if (!renewed) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_LEASE_LOST',
      'Worker execution lease expired or was lost during campaign execution.',
      true,
    );
  }
  return renewed;
}

export async function applyWorkerStatus(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  status: WorkerJobStatus,
  signal?: AbortSignal,
): Promise<{ readonly state: PersistedCampaignJobState; readonly slot: SlotExecutionRecord; readonly done: boolean }> {
  const now = deps.now ?? (() => new Date());
  if (status.state === 'QUEUED') {
    if (slot.phase === 'SUBMITTING') {
      const nextSlot = transitionSlot(slot, 'ACCEPTED', { receipt: status.receipt }, now().toISOString());
      return { state: await saveSlot(deps, state, nextSlot, now().toISOString()), slot: nextSlot, done: false };
    }
    return { state, slot, done: false };
  }
  if (status.state === 'RUNNING') {
    if (slot.phase !== 'RUNNING') {
      const nextSlot = transitionSlot(slot, 'RUNNING', { receipt: status.receipt }, now().toISOString());
      return { state: await saveSlot(deps, state, nextSlot, now().toISOString()), slot: nextSlot, done: false };
    }
    return { state, slot, done: false };
  }
  if (status.state === 'CANCELLED') {
    const nextSlot = transitionSlot(slot, 'CANCELLED', { receipt: status.receipt }, now().toISOString());
    return { state: await saveSlot(deps, state, nextSlot, now().toISOString()), slot: nextSlot, done: true };
  }
  if (status.state === 'FAILED') {
    const nextSlot = transitionSlot(
      slot,
      'FAILED',
      {
        receipt: status.receipt,
        failure: {
          code: status.error.code,
          category: 'REMOTE_EXECUTION_FAILURE',
          retryable: status.error.retryable,
          message: `Remote Worker failed with ${status.error.code}.`,
          observedAt: now().toISOString(),
        },
      },
      now().toISOString(),
    );
    return { state: await saveSlot(deps, state, nextSlot, now().toISOString()), slot: nextSlot, done: true };
  }

  if (status.state !== 'SUCCEEDED') {
    return { state, slot, done: false };
  }

  const succeededSlot = transitionSlot(
    slot,
    'REMOTE_SUCCEEDED',
    { receipt: status.receipt, remoteOutput: toPersistedOutput(status.output) },
    now().toISOString(),
  );
  const saved = await saveSlot(deps, state, succeededSlot, now().toISOString());
  const persisted = await persistSlotOutput(deps, saved, slot.slotId, signal);
  return { ...persisted, done: true };
}

async function tryCancelQueuedAttempt(
  deps: PollAndPersistDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  signal?: AbortSignal,
): Promise<{ readonly state: PersistedCampaignJobState; readonly slot: SlotExecutionRecord; readonly done: boolean }> {
  const now = deps.now ?? (() => new Date());
  try {
    const cancelStatus = await deps.worker.cancelJob(
      { attemptId: slot.attemptId!, workerEpoch: slot.workerEpoch!, expectedReceipt: slot.receipt },
      { signal },
    );
    return await applyWorkerStatus(deps, state, slot, cancelStatus, signal);
  } catch (cancelErr) {
    const inspected = inspectPortError(cancelErr);
    if (inspected.category === 'WORKER_EPOCH_MISMATCH') {
      const unknown = transitionSlot(slot, 'OUTCOME_UNKNOWN', { failure: toPersistedFailure(cancelErr, now().toISOString()) }, now().toISOString());
      return { state: await saveSlot(deps, state, unknown, now().toISOString()), slot: unknown, done: true };
    }
    // WORKER_NOT_CANCELLABLE (already running on GPU) or transient error: keep polling honest remote state.
    return { state, slot, done: false };
  }
}

/**
 * Polls an accepted/running attempt until terminal Worker state, then retrieves and commits the artifact.
 * Never treats transient polling network failures (even if classified as NETWORK_FAILURE_BEFORE_SUBMISSION)
 * as non-execution or definitive failure; preserves ACCEPTED/RUNNING and escalates to OUTCOME_UNKNOWN if exhausted.
 */
export async function pollAndPersistSlot(
  deps: PollAndPersistDeps,
  ctx: PollAndPersistContext,
): Promise<PollAndPersistResult> {
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? defaultSleep;
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const maxPollDurationMs = deps.maxPollDurationMs ?? DEFAULT_MAX_POLL_DURATION_MS;
  const maxConsecutiveErrors = deps.maxConsecutivePollErrors ?? DEFAULT_MAX_CONSECUTIVE_POLL_ERRORS;
  const leaseTtlMs = deps.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;

  let state = ctx.state;
  let slot = findSlotOrThrow(state, ctx.slotId);
  let leaseHandle = ctx.leaseHandle;

  if (slot.phase === 'REMOTE_SUCCEEDED' || slot.phase === 'ARTIFACT_STORED' || slot.phase === 'ARTIFACT_RECORDED') {
    const persisted = await persistSlotOutput(deps, state, slot.slotId, ctx.signal);
    return { ...persisted, leaseHandle };
  }

  if (!slot.attemptId || !slot.workerEpoch) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Slot ${ctx.slotId} missing attemptId or workerEpoch.`);
  }

  const attemptId = slot.attemptId;
  const workerEpoch = slot.workerEpoch;
  const startedAtMs = now().getTime();
  let consecutivePollErrors = 0;

  while (true) {
    leaseHandle = await renewLeaseOrThrow(deps.lease, leaseHandle, leaseTtlMs);

    const latest = await deps.repository.findJobById(state.jobId);
    if (latest && latest.stateVersion > state.stateVersion) {
      state = latest;
      slot = findSlotOrThrow(state, ctx.slotId);
    }

    if (state.cancelRequested && slot.phase === 'ACCEPTED' && state.snapshot.cancellationMode !== 'NONE') {
      const cancelResult = await tryCancelQueuedAttempt(deps, state, slot, ctx.signal);
      state = cancelResult.state;
      slot = cancelResult.slot;
      if (cancelResult.done) return { state, slot, leaseHandle };
    }

    try {
      const status = await deps.worker.getJob(
        { attemptId, workerEpoch, expectedReceipt: slot.receipt },
        { signal: ctx.signal },
      );
      consecutivePollErrors = 0;
      const applied = await applyWorkerStatus(deps, state, slot, status, ctx.signal);
      state = applied.state;
      slot = applied.slot;
      if (applied.done) return { state, slot, leaseHandle };
    } catch (error) {
      const inspected = inspectPortError(error);
      consecutivePollErrors++;
      if (inspected.category === 'WORKER_EPOCH_MISMATCH' || consecutivePollErrors >= maxConsecutiveErrors) {
        slot = transitionSlot(slot, 'OUTCOME_UNKNOWN', { failure: toPersistedFailure(error, now().toISOString()) }, now().toISOString());
        state = await saveSlot(deps, state, slot, now().toISOString());
        return { state, slot, leaseHandle };
      }
    }

    if (now().getTime() - startedAtMs >= maxPollDurationMs) {
      slot = transitionSlot(
        slot,
        'OUTCOME_UNKNOWN',
        {
          failure: {
            code: 'WORKER_POLL_TIMEOUT',
            category: 'AMBIGUOUS_SUBMISSION',
            retryable: true,
            message: 'Polling budget exhausted while remote Worker attempt remained non-terminal.',
            observedAt: now().toISOString(),
          },
        },
        now().toISOString(),
      );
      state = await saveSlot(deps, state, slot, now().toISOString());
      return { state, slot, leaseHandle };
    }

    await sleep(pollIntervalMs);
  }
}
