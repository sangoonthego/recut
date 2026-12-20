import { readFileSync, readdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { designDigest } from '../../ai/src/design-generation/contract';
import { sha256 } from '../../ai/src/local-foundation/context';
import { agreementReport, campaignCoverage, summarizeExperiments } from '../../ai/evaluation/design-generation-cel04/aggregation';
import { historicalObservations, type CorpusAudit } from '../../ai/evaluation/design-generation-cel04/corpus-audit';
import { requireEvidence, same } from '../../ai/evaluation/design-generation-cel04/integrity';
import type { BlindMappingRecord } from '../../ai/evaluation/design-generation-p05/evaluation-protocol';
import { p05Protocol, type EvaluationRubric } from '../../ai/evaluation/design-generation-cel04/protocols';
import { approvedPolicy, assessDefects, completeIndependentScores, evaluationState, policyDigest, proposedPolicy, releaseGate, thresholdFailures, type Adjudication, type ReleasePolicy } from '../../ai/evaluation/design-generation-cel04/release-gate';
import { implementationReport, type ImplementationEvidence } from '../../ai/evaluation/design-generation-cel04/report';
import { assignmentSeed, preparePackages, reviewers, type ReviewerAssignment, type ReviewerId, type ScoringTarget } from '../../ai/evaluation/design-generation-cel04/reviewer-package';
import { submissionFiles, validateSubmission, type ReviewerScoreSubmission } from '../../ai/evaluation/design-generation-cel04/score-validation';
import type { ArtifactReader, EvaluationCorpusManifest } from '../../ai/evaluation/design-generation-cel04/types';
import { jsonText, type outputStore } from './design-generation-cel04-files.mts';

type Store = ReturnType<typeof outputStore>;
const commitFile = 'evaluation/prepared.json';
const lockFile = 'evaluation/scores-lock.json';
const finalFile = 'evaluation/release-decision.json';
const policyFile = 'restricted/approved-policy.json';
const manifestFile = 'restricted/mappings/corpus-manifest.json';
const targetsFile = 'restricted/mappings/targets.json';
const p05File = 'restricted/mappings/p05.json';
const protocolsFile = 'protocols/protocol-set.json';
const ledgerDirectory = 'restricted/validated-submissions';
const reportFile = 'reports/CEL-04-IMPLEMENTATION-REPORT.md';

interface Prepared {
  version: 'cel04-prepared.v1';
  manifestDigest: string;
  protocolDigest: string;
  files: Record<string, string>;
  assignments: ReviewerAssignment[];
  scope: ReleasePolicy['scope'];
}
interface ScoreLock {
  version: 'cel04-lock.v1';
  manifestDigest: string;
  approvedPolicyDigest: string;
  submissions: string[];
  lockDigest: string;
}

const readJson = <T,>(store: Store, file: string) => JSON.parse(store.read(file).toString('utf8')) as T;
const putJson = (store: Store, file: string, value: unknown) => store.put(file, jsonText(value));

export async function prepareRun(store: Store, audit: CorpusAudit, port: ArtifactReader, evidence?: ImplementationEvidence) {
  requireEvidence(audit.ready && audit.p05 && audit.cel03, 'Mandatory corpus integrity failed');
  const { packages, rubrics } = await preparePackages(audit, port);
  const protocols = { p05: p05Protocol, p05Approval: audit.p05.approval, rubrics };
  const protocolDigest = designDigest(protocols);
  const policy = proposedPolicy(audit.manifestDigest, protocolDigest);
  policy.scope.products = [...new Set(audit.cel03.memberships.map(row => row.context.product))];
  policy.scope.themes = [...new Set(audit.cel03.memberships.map(row => row.context.theme))];
  policy.scope.treatments = audit.cel03.treatmentFamilies;
  policy.scope.eligibleRoles = [...new Set(audit.cel03.memberships.map(row => row.context.role))];
  return store.mutate(() => {
    const files = new Map<string, Buffer | string>();
    const json = (file: string, value: unknown) => files.set(file, jsonText(value));
    json('corpus/manifest.json', { version: audit.manifest.version, manifestDigest: audit.manifestDigest, expectedUniqueImages: 33,
      counts: { p05: audit.p05!.assets.length, cel02: audit.cel02!.assets.length, cel03: audit.cel03!.assets.length, historicalComparisonReuse: audit.cel02!.pairs.length },
      campaignCoverage: campaignCoverage(audit.manifest), treatments: audit.cel03!.treatmentFamilies, effectModes: audit.cel03!.effectModes });
    json('corpus/integrity-report.json', { status: 'PASS', cohorts: audit.integrity, p05Requests: audit.p05!.dryRun.validatedRequestCount, p05RequestInventoryDigest: audit.p05!.requestInventoryDigest, artifactCount: audit.manifest.artifacts.length });
    json('corpus/image-diagnostics.json', audit.diagnostics);
    json('corpus/telemetry.json', audit.telemetry);
    json('restricted/historical-observations.json', historicalObservations);
    json(manifestFile, audit.manifest);
    json(targetsFile, { seed: assignmentSeed, targets: packages[0].targets });
    json(p05File, { images: audit.p05!.mapping, campaigns: audit.p05!.campaigns });
    json(protocolsFile, protocols);
    json('protocols/p05-protocol-reference.json', { ...p05Protocol, operatorApproval: audit.p05!.approval });
    json('protocols/cel02-rubric.json', rubrics[0]);
    json('protocols/cel03-rubric.json', rubrics[1]);
    json('protocols/release-policy.json', policy);
    for (const pack of packages) {
      for (const [file, bytes] of pack.files) files.set('reviewers/' + pack.assignment.reviewerId + '/' + file, bytes);
      json('restricted/mappings/' + pack.assignment.reviewerId + '-template-checksums.json', pack.templateHashes);
    }
    json('evaluation/status.json', { evaluationStatus: 'AWAITING_REVIEWERS', reviewers: reviewers.length, validHumanSubmissions: 0, scoresLocked: false });
    if (evidence) json('reports/implementation-verification.json', evidence);
    files.set(reportFile, implementationReport(audit, store.root, policy, evidence));
    const inventory = Object.fromEntries([...files].map(([file, bytes]) => [file, sha256(bytes)]));
    const commit: Prepared = { version: 'cel04-prepared.v1', manifestDigest: audit.manifestDigest, protocolDigest, files: inventory, assignments: packages.map(pack => pack.assignment), scope: policy.scope };
    if (store.exists(commitFile)) same(readJson(store, commitFile), commit, 'Preparation differs from the existing immutable run');
    for (const [file, bytes] of files) store.put(file, bytes);
    store.put('checksums.sha256', [...Object.entries(inventory), [commitFile, sha256(jsonText(commit))]].sort(([left], [right]) => left.localeCompare(right)).map(([file, hash]) => hash + '  ' + file).join('\n') + '\n');
    putJson(store, commitFile, commit);
    return { ...runStatus(store), output: store.root, packages: packages.map(pack => ({ reviewerId: pack.assignment.reviewerId, files: pack.files.size })), protocolDigest };
  });
}

function loadPrepared(store: Store) {
  const prepared = readJson<Prepared>(store, commitFile);
  same(prepared.version, 'cel04-prepared.v1', 'Unsupported preparation version');
  for (const [file, hash] of Object.entries(prepared.files)) same(sha256(store.read(file)), hash, 'Evaluation artifact integrity failed: ' + file);
  const manifest = readJson<EvaluationCorpusManifest>(store, manifestFile);
  same(designDigest(manifest), prepared.manifestDigest, 'Prepared corpus digest');
  const protocol = readJson<{ rubrics: EvaluationRubric[] }>(store, protocolsFile);
  same(designDigest(protocol), prepared.protocolDigest, 'Prepared protocol digest');
  same(prepared.assignments.map(row => row.reviewerId), reviewers, 'Prepared reviewer inventory');
  return { prepared, manifest, rubrics: protocol.rubrics, targets: readJson<{ targets: ScoringTarget[] }>(store, targetsFile).targets };
}

function ledger(store: Store, run: ReturnType<typeof loadPrepared>) {
  const latest = new Map<ReviewerId, ReviewerScoreSubmission>();
  for (const name of store.names(ledgerDirectory)) {
    if (name.startsWith('.cel04-') && name.endsWith('.tmp')) continue;
    requireEvidence(/^reviewer-0[12]-r\d{4}\.json$/.test(name), 'Unexpected validated submission record: ' + name);
    const record = readJson<ReviewerScoreSubmission>(store, ledgerDirectory + '/' + name);
    const id = record.declaration.reviewerId;
    same(name, revisionFile(record), 'Submission file identity');
    const originals = new Map(submissionFiles(id).map(file => [file, store.read('restricted/original-submissions/' + record.submissionId + '/' + file)]));
    const assignment = run.prepared.assignments.find(row => row.reviewerId === id);
    requireEvidence(assignment, 'Reviewer assignment missing in prepared run');
    const checked = validateSubmission(originals, assignment, run.targets, run.rubrics, latest.get(id));
    same(checked, record, 'Validated submission does not match immutable originals');
    latest.set(id, checked);
  }
  return [...latest.values()];
}

function revisionFile(record: ReviewerScoreSubmission) {
  return record.declaration.reviewerId + '-r' + String(record.declaration.revision).padStart(4, '0') + '.json';
}

function readLock(store: Store, run: ReturnType<typeof loadPrepared>, active: ReviewerScoreSubmission[]): ScoreLock {
  const lock = readJson<ScoreLock>(store, lockFile);
  const { lockDigest, ...unsigned } = lock;
  same(lockDigest, designDigest(unsigned), 'Score lock changed');
  same(lock.manifestDigest, run.prepared.manifestDigest, 'Lock corpus mismatch');
  same(lock.submissions, active.map(row => row.submissionId), 'Score lock submission mismatch');
  return lock;
}

export function runStatus(store: Store) {
  if (!store.exists(commitFile)) return { evaluationStatus: 'CORPUS_UNVERIFIED', validHumanSubmissions: 0, scoresLocked: false, releaseDecision: 'PENDING_EVALUATION' };
  const run = loadPrepared(store);
  const active = ledger(store, run);
  const locked = store.exists(lockFile);
  const lock = locked ? readLock(store, run, active) : undefined;
  const final = store.exists(finalFile) ? readJson<{ decision: string; lockDigest: string; resultsSha256: string; agreementSha256: string }>(store, finalFile) : null;
  if (final) {
    same(final.lockDigest, lock?.lockDigest, 'Release decision requires its original score lock');
    same(final.resultsSha256, sha256(store.read('evaluation/experiment-results.json')), 'Experiment results digest');
    same(final.agreementSha256, sha256(store.read('evaluation/agreement-report.json')), 'Agreement report digest');
  }
  return { evaluationStatus: evaluationState({ verified: true, prepared: true, issued: true, submissions: active, locked, finalized: !!final }), validHumanSubmissions: active.length,
    independentBlindedSubmissions: active.filter(row => row.declaration.independent && row.declaration.exposure === 'BLINDED').length,
    scoresLocked: locked, blindedEvaluationComplete: !!final, releaseDecision: final?.decision ?? 'PENDING_EVALUATION', manifestDigest: run.prepared.manifestDigest };
}

export function importScores(store: Store, reviewer: ReviewerId, directory: string, policy: ReleasePolicy) {
  return store.mutate(() => {
    requireEvidence(!store.exists(lockFile), 'Scores are locked for this run');
    const run = loadPrepared(store);
    requireEvidence(approvedPolicy(policy, run.prepared.manifestDigest, run.prepared.protocolDigest), 'Operator approval bound to this corpus and protocol is required');
    for (const key of ['products', 'themes', 'treatments', 'eligibleRoles'] as const) requireEvidence(policy.scope[key].every(value => run.prepared.scope[key].includes(value)), 'Policy scope exceeds verified ' + key);
    const active = ledger(store, run);
    if (store.exists(policyFile)) same(policy, readJson(store, policyFile), 'Approved policy is immutable after first import');
    const files = submissionFiles(reviewer);
    const diskFiles = readdirSync(directory, { withFileTypes: true, recursive: true });
    requireEvidence(diskFiles.every(item => item.isDirectory() || item.isFile()), 'Unexpected submission path type');
    same(diskFiles.filter(item => item.isFile()).map(item => relative(directory, resolve(item.parentPath, item.name)).replaceAll('\\', '/')).sort(), [...files].sort(), 'Unexpected or missing original submission files');
    const input = new Map(files.map(file => [file, readFileSync(resolve(directory, file))]));
    const assignment = run.prepared.assignments.find(row => row.reviewerId === reviewer);
    requireEvidence(assignment, 'Reviewer is not assigned');
    const validated = validateSubmission(input, assignment, run.targets, run.rubrics, active.find(row => row.declaration.reviewerId === reviewer));
    putJson(store, policyFile, policy);
    for (const [file, bytes] of input) store.put('restricted/original-submissions/' + validated.submissionId + '/' + file, bytes);
    putJson(store, ledgerDirectory + '/' + revisionFile(validated), validated);
    return { reviewerId: reviewer, submissionId: validated.submissionId, revision: validated.declaration.revision, exposure: validated.declaration.exposure, independent: validated.declaration.independent };
  });
}

export function lockScores(store: Store) {
  return store.mutate(() => {
    const run = loadPrepared(store);
    const active = ledger(store, run);
    requireEvidence(completeIndependentScores(active), 'Complete independent blinded submissions from both assigned reviewers are required before locking');
    const policy = readJson<ReleasePolicy>(store, policyFile);
    requireEvidence(approvedPolicy(policy, run.prepared.manifestDigest, run.prepared.protocolDigest), 'Cannot lock without approved policy');
    const unsigned = { version: 'cel04-lock.v1' as const, manifestDigest: run.prepared.manifestDigest, approvedPolicyDigest: policyDigest(policy), submissions: active.map(row => row.submissionId) };
    const lock = { ...unsigned, lockDigest: designDigest(unsigned) };
    putJson(store, lockFile, lock);
    return lock;
  });
}

export function evaluateRun(store: Store, adjudication?: Adjudication) {
  return store.mutate(() => {
    const run = loadPrepared(store);
    const active = ledger(store, run);
    requireEvidence(store.exists(lockFile) && completeIndependentScores(active), 'Evaluation and unblinding require complete locked independent submissions');
    const lock = readLock(store, run, active);
    if (adjudication) same(adjudication.lockDigest, lock.lockDigest, 'Adjudication does not match locked submissions');
    const defects = assessDefects(active, adjudication);
    if (defects.pending.length) return { evaluationStatus: 'SCORES_LOCKED', releaseDecision: 'PENDING_EVALUATION', lockDigest: lock.lockDigest,
      adjudicationTemplate: { version: 'cel04-adjudication.v1', lockDigest: lock.lockDigest, adjudicator: '', decisions: defects.tracked.filter(row => row.disagreement).map(row => ({ defectId: row.id, outcome: row.adjudication?.outcome ?? '', reason: row.adjudication?.reason ?? '' })) }, disagreements: defects.pending };
    const policy = readJson<ReleasePolicy>(store, policyFile);
    same(policyDigest(policy), lock.approvedPolicyDigest, 'Locked release policy changed');
    requireEvidence(approvedPolicy(policy, run.prepared.manifestDigest, run.prepared.protocolDigest), 'Approved policy required for final release evaluation');
    const p05 = readJson<{ images: BlindMappingRecord[] }>(store, p05File);
    const summary = summarizeExperiments(run.manifest, active, p05.images, defects.confirmed.flatMap(row => row.observations.filter(item => item.severity === 'CRITICAL')));
    const agreement = agreementReport(active[0], active[1]);
    const decision = releaseGate({ integrityPassed: true, researchComplete: false, scoresComplete: true, locked: true, pendingAdjudication: false,
      confirmedCritical: defects.confirmed.length > 0, policyApproved: true, policy, qualityFailures: thresholdFailures(summary, active, policy) });
    if (adjudication) putJson(store, 'restricted/adjudication.json', adjudication);
    const agreementBytes = jsonText({ lockDigest: lock.lockDigest, agreement, criticalDefects: defects.tracked });
    const resultsBytes = jsonText({ lockDigest: lock.lockDigest, summary });
    store.put('evaluation/agreement-report.json', agreementBytes);
    store.put('evaluation/experiment-results.json', resultsBytes);
    const qualityReport = [
      '# CEL-04 quality evaluation', '', 'Decision — ' + decision.decision, '', 'Visual quality — ' + decision.visualQuality, '',
      'Production readiness — ' + decision.productionReadiness, '', ...decision.reasons.map(reason => '- ' + reason), '',
      'Evaluation uses two locked independent blinded submissions. P05 common and extended comparisons keep the frozen acceptance criteria and are reported separately. CEL-02 findings describe the combined intervention. CEL-03 image and campaign rubric distributions, approved fallbacks and direct product coverage are reported by experiment. Reviewer agreement is descriptive given the small corpus.', '',
      'The decision is scoped to the products, themes, treatments, conditioning and roles in the approved policy. Actual remote workflow graphs remain unavailable.', '',
      'Corpus digest · `' + lock.manifestDigest + '`', '', 'Score lock digest · `' + lock.lockDigest + '`', '',
      '[Experiment results](../evaluation/experiment-results.json) · [Reviewer agreement and defect adjudication](../evaluation/agreement-report.json)', '',
    ].join('\n');
    store.put('reports/CEL-04-QUALITY-REPORT.md', qualityReport);
    putJson(store, finalFile, { ...decision, lockDigest: lock.lockDigest, reportSha256: sha256(qualityReport), resultsSha256: sha256(resultsBytes), agreementSha256: sha256(agreementBytes) });
    return decision;
  });
}

export function runReport(store: Store): string {
  const status = runStatus(store);
  if (!store.exists(commitFile)) return jsonText(status);
  if (status.evaluationStatus === 'EVALUATION_COMPLETE') {
    const report = store.read('reports/CEL-04-QUALITY-REPORT.md');
    same(sha256(report), readJson<{ reportSha256: string }>(store, finalFile).reportSha256, 'Quality report digest');
    return report.toString('utf8');
  }
  return '# CEL-04 current readiness\n\n```json\n' + jsonText(status) + '```\n\n' + store.read(reportFile).toString('utf8');
}
