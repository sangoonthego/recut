import type {
  DesignCampaignDto,
  DesignDecisionDto,
  DesignProductIntelligenceDto,
} from '@/api/design-generation';

export type DesignAnalysisDto = NonNullable<DesignCampaignDto['analysis']>;
export type DesignFactItemDto = DesignAnalysisDto['facts'][number];
export type DesignFactFieldKey = DesignFactItemDto['field'];
export type DesignReferenceDto = DesignCampaignDto['references'][number];

export type VisualDnaObservationDto = NonNullable<
  NonNullable<DesignProductIntelligenceDto['visualDna']>['observations']
>[number];
export type LockedConstraintDto = NonNullable<
  NonNullable<DesignProductIntelligenceDto['fidelityConstraints']>['locked']
>[number];
export type FlexibleConstraintDto = NonNullable<
  NonNullable<DesignProductIntelligenceDto['fidelityConstraints']>['flexible']
>[number];
export type PhotographyItemDto = NonNullable<
  DesignProductIntelligenceDto['photographyIntelligence']
>[number];

export type ProductReviewGroupId =
  | 'identity'
  | 'visual'
  | 'fidelity'
  | 'photography'
  | 'details'
  | 'missing';

export interface ProductReviewGroup {
  readonly id: ProductReviewGroupId;
  readonly title: string;
  readonly facts: readonly DesignFactItemDto[];
  readonly missingFields: readonly DesignFactFieldKey[];
}

export type ReviewSelection =
  | { readonly kind: 'fact'; readonly factId: string }
  | { readonly kind: 'missing'; readonly field: DesignFactFieldKey }
  | { readonly kind: 'visual_dna'; readonly observationId: string }
  | { readonly kind: 'locked_constraint'; readonly constraintId: string }
  | { readonly kind: 'flexible_constraint'; readonly constraintId: string }
  | { readonly kind: 'photography'; readonly itemId: string };

export type DerivedConsistencyStatus =
  | 'VALID'
  | 'STALE_DUE_TO_CORRECTION'
  | 'INVALIDATED_BY_REJECTION';

export interface ClientDerivedConsistency {
  readonly status: DerivedConsistencyStatus;
  readonly affectedFactIds: readonly string[];
  readonly note?: string;
}

export const VISUAL_DNA_GROUP_LABELS: Readonly<Record<VisualDnaObservationDto['group'], string>> = {
  geometry_silhouette: 'Hình dáng & đường nét',
  packaging_anatomy: 'Cấu trúc bao bì',
  label_anatomy: 'Bố cục nhãn',
  color_identity: 'Hệ màu sản phẩm',
  material_appearance: 'Bề mặt & chất liệu',
  product_texture: 'Kết cấu sản phẩm',
  distinctive_features: 'Đặc trưng nhận diện',
};

export const PHOTOGRAPHY_ASPECT_LABELS: Readonly<Record<PhotographyItemDto['aspect'], string>> = {
  lighting: 'Ánh sáng',
  reflection_management: 'Kiểm soát phản xạ',
  camera_angle: 'Góc máy',
  contrast_readability: 'Tương phản & khả năng đọc',
  composition: 'Bố cục',
};

const VISUAL_GROUP_TO_FACT_FIELDS: Readonly<
  Record<VisualDnaObservationDto['group'], readonly DesignFactFieldKey[]>
> = {
  geometry_silhouette: ['container', 'cap'],
  packaging_anatomy: ['container', 'cap', 'packaging'],
  label_anatomy: ['label', 'name', 'brand'],
  color_identity: ['colors'],
  material_appearance: ['materials', 'container'],
  product_texture: ['summary'],
  distinctive_features: ['container', 'label', 'packaging', 'cap', 'colors'],
};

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

/**
 * Centralized Vietnamese display labels for CELR V2.1 observation attributes,
 * fidelity constraint keys (locked & flexible), and photography/unknown keys.
 * Internal schema keys remain untouched; this mapping is presentation-only.
 */
export const CELR_ATTRIBUTE_DISPLAY_LABELS: Readonly<Record<string, string>> = {
  // Core CELR V2.1 observation & fidelity attributes
  brand_visible: 'Thương hiệu và logo',
  brand: 'Thương hiệu',
  brand_text: 'Thương hiệu trên nhãn',
  brand_logo: 'Logo thương hiệu',
  logo: 'Logo thương hiệu',
  product_name_visible: 'Tên sản phẩm trên nhãn',
  product_name: 'Tên sản phẩm',
  name: 'Tên sản phẩm',
  product_type: 'Loại sản phẩm',
  producttype: 'Loại sản phẩm',
  container_geometry: 'Hình dáng và tỷ lệ chai',
  container_shape: 'Hình dáng thân chai',
  container: 'Hình dáng và vật chứa',
  bottle_shape: 'Hình dáng chai',
  geometry: 'Hình dáng và tỷ lệ',
  silhouette: 'Đường nét tổng thể',
  geometry_silhouette: 'Hình dáng và đường nét',
  proportions: 'Tỷ lệ sản phẩm',
  shape: 'Hình dáng sản phẩm',
  container_color: 'Màu sắc thân chai',
  bottle_color: 'Màu sắc thân chai',
  container_material: 'Chất liệu thân chai',
  bottle_material: 'Chất liệu thân chai',
  material: 'Chất liệu',
  materials: 'Chất liệu',
  material_appearance: 'Bề mặt và chất liệu',
  cap_applicator: 'Nắp chai và dụng cụ lấy sản phẩm',
  cap_and_applicator: 'Nắp chai và dụng cụ lấy sản phẩm',
  cap: 'Nắp sản phẩm',
  closure: 'Nắp đóng mở',
  applicator: 'Dụng cụ lấy sản phẩm',
  dropper: 'Ống nhỏ giọt',
  pump: 'Đầu bơm sản phẩm',
  packaging_outer: 'Bao bì và hộp ngoài',
  packaging: 'Bao bì sản phẩm',
  outer_box: 'Hộp giấy bên ngoài',
  secondary_packaging: 'Bao bì hộp ngoài',
  packaging_anatomy: 'Cấu trúc bao bì',
  retail_box: 'Hộp bán lẻ',
  box: 'Hộp sản phẩm',
  label_layout: 'Bố cục nhãn và đồ họa',
  label_anatomy: 'Bố cục nhãn',
  label_design: 'Thiết kế nhãn',
  label: 'Nhãn sản phẩm',
  label_text: 'Nội dung trên nhãn',
  visible_label_text: 'Nội dung trên nhãn',
  label_typography: 'Kiểu chữ trên nhãn',
  typography: 'Kiểu chữ trên nhãn',
  color_palette: 'Bảng màu sản phẩm',
  color_identity: 'Hệ màu sản phẩm',
  dominant_colors: 'Màu sắc chủ đạo',
  colors: 'Màu sắc sản phẩm',
  surface_finish: 'Độ bóng và hoàn thiện bề mặt',
  finish: 'Hoàn thiện bề mặt',
  reflectivity: 'Độ phản xạ bề mặt',
  liquid_color: 'Màu dung dịch bên trong',
  contents_color: 'Màu dung dịch bên trong',
  formula_color: 'Màu chất sản phẩm',
  serum_color: 'Màu tinh chất',
  product_texture: 'Kết cấu sản phẩm',
  liquid_texture: 'Kết cấu dung dịch',
  formula_texture: 'Kết cấu sản phẩm',
  texture: 'Kết cấu sản phẩm',
  distinctive_features: 'Đặc trưng nhận diện nổi bật',
  distinctive: 'Đặc trưng nhận diện',
  graphic_elements: 'Chi tiết đồ họa nhận diện',
  visual_signature: 'Dấu ấn nhận diện',
  // Common flexible fidelity & scene constraints
  lighting: 'Ánh sáng',
  lighting_setup: 'Thiết lập ánh sáng',
  studio_lighting: 'Ánh sáng studio',
  reflection_management: 'Kiểm soát phản xạ',
  reflections: 'Phản xạ bề mặt',
  specular_highlights: 'Điểm sáng phản chiếu',
  camera_angle: 'Góc máy',
  camera: 'Góc máy và khung hình',
  perspective: 'Góc nhìn',
  framing: 'Khung hình',
  contrast_readability: 'Tương phản và khả năng đọc',
  readability: 'Khả năng đọc nhãn',
  composition: 'Bố cục ảnh',
  layout: 'Bố cục',
  background: 'Phông nền',
  backdrop: 'Phông nền',
  setting: 'Bối cảnh chụp',
  environment: 'Bối cảnh xung quanh',
  scene: 'Bối cảnh',
  props: 'Đạo cụ trang trí',
  styling_props: 'Đạo cụ tạo kiểu',
  supporting_props: 'Đạo cụ phụ trợ',
  decorative_elements: 'Chi tiết trang trí',
  shadows: 'Đổ bóng',
  shadow_behavior: 'Đổ bóng',
  // Additional product metadata & unknown fields
  volume: 'Dung tích sản phẩm',
  visible_volume: 'Dung tích hiển thị',
  volume_unit_consistency_review: 'Tính nhất quán đơn vị dung tích',
  net_weight: 'Khối lượng tịnh',
  size: 'Kích thước sản phẩm',
  back_label: 'Mặt sau nhãn',
  rear_view: 'Mặt sau sản phẩm',
  back_of_packaging: 'Mặt sau bao bì',
  bottom_view: 'Đáy sản phẩm',
  base: 'Phần đáy sản phẩm',
  batch_code: 'Mã lô sản xuất',
  ingredients: 'Thành phần',
  ingredients_list: 'Bảng thành phần',
  benefits: 'Công dụng',
  key_benefits: 'Công dụng nổi bật',
  claims: 'Công bố',
  usps: 'Điểm khác biệt',
  use_cases: 'Cách dùng',
  usage: 'Cách dùng',
  target_audience: 'Đối tượng sử dụng',
  category: 'Danh mục',
  summary: 'Mô tả',
  description: 'Mô tả sản phẩm',
};

const NON_DISPLAY_ASCII_TOKEN_PATTERN = /^[A-Za-z0-9_.-]+$/;

function lookupAllowlistedAttributeLabel(trimmed: string): string | null {
  if (trimmed in PRODUCT_FACT_LABELS) {
    return PRODUCT_FACT_LABELS[trimmed as DesignFactFieldKey];
  }

  const snakeNormalized = trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (snakeNormalized in CELR_ATTRIBUTE_DISPLAY_LABELS) {
    return CELR_ATTRIBUTE_DISPLAY_LABELS[snakeNormalized];
  }

  return null;
}

/**
 * Strict allowlist lookup for fields known to contain technical attribute keys
 * (e.g. missingFields, unknownFields). Any unmapped key — including single-word
 * keys such as `opacity` or `viscosity` — returns the Vietnamese fallback.
 */
export function resolveTechnicalAttributeKey(
  raw: string,
  fallback = 'Thuộc tính sản phẩm',
): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return lookupAllowlistedAttributeLabel(trimmed) ?? fallback;
}

/**
 * Formats a CELR attribute label that may arrive either as a technical key or as
 * already-localized human-readable Vietnamese display text.
 * - Allowlisted technical keys always resolve to their canonical Vietnamese label.
 * - Unmapped technical tokens (including single-word ASCII keys like `opacity` or
 *   `viscosity`, as well as `snake_case` / `camelCase` / `kebab-case`) return `fallback`.
 * - Legitimate human-readable display text (multi-word or Vietnamese phrases) is preserved.
 */
export function formatCelrAttributeLabel(
  raw: string,
  fallback = 'Thuộc tính sản phẩm',
): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;

  const mapped = lookupAllowlistedAttributeLabel(trimmed);
  if (mapped) return mapped;

  if (NON_DISPLAY_ASCII_TOKEN_PATTERN.test(trimmed)) {
    return fallback;
  }

  return trimmed;
}

const OBSERVATION_ID_TOKEN_RE = /^(?:o\d{1,2}|obs[_-][a-z0-9_-]+)$/i;
const INLINE_OBSERVATION_ID_RE = /\b([A-Za-z][A-Za-z0-9_-]*)\b/g;

function isInternalObservationIdToken(
  token: string,
  knownIds: ReadonlySet<string>,
): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (knownIds.has(trimmed.toLowerCase())) return true;
  if (/^o\d{1,2}$/.test(trimmed)) return true;
  return /^obs[_-][a-z0-9_-]+$/i.test(trimmed);
}

/**
 * Presentation-only sanitizer for CELR evidence/reason strings that may contain
 * internal observation IDs such as `o2`, `o4`, `o5`, or `obs_01`.
 * - Replaces known observation IDs with human-readable Vietnamese attribute labels.
 * - Omits unmapped raw observation IDs cleanly without leaving dangling punctuation.
 * - Preserves underlying evidence linkage (`sourceObservationIds` / `sourceFactIds`) untouched.
 */
export function formatCelrEvidenceText(
  rawText: string,
  observations?: readonly VisualDnaObservationDto[],
  sourceObservationIds?: readonly string[],
): string {
  const trimmed = rawText.trim();
  if (!trimmed) return '';

  const obsLabelById = new Map<string, string>();
  const knownIds = new Set<string>();

  for (const obs of observations ?? []) {
    const idKey = obs.id.trim().toLowerCase();
    if (!idKey) continue;
    knownIds.add(idKey);
    const label = formatCelrAttributeLabel(
      obs.attribute,
      VISUAL_DNA_GROUP_LABELS[obs.group] ?? 'Đặc điểm sản phẩm',
    );
    obsLabelById.set(idKey, label);
  }
  for (const srcId of sourceObservationIds ?? []) {
    const idKey = srcId.trim().toLowerCase();
    if (idKey) knownIds.add(idKey);
  }

  // 1. Replace parenthesized observation ID lists such as "(o2, o4, o5)"
  let result = trimmed.replace(/\(([^()]+)\)/g, (fullMatch, inner: string) => {
    const tokens = inner
      .split(/\s*(?:,|;|và|&)\s*/iu)
      .map((t) => t.trim())
      .filter(Boolean);
    if (tokens.length === 0) return '';
    const allTokensAreIds = tokens.every(
      (token) =>
        isInternalObservationIdToken(token, knownIds)
        || OBSERVATION_ID_TOKEN_RE.test(token),
    );
    if (!allTokensAreIds) {
      return fullMatch;
    }
    const resolved: string[] = [];
    const seen = new Set<string>();
    for (const token of tokens) {
      const label = obsLabelById.get(token.toLowerCase());
      if (label && !seen.has(label)) {
        seen.add(label);
        resolved.push(label);
      }
    }
    return resolved.length > 0 ? `(${resolved.join(', ')})` : '';
  });

  // 2. Replace any remaining standalone inline observation IDs outside parentheses
  result = result.replace(INLINE_OBSERVATION_ID_RE, (token) => {
    if (!isInternalObservationIdToken(token, knownIds)) {
      return token;
    }
    return obsLabelById.get(token.toLowerCase()) ?? '';
  });

  // 3. Clean up whitespace / punctuation artifacts when raw IDs were omitted
  return result
    .replace(/\(\s*\)/g, '')
    .replace(/\s*,\s*(?=[.,;!?)]|$)/g, '')
    .replace(/\s+(?:và|&)\s*(?=[.,;!?)]|$)/giu, '')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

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
  intelligence?: DesignProductIntelligenceDto | null,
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
    if (
      current.kind === 'visual_dna'
      && intelligence?.visualDna?.observations.some((o) => o.id === current.observationId)
    ) {
      return current;
    }
    if (
      current.kind === 'locked_constraint'
      && intelligence?.fidelityConstraints?.locked.some((c) => c.id === current.constraintId)
    ) {
      return current;
    }
    if (
      current.kind === 'flexible_constraint'
      && intelligence?.fidelityConstraints?.flexible.some((c) => c.id === current.constraintId)
    ) {
      return current;
    }
    if (
      current.kind === 'photography'
      && intelligence?.photographyIntelligence?.some((p) => p.id === current.itemId)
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
  const firstObs = intelligence?.visualDna?.observations[0];
  if (firstObs) return { kind: 'visual_dna', observationId: firstObs.id };
  const firstLocked = intelligence?.fidelityConstraints?.locked[0];
  if (firstLocked) return { kind: 'locked_constraint', constraintId: firstLocked.id };
  const firstPhoto = intelligence?.photographyIntelligence?.[0];
  if (firstPhoto) return { kind: 'photography', itemId: firstPhoto.id };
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

/**
 * Mirrors backend derived-dependency consistency evaluation live in the Review UI
 * so editing or skipping a source fact immediately qualifies dependent constraints
 * and photography recommendations without waiting for confirmation (UI-12).
 */
export function evaluateClientDerivedConsistency(
  intelligence: DesignProductIntelligenceDto | null | undefined,
  analysis: DesignAnalysisDto,
  decisions: readonly DesignDecisionDto[],
): ReadonlyMap<string, ClientDerivedConsistency> {
  const map = new Map<string, ClientDerivedConsistency>();
  if (!intelligence || intelligence.schemaVersion !== 'product-intelligence.v2') {
    return map;
  }

  const decisionByFactId = new Map(decisions.map((d) => [d.factId, d]));
  const factById = new Map(analysis.facts.map((f) => [f.factId, f]));
  const obsById = new Map((intelligence.visualDna?.observations ?? []).map((o) => [o.id, o]));

  const changedFieldToFactIds = new Map<DesignFactFieldKey, string[]>();
  for (const decision of decisions) {
    if (decision.action === 'ACCEPT') continue;
    const fact = factById.get(decision.factId);
    if (!fact) continue;
    const list = changedFieldToFactIds.get(fact.field) ?? [];
    list.push(fact.factId);
    changedFieldToFactIds.set(fact.field, list);
  }

  const compute = (
    sourceObservationIds: readonly string[],
    sourceFactIds: readonly string[],
  ): ClientDerivedConsistency => {
    const affected = new Set<string>();
    let hasRejection = false;

    const inspectFact = (factId: string) => {
      const dec = decisionByFactId.get(factId);
      if (!dec || dec.action === 'ACCEPT') return;
      affected.add(factId);
      if (dec.action === 'REJECT') hasRejection = true;
    };

    for (const fid of sourceFactIds) inspectFact(fid);
    for (const obsId of sourceObservationIds) {
      const obs = obsById.get(obsId);
      if (!obs) continue;
      if (obs.linkedFactId) {
        inspectFact(obs.linkedFactId);
      } else {
        for (const field of VISUAL_GROUP_TO_FACT_FIELDS[obs.group]) {
          for (const changedFactId of changedFieldToFactIds.get(field) ?? []) {
            inspectFact(changedFactId);
          }
        }
      }
    }

    if (affected.size === 0) {
      return { status: 'VALID', affectedFactIds: [] };
    }
    if (hasRejection) {
      return {
        status: 'INVALIDATED_BY_REJECTION',
        affectedFactIds: [...affected],
        note: 'Quan sát nguồn đã bị bỏ qua — mục suy diễn này không còn hiệu lực.',
      };
    }
    return {
      status: 'STALE_DUE_TO_CORRECTION',
      affectedFactIds: [...affected],
      note: 'Thông tin nguồn đã được chỉnh sửa — vui lòng cân nhắc lại đề xuất này.',
    };
  };

  for (const item of intelligence.fidelityConstraints?.locked ?? []) {
    map.set(`locked:${item.id}`, compute(item.sourceObservationIds, item.sourceFactIds));
  }
  for (const item of intelligence.fidelityConstraints?.flexible ?? []) {
    map.set(`flexible:${item.id}`, compute(item.sourceObservationIds, item.sourceFactIds));
  }
  for (const item of intelligence.photographyIntelligence ?? []) {
    map.set(`photo:${item.id}`, compute(item.sourceObservationIds, item.sourceFactIds));
  }
  return map;
}

export interface DerivedInspectorSelection {
  readonly kind: 'locked_constraint' | 'flexible_constraint' | 'photography';
  readonly id: string;
  readonly title: string;
  readonly badgeLabel: string;
  readonly summary: string;
  readonly detailLabel?: string;
  readonly detailText?: string;
  readonly reason: string;
  readonly supportingObservations: readonly VisualDnaObservationDto[];
  readonly supportingFacts: readonly DesignFactItemDto[];
  readonly consistency?: ClientDerivedConsistency;
}

export function buildDerivedInspectorSelection(input: {
  readonly locked?: LockedConstraintDto | null;
  readonly flexible?: FlexibleConstraintDto | null;
  readonly photography?: PhotographyItemDto | null;
  readonly allObservations: readonly VisualDnaObservationDto[];
  readonly allFacts: readonly DesignFactItemDto[];
  readonly consistency?: ClientDerivedConsistency;
}): DerivedInspectorSelection | null {
  const resolveSupporting = (obsIds: readonly string[], factIds: readonly string[]) => ({
    supportingObservations: input.allObservations.filter((o) => obsIds.includes(o.id)),
    supportingFacts: input.allFacts.filter((f) => factIds.includes(f.factId)),
  });

  if (input.locked) {
    return {
      kind: 'locked_constraint',
      id: input.locked.id,
      title: formatCelrAttributeLabel(input.locked.attribute, 'Đặc trưng cần bảo toàn'),
      badgeLabel: 'Đề xuất bảo toàn · Suy luận',
      summary: input.locked.requirement,
      detailLabel: 'Biến đổi cần tránh',
      detailText: input.locked.avoid,
      reason: formatCelrEvidenceText(
        input.locked.reason,
        input.allObservations,
        input.locked.sourceObservationIds,
      ),
      consistency: input.consistency,
      ...resolveSupporting(input.locked.sourceObservationIds, input.locked.sourceFactIds),
    };
  }
  if (input.flexible) {
    return {
      kind: 'flexible_constraint',
      id: input.flexible.id,
      title: formatCelrAttributeLabel(input.flexible.attribute, 'Yếu tố linh hoạt theo bối cảnh'),
      badgeLabel: 'Linh hoạt có điều kiện · Đề xuất',
      summary: input.flexible.guidance,
      detailLabel: 'Điều kiện áp dụng',
      detailText: input.flexible.condition,
      reason: formatCelrEvidenceText(
        input.flexible.reason,
        input.allObservations,
        input.flexible.sourceObservationIds,
      ),
      consistency: input.consistency,
      ...resolveSupporting(input.flexible.sourceObservationIds, input.flexible.sourceFactIds),
    };
  }
  if (input.photography) {
    return {
      kind: 'photography',
      id: input.photography.id,
      title:
        PHOTOGRAPHY_ASPECT_LABELS[input.photography.aspect]
        ?? formatCelrAttributeLabel(input.photography.aspect, 'Khuyến nghị nhiếp ảnh'),
      badgeLabel: 'Khuyến nghị nhiếp ảnh · Tham khảo',
      summary: input.photography.recommendation,
      detailLabel: 'Quan sát liên quan',
      detailText: formatCelrEvidenceText(
        input.photography.relevantObservation,
        input.allObservations,
        input.photography.sourceObservationIds,
      ),
      reason: formatCelrEvidenceText(
        input.photography.reason,
        input.allObservations,
        input.photography.sourceObservationIds,
      ),
      consistency: input.consistency,
      ...resolveSupporting(input.photography.sourceObservationIds, input.photography.sourceFactIds),
    };
  }
  return null;
}
