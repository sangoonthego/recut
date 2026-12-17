import { freeze } from '../../generation-preparation/generation-spec';
import { designDigest, type ReferenceMetadata } from '../contract';
import type { ReferenceQualityAdvisory, ReferenceRole } from '../planning/reference-evidence';
import type {
  CampaignSelectedMediaInput,
  FactProvenance,
  InputAnalysisStatus,
  InputIdentityStatus,
} from './input-coverage';

export interface UserConfirmedFactInput {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly confirmedByUser: boolean;
  readonly evidenceMediaIds?: readonly string[];
}

export interface FactProvenanceRecord {
  readonly factId: string;
  readonly field: string;
  readonly value: string;
  readonly provenance: FactProvenance;
  readonly evidenceMediaIds: readonly string[];
  readonly status: 'CONFIRMED' | 'OBSERVED' | 'CONFLICTING' | 'REJECTED_STALE';
  readonly uncertaintyNote?: string;
}

export interface FactConflictRecord {
  readonly field: string;
  readonly confirmedValue: string;
  readonly observedValue: string;
  readonly observedMediaIds: readonly string[];
  readonly resolution: 'USER_CONFIRMED_PRESERVED';
}

export interface NormalizedReferenceObservation {
  readonly mediaId: string;
  readonly roles: readonly ReferenceRole[];
  readonly identityStatus: InputIdentityStatus;
  readonly identityMatch: ReferenceMetadata['identityMatch'];
  readonly quality: ReferenceMetadata['quality'];
  readonly analysisStatus: InputAnalysisStatus;
  readonly provenance: FactProvenance;
  readonly evidence: readonly { readonly mediaId: string; readonly observation: string }[];
  readonly stale: boolean;
  readonly uncertaintyNote?: string;
}

export interface BaselineUnderstandingInput {
  readonly inputRevision: string;
  readonly productIdentity: {
    readonly brand: string;
    readonly name: string;
    readonly category: string;
    readonly productType?: string;
    readonly description?: string;
  };
  readonly mediaInputs: readonly CampaignSelectedMediaInput[];
  readonly primaryMediaId: string;
  readonly userConfirmedIdentityMediaIds?: readonly string[];
  readonly userFacts?: readonly UserConfirmedFactInput[];
}

export interface ProductUnderstandingSnapshot {
  readonly mode: 'HONEST_BASELINE' | 'EXTERNAL_PROVIDER_MERGED';
  readonly inputRevision: string;
  readonly inputDigest: string;
  readonly referenceObservations: ReadonlyMap<string, NormalizedReferenceObservation>;
  readonly factRecords: readonly FactProvenanceRecord[];
  readonly conflicts: readonly FactConflictRecord[];
  readonly staleRejected: boolean;
  readonly staleReason: string | null;
  readonly unknownObservedMediaIds: readonly string[];
  readonly unanalyzedMediaIds: readonly string[];
  readonly advisories: readonly ReferenceQualityAdvisory[];
}

export const VALID_REFERENCE_ROLES: ReadonlySet<ReferenceRole> = new Set<ReferenceRole>([
  'FRONT', 'ALTERNATE', 'PACKAGING', 'HUMAN_SCALE', 'APPLICATOR', 'TEXTURE', 'UNCLASSIFIED',
]);

export function computeInputEvidenceDigest(input: BaselineUnderstandingInput): string {
  const normalizedMedia = [...input.mediaInputs]
    .sort((a, b) => a.mediaId.localeCompare(b.mediaId))
    .map(item => ({
      mediaId: item.mediaId,
      contentDigest: item.derivativeSha256 ?? item.contentDigest ?? null,
      retrievalStatus: item.retrievalStatus,
      validationStatus: item.validationStatus,
    }));
  const normalizedFacts = [...(input.userFacts ?? [])]
    .sort((a, b) => a.factId.localeCompare(b.factId))
    .map(f => ({ factId: f.factId, field: f.field, value: f.value.trim(), confirmed: f.confirmedByUser }));
  return designDigest({
    inputRevision: input.inputRevision,
    productIdentity: {
      brand: input.productIdentity.brand.trim(),
      name: input.productIdentity.name.trim(),
      category: input.productIdentity.category.trim(),
      productType: input.productIdentity.productType?.trim() ?? null,
      description: input.productIdentity.description?.trim() ?? null,
    },
    primaryMediaId: input.primaryMediaId,
    confirmedIds: [...new Set(input.userConfirmedIdentityMediaIds ?? [])].sort(),
    media: normalizedMedia,
    facts: normalizedFacts,
  });
}

function resolveBaselineIdentity(
  item: CampaignSelectedMediaInput,
  confirmedIds: ReadonlySet<string>,
): { status: InputIdentityStatus; match: ReferenceMetadata['identityMatch']; provenance: FactProvenance } {
  if (item.userConfirmedIdentity === 'MISMATCH') {
    return { status: 'CONFIRMED_MISMATCH', match: 'MISMATCH', provenance: 'USER_CONFIRMED' };
  }
  if (item.userConfirmedIdentity === 'MATCH' || confirmedIds.has(item.mediaId)) {
    return { status: 'CONFIRMED_MATCH', match: 'MATCH', provenance: 'USER_CONFIRMED' };
  }
  return { status: 'UNRESOLVED', match: 'UNKNOWN', provenance: 'UNKNOWN' };
}

/**
 * Deterministic zero-fabrication baseline product understanding.
 * Primary selection NEVER fabricates 'FRONT'; secondary uploads NEVER auto-promote to 'MATCH'.
 */
export function buildHonestBaselineUnderstanding(
  input: BaselineUnderstandingInput,
): ProductUnderstandingSnapshot {
  const inputDigest = computeInputEvidenceDigest(input);
  const confirmedSet = new Set(input.userConfirmedIdentityMediaIds ?? []);
  const observations = new Map<string, NormalizedReferenceObservation>();
  const unanalyzedMediaIds: string[] = [];

  for (const item of input.mediaInputs) {
    const identity = resolveBaselineIdentity(item, confirmedSet);
    const sanitizedExplicit = (item.explicitRoles ?? []).filter(role => VALID_REFERENCE_ROLES.has(role));
    const roles: readonly ReferenceRole[] = sanitizedExplicit.length > 0
      ? [...new Set(sanitizedExplicit)]
      : ['UNCLASSIFIED'];
    const quality: ReferenceMetadata['quality'] =
      item.validationStatus === 'INVALID' || item.retrievalStatus !== 'RETRIEVED'
        ? 'UNUSABLE'
        : (item.quality ?? 'USABLE');

    observations.set(item.mediaId, freeze({
      mediaId: item.mediaId,
      roles,
      identityStatus: identity.status,
      identityMatch: identity.match,
      quality,
      analysisStatus: 'NOT_ANALYZED',
      provenance: sanitizedExplicit.length > 0 ? 'USER_CONFIRMED' : identity.provenance,
      evidence: [],
      stale: false,
    }));
    unanalyzedMediaIds.push(item.mediaId);
  }

  const factRecords: FactProvenanceRecord[] = (input.userFacts ?? [])
    .filter(f => f.value.trim().length > 0)
    .map(f => freeze({
      factId: f.factId,
      field: f.field,
      value: f.value.trim(),
      provenance: f.confirmedByUser ? 'USER_CONFIRMED' : 'USER_PROVIDED',
      evidenceMediaIds: [...(f.evidenceMediaIds ?? [])],
      status: 'CONFIRMED',
    }));

  const advisories: ReferenceQualityAdvisory[] = unanalyzedMediaIds.length > 0
    ? [{
      code: 'UNCLASSIFIED_SECONDARY_REFERENCES',
      severity: 'INFO',
      message: 'Baseline mode records technical metadata and confirmed facts only; no visual analysis has run yet.',
    }]
    : [];

  return freeze({
    mode: 'HONEST_BASELINE',
    inputRevision: input.inputRevision,
    inputDigest,
    referenceObservations: observations,
    factRecords,
    conflicts: [],
    staleRejected: false,
    staleReason: null,
    unknownObservedMediaIds: [],
    unanalyzedMediaIds,
    advisories,
  });
}
