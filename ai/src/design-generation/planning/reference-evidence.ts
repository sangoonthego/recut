import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import { validateDesign, type ReferenceMetadata, type WorkerProfile } from '../contract';
import type { AvailableReference } from '../references';

export type ReferenceRole = ReferenceMetadata['roles'][number];
export type ReferenceCoverageTier = 'BASIC' | 'ENHANCED' | 'RICH';
export type EvidenceProvenanceKind =
  | 'USER_CONFIRMED'
  | 'PROVIDER_OBSERVED'
  | 'TECHNICAL_ONLY'
  | 'UNKNOWN';

export type ReferenceAdvisoryCode =
  | 'SINGLE_REFERENCE_ONLY'
  | 'LIMITED_REFERENCE_QUALITY'
  | 'MISSING_ALTERNATE_VIEWS'
  | 'MISSING_PACKAGING_EVIDENCE'
  | 'MISSING_TEXTURE_EVIDENCE'
  | 'MISSING_HUMAN_SCALE_EVIDENCE'
  | 'UNCLASSIFIED_SECONDARY_REFERENCES';

export interface ReferenceQualityAdvisory {
  readonly code: ReferenceAdvisoryCode;
  readonly severity: 'INFO';
  readonly message: string;
}

export interface ReferenceEvidenceAssessment {
  readonly coverageTier: ReferenceCoverageTier;
  readonly identityEvidence: {
    readonly available: boolean;
    readonly provenance: EvidenceProvenanceKind;
    readonly primaryMediaId: string | null;
  };
  readonly referenceQuality: {
    readonly primaryQuality: ReferenceMetadata['quality'] | null;
    readonly provenance: 'TECHNICAL_ONLY' | 'UNKNOWN';
  };
  readonly containerEvidence: {
    readonly available: boolean;
    readonly provenance: EvidenceProvenanceKind;
  };
  readonly packagingEvidence: {
    readonly available: boolean;
    readonly insidePrimary: boolean;
    readonly hasSeparateFrontReference: boolean;
    readonly provenance: EvidenceProvenanceKind;
  };
  readonly textureEvidence: {
    readonly available: boolean;
    readonly insidePrimary: boolean;
    readonly hasSeparateFrontReference: boolean;
    readonly provenance: EvidenceProvenanceKind;
  };
  readonly humanScaleEvidence: {
    readonly available: boolean;
    readonly provenance: EvidenceProvenanceKind;
  };
  readonly viewCoverage: {
    readonly usableReferenceCount: number;
    readonly bindableReferenceCount: number;
    readonly distinctVerifiedRoles: readonly ReferenceRole[];
    readonly hasAlternateView: boolean;
    readonly unclassifiedReferenceCount: number;
  };
  readonly advisories: readonly ReferenceQualityAdvisory[];
}

export interface EvaluatedReferencePool {
  readonly primary: AvailableReference | null;
  readonly usable: readonly AvailableReference[];
  readonly extras: readonly AvailableReference[];
  readonly availableRoles: readonly ReferenceRole[];
  readonly anyIdentityMatchIgnoringSize: boolean;
  readonly primaryExceedsTotalBudget: boolean;
  readonly assessment: ReferenceEvidenceAssessment;
  readonly canBindRole: (role: ReferenceRole) => boolean;
  readonly hasUnboundedRole: (role: ReferenceRole) => boolean;
}

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;
const COMPLEMENTARY_ROLES: ReadonlySet<ReferenceRole> = new Set([
  'ALTERNATE', 'PACKAGING', 'TEXTURE', 'HUMAN_SCALE', 'APPLICATOR',
]);

const ADVISORY_MESSAGES: Readonly<Record<ReferenceAdvisoryCode, string>> = {
  SINGLE_REFERENCE_ONLY:
    'You can generate with your current product image. Adding more product angles may improve shape and label consistency.',
  LIMITED_REFERENCE_QUALITY:
    'Primary reference quality is limited. A sharper, well-lit photo may improve fine label fidelity.',
  MISSING_ALTERNATE_VIEWS:
    'No alternate product angles are verified; compositions will focus on visible angles without inventing unseen sides.',
  MISSING_PACKAGING_EVIDENCE:
    'No verified packaging evidence is available; packaging requests use an explicit Alternate Hero fallback.',
  MISSING_TEXTURE_EVIDENCE:
    'No verified texture reference is available; genuine texture shots require verified texture evidence.',
  MISSING_HUMAN_SCALE_EVIDENCE:
    'No human-scale reference is available; lifestyle shots will use hand-free tabletop framing.',
  UNCLASSIFIED_SECONDARY_REFERENCES:
    'Additional uploaded images are unclassified and are not treated as verified identity or specialized role evidence.',
};

export function validateAvailableReferences(references: readonly AvailableReference[]): void {
  if (!Array.isArray(references)) throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
  const referenceIds = new Set<string>();
  const derivativeIds = new Set<string>();
  for (const reference of references) {
    if (!reference || typeof reference !== 'object') throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    const meta = validateDesign<ReferenceMetadata>('ReferenceMetadata', reference.metadata);
    if (
      meta.sha256 !== reference.derivativeSha256
      || referenceIds.has(meta.mediaId)
      || derivativeIds.has(reference.derivativeAssetId)
      || !ID_PATTERN.test(reference.derivativeAssetId)
      || !Number.isSafeInteger(reference.sizeBytes)
      || reference.sizeBytes < 1
    ) {
      throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    }
    referenceIds.add(meta.mediaId);
    derivativeIds.add(reference.derivativeAssetId);
  }
}

export function isUsableReferenceMatch(reference: AvailableReference, byteLimit: number): boolean {
  return (
    reference.metadata.identityMatch === 'MATCH'
    && reference.metadata.quality !== 'UNUSABLE'
    && reference.sizeBytes <= byteLimit
  );
}

export function rankUsableReferences(
  references: readonly AvailableReference[],
  primaryMediaId: string,
  maxReferenceBytes: number,
): AvailableReference[] {
  const usable = references.filter(reference => isUsableReferenceMatch(reference, maxReferenceBytes));
  const primaryRank = ({ metadata }: AvailableReference) =>
    metadata.mediaId === primaryMediaId ? -1 : metadata.roles.includes('FRONT') ? 0 : 1;
  return usable.sort(
    (a, b) =>
      primaryRank(a) - primaryRank(b)
      || Number(b.metadata.quality === 'USABLE') - Number(a.metadata.quality === 'USABLE')
      || (a.metadata.mediaId < b.metadata.mediaId ? -1 : 1),
  );
}

function inferRoleProvenance(references: readonly AvailableReference[], role: ReferenceRole): EvidenceProvenanceKind {
  const matches = references.filter(ref => ref.metadata.roles.includes(role));
  if (matches.length === 0) return 'UNKNOWN';
  return matches.some(ref => ref.metadata.evidence.length > 0) ? 'PROVIDER_OBSERVED' : 'USER_CONFIRMED';
}

function deriveCoverageTier(distinctVerifiedRoles: readonly ReferenceRole[]): ReferenceCoverageTier {
  const complementaryCount = distinctVerifiedRoles.filter(role => COMPLEMENTARY_ROLES.has(role)).length;
  return complementaryCount >= 3 ? 'RICH' : complementaryCount >= 1 ? 'ENHANCED' : 'BASIC';
}

function buildQualityAdvisories(flags: {
  hasPrimary: boolean;
  primaryLimited: boolean;
  bindableCount: number;
  hasAlternateView: boolean;
  hasPackaging: boolean;
  hasTexture: boolean;
  hasHumanScale: boolean;
  unclassifiedReferenceCount: number;
}): ReferenceQualityAdvisory[] {
  if (!flags.hasPrimary) return [];
  const triggers: readonly [boolean, ReferenceAdvisoryCode][] = [
    [flags.bindableCount === 1, 'SINGLE_REFERENCE_ONLY'],
    [flags.primaryLimited, 'LIMITED_REFERENCE_QUALITY'],
    [!flags.hasAlternateView, 'MISSING_ALTERNATE_VIEWS'],
    [!flags.hasPackaging, 'MISSING_PACKAGING_EVIDENCE'],
    [!flags.hasTexture, 'MISSING_TEXTURE_EVIDENCE'],
    [!flags.hasHumanScale, 'MISSING_HUMAN_SCALE_EVIDENCE'],
    [flags.unclassifiedReferenceCount > 0, 'UNCLASSIFIED_SECONDARY_REFERENCES'],
  ];
  return triggers
    .filter(([active]) => active)
    .map(([, code]) => ({ code, severity: 'INFO' as const, message: ADVISORY_MESSAGES[code] }));
}

function buildRoleEvidenceEntry(
  role: 'PACKAGING' | 'TEXTURE',
  available: boolean,
  activePrimary: AvailableReference | null,
  extras: readonly AvailableReference[],
  bindable: readonly AvailableReference[],
) {
  const primaryHasRole = activePrimary?.metadata.roles.includes(role) ?? false;
  const primaryHasFront = activePrimary?.metadata.roles.includes('FRONT') ?? false;
  const hasSeparateFrontReference =
    available
    && ((primaryHasFront && extras.some(e => e.metadata.roles.includes(role)))
      || (primaryHasRole && extras.some(e => e.metadata.roles.includes('FRONT'))));
  return {
    available,
    insidePrimary: primaryHasRole,
    hasSeparateFrontReference,
    provenance: available ? inferRoleProvenance(bindable, role) : ('UNKNOWN' as const),
  };
}

function createEvidenceAssessment(params: {
  references: readonly AvailableReference[];
  activePrimary: AvailableReference | null;
  usable: readonly AvailableReference[];
  extras: readonly AvailableReference[];
  availableRoles: readonly ReferenceRole[];
  canBindRole: (role: ReferenceRole) => boolean;
}): ReferenceEvidenceAssessment {
  const { references, activePrimary, usable, extras, availableRoles, canBindRole } = params;
  const bindable = activePrimary ? [activePrimary, ...extras] : [];
  const distinctVerifiedRoles = availableRoles.filter(role => role !== 'UNCLASSIFIED');
  const unclassifiedReferenceCount = references.filter(
    ref => ref.metadata.mediaId !== activePrimary?.metadata.mediaId
      && (ref.metadata.identityMatch !== 'MATCH' || ref.metadata.roles.every(r => r === 'UNCLASSIFIED')),
  ).length;
  const hasPackaging = canBindRole('PACKAGING');
  const hasTexture = canBindRole('TEXTURE');
  const hasHumanScale = canBindRole('HUMAN_SCALE');
  const hasAlternateView = canBindRole('ALTERNATE');
  const identityProvenance: EvidenceProvenanceKind = activePrimary
    ? activePrimary.metadata.evidence.length > 0 ? 'PROVIDER_OBSERVED' : 'USER_CONFIRMED'
    : 'UNKNOWN';

  return freeze({
    coverageTier: activePrimary ? deriveCoverageTier(distinctVerifiedRoles) : 'BASIC',
    identityEvidence: {
      available: activePrimary !== null,
      provenance: identityProvenance,
      primaryMediaId: activePrimary?.metadata.mediaId ?? null,
    },
    referenceQuality: {
      primaryQuality: activePrimary?.metadata.quality ?? null,
      provenance: activePrimary ? 'TECHNICAL_ONLY' : 'UNKNOWN',
    },
    containerEvidence: { available: activePrimary !== null, provenance: identityProvenance },
    packagingEvidence: buildRoleEvidenceEntry('PACKAGING', hasPackaging, activePrimary, extras, bindable),
    textureEvidence: buildRoleEvidenceEntry('TEXTURE', hasTexture, activePrimary, extras, bindable),
    humanScaleEvidence: {
      available: hasHumanScale,
      provenance: hasHumanScale ? inferRoleProvenance(bindable, 'HUMAN_SCALE') : 'UNKNOWN',
    },
    viewCoverage: {
      usableReferenceCount: usable.length,
      bindableReferenceCount: bindable.length,
      distinctVerifiedRoles,
      hasAlternateView,
      unclassifiedReferenceCount,
    },
    advisories: buildQualityAdvisories({
      hasPrimary: activePrimary !== null,
      primaryLimited: activePrimary?.metadata.quality === 'LIMITED',
      bindableCount: bindable.length,
      hasAlternateView,
      hasPackaging,
      hasTexture,
      hasHumanScale,
      unclassifiedReferenceCount,
    }),
  });
}

/**
 * Assesses usable product references, verified semantic roles, evidence provenance,
 * qualitative coverage tier, and non-blocking quality advisories without fabricating
 * unverified observations or inferring certainty from raw upload counts.
 */
export function assessReferenceEvidence(input: {
  references: readonly AvailableReference[];
  primaryMediaId: string;
  profile: WorkerProfile;
}): EvaluatedReferencePool {
  const { references, primaryMediaId, profile } = input;
  const anyIdentityMatchIgnoringSize = references.some(ref => isUsableReferenceMatch(ref, Infinity));
  const usable = rankUsableReferences(references, primaryMediaId, profile.maxReferenceBytes);
  const primary = usable[0] ?? null;
  const primaryExceedsTotalBudget = primary !== null && primary.sizeBytes > profile.maxTotalReferenceBytes;
  const activePrimary = primaryExceedsTotalBudget ? null : primary;
  const extras = activePrimary
    ? usable.filter(
        ref => ref.derivativeSha256 !== activePrimary.derivativeSha256
          && profile.maxReferences > 1
          && activePrimary.sizeBytes + ref.sizeBytes <= profile.maxTotalReferenceBytes,
      )
    : [];
  const canBindRole = (role: ReferenceRole): boolean =>
    activePrimary !== null
    && (activePrimary.metadata.roles.includes(role)
      || extras.some(extra => extra.metadata.roles.includes(role) && role !== 'UNCLASSIFIED'));
  const hasUnboundedRole = (role: ReferenceRole): boolean =>
    references.some(ref => isUsableReferenceMatch(ref, Infinity) && ref.metadata.roles.includes(role));
  const availableRoleSet = new Set<ReferenceRole>(activePrimary ? activePrimary.metadata.roles : []);
  for (const extra of extras) {
    for (const role of extra.metadata.roles) if (role !== 'UNCLASSIFIED') availableRoleSet.add(role);
  }
  const availableRoles = [...availableRoleSet].sort();
  const assessment = createEvidenceAssessment({
    references, activePrimary, usable, extras, availableRoles, canBindRole,
  });
  return {
    primary: activePrimary, usable, extras, availableRoles,
    anyIdentityMatchIgnoringSize, primaryExceedsTotalBudget, assessment, canBindRole, hasUnboundedRole,
  };
}
