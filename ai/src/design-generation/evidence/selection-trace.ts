import { freeze } from '../../generation-preparation/generation-spec';
import type { AssetSpec, Binding, ReferenceMetadata } from '../contract';
import type { FactProvenance, InputExclusionReason } from './input-coverage';

type ReferenceRole = Binding['role'];
type RequestedRole = AssetSpec['requestedRole'];
type EffectiveRole = AssetSpec['effectiveRole'];

export type ReferenceSelectionReason =
  | 'PRIMARY_IDENTITY_ANCHOR'
  | 'EXACT_REQUIRED_ROLE_MATCH'
  | 'PREFERRED_ROLE_MATCH'
  | 'ROLE_COMPLEMENTARY_EVIDENCE'
  | 'VERIFIED_EVIDENCE_PROVENANCE'
  | 'USABLE_TECHNICAL_QUALITY'
  | 'USER_PREFERRED_REFERENCE'
  | 'SINGLE_REFERENCE_FALLBACK';

export interface ReferenceExclusionDetail {
  readonly mediaId: string;
  readonly reasons: readonly InputExclusionReason[];
}

export interface ReferenceSelectionTrace {
  readonly slotId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly candidateMediaIds: readonly string[];
  readonly eligibleMediaIds: readonly string[];
  readonly selectedMediaIds: readonly string[];
  readonly bindings: readonly Binding[];
  readonly selectionReasons: Readonly<Record<string, readonly ReferenceSelectionReason[]>>;
  readonly excludedCandidates: readonly ReferenceExclusionDetail[];
  readonly missingEvidence: readonly ReferenceRole[];
  readonly fallbackDecision: {
    readonly applied: boolean;
    readonly requestedRole: RequestedRole;
    readonly effectiveRole: EffectiveRole;
    readonly reason: string | null;
  };
}

export interface TraceBuildInput {
  readonly asset: AssetSpec;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly isFallback: boolean;
  readonly allCandidates: readonly { readonly metadata: ReferenceMetadata }[];
  readonly eligibleCandidates: readonly { readonly metadata: ReferenceMetadata }[];
  readonly chosen: readonly { readonly metadata: ReferenceMetadata }[];
  readonly bindings: readonly Binding[];
  readonly excluded: ReadonlyMap<string, ReadonlySet<InputExclusionReason>>;
  readonly primaryMediaId: string;
  readonly preferredIds: ReadonlySet<string>;
  readonly resolveProvenance: (mediaId: string, metadata: ReferenceMetadata) => FactProvenance;
}

function buildReasonsForCandidate(
  metadata: ReferenceMetadata,
  slot: 1 | 2,
  totalSelected: number,
  asset: AssetSpec,
  primaryMediaId: string,
  preferredIds: ReadonlySet<string>,
  provenance: FactProvenance,
): readonly ReferenceSelectionReason[] {
  const reasons: ReferenceSelectionReason[] = [];
  if (slot === 1 && metadata.mediaId === primaryMediaId) reasons.push('PRIMARY_IDENTITY_ANCHOR');
  if (asset.requiredReferences.some(r => metadata.roles.includes(r))) reasons.push('EXACT_REQUIRED_ROLE_MATCH');
  if (asset.preferredReferences.some(r => metadata.roles.includes(r))) reasons.push('PREFERRED_ROLE_MATCH');
  if (slot === 2) reasons.push('ROLE_COMPLEMENTARY_EVIDENCE');
  if (provenance === 'PROVIDER_OBSERVED' || provenance === 'USER_CONFIRMED') reasons.push('VERIFIED_EVIDENCE_PROVENANCE');
  if (metadata.quality === 'USABLE') reasons.push('USABLE_TECHNICAL_QUALITY');
  if (preferredIds.has(metadata.mediaId)) reasons.push('USER_PREFERRED_REFERENCE');
  if (totalSelected === 1 && slot === 1) reasons.push('SINGLE_REFERENCE_FALLBACK');
  return reasons;
}

/** Constructs an order-independent, inspectable ReferenceSelectionTrace for one asset slot. */
export function buildSelectionTrace(input: TraceBuildInput): ReferenceSelectionTrace {
  const selectionReasons: Record<string, readonly ReferenceSelectionReason[]> = {};
  for (let i = 0; i < input.chosen.length; i += 1) {
    const meta = input.chosen[i].metadata;
    const provenance = input.resolveProvenance(meta.mediaId, meta);
    selectionReasons[meta.mediaId] = buildReasonsForCandidate(
      meta,
      (i + 1) as 1 | 2,
      input.chosen.length,
      input.asset,
      input.primaryMediaId,
      input.preferredIds,
      provenance,
    );
  }

  const missingEvidence = [...new Set([...input.asset.requiredReferences, ...input.asset.preferredReferences])]
    .filter(role => !input.chosen.some(item => item.metadata.roles.includes(role)));

  const excludedCandidates: ReferenceExclusionDetail[] = [...input.excluded.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([mediaId, reasons]) => freeze({ mediaId, reasons: [...reasons].sort() }));

  return freeze({
    slotId: input.asset.slotId,
    requestedRole: input.requestedRole,
    effectiveRole: input.effectiveRole,
    candidateMediaIds: input.allCandidates.map(r => r.metadata.mediaId).sort(),
    eligibleMediaIds: input.eligibleCandidates.map(r => r.metadata.mediaId).sort(),
    selectedMediaIds: input.bindings.map(b => b.mediaId),
    bindings: input.bindings,
    selectionReasons,
    excludedCandidates,
    missingEvidence,
    fallbackDecision: {
      applied: input.isFallback,
      requestedRole: input.requestedRole,
      effectiveRole: input.effectiveRole,
      reason: input.isFallback ? 'MISSING_PACKAGING' : null,
    },
  });
}
