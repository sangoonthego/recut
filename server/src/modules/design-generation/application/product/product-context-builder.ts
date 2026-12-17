import type {
  DesignCampaignDraftRecord,
  DesignConfirmedProfileRecord,
} from '../../domain/draft/draft-state';
import { sha256Hex } from '../../domain/media';
import type { OwnedProjectProductInfo } from '../ports/project-product-reader';

function normalizeCanonicalCategory(raw: string | null): 'Skincare' | 'Cosmetics' {
  const value = (raw ?? '').trim();
  if (value === 'Cosmetics' || /cosmetic|makeup|lipstick|blush|foundation|concealer|mascara|compact|palette|powder/i.test(value)) {
    return 'Cosmetics';
  }
  return 'Skincare';
}

/**
 * Builds a schema-valid S7.2 CreativeContext from user-entered product fields and explicit
 * baseline confirmation provenance (`provider: 'baseline'`, `simulated: true`).
 * Never fabricates ingredients, claims, or VLM visual observations.
 */
export function buildConfirmedCreativeContext(input: {
  readonly generationId: string;
  readonly draft: DesignCampaignDraftRecord;
  readonly product: OwnedProjectProductInfo;
  readonly profile: DesignConfirmedProfileRecord;
}): Readonly<Record<string, unknown>> {
  const brand = input.product.brand?.trim() || 'Unspecified Brand';
  const name = input.product.name?.trim() || input.draft.title || 'Beauty Product';
  const category = normalizeCanonicalCategory(input.product.category);
  const productType = (input.product.category?.trim() || 'skincare product').toLowerCase();
  const summary = input.product.summary?.trim() || `${brand} ${name}`.trim();
  const snapshotDigest = sha256Hex(
    Buffer.from(
      JSON.stringify({
        generationId: input.generationId,
        identityDigest: input.profile.identityDigest,
        settings: input.draft.settings,
      }),
      'utf8',
    ),
  );

  return Object.freeze({
    generationId: input.generationId,
    snapshotDigest,
    visualProfileId: input.profile.visualProfileId,
    visualFacts: [],
    approvedFacts: [],
    settings: {
      themeId: input.draft.settings.themeId,
      requestedRoles: [...input.draft.settings.requestedRoles],
      includeContent: input.draft.settings.includeContent,
      locale: input.draft.settings.locale,
      platform: input.draft.settings.platform,
      objective: input.draft.settings.objective,
    },
    profile: {
      id: input.profile.id,
      projectId: input.draft.projectId,
      productId: input.product.productId,
      version: input.profile.version,
      status: 'approved',
      confirmedAt: input.profile.confirmedAt,
      facts: {
        brand,
        name,
        category,
        productType,
        summary,
        benefits: [],
        usps: [],
        ingredients: [],
        claims: [],
        useCases: [],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'baseline',
        modelVersion: 'baseline-no-vlm-v1',
        promptVersion: 'v1',
        configurationVersion: 'v1',
        inputDigest: input.profile.identityDigest,
        simulated: true,
        createdAt: input.profile.confirmedAt,
      },
    },
  });
}

