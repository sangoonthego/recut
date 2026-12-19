import type { DesignCampaignDto, DesignDecisionDto } from '@/api/design-generation';

export type DesignAnalysisDto = NonNullable<DesignCampaignDto['analysis']>;
export type DesignFactItemDto = DesignAnalysisDto['facts'][number];
export type DesignFactFieldKey = DesignFactItemDto['field'];
export type DesignReferenceDto = DesignCampaignDto['references'][number];

export type ProductReviewGroupId = 'identity' | 'visual' | 'details' | 'missing';

export interface ProductReviewGroup {
  readonly id: ProductReviewGroupId;
  readonly title: string;
  readonly facts: readonly DesignFactItemDto[];
  readonly missingFields: readonly DesignFactFieldKey[];
}

export type ReviewSelection =
  | { readonly kind: 'fact'; readonly factId: string }
  | { readonly kind: 'missing'; readonly field: DesignFactFieldKey };

export interface ReviewProgressSummary {
  readonly reviewed: number;
  readonly total: number;
  readonly percent: number;
  readonly complete: boolean;
}

export const PRODUCT_FACT_LABELS: Readonly<Record<DesignFactFieldKey, string>> = {
  name: 'Tên sản phẩm',
  brand: 'Thương hiệu',
  category: 'Danh mục',
  summary: 'Mô tả',
  productType: 'Loại sản phẩm',
  benefits: 'Công dụng',
  ingredients: 'Thành phần',
  claims: 'Công bố',
  usps: 'Điểm khác biệt',
  useCases: 'Cách dùng',
  targetAudience: 'Đối tượng',
  container: 'Vật chứa',
  label: 'Nhãn',
  packaging: 'Bao bì',
  cap: 'Nắp',
  materials: 'Chất liệu',
  colors: 'Màu sắc',
};

/** Exact backend EDITABLE_CORRECTION_FIELDS allowlist; never diverges from confirmation rules. */
export const EDITABLE_PRODUCT_FACT_FIELDS: ReadonlySet<DesignFactFieldKey> = new Set<DesignFactFieldKey>([
  'name',
  'brand',
  'category',
  'summary',
  'container',
  'label',
  'packaging',
  'cap',
  'materials',
  'colors',
]);

const IDENTITY_FIELDS: ReadonlySet<DesignFactFieldKey> = new Set<DesignFactFieldKey>([
  'name',
  'brand',
  'category',
  'productType',
  'summary',
]);

const VISUAL_FIELDS: ReadonlySet<DesignFactFieldKey> = new Set<DesignFactFieldKey>([
  'container',
  'cap',
  'label',
  'packaging',
  'materials',
  'colors',
]);

export function isFactEditable(field: DesignFactFieldKey): boolean {
  return EDITABLE_PRODUCT_FACT_FIELDS.has(field);
}

export function isDecisionComplete(decision: DesignDecisionDto | undefined): boolean {
  if (!decision) return false;
  return decision.action !== 'CORRECT' || decision.value.trim().length > 0;
}

export function isCategoryEnumWarning(
  fact: DesignFactItemDto,
  decision: DesignDecisionDto | undefined,
): boolean {
  if (fact.field !== 'category' || !decision) return false;
  if (decision.action === 'REJECT') return false;
  const effectiveValue = (decision.action === 'CORRECT' ? decision.value : fact.value).trim();
  if (!effectiveValue) return false;
  return effectiveValue !== 'Skincare' && effectiveValue !== 'Cosmetics';
}

export function computeReviewProgress(
  analysis: DesignAnalysisDto,
  decisions: readonly DesignDecisionDto[],
): ReviewProgressSummary {
  const byId = new Map(decisions.map((d) => [d.factId, d]));
  const total = analysis.facts.length;
  let reviewed = 0;
  for (const fact of analysis.facts) {
    if (isDecisionComplete(byId.get(fact.factId))) {
      reviewed += 1;
    }
  }
  const percent = total > 0 ? Math.round((reviewed / total) * 100) : 100;
  return {
    reviewed,
    total,
    percent,
    complete: total > 0 ? reviewed === total : true,
  };
}

/**
 * Pure presentation grouping over canonical analysis facts and missingFields.
 * Guarantees every analyzed fact appears exactly once and deduplicates missingFields
 * against already-present fact fields.
 */
export function groupProductReviewItems(analysis: DesignAnalysisDto): readonly ProductReviewGroup[] {
  const identityFacts: DesignFactItemDto[] = [];
  const visualFacts: DesignFactItemDto[] = [];
  const detailFacts: DesignFactItemDto[] = [];
  const presentFields = new Set<DesignFactFieldKey>();

  for (const fact of analysis.facts) {
    presentFields.add(fact.field);
    if (IDENTITY_FIELDS.has(fact.field)) {
      identityFacts.push(fact);
    } else if (VISUAL_FIELDS.has(fact.field)) {
      visualFacts.push(fact);
    } else {
      detailFacts.push(fact);
    }
  }

  const uniqueMissing: DesignFactFieldKey[] = [];
  const seenMissing = new Set<DesignFactFieldKey>();
  for (const field of analysis.missingFields) {
    if (presentFields.has(field) || seenMissing.has(field)) continue;
    seenMissing.add(field);
    uniqueMissing.push(field);
  }

  const groups: ProductReviewGroup[] = [];
  if (identityFacts.length > 0) {
    groups.push({ id: 'identity', title: 'Nhận diện sản phẩm', facts: identityFacts, missingFields: [] });
  }
  if (visualFacts.length > 0) {
    groups.push({ id: 'visual', title: 'Đặc điểm hình ảnh', facts: visualFacts, missingFields: [] });
  }
  if (detailFacts.length > 0) {
    groups.push({ id: 'details', title: 'Thông tin bổ sung', facts: detailFacts, missingFields: [] });
  }
  if (uniqueMissing.length > 0) {
    groups.push({ id: 'missing', title: 'Thông tin chưa xác định', facts: [], missingFields: uniqueMissing });
  }
  return groups;
}

export function resolveSelectedReviewTarget(
  analysis: DesignAnalysisDto,
  groups: readonly ProductReviewGroup[],
  current: ReviewSelection | null,
): ReviewSelection | null {
  if (current) {
    if (current.kind === 'fact' && analysis.facts.some((f) => f.factId === current.factId)) {
      return current;
    }
    if (
      current.kind === 'missing'
      && groups.some((g) => g.missingFields.includes(current.field))
    ) {
      return current;
    }
  }
  for (const group of groups) {
    if (group.facts.length > 0) {
      return { kind: 'fact', factId: group.facts[0].factId };
    }
    if (group.missingFields.length > 0) {
      return { kind: 'missing', field: group.missingFields[0] };
    }
  }
  return null;
}

export function extractUniqueEvidenceMediaIds(fact: DesignFactItemDto): readonly string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const entry of fact.evidence) {
    if (!entry.mediaId || seen.has(entry.mediaId)) continue;
    seen.add(entry.mediaId);
    ordered.push(entry.mediaId);
  }
  return ordered;
}
