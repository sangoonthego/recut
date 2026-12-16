import { GenerationError } from '../generation-preparation/generation-spec';
import { validateDesign, type AssetSpec, type Binding, type ReferenceMetadata, type WorkerProfile } from './contract';

export interface AvailableReference {
  metadata: ReferenceMetadata;
  derivativeAssetId: string;
  derivativeSha256: string;
  sizeBytes: number;
}

function canUse(reference: AvailableReference, limit: number) {
  return reference.metadata.identityMatch === 'MATCH' && reference.metadata.quality !== 'UNUSABLE'
    && reference.sizeBytes <= limit;
}

/** Role pairs are frozen before planning. This layer only checks the proposed pair. */
export function checkRolePair(asset: Pick<AssetSpec, 'requestedRole' | 'effectiveRole'>) {
  if (asset.requestedRole === asset.effectiveRole) return false;
  if (asset.requestedRole === 'packaging' && asset.effectiveRole === 'alternate-hero') return true;
  throw new GenerationError('DESIGN_ROLE_PAIR_INVALID');
}

export function selectReferences(options: {
  asset: AssetSpec;
  references: readonly AvailableReference[];
  primaryMediaId: string;
  profile: WorkerProfile;
  acknowledgedFallbackRoles: readonly AssetSpec['requestedRole'][];
}): Binding[] {
  const asset = validateDesign<AssetSpec>('AssetSpec', options.asset);
  const profile = validateDesign<WorkerProfile>('Profile', options.profile, 'worker');
  const fallback = checkRolePair(asset);
  if (fallback && !options.acknowledgedFallbackRoles.includes(asset.requestedRole)) {
    throw new GenerationError('DESIGN_FALLBACK_NOT_ACKNOWLEDGED');
  }
  const referenceIds = new Set<string>();
  const derivativeIds = new Set<string>();
  for (const reference of options.references) {
    const meta = validateDesign<ReferenceMetadata>('ReferenceMetadata', reference.metadata);
    if (meta.sha256 !== reference.derivativeSha256 || referenceIds.has(meta.mediaId)
      || derivativeIds.has(reference.derivativeAssetId) || !/^[a-zA-Z0-9_-]{1,100}$/.test(reference.derivativeAssetId)
      || !Number.isSafeInteger(reference.sizeBytes) || reference.sizeBytes < 1) {
      throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    }
    referenceIds.add(meta.mediaId);
    derivativeIds.add(reference.derivativeAssetId);
  }
  const usable = options.references.filter(reference => canUse(reference, profile.maxReferenceBytes));
  if (fallback && options.references.some(reference => canUse(reference, Infinity)
    && reference.metadata.roles.includes('PACKAGING'))) throw new GenerationError('DESIGN_FALLBACK_NOT_ELIGIBLE');
  const primaryRank = ({ metadata }: AvailableReference) => metadata.mediaId === options.primaryMediaId ? -1
    : metadata.roles.includes('FRONT') ? 0 : 1;
  const byRank = (a: AvailableReference, b: AvailableReference) => primaryRank(a) - primaryRank(b)
    || Number(b.metadata.quality === 'USABLE') - Number(a.metadata.quality === 'USABLE')
    || (a.metadata.mediaId < b.metadata.mediaId ? -1 : 1);
  usable.sort(byRank);
  const primary = usable[0];
  if (!primary) throw new GenerationError('DESIGN_REFERENCE_REQUIRED');

  const required = new Set(asset.requiredReferences);
  if (asset.effectiveRole === 'packaging') required.add('PACKAGING');
  if (asset.effectiveRole === 'texture') required.add('TEXTURE');
  const rolesFor = (reference: AvailableReference) => reference.metadata.roles.toSorted((a, b) => {
    const rank = (role: Binding['role']) => required.has(role) ? -2
      : asset.preferredReferences.includes(role) ? asset.preferredReferences.indexOf(role) : 8;
    return rank(a) - rank(b) || (a < b ? -1 : Number(a > b));
  });
  const extras = usable.filter(reference => reference.derivativeSha256 !== primary.derivativeSha256
    && profile.maxReferences > 1 && primary.sizeBytes + reference.sizeBytes <= profile.maxTotalReferenceBytes);
  if (primary.sizeBytes > profile.maxTotalReferenceBytes) throw new GenerationError('DESIGN_REFERENCE_LIMIT');
  const binding = (reference: AvailableReference, slot: number, role: Binding['role']): Binding => ({
    slot, role, mediaId: reference.metadata.mediaId, derivativeAssetId: reference.derivativeAssetId,
    sha256: reference.derivativeSha256,
  });
  const candidates = rolesFor(primary).flatMap(role => [
    [binding(primary, 1, role)],
    ...extras.flatMap(extra => rolesFor(extra).filter(extraRole => extraRole !== 'UNCLASSIFIED' || required.has(extraRole))
      .map(extraRole => [binding(primary, 1, role), binding(extra, 2, extraRole)])),
  ]);
  const score = (bindings: Binding[]) => bindings.reduce((value, item) => {
    const preference = asset.preferredReferences.indexOf(item.role);
    return value + (preference < 0 ? 0 : 10 - preference);
  }, 0);
  const result = candidates.filter(list => [...required].every(role => list.some(item => item.role === role)))
    .sort((a, b) => score(b) - score(a) || a.length - b.length)[0];
  if (!result) throw new GenerationError('DESIGN_REFERENCE_REQUIRED');
  return result;
}
