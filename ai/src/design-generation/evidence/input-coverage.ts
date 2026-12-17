import { freeze } from '../../generation-preparation/generation-spec';
import { designDigest, type AssetSpec, type Binding, type ReferenceMetadata } from '../contract';
import type { DesignThemeId } from '../baseline-themes';

type ReferenceRole = Binding['role'];
type RequestedRole = AssetSpec['requestedRole'];
type EffectiveRole = AssetSpec['effectiveRole'];

export interface AvailableReferenceLike {
  readonly derivativeAssetId: string;
  readonly derivativeSha256: string;
  readonly sizeBytes: number;
  readonly metadata: ReferenceMetadata;
}

export type InputRetrievalStatus = 'RETRIEVED' | 'MISSING' | 'FAILED';
export type InputValidationStatus = 'VALID' | 'INVALID' | 'UNVALIDATED';
export type InputAnalysisStatus = 'ANALYZED' | 'NOT_ANALYZED' | 'PARTIAL' | 'STALE' | 'FAILED';
export type InputIdentityStatus = 'CONFIRMED_MATCH' | 'CONFIRMED_MISMATCH' | 'UNRESOLVED';

export type FactProvenance =
  | 'USER_PROVIDED'
  | 'USER_CONFIRMED'
  | 'PROVIDER_OBSERVED'
  | 'TECHNICALLY_MEASURED'
  | 'INFERRED'
  | 'UNKNOWN';

export type InputExclusionReason =
  | 'NOT_RETRIEVED'
  | 'RETRIEVAL_FAILED'
  | 'INVALID_MEDIA'
  | 'UNVALIDATED'
  | 'UNUSABLE_QUALITY'
  | 'IDENTITY_MISMATCH'
  | 'IDENTITY_UNRESOLVED'
  | 'STALE_EVIDENCE'
  | 'EXCEEDS_MAX_REFERENCE_BYTES'
  | 'EXCEEDS_TOTAL_REFERENCE_BUDGET'
  | 'DUPLICATE_CONTENT'
  | 'OUTRANKED_BY_CAPACITY';

export interface SelectedBindingRecord {
  readonly slotId: string;
  readonly effectiveRole: EffectiveRole;
  readonly bindingSlot: 1 | 2;
  readonly role: ReferenceRole;
}

/** Raw campaign-selected media descriptor prior to filtering or reference selection. */
export interface CampaignSelectedMediaInput {
  readonly mediaId: string;
  readonly contentDigest: string | null;
  readonly inputOrder: number;
  readonly registered?: boolean;
  readonly retrievalStatus: InputRetrievalStatus;
  readonly validationStatus: InputValidationStatus;
  readonly derivativeAssetId?: string;
  readonly derivativeSha256?: string;
  readonly sizeBytes?: number;
  readonly width?: number;
  readonly height?: number;
  readonly mimeType?: string;
  readonly quality?: ReferenceMetadata['quality'];
  readonly userConfirmedIdentity?: 'MATCH' | 'MISMATCH' | 'UNKNOWN';
  readonly explicitRoles?: readonly ReferenceRole[];
  readonly backgroundComplexity?: 'CLEAN' | 'COMPLEX' | 'UNKNOWN';
  readonly exclusionReasons?: readonly InputExclusionReason[];
}

export interface InputCoverageEntry {
  readonly mediaId: string;
  readonly contentDigest: string | null;
  readonly inputOrder: number;
  readonly registered: boolean;
  readonly retrievalStatus: InputRetrievalStatus;
  readonly validationStatus: InputValidationStatus;
  readonly analysisStatus: InputAnalysisStatus;
  readonly identityStatus: InputIdentityStatus;
  readonly evidenceProvenance: FactProvenance;
  readonly availableSemanticEvidence: readonly ReferenceRole[];
  readonly duplicateOfMediaId: string | null;
  readonly exclusionReasons: readonly InputExclusionReason[];
  readonly eligibleRoles: readonly RequestedRole[];
  readonly selectedBindings: readonly SelectedBindingRecord[];
}

export interface InputCoverageSummary {
  readonly totalSelected: number;
  readonly accounted: number;
  readonly retrieved: number;
  readonly technicallyValidated: number;
  readonly visuallyAnalyzed: number;
  readonly identityConfirmed: number;
  readonly eligibleReferenceCount: number;
  readonly boundReferenceCount: number;
  readonly duplicateContentCount: number;
  readonly excludedCount: number;
}

export interface TextualInputCoverage {
  readonly brand: string;
  readonly name: string;
  readonly category: string;
  readonly productType: string | null;
  readonly descriptionPresent: boolean;
  readonly confirmedVisualFactFields: readonly string[];
  readonly themeId: DesignThemeId;
  readonly requestedRoles: readonly RequestedRole[];
  readonly acknowledgedFallbackRoles: readonly RequestedRole[];
  readonly includeContent: boolean;
  readonly locale: string;
  readonly platform: string;
  readonly objective: string;
  readonly explicitRestrictions: readonly string[];
}

export interface InputCoverageLedger {
  readonly entries: readonly InputCoverageEntry[];
  readonly summary: InputCoverageSummary;
  readonly textual: TextualInputCoverage;
  readonly coverageDigest: string;
}

export interface BuildTextualCoverageInput {
  readonly brand: string;
  readonly name: string;
  readonly category: string;
  readonly productType?: string;
  readonly description?: string;
  readonly confirmedVisualFactFields?: readonly string[];
  readonly themeId: DesignThemeId;
  readonly requestedRoles: readonly RequestedRole[];
  readonly acknowledgedFallbackRoles?: readonly RequestedRole[];
  readonly includeContent?: boolean;
  readonly locale?: string;
  readonly platform?: string;
  readonly objective?: string;
  readonly explicitRestrictions?: readonly string[];
}

export function buildTextualInputCoverage(input: BuildTextualCoverageInput): TextualInputCoverage {
  const uniqueFactFields = [...new Set(input.confirmedVisualFactFields ?? [])].sort();
  const uniqueRestrictions = [...new Set((input.explicitRestrictions ?? []).map(r => r.trim()).filter(Boolean))];
  return freeze({
    brand: input.brand.trim(),
    name: input.name.trim(),
    category: input.category.trim(),
    productType: input.productType?.trim() || null,
    descriptionPresent: Boolean(input.description && input.description.trim().length > 0),
    confirmedVisualFactFields: uniqueFactFields,
    themeId: input.themeId,
    requestedRoles: [...input.requestedRoles],
    acknowledgedFallbackRoles: [...(input.acknowledgedFallbackRoles ?? [])],
    includeContent: input.includeContent ?? false,
    locale: input.locale ?? 'vi-VN',
    platform: input.platform ?? 'instagram',
    objective: input.objective ?? 'awareness',
    explicitRestrictions: uniqueRestrictions,
  });
}

function summarizeEntries(entries: readonly InputCoverageEntry[]): InputCoverageSummary {
  return freeze({
    totalSelected: entries.length,
    accounted: entries.length,
    retrieved: entries.filter(e => e.retrievalStatus === 'RETRIEVED').length,
    technicallyValidated: entries.filter(e => e.validationStatus === 'VALID').length,
    visuallyAnalyzed: entries.filter(e => e.analysisStatus === 'ANALYZED').length,
    identityConfirmed: entries.filter(e => e.identityStatus === 'CONFIRMED_MATCH').length,
    eligibleReferenceCount: entries.filter(e => e.eligibleRoles.length > 0).length,
    boundReferenceCount: entries.filter(e => e.selectedBindings.length > 0).length,
    duplicateContentCount: entries.filter(e => e.duplicateOfMediaId !== null).length,
    excludedCount: entries.filter(e => e.exclusionReasons.length > 0).length,
  });
}

export function buildInputCoverageLedger(
  entries: readonly InputCoverageEntry[],
  textual: TextualInputCoverage,
): InputCoverageLedger {
  const ordered = [...entries].sort((a, b) => a.inputOrder - b.inputOrder || a.mediaId.localeCompare(b.mediaId));
  const summary = summarizeEntries(ordered);
  return freeze({
    entries: ordered,
    summary,
    textual,
    coverageDigest: designDigest({ entries: ordered, summary, textual }),
  });
}

export function attachBindingsToCoverageLedger(
  ledger: InputCoverageLedger,
  slotBindings: readonly {
    readonly slotId: string;
    readonly effectiveRole: EffectiveRole;
    readonly bindings: readonly Binding[];
  }[],
): InputCoverageLedger {
  const byMedia = new Map<string, SelectedBindingRecord[]>();
  for (const slot of slotBindings) {
    for (const binding of slot.bindings) {
      const list = byMedia.get(binding.mediaId) ?? [];
      list.push({
        slotId: slot.slotId,
        effectiveRole: slot.effectiveRole,
        bindingSlot: binding.slot === 2 ? 2 : 1,
        role: binding.role,
      });
      byMedia.set(binding.mediaId, list);
    }
  }
  const updated = ledger.entries.map(entry => ({ ...entry, selectedBindings: byMedia.get(entry.mediaId) ?? [] }));
  return buildInputCoverageLedger(updated, ledger.textual);
}

function toAvailableCoverageEntry(
  ref: AvailableReferenceLike,
  index: number,
  primaryMediaId: string,
  duplicateOfMediaId: string | null,
  maxReferenceBytes?: number,
): InputCoverageEntry {
  const hasObservations = ref.metadata.evidence.length > 0;
  const identityStatus: InputIdentityStatus =
    ref.metadata.identityMatch === 'MATCH' ? 'CONFIRMED_MATCH'
      : ref.metadata.identityMatch === 'MISMATCH' ? 'CONFIRMED_MISMATCH' : 'UNRESOLVED';

  const exclusions: InputExclusionReason[] = [];
  if (ref.metadata.quality === 'UNUSABLE') exclusions.push('UNUSABLE_QUALITY');
  if (identityStatus === 'CONFIRMED_MISMATCH') exclusions.push('IDENTITY_MISMATCH');
  if (identityStatus === 'UNRESOLVED') exclusions.push('IDENTITY_UNRESOLVED');
  if (maxReferenceBytes !== undefined && ref.sizeBytes > maxReferenceBytes) exclusions.push('EXCEEDS_MAX_REFERENCE_BYTES');
  if (duplicateOfMediaId !== null) exclusions.push('DUPLICATE_CONTENT');

  const isEligible = identityStatus === 'CONFIRMED_MATCH'
    && ref.metadata.quality !== 'UNUSABLE'
    && (maxReferenceBytes === undefined || ref.sizeBytes <= maxReferenceBytes);
  const eligibleRoles: RequestedRole[] = isEligible
    ? [
      'hero', 'lifestyle', 'artistic',
      ...(ref.metadata.roles.includes('PACKAGING') ? (['packaging'] as const) : []),
      ...(ref.metadata.roles.includes('TEXTURE') ? (['texture'] as const) : []),
    ]
    : [];

  const provenance: FactProvenance = hasObservations
    ? 'PROVIDER_OBSERVED'
    : identityStatus === 'CONFIRMED_MATCH' || ref.metadata.mediaId === primaryMediaId
      ? 'USER_CONFIRMED'
      : 'TECHNICALLY_MEASURED';

  return freeze({
    mediaId: ref.metadata.mediaId,
    contentDigest: ref.derivativeSha256,
    inputOrder: index,
    registered: true,
    retrievalStatus: 'RETRIEVED',
    validationStatus: 'VALID',
    analysisStatus: hasObservations ? 'ANALYZED' : 'NOT_ANALYZED',
    identityStatus,
    evidenceProvenance: provenance,
    availableSemanticEvidence: ref.metadata.roles.filter(role => role !== 'UNCLASSIFIED'),
    duplicateOfMediaId,
    exclusionReasons: exclusions,
    eligibleRoles,
    selectedBindings: [],
  });
}

/**
 * Bridges callers holding validated AvailableReference[] directly into a canonical InputCoverageLedger.
 * Sorts canonically by mediaId so coverage digests are immune to arbitrary storage retrieval order.
 */
export function summarizeCoverageFromAvailableReferences(
  references: readonly AvailableReferenceLike[],
  primaryMediaId: string,
  textual: TextualInputCoverage,
  maxReferenceBytes?: number,
): InputCoverageLedger {
  const canonical = [...references].sort((a, b) => a.metadata.mediaId.localeCompare(b.metadata.mediaId));
  const seenDigestOwner = new Map<string, string>();
  const entries = canonical.map((ref, index) => {
    const duplicateOf = seenDigestOwner.get(ref.derivativeSha256) ?? null;
    if (!duplicateOf) seenDigestOwner.set(ref.derivativeSha256, ref.metadata.mediaId);
    return toAvailableCoverageEntry(ref, index, primaryMediaId, duplicateOf, maxReferenceBytes);
  });
  return buildInputCoverageLedger(entries, textual);
}
