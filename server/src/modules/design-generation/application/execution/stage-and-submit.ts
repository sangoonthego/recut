import { randomUUID } from 'node:crypto';
import {
  transitionSlot,
  type PersistedAttemptReceipt,
  type PersistedStagedRef,
  type SlotExecutionRecord,
} from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  replaceSlotRecord,
  type PersistedCampaignJobState,
  type SnapshotDerivativeRef,
} from '../../domain/campaign/campaign-state';
import type { AiPreparationPort } from '../ports/ai-preparation';
import type { DesignArtifactStore } from '../ports/artifact-store';
import type { CampaignJobRepository } from '../ports/campaign-repository';
import type {
  DesignWorker,
  WorkerJobRequest,
  WorkerProfileCapabilities,
  WorkerReceipt,
  WorkerStagedReference,
} from '../ports/design-worker';
import { inspectPortError, toPersistedFailure } from './worker-error-view';

export const DEFAULT_JOB_DEADLINE_MS = 10 * 60 * 1000;

export interface StageAndSubmitDeps {
  readonly repository: CampaignJobRepository;
  readonly artifactStore: DesignArtifactStore;
  readonly aiPreparation: AiPreparationPort;
  readonly worker: DesignWorker;
  readonly now?: () => Date;
  readonly newAttemptId?: () => string;
  readonly jobDeadlineMs?: number;
}

export interface StageAndSubmitContext {
  readonly state: PersistedCampaignJobState;
  readonly slotId: string;
  readonly workerEpoch: string;
  readonly profile: WorkerProfileCapabilities;
  readonly signal?: AbortSignal;
}

export interface StageAndSubmitResult {
  readonly state: PersistedCampaignJobState;
  readonly slot: SlotExecutionRecord;
  readonly outcome: 'ACCEPTED' | 'AMBIGUOUS' | 'FAILED';
}

function defaultAttemptId(): string {
  return `att_${randomUUID().replace(/-/g, '')}`;
}

function findSlotOrThrow(state: PersistedCampaignJobState, slotId: string): SlotExecutionRecord {
  const slot = state.slots.find(item => item.slotId === slotId);
  if (!slot) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Slot ${slotId} not found in campaign state.`);
  }
  return slot;
}

function resolveDerivativeRef(
  derivatives: readonly SnapshotDerivativeRef[],
  mediaId: string,
): SnapshotDerivativeRef {
  const found = derivatives.find(item => item.mediaId === mediaId);
  if (!found) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
      `Snapshot derivative missing for mediaId ${mediaId}.`,
    );
  }
  return found;
}

export function toPersistedReceipt(receipt: WorkerReceipt): PersistedAttemptReceipt {
  return Object.freeze({
    protocol: receipt.protocol,
    attemptId: receipt.attemptId,
    specDigest: receipt.specDigest,
    requestDigest: receipt.requestDigest,
    workerEpoch: receipt.workerEpoch,
    remoteId: receipt.remoteId,
    acceptedAt: receipt.acceptedAt,
    receiptExpiresAt: receipt.receiptExpiresAt,
  });
}

async function persistSlotTransition(
  repository: CampaignJobRepository,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  nowIso: string,
  extra?: Parameters<typeof replaceSlotRecord>[3],
): Promise<PersistedCampaignJobState> {
  const next = replaceSlotRecord(state, slot, nowIso, extra);
  return repository.saveState(next, state.stateVersion);
}

async function stageSlotReferences(
  deps: StageAndSubmitDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  attemptId: string,
  workerEpoch: string,
  profile: WorkerProfileCapabilities,
  signal?: AbortSignal,
): Promise<readonly PersistedStagedRef[]> {
  const staged: PersistedStagedRef[] = [];
  for (let index = 0; index < slot.spec.bindingMediaIds.length; index++) {
    const mediaId = slot.spec.bindingMediaIds[index]!;
    const derivative = resolveDerivativeRef(state.snapshot.derivatives, mediaId);
    const bytes = await deps.artifactStore.get(derivative.storageKey, {
      expectedSha256: derivative.sha256,
      expectedSizeBytes: derivative.sizeBytes,
    });
    const refSlot = (index + 1) as 1 | 2;
    const stageReceipt = await deps.worker.stageReference(
      {
        attemptId,
        workerEpoch,
        slot: refSlot,
        bytes,
        mime: derivative.mime,
        sha256: derivative.sha256,
        profile,
      },
      { signal },
    );
    staged.push({
      slot: stageReceipt.staged.slot,
      stageId: stageReceipt.staged.stageId,
      sha256: stageReceipt.staged.sha256,
      sizeBytes: stageReceipt.staged.sizeBytes,
      mime: stageReceipt.staged.mime,
      stageExpiresAt: stageReceipt.stageExpiresAt,
    });
  }
  return Object.freeze(staged);
}

/**
 * Allocates a unique attemptId, stages derivatives, persists the exact canonical request BEFORE
 * `PUT /worker/v1/jobs/{attemptId}`, submits once, and records the WorkerReceipt immediately on 202.
 * Never allocates a second attemptId on ambiguous submission failure.
 */
export async function stageAndSubmitSlot(
  deps: StageAndSubmitDeps,
  ctx: StageAndSubmitContext,
): Promise<StageAndSubmitResult> {
  const now = deps.now ?? (() => new Date());
  const attemptId = (deps.newAttemptId ?? defaultAttemptId)();
  const deadlineMs = deps.jobDeadlineMs ?? DEFAULT_JOB_DEADLINE_MS;

  let state = ctx.state;
  let slot = findSlotOrThrow(state, ctx.slotId);

  // 1. Persist durable attemptId + workerEpoch BEFORE any remote staging or submission.
  slot = transitionSlot(slot, 'ATTEMPT_ALLOCATED', { attemptId, workerEpoch: ctx.workerEpoch }, now().toISOString());
  state = await persistSlotTransition(deps.repository, state, slot, now().toISOString(), { workerEpoch: ctx.workerEpoch });

  // 2. Stage server-owned normalized derivatives for this attempt.
  let stagedRefs: readonly PersistedStagedRef[];
  try {
    stagedRefs = await stageSlotReferences(deps, state, slot, attemptId, ctx.workerEpoch, ctx.profile, ctx.signal);
  } catch (error) {
    slot = transitionSlot(slot, 'FAILED', { failure: toPersistedFailure(error, now().toISOString()) }, now().toISOString());
    state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());
    return { state, slot, outcome: 'FAILED' };
  }

  slot = transitionSlot(slot, 'STAGING', { stagedReferences: stagedRefs }, now().toISOString());
  state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());

  // 3. Build canonical WorkerJobRequest and persist it BEFORE submitting PUT /jobs/{attemptId}.
  const deadlineAt = new Date(now().getTime() + deadlineMs).toISOString();
  const workerStagedRefs: WorkerStagedReference[] = stagedRefs.map(ref => ({
    slot: ref.slot,
    stageId: ref.stageId,
    sha256: ref.sha256,
    sizeBytes: ref.sizeBytes,
    mime: ref.mime,
  }));

  let canonicalRequest: WorkerJobRequest;
  try {
    canonicalRequest = deps.aiPreparation.buildWorkerRequest({
      specPayload: slot.spec.specPayload,
      stagedReferences: workerStagedRefs,
      profile: ctx.profile,
      attemptId,
      workerEpoch: ctx.workerEpoch,
      deadlineAt,
    });
  } catch (error) {
    slot = transitionSlot(slot, 'FAILED', { failure: toPersistedFailure(error, now().toISOString()) }, now().toISOString());
    state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());
    return { state, slot, outcome: 'FAILED' };
  }

  slot = transitionSlot(
    slot,
    'REQUEST_PERSISTED',
    {
      requestDigest: canonicalRequest.requestDigest,
      canonicalRequest: canonicalRequest as unknown as Readonly<Record<string, unknown>>,
      deadlineAt,
    },
    now().toISOString(),
  );
  state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());

  // 4. Mark SUBMITTING durably before transmitting PUT /jobs/{attemptId}.
  slot = transitionSlot(slot, 'SUBMITTING', {}, now().toISOString());
  state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());

  // 5. Submit once and classify outcomes strictly.
  try {
    const receipt = await deps.worker.submitJob(
      { request: canonicalRequest, workerEpoch: ctx.workerEpoch },
      { signal: ctx.signal },
    );
    slot = transitionSlot(slot, 'ACCEPTED', { receipt: toPersistedReceipt(receipt) }, now().toISOString());
    state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());
    return { state, slot, outcome: 'ACCEPTED' };
  } catch (error) {
    const inspected = inspectPortError(error);
    if (inspected.category === 'DEFINITIVE_REJECTION') {
      slot = transitionSlot(slot, 'FAILED', { failure: toPersistedFailure(error, now().toISOString()) }, now().toISOString());
      state = await persistSlotTransition(deps.repository, state, slot, now().toISOString());
      return { state, slot, outcome: 'FAILED' };
    }
    // Keep slot in SUBMITTING for safe reconciliation (never assume non-execution or re-allocate attemptId).
    return { state, slot, outcome: 'AMBIGUOUS' };
  }
}
