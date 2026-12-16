import {
  computeCampaignProgress,
  hasUnresolvedWorkerAttempt,
  resolveFinalCampaignOutcome,
} from '../../domain/campaign/campaign-progress';
import {
  isTerminalCampaignStatus,
  updateCampaignState,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import type { WorkerCapabilities, WorkerProfileCapabilities } from '../ports/design-worker';
import type { ExecutionLeaseHandle } from '../ports/execution-lease';
import { executeAssetSlot } from '../execution/execute-asset';
import {
  DEFAULT_LEASE_TTL_MS,
  type PollAndPersistDeps,
} from '../execution/poll-and-persist';
import type { StageAndSubmitDeps } from '../execution/stage-and-submit';
import { reconcileSlotAttempt } from '../recovery/reconcile-attempt';

export interface ExecuteCampaignDeps extends StageAndSubmitDeps, PollAndPersistDeps {
  readonly holderId: string;
}

export type ExecuteNextOutcome =
  | { readonly kind: 'IDLE' }
  | { readonly kind: 'LEASE_BUSY' }
  | { readonly kind: 'SUSPENDED_ACTIVE_ATTEMPT' }
  | { readonly kind: 'PROCESSED'; readonly state: PersistedCampaignJobState };

function verifyCompatibleWorkerProfile(
  capabilities: WorkerCapabilities,
  state: PersistedCampaignJobState,
): WorkerProfileCapabilities {
  if (!capabilities.ready) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_WORKER_UNAVAILABLE',
      'Remote Design Worker reported ready=false.',
      true,
    );
  }
  const profile = capabilities.profiles.find(item => item.id === state.snapshot.modelProfileId);
  if (
    !profile
    || profile.modelDigest !== state.snapshot.modelDigest
    || profile.workflowDigest !== state.snapshot.workflowDigest
    || profile.runtimeRevision !== state.snapshot.runtimeRevision
  ) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_WORKER_UNAVAILABLE',
      'Remote Design Worker profile or pinned model/workflow digest does not match campaign snapshot.',
      false,
    );
  }
  return profile;
}

async function runCampaignSlots(
  deps: ExecuteCampaignDeps,
  initialState: PersistedCampaignJobState,
  initialLease: ExecutionLeaseHandle,
  signal?: AbortSignal,
): Promise<PersistedCampaignJobState> {
  const now = deps.now ?? (() => new Date());
  const leaseTtlMs = deps.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
  let state = initialState;
  let leaseHandle = initialLease;

  let capabilities: WorkerCapabilities;
  let profile: WorkerProfileCapabilities;
  try {
    capabilities = await deps.worker.capabilities({ signal });
    profile = verifyCompatibleWorkerProfile(capabilities, state);
  } catch (error) {
    const retryable = error instanceof DesignCampaignError ? error.retryable : true;
    const code = error instanceof DesignCampaignError ? error.code : 'DESIGN_CAMPAIGN_WORKER_UNAVAILABLE';
    const message = error instanceof Error ? error.message.slice(0, 240) : 'Worker capability check failed.';
    const failed = updateCampaignState(
      state,
      {
        dbStatus: retryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
        outcome: 'FAILED',
        completedAt: now().toISOString(),
        errorCode: code,
        errorMessage: message,
      },
      now().toISOString(),
    );
    return deps.repository.saveState(failed, state.stateVersion);
  }
  const workerEpoch = capabilities.workerEpoch;

  if (state.workerEpoch !== workerEpoch) {
    state = await deps.repository.saveState(
      updateCampaignState(state, { workerEpoch, outcome: state.cancelRequested ? 'CANCEL_PENDING' : 'RUNNING' }, now().toISOString()),
      state.stateVersion,
    );
  }

  for (const initialSlot of state.slots) {
    const refreshed = await deps.repository.findJobById(state.jobId);
    if (refreshed && refreshed.stateVersion > state.stateVersion) {
      state = refreshed;
    }

    const renewed = await deps.lease.renew(leaseHandle, leaseTtlMs);
    if (!renewed) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_LEASE_LOST',
        'Worker execution lease was lost between campaign slots.',
        true,
      );
    }
    leaseHandle = renewed;

    const result = await executeAssetSlot(
      {
        ...deps,
        reconcileSlot: reconcileInput => reconcileSlotAttempt(deps, reconcileInput),
      },
      {
        state,
        slotId: initialSlot.slotId,
        workerEpoch,
        profile,
        leaseHandle,
        signal,
      },
    );
    state = result.state;
    leaseHandle = result.leaseHandle;

    // Never dispatch another GPU slot while any earlier attempt ended with an unresolved Worker outcome.
    if (hasUnresolvedWorkerAttempt(state.slots)) {
      break;
    }
  }

  const finalResolution = resolveFinalCampaignOutcome(state);
  const progress = computeCampaignProgress(state.slots);
  const finalized = updateCampaignState(
    state,
    {
      dbStatus: finalResolution.dbStatus,
      outcome: finalResolution.outcome,
      completedAt: progress.allTerminal ? now().toISOString() : undefined,
      errorCode: finalResolution.errorCode,
      errorMessage: finalResolution.errorMessage,
    },
    now().toISOString(),
  );
  return deps.repository.saveState(finalized, state.stateVersion);
}

/**
 * Executes a specific already-claimed RUNNING campaign job sequentially under an exclusive
 * Worker execution lease (`maxConcurrency = 1`), persisting progress after every asset.
 */
export async function executeClaimedCampaignJob(
  deps: ExecuteCampaignDeps,
  jobId: string,
  signal?: AbortSignal,
): Promise<ExecuteNextOutcome> {
  const leaseTtlMs = deps.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
  const leaseHandle = await deps.lease.acquire(deps.holderId, leaseTtlMs);
  if (!leaseHandle) {
    return { kind: 'LEASE_BUSY' };
  }

  try {
    if (await deps.repository.hasAnyActiveRemoteAttempt(jobId)) {
      return { kind: 'SUSPENDED_ACTIVE_ATTEMPT' };
    }
    const state = await deps.repository.findJobById(jobId);
    if (!state || isTerminalCampaignStatus(state.dbStatus)) {
      return { kind: 'IDLE' };
    }
    const finished = await runCampaignSlots(deps, state, leaseHandle, signal);
    return { kind: 'PROCESSED', state: finished };
  } finally {
    await deps.lease.release(leaseHandle);
  }
}

/**
 * Claims and executes the next QUEUED Design Generation campaign sequentially under an exclusive
 * Worker execution lease (`maxConcurrency = 1`). Never dispatches while another campaign holds
 * an active or unresolved remote attempt.
 */
export async function executeNextCampaignJob(
  deps: ExecuteCampaignDeps,
  signal?: AbortSignal,
): Promise<ExecuteNextOutcome> {
  const now = deps.now ?? (() => new Date());
  const leaseTtlMs = deps.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
  const leaseHandle = await deps.lease.acquire(deps.holderId, leaseTtlMs);
  if (!leaseHandle) {
    return { kind: 'LEASE_BUSY' };
  }

  try {
    if (await deps.repository.hasAnyActiveRemoteAttempt()) {
      return { kind: 'SUSPENDED_ACTIVE_ATTEMPT' };
    }
    const claimed = await deps.repository.claimNextQueuedJob(now().toISOString());
    if (!claimed) {
      return { kind: 'IDLE' };
    }
    const finished = await runCampaignSlots(deps, claimed, leaseHandle, signal);
    return { kind: 'PROCESSED', state: finished };
  } finally {
    await deps.lease.release(leaseHandle);
  }
}

/**
 * Dispatcher-compatible actor (`DispatchActor` in `server/src/infrastructure/queue/dispatcher.ts`)
 * ready for S7.4C bootstrap wiring without activating routes or global workers during S7.4B.
 */
export function createDesignCampaignDispatchActor(
  deps: ExecuteCampaignDeps,
  signal?: AbortSignal,
): { handle(): Promise<void> } {
  return {
    async handle(): Promise<void> {
      await executeNextCampaignJob(deps, signal);
    },
  };
}
