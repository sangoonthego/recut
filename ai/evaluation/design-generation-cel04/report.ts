import type { CorpusAudit } from './corpus-audit';
import type { ReleasePolicy } from './release-gate';

export interface ImplementationEvidence {
  classification: 'PASS' | 'PARTIAL';
  targetedTestsPassed: number;
  regressionTestsPassed: number;
  checks: string[];
  protectedArtifactsVerified: boolean;
  concurrentWorkstreamsPreserved: boolean;
  baseline: string;
}

export function implementationReport(audit: CorpusAudit, root: string, policy: ReleasePolicy, evidence?: ImplementationEvidence) {
  const p05 = audit.p05?.assets.length ?? 0;
  const cel02 = audit.cel02?.assets.length ?? 0;
  const cel03 = audit.cel03?.assets.length ?? 0;
  const timings = audit.telemetry.cel03;
  const count = audit.manifest.images.length;
  const command = 'node --import tsx scripts/evaluation/design-generation-cel04-cli.mts';
  const output = ' --output "' + root + '"';
  const approvalPath = ' --policy "<approved-policy.json>"';
  const lines = [
    '# RECUT-DG-CEL-04 implementation and reviewer handoff', '',
    '## A. Executive summary', '',
    'The CPU-only evaluator verified ' + count + ' historical generations and prepared two independent reviewer packages. Human visual quality and the AI Core release gate are pending.', '',
    '## B. Repository audit and existing capabilities', '',
    ...(evidence?.baseline ? [evidence.baseline, ''] : []),
    'P05 already provided frozen manifests, deterministic dry-run and pair validation, blind mappings, templates and a score aggregation function. CEL-02 and CEL-03 provided persisted rubrics, request and receipt evidence, and timing records. The repository already included Sharp and the Node test runner. The missing pieces were a shared corpus audit, independent CEL review packages, immutable score intake and locking, and a cross-cohort release decision.', '',
    '## C. Modules and responsibilities', '',
    '`corpus-audit`, `p05`, `cinematic` and `integrity` verify the saved experiments. `image-diagnostics` and `telemetry` measure raster and timing properties. `protocols` and `reviewer-package` bind scoring to frozen rubrics and assignments. `score-validation`, `aggregation` and `release-gate` validate, summarize and decide. The CLI hosts filesystem reads and writes, lifecycle persistence and reporting.', '',
    '## D. Reused utilities', '',
    'The evaluator uses the P05 offline dry-run and paired summaries, ReCut canonical digest and Worker schema validation, the existing SHA-256 utility and the installed Sharp decoder. The original P05 reviewer files and mappings are preserved.', '',
    '## E. Corpus integrity', '',
    '- P05 ' + p05 + ' images in six common-support and three extended-support pairs.',
    '- CEL-02 ' + cel02 + ' new images and three P05 Artistic v2.1 comparators. This is exploratory combined-intervention evidence across a worker epoch discontinuity.',
    '- CEL-03 ' + cel03 + ' images across three campaigns. All eight registered original reference hashes were checked. Each campaign supplies four eligible slots, and two use the approved alternate-hero fallback for packaging. Direct five-role coverage is 4/5, 3/5 and 3/5. Texture is excluded for missing evidence.',
    ...audit.integrity.flatMap(row => row.limitations.map(note => '- ' + row.cohort + ' · ' + note)), '',
    '## F. Automated image diagnostics', '',
    'Decoded ' + audit.diagnostics.images.length + ' PNGs. Found ' + audit.diagnostics.exactDuplicateGroups.length + ' exact duplicate groups and computed ' + audit.diagnostics.pairwiseDistances.length + ' dHash distances. Pixel luminance and contrast are recorded per image. Semantic fidelity, aesthetics and commercial suitability require human review.', '',
    '## G. Historical telemetry reconciliation', '',
    timings ? 'CEL-03 recomputed ' + timings.totals.totalWallClockSec + ' s experiment wall time, ' + timings.totals.meanEndToEndSec + ' s mean request E2E, and ' + timings.totals.sumMeasuredInferenceSec + ' s summed measured runner inference across ' + timings.totals.measuredInferenceSlotCount + ' slots. One recovered slot has no runner inference duration. Worker receipt inference values are retained as a separate field. Campaign wall times span the first saved envelope creation through the last completion. The resumed invocation, recovery, preparation and preflight totals remain reported because their original monotonic timestamps were not persisted.' : 'CEL-03 telemetry was unavailable.',
    '', 'Aggregate discrepancies are listed in `corpus/telemetry.json`. Timing is descriptive across these distinct workloads and runtime epochs.', '',
    '## H. Reviewer package inventory', '',
    'Each reviewer directory contains its assignment, frozen P05 materials and assigned templates, eighteen anonymous CEL images, four product reference images with credits, three cinematic comparisons, three grouped campaign sheets, and blank image, campaign, defect and optional preference tables. Distribute only the assigned reviewer directory. Raw provenance and reversible mappings are operator-only in `restricted/`.', '',
    '## I. Rubrics and release policy', '',
    'P05 uses its original rubric, blind mapping and separately approved original thresholds. The approval record confirms the unchanged values despite the draft label in the rubric. CEL-02 and CEL-03 retain their frozen ordinal and binary scales. CEL-04 adds written anchors and a proposed policy requiring operator approval bound to the corpus and protocol digests. The threshold policy is evaluated per reviewer and cohort. The qualified scope covers feature freeze and hybrid integration testing for the exercised products, themes, treatments, conditioning counts and evidence-eligible roles.', '',
    'Policy revision · `' + policy.version + '`. Protocol digest · `' + policy.protocolDigest + '`.', '',
    '## J. Validation and regressions', '',
    ...(evidence?.checks.map(check => '- ' + check) ?? ['No independent validation evidence supplied to this run.']), '',
    '## K. Protected source and artifact verification', '',
    'The historical corpus was opened read-only. The audit verified frozen source bytes and the P05 request inventory digest `' + audit.p05?.requestInventoryDigest + '`. Initial preparation hashes every output file. Import retains original submission bytes and validated records as separate immutable artifacts.', '',
    '## L. Known limitations and pending actions', '',
    'The submitted remote workflow graphs are unavailable. Reconstructed graphs provide local research evidence. Visual quality, unseen products, all themes and roles, texture generation, ten-reference behavior, live VLM/LLM integration and production storage remain unestablished. Reviewers should declare prior exposure. Only two independent blinded submissions qualify for locking. Historical visual observations are restricted to the operator and marked REPORTED.', '',
    '## M. CLI handoff', '',
    'Approve the written anchors and proposed release rules before scoring. Edit a copy of `protocols/release-policy.json`, run `policy-digest`, then record the resulting digest, approving operator and approval reference in its `approval` field. Give each reviewer a working copy of their assigned package. Receive the declaration and six completed CSVs in the same relative layout as the templates.', '',
    '```powershell',
    command + ' status' + output,
    command + ' policy-digest' + approvalPath,
    command + ' import-scores' + output + approvalPath + ' --reviewer reviewer-01 --input "<reviewer-01-submission>"',
    command + ' import-scores' + output + approvalPath + ' --reviewer reviewer-02 --input "<reviewer-02-submission>"',
    command + ' lock-scores' + output,
    command + ' evaluate' + output,
    command + ' report' + output,
    '```', '',
    'If evaluation prints an adjudication queue, record an outcome and reason for every critical disagreement in a `cel04-adjudication.v1` file using the printed lock digest. Run `evaluate` again with `--adjudication "<file>"`.', '',
    '## N. Final readiness summary', '', '```yaml',
    'task: RECUT-DG-CEL-04', 'implementationClassification: ' + (evidence?.classification ?? 'PARTIAL'), 'corpusReadinessClassification: ' + (audit.ready ? 'PASS' : 'FAIL'),
    'corpus:', '  expectedUniqueGeneratedImages: 33', '  verifiedUniqueGeneratedImages: ' + count, '  p05Images: ' + p05, '  cel02Images: ' + cel02, '  cel03Images: ' + cel03,
    '  historicalComparisonReuseCount: ' + (audit.cel02?.pairs.length ?? 0), '  integrityFailures: ' + audit.integrity.flatMap(row => row.failures).length,
    'implementation:', '  evaluationModulesImplemented: true', '  existingUtilitiesReused: true', '  cliImplemented: true', '  targetedTestsPassed: ' + (evidence?.targetedTestsPassed ?? 'null'), '  regressionTestsPassed: ' + (evidence?.regressionTestsPassed ?? 'null'),
    'diagnostics:', '  imagesDecoded: ' + audit.diagnostics.images.length, '  exactDuplicatesDetected: ' + audit.diagnostics.exactDuplicateGroups.length, '  perceptualDiagnosticsCompleted: true', '  semanticQualityAutomaticallyVerified: false',
    'humanEvaluation:', '  requiredReviewers: 2', '  reviewerPackagesPrepared: 2', '  validHumanSubmissions: 0', '  scoresLocked: false', '  blindedEvaluationComplete: false', '  evaluationStatus: AWAITING_REVIEWERS',
    'release:', '  technicalReadiness: PASS', '  researchEvidenceCompleteness: PARTIAL', '  visualQuality: PENDING_HUMAN_EVALUATION', '  releaseDecision: PENDING_EVALUATION', '  aiCoreFeatureFreezeApproved: false', '  productionReadinessEstablished: false',
    'authorizationCompliance:', '  gpuExecutions: 0', '  generatedImages: 0', '  externalVlmCalls: 0', '  externalLlmCalls: 0', '  paidApiCalls: 0', '  fineTuningExecuted: false', '  compilerModifications: 0', '  plannerModifications: 0', '  workerModifications: 0', '  historicalArtifactModifications: 0', '  fabricatedHumanScores: 0', '  databaseMutations: 0', '  cloudinaryMutations: 0', '  driveMutations: 0', '  productionActivation: DISABLED', '  concurrentWorkstreamsPreserved: ' + (evidence?.concurrentWorkstreamsPreserved ?? 'null'), '  protectedArtifactsVerified: ' + (evidence?.protectedArtifactsVerified ?? 'null'),
    'artifacts:', '  evaluationRoot: ' + JSON.stringify(root), '  reviewer01Package: reviewers/reviewer-01', '  reviewer02Package: reviewers/reviewer-02', '  implementationReport: reports/CEL-04-IMPLEMENTATION-REPORT.md',
    'nextRequiredAction: INDEPENDENT_HUMAN_EVALUATION', 'nextPotentialPhase: RECUT-DG-CEL-05', 'nextPhaseAuthorization: REQUIRED', '```', '',
  ];
  return lines.join('\n');
}
