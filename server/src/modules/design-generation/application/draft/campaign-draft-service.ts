import { randomUUID } from 'node:crypto';
import type { CampaignRequestedRole } from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import type { PersistedCampaignJobState } from '../../domain/campaign/campaign-state';
import { isTerminalCampaignStatus } from '../../domain/campaign/campaign-state';
import {
  applyDraftPatch,
  computeProductIdentityDigest,
  createInitialDraft,
  type DesignCampaignDraftRecord,
  type DraftPatchInput,
} from '../../domain/draft/draft-state';
import {
  buildAvailableReferenceHandoff,
  sha256Hex,
  type AvailableReferenceHandoff,
  type DesignReferenceMetadataShape,
} from '../../domain/media';
import type { AiEligibilityAssignment, AiEligibilitySummary, AiPreparationPort } from '../ports/ai-preparation';
import type { CampaignJobRepository } from '../ports/campaign-repository';
import type { WorkerProfileCapabilities } from '../ports/design-worker';
import type { DesignDraftRepository } from '../ports/draft-repository';
import type {
  OwnedProductMediaItem,
  OwnedProjectProductInfo,
  ProjectProductReader,
} from '../ports/project-product-reader';

export interface CampaignDraftServiceDeps {
  readonly draftRepository: DesignDraftRepository;
  readonly campaignRepository: CampaignJobRepository;
  readonly projectProductReader: ProjectProductReader;
  readonly aiPreparation: AiPreparationPort;
  readonly profile: WorkerProfileCapabilities;
  readonly now?: () => Date;
  readonly newCampaignId?: () => string;
}

export interface CampaignReadView {
  readonly draft: DesignCampaignDraftRecord;
  readonly created: boolean;
  readonly product: OwnedProjectProductInfo;
  readonly references: readonly OwnedProductMediaItem[];
  readonly eligibility: AiEligibilitySummary;
  readonly activeJobIds: readonly string[];
  readonly latestGenerationJob: PersistedCampaignJobState | null;
}

/**
 * Constructs honest baseline ReferenceMetadata ONLY for user-confirmed drafts.
 * - Selected primaryMediaId receives user-confirmed FRONT + MATCH identity ONLY after POST /confirm.
 * - Additional references remain unclassified (`roles: ['UNCLASSIFIED']`, `identityMatch: 'UNKNOWN'`)
 *   per `contracts/schemas/design-generation-ai-v1.json#/$defs/ReferenceMetadata` (`minItems: 1`).
 * - Never fabricates PACKAGING, TEXTURE, ALTERNATE, or HUMAN_SCALE classifications.
 */
export function buildBaselineReferenceMetadataList(
  draft: DesignCampaignDraftRecord,
  selectedMedia: readonly OwnedProductMediaItem[],
): readonly DesignReferenceMetadataShape[] {
  const confirmed = draft.confirmedProfile !== null;
  return selectedMedia.map(item => ({
    mediaId: item.id,
    sha256: item.sha256,
    roles: confirmed && draft.primaryMediaId === item.id ? ['FRONT'] : ['UNCLASSIFIED'],
    identityMatch: confirmed && draft.primaryMediaId === item.id ? 'MATCH' : 'UNKNOWN',
    quality: 'USABLE',
    evidence: [],
  }));
}

function buildPendingEligibility(
  requestedRoles: readonly CampaignRequestedRole[],
  reason: 'PREVIEW_PENDING' | 'NO_IDENTITY_REFERENCE',
  identitySeed: string,
): AiEligibilitySummary {
  const assignments: AiEligibilityAssignment[] = requestedRoles.map(role => ({
    requestedRole: role,
    effectiveRole: null,
    status: 'INELIGIBLE',
    reason,
  }));
  const digest = sha256Hex(Buffer.from(JSON.stringify({ assignments, identitySeed }), 'utf8'));
  return Object.freeze({
    digest,
    assignments: Object.freeze(assignments),
    hasIneligible: true,
    requiredFallbackRoles: Object.freeze([]),
  });
}

export function computeDraftEligibility(
  deps: Pick<CampaignDraftServiceDeps, 'aiPreparation' | 'profile'>,
  draft: DesignCampaignDraftRecord,
  product: OwnedProjectProductInfo,
  allMedia: readonly OwnedProductMediaItem[],
): AiEligibilitySummary {
  const selectedMedia = draft.referenceIds
    .map(id => allMedia.find(item => item.id === id))
    .filter((item): item is OwnedProductMediaItem => item !== undefined);

  const identityDigest = computeProductIdentityDigest({
    productId: product.productId,
    name: product.name,
    brand: product.brand,
    category: product.category,
    summary: product.summary,
    primaryMediaId: draft.primaryMediaId,
    references: selectedMedia.map(item => ({ id: item.id, sha256: item.sha256 })),
  });

  if (selectedMedia.length === 0 || !draft.primaryMediaId) {
    return buildPendingEligibility(draft.settings.requestedRoles, 'NO_IDENTITY_REFERENCE', identityDigest);
  }
  if (!draft.confirmedProfile || draft.confirmedProfile.identityDigest !== identityDigest) {
    return buildPendingEligibility(draft.settings.requestedRoles, 'PREVIEW_PENDING', identityDigest);
  }

  const metadataList = buildBaselineReferenceMetadataList(draft, selectedMedia);
  const handoffs: AvailableReferenceHandoff[] = selectedMedia.map((item, idx) =>
    buildAvailableReferenceHandoff(
      `elig_${idx}_${item.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}`,
      { sha256: item.sha256, sizeBytes: Math.min(item.sizeBytes, deps.profile.maxReferenceBytes) },
      metadataList[idx]!,
    ),
  );

  return deps.aiPreparation.evaluateEligibility({
    requestedRoles: draft.settings.requestedRoles,
    references: handoffs,
    primaryMediaId: draft.primaryMediaId,
    profile: deps.profile,
  });
}

async function assembleCampaignView(
  deps: CampaignDraftServiceDeps,
  draft: DesignCampaignDraftRecord,
  product: OwnedProjectProductInfo,
  ownerUserId: string,
  created: boolean,
  requestedGenerationId?: string,
): Promise<CampaignReadView> {
  const allMedia = await deps.projectProductReader.listOwnedProductMedia(ownerUserId, draft.projectId);
  const references = draft.referenceIds
    .map(id => allMedia.find(item => item.id === id))
    .filter((item): item is OwnedProductMediaItem => item !== undefined);

  const eligibility = computeDraftEligibility(deps, draft, product, allMedia);

  const activeJobIds: string[] = [];
  let selectedGeneration: PersistedCampaignJobState | null = null;
  let latestGeneration: PersistedCampaignJobState | null = null;

  for (const jobId of draft.generationJobIds) {
    const job = await deps.campaignRepository.findOwnedJob(jobId, ownerUserId);
    if (!job) continue;
    if (!isTerminalCampaignStatus(job.dbStatus)) {
      activeJobIds.push(job.jobId);
    }
    if (requestedGenerationId && job.generationId === requestedGenerationId) {
      selectedGeneration = job;
    }
    if (job.jobId === draft.latestGenerationJobId) {
      latestGeneration = job;
    }
  }

  if (requestedGenerationId && !selectedGeneration) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Requested generation was not found in this campaign.');
  }

  return {
    draft,
    created,
    product,
    references,
    eligibility,
    activeJobIds: Object.freeze(activeJobIds),
    latestGenerationJob: requestedGenerationId ? selectedGeneration : latestGeneration,
  };
}

export class CampaignDraftService {
  constructor(private readonly deps: CampaignDraftServiceDeps) {}

  async ensureCampaign(ownerUserId: string, projectId: string): Promise<CampaignReadView> {
    const product = await this.deps.projectProductReader.findOwnedProjectProduct(ownerUserId, projectId);
    if (!product) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Owned project with product was not found.');
    }
    const nowIso = (this.deps.now ?? (() => new Date()))().toISOString();
    const initial = createInitialDraft({
      id: (this.deps.newCampaignId ?? randomUUID)(),
      projectId: product.projectId,
      productId: product.productId,
      ownerUserId,
      title: product.name || product.projectTitle || 'Design Campaign',
      nowIso,
    });
    const ensured = await this.deps.draftRepository.ensureDraft(initial);
    return assembleCampaignView(this.deps, ensured.draft, product, ownerUserId, ensured.created);
  }

  async readCampaign(
    ownerUserId: string,
    projectId: string,
    generationId?: string,
  ): Promise<CampaignReadView> {
    const product = await this.deps.projectProductReader.findOwnedProjectProduct(ownerUserId, projectId);
    if (!product) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Owned project with product was not found.');
    }
    const draft = await this.deps.draftRepository.findByProject(projectId, ownerUserId);
    if (!draft) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design campaign has not been initialized for this project.');
    }
    return assembleCampaignView(this.deps, draft, product, ownerUserId, false, generationId);
  }

  async updateDraft(
    ownerUserId: string,
    campaignId: string,
    patch: DraftPatchInput,
  ): Promise<DesignCampaignDraftRecord> {
    const draft = await this.deps.draftRepository.findOwnedById(campaignId, ownerUserId);
    if (!draft) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design campaign was not found.');
    }

    if (patch.referenceIds !== undefined) {
      const ownedMedia = await this.deps.projectProductReader.listOwnedProductMedia(ownerUserId, draft.projectId);
      const ownedIds = new Set(ownedMedia.map(item => item.id));
      for (const refId of patch.referenceIds) {
        if (!ownedIds.has(refId)) {
          throw new DesignCampaignError(
            'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED',
            `Reference media ${refId} is not an authorized ready product image for this project.`,
          );
        }
      }
    }

    const nowIso = (this.deps.now ?? (() => new Date()))().toISOString();
    const updated = applyDraftPatch(draft, patch, nowIso);
    return this.deps.draftRepository.saveDraft(updated, draft.revision);
  }
}

