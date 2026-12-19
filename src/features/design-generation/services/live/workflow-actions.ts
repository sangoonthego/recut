import {
  confirmDesignProduct,
  createDesignProject,
  ensureDesignCampaign,
  generateDesignCampaign,
  patchDesignDraft,
  readDesignCampaign,
  reviseDesignProductProfile,
  type DesignDecisionDto,
  type DesignProfileFieldChangesDto,
  type DesignProfileRevisionResultDto,
  saveDesignProjectProduct,
  type DesignAcceptedDto,
  type DesignCampaignDto,
  type PutProductInputDto,
} from '../../../../api/design-generation';
import { makeDesignIdempotencyKey as makeClientKey } from './commands';
import { PublicApiError } from '../../../../api/client';
import { uploadProductMedia, type ProductMediaItem } from '../../../../api/product-media';
import type { CreativeThemeId, DesignProductProfile, SemanticAssetRoleId } from '../../model/types';

export type RequestedWireRole = DesignCampaignDto['draft']['settings']['requestedRoles'][number];

export function normalizeProductPayload(product: DesignProductProfile): PutProductInputDto {
  const rawCategory = product.category.trim();
  const category: 'Skincare' | 'Cosmetics' =
    /cosmetic|makeup|son|phấn|trang điểm|compact|palette|lipstick|blush|foundation/i.test(rawCategory)
      ? 'Cosmetics'
      : 'Skincare';
  return {
    name: product.name.trim(),
    brand: product.brand.trim(),
    category,
    description: product.description.trim() || `${product.brand.trim()} ${product.name.trim()}`.trim() || 'Beauty product',
    ...(rawCategory ? { productType: rawCategory } : {}),
    ...(product.benefits.length > 0 ? { benefits: product.benefits.slice(0, 24) } : {}),
  };
}

/**
 * Ensures an owned backend Project, Product record, and Design Campaign exist,
 * reusing persisted `projectId` so refreshes never create duplicate projects.
 */
export async function ensureLiveProjectAndCampaign(input: {
  readonly projectKey?: string;
  readonly existingProjectId: string | null;
  readonly product: DesignProductProfile;
  readonly signal?: AbortSignal;
}): Promise<{ readonly projectId: string; readonly campaign: DesignCampaignDto }> {
  const createFresh = async () => {
    const projectName = input.product.name.trim() || 'Design Generation Project';
    const created = await createDesignProject(projectName, input.projectKey ?? makeClientKey('proj'), input.signal);
    await saveDesignProjectProduct(created.id, normalizeProductPayload(input.product), input.signal);
    const campaign = await ensureDesignCampaign(created.id, input.signal);
    return { projectId: created.id, campaign };
  };

  if (!input.existingProjectId) {
    return createFresh();
  }

  const campaign = await readDesignCampaign(input.existingProjectId, undefined, input.signal);
  return { projectId: input.existingProjectId, campaign };
}

export async function uploadLiveProductFile(input: {
  readonly projectId: string;
  readonly file: File;
  readonly isFirst: boolean;
  readonly key?: string;
  readonly signal?: AbortSignal;
}): Promise<ProductMediaItem> {
  return uploadProductMedia({
    projectId: input.projectId,
    file: input.file,
    role: input.isFirst ? 'hero' : 'gallery',
    idempotencyKey: input.key ?? makeClientKey('pm'),
    signal: input.signal,
  });
}

export async function confirmReviewedProduct(
  campaign: DesignCampaignDto, decisions: DesignDecisionDto[], key: string, signal?: AbortSignal,
) {
  const { draft, analysis } = campaign;
  if (!analysis || decisions.length !== analysis.facts.length ||
      analysis.facts.some(f => decisions.filter(d => d.factId === f.factId).length !== 1) ||
      decisions.some(d => d.action === 'CORRECT' && !d.value.trim())) {
    throw new PublicApiError({ code: 'DESIGN_CONFIRMATION_INCOMPLETE' });
  }
  return confirmDesignProduct(draft.id, {
    expectedRevision: draft.revision, analysisId: analysis.id, decisions,
  }, key, signal);
}

export async function reviseLiveProductProfile(input: {
  readonly campaign: DesignCampaignDto;
  readonly baseProfileId: string;
  readonly baseProfileVersion: number;
  readonly changes: DesignProfileFieldChangesDto;
  readonly idempotencyKey: string;
  readonly signal?: AbortSignal;
}): Promise<DesignProfileRevisionResultDto> {
  return reviseDesignProductProfile(
    input.campaign.draft.id,
    {
      expectedRevision: input.campaign.draft.revision,
      baseProfileId: input.baseProfileId,
      baseProfileVersion: input.baseProfileVersion,
      confirm: true,
      changes: input.changes,
    },
    input.idempotencyKey,
    input.signal,
  );
}

export function normalizeRequestedWireRoles(
  roles: readonly SemanticAssetRoleId[],
): RequestedWireRole[] {
  const allowed = new Set<RequestedWireRole>(['hero', 'packaging', 'lifestyle', 'artistic', 'texture']);
  const unique: RequestedWireRole[] = [];
  for (const role of roles) {
    const mapped = role === 'alternate-hero' ? 'packaging' : role;
    if (allowed.has(mapped as RequestedWireRole) && !unique.includes(mapped as RequestedWireRole)) {
      unique.push(mapped as RequestedWireRole);
    }
  }
  return unique.length > 0 ? unique : ['hero'];
}

export async function syncLiveDirectionDraft(input: {
  readonly projectId: string;
  readonly campaign: DesignCampaignDto;
  readonly themeId: CreativeThemeId;
  readonly requestedRoles: readonly RequestedWireRole[];
  readonly includeContent?: boolean;
  readonly title?: string;
  readonly signal?: AbortSignal;
}): Promise<DesignCampaignDto> {
  const settings = {
    themeId: input.themeId,
    requestedRoles: [...input.requestedRoles],
    includeContent: input.includeContent ?? input.campaign.draft.settings.includeContent,
    locale: 'vi-VN' as const,
    platform: 'instagram' as const,
    objective: input.campaign.draft.settings.objective,
  };
  await patchDesignDraft(input.campaign.draft.id, {
    expectedRevision: input.campaign.draft.revision,
    ...(input.title ? { title: input.title } : {}),
    settings,
  }, input.signal);
  return readDesignCampaign(input.projectId, undefined, input.signal);
}

/**
 * Submits an asynchronous generation job without waiting for GPU inference,
 * using a caller-owned stable `idempotencyKey` to prevent accidental duplicate GPU attempts.
 */
export async function submitLiveGeneration(input: {
  readonly projectId: string;
  readonly campaign: DesignCampaignDto;
  readonly themeId: CreativeThemeId;
  readonly requestedRoles: readonly RequestedWireRole[];
  readonly includeContent?: boolean;
  readonly acceptedFallbackRoles: readonly RequestedWireRole[];
  readonly idempotencyKey: string;
  readonly title?: string;
  readonly signal?: AbortSignal;
}): Promise<{ readonly accepted: DesignAcceptedDto }> {
  const currentCampaign = input.campaign;
  const { settings, state, profile } = currentCampaign.draft;
  if (state !== 'READY' || !profile || settings.themeId !== input.themeId
      || settings.requestedRoles.join(',') !== input.requestedRoles.join(',')
      || (input.includeContent !== undefined && settings.includeContent !== input.includeContent)) {
    throw new PublicApiError({ code: 'DESIGN_ELIGIBILITY_CHANGED' });
  }
  const accepted = await generateDesignCampaign(
    currentCampaign.draft.id,
    {
      expectedRevision: currentCampaign.draft.revision,
      eligibilityDigest: currentCampaign.eligibility.digest,
      acceptedFallbackRoles: [...input.acceptedFallbackRoles],
    },
    input.idempotencyKey,
    input.signal,
  );

  if (accepted.campaignId !== input.campaign.draft.id || !accepted.jobId || !accepted.generationId) {
    throw new PublicApiError({ code: 'BAD_RESPONSE' });
  }
  return { accepted };
}
