import { hasForbiddenMedicalOrAbsoluteClaim } from './grounding';
import {
  DesignDomainError,
  type DesignProductEvidence,
  type DesignProductFacts,
  type DesignProfileFieldChanges,
  type ProfileRevisionClassification,
} from './model';

export type EditableProfileRevisionField = 'name' | 'brand' | 'category' | 'productType' | 'summary' | 'benefits';

export interface EvaluatedProfileRevision {
  readonly classification: ProfileRevisionClassification;
  readonly reanalyzeRequired: boolean;
  readonly changedFields: readonly EditableProfileRevisionField[];
  readonly reason: string | null;
  readonly nextFacts: DesignProductFacts;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'for', 'with', 'of', 'in', 'on', 'to', 'by',
  'ml', 'fl', 'oz', 'g', 'gr', 'mg', 'l',
  'san', 'pham', 'chai', 'lo', 'hop', 'tuyp', 'dung', 'tich',
]);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function significantTokens(value: string): string[] {
  return normalizeText(value)
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STOP_WORDS.has(token) && !/^\d+$/.test(token));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

function dedupeStrings(values: readonly string[]): string[] {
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
 * Conservative brand identity compatibility check:
 * - Case, punctuation, spacing, or minor spelling fix (<=2 edits on >=5-char brand, or shared primary tokens) -> compatible.
 * - Switching to a different brand (e.g. "Good Molecules" -> "CeraVe") -> materially incompatible.
 */
function isBrandCompatible(previous: string, next: string): boolean {
  const normPrev = normalizeText(previous);
  const normNext = normalizeText(next);
  if (normPrev === normNext) return true;
  if (!normPrev || !normNext) return false;
  if (normPrev.replace(/\s+/g, '') === normNext.replace(/\s+/g, '')) return true;

  const maxLen = Math.max(normPrev.length, normNext.length);
  const dist = levenshtein(normPrev, normNext);
  if (maxLen >= 5 && dist <= 2) return true;

  const prevTokens = significantTokens(previous);
  const nextTokens = significantTokens(next);
  if (prevTokens.length === 0 || nextTokens.length === 0) return false;
  const prevSet = new Set(prevTokens);
  const overlap = nextTokens.filter((t) => prevSet.has(t)).length;
  const minTokens = Math.min(prevTokens.length, nextTokens.length);
  return overlap === minTokens && Math.max(prevTokens.length, nextTokens.length) <= minTokens + 1;
}

/**
 * Conservative product name identity compatibility check:
 * - Case, punctuation, spacing, volume/size suffix, or minor spelling correction -> compatible.
 * - Changing to a different product (e.g. "Discoloration Correcting Serum" -> "Daily Moisturizing Lotion") -> incompatible.
 */
function isProductNameCompatible(previous: string, next: string): boolean {
  const normPrev = normalizeText(previous);
  const normNext = normalizeText(next);
  if (normPrev === normNext) return true;
  if (!normPrev || !normNext) return false;
  if (normPrev.includes(normNext) || normNext.includes(normPrev)) {
    const shorter = Math.min(normPrev.length, normNext.length);
    if (shorter >= 4) return true;
  }

  const maxLen = Math.max(normPrev.length, normNext.length);
  const dist = levenshtein(normPrev, normNext);
  if (maxLen >= 6 && dist <= 3) return true;

  const prevTokens = significantTokens(previous);
  const nextTokens = significantTokens(next);
  if (prevTokens.length === 0 || nextTokens.length === 0) return false;

  const prevSet = new Set(prevTokens);
  let matched = 0;
  for (const token of nextTokens) {
    if (prevSet.has(token) || prevTokens.some((pt) => pt.length >= 4 && token.length >= 4 && levenshtein(pt, token) <= 1)) {
      matched += 1;
    }
  }
  const minCount = Math.min(prevTokens.length, nextTokens.length);
  return matched >= Math.ceil(minCount * 0.6);
}

/**
 * Conservative productType compatibility check:
 * - Adding productType where previously absent, or formatting/synonym refinement with shared token -> compatible.
 * - Switching between two distinct non-empty product types (e.g. "Serum" -> "Lipstick") -> incompatible.
 */
function isProductTypeCompatible(previous: string | undefined, next: string | undefined): boolean {
  const normPrev = normalizeText(previous ?? '');
  const normNext = normalizeText(next ?? '');
  if (!normPrev || !normNext) return true;
  if (normPrev === normNext) return true;
  if (normPrev.includes(normNext) || normNext.includes(normPrev)) return true;
  const maxLen = Math.max(normPrev.length, normNext.length);
  if (maxLen >= 5 && levenshtein(normPrev, normNext) <= 2) return true;
  const prevTokens = new Set(significantTokens(previous ?? ''));
  return significantTokens(next ?? '').some((token) => prevTokens.has(token));
}

function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, idx) => value === b[idx]);
}

/**
 * Backend-authoritative deterministic classifier & validator for lightweight ProductProfile revisions.
 * Never relies on client-provided flags or additional AI calls.
 */
export function evaluateProductProfileRevision(input: {
  readonly baseFacts: DesignProductFacts;
  readonly changes: DesignProfileFieldChanges;
}): EvaluatedProfileRevision {
  const { baseFacts, changes } = input;

  const nextName = changes.name !== undefined ? changes.name.trim() : baseFacts.name.trim();
  const nextBrand = changes.brand !== undefined ? changes.brand.trim() : baseFacts.brand.trim();
  const nextCategory = changes.category ?? baseFacts.category;
  const nextProductType =
    changes.productType === undefined
      ? baseFacts.productType?.trim() || undefined
      : changes.productType === null
        ? undefined
        : changes.productType.trim() || undefined;
  const rawNextSummary =
    changes.summary !== undefined ? changes.summary.trim() : baseFacts.summary.trim();
  const nextSummary = rawNextSummary || `${nextBrand} ${nextName}`.trim();
  const nextBenefits =
    changes.benefits !== undefined
      ? dedupeStrings(changes.benefits)
      : [...baseFacts.benefits];

  if (!nextName || !nextBrand) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      'Confirmed product profile requires non-empty brand and product name.',
    );
  }
  if (nextCategory !== 'Skincare' && nextCategory !== 'Cosmetics') {
    throw new DesignDomainError(
      'DESIGN_FACT_NOT_PERMITTED',
      'Category must be Skincare or Cosmetics.',
    );
  }

  for (const [field, value] of [
    ['name', nextName],
    ['brand', nextBrand],
    ['summary', nextSummary],
    ...(nextProductType ? [['productType', nextProductType]] : []),
  ] as const) {
    if (hasForbiddenMedicalOrAbsoluteClaim(value)) {
      throw new DesignDomainError(
        'DESIGN_FACT_NOT_PERMITTED',
        `Proposed value for ${field} contains an unsupported medical or absolute claim.`,
      );
    }
  }
  for (const benefit of nextBenefits) {
    if (hasForbiddenMedicalOrAbsoluteClaim(benefit)) {
      throw new DesignDomainError(
        'DESIGN_FACT_NOT_PERMITTED',
        'Proposed benefit contains an unsupported medical or absolute claim.',
      );
    }
  }

  const changedFields: EditableProfileRevisionField[] = [];
  if (nextName !== baseFacts.name.trim()) changedFields.push('name');
  if (nextBrand !== baseFacts.brand.trim()) changedFields.push('brand');
  if (nextCategory !== baseFacts.category) changedFields.push('category');
  if ((nextProductType ?? '') !== (baseFacts.productType?.trim() ?? '')) changedFields.push('productType');
  if (nextSummary !== baseFacts.summary.trim()) changedFields.push('summary');
  if (!sameStringList(nextBenefits, baseFacts.benefits)) changedFields.push('benefits');

  if (changedFields.length === 0) {
    return {
      classification: 'NO_CHANGE',
      reanalyzeRequired: false,
      changedFields: [],
      reason: null,
      nextFacts: baseFacts,
    };
  }

  // Class C — Material identity or semantic changes require re-analysis (conservative policy)
  const materialReasons: string[] = [];
  if (changedFields.includes('category')) {
    materialReasons.push('danh mục chuẩn (Skincare / Cosmetics)');
  }
  if (changedFields.includes('brand') && !isBrandCompatible(baseFacts.brand, nextBrand)) {
    materialReasons.push('thương hiệu sản phẩm');
  }
  if (changedFields.includes('name') && !isProductNameCompatible(baseFacts.name, nextName)) {
    materialReasons.push('tên sản phẩm cốt lõi');
  }
  if (changedFields.includes('productType') && !isProductTypeCompatible(baseFacts.productType, nextProductType)) {
    materialReasons.push('loại sản phẩm');
  }

  if (materialReasons.length > 0) {
    return {
      classification: 'MATERIAL_IDENTITY_CHANGE',
      reanalyzeRequired: true,
      changedFields,
      reason: `Thay đổi ${materialReasons.join(', ')} làm thay đổi danh tính sản phẩm so với bằng chứng ảnh hiện tại. Cần phân tích lại ảnh để tiếp tục.`,
      nextFacts: baseFacts,
    };
  }

  // Accurate evidence provenance: retain existing evidence ONLY for unchanged fields;
  // replace modified fields with explicit user-claim provenance (never misrepresenting VLM observations).
  const changedSet = new Set<string>(changedFields);
  const preservedEvidence: DesignProductEvidence[] = baseFacts.evidence.filter((entry) => {
    if (entry.field === 'benefits' && changedSet.has('benefits')) {
      return nextBenefits.includes(entry.value);
    }
    return !changedSet.has(entry.field);
  });

  if (changedSet.has('name')) {
    preservedEvidence.push({ field: 'name', value: nextName, source: 'user-claim' });
  }
  if (changedSet.has('brand')) {
    preservedEvidence.push({ field: 'brand', value: nextBrand, source: 'user-claim' });
  }
  if (changedSet.has('summary')) {
    preservedEvidence.push({ field: 'summary', value: nextSummary, source: 'user-claim' });
  }
  if (changedSet.has('productType') && nextProductType) {
    preservedEvidence.push({ field: 'productType', value: nextProductType, source: 'user-claim' });
  }
  if (changedSet.has('benefits')) {
    const existingBenefitValues = new Set(
      preservedEvidence.filter((e) => e.field === 'benefits').map((e) => e.value),
    );
    for (const benefit of nextBenefits) {
      if (!existingBenefitValues.has(benefit)) {
        preservedEvidence.push({ field: 'benefits', value: benefit, source: 'user-claim' });
      }
    }
  }

  const nextFacts: DesignProductFacts = {
    ...baseFacts,
    name: nextName,
    brand: nextBrand,
    category: nextCategory,
    summary: nextSummary,
    ...(nextProductType ? { productType: nextProductType } : {}),
    benefits: nextBenefits,
    evidence: preservedEvidence,
  };
  if (!nextProductType) {
    delete (nextFacts as { productType?: string }).productType;
  }

  const onlyAdditions = changedFields.every((field) =>
    field === 'benefits'
    || (field === 'summary' && !baseFacts.summary.trim())
    || (field === 'productType' && !baseFacts.productType?.trim()),
  );

  return {
    classification: onlyAdditions ? 'USER_ADDITION' : 'TEXTUAL_CORRECTION',
    reanalyzeRequired: false,
    changedFields,
    reason: null,
    nextFacts,
  };
}
