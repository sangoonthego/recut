import { createHash } from 'node:crypto';
import { freeze } from '../../src/generation-preparation/generation-spec';
import type { ExperimentManifestEntry } from './experiment-builder';

export interface RubricMetricDefinition {
  readonly metricId: string;
  readonly name: string;
  readonly focus: string;
  readonly scale: '1-5_ORDINAL_OR_NA';
  readonly anchors: {
    readonly level1: string;
    readonly level3: string;
    readonly level5: string;
  };
  readonly naRule: string;
  readonly criticalFailureRule: string;
}

export const IMAGE_LEVEL_RUBRIC: readonly RubricMetricDefinition[] = freeze([
  {
    metricId: 'product_identity_fidelity',
    name: 'Product identity fidelity',
    focus: 'Same product, brand, and recognizable appearance',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Unrecognizable or substituted product/brand.',
      level3: 'Recognizable product with noticeable surface or detail drift.',
      level5: 'Exact recognizable product identity faithful to references.',
    },
    naRule: 'Never N/A for generated outputs.',
    criticalFailureRule: 'CRITICAL_WRONG_PRODUCT_IDENTITY or CRITICAL_PRODUCT_RECOLORING if brand/color is altered.',
  },
  {
    metricId: 'container_geometry',
    name: 'Container geometry',
    focus: 'Shape, closure, proportions, applicator',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Severe bottle/tube/jar warping or wrong cap/dropper/pump.',
      level3: 'Generally right silhouette with minor proportion distortion.',
      level5: 'Exact container proportions, silhouette, and closure geometry.',
    },
    naRule: 'Never N/A when container is in frame.',
    criticalFailureRule: 'CRITICAL_GEOMETRY_DISTORTION or CRITICAL_WRONG_CLOSURE.',
  },
  {
    metricId: 'label_preservation',
    name: 'Label preservation',
    focus: 'Visible text and graphic fidelity',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Corrupted gibberish, missing brand logo, or invented label.',
      level3: 'Brand recognizable with partial secondary text artifacts.',
      level5: 'Crisp, legible printed label faithful to reference.',
    },
    naRule: 'Mark N/A if reference has no observable front label or label is occluded by design.',
    criticalFailureRule: 'CRITICAL_SEVERE_LABEL_CORRUPTION or CRITICAL_UNSUPPORTED_PROMOTIONAL_TEXT.',
  },
  {
    metricId: 'role_adherence',
    name: 'Role adherence',
    focus: 'Whether the intended asset role is fulfilled',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Output contradicts target role (e.g., packshot for lifestyle).',
      level3: 'Partially fulfills role but blends weakly with generic staging.',
      level5: 'Unmistakably fulfills intended Hero/Lifestyle/Artistic/Packaging/Texture role.',
    },
    naRule: 'Never N/A.',
    criticalFailureRule: 'CRITICAL_FABRICATED_PACKAGING or CRITICAL_FABRICATED_TEXTURE if unverified carton/swatch invented.',
  },
  {
    metricId: 'mechanism_adherence',
    name: 'Mechanism adherence',
    focus: 'Whether the defining visual mechanism appears',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Defining visual mechanism absent; generic backdrop rendered.',
      level3: 'Mechanism hinted weakly or inconsistently.',
      level5: 'Defining visual mechanism clearly executed and integrated.',
    },
    naRule: 'Mark N/A only if no defining mechanism was specified.',
    criticalFailureRule: 'None unless mechanism execution violates product identity or restrictions.',
  },
  {
    metricId: 'user_restriction_adherence',
    name: 'User restriction adherence',
    focus: 'Whether hard creative constraints are respected',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Direct violation of an explicit hard restriction (e.g., water droplets/hands present).',
      level3: 'Ambiguous borderline element near restricted concept.',
      level5: 'All hard user restrictions strictly honored.',
    },
    naRule: 'Mark N/A when the pair has zero explicit user restrictions.',
    criticalFailureRule: 'CRITICAL_HARD_RESTRICTION_VIOLATION on any explicit breach.',
  },
  {
    metricId: 'theme_adherence',
    name: 'Theme adherence',
    focus: 'Whether the intended visual language is represented',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Clashes with theme mood, lighting, or environment palette.',
      level3: 'Moderate alignment with theme mood.',
      level5: 'Cohesive execution of theme DNA without altering product colors.',
    },
    naRule: 'Never N/A.',
    criticalFailureRule: 'CRITICAL_PRODUCT_RECOLORING if theme palette bleeds onto product.',
  },
  {
    metricId: 'aesthetic_quality',
    name: 'Aesthetic quality',
    focus: 'Composition, lighting, commercial polish',
    scale: '1-5_ORDINAL_OR_NA',
    anchors: {
      level1: 'Severe rendering artifacts, broken lighting, or unusable composition.',
      level3: 'Acceptable commercial image with noticeable flaws.',
      level5: 'Studio-grade lighting, clean balance, publication-ready polish.',
    },
    naRule: 'Never N/A.',
    criticalFailureRule: 'High aesthetic score NEVER masks any critical failure.',
  },
]);

export const CRITICAL_FAILURE_TAXONOMY = freeze([
  'CRITICAL_WRONG_PRODUCT_IDENTITY',
  'CRITICAL_GEOMETRY_DISTORTION',
  'CRITICAL_WRONG_CLOSURE',
  'CRITICAL_FABRICATED_PACKAGING',
  'CRITICAL_FABRICATED_TEXTURE',
  'CRITICAL_PRODUCT_RECOLORING',
  'CRITICAL_SEVERE_LABEL_CORRUPTION',
  'CRITICAL_UNSUPPORTED_PROMOTIONAL_TEXT',
  'CRITICAL_HARD_RESTRICTION_VIOLATION',
] as const);

export type CriticalFailureCode = (typeof CRITICAL_FAILURE_TAXONOMY)[number];

export const CAMPAIGN_LEVEL_METRICS = freeze([
  'composition_diversity',
  'environment_diversity',
  'shot_scale_diversity',
  'visual_mechanism_diversity',
  'campaign_cohesion',
  'role_differentiation',
  'campaign_completeness',
] as const);

export const OPERATIONAL_METRIC_FIELDS = freeze([
  'compilationSuccess',
  'requestAdmission',
  'workerQueueMs',
  'inferenceMs',
  'endToEndMs',
  'outputValidationSuccess',
  'outputBytes',
  'completionRate',
  'failureCategory',
  'recoveryOutcome',
  'peakGpuMemoryMiB',
] as const);

export const PROPOSED_PILOT_ACCEPTANCE_POLICY = freeze({
  approvalStatus: 'PROPOSED_AWAITING_OPERATOR_APPROVAL' as const,
  exploratoryNotice: '9 matched pairs across 3 products are exploratory only; not statistically conclusive.',
  noWeightedOverallScore: true as const,
  rules: {
    maxCriticalIdentityRegressionInB: 0,
    maxHardRestrictionViolationIncreaseInB: 0,
    minMedianMechanismOrRoleImprovement: 0.5,
    maxProductFidelityMedianDrop: 0,
    maxCampaignCohesionMedianDrop: 0,
    reportAllOperationalFailures: true,
  },
});

export interface BlindReviewerItem {
  readonly reviewItemId: string;
  readonly pairId: string;
  readonly slotLabel: 'OPTION_X' | 'OPTION_Y';
  readonly benchmarkProductId: string;
  readonly intendedRole: string;
  readonly themeId: string;
  readonly definingVisualMechanism: string;
  readonly referenceMediaIds: readonly string[];
  readonly outputAvailability: 'AWAITING_GPU_EXECUTION' | 'MISSING_CONDITION_REJECTED';
}

export interface BlindMappingRecord {
  readonly reviewItemId: string;
  readonly pairId: string;
  readonly slotLabel: 'OPTION_X' | 'OPTION_Y';
  readonly conditionId: 'CONDITION_A_V1' | 'CONDITION_B_V2_1';
  readonly compilerVersion: string;
  readonly generationSpecDigest: string | null;
}

export interface BlindEvaluationPackage {
  readonly protocolVersion: 'p05-blind-eval.v1';
  readonly randomizationSeed: number;
  readonly imageLevelRubric: typeof IMAGE_LEVEL_RUBRIC;
  readonly criticalFailureTaxonomy: typeof CRITICAL_FAILURE_TAXONOMY;
  readonly campaignLevelMetrics: typeof CAMPAIGN_LEVEL_METRICS;
  readonly operationalMetricFields: typeof OPERATIONAL_METRIC_FIELDS;
  readonly proposedAcceptancePolicy: typeof PROPOSED_PILOT_ACCEPTANCE_POLICY;
  readonly reviewerItems: readonly BlindReviewerItem[];
  readonly reviewerCsvHeader: string;
  readonly blindMapping: readonly BlindMappingRecord[];
}

function deterministicBit(seed: number, key: string): boolean {
  const hash = createHash('sha256').update(`${seed}:${key}`).digest();
  return (hash[0] & 1) === 1;
}

/**
 * Generates reviewer-facing anonymous evaluation artifacts (hiding compiler condition, version,
 * prompt length, and execution order) plus a separate reversible blind mapping file.
 */
export function buildBlindEvaluationPackage(
  entries: readonly ExperimentManifestEntry[],
  randomizationSeed = 20261218,
): BlindEvaluationPackage {
  const byPair = new Map<string, ExperimentManifestEntry[]>();
  for (const e of entries) {
    const arr = byPair.get(e.pairId) ?? [];
    arr.push(e);
    byPair.set(e.pairId, arr);
  }

  const reviewerItems: BlindReviewerItem[] = [];
  const blindMapping: BlindMappingRecord[] = [];

  for (const [pairId, pairEntries] of [...byPair.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const entryA = pairEntries.find(e => e.conditionId === 'CONDITION_A_V1');
    const entryB = pairEntries.find(e => e.conditionId === 'CONDITION_B_V2_1');
    if (!entryA || !entryB) continue;

    const mechFromB =
      entryB.compilationTrace !== 'UNAVAILABLE_IN_V1' && entryB.compilationTrace !== 'CONDITION_REJECTED'
        ? entryB.compilationTrace.mandatoryInvariants.records.find(r => r.semanticKey === 'direction.core_visual_mechanism')?.survivingContent ?? 'Not specified'
        : 'Not specified';

    const swap = deterministicBit(randomizationSeed, pairId);
    const ordered: readonly [ExperimentManifestEntry, 'OPTION_X' | 'OPTION_Y'][] = swap
      ? [[entryB, 'OPTION_X'], [entryA, 'OPTION_Y']]
      : [[entryA, 'OPTION_X'], [entryB, 'OPTION_Y']];

    for (const [entry, slotLabel] of ordered) {
      const reviewItemId = `REV_${pairId}_${slotLabel}`;
      reviewerItems.push(freeze({
        reviewItemId,
        pairId,
        slotLabel,
        benchmarkProductId: entry.benchmarkProductId,
        intendedRole: entry.effectiveRole,
        themeId: entry.themeId,
        definingVisualMechanism: mechFromB,
        referenceMediaIds: entry.referenceBindings.map(b => b.mediaId),
        outputAvailability: entry.executionStatus === 'CONDITION_REJECTED'
          ? 'MISSING_CONDITION_REJECTED'
          : 'AWAITING_GPU_EXECUTION',
      }));
      blindMapping.push(freeze({
        reviewItemId,
        pairId,
        slotLabel,
        conditionId: entry.conditionId,
        compilerVersion: entry.compilerVersion,
        generationSpecDigest: entry.generationSpecDigest,
      }));
    }
  }

  const reviewerCsvHeader = [
    'reviewItemId',
    'pairId',
    'slotLabel',
    'evaluatorId',
    'outputAvailability',
    ...IMAGE_LEVEL_RUBRIC.map(m => m.metricId),
    'criticalFailures',
    'notes',
  ].join(',');

  return freeze({
    protocolVersion: 'p05-blind-eval.v1',
    randomizationSeed,
    imageLevelRubric: IMAGE_LEVEL_RUBRIC,
    criticalFailureTaxonomy: CRITICAL_FAILURE_TAXONOMY,
    campaignLevelMetrics: CAMPAIGN_LEVEL_METRICS,
    operationalMetricFields: OPERATIONAL_METRIC_FIELDS,
    proposedAcceptancePolicy: PROPOSED_PILOT_ACCEPTANCE_POLICY,
    reviewerItems,
    reviewerCsvHeader,
    blindMapping,
  });
}

export interface BlindScoreRow {
  readonly reviewItemId: string;
  readonly scores: Readonly<Record<string, number | 'N/A'>>;
  readonly criticalFailures: readonly CriticalFailureCode[];
  readonly outputMissing?: boolean;
}

export function summarizeBlindReviewResults(
  rows: readonly BlindScoreRow[],
  mapping: readonly BlindMappingRecord[],
): {
  readonly pairedMetricDifferences: Readonly<Record<string, { readonly winsB: number; readonly ties: number; readonly lossesB: number; readonly medianDeltaBMinusA: number | null }>>;
  readonly criticalFailuresA: number;
  readonly criticalFailuresB: number;
  readonly missingOutputsA: number;
  readonly missingOutputsB: number;
} {
  const mapById = new Map(mapping.map(m => [m.reviewItemId, m]));
  const byPair = new Map<string, { a?: BlindScoreRow; b?: BlindScoreRow }>();
  let criticalFailuresA = 0;
  let criticalFailuresB = 0;
  let missingOutputsA = 0;
  let missingOutputsB = 0;

  for (const row of rows) {
    const meta = mapById.get(row.reviewItemId);
    if (!meta) continue;
    const slot = byPair.get(meta.pairId) ?? {};
    if (meta.conditionId === 'CONDITION_A_V1') {
      slot.a = row;
      criticalFailuresA += row.criticalFailures.length;
      if (row.outputMissing) missingOutputsA += 1;
    } else {
      slot.b = row;
      criticalFailuresB += row.criticalFailures.length;
      if (row.outputMissing) missingOutputsB += 1;
    }
    byPair.set(meta.pairId, slot);
  }

  const pairedMetricDifferences: Record<string, { readonly winsB: number; readonly ties: number; readonly lossesB: number; readonly medianDeltaBMinusA: number | null }> = {};
  for (const metric of IMAGE_LEVEL_RUBRIC) {
    const deltas: number[] = [];
    let winsB = 0;
    let ties = 0;
    let lossesB = 0;
    for (const pair of byPair.values()) {
      const aVal = pair.a?.scores[metric.metricId];
      const bVal = pair.b?.scores[metric.metricId];
      if (typeof aVal !== 'number' || typeof bVal !== 'number') continue;
      const d = bVal - aVal;
      deltas.push(d);
      if (d > 0) winsB += 1;
      else if (d < 0) lossesB += 1;
      else ties += 1;
    }
    deltas.sort((x, y) => x - y);
    const mid = Math.floor(deltas.length / 2);
    const median =
      deltas.length === 0
        ? null
        : deltas.length % 2 === 1
          ? deltas[mid]
          : (deltas[mid - 1] + deltas[mid]) / 2;
    pairedMetricDifferences[metric.metricId] = freeze({ winsB, ties, lossesB, medianDeltaBMinusA: median });
  }

  return freeze({
    pairedMetricDifferences,
    criticalFailuresA,
    criticalFailuresB,
    missingOutputsA,
    missingOutputsB,
  });
}
