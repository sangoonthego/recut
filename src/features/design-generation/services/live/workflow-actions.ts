import {
  analyzeDesignProduct,
  confirmDesignProduct,
  createDesignProject,
  ensureDesignCampaign,
  generateDesignCampaign,
  patchDesignDraft,
  readDesignCampaign,
  readDesignJob,
  saveDesignProjectProduct,
  type DesignAcceptedDto,
  type DesignCampaignDto,
  type PutProductInputDto,
} from '../../../../api/design-generation';
import { PublicApiError } from '../../../../api/client';
import { uploadProductMedia, type ProductMediaItem } from '../../../../api/product-media';
import type { CreativeThemeId, DesignProductProfile, SemanticAssetRoleId } from '../../model/types';

export type RequestedWireRole = 'hero' | 'packaging' | 'lifestyle' | 'artistic' | 'texture';

function makeClientKey(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${rand}`.slice(0, 120);
}

function normalizeProductPayload(product: DesignProductProfile): PutProductInputDto {
  const rawCategory = product.category.trim();
  const category: 'Skincare' | 'Cosmetics' =
    /cosmetic|makeup|son|phấn|trang điểm|compact|palette|lipstick|blush|foundation/i.test(rawCategory)
      ? 'Cosmetics'
      : 'Skincare';
  return {
    name: product.name.trim() || 'Beauty Product',
    brand: product.brand.trim() || 'Unspecified Brand',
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
  readonly existingProjectId: string | null;
  readonly product: DesignProductProfile;
  readonly signal?: AbortSignal;
}): Promise<{ readonly projectId: string; readonly campaign: DesignCampaignDto }> {
  const createFresh = async () => {
    const projectName = input.product.name.trim() || 'Design Generation Project';
    const created = await createDesignProject(projectName, makeClientKey('proj'), input.signal);
    await saveDesignProjectProduct(created.id, normalizeProductPayload(input.product), input.signal);
    const campaign = await ensureDesignCampaign(created.id, input.signal);
    return { projectId: created.id, campaign };
  };

  if (!input.existingProjectId) {
    return createFresh();
  }

  try {
    await saveDesignProjectProduct(input.existingProjectId, normalizeProductPayload(input.product), input.signal);
    const campaign = await ensureDesignCampaign(input.existingProjectId, input.signal);
    return { projectId: input.existingProjectId, campaign };
  } catch (err) {
    if (err instanceof PublicApiError && err.status === 404 && err.code === 'NOT_FOUND') {
      return createFresh();
    }
    throw err;
  }
}

export async function uploadLiveProductFile(input: {
  readonly projectId: string;
  readonly file: File;
  readonly isFirst: boolean;
  readonly signal?: AbortSignal;
}): Promise<ProductMediaItem> {
  return uploadProductMedia({
    projectId: input.projectId,
    file: input.file,
    role: input.isFirst ? 'hero' : 'gallery',
    idempotencyKey: makeClientKey('pm'),
    signal: input.signal,
  });
}

/**
 * Executes the explicit user-triggered S7.4C baseline confirmation sequence:
 * save Product -> PATCH referenceIds/primaryMediaId -> POST analyses -> read analysis job ->
 * POST confirm (decisions: []) -> read refreshed campaign with authoritative eligibility.
 */
export async function confirmLiveBaselineProduct(input: {
  readonly projectId: string;
  readonly campaign: DesignCampaignDto;
  readonly product: DesignProductProfile;
  readonly referenceIds: readonly string[];
  readonly primaryMediaId: string;
  readonly title?: string;
  readonly signal?: AbortSignal;
}): Promise<DesignCampaignDto> {
  await saveDesignProjectProduct(input.projectId, normalizeProductPayload(input.product), input.signal);

  const patched = await patchDesignDraft(
    input.campaign.draft.id,
    {
      expectedRevision: input.campaign.draft.revision,
      ...(input.title ? { title: input.title } : {}),
      referenceIds: [...input.referenceIds],
      primaryMediaId: input.primaryMediaId,
    },
    input.signal,
  );

  const analyzed = await analyzeDesignProduct(
    patched.id,
    patched.revision,
    makeClientKey('anl'),
    input.signal,
  );
  let analysisJob = await readDesignJob(analyzed.jobId, input.signal);
  const pollDeadline = Date.now() + 30_000;
  while (
    (analysisJob.state === 'QUEUED' || analysisJob.state === 'RUNNING')
    && Date.now() < pollDeadline
  ) {
    await new Promise<void>((resolveDelay, rejectDelay) => {
      const timer = setTimeout(resolveDelay, 150);
      if (input.signal) {
        const onAbort = () => {
          clearTimeout(timer);
          rejectDelay(input.signal!.reason ?? new Error('Analysis polling aborted.'));
        };
        if (input.signal.aborted) {
          onAbort();
          return;
        }
        input.signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    analysisJob = await readDesignJob(analyzed.jobId, input.signal);
  }
  if (analysisJob.state !== 'SUCCEEDED' || !analysisJob.analysisId) {
    throw new Error(
      analysisJob.error?.message
      || 'Baseline analysis did not complete with a valid analysisId.',
    );
  }

  try {
    await confirmDesignProduct(
      patched.id,
      {
        expectedRevision: patched.revision,
        analysisId: analysisJob.analysisId,
        decisions: [],
      },
      makeClientKey('cnf'),
      input.signal,
    );
  } catch (err) {
    if (err instanceof PublicApiError && err.code === 'DESIGN_CONFIRMATION_INCOMPLETE') {
      const analyzedCampaign = await readDesignCampaign(input.projectId, undefined, input.signal);
      const decisions = (analyzedCampaign.analysis?.facts ?? []).map(fact => ({
        factId: fact.factId,
        action: 'ACCEPT' as const,
      }));
      await confirmDesignProduct(
        patched.id,
        {
          expectedRevision: analyzedCampaign.draft.revision,
          analysisId: analysisJob.analysisId,
          decisions,
        },
        makeClientKey('cnf'),
        input.signal,
      );
    } else {
      throw err;
    }
  }

  return readDesignCampaign(input.projectId, undefined, input.signal);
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
  readonly title?: string;
  readonly signal?: AbortSignal;
}): Promise<DesignCampaignDto> {
  const settings = {
    themeId: input.themeId,
    requestedRoles: [...input.requestedRoles],
    // Marketing content generation is deferred in S7.4C/S7.5.
    includeContent: false as const,
    locale: 'vi-VN' as const,
    platform: 'instagram' as const,
    objective: 'awareness' as const,
  };
  try {
    await patchDesignDraft(
      input.campaign.draft.id,
      {
        expectedRevision: input.campaign.draft.revision,
        ...(input.title ? { title: input.title } : {}),
        settings,
      },
      input.signal,
    );
  } catch (err) {
    if (
      err instanceof PublicApiError
      && (err.status === 409 || err.code === 'DESIGN_REVISION_CONFLICT')
    ) {
      const latest = await readDesignCampaign(input.projectId, undefined, input.signal);
      await patchDesignDraft(
        latest.draft.id,
        {
          expectedRevision: latest.draft.revision,
          ...(input.title ? { title: input.title } : {}),
          settings,
        },
        input.signal,
      );
    } else {
      throw err;
    }
  }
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
  readonly acceptedFallbackRoles: readonly RequestedWireRole[];
  readonly idempotencyKey: string;
  readonly title?: string;
  readonly signal?: AbortSignal;
}): Promise<{ readonly accepted: DesignAcceptedDto; readonly refreshedCampaign: DesignCampaignDto }> {
  const needsSettingsPatch =
    input.campaign.draft.settings.themeId !== input.themeId
    || input.campaign.draft.settings.includeContent !== false
    || input.campaign.draft.settings.requestedRoles.join(',') !== input.requestedRoles.join(',');

  const currentCampaign = needsSettingsPatch
    ? await syncLiveDirectionDraft({
        projectId: input.projectId,
        campaign: input.campaign,
        themeId: input.themeId,
        requestedRoles: input.requestedRoles,
        title: input.title,
        signal: input.signal,
      })
    : input.campaign;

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

  const refreshedCampaign = await readDesignCampaign(
    input.projectId,
    accepted.generationId ?? undefined,
    input.signal,
  );

  return { accepted, refreshedCampaign };
}
