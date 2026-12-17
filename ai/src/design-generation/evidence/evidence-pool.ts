import { freeze } from '../../generation-preparation/generation-spec';
import { designDigest, type WorkerProfile } from '../contract';
import type { AvailableReference } from '../references';
import {
  evaluateBaselineEligibility,
  type BaselineEligibilityResult,
  type RequestedRole,
} from '../planning/eligibility-policy';
import type { ReferenceQualityAdvisory } from '../planning/reference-evidence';
import {
  buildInputCoverageLedger,
  buildTextualInputCoverage,
  type BuildTextualCoverageInput,
  type CampaignSelectedMediaInput,
  type FactProvenance,
  type InputCoverageEntry,
  type InputCoverageLedger,
  type InputExclusionReason,
} from './input-coverage';
import {
  buildHonestBaselineUnderstanding,
  type BaselineUnderstandingInput,
  type FactConflictRecord,
  type FactProvenanceRecord,
  type NormalizedReferenceObservation,
  type ProductUnderstandingSnapshot,
} from './product-understanding';
import {
  ingestExternalVisualObservations,
  type ExternalVisualObservationInput,
} from './provider-observation-normalizer';

export interface SemanticEvidenceDimension {
  readonly available: boolean;
  readonly evidenceMediaIds: readonly string[];
  readonly provenance: FactProvenance;
  readonly note: string;
}

/** Seven independent semantic evidence dimensions aligned to canonical ReferenceRole enum; none may be inferred from another without evidence. */
export interface IndependentSemanticEvidence {
  readonly productAppearance: SemanticEvidenceDimension;
  readonly packaging: SemanticEvidenceDimension;
  readonly frontView: SemanticEvidenceDimension;
  readonly alternateView: SemanticEvidenceDimension;
  readonly humanScale: SemanticEvidenceDimension;
  readonly texture: SemanticEvidenceDimension;
  readonly applicatorDetail: SemanticEvidenceDimension;
}

export interface BuildEvidencePoolInput {
  readonly inputRevision: string;
  readonly textual: BuildTextualCoverageInput;
  readonly mediaInputs: readonly CampaignSelectedMediaInput[];
  readonly primaryMediaId: string;
  readonly userConfirmedIdentityMediaIds?: readonly string[];
  readonly userFacts?: BaselineUnderstandingInput['userFacts'];
  readonly externalObservations?: ExternalVisualObservationInput;
  readonly profile: WorkerProfile;
}

export interface ValidatedProductEvidencePool {
  readonly inputRevision: string;
  readonly inputDigest: string;
  readonly evidenceDigest: string;
  readonly primaryMediaId: string;
  readonly understanding: ProductUnderstandingSnapshot;
  readonly coverageLedger: InputCoverageLedger;
  readonly semanticEvidence: IndependentSemanticEvidence;
  readonly availableReferences: readonly AvailableReference[];
  readonly usableIdentityMediaIds: readonly string[];
  readonly factRecords: readonly FactProvenanceRecord[];
  readonly conflicts: readonly FactConflictRecord[];
  readonly staleEvidenceRejected: boolean;
  readonly advisories: readonly ReferenceQualityAdvisory[];
}

export interface PoolEligibilityResult extends BaselineEligibilityResult {
  readonly poolAdvisories: readonly ReferenceQualityAdvisory[];
  readonly semanticEvidence: IndependentSemanticEvidence;
  readonly staleEvidenceRejected: boolean;
}

function collectExclusions(
  item: CampaignSelectedMediaInput,
  obs: NormalizedReferenceObservation,
  duplicateOfMediaId: string | null,
  profile: WorkerProfile,
): InputExclusionReason[] {
  const reasons: InputExclusionReason[] = [...(item.exclusionReasons ?? [])];
  if (item.retrievalStatus === 'MISSING') reasons.push('NOT_RETRIEVED');
  if (item.retrievalStatus === 'FAILED') reasons.push('RETRIEVAL_FAILED');
  if (item.validationStatus === 'INVALID') reasons.push('INVALID_MEDIA');
  if (item.validationStatus === 'UNVALIDATED') reasons.push('UNVALIDATED');
  if (obs.stale) reasons.push('STALE_EVIDENCE');
  if (obs.quality === 'UNUSABLE') reasons.push('UNUSABLE_QUALITY');
  if (obs.identityStatus === 'CONFIRMED_MISMATCH') reasons.push('IDENTITY_MISMATCH');
  if (obs.identityStatus === 'UNRESOLVED') reasons.push('IDENTITY_UNRESOLVED');
  if (item.sizeBytes !== undefined && item.sizeBytes > profile.maxReferenceBytes) {
    reasons.push('EXCEEDS_MAX_REFERENCE_BYTES');
  }
  if (duplicateOfMediaId !== null) reasons.push('DUPLICATE_CONTENT');
  return [...new Set(reasons)];
}

function buildDimension(
  eligibleObs: readonly NormalizedReferenceObservation[],
  predicate: (obs: NormalizedReferenceObservation) => boolean,
  availableNote: string,
  missingNote: string,
): SemanticEvidenceDimension {
  const matched = eligibleObs.filter(predicate);
  if (matched.length === 0) {
    return freeze({ available: false, evidenceMediaIds: [], provenance: 'UNKNOWN', note: missingNote });
  }
  const provenance: FactProvenance = matched.some(m => m.provenance === 'PROVIDER_OBSERVED')
    ? 'PROVIDER_OBSERVED'
    : matched.some(m => m.provenance === 'USER_CONFIRMED')
      ? 'USER_CONFIRMED'
      : 'TECHNICALLY_MEASURED';
  return freeze({ available: true, evidenceMediaIds: matched.map(m => m.mediaId), provenance, note: availableNote });
}

function buildSemanticEvidence(obs: readonly NormalizedReferenceObservation[]): IndependentSemanticEvidence {
  return freeze({
    productAppearance: buildDimension(obs, o => o.identityStatus === 'CONFIRMED_MATCH', 'Confirmed product reference provides visible appearance.', 'No identity-confirmed product reference is available.'),
    packaging: buildDimension(obs, o => o.roles.includes('PACKAGING'), 'Verified packaging reference is present.', 'No verified packaging reference exists; carton must not be fabricated.'),
    frontView: buildDimension(obs, o => o.roles.includes('FRONT'), 'Verified frontal view reference is present.', 'Frontal camera angle has not been verified.'),
    alternateView: buildDimension(obs, o => o.roles.includes('ALTERNATE'), 'Verified alternate-angle reference is present.', 'No verified alternate-angle reference is available.'),
    humanScale: buildDimension(obs, o => o.roles.includes('HUMAN_SCALE'), 'Verified human-scale reference is present.', 'No verified human-scale reference; lifestyle stays hand-free.'),
    texture: buildDimension(obs, o => o.roles.includes('TEXTURE'), 'Verified formula texture reference is present.', 'No verified formula texture reference; swatches must not be fabricated.'),
    applicatorDetail: buildDimension(obs, o => o.roles.includes('APPLICATOR'), 'Verified applicator or detail reference is present.', 'No verified applicator/detail reference is available.'),
  });
}

function buildPoolAdvisories(
  mediaInputs: readonly CampaignSelectedMediaInput[],
  understanding: ProductUnderstandingSnapshot,
  usableCount: number,
  semantic: IndependentSemanticEvidence,
): ReferenceQualityAdvisory[] {
  const advisories: ReferenceQualityAdvisory[] = [...understanding.advisories];
  if (usableCount === 1) {
    advisories.push({ code: 'SINGLE_REFERENCE_ONLY', severity: 'INFO', message: 'Single confirmed product reference active; multi-view assets are optional.' });
  }
  if (mediaInputs.some(item => item.backgroundComplexity === 'COMPLEX')) {
    advisories.push({ code: 'LIMITED_REFERENCE_QUALITY', severity: 'INFO', message: 'Complex background noted; generation remains permitted with advisory.' });
  }
  if (!semantic.frontView.available && usableCount > 0) {
    advisories.push({ code: 'MISSING_ALTERNATE_VIEWS', severity: 'INFO', message: 'Primary selection does not verify frontal view classification.' });
  }
  if (understanding.conflicts.length > 0) {
    advisories.push({ code: 'UNCLASSIFIED_SECONDARY_REFERENCES', severity: 'INFO', message: 'Provider observations conflicted with user-confirmed facts; confirmed facts preserved.' });
  }
  return advisories;
}

function evaluateMediaEntry(
  item: CampaignSelectedMediaInput,
  obs: NormalizedReferenceObservation,
  duplicateOf: string | null,
  profile: WorkerProfile,
): {
  readonly entry: InputCoverageEntry;
  readonly availableRef: AvailableReference | null;
  readonly usable: boolean;
} {
  const digest = item.derivativeSha256 ?? item.contentDigest;
  const exclusionReasons = collectExclusions(item, obs, duplicateOf, profile);
  const technicalBlock = item.retrievalStatus !== 'RETRIEVED' || item.validationStatus !== 'VALID'
    || !item.derivativeAssetId || !item.derivativeSha256 || !item.sizeBytes || item.sizeBytes < 1;

  const availableRef: AvailableReference | null = technicalBlock
    ? null
    : {
      derivativeAssetId: item.derivativeAssetId!,
      derivativeSha256: item.derivativeSha256!,
      sizeBytes: item.sizeBytes!,
      metadata: {
        mediaId: item.mediaId,
        sha256: item.derivativeSha256!,
        roles: [...obs.roles],
        identityMatch: obs.identityMatch,
        quality: obs.quality,
        evidence: [...obs.evidence],
      },
    };

  const usable = !technicalBlock && !obs.stale && obs.identityStatus === 'CONFIRMED_MATCH'
    && obs.quality !== 'UNUSABLE' && item.sizeBytes! <= profile.maxReferenceBytes;
  const eligibleRoles: RequestedRole[] = usable
    ? [
      'hero', 'lifestyle', 'artistic',
      ...(obs.roles.includes('PACKAGING') ? (['packaging'] as const) : []),
      ...(obs.roles.includes('TEXTURE') ? (['texture'] as const) : []),
    ]
    : [];

  return {
    availableRef,
    usable,
    entry: freeze({
      mediaId: item.mediaId,
      contentDigest: digest,
      inputOrder: item.inputOrder,
      registered: item.registered ?? true,
      retrievalStatus: item.retrievalStatus,
      validationStatus: item.validationStatus,
      analysisStatus: obs.analysisStatus,
      identityStatus: obs.identityStatus,
      evidenceProvenance: obs.provenance,
      availableSemanticEvidence: obs.roles.filter(role => role !== 'UNCLASSIFIED'),
      duplicateOfMediaId: duplicateOf,
      exclusionReasons,
      eligibleRoles,
      selectedBindings: [],
    }),
  };
}

/** Builds a storage-independent, provider-neutral ValidatedProductEvidencePool. */
export function buildValidatedEvidencePool(input: BuildEvidencePoolInput): ValidatedProductEvidencePool {
  const textual = buildTextualInputCoverage(input.textual);
  const baseline = buildHonestBaselineUnderstanding({
    inputRevision: input.inputRevision,
    productIdentity: {
      brand: input.textual.brand,
      name: input.textual.name,
      category: input.textual.category,
      productType: input.textual.productType,
      description: input.textual.description,
    },
    mediaInputs: input.mediaInputs,
    primaryMediaId: input.primaryMediaId,
    userConfirmedIdentityMediaIds: input.userConfirmedIdentityMediaIds,
    userFacts: input.userFacts,
  });
  const understanding = input.externalObservations
    ? ingestExternalVisualObservations(baseline, input.mediaInputs, input.externalObservations)
    : baseline;

  const seenDigestOwner = new Map<string, string>();
  const entries: InputCoverageEntry[] = [];
  const availableReferences: AvailableReference[] = [];
  const eligibleObs: NormalizedReferenceObservation[] = [];

  for (const item of [...input.mediaInputs].sort((a, b) => a.inputOrder - b.inputOrder || a.mediaId.localeCompare(b.mediaId))) {
    const obs = understanding.referenceObservations.get(item.mediaId)!;
    const digest = item.derivativeSha256 ?? item.contentDigest;
    const duplicateOf = digest ? (seenDigestOwner.get(digest) ?? null) : null;
    if (digest && !duplicateOf) seenDigestOwner.set(digest, item.mediaId);
    const result = evaluateMediaEntry(item, obs, duplicateOf, input.profile);
    entries.push(result.entry);
    if (result.availableRef) availableReferences.push(result.availableRef);
    if (result.usable) eligibleObs.push(obs);
  }

  const coverageLedger = buildInputCoverageLedger(entries, textual);
  const semanticEvidence = buildSemanticEvidence(eligibleObs);
  const usableIdentityMediaIds = eligibleObs.map(o => o.mediaId);
  const advisories = buildPoolAdvisories(input.mediaInputs, understanding, usableIdentityMediaIds.length, semanticEvidence);
  const evidenceDigest = designDigest({
    inputDigest: understanding.inputDigest,
    coverageDigest: coverageLedger.coverageDigest,
    semanticEvidence,
    factRecords: understanding.factRecords,
    conflicts: understanding.conflicts,
    staleRejected: understanding.staleRejected,
  });

  return freeze({
    inputRevision: input.inputRevision,
    inputDigest: understanding.inputDigest,
    evidenceDigest,
    primaryMediaId: input.primaryMediaId,
    understanding,
    coverageLedger,
    semanticEvidence,
    availableReferences,
    usableIdentityMediaIds,
    factRecords: understanding.factRecords,
    conflicts: understanding.conflicts,
    staleEvidenceRejected: understanding.staleRejected,
    advisories,
  });
}

/** Evaluates adaptive eligibility from a ValidatedProductEvidencePool, reusing evaluateBaselineEligibility. */
export function evaluatePoolEligibility(input: {
  readonly pool: ValidatedProductEvidencePool;
  readonly requestedRoles: readonly RequestedRole[];
  readonly profile: WorkerProfile;
  readonly requestedSize?: { readonly width: number; readonly height: number };
}): PoolEligibilityResult {
  const base = evaluateBaselineEligibility({
    requestedRoles: input.requestedRoles,
    references: input.pool.availableReferences,
    primaryMediaId: input.pool.primaryMediaId,
    profile: input.profile,
    requestedSize: input.requestedSize,
  });
  const combinedAdvisories = [...base.advisories];
  for (const advisory of input.pool.advisories) {
    if (!combinedAdvisories.some(a => a.code === advisory.code && a.message === advisory.message)) {
      combinedAdvisories.push(advisory);
    }
  }
  return freeze({
    ...base,
    advisories: combinedAdvisories,
    poolAdvisories: input.pool.advisories,
    semanticEvidence: input.pool.semanticEvidence,
    staleEvidenceRejected: input.pool.staleEvidenceRejected,
  });
}
