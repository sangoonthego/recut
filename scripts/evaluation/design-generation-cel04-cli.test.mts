import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { designDigest } from '../../ai/src/design-generation/contract';
import { sha256 } from '../../ai/src/local-foundation/context';
import { csv } from '../../ai/evaluation/design-generation-cel04/csv';
import { policyDigest, proposedPolicy } from '../../ai/evaluation/design-generation-cel04/release-gate';
import type { EvaluationRubric } from '../../ai/evaluation/design-generation-cel04/protocols';
import { campaignHeader, defectsHeader, imageHeader, p05CampaignFile, p05ImageFile, preferenceHeader, reviewers, type ReviewerAssignment, type ReviewerId, type ScoringTarget } from '../../ai/evaluation/design-generation-cel04/reviewer-package';
import { CAMPAIGN_LEVEL_METRICS, IMAGE_LEVEL_RUBRIC } from '../../ai/evaluation/design-generation-p05/evaluation-protocol';
import type { ComparisonPair, EvaluationCorpusManifest } from '../../ai/evaluation/design-generation-cel04/types';
import { main } from './design-generation-cel04-cli.mts';
import { historicalDefaults, jsonText, outputStore } from './design-generation-cel04-files.mts';

const metric = (id: string) => ({ id, name: id, scale: '1-5' as const, anchors: {} });
const rubrics: EvaluationRubric[] = [{ cohort: 'CEL02_CINEMATIC', revision: 'synthetic-c02.v1', image: ['AQ-01', 'AQ-03', 'AQ-05', 'PF-01', 'PF-02', 'PF-03', 'PF-04'].map(metric), campaign: [], antiEffectBiasRule: '', historical: {} },
  { cohort: 'CEL03_CAMPAIGN', revision: 'synthetic-c03.v1', image: [metric('IMG-01')], campaign: [metric('CMP-07')], antiEffectBiasRule: '', historical: {} }];

function createRun(directory: string) {
  const targets: ScoringTarget[] = [];
  const pairs: ComparisonPair[] = [];
  const context = { productId: 'FIXTURE', product: 'Fixture', theme: 'fixture', role: 'hero', restrictions: [] };
  const p05Ids = ['PAIR01', 'PAIR02'];
  const mapping = p05Ids.flatMap((pairId, index) => {
    const before = 'P05_COMPILER:' + pairId + '_CONDITION_A_V1';
    const after = 'P05_COMPILER:' + pairId + '_CONDITION_B_V2_1';
    pairs.push({ id: pairId, cohort: 'P05_COMPILER', group: index === 0 ? 'COMMON_CAPABILITY_COMPARISON' : 'EXTENDED_CAPABILITY_COMPARISON', before, after });
    return [before, after].map((id, option) => {
      const slotLabel = option ? 'OPTION_Y' : 'OPTION_X';
      const reviewItemId = 'REV_' + pairId + '_' + slotLabel;
      targets.push({ cohort: 'P05_COMPILER', kind: 'image', visibleId: reviewItemId, subjectId: id, membership: { cohort: 'P05_COMPILER', imageId: id, comparisonId: pairId, context } });
      return { reviewItemId, pairId, slotLabel, conditionId: option ? 'CONDITION_B_V2_1' : 'CONDITION_A_V1' };
    });
  });
  for (const [index, condition] of ['CONDITION_A_V1', 'CONDITION_B_V2_1'].entries()) targets.push({ cohort: 'P05_COMPILER', kind: 'campaign', visibleId: 'FIXTURE:SET_' + index, subjectId: 'FIXTURE:' + condition });
  for (const index of [1, 2, 3]) {
    const pairId = 'C2PAIR' + index;
    const before = pairId + ':a';
    const after = pairId + ':b';
    pairs.push({ id: pairId, cohort: 'CEL02_CINEMATIC', group: 'COMBINED_INTERVENTION', before, after });
    for (const id of [before, after]) targets.push({ cohort: 'CEL02_CINEMATIC', kind: 'image', visibleId: id, subjectId: id, membership: { cohort: 'CEL02_CINEMATIC', imageId: id, comparisonId: pairId, context } });
  }
  const membership = { imageId: 'I1', cohort: 'CEL03_CAMPAIGN' as const, campaignId: 'C3', context };
  targets.push({ cohort: 'CEL03_CAMPAIGN', kind: 'image', visibleId: 'I01', subjectId: 'I1', membership }, { cohort: 'CEL03_CAMPAIGN', kind: 'campaign', visibleId: 'C01', subjectId: 'C3' });
  for (const pair of pairs) targets.push({ cohort: pair.cohort, kind: 'preference', visibleId: pair.id, subjectId: pair.id });
  const manifest: EvaluationCorpusManifest = { version: 'cel04-corpus.v1', images: [], memberships: [membership], pairs, artifacts: [],
    campaigns: [{ id: 'C3', productId: 'FIXTURE', eligibleRoles: ['hero'], excludedRoles: [{ role: 'texture', reason: 'MISSING_TEXTURE' }], themeGuidance: 'Fixture' }] };
  const protocols = { rubrics };
  const manifestDigest = designDigest(manifest);
  const protocolDigest = designDigest(protocols);
  const assignments: ReviewerAssignment[] = reviewers.map(reviewerId => ({ version: 'cel04-reviewer.v1', reviewerId, manifestDigest, packageId: designDigest(reviewerId),
    rubricRevisions: { P05_COMPILER: 'synthetic-p05.v1', CEL02_CINEMATIC: rubrics[0].revision, CEL03_CAMPAIGN: rubrics[1].revision } }));
  const store = outputStore(resolve(directory, 'synthetic-evaluation'), historicalDefaults);
  const source = { 'restricted/mappings/corpus-manifest.json': manifest, 'protocols/protocol-set.json': protocols, 'restricted/mappings/targets.json': { targets }, 'restricted/mappings/p05.json': { images: mapping } };
  const files = Object.fromEntries(Object.entries(source).map(([file, data]) => {
    store.put(file, jsonText(data));
    return [file, sha256(jsonText(data))];
  }));
  const candidate = { ...proposedPolicy(manifestDigest, protocolDigest), evidenceLimitationsAccepted: true };
  const policy = { ...candidate, approval: { operator: 'Fixture operator', reference: 'Synthetic test only', approvedPolicyDigest: policyDigest(candidate) } };
  store.put('evaluation/prepared.json', jsonText({ version: 'cel04-prepared.v1', manifestDigest, protocolDigest, assignments, files, scope: policy.scope }));
  const policyPath = resolve(directory, 'policy.json');
  writeFileSync(policyPath, jsonText(policy));
  return { store, assignments, mapping, targets, policyPath };
}

function writeScores(run: ReturnType<typeof createRun>, directory: string, reviewerId: ReviewerId, overrides: { blank?: boolean; badDefect?: boolean; badIdentity?: boolean; supersedes?: string; informed?: boolean } = {}) {
  const assignment = run.assignments.find(row => row.reviewerId === reviewerId)!;
  const base = resolve(directory, reviewerId + '-' + String(overrides.supersedes ? 2 : 1));
  const files = {
    'submission.json': jsonText({ ...assignment, packageId: overrides.badIdentity ? 'a'.repeat(64) : assignment.packageId, revision: overrides.supersedes ? 2 : 1, supersedes: overrides.supersedes ?? null, exposure: overrides.informed ? 'INFORMED' : 'BLINDED', independent: true }),
    'image-scores.csv': csv([imageHeader, ...run.targets.filter(row => row.kind === 'image' && row.cohort !== 'P05_COMPILER').flatMap(row => rubrics.find(rubric => rubric.cohort === row.cohort)!.image.map(metric => [row.cohort, row.visibleId, metric.id, overrides.blank ? '' : row.subjectId.endsWith(':a') ? '4' : '5', '']))]),
    'campaign-scores.csv': csv([campaignHeader, ['CEL03_CAMPAIGN', 'C01', 'CMP-07', '4', '']]),
    'critical-defects.csv': csv([defectsHeader, ...overrides.badDefect ? [['CEL03_CAMPAIGN', 'I01', 'MADE_UP', 'MINOR', 'description', 'observation']] : []]),
    'pair-preferences.csv': csv([preferenceHeader, ...run.targets.filter(row => row.kind === 'preference').map(row => [row.cohort, row.visibleId, '', ''])]),
    [p05ImageFile(reviewerId)]: csv([['reviewItemId', 'pairId', 'slotLabel', 'evaluatorId', 'outputAvailability', ...IMAGE_LEVEL_RUBRIC.map(row => row.metricId), 'criticalFailures', 'notes'],
      ...run.mapping.map(row => [row.reviewItemId, row.pairId, row.slotLabel, reviewerId, 'READY_FOR_REVIEW', ...IMAGE_LEVEL_RUBRIC.map(metric => metric.metricId === 'user_restriction_adherence' ? 'N/A' : row.slotLabel === 'OPTION_X' ? '3' : '4'), '', ''])]),
    [p05CampaignFile(reviewerId)]: csv([['productId', 'campaignSetLabel', 'evaluatorId', ...CAMPAIGN_LEVEL_METRICS, 'notes'],
      ...[0, 1].map(index => ['FIXTURE', 'SET_' + index, reviewerId, ...CAMPAIGN_LEVEL_METRICS.map(() => '4'), ''])]),
  };
  for (const [file, bytes] of Object.entries(files)) {
    const path = resolve(base, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
  return base;
}

test('CEL04-CLI enforces score lifecycle, immutable revisions and post-lock release', async t => {
  const scratch = realpathSync(tmpdir());
  const directory = mkdtempSync(resolve(scratch, 'cel04-synthetic-'));
  t.after(() => {
    const path = realpathSync(directory);
    assert.match(relative(scratch, path), /^cel04-synthetic-[a-zA-Z0-9]+$/);
    rmSync(path, { recursive: true });
  });
  const run = createRun(directory);
  const cli = (command: string, extra: string[] = []) => main([command, '--output', run.store.root, ...extra]);
  const ingest = (reviewer: ReviewerId, options?: Parameters<typeof writeScores>[3]) => cli('import-scores', ['--reviewer', reviewer, '--input', writeScores(run, directory, reviewer, options), '--policy', run.policyPath]);
  assert.equal(JSON.parse((await cli('status')).output).evaluationStatus, 'AWAITING_REVIEWERS');
  await assert.rejects(cli('evaluate'), /locked independent/);
  await assert.rejects(cli('lock-scores'), /before locking/);
  await assert.rejects(ingest('reviewer-01', { blank: true }), /ordinal score/);
  await assert.rejects(ingest('reviewer-01', { badDefect: true }), /Invalid defect/);
  await assert.rejects(ingest('reviewer-01', { badIdentity: true }), /assignment mismatch/);
  const first = JSON.parse((await ingest('reviewer-01')).output);
  await assert.rejects(ingest('reviewer-01'), /Duplicate or invalid revision/);
  await assert.rejects(ingest('reviewer-01', { supersedes: 'b'.repeat(64) }), /Invalid supersession/);
  const revision = JSON.parse((await ingest('reviewer-01', { supersedes: first.submissionId })).output);
  assert.equal(revision.revision, 2);
  const original = run.store.read('restricted/original-submissions/' + first.submissionId + '/image-scores.csv');
  assert.deepEqual(original, readFileSync(resolve(directory, 'reviewer-01-1/image-scores.csv')));
  await ingest('reviewer-02');
  assert.equal(JSON.parse((await cli('status')).output).evaluationStatus, 'SCORES_COMPLETE');
  await assert.rejects(cli('evaluate'), /locked independent/);
  assert.equal((await cli('lock-scores')).exit, 0);
  await assert.rejects(ingest('reviewer-02'), /Scores are locked/);
  const result = JSON.parse((await cli('evaluate')).output);
  assert.equal(result.decision, 'CONDITIONAL_GO');
  assert.equal(result.productionReadiness, 'NOT_ESTABLISHED');
  assert.equal(JSON.parse((await cli('status')).output).evaluationStatus, 'EVALUATION_COMPLETE');
  assert.match((await cli('report')).output, /CONDITIONAL_GO/);
  const summaries = JSON.parse(run.store.read('evaluation/experiment-results.json').toString('utf8')).summary;
  assert.equal(summaries.p05[0].common.pairs[0].pairId, 'PAIR01');
  assert.equal(summaries.p05[0].extended.pairs[0].pairId, 'PAIR02');
  assert.equal(summaries.p05[0].acceptance, 'PASS');
  assert.equal(summaries.cel02.reviewers[0].pairs.length, 3);
  assert.equal(summaries.cel03.coverage[0].present, 1);
});

test('CEL04-CLI refuses repository output and any overlap with historical inputs', () => {
  assert.throws(() => outputStore(resolve('tmp-evaluation'), historicalDefaults), /protected path/);
  assert.throws(() => outputStore(resolve(historicalDefaults.p05Freeze, 'scratch'), historicalDefaults), /protected path/);
});
