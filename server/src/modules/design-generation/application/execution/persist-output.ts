import { randomUUID } from 'node:crypto';
import {
  transitionSlot,
  type SlotExecutionRecord,
} from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  replaceSlotRecord,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import { buildGeneratedAssetStorageKey } from '../../domain/media';
import type { DesignArtifactRepository } from '../ports/artifact-repository';
import type { DesignArtifactStore } from '../ports/artifact-store';
import type { CampaignJobRepository } from '../ports/campaign-repository';
import type { DesignWorker } from '../ports/design-worker';
import { inspectPortError, isArtifactAlreadyExistsError, toPersistedFailure } from './worker-error-view';

export interface PersistOutputDeps {
  readonly repository: CampaignJobRepository;
  readonly artifactStore: DesignArtifactStore;
  readonly artifactRepository: DesignArtifactRepository;
  readonly worker: DesignWorker;
  readonly now?: () => Date;
  readonly newArtifactId?: () => string;
}

async function saveSlot(
  repository: CampaignJobRepository,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  nowIso: string,
): Promise<PersistedCampaignJobState> {
  const next = replaceSlotRecord(state, slot, nowIso);
  return repository.saveState(next, state.stateVersion);
}

async function downloadAndStoreArtifact(
  deps: PersistOutputDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
  signal?: AbortSignal,
): Promise<{ readonly state: PersistedCampaignJobState; readonly slot: SlotExecutionRecord }> {
  const now = deps.now ?? (() => new Date());
  if (!slot.attemptId || !slot.workerEpoch || !slot.remoteOutput) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Slot ${slot.slotId} missing remoteOutput metadata.`);
  }
  const expiresMs = Date.parse(slot.remoteOutput.downloadExpiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now().getTime()) {
    const expired = transitionSlot(
      slot,
      'FAILED',
      {
        failure: {
          code: 'WORKER_OUTPUT_EXPIRED',
          category: 'OUTPUT_UNAVAILABLE',
          retryable: false,
          message: 'Remote Worker output download window expired before retrieval.',
          observedAt: now().toISOString(),
        },
      },
      now().toISOString(),
    );
    return { state: await saveSlot(deps.repository, state, expired, now().toISOString()), slot: expired };
  }

  const artifactId = slot.artifactId ?? (deps.newArtifactId ?? randomUUID)();
  const expectedStorageKey = buildGeneratedAssetStorageKey(state.campaignId, state.generationId, artifactId);

  try {
    const verified = await deps.worker.retrieveOutput(
      {
        attemptId: slot.attemptId,
        workerEpoch: slot.workerEpoch,
        output: slot.remoteOutput,
        expectedWidth: slot.spec.width,
        expectedHeight: slot.spec.height,
        maxOutputBytes: state.snapshot.maxOutputBytes,
      },
      { signal },
    );

    let storageKey = expectedStorageKey;
    try {
      const stored = await deps.artifactStore.putGeneratedAsset({
        campaignId: state.campaignId,
        generationId: state.generationId,
        artifactId,
        bytes: verified.bytes,
        expectation: {
          expectedSha256: verified.sha256,
          expectedWidth: slot.spec.width,
          expectedHeight: slot.spec.height,
          maxOutputBytes: state.snapshot.maxOutputBytes,
        },
      });
      storageKey = stored.storageKey;
    } catch (storeError) {
      if (!isArtifactAlreadyExistsError(storeError)) throw storeError;
      await deps.artifactStore.verify(expectedStorageKey, {
        expectedSha256: verified.sha256,
        expectedSizeBytes: verified.sizeBytes,
      });
    }

    if (slot.receipt) {
      await deps.artifactStore
        .putReceipt({
          campaignId: state.campaignId,
          generationId: state.generationId,
          attemptId: slot.attemptId,
          receipt: { ...slot.receipt, output: slot.remoteOutput },
        })
        .catch((receiptErr) => {
          if (!isArtifactAlreadyExistsError(receiptErr)) throw receiptErr;
        });
    }

    const storedSlot = transitionSlot(
      slot,
      'ARTIFACT_STORED',
      {
        artifactId,
        artifactStorageKey: storageKey,
        artifactSha256: verified.sha256,
        artifactSizeBytes: verified.sizeBytes,
      },
      now().toISOString(),
    );
    return { state: await saveSlot(deps.repository, state, storedSlot, now().toISOString()), slot: storedSlot };
  } catch (error) {
    const inspected = inspectPortError(error);
    const nextPhase = inspected.category === 'WORKER_EPOCH_MISMATCH' ? 'OUTCOME_UNKNOWN' : 'FAILED';
    const failed = transitionSlot(slot, nextPhase, { failure: toPersistedFailure(error, now().toISOString()) }, now().toISOString());
    return { state: await saveSlot(deps.repository, state, failed, now().toISOString()), slot: failed };
  }
}

async function recordArtifactRow(
  deps: PersistOutputDeps,
  state: PersistedCampaignJobState,
  slot: SlotExecutionRecord,
): Promise<{ readonly state: PersistedCampaignJobState; readonly slot: SlotExecutionRecord }> {
  const now = deps.now ?? (() => new Date());
  if (!slot.artifactId || !slot.artifactStorageKey || !slot.artifactSha256 || !slot.artifactSizeBytes) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', `Slot ${slot.slotId} missing stored artifact identity.`);
  }
  await deps.artifactStore.verify(slot.artifactStorageKey, {
    expectedSha256: slot.artifactSha256,
    expectedSizeBytes: slot.artifactSizeBytes,
  });
  const existing = await deps.artifactRepository.findOwnedArtifact(slot.artifactId, state.ownerUserId);
  if (!existing) {
    await deps.artifactRepository.recordReadyArtifact({
      id: slot.artifactId,
      projectId: state.projectId,
      uploadedBy: state.ownerUserId,
      storageKey: slot.artifactStorageKey,
      mime: 'image/png',
      sizeBytes: slot.artifactSizeBytes,
      width: slot.spec.width,
      height: slot.spec.height,
      sha256: slot.artifactSha256,
      metadata: {
        namespace: 'design-generation',
        kind: 'generated-asset',
        campaignId: state.campaignId,
        generationId: state.generationId,
        slotId: slot.slotId,
      },
      createdAt: now(),
    });
  }
  const recorded = transitionSlot(slot, 'ARTIFACT_RECORDED', {}, now().toISOString());
  return { state: await saveSlot(deps.repository, state, recorded, now().toISOString()), slot: recorded };
}

/**
 * Crash-safe 2-phase output persistence:
 * 1. REMOTE_SUCCEEDED -> download, verify PNG + SHA-256, write immutable local file -> ARTIFACT_STORED
 * 2. ARTIFACT_STORED  -> verify immutable file, idempotently commit `assets` row -> ARTIFACT_RECORDED
 * 3. ARTIFACT_RECORDED -> promote slot -> COMPLETED
 */
export async function persistSlotOutput(
  deps: PersistOutputDeps,
  initialState: PersistedCampaignJobState,
  slotId: string,
  signal?: AbortSignal,
): Promise<{ readonly state: PersistedCampaignJobState; readonly slot: SlotExecutionRecord }> {
  const now = deps.now ?? (() => new Date());
  let state = initialState;
  let slot = state.slots.find(item => item.slotId === slotId);
  if (!slot) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_INVALID', `Slot ${slotId} not found in campaign state.`);
  }

  if (slot.phase === 'REMOTE_SUCCEEDED') {
    ({ state, slot } = await downloadAndStoreArtifact(deps, state, slot, signal));
  }
  if (slot.phase === 'ARTIFACT_STORED') {
    ({ state, slot } = await recordArtifactRow(deps, state, slot));
  }
  if (slot.phase === 'ARTIFACT_RECORDED') {
    slot = transitionSlot(slot, 'COMPLETED', {}, now().toISOString());
    state = await saveSlot(deps.repository, state, slot, now().toISOString());
  }

  return { state, slot };
}
