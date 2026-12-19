import type {
  DesignCampaignDto,
  DesignDecisionDto,
  DesignProfileRevisionResultDto,
  ProductDto,
  ProductProfileDto,
} from '@/api/design-generation';
import type { DesignProductProfile } from '../../model/types';

export type CanonicalProductCategory = 'Skincare' | 'Cosmetics';

export const CANONICAL_PRODUCT_CATEGORIES: readonly CanonicalProductCategory[] = [
  'Skincare',
  'Cosmetics',
];

export const CANONICAL_CATEGORY_LABELS: Readonly<Record<CanonicalProductCategory, string>> = {
  Skincare: 'Chăm sóc da',
  Cosmetics: 'Trang điểm & Mỹ phẩm',
};

export type ProductInfoWorkflowState =
  | 'before-analysis'
  | 'analyzing'
  | 'review-pending'
  | 'confirmed'
  | 'editing-confirmed'
  | 'error';

export interface ConfirmedProfileMeta {
  readonly profileId: string;
  readonly version: number;
  readonly confirmedAt: string;
  readonly canonicalCategory: CanonicalProductCategory;
  readonly productType: string | null;
}

export interface ResolvedConfirmedProduct {
  readonly productPatch: Partial<DesignProductProfile>;
  readonly canonicalCategory: CanonicalProductCategory;
  readonly productType: string | null;
}

type DesignAnalysisDto = NonNullable<DesignCampaignDto['analysis']>;

export function isCanonicalCategory(value: string): value is CanonicalProductCategory {
  return value === 'Skincare' || value === 'Cosmetics';
}

/**
 * Mirrors workflow-actions.normalizeProductPayload canonical mapping without weakening backend enum checks.
 */
export function inferCanonicalCategory(raw: string): CanonicalProductCategory {
  const trimmed = raw.trim();
  if (trimmed === 'Cosmetics') return 'Cosmetics';
  if (trimmed === 'Skincare') return 'Skincare';
  return /cosmetic|makeup|son|phấn|trang điểm|compact|palette|lipstick|blush|foundation/i.test(trimmed)
    ? 'Cosmetics'
    : 'Skincare';
}

/**
 * Formats canonical machine-readable category separately from localized label and optional productType.
 */
export function formatCategoryDisplay(
  rawCategory: string,
  productType?: string | null,
): {
  readonly canonical: CanonicalProductCategory;
  readonly localizedLabel: string;
  readonly productTypeLabel: string | null;
  readonly summaryText: string;
} {
  const canonical = inferCanonicalCategory(rawCategory);
  const localizedLabel = CANONICAL_CATEGORY_LABELS[canonical];
  const explicitType = productType?.trim() || '';
  const inferredType =
    !explicitType && rawCategory.trim() && !isCanonicalCategory(rawCategory.trim())
      ? rawCategory.trim()
      : '';
  const productTypeLabel =
    explicitType && !isCanonicalCategory(explicitType)
      ? explicitType
      : inferredType || null;
  const summaryText = productTypeLabel
    ? `${localizedLabel} (${canonical}) · ${productTypeLabel}`
    : `${localizedLabel} (${canonical})`;
  return {
    canonical,
    localizedLabel,
    productTypeLabel,
    summaryText,
  };
}

function dedupeTrimmed(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Deterministically resolves the confirmed product fields from the exact analysis + user decisions,
 * mirroring backend `validateAndResolveConfirmation` 1-to-1:
 * - ACCEPT applies the observed/inferred fact value
 * - CORRECT applies the user's exact correction
 * - REJECT (skip) never copies the rejected AI proposal into the confirmed profile
 * - Benefits are ONLY merged from existing user benefits + explicitly accepted/corrected benefit facts
 */
export function resolveConfirmedProductPatch(input: {
  readonly baseProduct: Pick<DesignProductProfile, 'name' | 'brand' | 'category' | 'description' | 'benefits'>;
  readonly analysis: DesignAnalysisDto;
  readonly decisions: readonly DesignDecisionDto[];
  readonly confirmedAt: string;
}): ResolvedConfirmedProduct {
  const factById = new Map(input.analysis.facts.map((fact) => [fact.factId, fact]));
  const scalarOverrides: Partial<Record<'name' | 'brand' | 'category' | 'summary' | 'productType', string>> = {};
  const addedBenefits: string[] = [];

  for (const decision of input.decisions) {
    if (decision.action === 'REJECT') continue;
    const fact = factById.get(decision.factId);
    if (!fact) continue;

    const resolvedValue = (decision.action === 'CORRECT' ? decision.value : fact.value).trim();
    if (!resolvedValue) continue;

    if (
      fact.field === 'name'
      || fact.field === 'brand'
      || fact.field === 'category'
      || fact.field === 'summary'
      || fact.field === 'productType'
    ) {
      scalarOverrides[fact.field] = resolvedValue;
    } else if (fact.field === 'benefits') {
      addedBenefits.push(resolvedValue);
    }
  }

  const name = scalarOverrides.name ?? input.baseProduct.name.trim();
  const brand = scalarOverrides.brand ?? input.baseProduct.brand.trim();
  const canonicalCategory: CanonicalProductCategory =
    scalarOverrides.category && isCanonicalCategory(scalarOverrides.category)
      ? scalarOverrides.category
      : inferCanonicalCategory(scalarOverrides.category ?? input.baseProduct.category);

  const baseType = !isCanonicalCategory(input.baseProduct.category.trim())
    ? input.baseProduct.category.trim()
    : '';
  const explicitProductType = scalarOverrides.productType ?? '';
  // If user explicitly switched canonical category without specifying a new productType, do not keep an outdated type
  const categoryChanged =
    Boolean(scalarOverrides.category)
    && inferCanonicalCategory(input.baseProduct.category) !== canonicalCategory;
  const productType = explicitProductType || (categoryChanged ? '' : baseType) || null;

  const description = scalarOverrides.summary ?? input.baseProduct.description.trim();
  const benefits = dedupeTrimmed([...input.baseProduct.benefits, ...addedBenefits]);

  return {
    canonicalCategory,
    productType,
    productPatch: {
      name,
      brand,
      category: productType ?? canonicalCategory,
      description,
      benefits,
      confirmed: true,
      confirmedAt: input.confirmedAt,
    },
  };
}

/**
 * Hydrates Product Information from the canonical persisted `ProductProfile`
 * (`GET /api/v1/product-profiles/{profileId}`).
 */
export function mapPersistedProfileToProduct(
  profile: ProductProfileDto,
  fallbackProduct?: ProductDto | null,
): ResolvedConfirmedProduct {
  const { facts } = profile;
  const canonicalCategory: CanonicalProductCategory = isCanonicalCategory(facts.category)
    ? facts.category
    : inferCanonicalCategory(facts.category);
  const rawType = facts.productType?.trim() || fallbackProduct?.productType?.trim() || '';
  const productType = rawType && !isCanonicalCategory(rawType) ? rawType : null;

  return {
    canonicalCategory,
    productType,
    productPatch: {
      name: facts.name.trim(),
      brand: facts.brand.trim(),
      category: productType ?? canonicalCategory,
      description: facts.summary.trim(),
      benefits: dedupeTrimmed(facts.benefits ?? []),
      confirmed: profile.status === 'approved',
      confirmedAt: profile.confirmedAt,
    },
  };
}

/**
 * Hydrates Product Information directly from the authoritative backend
 * `POST /api/v1/design-campaigns/{campaignId}/profile-revisions` response.
 */
export function mapRevisionResultToProduct(
  result: DesignProfileRevisionResultDto,
): ResolvedConfirmedProduct {
  const { approvedFacts, profile } = result;
  const canonicalCategory: CanonicalProductCategory = isCanonicalCategory(approvedFacts.category)
    ? approvedFacts.category
    : inferCanonicalCategory(approvedFacts.category);
  const rawType = approvedFacts.productType?.trim() || '';
  const productType = rawType && !isCanonicalCategory(rawType) ? rawType : null;

  return {
    canonicalCategory,
    productType,
    productPatch: {
      name: approvedFacts.name.trim(),
      brand: approvedFacts.brand.trim(),
      category: productType ?? canonicalCategory,
      description: approvedFacts.summary.trim(),
      benefits: dedupeTrimmed(approvedFacts.benefits ?? []),
      confirmed: true,
      confirmedAt: profile.confirmedAt,
    },
  };
}

export type IdentityDiscrepancyStatus = 'match' | 'conflict' | null;

function normalizeIdentityText(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Compares an AI-observed identity fact against user-provided Brand / Product Name / Category.
 * Never flags missing or empty values as a conflict; never mutates user input.
 */
export function detectIdentityDiscrepancy(
  fact: { readonly field: string; readonly value: string },
  userProduct?: Pick<DesignProductProfile, 'brand' | 'name' | 'category'> | null,
): { readonly status: IdentityDiscrepancyStatus; readonly userValue: string | null } {
  if (!userProduct) return { status: null, userValue: null };
  const observed = fact.value.trim();
  if (!observed) return { status: null, userValue: null };

  if (fact.field === 'brand') {
    const userBrand = userProduct.brand.trim();
    if (!userBrand) return { status: null, userValue: null };
    return {
      status: normalizeIdentityText(observed) === normalizeIdentityText(userBrand) ? 'match' : 'conflict',
      userValue: userBrand,
    };
  }

  if (fact.field === 'name') {
    const userName = userProduct.name.trim();
    if (!userName) return { status: null, userValue: null };
    return {
      status: normalizeIdentityText(observed) === normalizeIdentityText(userName) ? 'match' : 'conflict',
      userValue: userName,
    };
  }

  if (fact.field === 'category') {
    const userCategory = userProduct.category.trim();
    if (!userCategory) return { status: null, userValue: null };
    const userCanonical = inferCanonicalCategory(userCategory);
    const observedCanonical = inferCanonicalCategory(observed);
    return {
      status: userCanonical === observedCanonical ? 'match' : 'conflict',
      userValue: `${CANONICAL_CATEGORY_LABELS[userCanonical]} (${userCanonical})`,
    };
  }

  return { status: null, userValue: null };
}

/**
 * Pure workflow state selector for the Product Information workspace (States A-F).
 */
export function deriveProductInfoWorkflowState(input: {
  readonly isAnalyzing: boolean;
  readonly needsReview: boolean;
  readonly confirmed: boolean;
  readonly isEditingConfirmed: boolean;
  readonly hasError: boolean;
}): ProductInfoWorkflowState {
  if (input.isAnalyzing) return 'analyzing';
  if (input.needsReview) return 'review-pending';
  if (input.confirmed) {
    return input.isEditingConfirmed ? 'editing-confirmed' : 'confirmed';
  }
  if (input.hasError) return 'error';
  return 'before-analysis';
}
