import { randomUUID } from 'node:crypto';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
  type PersistedCampaignJobState,
} from '../../domain/campaign/campaign-state';
import { sha256Hex } from '../../domain/media';
import type { CampaignJobRepository, CreateCampaignJobResult } from '../ports/campaign-repository';
import {
  prepareCampaignGeneration,
  type PrepareGenerationDeps,
  type PrepareGenerationInput,
} from './prepare-generation';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface CreateGenerationDeps extends PrepareGenerationDeps {
  readonly repository: CampaignJobRepository;
  readonly newJobId?: () => string;
}

export interface CreateGenerationInput extends PrepareGenerationInput {
  readonly idempotencyKey: string;
}

export interface CreateGenerationResult extends CreateCampaignJobResult {
  readonly eligibilityDigest: string;
}

function computeCanonicalInputDigest(input: {
  readonly projectId: string;
  readonly campaignId: string;
  readonly themeId: string;
  readonly requestedRoles: readonly string[];
  readonly acknowledgedFallbackRoles: readonly string[];
  readonly eligibilityDigest: string;
  readonly planDigest: string;
  readonly modelProfileId: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly draftRevision?: number;
  readonly derivatives: readonly { readonly mediaId: string; readonly sourceSha256: string; readonly sha256: string }[];
  readonly sampling?: { readonly steps: number; readonly guidance: number; readonly sampler: string; readonly scheduler: string };
  readonly baseSeed?: number;
}): string {
  const stable = JSON.stringify({
    acknowledgedFallbackRoles: [...input.acknowledgedFallbackRoles].sort(),
    baseSeed: input.baseSeed ?? null,
    campaignId: input.campaignId,
    derivatives: [...input.derivatives]
      .map(d => ({ mediaId: d.mediaId, sha256: d.sha256, sourceSha256: d.sourceSha256 }))
      .sort((a, b) => a.mediaId.localeCompare(b.mediaId)),
    draftRevision: input.draftRevision ?? null,
    eligibilityDigest: input.eligibilityDigest,
    modelDigest: input.modelDigest,
    modelProfileId: input.modelProfileId,
    planDigest: input.planDigest,
    projectId: input.projectId,
    requestedRoles: input.requestedRoles,
    sampling: input.sampling ?? null,
    themeId: input.themeId,
    workflowDigest: input.workflowDigest,
  });
  return sha256Hex(Buffer.from(stable, 'utf8'));
}

/**
 * Prepares an immutable campaign generation snapshot and persists a QUEUED job idempotently
 * under `(projectId, DESIGN_CAMPAIGN, idempotencyKey)`.
 * Replays identical requests safely; rejects conflicting duplicate idempotency keys.
 */
export async function createCampaignGeneration(
  deps: CreateGenerationDeps,
  input: CreateGenerationInput,
): Promise<CreateGenerationResult> {
  if (!IDEMPOTENCY_KEY_PATTERN.test(input.idempotencyKey)) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_INVALID_INPUT',
      'Idempotency key must be 1-128 safe ASCII characters.',
    );
  }

  const prepared = await prepareCampaignGeneration(deps, input);
  const nowIso = (deps.now ?? (() => new Date()))().toISOString();
  const jobId = (deps.newJobId ?? randomUUID)();

  const inputDigest = computeCanonicalInputDigest({
    projectId: prepared.snapshot.projectId,
    campaignId: prepared.snapshot.campaignId,
    themeId: prepared.snapshot.themeId,
    requestedRoles: prepared.snapshot.requestedRoles,
    acknowledgedFallbackRoles: prepared.snapshot.acknowledgedFallbackRoles,
    eligibilityDigest: prepared.snapshot.eligibilityDigest,
    planDigest: prepared.snapshot.planDigest,
    modelProfileId: prepared.snapshot.modelProfileId,
    modelDigest: prepared.snapshot.modelDigest,
    workflowDigest: prepared.snapshot.workflowDigest,
    draftRevision: prepared.snapshot.draftRevision,
    derivatives: prepared.snapshot.derivatives,
    sampling: input.sampling,
    baseSeed: input.baseSeed,
  });

  const initialState: PersistedCampaignJobState = Object.freeze({
    schemaVersion: DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
    stateVersion: 1,
    jobId,
    projectId: prepared.snapshot.projectId,
    ownerUserId: prepared.snapshot.ownerUserId,
    campaignId: prepared.snapshot.campaignId,
    generationId: prepared.snapshot.generationId,
    idempotencyKey: input.idempotencyKey,
    inputDigest,
    dbStatus: 'QUEUED',
    dbStage: 'GENERATING',
    outcome: 'QUEUED',
    cancelRequested: false,
    snapshot: prepared.snapshot,
    slots: prepared.slots,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const created = await deps.repository.createQueuedJob(initialState);
  return {
    ...created,
    eligibilityDigest: prepared.eligibility.digest,
  };
}
