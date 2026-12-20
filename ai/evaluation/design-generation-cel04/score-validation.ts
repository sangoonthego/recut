import { z } from 'zod';
import { designDigest } from '../../src/design-generation/contract';
import { sha256 } from '../../src/local-foundation/context';
import { CAMPAIGN_LEVEL_METRICS, CRITICAL_FAILURE_TAXONOMY, IMAGE_LEVEL_RUBRIC, type CriticalFailureCode } from '../design-generation-p05/evaluation-protocol';
import { parseCsv } from './csv';
import { requireEvidence, same } from './integrity';
import { defectCodes, severities, type DefectCode, type EvaluationRubric, type Score, type Severity } from './protocols';
import { campaignHeader, celScoreFiles, defectsHeader, imageHeader, p05CampaignFile, p05ImageFile, preferenceHeader, reviewers, type ReviewerAssignment, type ReviewerId, type ScoringTarget } from './reviewer-package';
import type { ExperimentCohort } from './types';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const declaration = z.object({ version: z.literal('cel04-reviewer.v1'), reviewerId: z.enum(reviewers), manifestDigest: hash, packageId: hash,
  rubricRevisions: z.object({ P05_COMPILER: z.string(), CEL02_CINEMATIC: z.string(), CEL03_CAMPAIGN: z.string() }).strict(),
  revision: z.number().int().positive().max(9999), supersedes: hash.nullable(), exposure: z.enum(['BLINDED', 'INFORMED']), independent: z.boolean(),
}).strict();

export interface ScoreRow {
  cohort: ExperimentCohort;
  kind: 'image' | 'campaign';
  subjectId: string;
  visibleId: string;
  metricId: string;
  value: Score;
  notes: string;
}

export interface CriticalDefect {
  cohort: ExperimentCohort;
  imageId: string;
  visibleId: string;
  code: DefectCode;
  severity: Severity;
  reviewerId: ReviewerId;
  description: string;
  supportingObservation: string;
  adjudicationStatus: 'UNADJUDICATED';
  historicalCode?: CriticalFailureCode;
}

export interface ReviewerScoreSubmission {
  version: 'cel04-validated-submission.v1';
  submissionId: string;
  declaration: z.infer<typeof declaration>;
  originalDigests: Record<string, string>;
  scores: ScoreRow[];
  defects: CriticalDefect[];
  preferences: { cohort: ExperimentCohort; pairId: string; option: string; notes: string }[];
}

const legacyCodes: Record<CriticalFailureCode, DefectCode> = {
  CRITICAL_WRONG_PRODUCT_IDENTITY: 'WRONG_PRODUCT', CRITICAL_GEOMETRY_DISTORTION: 'PRODUCT_GEOMETRY_CHANGED',
  CRITICAL_WRONG_CLOSURE: 'PRODUCT_GEOMETRY_CHANGED', CRITICAL_FABRICATED_PACKAGING: 'FABRICATED_PACKAGING', CRITICAL_FABRICATED_TEXTURE: 'FABRICATED_FORMULA_TEXTURE',
  CRITICAL_PRODUCT_RECOLORING: 'PRODUCT_COLOR_CHANGED', CRITICAL_SEVERE_LABEL_CORRUPTION: 'SEVERE_LABEL_CORRUPTION',
  CRITICAL_UNSUPPORTED_PROMOTIONAL_TEXT: 'UNSUPPORTED_PRODUCT_CLAIM', CRITICAL_HARD_RESTRICTION_VIOLATION: 'EXPLICIT_RESTRICTION_VIOLATION',
};

export const submissionFiles = (id: ReviewerId) => ['submission.json', ...celScoreFiles, p05ImageFile(id), p05CampaignFile(id)];

function table(input: Map<string, Buffer>, file: string, header: readonly string[]) {
  const bytes = input.get(file);
  requireEvidence(bytes?.length && bytes.length <= 1_048_576, 'Missing or oversized score file: ' + file);
  const [actual, ...rows] = parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  same(actual, header, 'Unexpected CSV header in ' + file);
  requireEvidence(rows.every(row => row.length === header.length), 'Unexpected CSV column count in ' + file);
  return rows;
}

export function ordinalScore(raw: string, permitsNA = false): Score {
  if (permitsNA && (raw === 'N/A' || raw === 'NOT_APPLICABLE')) return 'NOT_APPLICABLE';
  requireEvidence(/^[1-5]$/.test(raw), 'Expected ordinal score from 1 to 5, received ' + JSON.stringify(raw));
  return Number(raw) as 1 | 2 | 3 | 4 | 5;
}

function p05Score(metric: string, value: string, target: ScoringTarget, notes: string): Score {
  const requiresNA = metric === 'user_restriction_adherence' && !target.membership!.context.restrictions.length;
  const conditionalNA = metric === 'label_preservation' || metric === 'container_geometry' || metric === 'mechanism_adherence';
  const parsed = ordinalScore(value, requiresNA || conditionalNA && !!notes.trim());
  if (requiresNA) same(parsed, 'NOT_APPLICABLE', 'P05 absence of explicit restrictions requires N/A');
  return parsed;
}

function findTarget(targets: ScoringTarget[], cohort: string, kind: ScoringTarget['kind'], visibleId: string): ScoringTarget {
  const target = targets.find(item => item.cohort === cohort && item.kind === kind && item.visibleId === visibleId);
  requireEvidence(target, 'Unknown scoring target: ' + [cohort, kind, visibleId].join('/'));
  return target;
}

function putScore(scores: ScoreRow[], target: ScoringTarget, metricId: string, value: Score, notes: string) {
  requireEvidence(target.kind !== 'preference', 'Preference cannot be used as a metric score');
  requireEvidence(!scores.some(row => row.cohort === target.cohort && row.kind === target.kind && row.subjectId === target.subjectId && row.metricId === metricId), 'Duplicate score: ' + target.visibleId + '/' + metricId);
  scores.push({ cohort: target.cohort, kind: target.kind, subjectId: target.subjectId, visibleId: target.visibleId, metricId, value, notes });
}

function readLegacy(input: Map<string, Buffer>, reviewerId: ReviewerId, targets: ScoringTarget[], scores: ScoreRow[], defects: CriticalDefect[]) {
  const imageMetrics = IMAGE_LEVEL_RUBRIC.map(row => row.metricId);
  const p05Rows = table(input, p05ImageFile(reviewerId), ['reviewItemId', 'pairId', 'slotLabel', 'evaluatorId', 'outputAvailability', ...imageMetrics, 'criticalFailures', 'notes']);
  same(p05Rows.length, targets.filter(row => row.cohort === 'P05_COMPILER' && row.kind === 'image').length, 'P05 image score count');
  for (const [imageId, pairId, slot, reviewer, availability, ...cells] of p05Rows) {
    const target = findTarget(targets, 'P05_COMPILER', 'image', imageId);
    same([pairId, reviewer, availability, imageId], [target.membership?.comparisonId, reviewerId, 'READY_FOR_REVIEW', 'REV_' + pairId + '_' + slot], 'P05 frozen row identity');
    const notes = cells[imageMetrics.length + 1];
    imageMetrics.forEach((metric, index) => putScore(scores, target, metric, p05Score(metric, cells[index], target, notes), notes));
    for (const code of cells[imageMetrics.length].split(/[|;,]/).map(value => value.trim()).filter(Boolean)) {
      requireEvidence(CRITICAL_FAILURE_TAXONOMY.some(value => value === code), 'Unknown P05 critical defect code: ' + code);
      const historicalCode = code as CriticalFailureCode;
      requireEvidence(notes.trim(), 'P05 critical defect requires notes: ' + imageId);
      defects.push({ cohort: 'P05_COMPILER', imageId: target.subjectId, visibleId: imageId, code: legacyCodes[historicalCode], severity: 'CRITICAL', reviewerId,
        description: historicalCode, supportingObservation: notes, adjudicationStatus: 'UNADJUDICATED', historicalCode });
    }
  }
  const campaigns = table(input, p05CampaignFile(reviewerId), ['productId', 'campaignSetLabel', 'evaluatorId', ...CAMPAIGN_LEVEL_METRICS, 'notes']);
  same(campaigns.length, targets.filter(row => row.cohort === 'P05_COMPILER' && row.kind === 'campaign').length, 'P05 campaign score count');
  for (const [product, label, reviewer, ...cells] of campaigns) {
    same(reviewer, reviewerId, 'P05 campaign reviewer identity');
    const target = findTarget(targets, 'P05_COMPILER', 'campaign', product + ':' + label);
    CAMPAIGN_LEVEL_METRICS.forEach((metric, index) => putScore(scores, target, metric, ordinalScore(cells[index]), cells[CAMPAIGN_LEVEL_METRICS.length]));
  }
}

export function validateSubmission(input: Map<string, Buffer>, assignment: ReviewerAssignment, targets: ScoringTarget[], rubrics: EvaluationRubric[], previous?: ReviewerScoreSubmission): ReviewerScoreSubmission {
  same([...input.keys()].sort(), submissionFiles(assignment.reviewerId).sort(), 'Unexpected submission files');
  const meta = declaration.parse(JSON.parse(input.get('submission.json')!.toString('utf8').replace(/^\uFEFF/, '')));
  same({ version: meta.version, reviewerId: meta.reviewerId, manifestDigest: meta.manifestDigest, packageId: meta.packageId, rubricRevisions: meta.rubricRevisions }, assignment, 'Submission assignment mismatch');
  const originalDigests = Object.fromEntries([...input].map(([file, bytes]) => [file, sha256(bytes)]));
  if (previous) {
    same(meta.revision, previous.declaration.revision + 1, 'Duplicate or invalid revision');
    same(meta.supersedes, previous.submissionId, 'Invalid supersession');
    requireEvidence(previous.declaration.exposure !== 'INFORMED' || meta.exposure === 'INFORMED', 'Prior informed exposure cannot be revised to blinded');
  } else same([meta.revision, meta.supersedes], [1, null], 'First submission revision');
  const scores: ScoreRow[] = [];
  const defects: CriticalDefect[] = [];
  readLegacy(input, meta.reviewerId, targets, scores, defects);
  for (const kind of ['image', 'campaign'] as const) {
    const rows = table(input, kind + '-scores.csv', kind === 'image' ? imageHeader : campaignHeader);
    const expected = targets.filter(row => row.kind === kind).reduce((count, row) => count + (rubrics.find(rubric => rubric.cohort === row.cohort)?.[kind].length ?? 0), 0);
    same(rows.length, expected, 'Required CEL ' + kind + ' score count');
    for (const [cohort, visibleId, metricId, raw, notes] of rows) {
      const target = findTarget(targets, cohort, kind, visibleId);
      const metric = rubrics.find(row => row.cohort === cohort)?.[kind].find(row => row.id === metricId);
      requireEvidence(metric, 'Unexpected metric: ' + cohort + '/' + metricId);
      const value = metric.scale === '1-5' ? ordinalScore(raw) : raw;
      requireEvidence(metric.scale === '1-5' || value === 'PASS' || value === 'FAIL', 'Required PASS/FAIL score: ' + visibleId + '/' + metricId);
      putScore(scores, target, metricId, value as Score, notes);
    }
  }
  for (const [cohort, visibleId, code, severity, description, supportingObservation] of table(input, 'critical-defects.csv', defectsHeader)) {
    const target = findTarget(targets, cohort, 'image', visibleId);
    requireEvidence(defectCodes.some(value => value === code) && severities.some(value => value === severity), 'Invalid defect code or severity');
    requireEvidence(description.trim() && supportingObservation.trim(), 'Defects need a description and supporting observation');
    defects.push({ cohort: target.cohort, imageId: target.subjectId, visibleId, code: code as DefectCode, severity: severity as Severity, reviewerId: meta.reviewerId, description, supportingObservation, adjudicationStatus: 'UNADJUDICATED' });
  }
  same(new Set(defects.map(row => [row.cohort, row.visibleId, row.historicalCode ?? row.code].join('/'))).size, defects.length, 'Duplicate reviewer defect');
  const preferenceRows = table(input, 'pair-preferences.csv', preferenceHeader);
  same(preferenceRows.length, targets.filter(row => row.kind === 'preference').length, 'Unexpected preference row count');
  same(new Set(preferenceRows.map(([cohort, id]) => cohort + '/' + id)).size, preferenceRows.length, 'Duplicate preference');
  const preferences = preferenceRows.flatMap(([cohort, pairId, option, notes]) => {
    const pair = findTarget(targets, cohort, 'preference', pairId);
    if (!option) return [];
    if (option !== 'TIE') same(findTarget(targets, cohort, 'image', option).membership?.comparisonId, pair.subjectId, 'Preferred image is outside its pair');
    return [{ cohort: pair.cohort, pairId: pair.subjectId, option, notes }];
  });
  return { version: 'cel04-validated-submission.v1', submissionId: designDigest(originalDigests), declaration: meta, originalDigests, scores, defects, preferences };
}
