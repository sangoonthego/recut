import { PROPOSED_PILOT_ACCEPTANCE_POLICY, summarizeBlindReviewResults, type BlindMappingRecord, type BlindScoreRow } from '../design-generation-p05/evaluation-protocol';
import type { ComparisonPair, EvaluationCorpusManifest } from './types';
import type { CriticalDefect, ReviewerScoreSubmission, ScoreRow } from './score-validation';
import type { Score } from './protocols';

export function median(values: number[]): number | null {
  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  return !ordered.length ? null : ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

export function distribution(values: Score[]) {
  const ordinal = values.filter((value): value is number & Score => typeof value === 'number');
  const counts: Partial<Record<Score, number>> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return { observations: values.length, ordinalObservations: ordinal.length, median: median(ordinal), counts };
}

export function ordinalAgreement(left: (Score | undefined)[], right: (Score | undefined)[]) {
  if (left.length !== right.length) throw new Error('Agreement requires the same aligned target inventory');
  const paired: [number, number][] = [];
  let notApplicable = 0;
  let unpaired = 0;
  let binaryCount = 0;
  let binaryEqual = 0;
  for (const [i, a] of left.entries()) {
    const b = right[i];
    if (a === 'NOT_APPLICABLE' || b === 'NOT_APPLICABLE') notApplicable++;
    else if (typeof a === 'number' && typeof b === 'number') paired.push([a, b]);
    else if ((a === 'PASS' || a === 'FAIL') && (b === 'PASS' || b === 'FAIL')) {
      binaryCount++;
      binaryEqual += Number(a === b);
    } else unpaired++;
  }
  const count = paired.length;
  const exact = count ? paired.filter(([a, b]) => a === b).length / count : null;
  const withinOne = count ? paired.filter(([a, b]) => Math.abs(a - b) <= 1).length / count : null;
  const leftCounts = new Map<number, number>();
  const rightCounts = new Map<number, number>();
  let observed = 0;
  for (const [a, b] of paired) {
    observed += (a - b) ** 2;
    leftCounts.set(a, (leftCounts.get(a) ?? 0) + 1);
    rightCounts.set(b, (rightCounts.get(b) ?? 0) + 1);
  }
  let expected = 0;
  for (const [a, totalA] of leftCounts) for (const [b, totalB] of rightCounts) expected += totalA * totalB * (a - b) ** 2;
  const undefinedReason = count < 2 ? 'INSUFFICIENT_ORDINAL_PAIRS' : leftCounts.size < 2 || rightCounts.size < 2 ? 'CONSTANT_RATER_DISTRIBUTION' : expected === 0 ? 'ZERO_EXPECTED_DISAGREEMENT' : null;
  return { ordinalPairs: count, exact, withinOne, quadraticWeightedKappa: undefinedReason ? null : 1 - observed * count / expected, undefinedReason,
    binaryPairs: binaryCount, binaryExact: binaryCount ? binaryEqual / binaryCount : null, notApplicable, unpaired, interpretation: 'DESCRIPTIVE' };
}
export type AgreementReport = ReturnType<typeof ordinalAgreement>;

function scoreKey(row: ScoreRow) { return [row.cohort, row.kind, row.subjectId, row.metricId].join('/'); }

export function agreementReport(left: ReviewerScoreSubmission, right: ReviewerScoreSubmission) {
  const leftRows = new Map(left.scores.map(row => [scoreKey(row), row]));
  const rightRows = new Map(right.scores.map(row => [scoreKey(row), row]));
  const inventory = new Map([...leftRows, ...rightRows]);
  const groups = new Map<string, string[]>();
  for (const [key, row] of inventory) {
    const group = [row.cohort, row.kind, row.metricId].join('/');
    groups.set(group, [...groups.get(group) ?? [], key]);
  }
  return Object.fromEntries([...groups].map(([group, keys]) => [group, ordinalAgreement(keys.map(key => leftRows.get(key)?.value), keys.map(key => rightRows.get(key)?.value))]));
}

export function defectKey(row: CriticalDefect) { return [row.cohort, row.imageId, row.code].join('/'); }

export function defectAgreement(submissions: ReviewerScoreSubmission[]) {
  const groups = new Map<string, CriticalDefect[]>();
  for (const row of submissions.flatMap(submission => submission.defects)) groups.set(defectKey(row), [...groups.get(defectKey(row)) ?? [], row]);
  return [...groups].map(([id, observations]) => {
    const criticalReviewers = new Set(observations.filter(row => row.severity === 'CRITICAL').map(row => row.reviewerId));
    return { id, observations, anyCritical: criticalReviewers.size > 0, disagreement: criticalReviewers.size > 0 && criticalReviewers.size !== submissions.length };
  });
}

export function campaignCoverage(manifest: EvaluationCorpusManifest) {
  return manifest.campaigns.map(campaign => {
    const members = manifest.memberships.filter(row => row.campaignId === campaign.id);
    const fallbacks = members.filter(row => row.context.requestedRole !== undefined && row.context.role !== row.context.requestedRole && campaign.acknowledgedFallbackRoles?.includes(row.context.requestedRole));
    const missing = campaign.eligibleRoles.filter(role => !members.some(row => row.context.role === role) && !fallbacks.some(row => row.context.requestedRole === role));
    const supportedRoles = new Set(members.map(row => row.context.role));
    return { campaignId: campaign.id, eligible: campaign.eligibleRoles.length, present: campaign.eligibleRoles.length - missing.length, missing,
      excluded: campaign.excludedRoles, fallbacks: fallbacks.map(row => ({ requestedRole: row.context.requestedRole, effectiveRole: row.context.role })), fiveRoleCoverage: ['hero', 'lifestyle', 'artistic', 'packaging', 'texture'].filter(role => supportedRoles.has(role)).length };
  });
}

function pairRows(submission: ReviewerScoreSubmission, pairs: ComparisonPair[]) {
  return pairs.map(pair => {
    const before = submission.scores.filter(row => row.cohort === pair.cohort && row.subjectId === pair.before);
    const after = submission.scores.filter(row => row.cohort === pair.cohort && row.subjectId === pair.after);
    const metrics = before.map(row => {
      const next = after.find(item => item.metricId === row.metricId)?.value;
      return { metricId: row.metricId, before: row.value, after: next ?? null, delta: typeof row.value === 'number' && typeof next === 'number' ? next - row.value : null };
    });
    const preference = submission.preferences.find(row => row.cohort === pair.cohort && row.pairId === pair.id)?.option;
    const beforeVisible = before[0]?.visibleId;
    const afterVisible = after[0]?.visibleId;
    return { pairId: pair.id, metrics, preference: preference === 'TIE' ? 'TIE' : preference && preference === beforeVisible ? 'BEFORE' : preference && preference === afterVisible ? 'AFTER' : 'NOT_MEASURED' };
  });
}

function p05Stratum(submission: ReviewerScoreSubmission, pairs: ComparisonPair[], mapping: BlindMappingRecord[], critical: CriticalDefect[]) {
  const pairIds = new Set(pairs.map(pair => pair.id));
  const own = critical.filter(row => row.reviewerId === submission.declaration.reviewerId && row.cohort === 'P05_COMPILER');
  const rows: BlindScoreRow[] = mapping.filter(row => pairIds.has(row.pairId)).map(row => {
    const id = 'P05_COMPILER:' + row.pairId + '_' + row.conditionId;
    return { reviewItemId: row.reviewItemId, scores: Object.fromEntries(submission.scores.filter(score => score.cohort === 'P05_COMPILER' && score.subjectId === id).map(score => [score.metricId, score.value === 'NOT_APPLICABLE' ? 'N/A' : score.value])) as BlindScoreRow['scores'],
      criticalFailures: own.filter(defect => defect.imageId === id && defect.historicalCode).map(defect => defect.historicalCode!) };
  });
  const original = summarizeBlindReviewResults(rows, mapping);
  const metric = (key: string) => original.pairedMetricDifferences[key]?.medianDeltaBMinusA ?? -Infinity;
  const rules = PROPOSED_PILOT_ACCEPTANCE_POLICY.rules;
  const count = (condition: 'before' | 'after', keys?: string[]) => new Set(pairs.filter(pair => own.some(item => item.imageId === pair[condition] && (!keys || keys.includes(item.code)))).map(pair => pair.id)).size;
  const identityCodes = ['WRONG_PRODUCT', 'PRODUCT_GEOMETRY_CHANGED', 'PRODUCT_COLOR_CHANGED', 'BRAND_IDENTITY_LOSS', 'SEVERE_LABEL_CORRUPTION'];
  const restrictions = ['EXPLICIT_RESTRICTION_VIOLATION'];
  const identityRegressions = pairs.filter(pair => own.some(item => item.imageId === pair.after && identityCodes.includes(item.code) && !own.some(prior => prior.imageId === pair.before && prior.code === item.code))).map(pair => pair.id);
  return { pairs: pairRows(submission, pairs), original, criticalImageCounts: { before: count('before'), after: count('after') }, identityRegressions,
    passes: identityRegressions.length <= rules.maxCriticalIdentityRegressionInB
      && count('after', restrictions) - count('before', restrictions) <= rules.maxHardRestrictionViolationIncreaseInB
      && Math.max(metric('mechanism_adherence'), metric('role_adherence')) >= rules.minMedianMechanismOrRoleImprovement
      && metric('product_identity_fidelity') >= -rules.maxProductFidelityMedianDrop };
}

function campaignCohesion(submission: ReviewerScoreSubmission) {
  const rows = submission.scores.filter(row => row.cohort === 'P05_COMPILER' && row.kind === 'campaign' && row.metricId === 'campaign_cohesion');
  const differences = rows.filter(row => row.subjectId.endsWith(':CONDITION_A_V1')).flatMap(before => {
    const key = before.subjectId.replace(/:CONDITION_A_V1$/, ':CONDITION_B_V2_1');
    const after = rows.find(row => row.subjectId === key);
    return typeof before.value === 'number' && typeof after?.value === 'number' ? [after.value - before.value] : [];
  });
  return { differences, medianDelta: median(differences) };
}

export function summarizeExperiments(manifest: EvaluationCorpusManifest, submissions: ReviewerScoreSubmission[], mapping: BlindMappingRecord[], critical: CriticalDefect[]) {
  const p05 = submissions.map(submission => {
    const common = p05Stratum(submission, manifest.pairs.filter(pair => pair.group === 'COMMON_CAPABILITY_COMPARISON'), mapping, critical);
    const extended = p05Stratum(submission, manifest.pairs.filter(pair => pair.group === 'EXTENDED_CAPABILITY_COMPARISON'), mapping, critical);
    const cohesion = campaignCohesion(submission);
    return { reviewerId: submission.declaration.reviewerId, common, extended, cohesion,
      acceptance: common.passes && extended.passes && cohesion.medianDelta !== null && cohesion.medianDelta >= -PROPOSED_PILOT_ACCEPTANCE_POLICY.rules.maxCampaignCohesionMedianDrop ? 'PASS' : 'FAIL' };
  });
  const cinematic = submissions.map(submission => ({ reviewerId: submission.declaration.reviewerId, pairs: pairRows(submission, manifest.pairs.filter(pair => pair.cohort === 'CEL02_CINEMATIC')) }));
  const campaignGroups = new Map<string, Score[]>();
  for (const score of submissions.flatMap(row => row.scores).filter(row => row.cohort === 'CEL03_CAMPAIGN')) {
    const key = score.kind + '/' + score.metricId;
    campaignGroups.set(key, [...campaignGroups.get(key) ?? [], score.value]);
  }
  return { p05, cel02: { interpretation: 'EXPLORATORY_COMBINED_INTERVENTION', reviewers: cinematic },
    cel03: { distributions: Object.fromEntries([...campaignGroups].map(([key, values]) => [key, distribution(values)])), coverage: campaignCoverage(manifest) }, critical };
}
export type ExperimentEvaluationSummary = ReturnType<typeof summarizeExperiments>;
