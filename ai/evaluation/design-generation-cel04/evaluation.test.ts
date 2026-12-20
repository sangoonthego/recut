import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { designDigest } from '../../src/design-generation/contract';
import { sha256 } from '../../src/local-foundation/context';
import { auditCorpus, corpusInventoryFailures } from './corpus-audit';
import { campaignCoverage, median, ordinalAgreement } from './aggregation';
import { csv, parseCsv } from './csv';
import { imageDiagnostics, perceptualDistance, reviewerPng } from './image-diagnostics';
import { EvidenceReader, verifyOutput, verifyWire } from './integrity';
import { assessDefects, evaluationState, proposedPolicy, releaseGate } from './release-gate';
import { anonymousIds, verifyReviewerFiles } from './reviewer-package';
import { ordinalScore, type CriticalDefect, type ReviewerScoreSubmission } from './score-validation';
import { reconcileCampaignTelemetry } from './telemetry';
import type { EvaluationCorpusManifest, EvaluationImageRecord, ExperimentCohort } from './types';

const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#424242' } }).png().toBuffer();
const hash = 'a'.repeat(64);
const runtime = { profileId: 'fixture-profile', modelDigest: hash, workflowDigest: hash, workerEpoch: 'fixture-epoch' };
const { workerEpoch, ...profile } = runtime;
const frozen = { generationId: 'fixture-generation', slotId: 'hero', effectiveRole: 'hero' as const, specDigest: hash, prompt: 'Test image only',
  inference: { width: 1024, height: 1024, seed: 7, steps: 16, guidance: 1, sampler: 'euler', scheduler: 'simple' },
  references: [{ slot: 1, stageId: 'fixture-stage', sha256: hash, sizeBytes: png.length, mime: 'image/png' as const }] };
const unsigned = { ...frozen, ...profile, protocol: 'design-worker.v1' as const, attemptId: 'fixture-attempt', expectedWorkerEpoch: workerEpoch, deadlineAt: '2026-12-31T00:00:00Z' };
const wire = { ...unsigned, requestDigest: designDigest(unsigned) };
const output = { attemptId: wire.attemptId, workerEpoch, outputPath: 'fake.png', outputSha256: sha256(png), outputBytes: png.length };
const receipt = { protocol: wire.protocol, attemptId: wire.attemptId, remoteId: 'fixture-remote', specDigest: wire.specDigest,
  requestDigest: wire.requestDigest, workerEpoch, acceptedAt: '2026-12-31T00:00:00Z', receiptExpiresAt: '2027-01-01T00:00:00Z' };
const terminal = { state: 'SUCCEEDED', receipt, output: { id: 'fixture-image', mime: 'image/png', width: 1024, height: 1024,
  sha256: output.outputSha256, sizeBytes: output.outputBytes, downloadExpiresAt: '2027-01-01T00:00:00Z', inferenceMs: 100 } };

test('CEL04-E01 missing roots block readiness and account for all three cohorts', async () => {
  const audit = await auditCorpus({ read: () => { throw new Error('missing'); } });
  assert.equal(audit.ready, false);
  assert.equal(audit.manifest.images.length, 0);
  assert.deepEqual(audit.integrity.map(row => row.status), ['FAIL', 'FAIL', 'FAIL']);
});

test('CEL04-E01 tracks 33 generations, three reused comparators and separate P05 strata', () => {
  const make = (generationCohort: ExperimentCohort, number: number): EvaluationImageRecord[] => Array.from({ length: number }, (_, index) => {
    const imageId = generationCohort + ':' + index;
    return { imageId, generationCohort, attemptId: imageId, sha256: hash } as EvaluationImageRecord;
  });
  const p05 = make('P05_COMPILER', 18);
  const cel02 = make('CEL02_CINEMATIC', 3);
  const cel03 = make('CEL03_CAMPAIGN', 12);
  const pairs = [...p05.filter((_, index) => index % 2 === 0).map((image, index) => ({ id: 'p' + index, cohort: 'P05_COMPILER' as const,
    group: index < 6 ? 'COMMON_CAPABILITY_COMPARISON' as const : 'EXTENDED_CAPABILITY_COMPARISON' as const, before: image.imageId, after: p05[index * 2 + 1].imageId })),
  ...cel02.map((image, index) => ({ id: 'c' + index, cohort: 'CEL02_CINEMATIC' as const, group: 'COMBINED_INTERVENTION' as const, before: p05[index].imageId, after: image.imageId }))];
  const context = { productId: 'fixture', product: 'Fixture', role: 'hero', restrictions: [], theme: 'fixture' };
  const memberships = [...pairs.flatMap(pair => [pair.before, pair.after].map(imageId => ({ imageId, cohort: pair.cohort, comparisonId: pair.id, context }))), ...cel03.map(image => ({ imageId: image.imageId, cohort: image.generationCohort, context }))];
  const campaigns = ['one', 'two', 'three'].map(id => ({ id, productId: id, eligibleRoles: [], excludedRoles: [], themeGuidance: '' }));
  const manifest: EvaluationCorpusManifest = { version: 'cel04-corpus.v1', images: [...p05, ...cel02, ...cel03], pairs, memberships, campaigns, artifacts: [] };
  assert.deepEqual(corpusInventoryFailures(manifest), []);
  assert.ok(corpusInventoryFailures({ ...manifest, images: [...manifest.images, p05[0]] }).includes('Expected 33 distinct generation identities'));
  const missingLink = { ...manifest, memberships: memberships.filter(row => !(row.cohort === 'CEL02_CINEMATIC' && row.imageId === p05[0].imageId)) };
  assert.ok(corpusInventoryFailures(missingLink).includes('Invalid historical reuse or missing image membership'));
});

test('CEL04-E01 verifies checksums and detects missing, mutated and length-mismatched artifacts', () => {
  const reader = new EvidenceReader({ read: (_root, file) => file === 'inventory' ? Buffer.from(sha256(png) + '  image.png\n') : png });
  assert.equal(reader.checksums('closure', 'inventory').size, 1);
  assert.throws(() => reader.bytes('closure', 'image.png', hash), /SHA-256 mismatch/);
  assert.throws(() => reader.bytes('closure', 'image.png', { sha256: sha256(png), sizeBytes: 1 }), /Byte length mismatch/);
  const missing = new EvidenceReader({ read: () => { throw new Error('missing'); } });
  assert.throws(() => missing.bytes('p05Run', 'terminal.receipt.json'), /Cannot read/);
});

test('CEL04-E01 rejects request and terminal receipt substitutions', async () => {
  assert.equal(verifyWire(wire, frozen, runtime, output, wire.requestDigest).attemptId, wire.attemptId);
  assert.throws(() => verifyWire(wire, frozen, runtime, { ...output, attemptId: 'substitute' }, wire.requestDigest), /attempt identity/);
  assert.throws(() => verifyWire(wire, { ...frozen, prompt: 'Other prompt' }, runtime, output, wire.requestDigest), /Frozen request prompt/);
  const reader = new EvidenceReader({ read: () => png });
  await assert.rejects(verifyOutput(reader, 'closure', 'CEL02_CINEMATIC', 'fixture', output, wire, undefined, 'test'), /DESIGN_SCHEMA_INVALID/);
  await assert.rejects(verifyOutput(reader, 'closure', 'CEL02_CINEMATIC', 'fixture', output, wire, { ...terminal, receipt: { ...receipt, requestDigest: 'b'.repeat(64) } }, 'test'), /Terminal receipt requestDigest/);
});

test('CEL04-E02 decodes full PNGs, detects uniformity and rejects incorrect raster bytes', async () => {
  const expected = { imageId: 'fixture', width: 4, height: 4 };
  const record = await imageDiagnostics(png, expected);
  assert.equal(record.format, 'png');
  assert.equal(record.meanLuminance, 66);
  assert.equal(record.nearUniform, true);
  assert.equal(perceptualDistance(record.dHash64, '0000000000000001'), 1);
  await assert.rejects(imageDiagnostics(Buffer.from('no PNG'), expected), /signature/);
  await assert.rejects(imageDiagnostics(png, { ...expected, height: 5 }), /dimensions/);
  await assert.rejects(imageDiagnostics(png.subarray(0, 42), expected));
});

test('CEL04-E03 deterministic assignments are unique and input-order independent', () => {
  assert.deepEqual(anonymousIds(['a', 'b', 'c'], 'I'), anonymousIds(['c', 'b', 'a'], 'I'));
  assert.equal(new Set(anonymousIds(['a', 'b', 'c'], 'I').values()).size, 3);
  assert.throws(() => anonymousIds(['a', 'a'], 'I'), /Unique/);
});

test('CEL04-E03 verifies re-encoded reviewer PNGs and blocks provenance/method leakage', async () => {
  const packaged = await reviewerPng(png);
  await verifyReviewerFiles(new Map([['images/I01.png', packaged], ['credit.md', Buffer.from('[Source](https://example.org/)')]]), 'reviewer-01');
  await assert.rejects(verifyReviewerFiles(new Map([['blind-mapping.json', Buffer.from('{}')]]), 'reviewer-01'), /filename/);
  await assert.rejects(verifyReviewerFiles(new Map([['score.csv', Buffer.from('CONDITION_B_V2_1')]]), 'reviewer-01'), /content/);
  await assert.rejects(verifyReviewerFiles(new Map([['reviewer-02/score.csv', Buffer.from('')]]), 'reviewer-01'), /filename/);
  assert.equal(sha256(png), output.outputSha256);
});

test('CEL04-E04 handles multiline CSV notes and rejects malformed quotes', () => {
  const rows = [['score', 'notes'], ['', 'detail, with "quotes"\nnext line']];
  assert.deepEqual(parseCsv(csv(rows)), rows);
  assert.throws(() => parseCsv('"value"oops'), /Malformed/);
  assert.throws(() => parseCsv('"value'), /Unclosed/);
});

for (const value of ['', '0', '6', '4.0', '3.5', 'N/A', 'NOT_APPLICABLE']) {
  test('CEL04-E04 rejects unsupported ordinal score ' + JSON.stringify(value), () => assert.throws(() => ordinalScore(value)));
}

test('CEL04-E04 preserves permitted N/A and requires integral score values', () => {
  assert.equal(ordinalScore('N/A', true), 'NOT_APPLICABLE');
  assert.equal(ordinalScore('5'), 5);
});

test('CEL04-E04 reviewer agreement reports ordinal, binary, NA and missing pairs', () => {
  const measured = ordinalAgreement([1, 2, 3, 'PASS', 'NOT_APPLICABLE', undefined], [1, 3, 4, 'FAIL', 2, 3]);
  assert.equal(measured.ordinalPairs, 3);
  assert.equal(measured.exact, 1 / 3);
  assert.equal(measured.withinOne, 1);
  assert.equal(measured.quadraticWeightedKappa, 0.75);
  assert.equal(measured.binaryExact, 0);
  assert.equal(measured.notApplicable, 1);
  assert.equal(measured.unpaired, 1);
  assert.equal(median([4, 1]), 2.5);
  assert.equal(median([]), null);
});

test('CEL04-E04 undefined ordinal agreement stays undefined for small and constant samples', () => {
  assert.equal(ordinalAgreement([3], [3]).undefinedReason, 'INSUFFICIENT_ORDINAL_PAIRS');
  const constant = ordinalAgreement([3, 3], [3, 3]);
  assert.equal(constant.exact, 1);
  assert.equal(constant.quadraticWeightedKappa, null);
  assert.equal(constant.undefinedReason, 'CONSTANT_RATER_DISTRIBUTION');
});

const defect = { cohort: 'CEL03_CAMPAIGN', imageId: 'fixture-image', visibleId: 'I01', code: 'WRONG_PRODUCT', severity: 'CRITICAL', reviewerId: 'reviewer-01',
  description: 'Wrong packaging', supportingObservation: 'Different primary container', adjudicationStatus: 'UNADJUDICATED' } satisfies CriticalDefect;
const review = (id: 'reviewer-01' | 'reviewer-02', defects: CriticalDefect[] = [], exposure: 'BLINDED' | 'INFORMED' = 'BLINDED') => ({ declaration: { reviewerId: id, independent: true, exposure }, defects }) as ReviewerScoreSubmission;

test('CEL04-E05 tracks critical disagreement, adjudication and independently agreed defects', () => {
  const submissions = [review('reviewer-01', [defect]), review('reviewer-02')];
  const pending = assessDefects(submissions).pending;
  assert.equal(pending.length, 1);
  const adjudication = { version: 'cel04-adjudication.v1' as const, lockDigest: hash, adjudicator: 'Fixture', decisions: [{ defectId: pending[0].id, outcome: 'CONFIRMED' as const, reason: 'Visible identity discrepancy' }] };
  assert.equal(assessDefects(submissions, adjudication).confirmed.length, 1);
  assert.equal(assessDefects(submissions, { ...adjudication, decisions: [{ ...adjudication.decisions[0], outcome: 'DISMISSED' }] }).confirmed.length, 0);
  assert.equal(assessDefects([submissions[0], review('reviewer-02', [{ ...defect, reviewerId: 'reviewer-02' }])]).confirmed.length, 1);
  assert.throws(() => assessDefects(submissions, { ...adjudication, decisions: [...adjudication.decisions, ...adjudication.decisions] }), /duplicate/);
});

const policy = proposedPolicy(hash, hash);
const facts = { integrityPassed: true, researchComplete: true, scoresComplete: true, locked: true, pendingAdjudication: false, confirmedCritical: false,
  policyApproved: true, policy: { ...policy, conditions: [] }, qualityFailures: [] };
for (const [name, override, expected] of [
  ['approved complete evaluation', {}, 'GO'],
  ['bounded research evidence', { researchComplete: false, policy: { ...policy, evidenceLimitationsAccepted: true } }, 'CONDITIONAL_GO'],
  ['integrity failure', { integrityPassed: false }, 'NO_GO'],
  ['critical defect', { confirmedCritical: true }, 'NO_GO'],
  ['failed threshold', { qualityFailures: ['failed product threshold'] }, 'NO_GO'],
  ['missing scores', { scoresComplete: false }, 'PENDING_EVALUATION'],
  ['unlocked scores', { locked: false }, 'PENDING_EVALUATION'],
  ['adjudication pending', { pendingAdjudication: true }, 'PENDING_EVALUATION'],
  ['unapproved policy', { policyApproved: false }, 'PENDING_EVALUATION'],
] as const) {
  test('CEL04-E05 release state for ' + name, () => {
    const result = releaseGate({ ...facts, ...override, qualityFailures: 'qualityFailures' in override ? [...override.qualityFailures] : [] });
    assert.equal(result.decision, expected);
    assert.equal(result.productionReadiness, 'NOT_ESTABLISHED');
  });
}

test('CEL04-E05 issuance alone remains awaiting independent reviewers', () => {
  const state = { verified: true, prepared: true, issued: true, submissions: [], locked: false, finalized: false };
  assert.equal(evaluationState(state), 'AWAITING_REVIEWERS');
  assert.equal(evaluationState({ ...state, submissions: [review('reviewer-01')] }), 'SCORES_PARTIAL');
  assert.equal(evaluationState({ ...state, submissions: [review('reviewer-01'), review('reviewer-02', [], 'INFORMED')] }), 'SCORES_PARTIAL');
  assert.equal(evaluationState({ ...state, submissions: [review('reviewer-01'), review('reviewer-02')] }), 'SCORES_COMPLETE');
});

test('CEL04-E05 counts eligible-role coverage without penalizing unsupported texture', () => {
  const eligibleRoles = ['hero', 'lifestyle', 'artistic', 'packaging'];
  const manifest = { campaigns: [{ id: 'fixture', eligibleRoles, excludedRoles: [{ role: 'texture', reason: 'MISSING_TEXTURE' }] }],
    memberships: eligibleRoles.map(role => ({ campaignId: 'fixture', context: { role } })) } as EvaluationCorpusManifest;
  assert.deepEqual(campaignCoverage(manifest)[0], { campaignId: 'fixture', eligible: 4, present: 4, missing: [], excluded: [{ role: 'texture', reason: 'MISSING_TEXTURE' }], fallbacks: [], fiveRoleCoverage: 4 });
  manifest.campaigns[0].acknowledgedFallbackRoles = ['packaging'];
  manifest.memberships[3].context = { ...manifest.memberships[3].context, role: 'alternate-hero', requestedRole: 'packaging' };
  assert.equal(campaignCoverage(manifest)[0].present, 4);
  assert.equal(campaignCoverage(manifest)[0].fiveRoleCoverage, 3);
});

test('CEL04-E06 reconciles campaign and experiment wall times while preserving missing measurements', () => {
  const started = '2026-12-19T10:00:00Z';
  const later = '2026-12-19T10:00:04Z';
  const result = reconcileCampaignTelemetry({ experimentStartedAt: started, completedAt: later,
    experimentTotals: { totalWallClockSec: 4, sumPerRequestEndToEndSec: 3, meanEndToEndSec: 3, sumMeasuredInferenceSec: 0, measuredInferenceSlotCount: 0, recoveryTimeSec: 0.2 },
    campaigns: [{ campaignId: 'c', totalMeasuredInferenceSec: 0, meanEndToEndSec: 3, campaignWallClockSec: 3 }],
    slots: [{ candidateId: 'a', campaignId: 'c', endToEndSec: 3, inferenceSec: 'NOT_MEASURED', recoveryEvents: 1 }] },
  [{ candidateId: 'a', campaignId: 'c', createdAt: started, completedAt: later }], [2000]);
  assert.equal(result.totals.totalWallClockSec, 4);
  assert.equal(result.discrepancies[0].field, 'c.campaignWallClockSec');
  assert.equal(result.perRequest[0].inferenceSec, 'NOT_MEASURED');
  assert.equal(result.perRequest[0].receiptWorkerInferenceMs, 2000);
  assert.deepEqual(result.recoveredSlots, ['a']);
});
