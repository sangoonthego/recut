import { randomUUID } from 'node:crypto';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import type { SnapshotDerivativeRef } from '../../domain/campaign/campaign-state';
import {
  DEFAULT_MAX_REFERENCE_DIMENSION,
  buildAvailableReferenceHandoff,
  sha256Hex,
  type AvailableReferenceHandoff,
  type DesignReferenceMetadataShape,
} from '../../domain/media';
import type { DesignArtifactRepository } from '../ports/artifact-repository';
import type { DesignArtifactStore } from '../ports/artifact-store';
import type { WorkerProfileCapabilities } from '../ports/design-worker';
import type { ProductMediaReader } from '../ports/product-media-reader';
import type { ReferenceProcessor } from '../ports/reference-processor';

export interface AuthorizedMediaReferenceInput {
  readonly mediaId: string;
  readonly metadata: DesignReferenceMetadataShape;
}

export interface PrepareReferencesDeps {
  readonly mediaReader: ProductMediaReader;
  readonly referenceProcessor: ReferenceProcessor;
  readonly artifactStore: DesignArtifactStore;
  readonly artifactRepository: DesignArtifactRepository;
  readonly newDerivativeId?: () => string;
}

export interface PrepareReferencesInput {
  readonly ownerUserId: string;
  readonly projectId: string;
  readonly campaignId: string;
  readonly mediaReferences: readonly AuthorizedMediaReferenceInput[];
  readonly profile: WorkerProfileCapabilities;
  readonly now: Date;
}

async function prepareSingleReference(
  deps: PrepareReferencesDeps,
  input: PrepareReferencesInput,
  item: AuthorizedMediaReferenceInput,
  newDerivativeId: () => string,
): Promise<{ readonly derivative: SnapshotDerivativeRef; readonly handoff: AvailableReferenceHandoff }> {
  if (item.metadata.mediaId !== item.mediaId) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
      `Reference metadata mediaId (${item.metadata.mediaId}) does not match requested mediaId (${item.mediaId}).`,
    );
  }

  const authorized = await deps.mediaReader.readOwnedMedia({
    ownerUserId: input.ownerUserId,
    projectId: input.projectId,
    mediaId: item.mediaId,
  });
  if (!authorized || authorized.projectId !== input.projectId) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED',
      `Authorized product media ${item.mediaId} was not found in project.`,
    );
  }

  if (sha256Hex(authorized.bytes) !== authorized.sha256) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
      `Stored product media ${item.mediaId} failed SHA-256 verification.`,
    );
  }

  const normalized = await deps.referenceProcessor.normalizeReference({
    bytes: authorized.bytes,
    declaredMime: authorized.mime,
    limits: {
      maxReferenceBytes: input.profile.maxReferenceBytes,
      maxReferenceDimension: DEFAULT_MAX_REFERENCE_DIMENSION,
    },
  });

  // Metadata must bind to either verified original bytes or normalized derivative bytes.
  if (item.metadata.sha256 !== authorized.sha256 && item.metadata.sha256 !== normalized.sha256) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
      `Reference metadata SHA-256 for media ${item.mediaId} does not match verified media bytes.`,
    );
  }

  const derivativeAssetId = newDerivativeId();
  const stored = await deps.artifactStore.putDerivative({
    campaignId: input.campaignId,
    derivativeId: derivativeAssetId,
    bytes: normalized.bytes,
    mime: normalized.mime,
    width: normalized.width,
    height: normalized.height,
    expectedSha256: normalized.sha256,
  });

  await deps.artifactRepository.recordReadyArtifact({
    id: derivativeAssetId,
    projectId: input.projectId,
    uploadedBy: input.ownerUserId,
    storageKey: stored.storageKey,
    mime: normalized.mime,
    sizeBytes: normalized.sizeBytes,
    width: normalized.width,
    height: normalized.height,
    sha256: normalized.sha256,
    metadata: {
      namespace: 'design-generation',
      kind: 'derivative',
      campaignId: input.campaignId,
      sourceMediaId: authorized.mediaId,
      sourceSha256: authorized.sha256,
    },
    createdAt: input.now,
  });

  const derivative: SnapshotDerivativeRef = Object.freeze({
    mediaId: authorized.mediaId,
    derivativeAssetId,
    storageKey: stored.storageKey,
    mime: normalized.mime,
    sha256: normalized.sha256,
    sizeBytes: normalized.sizeBytes,
    width: normalized.width,
    height: normalized.height,
    sourceSha256: normalized.sourceSha256,
  });

  // Preserve semantic roles, identityMatch, quality, and evidence verbatim without fabrication.
  const handoff = buildAvailableReferenceHandoff(
    derivativeAssetId,
    { sha256: normalized.sha256, sizeBytes: normalized.sizeBytes },
    { ...item.metadata, sha256: normalized.sha256 },
  );

  return { derivative, handoff };
}

/**
 * Reads authorized product media, normalizes Worker-compatible derivatives, persists derivative
 * files + asset rows, and builds verified AvailableReferenceHandoff objects without fabricating VLM labels.
 */
export async function normalizeAndPersistReferences(
  deps: PrepareReferencesDeps,
  input: PrepareReferencesInput,
): Promise<{
  readonly derivatives: readonly SnapshotDerivativeRef[];
  readonly handoffs: readonly AvailableReferenceHandoff[];
}> {
  const newDerivativeId = deps.newDerivativeId ?? randomUUID;
  const derivatives: SnapshotDerivativeRef[] = [];
  const handoffs: AvailableReferenceHandoff[] = [];
  const seenMediaIds = new Set<string>();

  for (const item of input.mediaReferences) {
    if (seenMediaIds.has(item.mediaId)) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', `Duplicate mediaId ${item.mediaId}.`);
    }
    seenMediaIds.add(item.mediaId);
    const prepared = await prepareSingleReference(deps, input, item, newDerivativeId);
    derivatives.push(prepared.derivative);
    handoffs.push(prepared.handoff);
  }

  return { derivatives: Object.freeze(derivatives), handoffs: Object.freeze(handoffs) };
}
