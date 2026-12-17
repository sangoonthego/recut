import { randomUUID } from 'node:crypto';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import {
  computeProductIdentityDigest,
  type DesignAnalysisJobRecord,
  type DesignBaselineAnalysisRecord,
  type DesignCampaignDraftRecord,
  type DesignConfirmedProfileRecord,
} from '../../domain/draft/draft-state';
import { sha256Hex } from '../../domain/media';
import type { DesignDraftRepository } from '../ports/draft-repository';
import type {
  OwnedProductMediaItem,
  OwnedProjectProductInfo,
  ProjectProductReader,
} from '../ports/project-product-reader';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface BaselineProductServiceDeps {
  readonly draftRepository: DesignDraftRepository;
  readonly projectProductReader: ProjectProductReader;
  readonly now?: () => Date;
  readonly newId?: () => string;
}

export interface AnalyzeProductInput {
  readonly ownerUserId: string;
  readonly campaignId: string;
  readonly idempotencyKey: string;
  readonly expectedRevision: number;
}

export interface ConfirmProductInput {
  readonly ownerUserId: string;
  readonly campaignId: string;
  readonly idempotencyKey: string;
  readonly expectedRevision: number;
  readonly analysisId: string;
  readonly decisions: readonly {
    readonly factId: string;
    readonly action: 'ACCEPT' | 'REJECT' | 'CORRECT';
    readonly value?: string;
  }[];
}

export interface ConfirmProductResult {
  readonly profile: DesignConfirmedProfileRecord;
  readonly draftRevision: number;
}

function collectMissingProductFields(product: OwnedProjectProductInfo): readonly string[] {
  const missing: string[] = [];
  if (!product.name?.trim()) missing.push('name');
  if (!product.brand?.trim()) missing.push('brand');
  if (!product.category?.trim()) missing.push('category');
  if (!product.summary?.trim()) missing.push('summary');
  return Object.freeze(missing);
}

async function loadSelectedOwnedMedia(
  reader: ProjectProductReader,
  ownerUserId: string,
  draft: DesignCampaignDraftRecord,
): Promise<readonly OwnedProductMediaItem[]> {
  const allMedia = await reader.listOwnedProductMedia(ownerUserId, draft.projectId);
  const selected = draft.referenceIds
    .map(id => allMedia.find(item => item.id === id))
    .filter((item): item is OwnedProductMediaItem => item !== undefined);

  if (selected.length !== draft.referenceIds.length || selected.length === 0 || !draft.primaryMediaId) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_MEDIA_UNAUTHORIZED',
      'At least one owned product image with a selected primaryMediaId is required.',
    );
  }
  if (!selected.some(item => item.id === draft.primaryMediaId)) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_INVALID_INPUT',
      'Selected primaryMediaId is not among the campaign references.',
    );
  }
  return selected;
}

export { buildConfirmedCreativeContext } from './product-context-builder';

/**
 * Temporary honest no-VLM baseline analysis & confirmation service (Decision D2 development seam).
 * Produces zero fabricated VLM observations (`facts: []`), marks `simulated: true`, and requires
 * explicit user confirmation (`POST /confirm`) bound to the current `identityDigest`.
 */
export class BaselineProductService {
  constructor(private readonly deps: BaselineProductServiceDeps) {}

  async analyzeProduct(input: AnalyzeProductInput): Promise<DesignAnalysisJobRecord> {
    if (!IDEMPOTENCY_KEY_PATTERN.test(input.idempotencyKey)) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', 'Valid Idempotency-Key header is required.');
    }

    const draft = await this.deps.draftRepository.findOwnedById(input.campaignId, input.ownerUserId);
    if (!draft) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design campaign was not found.');
    }
    if (draft.revision !== input.expectedRevision) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_CONFLICT',
        `Draft revision conflict: expected ${input.expectedRevision}, current is ${draft.revision}.`,
      );
    }

    const product = await this.deps.projectProductReader.findOwnedProjectProduct(input.ownerUserId, draft.projectId);
    if (!product) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Owned product was not found.');
    }
    const selectedMedia = await loadSelectedOwnedMedia(this.deps.projectProductReader, input.ownerUserId, draft);

    const identityDigest = computeProductIdentityDigest({
      productId: product.productId,
      name: product.name,
      brand: product.brand,
      category: product.category,
      summary: product.summary,
      primaryMediaId: draft.primaryMediaId,
      references: selectedMedia.map(item => ({ id: item.id, sha256: item.sha256 })),
    });

    const newId = this.deps.newId ?? randomUUID;
    const nowIso = (this.deps.now ?? (() => new Date()))().toISOString();
    const analysisId = `anl_${newId().replace(/-/g, '')}`;
    const jobId = `job_${newId().replace(/-/g, '')}`;
    const inputDigest = sha256Hex(
      Buffer.from(JSON.stringify({ campaignId: draft.id, expectedRevision: input.expectedRevision, identityDigest }), 'utf8'),
    );

    const savedJob = await this.deps.draftRepository.saveAnalysisJob({
      jobId,
      campaignId: draft.id,
      projectId: draft.projectId,
      ownerUserId: input.ownerUserId,
      idempotencyKey: input.idempotencyKey,
      inputDigest,
      analysisId,
      revision: 1,
      simulated: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    if (savedJob.replayed) {
      return savedJob.job;
    }

    const analysis: DesignBaselineAnalysisRecord = Object.freeze({
      id: analysisId,
      sourceDraftRevision: draft.revision,
      identityDigest,
      facts: Object.freeze([]) as readonly [],
      missingFields: collectMissingProductFields(product),
      simulated: true,
      provider: 'baseline',
      createdAt: nowIso,
    });

    const nextDraft: DesignCampaignDraftRecord = Object.freeze({
      ...draft,
      latestAnalysis: analysis,
      latestAnalysisJobId: jobId,
      updatedAt: nowIso,
    });
    await this.deps.draftRepository.saveDraft(nextDraft, draft.revision);
    return savedJob.job;
  }

  async confirmProduct(input: ConfirmProductInput): Promise<ConfirmProductResult> {
    if (!IDEMPOTENCY_KEY_PATTERN.test(input.idempotencyKey)) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', 'Valid Idempotency-Key header is required.');
    }

    const draft = await this.deps.draftRepository.findOwnedById(input.campaignId, input.ownerUserId);
    if (!draft) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design campaign was not found.');
    }
    if (draft.revision !== input.expectedRevision) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_CONFLICT',
        `Draft revision conflict: expected ${input.expectedRevision}, current is ${draft.revision}.`,
      );
    }

    const analysis = draft.latestAnalysis;
    if (!analysis || analysis.id !== input.analysisId || analysis.sourceDraftRevision !== draft.revision) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
        'Analysis record is missing or stale for the current draft revision.',
      );
    }

    if (input.decisions.length > 0) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_INVALID_INPUT',
        'Baseline no-VLM analysis emits zero candidate facts; unknown factId decisions are not permitted.',
      );
    }

    const product = await this.deps.projectProductReader.findOwnedProjectProduct(input.ownerUserId, draft.projectId);
    if (!product) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Owned product was not found.');
    }
    const selectedMedia = await loadSelectedOwnedMedia(this.deps.projectProductReader, input.ownerUserId, draft);

    const currentIdentityDigest = computeProductIdentityDigest({
      productId: product.productId,
      name: product.name,
      brand: product.brand,
      category: product.category,
      summary: product.summary,
      primaryMediaId: draft.primaryMediaId,
      references: selectedMedia.map(item => ({ id: item.id, sha256: item.sha256 })),
    });
    if (currentIdentityDigest !== analysis.identityDigest) {
      throw new DesignCampaignError(
        'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
        'Product fields or references changed since the baseline analysis ran.',
      );
    }

    const newId = this.deps.newId ?? randomUUID;
    const nowIso = (this.deps.now ?? (() => new Date()))().toISOString();
    const nextVersion = (draft.confirmedProfile?.version ?? 0) + 1;
    const profile: DesignConfirmedProfileRecord = Object.freeze({
      id: `prf_${newId().replace(/-/g, '')}`,
      version: nextVersion,
      visualProfileId: `vpr_${newId().replace(/-/g, '')}`,
      analysisId: analysis.id,
      identityDigest: currentIdentityDigest,
      confirmedAt: nowIso,
      simulated: true,
      provider: 'baseline',
    });

    const nextDraft: DesignCampaignDraftRecord = Object.freeze({
      ...draft,
      revision: draft.revision + 1,
      state: 'READY',
      confirmedProfile: profile,
      updatedAt: nowIso,
    });
    const saved = await this.deps.draftRepository.saveDraft(nextDraft, draft.revision);
    return { profile, draftRevision: saved.revision };
  }
}
