import type { CampaignRequestedRole } from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import { isTerminalCampaignStatus } from '../../domain/campaign/campaign-state';
import {
  computeProductIdentityDigest,
  type DesignCampaignDraftRecord,
} from '../../domain/draft/draft-state';
import { sha256Hex } from '../../domain/media';
import {
  buildBaselineReferenceMetadataList,
  computeDraftEligibility,
} from '../draft/campaign-draft-service';
import type { AiPreparationPort } from '../ports/ai-preparation';
import type { DesignArtifactRepository } from '../ports/artifact-repository';
import type { DesignArtifactStore } from '../ports/artifact-store';
import type { CampaignJobRepository } from '../ports/campaign-repository';
import type { WorkerProfileCapabilities } from '../ports/design-worker';
import type { DesignDraftRepository } from '../ports/draft-repository';
import type { ProductMediaReader } from '../ports/product-media-reader';
import type { ProjectProductReader } from '../ports/project-product-reader';
import type { ReferenceProcessor } from '../ports/reference-processor';
import { buildConfirmedCreativeContext } from '../product/product-context-builder';
import { createCampaignGeneration } from './create-generation';

export interface SubmitGenerationDeps {
  readonly draftRepository: DesignDraftRepository;
  readonly campaignRepository: CampaignJobRepository;
  readonly projectProductReader: ProjectProductReader;
  readonly mediaReader: ProductMediaReader;
  readonly referenceProcessor: ReferenceProcessor;
  readonly artifactStore: DesignArtifactStore;
  readonly artifactRepository: DesignArtifactRepository;
  readonly aiPreparation: AiPreparationPort;
  readonly profile: WorkerProfileCapabilities;
  readonly simulated: boolean;
  readonly sampling?: {
    readonly steps: number;
    readonly guidance: number;
    readonly sampler: string;
    readonly scheduler: string;
  };
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface SubmitGenerationInput {
  readonly ownerUserId: string;
  readonly campaignId: string;
  readonly idempotencyKey: string;
  readonly expectedRevision: number;
  readonly eligibilityDigest: string;
  readonly acceptedFallbackRoles: readonly CampaignRequestedRole[];
}

export interface SubmitGenerationResult {
  readonly campaignId: string;
  readonly jobId: string;
  readonly generationId: string;
  readonly statusUrl: string;
  readonly simulated: boolean;
  readonly replayed: boolean;
}

function deterministicGenerationId(campaignId: string, revision: number, idempotencyKey: string): string {
  return `gen_${sha256Hex(
    Buffer.from(JSON.stringify({ campaignId, idempotencyKey, revision }), 'utf8'),
  ).slice(0, 24)}`;
}

/**
 * Validates draft revision, confirmed product identity, eligibility digest, active-job exclusivity,
 * and fallback acknowledgments before admitting a QUEUED campaign job via S7.4B `createCampaignGeneration`.
 */
export async function submitCampaignGeneration(
  deps: SubmitGenerationDeps,
  input: SubmitGenerationInput,
): Promise<SubmitGenerationResult> {
  const draft = await deps.draftRepository.findOwnedById(input.campaignId, input.ownerUserId);
  if (!draft) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design campaign was not found.');
  }
  if (draft.revision !== input.expectedRevision) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_CONFLICT',
      `Draft revision conflict: expected ${input.expectedRevision}, current is ${draft.revision}.`,
    );
  }

  const product = await deps.projectProductReader.findOwnedProjectProduct(input.ownerUserId, draft.projectId);
  if (!product) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Owned product was not found.');
  }
  const allMedia = await deps.projectProductReader.listOwnedProductMedia(input.ownerUserId, draft.projectId);
  const selectedMedia = draft.referenceIds
    .map(id => allMedia.find(item => item.id === id))
    .filter((item): item is NonNullable<typeof item> => item !== undefined);

  if (selectedMedia.length === 0 || !draft.primaryMediaId || selectedMedia.length !== draft.referenceIds.length) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED', 'Authorized product references are required.');
  }

  const currentIdentityDigest = computeProductIdentityDigest({
    productId: product.productId,
    name: product.name,
    brand: product.brand,
    category: product.category,
    summary: product.summary,
    primaryMediaId: draft.primaryMediaId,
    references: selectedMedia.map(item => ({ id: item.id, sha256: item.sha256 })),
  });
  if (!draft.confirmedProfile || draft.confirmedProfile.identityDigest !== currentIdentityDigest) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
      'Product context must be confirmed for the current product fields and references before generation.',
    );
  }

  const eligibility = computeDraftEligibility(
    { aiPreparation: deps.aiPreparation, profile: deps.profile },
    draft,
    product,
    allMedia,
  );
  if (eligibility.digest !== input.eligibilityDigest) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
      'Eligibility digest does not match current confirmed references and Worker profile.',
    );
  }

  for (const existingJobId of draft.generationJobIds) {
    const job = await deps.campaignRepository.findOwnedJob(existingJobId, input.ownerUserId);
    if (job && !isTerminalCampaignStatus(job.dbStatus) && job.idempotencyKey !== input.idempotencyKey) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_CONFLICT', 'A generation job is already active for this campaign.');
    }
  }

  const generationId = deterministicGenerationId(draft.id, draft.revision, input.idempotencyKey);
  const metadataList = buildBaselineReferenceMetadataList(draft, selectedMedia);
  const context = buildConfirmedCreativeContext({
    generationId,
    draft,
    product,
    profile: draft.confirmedProfile,
  });

  const created = await createCampaignGeneration(
    {
      repository: deps.campaignRepository,
      mediaReader: deps.mediaReader,
      referenceProcessor: deps.referenceProcessor,
      artifactStore: deps.artifactStore,
      artifactRepository: deps.artifactRepository,
      aiPreparation: deps.aiPreparation,
      now: deps.now,
      newJobId: deps.newId,
    },
    {
      ownerUserId: input.ownerUserId,
      projectId: draft.projectId,
      campaignId: draft.id,
      draftRevision: draft.revision,
      idempotencyKey: input.idempotencyKey,
      themeId: draft.settings.themeId,
      requestedRoles: draft.settings.requestedRoles,
      primaryMediaId: draft.primaryMediaId,
      context,
      mediaReferences: selectedMedia.map((item, idx) => ({
        mediaId: item.id,
        metadata: metadataList[idx]!,
      })),
      acknowledgedFallbackRoles: input.acceptedFallbackRoles,
      profile: deps.profile,
      sampling: deps.sampling,
    },
  );

  if (!created.replayed && !draft.generationJobIds.includes(created.state.jobId)) {
    const nowIso = (deps.now ?? (() => new Date()))().toISOString();
    const linked: DesignCampaignDraftRecord = Object.freeze({
      ...draft,
      latestGenerationJobId: created.state.jobId,
      generationJobIds: Object.freeze([...draft.generationJobIds, created.state.jobId]),
      updatedAt: nowIso,
    });
    await deps.draftRepository.saveDraft(linked, draft.revision);
  }

  return {
    campaignId: draft.id,
    jobId: created.state.jobId,
    generationId: created.state.generationId,
    statusUrl: `/api/v1/design-jobs/${created.state.jobId}`,
    simulated: deps.simulated,
    replayed: created.replayed,
  };
}

