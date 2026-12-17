import { GenerationError } from '../generation-preparation/generation-spec';
import type { AssetSpec, Binding, ReferenceMetadata, WorkerProfile } from './contract';
import type { FactProvenance } from './evidence/input-coverage';
import {
  rankAndSelectReferences,
  type ReferenceRankingResult,
  type ReferenceSelectionTrace,
} from './evidence/reference-ranking';

export interface AvailableReference {
  readonly derivativeAssetId: string;
  readonly derivativeSha256: string;
  readonly sizeBytes: number;
  readonly metadata: ReferenceMetadata;
}

export interface ReferenceSelectionInput {
  readonly asset: AssetSpec;
  readonly references: readonly AvailableReference[];
  readonly primaryMediaId: string;
  readonly profile: WorkerProfile;
  readonly acknowledgedFallbackRoles?: readonly string[];
  readonly preferredMediaIds?: readonly string[];
  readonly provenanceByMediaId?: ReadonlyMap<string, FactProvenance>;
}

export type { ReferenceRankingResult, ReferenceSelectionTrace };

/** Role pairs are frozen before planning. This layer only checks the proposed pair. */
export function checkRolePair(asset: Pick<AssetSpec, 'requestedRole' | 'effectiveRole'>): boolean {
  if (asset.requestedRole === asset.effectiveRole) return false;
  if (asset.requestedRole === 'packaging' && asset.effectiveRole === 'alternate-hero') return true;
  throw new GenerationError('DESIGN_ROLE_PAIR_INVALID');
}

/**
 * Selects up to the Worker profile reference capacity using complete-pool role-specific ranking
 * and returns both wire bindings and an inspectable selection trace.
 */
export function selectReferencesWithTrace(input: ReferenceSelectionInput): ReferenceRankingResult {
  return rankAndSelectReferences(input);
}

/**
 * Backward-compatible reference selector returning wire bindings only.
 * Delegates to the single canonical complete-pool adaptive ranking implementation.
 */
export function selectReferences(input: ReferenceSelectionInput): Binding[] {
  return [...rankAndSelectReferences(input).bindings];
}
