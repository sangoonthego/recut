import { freeze } from '../../src/generation-preparation/generation-spec';

export type HeldOutStatus =
  | 'VERIFIED_DISJOINT'
  | 'POSSIBLE_OVERLAP'
  | 'KNOWN_OVERLAP'
  | 'UNVERIFIED_INDEPENDENCE';

export type OverlapCheckStatus =
  | 'DISJOINT'
  | 'KNOWN_OVERLAP'
  | 'POSSIBLE_OVERLAP'
  | 'UNVERIFIED';

export type InventoryCoverageStatus =
  | 'COMPLETE_FOR_DECLARED_SCOPE'
  | 'PARTIAL_COVERAGE'
  | 'UNAVAILABLE';

export type ReferenceProvenanceKind = 'REAL_AUTHORIZED' | 'REAL_UNVERIFIED_RIGHTS' | 'SYNTHETIC';

export type AuthorizationStatus =
  | 'OPERATOR_AUTHORIZED'
  | 'EXPLICIT_LICENSE_AUTHORIZED'
  | 'PUBLIC_ACCESSIBLE_UNVERIFIED'
  | 'UNVERIFIED'
  | 'SYNTHETIC_FIXTURE_ONLY';

export interface CandidateProductInput {
  readonly benchmarkProductId: string;
  readonly productIdentity: string;
  readonly sku?: string;
  readonly brand: string;
  readonly productName: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly containerType: string;
  readonly provenanceKind: ReferenceProvenanceKind;
  readonly sourceProvenance: string;
  readonly referenceMediaIds: readonly string[];
  readonly sourceContentDigests: readonly string[];
  readonly rightsOrAuthorizationStatus: AuthorizationStatus;
  readonly licenseEvidence?: string;
  readonly operatorIdentityConfirmed?: boolean;
  readonly selectionRationale: string;
}

/**
 * Read-only exclusion inventory built from authorized IDs/digests only.
 * Never loads or inspects reserved Human Gold evaluation labels.
 */
export interface AuthorizedExclusionInventory {
  readonly inventoryVersion: string;
  readonly inventoryDigest?: string;
  readonly coverageStatus?: InventoryCoverageStatus;
  readonly knownCoverageGaps?: readonly string[];
  readonly developmentProductIdentities?: readonly string[];
  readonly developmentSkus?: readonly string[];
  readonly developmentBrands?: readonly string[];
  readonly trainingProductIdentities: readonly string[];
  readonly trainingSkus: readonly string[];
  readonly trainingSourceSha256s: readonly string[];
  readonly trainingTargetSha256s: readonly string[];
  readonly trainingNearDuplicateDigests: readonly string[];
  readonly humanGoldProductIdentities: readonly string[];
  readonly humanGoldSkus: readonly string[];
  readonly humanGoldSourceSha256s: readonly string[];
  readonly reservedEvaluationProductIds?: readonly string[];
  readonly reservedEvaluationImageSha256?: readonly string[];
  readonly historicalTuningProductIdentities: readonly string[];
  readonly historicalTuningBrands: readonly string[];
  readonly historicalTuningImageSha256?: readonly string[];
}

export interface ProductSelectionManifestEntry {
  readonly benchmarkProductId: string;
  readonly productIdentity: string;
  readonly brand: string;
  readonly productName: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly containerType: string;
  readonly provenanceKind: ReferenceProvenanceKind;
  readonly sourceProvenance: string;
  readonly referenceMediaIds: readonly string[];
  readonly sourceContentDigests: readonly string[];
  readonly rightsOrAuthorizationStatus: AuthorizationStatus;
  readonly licenseEvidence?: string;
  readonly developmentOverlapStatus: OverlapCheckStatus;
  readonly brandLevelOverlapObserved: boolean;
  readonly trainingOverlapStatus: OverlapCheckStatus;
  readonly humanGoldOverlapStatus: OverlapCheckStatus;
  readonly historicalTuningOverlapStatus: OverlapCheckStatus;
  readonly heldOutStatus: HeldOutStatus;
  readonly eligibleForRealBenchmark: boolean;
  readonly selectionRationale: string;
  readonly knownLimitations: readonly string[];
}

function norm(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function tokens(value: string): Set<string> {
  return new Set(norm(value).split(' ').filter(t => t.length >= 3));
}

function hasNormalizedMatch(candidates: readonly string[], targets: readonly string[]): boolean {
  const targetSet = new Set(targets.map(norm).filter(Boolean));
  return candidates.map(norm).filter(Boolean).some(v => targetSet.has(v));
}

function hasAmbiguousAliasOverlap(
  brand: string,
  productName: string,
  targets: readonly string[],
): boolean {
  const b = norm(brand);
  const nameTokens = tokens(productName);
  if (!b || nameTokens.size === 0) return false;
  for (const target of targets) {
    const nt = norm(target);
    if (!nt.includes(b)) continue;
    const tTokens = tokens(target);
    let shared = 0;
    for (const tok of nameTokens) {
      if (tTokens.has(tok)) shared += 1;
    }
    if (shared >= 2 || (nameTokens.size === 1 && shared === 1)) {
      return true;
    }
  }
  return false;
}

function hasExactDigestMatch(digests: readonly string[], targets: readonly string[]): boolean {
  const targetSet = new Set(targets.map(d => d.toLowerCase()));
  return digests.some(d => targetSet.has(d.toLowerCase()));
}

function isAuthorizedStatus(status: AuthorizationStatus): boolean {
  return status === 'OPERATOR_AUTHORIZED' || status === 'EXPLICIT_LICENSE_AUTHORIZED';
}

/**
 * Audits candidate product independence against an authorized exclusion inventory.
 * Excludes development products even when training_approved=false, distinguishes product-level
 * vs brand-level overlap, flags ambiguous aliases as POSSIBLE_OVERLAP, rejects unverified
 * public-accessibility claims and synthetic inputs, and requires usable inventory coverage.
 */
export function auditProductIndependence(
  candidate: CandidateProductInput,
  inventory?: AuthorizedExclusionInventory,
): ProductSelectionManifestEntry {
  const limitations: string[] = [];
  const productKeys = [
    candidate.productIdentity,
    `${candidate.brand} ${candidate.productName}`,
    ...(candidate.sku ? [candidate.sku] : []),
  ];

  if (candidate.provenanceKind === 'SYNTHETIC') {
    limitations.push('Synthetic fixture references cannot be classified as real held-out product evidence.');
  }
  if (!isAuthorizedStatus(candidate.rightsOrAuthorizationStatus)) {
    limitations.push(`Source rights status is ${candidate.rightsOrAuthorizationStatus}; explicit license or operator authorization required.`);
  }
  if (candidate.operatorIdentityConfirmed === false) {
    limitations.push('Operator identity confirmation is pending; agent visual review alone does not constitute operator confirmation.');
  }

  const coverageStatus = inventory?.coverageStatus ?? (inventory ? 'COMPLETE_FOR_DECLARED_SCOPE' : 'UNAVAILABLE');
  if (!inventory || coverageStatus === 'UNAVAILABLE') {
    limitations.push('Authorized training/development/Human Gold exclusion inventory is unavailable; independence is UNVERIFIED_INDEPENDENCE.');
    return freeze({
      benchmarkProductId: candidate.benchmarkProductId,
      productIdentity: candidate.productIdentity,
      brand: candidate.brand,
      productName: candidate.productName,
      category: candidate.category,
      containerType: candidate.containerType,
      provenanceKind: candidate.provenanceKind,
      sourceProvenance: candidate.sourceProvenance,
      referenceMediaIds: [...candidate.referenceMediaIds],
      sourceContentDigests: [...candidate.sourceContentDigests],
      rightsOrAuthorizationStatus: candidate.rightsOrAuthorizationStatus,
      ...(candidate.licenseEvidence ? { licenseEvidence: candidate.licenseEvidence } : {}),
      developmentOverlapStatus: 'UNVERIFIED',
      brandLevelOverlapObserved: false,
      trainingOverlapStatus: 'UNVERIFIED',
      humanGoldOverlapStatus: 'UNVERIFIED',
      historicalTuningOverlapStatus: 'UNVERIFIED',
      heldOutStatus: 'UNVERIFIED_INDEPENDENCE',
      eligibleForRealBenchmark: false,
      selectionRationale: candidate.selectionRationale,
      knownLimitations: limitations,
    });
  }

  if (inventory.knownCoverageGaps && inventory.knownCoverageGaps.length > 0) {
    limitations.push(...inventory.knownCoverageGaps.map(g => `Inventory gap: ${g}`));
  }

  const devIdentities = inventory.developmentProductIdentities ?? [];
  const devSkus = inventory.developmentSkus ?? [];
  const devExactHit = hasNormalizedMatch(productKeys, [...devIdentities, ...devSkus]);
  const devAliasHit = !devExactHit && hasAmbiguousAliasOverlap(candidate.brand, candidate.productName, devIdentities);
  const developmentOverlapStatus: OverlapCheckStatus =
    devExactHit ? 'KNOWN_OVERLAP' : devAliasHit ? 'POSSIBLE_OVERLAP' : 'DISJOINT';

  if (devExactHit) {
    limitations.push('Product overlaps local development/acquisition corpus (excluded regardless of training_approved flag).');
  } else if (devAliasHit) {
    limitations.push('Ambiguous brand+product alias overlap with development corpus; requires review (POSSIBLE_OVERLAP).');
  }

  const brandLevelOverlapObserved = hasNormalizedMatch([candidate.brand], inventory.developmentBrands ?? []);
  if (brandLevelOverlapObserved && developmentOverlapStatus === 'DISJOINT') {
    limitations.push('Brand appears in development corpus on other products; product-level SKU/identity is distinct.');
  }

  const trainIdentityHit =
    hasNormalizedMatch(productKeys, [...inventory.trainingProductIdentities, ...inventory.trainingSkus]);
  const trainAliasHit =
    !trainIdentityHit && hasAmbiguousAliasOverlap(candidate.brand, candidate.productName, inventory.trainingProductIdentities);
  const trainHashHit =
    hasExactDigestMatch(candidate.sourceContentDigests, [
      ...inventory.trainingSourceSha256s,
      ...inventory.trainingTargetSha256s,
      ...(inventory.reservedEvaluationImageSha256 ?? []),
    ]);
  const trainNearDupHit =
    hasExactDigestMatch(candidate.sourceContentDigests, inventory.trainingNearDuplicateDigests);

  const trainingOverlapStatus: OverlapCheckStatus =
    trainIdentityHit || trainHashHit
      ? 'KNOWN_OVERLAP'
      : trainAliasHit || trainNearDupHit
        ? 'POSSIBLE_OVERLAP'
        : 'DISJOINT';

  if (trainIdentityHit && !trainHashHit) {
    limitations.push('Product-level training overlap detected even though image SHA-256 digests differ.');
  } else if (trainHashHit) {
    limitations.push('Source image SHA-256 overlaps training or reserved evaluation dataset inventory.');
  } else if (trainAliasHit || trainNearDupHit) {
    limitations.push('Possible alias or near-duplicate overlap with training inventory.');
  }

  const goldIdentityHit =
    hasNormalizedMatch(productKeys, [
      ...inventory.humanGoldProductIdentities,
      ...inventory.humanGoldSkus,
      ...(inventory.reservedEvaluationProductIds ?? []),
    ]);
  const goldHashHit =
    hasExactDigestMatch(candidate.sourceContentDigests, inventory.humanGoldSourceSha256s);
  const humanGoldOverlapStatus: OverlapCheckStatus =
    goldIdentityHit || goldHashHit ? 'KNOWN_OVERLAP' : 'DISJOINT';

  if (humanGoldOverlapStatus === 'KNOWN_OVERLAP') {
    limitations.push('Reserved Human Gold or evaluation product/digest detected; excluded to prevent contamination.');
  }

  const tuningHit =
    hasNormalizedMatch(productKeys, inventory.historicalTuningProductIdentities)
    || hasNormalizedMatch([candidate.brand], inventory.historicalTuningBrands)
    || hasExactDigestMatch(candidate.sourceContentDigests, inventory.historicalTuningImageSha256 ?? []);
  const historicalTuningOverlapStatus: OverlapCheckStatus = tuningHit ? 'KNOWN_OVERLAP' : 'DISJOINT';
  if (tuningHit) {
    limitations.push('Product, brand, or digest overlaps historical compiler tuning fixtures (e.g., Good Molecules).');
  }

  const hasValidLicenseEvidence =
    candidate.rightsOrAuthorizationStatus !== 'EXPLICIT_LICENSE_AUTHORIZED'
    || Boolean(candidate.licenseEvidence && candidate.licenseEvidence.trim().length > 0);
  if (!hasValidLicenseEvidence) {
    limitations.push('EXPLICIT_LICENSE_AUTHORIZED requires explicit non-empty licenseEvidence.');
  }

  let heldOutStatus: HeldOutStatus = coverageStatus === 'PARTIAL_COVERAGE' ? 'UNVERIFIED_INDEPENDENCE' : 'VERIFIED_DISJOINT';
  if (
    developmentOverlapStatus === 'KNOWN_OVERLAP'
    || trainingOverlapStatus === 'KNOWN_OVERLAP'
    || humanGoldOverlapStatus === 'KNOWN_OVERLAP'
    || historicalTuningOverlapStatus === 'KNOWN_OVERLAP'
  ) {
    heldOutStatus = 'KNOWN_OVERLAP';
  } else if (developmentOverlapStatus === 'POSSIBLE_OVERLAP' || trainingOverlapStatus === 'POSSIBLE_OVERLAP') {
    heldOutStatus = 'POSSIBLE_OVERLAP';
  } else if (candidate.provenanceKind === 'SYNTHETIC') {
    heldOutStatus = 'UNVERIFIED_INDEPENDENCE';
  } else if (coverageStatus === 'PARTIAL_COVERAGE') {
    limitations.push('Exclusion inventory coverageStatus is PARTIAL_COVERAGE; full declared-scope independence is UNVERIFIED_INDEPENDENCE.');
  }

  const eligibleForRealBenchmark =
    candidate.provenanceKind === 'REAL_AUTHORIZED'
    && isAuthorizedStatus(candidate.rightsOrAuthorizationStatus)
    && hasValidLicenseEvidence
    && heldOutStatus === 'VERIFIED_DISJOINT'
    && candidate.sourceContentDigests.length > 0
    && candidate.operatorIdentityConfirmed !== false;

  return freeze({
    benchmarkProductId: candidate.benchmarkProductId,
    productIdentity: candidate.productIdentity,
    brand: candidate.brand,
    productName: candidate.productName,
    category: candidate.category,
    containerType: candidate.containerType,
    provenanceKind: candidate.provenanceKind,
    sourceProvenance: candidate.sourceProvenance,
    referenceMediaIds: [...candidate.referenceMediaIds],
    sourceContentDigests: [...candidate.sourceContentDigests],
    rightsOrAuthorizationStatus: candidate.rightsOrAuthorizationStatus,
    ...(candidate.licenseEvidence ? { licenseEvidence: candidate.licenseEvidence } : {}),
    developmentOverlapStatus,
    brandLevelOverlapObserved,
    trainingOverlapStatus,
    humanGoldOverlapStatus,
    historicalTuningOverlapStatus,
    heldOutStatus,
    eligibleForRealBenchmark,
    selectionRationale: candidate.selectionRationale,
    knownLimitations: limitations,
  });
}
