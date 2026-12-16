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
import type { WorkerProfileCapabilities } from '../ports/design-worker';
import type { ExecutionLeaseHandle } from '../ports/execution-lease';
import {
  pollAndPersistSlot,
  type PollAndPersistDeps,
} from './poll-and-persist';
import {
  stageAndSubmitSlot,
  type StageAndSubmitDeps,
} from './stage-and-submit';

export interface ExecuteAssetDeps extends StageAndSubmitDeps, PollAndPersistDeps {
  readonly reconcileSlot: (input: {
    readonly state: PersistedCampaignJobState;
    readonly slotId: string;
    readonly currentWorkerEpoch: string;
    readonly leaseHandle: ExecutionLeaseHandle;
    readonly signal?: AbortSignal;
  }) => Promise<{
    readonly state: PersistedCampaignJobState;
    readonly slot: SlotExecutionRecord;
    readonly leaseHandle: ExecutionLeaseHandle;
  }>;
}

export interface ExecuteAssetInput {
  readonly state: PersistedCampaignJobState;
  readonly slotId: string;
  readonly workerEpoch: string;
  readonly profile: WorkerProfileCapabilities;
  readonly leaseHandle: ExecutionLeaseHandle;
  readonly signal?: AbortSignal;
}

export interface ExecuteAssetResult {
  readonly state: PersistedCampaignJobState;
  readonly slot: SlotExecutionRecord;
  readonly leaseHandle: ExecutionLeaseHandle;
}

/**
 * Coordinates execution for a single campaign asset slot:
 * - Skips already-terminal slots.
 * - Cancels PENDING slots immediately if campaign cancellation was requested.
 * - Runs normal stage -> persist request -> submit -> poll -> download -> commit for PENDING slots.
 * - Routes interrupted or ambiguous slots through phase-aware reconciliation without duplicate attempts.
 */
export async function executeAssetSlot(
  deps: ExecuteAssetDeps,
  input: ExecuteAssetInput,
): Promise<ExecuteAssetResult> {
  const now = deps.now ?? (() => new Date());
  let state = input.state;
  const initialSlot = state.slots.find(item => item.slotId === input.slotId);
  if (!initialSlot) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Slot ${input.slotId} not found.`);
  }

  if (TERMINAL_ASSET_PHASES.has(initialSlot.phase)) {
    return { state, slot: initialSlot, leaseHandle: input.leaseHandle };
  }

  if (initialSlot.phase === 'PENDING') {
    if (state.cancelRequested) {
      const cancelled = transitionSlot(initialSlot, 'CANCELLED', {}, now().toISOString());
      const next = replaceSlotRecord(state, cancelled, now().toISOString());
      state = await deps.repository.saveState(next, state.stateVersion);
      return { state, slot: cancelled, leaseHandle: input.leaseHandle };
    }

    const submitted = await stageAndSubmitSlot(deps, {
      state,
      slotId: input.slotId,
      workerEpoch: input.workerEpoch,
      profile: input.profile,
      signal: input.signal,
    });

    if (submitted.outcome === 'FAILED') {
      return { state: submitted.state, slot: submitted.slot, leaseHandle: input.leaseHandle };
    }

    if (submitted.outcome === 'AMBIGUOUS') {
      return deps.reconcileSlot({
        state: submitted.state,
        slotId: input.slotId,
        currentWorkerEpoch: input.workerEpoch,
        leaseHandle: input.leaseHandle,
        signal: input.signal,
      });
    }

    return pollAndPersistSlot(deps, {
      state: submitted.state,
      slotId: input.slotId,
      leaseHandle: input.leaseHandle,
      signal: input.signal,
    });
  }

  return deps.reconcileSlot({
    state,
    slotId: input.slotId,
    currentWorkerEpoch: input.workerEpoch,
    leaseHandle: input.leaseHandle,
    signal: input.signal,
  });
}
