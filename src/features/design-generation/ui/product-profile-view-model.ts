import type {
  DesignProductIntelligenceDto,
  ProductProfileDto,
} from '@/api/design-generation';
import type {
  DesignProductProfile,
  ProductColorSwatch,
} from '../model/types';
import { formatCategoryDisplay, type ConfirmedProfileMeta } from '../services/live/profile-sync';
import {
  PRODUCT_FACT_LABELS,
  VISUAL_DNA_GROUP_LABELS,
  formatCelrAttributeLabel,
  formatCelrEvidenceText,
  resolveTechnicalAttributeKey,
  type DesignAnalysisDto,
  type VisualDnaObservationDto,
} from './review/product-review-model';

export type ProfileViewerMode = 'confirmed' | 'draft' | 'demo';

export type AttributeProvenance = 'confirmed' | 'observed' | 'inferred' | 'unknown';

export interface ProfileDisplayAttribute {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly groupLabel?: string;
  readonly provenance: AttributeProvenance;
}

export interface ProfileColorSwatch {
  readonly hex: string;
  readonly label: string;
}

export interface ProfileLockedConstraint {
  readonly key: string;
  readonly attribute: string;
  readonly requirement: string;
  readonly avoid: string;
  readonly reason: string;
}

export interface ProfileFlexibleConstraint {
  readonly key: string;
  readonly attribute: string;
  readonly guidance: string;
  readonly condition: string;
}

export interface ProductProfileViewModel {
  readonly viewerMode: ProfileViewerMode;
  readonly name: string;
  readonly brand: string;
  readonly categoryDisplay: string;
  readonly summary: string;
  readonly benefits: readonly string[];
  readonly profileVersion: number | null;
  readonly confirmedAtLabel: string | null;
  readonly isConfirmed: boolean;
  readonly confirmedAnalysisUnavailable: boolean;
  readonly hasAnalysisData: boolean;
  readonly identityConsistency: {
    readonly status: 'MATCH' | 'CONFLICT' | 'INSUFFICIENT_EVIDENCE';
    readonly note: string;
    readonly visibleLabelText?: string;
    readonly visibleVolume?: string;
    readonly mismatchDetails?: string;
  } | null;
  readonly identityAttributes: readonly ProfileDisplayAttribute[];
  readonly materialColorAttributes: readonly ProfileDisplayAttribute[];
  readonly colorSwatches: readonly ProfileColorSwatch[];
  readonly labelPackagingAttributes: readonly ProfileDisplayAttribute[];
  readonly lockedConstraints: readonly ProfileLockedConstraint[];
  readonly flexibleConstraints: readonly ProfileFlexibleConstraint[];
  readonly unknownItems: readonly string[];
}

const HEX_COLOR_PATTERN = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;

const IDENTITY_OBSERVATION_GROUPS = new Set<VisualDnaObservationDto['group']>([
  'geometry_silhouette',
  'distinctive_features',
]);

const MATERIAL_COLOR_OBSERVATION_GROUPS = new Set<VisualDnaObservationDto['group']>([
  'material_appearance',
  'product_texture',
  'color_identity',
]);

const LABEL_PACKAGING_OBSERVATION_GROUPS = new Set<VisualDnaObservationDto['group']>([
  'label_anatomy',
  'packaging_anatomy',
]);

const CONFIRMED_DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatConfirmedAt(iso: string | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return CONFIRMED_DATE_FORMATTER.format(parsed);
}

function mapObservationStatusToProvenance(
  status: VisualDnaObservationDto['status'],
): AttributeProvenance {
  if (status === 'OBSERVED') return 'observed';
  if (status === 'INFERRED') return 'inferred';
  return 'unknown';
}

function mapTechnicalFieldToVietnamese(rawField: string): string {
  return resolveTechnicalAttributeKey(rawField, 'Thuộc tính chưa xác định');
}

function extractColorSwatches(
  observations: readonly VisualDnaObservationDto[],
  analysis: DesignAnalysisDto | null,
  productPalette: readonly ProductColorSwatch[],
): readonly ProfileColorSwatch[] {
  const seen = new Set<string>();
  const swatches: ProfileColorSwatch[] = [];

  const addSwatch = (rawHex: string, label: string) => {
    const normalized = rawHex.trim().toUpperCase();
    if (!/^#(?:[0-9A-F]{6}|[0-9A-F]{3})$/.test(normalized)) return;
    if (seen.has(normalized)) return;
    seen.add(normalized);
    swatches.push({
      hex: normalized,
      label: label.trim() || normalized,
    });
  };

  for (const obs of observations) {
    if (obs.group !== 'color_identity' && !obs.value.includes('#')) continue;
    const matches = obs.value.match(HEX_COLOR_PATTERN);
    if (!matches) continue;
    for (const hex of matches) {
      addSwatch(hex, formatCelrAttributeLabel(obs.attribute, 'Màu sắc sản phẩm'));
    }
  }

  if (analysis) {
    for (const fact of analysis.facts) {
      if (fact.field !== 'colors') continue;
      const matches = fact.value.match(HEX_COLOR_PATTERN);
      if (!matches) continue;
      for (const hex of matches) {
        addSwatch(hex, 'Màu sản phẩm');
      }
    }
  }

  for (const swatch of productPalette) {
    addSwatch(swatch.hex, swatch.name || swatch.hex);
  }

  return swatches;
}

/**
 * Pure projection from persisted CELR V2.1 intelligence, version-matched analysis facts,
 * and confirmed ProductProfile into safe, marketer-facing Vietnamese sections.
 * Never mixes confirmed profile versions with unrelated draft analyses, and strips all
 * internal IDs, schema versions, provider names, and raw JSON.
 */
export function buildProductProfileViewModel(input: {
  readonly product: DesignProductProfile;
  readonly intelligence: DesignProductIntelligenceDto | null;
  readonly analysis: DesignAnalysisDto | null;
  readonly approvedProfile: ProductProfileDto | null;
  readonly confirmedProfileMeta: ConfirmedProfileMeta | null;
  readonly viewerMode?: ProfileViewerMode;
  readonly confirmedAnalysisUnavailable?: boolean;
}): ProductProfileViewModel {
  const {
    product,
    intelligence,
    analysis,
    approvedProfile,
    confirmedProfileMeta,
    confirmedAnalysisUnavailable = false,
  } = input;

  const isConfirmedMode = input.viewerMode
    ? input.viewerMode === 'confirmed'
    : Boolean(approvedProfile?.status === 'approved' || confirmedProfileMeta || product.confirmed);
  const viewerMode: ProfileViewerMode = input.viewerMode ?? (isConfirmedMode ? 'confirmed' : 'draft');

  // Strict version isolation:
  // - In draft mode, never mix older confirmed ProductProfile facts with the draft analysis.
  // - In confirmed mode, only use analysis facts if they match the confirmed intelligence's analysisId.
  const effectiveApprovedProfile = viewerMode === 'draft' ? null : approvedProfile;
  const effectiveMeta = viewerMode === 'draft' ? null : confirmedProfileMeta;
  const versionMatchedAnalysis =
    viewerMode === 'confirmed'
      ? (analysis && intelligence && analysis.id === intelligence.analysisId ? analysis : null)
      : analysis;

  const facts = effectiveApprovedProfile?.facts;
  const name = (facts?.name || product.name || '').trim();
  const brand = (facts?.brand || product.brand || '').trim();
  const rawCategory = (facts?.productType || facts?.category || product.category || '').trim();
  const categoryInfo = formatCategoryDisplay(rawCategory);
  const summary = (facts?.summary || product.description || '').trim();
  const benefits = (facts?.benefits?.length ? facts.benefits : product.benefits)
    .map((item) => item.trim())
    .filter(Boolean);

  const profileVersion = effectiveApprovedProfile?.version ?? effectiveMeta?.version ?? null;
  const confirmedAtLabel = formatConfirmedAt(
    effectiveApprovedProfile?.confirmedAt ?? effectiveMeta?.confirmedAt ?? (viewerMode === 'demo' ? product.confirmedAt : undefined),
  );
  const isConfirmed = viewerMode === 'confirmed' || (viewerMode === 'demo' && Boolean(product.confirmed));

  const isV2 = Boolean(
    !confirmedAnalysisUnavailable
    && intelligence
    && intelligence.schemaVersion === 'product-intelligence.v2',
  );
  const observations = isV2 ? (intelligence?.visualDna?.observations ?? []) : [];

  const identityAttributes: ProfileDisplayAttribute[] = [];
  const materialColorAttributes: ProfileDisplayAttribute[] = [];
  const labelPackagingAttributes: ProfileDisplayAttribute[] = [];
  const unknownSet = new Set<string>();

  for (const obs of observations) {
    const cleanValue = obs.value.trim();
    const cleanAttribute = obs.attribute.trim();
    if (obs.status === 'UNKNOWN' || !cleanValue) {
      if (cleanAttribute) unknownSet.add(formatCelrAttributeLabel(cleanAttribute, 'Thuộc tính chưa xác định'));
      continue;
    }
    const displayLabel = formatCelrAttributeLabel(cleanAttribute, 'Đặc điểm sản phẩm');
    const item: ProfileDisplayAttribute = {
      key: `obs:${obs.group}:${cleanAttribute}`,
      label: displayLabel,
      value: cleanValue,
      groupLabel: VISUAL_DNA_GROUP_LABELS[obs.group],
      provenance: mapObservationStatusToProvenance(obs.status),
    };
    if (IDENTITY_OBSERVATION_GROUPS.has(obs.group)) {
      identityAttributes.push(item);
    } else if (MATERIAL_COLOR_OBSERVATION_GROUPS.has(obs.group)) {
      materialColorAttributes.push(item);
    } else if (LABEL_PACKAGING_OBSERVATION_GROUPS.has(obs.group)) {
      labelPackagingAttributes.push(item);
    }
  }

  // Fallback to version-matched canonical analysis.facts when V2 observations are absent for a section
  if (versionMatchedAnalysis && !confirmedAnalysisUnavailable) {
    for (const fact of versionMatchedAnalysis.facts) {
      const cleanValue = fact.value.trim();
      if (!cleanValue) continue;
      const provenance: AttributeProvenance = isConfirmed ? 'confirmed' : 'observed';
      if (fact.field === 'container' && identityAttributes.length === 0) {
        identityAttributes.push({
          key: `fact:${fact.field}`,
          label: PRODUCT_FACT_LABELS[fact.field],
          value: cleanValue,
          provenance,
        });
      } else if (
        (fact.field === 'materials' || fact.field === 'colors')
        && materialColorAttributes.length === 0
      ) {
        materialColorAttributes.push({
          key: `fact:${fact.field}`,
          label: PRODUCT_FACT_LABELS[fact.field],
          value: cleanValue,
          provenance,
        });
      } else if (
        (fact.field === 'label' || fact.field === 'packaging' || fact.field === 'cap')
        && labelPackagingAttributes.length === 0
      ) {
        labelPackagingAttributes.push({
          key: `fact:${fact.field}`,
          label: PRODUCT_FACT_LABELS[fact.field],
          value: cleanValue,
          provenance,
        });
      }
    }
  }

  // Demo-mode fallback to product.visualAttributes only when in demo mode (never mix stale client attributes in backend mode)
  if (
    viewerMode === 'demo'
    && identityAttributes.length === 0
    && materialColorAttributes.length === 0
    && labelPackagingAttributes.length === 0
    && product.visualAttributes.length > 0
  ) {
    product.visualAttributes.forEach((attr, index) => {
      const clean = attr.trim();
      if (!clean) return;
      identityAttributes.push({
        key: `visual-attr:${index}`,
        label: 'Đặc điểm hình ảnh',
        value: clean,
        provenance: isConfirmed ? 'confirmed' : 'observed',
      });
    });
  }

  const productIdentity = isV2 ? intelligence?.productIdentity ?? null : null;
  if (productIdentity?.visibleLabelText?.trim()) {
    const exists = labelPackagingAttributes.some(
      (item) => item.value.toLowerCase() === productIdentity.visibleLabelText!.trim().toLowerCase(),
    );
    if (!exists) {
      labelPackagingAttributes.unshift({
        key: 'identity:visibleLabelText',
        label: 'Nội dung hiển thị trên nhãn',
        value: productIdentity.visibleLabelText.trim(),
        groupLabel: 'Bố cục nhãn',
        provenance: 'observed',
      });
    }
  }
  if (productIdentity?.visibleVolume?.trim()) {
    const exists = labelPackagingAttributes.some(
      (item) => item.value.toLowerCase() === productIdentity.visibleVolume!.trim().toLowerCase(),
    );
    if (!exists) {
      labelPackagingAttributes.push({
        key: 'identity:visibleVolume',
        label: 'Dung tích hiển thị',
        value: productIdentity.visibleVolume.trim(),
        groupLabel: 'Cấu trúc bao bì',
        provenance: 'observed',
      });
    }
  }

  const paletteFallback = viewerMode === 'demo' ? product.colorPalette : [];
  const colorSwatches = confirmedAnalysisUnavailable
    ? []
    : extractColorSwatches(observations, versionMatchedAnalysis, paletteFallback);

  const lockedConstraints: ProfileLockedConstraint[] = (
    isV2 ? (intelligence?.fidelityConstraints?.locked ?? []) : []
  ).map((item, idx) => ({
    key: `locked:${idx}:${item.attribute}`,
    attribute: formatCelrAttributeLabel(item.attribute, 'Đặc trưng cần bảo toàn'),
    requirement: item.requirement.trim(),
    avoid: item.avoid.trim(),
    reason: formatCelrEvidenceText(item.reason, observations, item.sourceObservationIds),
  }));

  const flexibleConstraints: ProfileFlexibleConstraint[] = (
    isV2 ? (intelligence?.fidelityConstraints?.flexible ?? []) : []
  ).map((item, idx) => ({
    key: `flexible:${idx}:${item.attribute}`,
    attribute: formatCelrAttributeLabel(item.attribute, 'Yếu tố linh hoạt theo bối cảnh'),
    guidance: item.guidance.trim(),
    condition: item.condition.trim(),
  }));

  // Aggregate unknown / unavailable attributes without duplicates
  for (const attr of isV2 ? (intelligence?.visualDna?.unknownAttributes ?? []) : []) {
    const clean = formatCelrAttributeLabel(attr, 'Thuộc tính chưa xác định');
    if (clean) unknownSet.add(clean);
  }
  for (const field of productIdentity?.unknownFields ?? []) {
    const clean = mapTechnicalFieldToVietnamese(field);
    if (clean) unknownSet.add(clean);
  }
  for (const field of versionMatchedAnalysis?.missingFields ?? []) {
    const clean = mapTechnicalFieldToVietnamese(field);
    if (clean) unknownSet.add(clean);
  }
  for (const field of facts?.missingFields ?? []) {
    const clean = mapTechnicalFieldToVietnamese(field);
    if (clean) unknownSet.add(clean);
  }

  const unknownItems = Array.from(unknownSet);

  const hasAnalysisData = Boolean(
    isV2
    || (versionMatchedAnalysis && (versionMatchedAnalysis.facts.length > 0 || versionMatchedAnalysis.missingFields.length > 0))
    || effectiveApprovedProfile
    || confirmedAnalysisUnavailable
    || identityAttributes.length > 0
    || materialColorAttributes.length > 0
    || labelPackagingAttributes.length > 0
    || colorSwatches.length > 0
    || lockedConstraints.length > 0
    || unknownItems.length > 0,
  );

  return {
    viewerMode,
    name,
    brand,
    categoryDisplay: categoryInfo.summaryText || rawCategory || 'Chưa phân loại',
    summary,
    benefits,
    profileVersion,
    confirmedAtLabel,
    isConfirmed,
    confirmedAnalysisUnavailable,
    hasAnalysisData,
    identityConsistency: productIdentity
      ? {
          status: productIdentity.consistency,
          note: productIdentity.consistencyNote,
          visibleLabelText: productIdentity.visibleLabelText,
          visibleVolume: productIdentity.visibleVolume,
          mismatchDetails: productIdentity.mismatchDetails,
        }
      : null,
    identityAttributes,
    materialColorAttributes,
    colorSwatches,
    labelPackagingAttributes,
    lockedConstraints,
    flexibleConstraints,
    unknownItems,
  };
}
