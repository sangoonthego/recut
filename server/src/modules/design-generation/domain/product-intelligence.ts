/**
 * Canonical domain model, strict evidence validation, normalization, and derived-dependency
 * consistency rules for Product Intelligence V2 (RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03).
 *
 * Pure domain module: zero framework, provider, persistence, or contract-generated imports.
 */

import {
  DesignDomainError,
  type DesignFactCandidate,
  type DesignFactDecision,
  type DesignFactEvidence,
  type DesignFactField,
} from './model';

export const PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION = 'product-intelligence.v2' as const;
export const PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION = 'product-intelligence.v1' as const;

export type ProductIntelligenceSchemaVersion =
  | typeof PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION
  | typeof PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION;

export const EPISTEMIC_STATUSES = [
  'USER_PROVIDED',
  'OBSERVED',
  'INFERRED',
  'PROPOSED',
  'UNKNOWN',
] as const;
export type EpistemicStatus = (typeof EPISTEMIC_STATUSES)[number];

export const IDENTITY_CONSISTENCY_STATES = [
  'MATCH',
  'CONFLICT',
  'INSUFFICIENT_EVIDENCE',
] as const;
export type IdentityConsistencyState = (typeof IDENTITY_CONSISTENCY_STATES)[number];

export const VISUAL_DNA_GROUPS = [
  'geometry_silhouette',
  'packaging_anatomy',
  'label_anatomy',
  'color_identity',
  'material_appearance',
  'product_texture',
  'distinctive_features',
] as const;
export type VisualDnaGroup = (typeof VISUAL_DNA_GROUPS)[number];

export const PHOTOGRAPHY_ASPECTS = [
  'lighting',
  'reflection_management',
  'camera_angle',
  'contrast_readability',
  'composition',
] as const;
export type PhotographyAspect = (typeof PHOTOGRAPHY_ASPECTS)[number];

export interface ProductIdentityIntelligence {
  readonly consistency: IdentityConsistencyState;
  readonly consistencyNote: string;
  readonly visibleLabelText?: string;
  readonly visibleVolume?: string;
  readonly mismatchDetails?: string;
  readonly unknownFields: readonly string[];
}

export interface VisualDnaObservation {
  readonly id: string;
  readonly group: VisualDnaGroup;
  readonly attribute: string;
  readonly value: string;
  readonly status: 'OBSERVED' | 'INFERRED' | 'UNKNOWN';
  readonly evidence: readonly DesignFactEvidence[];
  readonly linkedFactId?: string;
}

export interface VisualDnaIntelligence {
  readonly observations: readonly VisualDnaObservation[];
  readonly unknownAttributes: readonly string[];
}

export interface LockedFidelityConstraint {
  readonly id: string;
  readonly attribute: string;
  readonly requirement: string;
  readonly avoid: string;
  readonly reason: string;
  readonly status: 'PROPOSED';
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
}

export interface FlexibleFidelityConstraint {
  readonly id: string;
  readonly attribute: string;
  readonly guidance: string;
  readonly condition: string;
  readonly reason: string;
  readonly status: 'PROPOSED';
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
}

export interface FidelityConstraintsIntelligence {
  readonly locked: readonly LockedFidelityConstraint[];
  readonly flexible: readonly FlexibleFidelityConstraint[];
}

export interface PhotographyIntelligenceItem {
  readonly id: string;
  readonly aspect: PhotographyAspect;
  readonly relevantObservation: string;
  readonly recommendation: string;
  readonly reason: string;
  readonly status: 'PROPOSED';
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
}

export type FidelityNormalizationMode =
  | 'canonical_nested'
  | 'compat_flat_array'
  | 'compat_sibling_flexible'
  | 'compat_flat_and_sibling'
  | 'malformed_structure'
  | 'empty_not_provided';

export interface FidelityOmissionBreakdown {
  readonly malformedStructure: number;
  readonly ambiguousClassification: number;
  readonly invalidDependency: number;
  readonly unsupportedEvidence: number;
  readonly missingRequiredFields: number;
}

export type SemanticGroundingWarningCode =
  | 'VOLUME_UNIT_INCONSISTENCY'
  | 'CONTAINER_CONTENTS_CONTRADICTION'
  | 'UNKNOWN_OBSERVED_CONTRADICTION'
  | 'IDENTITY_CONSISTENCY_NORMALIZED';

export interface SemanticGroundingWarning {
  readonly code: SemanticGroundingWarningCode;
  readonly severity: 'review_required' | 'suppressed_claim' | 'info';
  readonly message: string;
  readonly affectedIds?: readonly string[];
  readonly rawReading?: string;
}

export interface ProductIntelligenceDiagnostics {
  readonly omittedDerivedCount: number;
  readonly languageDriftDetected: boolean;
  readonly languageDriftSamples: readonly string[];
  readonly representationVersion?: 'product-intelligence.v2.0' | 'celr.v2.1';
  readonly fidelityNormalizationMode?: FidelityNormalizationMode;
  readonly omissionBreakdown?: FidelityOmissionBreakdown;
  readonly semanticWarnings?: readonly SemanticGroundingWarning[];
}

export interface ProductIntelligenceV2 {
  readonly schemaVersion: typeof PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION;
  readonly productIdentity: ProductIdentityIntelligence;
  readonly visualDna: VisualDnaIntelligence;
  readonly fidelityConstraints: FidelityConstraintsIntelligence;
  readonly photographyIntelligence: readonly PhotographyIntelligenceItem[];
  readonly diagnostics?: ProductIntelligenceDiagnostics;
}

export type DerivedItemValidityStatus =
  | 'VALID'
  | 'STALE_DUE_TO_CORRECTION'
  | 'INVALIDATED_BY_REJECTION';

export interface DerivedItemConsistencyState {
  readonly itemId: string;
  readonly kind: 'locked_constraint' | 'flexible_constraint' | 'photography';
  readonly status: DerivedItemValidityStatus;
  readonly affectedFactIds: readonly string[];
  readonly note?: string;
}

export interface ProductIntelligenceConsistencyReport {
  readonly schemaVersion: typeof PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION;
  readonly locked: readonly DerivedItemConsistencyState[];
  readonly flexible: readonly DerivedItemConsistencyState[];
  readonly photography: readonly DerivedItemConsistencyState[];
  readonly hasAffectedItems: boolean;
}

/**
 * Keys representing explicitly excluded 5th-layer / Art Direction / campaign-generation concepts.
 * Any presence in raw or parsed V2 output must be rejected (PI-13).
 */
export const FORBIDDEN_PRODUCT_INTELLIGENCE_KEYS: ReadonlySet<string> = new Set([
  'creativeopportunities',
  'artdirection',
  'artdirectioncontext',
  'themerecommendations',
  'themeranking',
  'themes',
  'campaignconcepts',
  'moodboards',
  'marketingstrategy',
  'audiencetargeting',
  'adcopy',
  'advertisingcopy',
  'slogans',
  'campaignslogans',
  'generationprompts',
  'shotplans',
  'scenedescriptions',
  'performancepredictions',
]);

const VALID_CONSISTENCY_SET = new Set<string>(IDENTITY_CONSISTENCY_STATES);
const VALID_VISUAL_GROUP_SET = new Set<string>(VISUAL_DNA_GROUPS);
const VALID_PHOTO_ASPECT_SET = new Set<string>(PHOTOGRAPHY_ASPECTS);

const MAX_OBSERVATIONS = 24;
const MAX_LOCKED_CONSTRAINTS = 12;
const MAX_FLEXIBLE_CONSTRAINTS = 8;
const MAX_PHOTOGRAPHY_ITEMS = 10;
const MAX_UNKNOWN_ITEMS = 16;
const MAX_SHORT_TEXT = 160;
const MAX_BODY_TEXT = 400;
const ID_SAFE_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

const VISUAL_GROUP_TO_FACT_FIELDS: Readonly<Record<VisualDnaGroup, readonly DesignFactField[]>> = {
  geometry_silhouette: ['container', 'cap'],
  packaging_anatomy: ['container', 'cap', 'packaging'],
  label_anatomy: ['label', 'name', 'brand'],
  color_identity: ['colors'],
  material_appearance: ['materials', 'container'],
  product_texture: ['summary'],
  distinctive_features: ['container', 'label', 'packaging', 'cap', 'colors'],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().replace(/\s+/gu, ' ');
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function assertNoForbiddenKeys(node: unknown, path = 'intelligence'): void {
  if (Array.isArray(node)) {
    node.forEach((entry, idx) => assertNoForbiddenKeys(entry, `${path}[${idx}]`));
    return;
  }
  if (!isRecord(node)) return;
  for (const [key, value] of Object.entries(node)) {
    const normalized = key.toLowerCase().replace(/[^a-z]/g, '');
    if (FORBIDDEN_PRODUCT_INTELLIGENCE_KEYS.has(normalized)) {
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        `Forbidden Art Direction or campaign-generation field '${key}' is not permitted in Product Intelligence V2 (${path}).`,
        false,
      );
    }
    assertNoForbiddenKeys(value, `${path}.${key}`);
  }
}

function resolveMediaIdFromInput(
  rawMediaId: unknown,
  allowedMediaIds: ReadonlySet<string>,
  aliasMap?: ReadonlyMap<string, string>,
): string | null {
  if (typeof rawMediaId !== 'string') return null;
  const trimmed = rawMediaId.trim();
  if (!trimmed) return null;
  if (allowedMediaIds.has(trimmed)) return trimmed;
  const mapped = aliasMap?.get(trimmed.toLowerCase());
  if (mapped && allowedMediaIds.has(mapped)) return mapped;
  return null;
}

function normalizeVisualGroup(raw: unknown): VisualDnaGroup | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_VISUAL_GROUP_SET.has(normalized)) return normalized as VisualDnaGroup;
  const aliases: Record<string, VisualDnaGroup> = {
    silhouette: 'geometry_silhouette',
    geometry: 'geometry_silhouette',
    packaging: 'packaging_anatomy',
    label: 'label_anatomy',
    color: 'color_identity',
    colors: 'color_identity',
    material: 'material_appearance',
    materials: 'material_appearance',
    texture: 'product_texture',
    distinctive: 'distinctive_features',
    features: 'distinctive_features',
  };
  return aliases[normalized] ?? null;
}

function normalizePhotographyAspect(raw: unknown): PhotographyAspect | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (VALID_PHOTO_ASPECT_SET.has(normalized)) return normalized as PhotographyAspect;
  const aliases: Record<string, PhotographyAspect> = {
    reflection: 'reflection_management',
    reflections: 'reflection_management',
    glare: 'reflection_management',
    angle: 'camera_angle',
    camera: 'camera_angle',
    contrast: 'contrast_readability',
    readability: 'contrast_readability',
    framing: 'composition',
  };
  return aliases[normalized] ?? null;
}

function normalizeConsistency(raw: unknown): IdentityConsistencyState {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (VALID_CONSISTENCY_SET.has(upper)) {
      return upper as IdentityConsistencyState;
    }
    if (upper === 'MISMATCH') return 'CONFLICT';
    if (upper === 'UNKNOWN') return 'INSUFFICIENT_EVIDENCE';
  }
  return 'INSUFFICIENT_EVIDENCE';
}

function normalizeId(raw: unknown, prefix: string, index: number, seen: Set<string>): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const candidate = ID_SAFE_PATTERN.test(trimmed) && !seen.has(trimmed)
    ? trimmed
    : `${prefix}_${String(index + 1).padStart(2, '0')}`;
  seen.add(candidate);
  return candidate;
}

function dedupeStrings(values: readonly string[], maxItems: number, maxLen: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = cleanText(raw, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

const FRENCH_MARKER_PATTERN =
  /\b(bouteille|flacon|verre\s+ambr[eé]|compte-gouttes|bo[îi]te\s+en\s+carton|[eé]tiquette\s+jaune|avec\s+texte|lumi[eè]re\s+douce)\b/iu;

const ENGLISH_PROSE_PATTERN =
  /\b(the\s+bottle\s+is|is\s+clearly\s+visible|is\s+printed\s+in|is\s+constructed\s+from|shows\s+the\s+serum|outer\s+retail\s+packaging|is\s+visible\s+suspended|use\s+diffused\s+lighting|keep\s+the\s+bottle)\b/iu;

const LIQUID_CLAIM_PATTERN =
  /\b(chất\s+lỏng|dung\s+dịch|dịch\s+lỏng|tinh\s+chất\s+màu|nước\s+màu|liquid\s+color|colored\s+liquid|brown\s+liquid|amber\s+liquid)\b/iu;

const LIQUID_COLOR_DESCRIPTOR_PATTERN =
  /\b(nâu\s+sẫm|nâu\s+đậm|màu\s+nâu|màu\s+hổ\s+phách|màu\s+trắng|màu\s+vàng|dark\s+brown|amber|opaque\s+brown)\b/iu;

/**
 * Checks paired metric/imperial volume strings such as "10 ML / 1 FL OZ" for numerical
 * consistency (1 US fl oz = 29.5735 mL). Flags materially inconsistent readings (>20% off)
 * for human review WITHOUT fabricating or auto-replacing the printed value.
 */
export function checkPairedVolumeConsistency(
  rawText: string | undefined,
): SemanticGroundingWarning | null {
  if (!rawText) return null;
  const mlMatch = rawText.match(/(\d+(?:[.,]\d+)?)\s*(?:m\s*l|ml)\b/i);
  const ozMatch = rawText.match(/(\d+(?:[.,]\d+)?)\s*(?:us\s+)?fl\.?\s*oz\b/i);
  if (!mlMatch || !ozMatch) return null;
  const ml = Number.parseFloat(mlMatch[1]!.replace(',', '.'));
  const flOz = Number.parseFloat(ozMatch[1]!.replace(',', '.'));
  if (!Number.isFinite(ml) || !Number.isFinite(flOz) || ml <= 0 || flOz <= 0) return null;
  const expectedMl = flOz * 29.5735;
  const relativeDiff = Math.abs(ml - expectedMl) / expectedMl;
  if (relativeDiff <= 0.2) return null;
  return {
    code: 'VOLUME_UNIT_INCONSISTENCY',
    severity: 'review_required',
    message: `Dung tích đọc được trên nhãn ('${ml} mL / ${flOz} fl oz') không khớp tỷ lệ quy đổi chuẩn (1 fl oz ≈ 29.57 mL) — cần người dùng kiểm tra trực tiếp trên ảnh gốc, không tự động sửa.`,
    rawReading: rawText.slice(0, 120),
  };
}

/**
 * Detects contradictions between:
 * 1) Unknown attributes (e.g., product_texture / liquid_color) and confident liquid claims,
 * 2) Tinted container color being conflated with liquid color inside a closed bottle without
 *    TEXTURE / APPLICATOR visual evidence.
 *
 * Returns suppressed observation IDs (when an observation solely makes an unsupported liquid
 * claim contradicted by unknowns or closed-bottle state) and explicit warnings.
 */
export function detectContainerVsContentsContradictions(input: {
  readonly observations: readonly {
    readonly id: string;
    readonly group: VisualDnaGroup;
    readonly attribute: string;
    readonly value: string;
    readonly status: 'OBSERVED' | 'INFERRED' | 'UNKNOWN';
  }[];
  readonly unknownAttributes: readonly string[];
  readonly hasVisibleTextureOrApplicatorEvidence?: boolean;
}): {
  readonly warnings: readonly SemanticGroundingWarning[];
  readonly suppressedObservationIds: ReadonlySet<string>;
  readonly addedUnknownAttributes: readonly string[];
} {
  const normalizedUnknowns = new Set(
    input.unknownAttributes.map((u) => u.trim().toLowerCase().replace(/[\s-]+/g, '_')),
  );
  const textureMarkedUnknown =
    normalizedUnknowns.has('product_texture')
    || normalizedUnknowns.has('liquid_texture')
    || normalizedUnknowns.has('liquid_color')
    || normalizedUnknowns.has('contents_color')
    || normalizedUnknowns.has('texture');

  const warnings: SemanticGroundingWarning[] = [];
  const suppressed = new Set<string>();
  const addedUnknowns: string[] = [];

  for (const obs of input.observations) {
    if (obs.status === 'UNKNOWN') continue;
    const attrKey = obs.attribute.trim().toLowerCase().replace(/[\s-]+/g, '_');

    // Case A: Direct contradiction — attribute explicitly listed in unknowns yet also claimed OBSERVED
    if (
      normalizedUnknowns.has(attrKey)
      || (obs.group === 'product_texture' && textureMarkedUnknown)
    ) {
      suppressed.add(obs.id);
      warnings.push({
        code: 'UNKNOWN_OBSERVED_CONTRADICTION',
        severity: 'suppressed_claim',
        message: `Quan sát '${obs.id}' (${obs.attribute}) mâu thuẫn với thuộc tính đã đánh dấu chưa rõ trong unknowns — đã tách khỏi căn cứ dẫn xuất.`,
        affectedIds: [obs.id],
      });
      continue;
    }

    // Case B: Tinted container vs contents conflation (e.g. claiming dark/amber liquid when no open texture/pipette ref is present OR texture is marked unknown)
    const mentionsLiquid = LIQUID_CLAIM_PATTERN.test(obs.value);
    const mentionsColoredLiquid = mentionsLiquid && LIQUID_COLOR_DESCRIPTOR_PATTERN.test(obs.value);
    const isLiquidOnlyAttr = attrKey === 'liquid_color' || attrKey === 'product_texture';

    if (
      mentionsColoredLiquid
      && (textureMarkedUnknown || input.hasVisibleTextureOrApplicatorEvidence === false)
    ) {
      if (isLiquidOnlyAttr) {
        suppressed.add(obs.id);
        addedUnknowns.push('liquid_color');
      }
      warnings.push({
        code: 'CONTAINER_CONTENTS_CONTRADICTION',
        severity: isLiquidOnlyAttr ? 'suppressed_claim' : 'review_required',
        message: `Quan sát '${obs.id}' nhắc tới màu dung dịch bên trong chai dù kết cấu/dung dịch chưa quan sát rõ — màu chai thủy tinh/nhựa không chứng minh màu chất bên trong.`,
        affectedIds: [obs.id],
      });
    }
  }

  return {
    warnings,
    suppressedObservationIds: suppressed,
    addedUnknownAttributes: addedUnknowns,
  };
}

function normalizeIdentityToken(value: string | undefined): string {
  return (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Evaluates visible brand and product name against user-entered product identity
 * independently of optional description. Prevents false-negative INSUFFICIENT_EVIDENCE
 * caused solely by an empty optional description while preserving genuine CONFLICT.
 */
export function evaluateUserIdentityConsistency(input: {
  readonly rawConsistency: unknown;
  readonly rawConsistencyNote?: string;
  readonly rawMismatchDetails?: string;
  readonly userProduct?: {
    readonly brand: string;
    readonly name: string;
    readonly category: string;
  };
  readonly observedBrand?: string;
  readonly observedName?: string;
  readonly visibleLabelText?: string;
  readonly volumeWarning?: SemanticGroundingWarning;
}): {
  readonly consistency: IdentityConsistencyState;
  readonly consistencyNote: string;
  readonly mismatchDetails?: string;
  readonly normalizedWarning?: SemanticGroundingWarning;
} {
  let consistency = normalizeConsistency(input.rawConsistency);
  let consistencyNote = input.rawConsistencyNote;
  let mismatchDetails = input.rawMismatchDetails;
  let normalizedWarning: SemanticGroundingWarning | undefined;

  if (input.userProduct) {
    const userBrand = normalizeIdentityToken(input.userProduct.brand);
    const userName = normalizeIdentityToken(input.userProduct.name);
    const obsBrand = normalizeIdentityToken(input.observedBrand);
    const obsName = normalizeIdentityToken(input.observedName);
    const labelNorm = normalizeIdentityToken(input.visibleLabelText);

    const brandMatches = Boolean(
      userBrand
      && ((obsBrand && (obsBrand.includes(userBrand) || userBrand.includes(obsBrand)))
        || (labelNorm && labelNorm.includes(userBrand))),
    );
    const nameMatches = Boolean(
      userName
      && ((obsName && (obsName.includes(userName) || userName.includes(obsName)))
        || (labelNorm && labelNorm.includes(userName))),
    );
    const brandConflicts = Boolean(
      userBrand && obsBrand && !obsBrand.includes(userBrand) && !userBrand.includes(obsBrand),
    );
    const nameConflicts = Boolean(
      userName && obsName && !obsName.includes(userName) && !userName.includes(obsName),
    );

    if (brandConflicts || nameConflicts) {
      consistency = 'CONFLICT';
      mismatchDetails =
        mismatchDetails
        ?? `Phát hiện sai khác danh tính giữa thông tin nhập (${input.userProduct.brand} — ${input.userProduct.name}) và nội dung quan sát được trên ảnh (${input.observedBrand ?? '?'} — ${input.observedName ?? '?'}).`;
      consistencyNote = mismatchDetails;
    } else if (consistency === 'INSUFFICIENT_EVIDENCE' && brandMatches && nameMatches) {
      consistency = 'MATCH';
      consistencyNote =
        `Thương hiệu '${input.userProduct.brand}' và tên sản phẩm '${input.userProduct.name}' hiển thị trên ảnh khớp với thông tin bạn đã nhập (đối chiếu độc lập với mô tả tùy chọn).`;
      normalizedWarning = {
        code: 'IDENTITY_CONSISTENCY_NORMALIZED',
        severity: 'info',
        message: 'Đã chuẩn hóa trạng thái đối chiếu danh tính từ INSUFFICIENT_EVIDENCE sang MATCH do thương hiệu và tên sản phẩm trên ảnh khớp trực tiếp.',
      };
    }
  }

  const defaultNote =
    consistency === 'MATCH'
      ? 'Thông tin hiển thị trên ảnh phù hợp với thông tin sản phẩm bạn đã nhập.'
      : consistency === 'CONFLICT'
        ? 'Phát hiện điểm khác biệt giữa ảnh tham chiếu và thông tin bạn đã nhập — cần kiểm tra lại.'
        : 'Chưa đủ tín hiệu trực quan rõ ràng để đối chiếu toàn bộ danh tính sản phẩm.';

  let finalNote = consistencyNote ?? defaultNote;
  if (input.volumeWarning && !finalNote.includes('quy đổi')) {
    finalNote = `${finalNote} Lưu ý kiểm tra dung tích trên nhãn gốc (${input.volumeWarning.rawReading ?? 'đơn vị không đồng nhất'}).`.slice(0, MAX_BODY_TEXT);
  }

  return {
    consistency,
    consistencyNote: finalNote,
    ...(consistency === 'CONFLICT'
      ? { mismatchDetails: mismatchDetails ?? finalNote }
      : mismatchDetails
        ? { mismatchDetails }
        : {}),
    ...(normalizedWarning ? { normalizedWarning } : {}),
  };
}

/**
 * Lightweight deterministic diagnostic flagging obvious French or full-sentence English prose
 * drift in user-facing Vietnamese explanations. Preserves legitimate English brand names,
 * product names, literal visible label quotes, and standard technical terms.
 */
export function detectProductIntelligenceLanguageDrift(
  intelligence: Omit<ProductIntelligenceV2, 'diagnostics'>,
): { readonly detected: boolean; readonly samples: readonly string[] } {
  const texts: string[] = [
    intelligence.productIdentity.consistencyNote,
    ...intelligence.visualDna.observations.map((o) => o.value),
    ...intelligence.fidelityConstraints.locked.map((c) => `${c.requirement} ${c.reason}`),
    ...intelligence.photographyIntelligence.map((p) => `${p.recommendation} ${p.reason}`),
  ];
  const samples: string[] = [];
  for (const text of texts) {
    if (FRENCH_MARKER_PATTERN.test(text) || ENGLISH_PROSE_PATTERN.test(text)) {
      samples.push(text.slice(0, 120));
      if (samples.length >= 3) break;
    }
  }
  return { detected: samples.length > 0, samples };
}

export interface NormalizeProductIntelligenceV2Input {
  readonly raw: unknown;
  readonly allowedMediaIds: readonly string[];
  readonly aliasMap?: ReadonlyMap<string, string>;
  readonly canonicalFacts: readonly (Pick<DesignFactCandidate, 'factId' | 'field' | 'origin'> & {
    readonly value?: string;
  })[];
  readonly userProduct?: {
    readonly brand: string;
    readonly name: string;
    readonly category: string;
  };
  readonly representationVersion?: 'product-intelligence.v2.0' | 'celr.v2.1';
  readonly additionalSemanticWarnings?: readonly SemanticGroundingWarning[];
  readonly hasVisibleTextureOrApplicatorEvidence?: boolean;
  readonly skipDuplicateSemanticChecks?: boolean;
}

/**
 * Deterministically normalizes and strictly validates a raw Product Intelligence V2 payload.
 *
 * Guarantees:
 * - Rejects forbidden 5th-layer / Art Direction / campaign keys (PI-13).
 * - Rejects invalid/unselected evidence mediaIds; never fabricates mediaIds (PI-05, PI-06).
 * - Never fabricates unsupported texture or packaging observations (PI-10, PI-11).
 * - Preserves identity mismatch without silently overwriting user identity (PI-03, PI-04).
 * - Validates every derived constraint/recommendation against supported observations/facts
 *   and safely omits any orphan or UNKNOWN-backed derived items (PI-07, PI-08, PI-09).
 */
export function normalizeAndValidateProductIntelligenceV2(
  input: NormalizeProductIntelligenceV2Input,
): ProductIntelligenceV2 {
  if (!isRecord(input.raw)) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      'Product Intelligence V2 payload must be a JSON object.',
      false,
    );
  }

  assertNoForbiddenKeys(input.raw);

  const schemaVersion = cleanText(input.raw.schemaVersion, 48);
  if (schemaVersion && schemaVersion !== PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION) {
    throw new DesignDomainError(
      'DESIGN_CAPABILITY_INVALID_OUTPUT',
      `Unsupported Product Intelligence schemaVersion '${schemaVersion}'.`,
      false,
    );
  }

  const allowedMediaSet = new Set(input.allowedMediaIds);
  const singleUnambiguousMediaId = input.allowedMediaIds.length === 1 ? input.allowedMediaIds[0]! : null;
  const canonicalFactIds = new Set(input.canonicalFacts.map((f) => f.factId));
  const factIdByField = new Map<DesignFactField, string>();
  for (const fact of input.canonicalFacts) {
    if (!factIdByField.has(fact.field)) {
      factIdByField.set(fact.field, fact.factId);
    }
  }

  const semanticWarnings: SemanticGroundingWarning[] = [
    ...(input.additionalSemanticWarnings ?? []),
  ];

  // --- Layer 01: Product Identity ---
  const rawIdentity = isRecord(input.raw.productIdentity) ? input.raw.productIdentity : {};
  const visibleLabelText = cleanText(rawIdentity.visibleLabelText, MAX_BODY_TEXT);
  const visibleVolume = cleanText(rawIdentity.visibleVolume, MAX_SHORT_TEXT);
  const rawUnknownIdentity = Array.isArray(rawIdentity.unknownFields)
    ? rawIdentity.unknownFields.filter((v): v is string => typeof v === 'string')
    : [];

  let consistency = normalizeConsistency(rawIdentity.consistency);
  let consistencyNote = cleanText(rawIdentity.consistencyNote, MAX_BODY_TEXT);
  let mismatchDetails = cleanText(rawIdentity.mismatchDetails, MAX_BODY_TEXT);

  if (!input.skipDuplicateSemanticChecks) {
    const volumeWarn = checkPairedVolumeConsistency(visibleVolume ?? visibleLabelText);
    if (volumeWarn) {
      semanticWarnings.push(volumeWarn);
      rawUnknownIdentity.push('volume_unit_consistency_review');
    }
    const observedBrandFact = input.canonicalFacts.find((f) => f.field === 'brand')?.value;
    const observedNameFact = input.canonicalFacts.find((f) => f.field === 'name')?.value;
    const evalIdentity = evaluateUserIdentityConsistency({
      rawConsistency: rawIdentity.consistency,
      rawConsistencyNote: consistencyNote,
      rawMismatchDetails: mismatchDetails,
      userProduct: input.userProduct,
      observedBrand: observedBrandFact,
      observedName: observedNameFact,
      visibleLabelText,
      volumeWarning: volumeWarn ?? undefined,
    });
    consistency = evalIdentity.consistency;
    consistencyNote = evalIdentity.consistencyNote;
    mismatchDetails = evalIdentity.mismatchDetails;
    if (evalIdentity.normalizedWarning) {
      semanticWarnings.push(evalIdentity.normalizedWarning);
    }
  } else {
    const defaultConsistencyNote =
      consistency === 'MATCH'
        ? 'Thông tin hiển thị trên ảnh phù hợp với thông tin sản phẩm bạn đã nhập.'
        : consistency === 'CONFLICT'
          ? 'Phát hiện điểm khác biệt giữa ảnh tham chiếu và thông tin bạn đã nhập — cần kiểm tra lại.'
          : 'Chưa đủ tín hiệu trực quan rõ ràng để đối chiếu toàn bộ danh tính sản phẩm.';
    consistencyNote = consistencyNote ?? defaultConsistencyNote;
    if (consistency === 'CONFLICT') {
      mismatchDetails = mismatchDetails ?? consistencyNote;
    }
  }

  const unknownIdentityFields = dedupeStrings(rawUnknownIdentity, MAX_UNKNOWN_ITEMS, 80);

  const productIdentity: ProductIdentityIntelligence = {
    consistency,
    consistencyNote: consistencyNote ?? 'Chưa đủ tín hiệu trực quan rõ ràng để đối chiếu toàn bộ danh tính sản phẩm.',
    ...(visibleLabelText ? { visibleLabelText } : {}),
    ...(visibleVolume ? { visibleVolume } : {}),
    ...(mismatchDetails ? { mismatchDetails } : {}),
    unknownFields: unknownIdentityFields,
  };

  // --- Layer 02: Visual DNA ---
  const rawVisual = isRecord(input.raw.visualDna)
    ? input.raw.visualDna
    : isRecord(input.raw.visualDNA)
      ? input.raw.visualDNA
      : {};
  const rawObservations = Array.isArray(rawVisual.observations) ? rawVisual.observations : [];
  const seenObsIds = new Set<string>();
  const observations: VisualDnaObservation[] = [];
  const unknownAttributesCollector: string[] = Array.isArray(rawVisual.unknownAttributes)
    ? rawVisual.unknownAttributes.filter((v): v is string => typeof v === 'string')
    : [];

  for (let i = 0; i < rawObservations.length && observations.length < MAX_OBSERVATIONS; i += 1) {
    const item = rawObservations[i];
    if (!isRecord(item)) continue;

    const group = normalizeVisualGroup(item.group ?? item.category ?? item.attribute);
    if (!group) continue;

    const attribute = cleanText(item.attribute ?? item.label, MAX_SHORT_TEXT);
    const value = cleanText(item.value, MAX_BODY_TEXT);
    const rawStatus = typeof item.status === 'string' ? item.status.trim().toUpperCase() : 'OBSERVED';
    const status: 'OBSERVED' | 'INFERRED' | 'UNKNOWN' =
      rawStatus === 'UNKNOWN' ? 'UNKNOWN' : rawStatus === 'INFERRED' ? 'INFERRED' : 'OBSERVED';

    // Handle UNKNOWN observations explicitly without fabricating evidence
    if (status === 'UNKNOWN' || !value) {
      if (attribute) {
        unknownAttributesCollector.push(attribute);
      }
      continue;
    }
    if (!attribute) continue;

    // Validate evidence strictly against selected transmitted mediaIds
    const evidenceOut: DesignFactEvidence[] = [];
    const rawEvidence = item.evidence;
    const rawEvidenceMediaIds = item.evidenceMediaIds;

    if (Array.isArray(rawEvidence) && rawEvidence.length > 0) {
      for (const ev of rawEvidence) {
        if (typeof ev === 'string') {
          if (!singleUnambiguousMediaId) {
            throw new DesignDomainError(
              'DESIGN_CAPABILITY_INVALID_OUTPUT',
              `Ambiguous plain-string evidence for Visual DNA observation '${attribute}' in multi-image analysis.`,
              false,
            );
          }
          const obsText = cleanText(ev, 500);
          if (obsText) {
            evidenceOut.push({ mediaId: singleUnambiguousMediaId, observation: obsText });
          }
          continue;
        }
        if (!isRecord(ev)) continue;
        const resolvedMediaId = resolveMediaIdFromInput(ev.mediaId, allowedMediaSet, input.aliasMap);
        if (!resolvedMediaId) {
          throw new DesignDomainError(
            'DESIGN_CAPABILITY_INVALID_OUTPUT',
            `Visual DNA observation '${attribute}' cited an invalid or unselected mediaId '${String(ev.mediaId ?? '')}'.`,
            false,
          );
        }
        const obsText = cleanText(ev.observation, 500) ?? value;
        const region = cleanText(ev.region, 100);
        evidenceOut.push({
          mediaId: resolvedMediaId,
          observation: obsText,
          ...(region ? { region } : {}),
        });
      }
    } else if (Array.isArray(rawEvidenceMediaIds) && rawEvidenceMediaIds.length > 0) {
      for (const rawId of rawEvidenceMediaIds) {
        const resolvedMediaId = resolveMediaIdFromInput(rawId, allowedMediaSet, input.aliasMap);
        if (!resolvedMediaId) {
          throw new DesignDomainError(
            'DESIGN_CAPABILITY_INVALID_OUTPUT',
            `Visual DNA observation '${attribute}' cited an invalid or unselected mediaId '${String(rawId ?? '')}'.`,
            false,
          );
        }
        evidenceOut.push({ mediaId: resolvedMediaId, observation: value });
      }
    }

    // Never fabricate evidence for OBSERVED / INFERRED observations (PI-05, PI-10, PI-11)
    if (evidenceOut.length === 0) {
      unknownAttributesCollector.push(attribute);
      continue;
    }

    const id = normalizeId(item.id, 'obs', i, seenObsIds);
    const rawLinkedFactId = typeof item.linkedFactId === 'string' ? item.linkedFactId.trim() : '';
    const linkedFactId = rawLinkedFactId && canonicalFactIds.has(rawLinkedFactId)
      ? rawLinkedFactId
      : VISUAL_GROUP_TO_FACT_FIELDS[group]
          .map((field) => factIdByField.get(field))
          .find((fid): fid is string => Boolean(fid));

    observations.push({
      id,
      group,
      attribute,
      value,
      status,
      evidence: evidenceOut.slice(0, 4),
      ...(linkedFactId ? { linkedFactId } : {}),
    });
  }

  let effectiveObservations = observations;
  if (!input.skipDuplicateSemanticChecks) {
    const contradictionCheck = detectContainerVsContentsContradictions({
      observations: observations.map((o) => ({
        id: o.id,
        group: o.group,
        attribute: o.attribute,
        value: o.value,
        status: o.status,
      })),
      unknownAttributes: unknownAttributesCollector,
      hasVisibleTextureOrApplicatorEvidence: input.hasVisibleTextureOrApplicatorEvidence,
    });
    semanticWarnings.push(...contradictionCheck.warnings);
    for (const unk of contradictionCheck.addedUnknownAttributes) {
      unknownAttributesCollector.push(unk);
    }
    if (contradictionCheck.suppressedObservationIds.size > 0) {
      effectiveObservations = observations.filter(
        (o) => !contradictionCheck.suppressedObservationIds.has(o.id),
      );
    }
  }

  const supportedObservationIds = new Set(
    effectiveObservations.filter((obs) => obs.status !== 'UNKNOWN').map((obs) => obs.id),
  );
  const observationLinkedFactMap = new Map<string, string>();
  for (const obs of effectiveObservations) {
    if (obs.linkedFactId) observationLinkedFactMap.set(obs.id, obs.linkedFactId);
  }

  const unknownAttributes = dedupeStrings(unknownAttributesCollector, MAX_UNKNOWN_ITEMS, MAX_SHORT_TEXT);
  const visualDna: VisualDnaIntelligence = {
    observations: effectiveObservations,
    unknownAttributes,
  };

  // Helper to resolve valid source references for derived layers (Layers 03 & 04)
  const omissionBreakdown = {
    malformedStructure: 0,
    ambiguousClassification: 0,
    invalidDependency: 0,
    unsupportedEvidence: 0,
    missingRequiredFields: 0,
  };
  let omittedDerivedCount = 0;

  const recordOmission = (reason: keyof typeof omissionBreakdown) => {
    omissionBreakdown[reason] += 1;
    omittedDerivedCount += 1;
  };

  const resolveDerivedSources = (rawObj: Record<string, unknown>): {
    readonly sourceObservationIds: readonly string[];
    readonly sourceFactIds: readonly string[];
  } | null => {
    const rawObsRefs = Array.isArray(rawObj.sourceObservationIds)
      ? rawObj.sourceObservationIds.filter((v): v is string => typeof v === 'string')
      : [];
    const rawFactRefs = Array.isArray(rawObj.sourceFactIds)
      ? rawObj.sourceFactIds.filter((v): v is string => typeof v === 'string')
      : [];

    const validObsIds: string[] = [];
    const validFactIds: string[] = [];
    const seenObs = new Set<string>();
    const seenFacts = new Set<string>();

    for (const ref of rawObsRefs) {
      const trimmed = ref.trim();
      if (supportedObservationIds.has(trimmed) && !seenObs.has(trimmed)) {
        seenObs.add(trimmed);
        validObsIds.push(trimmed);
        const linked = observationLinkedFactMap.get(trimmed);
        if (linked && !seenFacts.has(linked)) {
          seenFacts.add(linked);
          validFactIds.push(linked);
        }
      } else if (canonicalFactIds.has(trimmed) && !seenFacts.has(trimmed)) {
        // Model cited a valid canonical factId directly inside sourceObservationIds
        seenFacts.add(trimmed);
        validFactIds.push(trimmed);
      }
    }

    for (const ref of rawFactRefs) {
      const trimmed = ref.trim();
      if (canonicalFactIds.has(trimmed) && !seenFacts.has(trimmed)) {
        seenFacts.add(trimmed);
        validFactIds.push(trimmed);
      }
    }

    if (validObsIds.length === 0 && validFactIds.length === 0) {
      return null;
    }
    return {
      sourceObservationIds: validObsIds.slice(0, 6),
      sourceFactIds: validFactIds.slice(0, 6),
    };
  };

  // --- Layer 03: Fidelity Constraints (Canonical + Explicit Compatibility Normalization) ---
  const rawFidelityField = input.raw.fidelityConstraints;
  const rawSiblingFlexible = Array.isArray(input.raw.flexible) ? input.raw.flexible : null;

  const rawLockedCandidates: unknown[] = [];
  const rawFlexibleCandidates: unknown[] = [];
  let fidelityNormalizationMode: FidelityNormalizationMode = 'empty_not_provided';

  const classifyFlatConstraintItem = (item: unknown): 'LOCKED' | 'FLEXIBLE' | 'AMBIGUOUS' | 'MALFORMED' => {
    if (!isRecord(item)) return 'MALFORMED';
    const rawMode =
      typeof item.mode === 'string'
        ? item.mode.trim().toUpperCase()
        : typeof item.kind === 'string'
          ? item.kind.trim().toUpperCase()
          : typeof item.type === 'string'
            ? item.type.trim().toUpperCase()
            : '';
    if (rawMode === 'LOCKED' || rawMode === 'PRESERVE' || rawMode === 'MUST_PRESERVE') return 'LOCKED';
    if (rawMode === 'FLEXIBLE' || rawMode === 'ADAPTABLE' || rawMode === 'CONDITIONAL') return 'FLEXIBLE';
    if (rawMode.length > 0) return 'AMBIGUOUS';

    // Unambiguous structural discriminator (never guess when both or neither are present)
    const hasLockedShape = Boolean(
      cleanText(item.requirement ?? item.preservationRequirement, MAX_BODY_TEXT)
      && cleanText(item.avoid ?? item.transformationToAvoid, MAX_BODY_TEXT),
    );
    const hasFlexibleShape = Boolean(
      cleanText(item.guidance ?? item.allowedChange, MAX_BODY_TEXT)
      && cleanText(item.condition, MAX_BODY_TEXT),
    );
    if (hasLockedShape && !hasFlexibleShape) return 'LOCKED';
    if (hasFlexibleShape && !hasLockedShape) return 'FLEXIBLE';
    return 'AMBIGUOUS';
  };

  if (Array.isArray(rawFidelityField)) {
    fidelityNormalizationMode = rawSiblingFlexible ? 'compat_flat_and_sibling' : 'compat_flat_array';
    for (const item of rawFidelityField) {
      const cls = classifyFlatConstraintItem(item);
      if (cls === 'LOCKED') {
        rawLockedCandidates.push(item);
      } else if (cls === 'FLEXIBLE') {
        rawFlexibleCandidates.push(item);
      } else if (cls === 'MALFORMED') {
        recordOmission('malformedStructure');
      } else {
        // Never invent LOCKED vs FLEXIBLE for ambiguous constraints
        recordOmission('ambiguousClassification');
      }
    }
    if (rawSiblingFlexible) {
      rawFlexibleCandidates.push(...rawSiblingFlexible);
    }
  } else if (isRecord(rawFidelityField)) {
    const nestedLocked = Array.isArray(rawFidelityField.locked) ? rawFidelityField.locked : [];
    const nestedFlexible = Array.isArray(rawFidelityField.flexible) ? rawFidelityField.flexible : [];
    rawLockedCandidates.push(...nestedLocked);
    rawFlexibleCandidates.push(...nestedFlexible);
    if (rawSiblingFlexible) {
      rawFlexibleCandidates.push(...rawSiblingFlexible);
      fidelityNormalizationMode = 'compat_sibling_flexible';
    } else if (nestedLocked.length > 0 || nestedFlexible.length > 0) {
      fidelityNormalizationMode = 'canonical_nested';
    } else {
      fidelityNormalizationMode = 'empty_not_provided';
    }
  } else if (rawFidelityField !== undefined && rawFidelityField !== null) {
    fidelityNormalizationMode = 'malformed_structure';
    recordOmission('malformedStructure');
    if (rawSiblingFlexible) {
      rawFlexibleCandidates.push(...rawSiblingFlexible);
    }
  } else if (rawSiblingFlexible && rawSiblingFlexible.length > 0) {
    fidelityNormalizationMode = 'compat_sibling_flexible';
    rawFlexibleCandidates.push(...rawSiblingFlexible);
  }

  const seenLockedIds = new Set<string>();
  const locked: LockedFidelityConstraint[] = [];
  for (let i = 0; i < rawLockedCandidates.length && locked.length < MAX_LOCKED_CONSTRAINTS; i += 1) {
    const item = rawLockedCandidates[i];
    if (!isRecord(item)) {
      recordOmission('malformedStructure');
      continue;
    }
    const attribute = cleanText(item.attribute ?? item.target, MAX_SHORT_TEXT);
    const requirement = cleanText(item.requirement ?? item.preservationRequirement, MAX_BODY_TEXT);
    const avoid = cleanText(item.avoid ?? item.transformationToAvoid, MAX_BODY_TEXT);
    const reason = cleanText(item.reason, MAX_BODY_TEXT);
    const sources = resolveDerivedSources(item);
    if (!sources) {
      recordOmission('invalidDependency');
      continue;
    }
    if (!attribute || !requirement || !avoid || !reason) {
      recordOmission('missingRequiredFields');
      continue;
    }
    locked.push({
      id: normalizeId(item.id, 'lock', i, seenLockedIds),
      attribute,
      requirement,
      avoid,
      reason,
      status: 'PROPOSED',
      sourceObservationIds: sources.sourceObservationIds,
      sourceFactIds: sources.sourceFactIds,
    });
  }

  const seenFlexIds = new Set<string>();
  const flexible: FlexibleFidelityConstraint[] = [];
  for (let i = 0; i < rawFlexibleCandidates.length && flexible.length < MAX_FLEXIBLE_CONSTRAINTS; i += 1) {
    const item = rawFlexibleCandidates[i];
    if (!isRecord(item)) {
      recordOmission('malformedStructure');
      continue;
    }
    const attribute = cleanText(item.attribute ?? item.target, MAX_SHORT_TEXT);
    const guidance = cleanText(item.guidance ?? item.allowedChange ?? item.value, MAX_BODY_TEXT);
    const condition = cleanText(item.condition, MAX_BODY_TEXT)
      ?? 'Chỉ điều chỉnh khi vẫn giữ nguyên toàn bộ thuộc tính nhận diện cần bảo toàn.';
    const reason = cleanText(item.reason, MAX_BODY_TEXT) ?? condition;
    const sources = resolveDerivedSources(item);
    if (!sources) {
      recordOmission('invalidDependency');
      continue;
    }
    if (!attribute || !guidance) {
      recordOmission('missingRequiredFields');
      continue;
    }
    flexible.push({
      id: normalizeId(item.id, 'flex', i, seenFlexIds),
      attribute,
      guidance,
      condition,
      reason,
      status: 'PROPOSED',
      sourceObservationIds: sources.sourceObservationIds,
      sourceFactIds: sources.sourceFactIds,
    });
  }

  const fidelityConstraints: FidelityConstraintsIntelligence = {
    locked,
    flexible,
  };

  // --- Layer 04: Photography Intelligence ---
  const rawPhoto = Array.isArray(input.raw.photographyIntelligence)
    ? input.raw.photographyIntelligence
    : [];
  const seenPhotoIds = new Set<string>();
  const photographyIntelligence: PhotographyIntelligenceItem[] = [];
  for (let i = 0; i < rawPhoto.length && photographyIntelligence.length < MAX_PHOTOGRAPHY_ITEMS; i += 1) {
    const item = rawPhoto[i];
    if (!isRecord(item)) {
      recordOmission('malformedStructure');
      continue;
    }
    const aspect = normalizePhotographyAspect(item.aspect);
    const relevantObservation = cleanText(item.relevantObservation ?? item.observation, MAX_BODY_TEXT);
    const recommendation = cleanText(item.recommendation, MAX_BODY_TEXT);
    const reason = cleanText(item.reason, MAX_BODY_TEXT);
    const sources = resolveDerivedSources(item);
    if (!sources) {
      recordOmission('invalidDependency');
      continue;
    }
    if (!aspect || !recommendation || !reason) {
      recordOmission('missingRequiredFields');
      continue;
    }
    const fallbackRelevant =
      relevantObservation
      ?? effectiveObservations.find((o) => sources.sourceObservationIds.includes(o.id))?.value
      ?? recommendation;
    photographyIntelligence.push({
      id: normalizeId(item.id, 'photo', i, seenPhotoIds),
      aspect,
      relevantObservation: fallbackRelevant,
      recommendation,
      reason,
      status: 'PROPOSED',
      sourceObservationIds: sources.sourceObservationIds,
      sourceFactIds: sources.sourceFactIds,
    });
  }

  const basePayload = {
    schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
    productIdentity,
    visualDna,
    fidelityConstraints,
    photographyIntelligence,
  } as const;

  const drift = detectProductIntelligenceLanguageDrift(basePayload);
  const incomingDiag = isRecord(input.raw.diagnostics) ? input.raw.diagnostics : null;
  const preservedRepresentationVersion =
    input.representationVersion
    ?? (incomingDiag?.representationVersion === 'celr.v2.1'
      ? 'celr.v2.1'
      : incomingDiag?.representationVersion === 'product-intelligence.v2.0'
        ? 'product-intelligence.v2.0'
        : 'product-intelligence.v2.0');
  const preservedSemanticWarnings =
    semanticWarnings.length > 0
      ? semanticWarnings
      : Array.isArray(incomingDiag?.semanticWarnings)
        ? (incomingDiag.semanticWarnings as readonly SemanticGroundingWarning[])
        : [];
  const finalOmittedCount =
    omittedDerivedCount > 0
      ? omittedDerivedCount
      : typeof incomingDiag?.omittedDerivedCount === 'number'
        ? incomingDiag.omittedDerivedCount
        : 0;

  return {
    ...basePayload,
    diagnostics: {
      omittedDerivedCount: finalOmittedCount,
      languageDriftDetected: drift.detected,
      languageDriftSamples: drift.samples,
      representationVersion: preservedRepresentationVersion,
      fidelityNormalizationMode:
        typeof incomingDiag?.fidelityNormalizationMode === 'string' && fidelityNormalizationMode === 'canonical_nested'
          ? (incomingDiag.fidelityNormalizationMode as FidelityNormalizationMode)
          : fidelityNormalizationMode,
      omissionBreakdown:
        omittedDerivedCount > 0
          ? omissionBreakdown
          : isRecord(incomingDiag?.omissionBreakdown)
            ? (incomingDiag.omissionBreakdown as unknown as FidelityOmissionBreakdown)
            : omissionBreakdown,
      ...(preservedSemanticWarnings.length > 0 ? { semanticWarnings: preservedSemanticWarnings } : {}),
    },
  };
}

/**
 * Evaluates derived Layer 03 (Fidelity Constraints) and Layer 04 (Photography Intelligence)
 * against user review decisions so corrected or rejected source observations never leave
 * contradictory derived requirements presented as valid (PR-07, UI-12).
 */
export function evaluateDerivedIntelligenceConsistency(
  intelligence: ProductIntelligenceV2,
  analysisFacts: readonly Pick<DesignFactCandidate, 'factId' | 'field'>[],
  decisions: readonly DesignFactDecision[],
): ProductIntelligenceConsistencyReport {
  const decisionByFactId = new Map(decisions.map((d) => [d.factId, d]));
  const factById = new Map(analysisFacts.map((f) => [f.factId, f]));
  const obsById = new Map(intelligence.visualDna.observations.map((o) => [o.id, o]));

  const changedFieldToFactIds = new Map<DesignFactField, string[]>();
  for (const decision of decisions) {
    if (decision.action === 'ACCEPT') continue;
    const fact = factById.get(decision.factId);
    if (!fact) continue;
    const list = changedFieldToFactIds.get(fact.field) ?? [];
    list.push(fact.factId);
    changedFieldToFactIds.set(fact.field, list);
  }

  const resolveAffected = (
    itemId: string,
    kind: DerivedItemConsistencyState['kind'],
    sourceObservationIds: readonly string[],
    sourceFactIds: readonly string[],
  ): DerivedItemConsistencyState => {
    const affectedIds = new Set<string>();
    let hasRejection = false;

    const inspectFact = (factId: string) => {
      const decision = decisionByFactId.get(factId);
      if (!decision || decision.action === 'ACCEPT') return;
      affectedIds.add(factId);
      if (decision.action === 'REJECT') hasRejection = true;
    };

    for (const fid of sourceFactIds) {
      inspectFact(fid);
    }

    for (const obsId of sourceObservationIds) {
      const obs = obsById.get(obsId);
      if (!obs) continue;
      if (obs.linkedFactId) {
        inspectFact(obs.linkedFactId);
      } else {
        const mappedFields = VISUAL_GROUP_TO_FACT_FIELDS[obs.group];
        for (const field of mappedFields) {
          for (const changedFactId of changedFieldToFactIds.get(field) ?? []) {
            inspectFact(changedFactId);
          }
        }
      }
    }

    if (affectedIds.size === 0) {
      return { itemId, kind, status: 'VALID', affectedFactIds: [] };
    }

    if (hasRejection) {
      return {
        itemId,
        kind,
        status: 'INVALIDATED_BY_REJECTION',
        affectedFactIds: [...affectedIds],
        note: 'Quan sát nguồn liên quan đã bị bỏ qua — đề xuất này không còn hiệu lực.',
      };
    }

    return {
      itemId,
      kind,
      status: 'STALE_DUE_TO_CORRECTION',
      affectedFactIds: [...affectedIds],
      note: 'Thông tin nguồn liên quan đã được chỉnh sửa — cần xem xét lại trước khi áp dụng.',
    };
  };

  const locked = intelligence.fidelityConstraints.locked.map((item) =>
    resolveAffected(item.id, 'locked_constraint', item.sourceObservationIds, item.sourceFactIds),
  );
  const flexible = intelligence.fidelityConstraints.flexible.map((item) =>
    resolveAffected(item.id, 'flexible_constraint', item.sourceObservationIds, item.sourceFactIds),
  );
  const photography = intelligence.photographyIntelligence.map((item) =>
    resolveAffected(item.id, 'photography', item.sourceObservationIds, item.sourceFactIds),
  );

  const hasAffectedItems = [...locked, ...flexible, ...photography].some(
    (entry) => entry.status !== 'VALID',
  );

  return {
    schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
    locked,
    flexible,
    photography,
    hasAffectedItems,
  };
}
