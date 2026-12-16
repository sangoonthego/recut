import {
  TERMINAL_ASSET_PHASES,
  transitionSlot,
} from '../../domain/campaign/asset-state';
import {
  computeCampaignProgress,
  hasUnresolvedWorkerAttempt,
  resolveFinalCampaignOutcome,
} from '../../domain/campaign/campaign-progress';
import {
  replaceSlotRecord,
  updateCampaignState,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import { DEFAULT_LEASE_TTL_MS, type PollAndPersistDeps } from '../execution/poll-and-persist';
import { reconcileSlotAttempt } from './reconcile-attempt';

export interface RecoverCampaignsDeps extends PollAndPersistDeps {
  readonly holderId: string;
}

export interface RecoverCampaignsSummary {
  readonly inspected: number;
  readonly reconciledJobIds: readonly string[];
  readonly suspendedJobIds: readonly string[];
  readonly leaseAcquired: boolean;
  readonly workerReachable: boolean;
}

/**
 * Startup/restart reconciliation for interrupted RUNNING Design Generation campaign jobs.
 * Reconciles every in-flight or post-FS slot using persisted attemptId, workerEpoch, and receipts.
 * Suspends the campaign cleanly whenever an attempt resolves to OUTCOME_UNKNOWN.
 */
export async function recoverInterruptedCampaigns(
  deps: RecoverCampaignsDeps,
  signal?: AbortSignal,
): Promise<RecoverCampaignsSummary> {
  const now = deps.now ?? (() => new Date());
  const leaseTtlMs = deps.leaseTtlMs ?? DEFAULT_LEASE_TTL_MS;
  const interrupted = await deps.repository.listInterruptedRunningJobs();
  if (interrupted.length === 0) {
    return {
      inspected: 0,
      reconciledJobIds: [],
      suspendedJobIds: [],
      leaseAcquired: false,
      workerReachable: true,
    };
  }

  let leaseHandle = await deps.lease.acquire(deps.holderId, leaseTtlMs);
  if (!leaseHandle) {
    return {
      inspected: interrupted.length,
      reconciledJobIds: [],
      suspendedJobIds: [],
      leaseAcquired: false,
      workerReachable: true,
    };
  }

  const reconciledJobIds: string[] = [];
  const suspendedJobIds: string[] = [];

  try {
    let workerEpoch: string | undefined;
    try {
      const health = await deps.worker.health({ signal });
      workerEpoch = health.workerEpoch;
    } catch {
      workerEpoch = undefined;
    }

    for (const initialState of interrupted) {
      let state: PersistedCampaignJobState = initialState;

      for (const slot of state.slots) {
        if (TERMINAL_ASSET_PHASES.has(slot.phase) || slot.phase === 'PENDING') continue;

        // Post-FS crash states can be recovered even when the remote Worker is currently offline.
        const isLocalOnly = slot.phase === 'ARTIFACT_STORED' || slot.phase === 'ARTIFACT_RECORDED';
        if (!isLocalOnly && workerEpoch === undefined) {
          continue;
        }

        const reconciled = await reconcileSlotAttempt(deps, {
          state,
          slotId: slot.slotId,
          currentWorkerEpoch: workerEpoch ?? slot.workerEpoch ?? 'offline',
          leaseHandle,
          signal,
        });
        state = reconciled.state;
        leaseHandle = reconciled.leaseHandle;
      }

      if (hasUnresolvedWorkerAttempt(state.slots)) {
        const finalResolution = resolveFinalCampaignOutcome(state);
        const suspended = updateCampaignState(
          state,
          {
            dbStatus: finalResolution.dbStatus,
            outcome: finalResolution.outcome,
            errorCode: finalResolution.errorCode,
            errorMessage: finalResolution.errorMessage,
          },
          now().toISOString(),
        );
        await deps.repository.saveState(suspended, state.stateVersion);
        suspendedJobIds.push(state.jobId);
        continue;
      }

      // If cancel was requested, mark any remaining PENDING slots CANCELLED.
      if (state.cancelRequested) {
        for (const slot of state.slots) {
          if (slot.phase === 'PENDING') {
            const cancelled = transitionSlot(slot, 'CANCELLED', {}, now().toISOString());
            state = await deps.repository.saveState(
              replaceSlotRecord(state, cancelled, now().toISOString()),
              state.stateVersion,
            );
          }
        }
      }

      const progress = computeCampaignProgress(state.slots);
      if (progress.allTerminal) {
        const finalResolution = resolveFinalCampaignOutcome(state);
        const finalized = updateCampaignState(
          state,
          {
            dbStatus: finalResolution.dbStatus,
            outcome: finalResolution.outcome,
            completedAt: now().toISOString(),
            errorCode: finalResolution.errorCode,
            errorMessage: finalResolution.errorMessage,
          },
          now().toISOString(),
        );
        await deps.repository.saveState(finalized, state.stateVersion);
      }

      reconciledJobIds.push(state.jobId);
    }

    return {
      inspected: interrupted.length,
      reconciledJobIds,
      suspendedJobIds,
      leaseAcquired: true,
      workerReachable: workerEpoch !== undefined,
    };
  } finally {
    await deps.lease.release(leaseHandle);
  }
}
