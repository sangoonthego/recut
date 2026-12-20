import { z } from 'zod';
import { designDigest } from '../../src/design-generation/contract';
import { median, type ExperimentEvaluationSummary, defectAgreement } from './aggregation';
import type { ReviewerScoreSubmission } from './score-validation';
import type { ReleaseDecision } from './types';

const nonblank = z.string().trim().min(1);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const ordinal = z.number().min(1).max(5);
const scope = z.object({ products: z.array(nonblank).min(1), themes: z.array(nonblank).min(1), treatments: z.array(nonblank).min(1),
  maxReferences: z.number().int().min(1).max(2), eligibleRoles: z.array(nonblank).min(1), purpose: z.literal('FEATURE_FREEZE_AND_HYBRID_INTEGRATION_TESTING') }).strict();

export const releasePolicySchema = z.object({ version: z.literal('cel04-release.v1'), protocolDigest: hash, manifestDigest: hash,
  approval: z.object({ operator: nonblank, reference: nonblank, approvedPolicyDigest: hash }).strict().nullable(),
  cel02: z.object({ minMedianVisualMetaphorDelta: z.number().min(-4).max(4), minMedianCompositionDelta: z.number().min(-4).max(4), minMedianDepthDelta: z.number().min(-4).max(4), maxMedianProductFidelityDrop: z.number().min(0).max(4) }).strict(),
  cel03: z.object({ minMedianProductFidelity: ordinal, minMedianImageQuality: ordinal, minMedianCampaignQuality: ordinal }).strict(),
  scope, conditions: z.array(nonblank), evidenceLimitationsAccepted: z.boolean(),
}).strict();
export type ReleasePolicy = z.infer<typeof releasePolicySchema>;

export function proposedPolicy(manifestDigest: string, protocolDigest: string): ReleasePolicy {
  return { version: 'cel04-release.v1', protocolDigest, manifestDigest, approval: null,
    cel02: { minMedianVisualMetaphorDelta: 0.5, minMedianCompositionDelta: 0, minMedianDepthDelta: 0, maxMedianProductFidelityDrop: 0 },
    cel03: { minMedianProductFidelity: 4, minMedianImageQuality: 3, minMedianCampaignQuality: 3 },
    scope: { products: ['The Ordinary Hyaluronic Acid 2% + B5 60 mL', 'La Roche-Posay Anthelios UVMune 400 SPF 50+ 150 mL', 'NIVEA Creme 150 mL'], themes: ['clinical-science', 'optical-art', 'sculptural-luxury'],
      treatments: ['CINEMATIC_EFFECTS', 'CLEAN_COMMERCIAL', 'CONCEPTUAL_ART', 'CREATIVE_EDITORIAL', 'NATURAL_LIFESTYLE'], maxReferences: 2,
      eligibleRoles: ['hero', 'lifestyle', 'artistic', 'packaging'], purpose: 'FEATURE_FREEZE_AND_HYBRID_INTEGRATION_TESTING' },
    conditions: ['Limit integration testing to verified products, themes, visual treatments, conditioning and eligible roles.'], evidenceLimitationsAccepted: false };
}

export function policyDigest(policy: ReleasePolicy) {
  const values = { ...policy, approval: null };
  return designDigest(values);
}

export function approvedPolicy(policy: ReleasePolicy, manifestDigest: string, protocolDigest: string): boolean {
  return policy.manifestDigest === manifestDigest && policy.protocolDigest === protocolDigest && policy.approval?.approvedPolicyDigest === policyDigest(policy);
}

const adjudication = z.object({ defectId: nonblank, outcome: z.enum(['CONFIRMED', 'DISMISSED']), reason: nonblank }).strict();
export const adjudicationSchema = z.object({ version: z.literal('cel04-adjudication.v1'), lockDigest: hash, adjudicator: nonblank, decisions: z.array(adjudication) }).strict();
export type Adjudication = z.infer<typeof adjudicationSchema>;

export const evaluationStates = ['CORPUS_UNVERIFIED', 'CORPUS_VERIFIED', 'REVIEW_PACKAGE_READY', 'AWAITING_REVIEWERS', 'SCORES_PARTIAL', 'SCORES_COMPLETE', 'SCORES_LOCKED', 'EVALUATION_COMPLETE'] as const;
export type EvaluationState = typeof evaluationStates[number];

export function evaluationState(status: { verified: boolean; prepared: boolean; issued: boolean; submissions: ReviewerScoreSubmission[]; locked: boolean; finalized: boolean }): EvaluationState {
  if (!status.verified) return 'CORPUS_UNVERIFIED';
  if (!status.prepared) return 'CORPUS_VERIFIED';
  if (!status.issued) return 'REVIEW_PACKAGE_READY';
  if (status.submissions.length === 0) return 'AWAITING_REVIEWERS';
  if (!completeIndependentScores(status.submissions)) return 'SCORES_PARTIAL';
  if (!status.locked) return 'SCORES_COMPLETE';
  return status.finalized ? 'EVALUATION_COMPLETE' : 'SCORES_LOCKED';
}

export function completeIndependentScores(submissions: ReviewerScoreSubmission[]) {
  return submissions.length === 2 && new Set(submissions.map(row => row.declaration.reviewerId)).size === 2 && submissions.every(row => row.declaration.independent && row.declaration.exposure === 'BLINDED');
}

export function assessDefects(submissions: ReviewerScoreSubmission[], adjudication?: Adjudication) {
  const groups = defectAgreement(submissions);
  const decisions = adjudication?.decisions ?? [];
  if (new Set(decisions.map(row => row.defectId)).size !== decisions.length || decisions.some(row => !groups.some(group => group.id === row.defectId && group.disagreement))) throw new Error('Adjudication contains duplicate or ineligible defect IDs');
  const tracked = groups.map(group => {
    const decision = decisions.find(row => row.defectId === group.id);
    return { ...group, adjudication: decision ?? null,
      status: decision?.outcome ?? (group.disagreement ? 'PENDING' : group.anyCritical ? 'AGREED_CRITICAL' : 'NON_CRITICAL') };
  });
  return { tracked, pending: tracked.filter(row => row.status === 'PENDING'), confirmed: tracked.filter(row => row.status === 'CONFIRMED' || row.status === 'AGREED_CRITICAL') };
}

export function thresholdFailures(summary: ExperimentEvaluationSummary, submissions: ReviewerScoreSubmission[], policy: ReleasePolicy): string[] {
  const failures: string[] = [];
  for (const row of summary.p05) if (row.acceptance !== 'PASS') failures.push('P05 approved acceptance criteria: ' + row.reviewerId);
  for (const reviewer of summary.cel02.reviewers) {
    const thresholds = { 'AQ-01': policy.cel02.minMedianVisualMetaphorDelta, 'AQ-03': policy.cel02.minMedianDepthDelta, 'AQ-05': policy.cel02.minMedianCompositionDelta,
      'PF-01': -policy.cel02.maxMedianProductFidelityDrop, 'PF-02': -policy.cel02.maxMedianProductFidelityDrop, 'PF-03': -policy.cel02.maxMedianProductFidelityDrop, 'PF-04': -policy.cel02.maxMedianProductFidelityDrop };
    for (const [metric, threshold] of Object.entries(thresholds)) {
      const values = reviewer.pairs.flatMap(pair => pair.metrics.filter(row => row.metricId === metric && typeof row.delta === 'number').map(row => row.delta!));
      const observed = median(values);
      if (values.length !== 3 || observed === null || observed < threshold) failures.push('CEL-02 paired median ' + metric + ': ' + reviewer.reviewerId);
    }
  }
  for (const submission of submissions) {
    const rows = submission.scores.filter(row => row.cohort === 'CEL03_CAMPAIGN');
    for (const metric of new Set(rows.map(row => row.metricId))) {
      if (metric === 'IMG-12') continue;
      const values = rows.filter(row => row.metricId === metric).flatMap(row => typeof row.value === 'number' ? [row.value] : []);
      const threshold = ['IMG-01', 'IMG-02', 'IMG-03', 'CMP-07'].includes(metric) ? policy.cel03.minMedianProductFidelity : metric.startsWith('CMP-') ? policy.cel03.minMedianCampaignQuality : policy.cel03.minMedianImageQuality;
      const observed = median(values);
      if (observed === null || observed < threshold) failures.push('CEL-03 median ' + metric + ': ' + submission.declaration.reviewerId);
    }
    if (submission.scores.some(row => row.value === 'FAIL')) failures.push('Failed binary restriction compliance: ' + submission.declaration.reviewerId);
  }
  if (summary.cel03.coverage.some(row => row.missing.length)) failures.push('Incomplete CEL-03 eligible-role coverage');
  return failures;
}

export interface ReleaseGateDecision {
  version: 'cel04-release-decision.v1';
  decision: ReleaseDecision;
  technicalReadiness: 'PASS' | 'FAIL';
  researchEvidenceCompleteness: 'PASS' | 'PARTIAL';
  visualQuality: 'PENDING_HUMAN_EVALUATION' | 'PASS' | 'FAIL';
  mvpIntegrationReadiness: ReleaseDecision;
  productionReadiness: 'NOT_ESTABLISHED';
  reasons: string[];
  scope?: ReleasePolicy['scope'];
}

export function releaseGate(facts: { integrityPassed: boolean; researchComplete: boolean; scoresComplete: boolean; locked: boolean; pendingAdjudication: boolean; confirmedCritical: boolean; policyApproved: boolean; policy?: ReleasePolicy; qualityFailures?: string[] }): ReleaseGateDecision {
  const base = { version: 'cel04-release-decision.v1' as const, technicalReadiness: facts.integrityPassed ? 'PASS' as const : 'FAIL' as const,
    researchEvidenceCompleteness: facts.researchComplete ? 'PASS' as const : 'PARTIAL' as const, productionReadiness: 'NOT_ESTABLISHED' as const };
  const outcome = (decision: ReleaseDecision, visualQuality: ReleaseGateDecision['visualQuality'], reasons: string[]) => ({ ...base, decision, visualQuality, mvpIntegrationReadiness: decision, reasons, ...(facts.policy ? { scope: facts.policy.scope } : {}) });
  if (!facts.integrityPassed) return outcome('NO_GO', 'PENDING_HUMAN_EVALUATION', ['Mandatory artifact integrity failed']);
  if (!facts.scoresComplete || !facts.locked) return outcome('PENDING_EVALUATION', 'PENDING_HUMAN_EVALUATION', ['Complete and lock two independent blinded submissions']);
  if (facts.confirmedCritical) return outcome('NO_GO', 'FAIL', ['Confirmed critical defect']);
  if (facts.pendingAdjudication) return outcome('PENDING_EVALUATION', 'PENDING_HUMAN_EVALUATION', ['Critical defect disagreement requires adjudication']);
  if (!facts.policyApproved || !facts.policy || !facts.qualityFailures) return outcome('PENDING_EVALUATION', 'PENDING_HUMAN_EVALUATION', ['Operator approval and approved threshold evaluation are required']);
  if (facts.qualityFailures.length) return outcome('NO_GO', 'FAIL', facts.qualityFailures);
  if (!facts.researchComplete && (!facts.policy.evidenceLimitationsAccepted || !facts.policy.conditions.length)) return outcome('NO_GO', 'PASS', ['Research limitations require explicit acceptance and bounded integration conditions']);
  if (!facts.researchComplete || facts.policy.conditions.length) return outcome('CONDITIONAL_GO', 'PASS', facts.policy.conditions);
  return outcome('GO', 'PASS', []);
}
