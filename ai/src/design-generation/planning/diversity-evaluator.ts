import { freeze } from '../../generation-preparation/generation-spec';
import type { CreativeConcept } from './creative-concept';
import type { ResolvedCreativeIntent } from './creative-intent';

export interface PairwiseConceptDistance {
  readonly leftSlotId: string;
  readonly rightSlotId: string;
  readonly normalizedDistance: number;
  readonly sharedDimensions: readonly string[];
  readonly isExactDuplicate: boolean;
  readonly isNearDuplicate: boolean;
}

export interface CampaignDiversityReport {
  readonly slotCount: number;
  readonly uniqueEnvironments: number;
  readonly uniqueCompositions: number;
  readonly uniqueShotScales: number;
  readonly uniqueCameraPerspectives: number;
  readonly uniqueVisualMechanisms: number;
  readonly uniqueLightingArrangements: number;
  readonly exactDuplicateCount: number;
  readonly exactDuplicatePairs: readonly (readonly [string, string])[];
  readonly nearDuplicatePairs: readonly (readonly [string, string])[];
  readonly pairwiseDistances: readonly PairwiseConceptDistance[];
  readonly repeatedDimensionWarnings: readonly string[];
  readonly intentionalSimilarityApplied: boolean;
  /**
   * Structural planning heuristic in [0, 1]: mean pairwise weighted distance across
   * environment, visualMechanism, composition, shotScale, cameraPerspective, lightingArrangement,
   * and supportingMaterials. Measures plan-level structural differentiation ONLY — NOT rendered GPU diversity.
   */
  readonly structuralDiversityScore: number;
  readonly heuristicDisclaimer: string;
}

const DIMENSION_WEIGHTS = {
  environment: 0.24,
  visualMechanism: 0.22,
  composition: 0.16,
  shotScale: 0.12,
  cameraPerspective: 0.10,
  lightingArrangement: 0.10,
  supportingMaterials: 0.06,
} as const;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'to', 'with', 'and', 'for', 'by', 'at', 'from', 'as', 'is',
  'set', 'one', 'photograph', 'clean', 'subtle', 'soft', 'studio', 'product',
]);

export function normalizeCreativeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function tokenize(text: string): ReadonlySet<string> {
  return new Set(
    normalizeCreativeText(text)
      .split(' ')
      .filter(token => token.length > 2 && !STOP_WORDS.has(token)),
  );
}

function jaccardDistance(left: string, right: string): number {
  const nl = normalizeCreativeText(left);
  const nr = normalizeCreativeText(right);
  if (nl === nr) return 0;
  const tl = tokenize(nl);
  const tr = tokenize(nr);
  if (tl.size === 0 && tr.size === 0) return 0;
  let intersection = 0;
  for (const token of tl) if (tr.has(token)) intersection += 1;
  const union = tl.size + tr.size - intersection;
  return union === 0 ? 0 : 1 - intersection / union;
}

function setDistance(left: readonly string[], right: readonly string[]): number {
  return jaccardDistance(left.join(' '), right.join(' '));
}

function structuralFingerprint(concept: CreativeConcept): string {
  return [
    normalizeCreativeText(concept.environment),
    concept.visualMechanism,
    normalizeCreativeText(concept.shotScale),
    normalizeCreativeText(concept.cameraPerspective),
    normalizeCreativeText(concept.composition),
    normalizeCreativeText(concept.lightingArrangement),
  ].join('|');
}

export function computePairwiseConceptDistance(
  left: CreativeConcept,
  right: CreativeConcept,
): PairwiseConceptDistance {
  const envDist = jaccardDistance(left.environment, right.environment);
  const mechDist = left.visualMechanism === right.visualMechanism ? 0 : 1;
  const compDist = jaccardDistance(left.composition, right.composition);
  const scaleDist = jaccardDistance(left.shotScale, right.shotScale);
  const camDist = jaccardDistance(left.cameraPerspective, right.cameraPerspective);
  const lightDist = jaccardDistance(left.lightingArrangement, right.lightingArrangement);
  const matDist = setDistance(left.supportingMaterials, right.supportingMaterials);

  const weighted =
    envDist * DIMENSION_WEIGHTS.environment
    + mechDist * DIMENSION_WEIGHTS.visualMechanism
    + compDist * DIMENSION_WEIGHTS.composition
    + scaleDist * DIMENSION_WEIGHTS.shotScale
    + camDist * DIMENSION_WEIGHTS.cameraPerspective
    + lightDist * DIMENSION_WEIGHTS.lightingArrangement
    + matDist * DIMENSION_WEIGHTS.supportingMaterials;

  const sharedDimensions: string[] = [];
  if (envDist < 0.25) sharedDimensions.push('environment');
  if (mechDist === 0) sharedDimensions.push('visualMechanism');
  if (compDist < 0.25) sharedDimensions.push('composition');
  if (scaleDist < 0.25) sharedDimensions.push('shotScale');
  if (camDist < 0.25) sharedDimensions.push('cameraPerspective');
  if (lightDist < 0.25) sharedDimensions.push('lightingArrangement');

  const isExactDuplicate = structuralFingerprint(left) === structuralFingerprint(right);
  const isNearDuplicate = !isExactDuplicate && (weighted < 0.28 || (envDist < 0.2 && compDist < 0.2 && mechDist === 0));

  return freeze({
    leftSlotId: left.slotId,
    rightSlotId: right.slotId,
    normalizedDistance: Number(weighted.toFixed(4)),
    sharedDimensions,
    isExactDuplicate,
    isNearDuplicate,
  });
}

/** Evaluates campaign-level structural diversity jointly across all concepts in a campaign. */
export function evaluateCampaignDiversity(
  concepts: readonly CreativeConcept[],
  options: { readonly intentionalConsistency?: boolean } = {},
): CampaignDiversityReport {
  const intentional = Boolean(options.intentionalConsistency);
  const pairwise: PairwiseConceptDistance[] = [];
  const exactPairs: [string, string][] = [];
  const nearPairs: [string, string][] = [];

  for (let i = 0; i < concepts.length; i += 1) {
    for (let j = i + 1; j < concepts.length; j += 1) {
      const dist = computePairwiseConceptDistance(concepts[i], concepts[j]);
      pairwise.push(dist);
      if (dist.isExactDuplicate) exactPairs.push([dist.leftSlotId, dist.rightSlotId]);
      if (dist.isNearDuplicate) nearPairs.push([dist.leftSlotId, dist.rightSlotId]);
    }
  }

  const uniqueEnvironments = new Set(concepts.map(c => normalizeCreativeText(c.environment))).size;
  const uniqueCompositions = new Set(concepts.map(c => normalizeCreativeText(c.composition))).size;
  const uniqueShotScales = new Set(concepts.map(c => normalizeCreativeText(c.shotScale))).size;
  const uniqueCameraPerspectives = new Set(concepts.map(c => normalizeCreativeText(c.cameraPerspective))).size;
  const uniqueVisualMechanisms = new Set(concepts.map(c => c.visualMechanism)).size;
  const uniqueLightingArrangements = new Set(concepts.map(c => normalizeCreativeText(c.lightingArrangement))).size;

  const warnings: string[] = [];
  if (!intentional && concepts.length > 1) {
    if (uniqueVisualMechanisms < concepts.length) {
      warnings.push(`Repeated visual mechanism across slots (${uniqueVisualMechanisms}/${concepts.length} unique).`);
    }
    if (uniqueEnvironments < concepts.length) {
      warnings.push(`Repeated environment across slots (${uniqueEnvironments}/${concepts.length} unique).`);
    }
    if (uniqueCompositions < concepts.length) {
      warnings.push(`Repeated composition across slots (${uniqueCompositions}/${concepts.length} unique).`);
    }
  }

  const meanScore = pairwise.length === 0
    ? 1
    : Number((pairwise.reduce((acc, p) => acc + p.normalizedDistance, 0) / pairwise.length).toFixed(4));

  return freeze({
    slotCount: concepts.length,
    uniqueEnvironments,
    uniqueCompositions,
    uniqueShotScales,
    uniqueCameraPerspectives,
    uniqueVisualMechanisms,
    uniqueLightingArrangements,
    exactDuplicateCount: exactPairs.length,
    exactDuplicatePairs: exactPairs,
    nearDuplicatePairs: nearPairs,
    pairwiseDistances: pairwise,
    repeatedDimensionWarnings: warnings,
    intentionalSimilarityApplied: intentional,
    structuralDiversityScore: meanScore,
    heuristicDisclaimer:
      'Structural planning heuristic (weighted normalized text/mechanism distance in [0,1]); does NOT measure rendered GPU visual diversity.',
  });
}

function scoreCandidateForJointSelection(
  candidate: CreativeConcept,
  alreadySelected: readonly CreativeConcept[],
  intent: ResolvedCreativeIntent,
): number {
  let score = 0;
  if (candidate.userIntentCompatibility.honorsRestrictions) score += 100;
  if (intent.userPreferences.preferredMechanisms.includes(candidate.visualMechanism)) score += 25;
  if (alreadySelected.length === 0) return score;

  const distances = alreadySelected.map(prev => computePairwiseConceptDistance(prev, candidate));
  const minDist = Math.min(...distances.map(d => d.normalizedDistance));
  const meanDist = distances.reduce((s, d) => s + d.normalizedDistance, 0) / distances.length;
  const mechUnused = alreadySelected.every(prev => prev.visualMechanism !== candidate.visualMechanism);

  if (intent.hardUserRequirements.intentionalConsistency) {
    // Respect intentional similarity while avoiding exact slot cloning
    score += alreadySelected.some(prev => structuralFingerprint(prev) === structuralFingerprint(candidate)) ? -50 : 20;
    return score;
  }

  score += minDist * 60 + meanDist * 40;
  if (mechUnused) score += 30;
  return score;
}

/**
 * Bounded deterministic greedy selector that picks one complementary concept per feasible role
 * while prioritizing hard evidence, explicit user intent, theme cohesion, and campaign diversity.
 */
export function selectDiverseCampaignConcepts(input: {
  readonly candidatesBySlot: readonly (readonly CreativeConcept[])[];
  readonly intent: ResolvedCreativeIntent;
}): {
  readonly selected: readonly CreativeConcept[];
  readonly diversityReport: CampaignDiversityReport;
} {
  const selected: CreativeConcept[] = [];

  for (const candidates of input.candidatesBySlot) {
    if (candidates.length === 0) continue;
    const ranked = [...candidates].sort((left, right) => {
      const scoreDiff =
        scoreCandidateForJointSelection(right, selected, input.intent)
        - scoreCandidateForJointSelection(left, selected, input.intent);
      if (Math.abs(scoreDiff) > 1e-6) return scoreDiff;
      return left.conceptId.localeCompare(right.conceptId);
    });
    selected.push(ranked[0]);
  }

  const diversityReport = evaluateCampaignDiversity(selected, {
    intentionalConsistency: input.intent.hardUserRequirements.intentionalConsistency,
  });
  return freeze({ selected, diversityReport });
}
