import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import {
  validateDesign,
  type AssetSpec,
  type Binding,
  type ReferenceMetadata,
  type WorkerProfile,
} from '../contract';
import type { FactProvenance, InputExclusionReason } from './input-coverage';
import { buildSelectionTrace, type ReferenceSelectionTrace } from './selection-trace';

type ReferenceRole = Binding['role'];
type RequestedRole = AssetSpec['requestedRole'];
type EffectiveRole = AssetSpec['effectiveRole'];

export interface RankableReference {
  readonly derivativeAssetId: string;
  readonly derivativeSha256: string;
  readonly sizeBytes: number;
  readonly metadata: ReferenceMetadata;
}

export interface ReferenceRankingInput {
  readonly asset: AssetSpec;
  readonly references: readonly RankableReference[];
  readonly primaryMediaId: string;
  readonly profile: WorkerProfile;
  readonly acknowledgedFallbackRoles?: readonly string[];
  readonly preferredMediaIds?: readonly string[];
  readonly provenanceByMediaId?: ReadonlyMap<string, FactProvenance>;
}

export interface ReferenceRankingResult {
  readonly bindings: readonly Binding[];
  readonly trace: ReferenceSelectionTrace;
}

export type { ReferenceSelectionTrace };

const ROLE_PRIORITY_BY_EFFECTIVE_ROLE: Readonly<Record<EffectiveRole, readonly ReferenceRole[]>> = {
  hero: ['FRONT', 'ALTERNATE', 'APPLICATOR', 'UNCLASSIFIED'],
  packaging: ['PACKAGING', 'FRONT', 'ALTERNATE', 'APPLICATOR'],
  lifestyle: ['HUMAN_SCALE', 'ALTERNATE', 'FRONT', 'APPLICATOR'],
  artistic: ['APPLICATOR', 'ALTERNATE', 'FRONT', 'UNCLASSIFIED'],
  texture: ['TEXTURE', 'APPLICATOR', 'FRONT', 'ALTERNATE'],
  'alternate-hero': ['ALTERNATE', 'APPLICATOR', 'FRONT'],
};

const PROVENANCE_RANK: Readonly<Record<FactProvenance, number>> = {
  PROVIDER_OBSERVED: 4,
  USER_CONFIRMED: 4,
  TECHNICALLY_MEASURED: 3,
  USER_PROVIDED: 2,
  INFERRED: 1,
  UNKNOWN: 0,
};

interface RankContext {
  readonly asset: AssetSpec;
  readonly effectiveRole: EffectiveRole;
  readonly primaryMediaId: string;
  readonly preferredIds: ReadonlySet<string>;
  readonly provenanceMap?: ReadonlyMap<string, FactProvenance>;
  readonly preferPrimaryFirst: boolean;
}

function resolveProvenance(
  mediaId: string,
  metadata: ReferenceMetadata,
  primaryMediaId: string,
  map?: ReadonlyMap<string, FactProvenance>,
): FactProvenance {
  const explicit = map?.get(mediaId);
  if (explicit) return explicit;
  if (metadata.evidence.length > 0) return 'PROVIDER_OBSERVED';
  return mediaId === primaryMediaId || metadata.identityMatch === 'MATCH' ? 'USER_CONFIRMED' : 'UNKNOWN';
}

function validateAndPartitionCandidates(
  references: readonly RankableReference[],
  profile: WorkerProfile,
): { readonly eligible: RankableReference[]; readonly excluded: Map<string, Set<InputExclusionReason>> } {
  const seenIds = new Set<string>();
  const seenDerivatives = new Set<string>();
  const eligible: RankableReference[] = [];
  const excluded = new Map<string, Set<InputExclusionReason>>();

  for (const item of references) {
    const metadata = validateDesign<ReferenceMetadata>('ReferenceMetadata', item.metadata);
    if (
      !item.derivativeAssetId
      || !/^[a-zA-Z0-9_-]{1,100}$/.test(item.derivativeAssetId)
      || seenDerivatives.has(item.derivativeAssetId)
      || item.derivativeSha256 !== metadata.sha256
      || !Number.isSafeInteger(item.sizeBytes)
      || item.sizeBytes < 1
      || seenIds.has(metadata.mediaId)
    ) {
      throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
    }
    seenIds.add(metadata.mediaId);
    seenDerivatives.add(item.derivativeAssetId);

    const reasons: InputExclusionReason[] = [];
    if (metadata.quality === 'UNUSABLE') reasons.push('UNUSABLE_QUALITY');
    if (metadata.identityMatch === 'MISMATCH') reasons.push('IDENTITY_MISMATCH');
    if (metadata.identityMatch === 'UNKNOWN') reasons.push('IDENTITY_UNRESOLVED');
    if (item.sizeBytes > profile.maxReferenceBytes) reasons.push('EXCEEDS_MAX_REFERENCE_BYTES');

    if (reasons.length > 0) {
      excluded.set(metadata.mediaId, new Set(reasons));
    } else {
      eligible.push({ ...item, metadata });
    }
  }
  return { eligible, excluded };
}

function roleRelevanceScore(ref: RankableReference, asset: AssetSpec, effectiveRole: EffectiveRole): number {
  const priorities = ROLE_PRIORITY_BY_EFFECTIVE_ROLE[effectiveRole];
  let score = 0;
  for (const req of asset.requiredReferences) if (ref.metadata.roles.includes(req)) score += 100;
  for (const pref of asset.preferredReferences) if (ref.metadata.roles.includes(pref)) score += 30;
  for (let i = 0; i < priorities.length; i += 1) {
    if (ref.metadata.roles.includes(priorities[i])) {
      score += (priorities.length - i) * 10;
      break;
    }
  }
  return score;
}

function compareCandidates(left: RankableReference, right: RankableReference, ctx: RankContext): number {
  if (ctx.preferPrimaryFirst) {
    const diff = Number(right.metadata.mediaId === ctx.primaryMediaId) - Number(left.metadata.mediaId === ctx.primaryMediaId);
    if (diff !== 0) return diff;
  }
  const relDiff = roleRelevanceScore(right, ctx.asset, ctx.effectiveRole) - roleRelevanceScore(left, ctx.asset, ctx.effectiveRole);
  if (relDiff !== 0) return relDiff;
  const qualDiff = Number(right.metadata.quality === 'USABLE') - Number(left.metadata.quality === 'USABLE');
  if (qualDiff !== 0) return qualDiff;
  const provDiff =
    PROVENANCE_RANK[resolveProvenance(right.metadata.mediaId, right.metadata, ctx.primaryMediaId, ctx.provenanceMap)]
    - PROVENANCE_RANK[resolveProvenance(left.metadata.mediaId, left.metadata, ctx.primaryMediaId, ctx.provenanceMap)];
  if (provDiff !== 0) return provDiff;
  const prefDiff = Number(ctx.preferredIds.has(right.metadata.mediaId)) - Number(ctx.preferredIds.has(left.metadata.mediaId));
  if (prefDiff !== 0) return prefDiff;
  return left.metadata.mediaId.localeCompare(right.metadata.mediaId);
}

function deduplicateByDigest(
  eligible: readonly RankableReference[],
  excluded: Map<string, Set<InputExclusionReason>>,
  ctx: RankContext,
): RankableReference[] {
  const byDigest = new Map<string, RankableReference[]>();
  for (const item of eligible) {
    const list = byDigest.get(item.derivativeSha256) ?? [];
    list.push(item);
    byDigest.set(item.derivativeSha256, list);
  }
  const unique: RankableReference[] = [];
  for (const group of byDigest.values()) {
    const sorted = [...group].sort((a, b) => compareCandidates(a, b, { ...ctx, preferPrimaryFirst: true }));
    unique.push(sorted[0]);
    for (let i = 1; i < sorted.length; i += 1) {
      const set = excluded.get(sorted[i].metadata.mediaId) ?? new Set<InputExclusionReason>();
      set.add('DUPLICATE_CONTENT');
      excluded.set(sorted[i].metadata.mediaId, set);
    }
  }
  return unique;
}

function chooseBindingRole(
  ref: RankableReference,
  asset: AssetSpec,
  effectiveRole: EffectiveRole,
  coveredRoles: ReadonlySet<ReferenceRole>,
): ReferenceRole {
  const priorities: ReferenceRole[] = [
    ...asset.requiredReferences,
    ...asset.preferredReferences,
    ...ROLE_PRIORITY_BY_EFFECTIVE_ROLE[effectiveRole],
    ...ref.metadata.roles,
  ];
  for (const candidate of priorities) {
    if (ref.metadata.roles.includes(candidate) && !coveredRoles.has(candidate)) return candidate;
  }
  for (const candidate of priorities) {
    if (ref.metadata.roles.includes(candidate)) return candidate;
  }
  return ref.metadata.roles[0] ?? 'UNCLASSIFIED';
}

function pairScore(pair: readonly RankableReference[], ctx: RankContext): number {
  const covered = new Set(pair.flatMap(item => item.metadata.roles));
  let score = 0;
  for (const pref of ctx.asset.preferredReferences) if (covered.has(pref)) score += 40;
  const priorities = ROLE_PRIORITY_BY_EFFECTIVE_ROLE[ctx.effectiveRole];
  for (let i = 0; i < priorities.length; i += 1) {
    if (covered.has(priorities[i])) score += (priorities.length - i) * 15;
  }
  if (pair.length === 2) {
    score += roleRelevanceScore(pair[1], ctx.asset, ctx.effectiveRole);
    if (pair[1].metadata.roles.some(role => !pair[0].metadata.roles.includes(role))) score += 25;
  }
  for (const item of pair) {
    if (item.metadata.quality === 'USABLE') score += 10;
    score += PROVENANCE_RANK[resolveProvenance(item.metadata.mediaId, item.metadata, ctx.primaryMediaId, ctx.provenanceMap)] * 2;
    if (ctx.preferredIds.has(item.metadata.mediaId)) score += 8;
  }
  return score;
}

function selectWinningCandidateSet(
  deduped: readonly RankableReference[],
  primary: RankableReference,
  requiredRoles: ReadonlySet<ReferenceRole>,
  profile: WorkerProfile,
  ctx: RankContext,
): { readonly chosen: RankableReference[]; readonly extras: RankableReference[] } {
  const extras = deduped.filter(item => item.metadata.mediaId !== primary.metadata.mediaId);
  const complementaryExtras = extras.filter(
    extra =>
      extra.metadata.roles.some(role => role !== 'UNCLASSIFIED' || requiredRoles.has(role))
      || ctx.preferredIds.has(extra.metadata.mediaId),
  );
  const candidateSets: RankableReference[][] = [
    [primary],
    ...(profile.maxReferences >= 2 ? complementaryExtras.map(extra => [primary, extra]) : []),
  ];
  const roleValid = candidateSets.filter(set => [...requiredRoles].every(req => set.some(item => item.metadata.roles.includes(req))));
  if (roleValid.length === 0) throw new GenerationError('DESIGN_REFERENCE_REQUIRED');

  const withinBudget = roleValid.filter(set => set.reduce((sum, item) => sum + item.sizeBytes, 0) <= profile.maxTotalReferenceBytes);
  if (withinBudget.length === 0) throw new GenerationError('DESIGN_REFERENCE_LIMIT');

  const chosen = withinBudget.sort((left, right) => {
    const scoreDiff = pairScore(right, ctx) - pairScore(left, ctx);
    if (scoreDiff !== 0) return scoreDiff;
    if (left.length !== right.length) return right.length - left.length;
    return left.map(i => i.metadata.mediaId).join(',').localeCompare(right.map(i => i.metadata.mediaId).join(','));
  })[0];
  return { chosen, extras };
}

/**
 * Evaluates the complete eligible reference pool using deterministic role-specific ranking,
 * deduplicating identical content digests and emitting an inspectable ReferenceSelectionTrace.
 */
export function rankAndSelectReferences(input: ReferenceRankingInput): ReferenceRankingResult {
  const asset = validateDesign<AssetSpec>('AssetSpec', input.asset);
  const profile = validateDesign<WorkerProfile>('Profile', input.profile, 'worker');
  const effectiveRole = asset.effectiveRole as EffectiveRole;
  const requestedRole = asset.requestedRole as RequestedRole;
  const isFallback = requestedRole === 'packaging' && effectiveRole === 'alternate-hero';
  if (requestedRole !== effectiveRole && !isFallback) throw new GenerationError('DESIGN_ROLE_PAIR_INVALID');

  const { eligible, excluded } = validateAndPartitionCandidates(input.references, profile);
  if (isFallback && !input.acknowledgedFallbackRoles?.includes(requestedRole)) {
    throw new GenerationError('DESIGN_FALLBACK_NOT_ACKNOWLEDGED');
  }
  const hasAnyPackaging = input.references.some(
    item => item.metadata.identityMatch === 'MATCH' && item.metadata.quality !== 'UNUSABLE' && item.metadata.roles.includes('PACKAGING'),
  );
  if (isFallback && hasAnyPackaging) throw new GenerationError('DESIGN_FALLBACK_NOT_ELIGIBLE');

  const ctx: RankContext = {
    asset,
    effectiveRole,
    primaryMediaId: input.primaryMediaId,
    preferredIds: new Set(input.preferredMediaIds ?? []),
    provenanceMap: input.provenanceByMediaId,
    preferPrimaryFirst: true,
  };
  const deduped = deduplicateByDigest(eligible, excluded, ctx);
  const primary = [...deduped].sort((a, b) => {
    const pDiff = Number(b.metadata.mediaId === input.primaryMediaId) - Number(a.metadata.mediaId === input.primaryMediaId);
    if (pDiff !== 0) return pDiff;
    const fDiff = Number(b.metadata.roles.includes('FRONT')) - Number(a.metadata.roles.includes('FRONT'));
    return fDiff !== 0 ? fDiff : compareCandidates(a, b, { ...ctx, preferPrimaryFirst: false });
  })[0];

  if (!primary || profile.maxReferences < 1) throw new GenerationError('DESIGN_REFERENCE_REQUIRED');
  if (primary.sizeBytes > profile.maxTotalReferenceBytes) throw new GenerationError('DESIGN_REFERENCE_LIMIT');

  const requiredRoles = new Set<ReferenceRole>(asset.requiredReferences);
  if (effectiveRole === 'packaging') requiredRoles.add('PACKAGING');
  if (effectiveRole === 'texture') requiredRoles.add('TEXTURE');

  const { chosen, extras } = selectWinningCandidateSet(deduped, primary, requiredRoles, profile, ctx);
  const covered = new Set<ReferenceRole>();
  const bindings: Binding[] = chosen.map((item, idx) => {
    const role = chooseBindingRole(item, asset, effectiveRole, covered);
    covered.add(role);
    return { slot: (idx + 1) as 1 | 2, mediaId: item.metadata.mediaId, derivativeAssetId: item.derivativeAssetId, sha256: item.derivativeSha256, role };
  });

  const selectedSet = new Set(bindings.map(b => b.mediaId));
  for (const extra of extras) {
    if (selectedSet.has(extra.metadata.mediaId)) continue;
    const set = excluded.get(extra.metadata.mediaId) ?? new Set<InputExclusionReason>();
    set.add(primary.sizeBytes + extra.sizeBytes > profile.maxTotalReferenceBytes ? 'EXCEEDS_TOTAL_REFERENCE_BUDGET' : 'OUTRANKED_BY_CAPACITY');
    excluded.set(extra.metadata.mediaId, set);
  }

  const trace = buildSelectionTrace({
    asset, requestedRole, effectiveRole, isFallback, allCandidates: input.references,
    eligibleCandidates: deduped, chosen, bindings, excluded, primaryMediaId: input.primaryMediaId,
    preferredIds: ctx.preferredIds,
    resolveProvenance: (id, meta) => resolveProvenance(id, meta, input.primaryMediaId, input.provenanceByMediaId),
  });
  return freeze({ bindings, trace });
}
