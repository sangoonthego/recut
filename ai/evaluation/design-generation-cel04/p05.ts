import { designDigest, validateDesign, type WorkerProfile } from '../../src/design-generation/contract';
import { sha256 } from '../../src/local-foundation/context';
import { computeCompilerSourceProvenance, type ControlledExperimentBundle, type ExperimentFreezeManifest } from '../design-generation-p05/experiment-builder';
import { runOfflineExecutionDryRun } from '../design-generation-p05/execution-preflight';
import { CAMPAIGN_LEVEL_METRICS, IMAGE_LEVEL_RUBRIC, PROPOSED_PILOT_ACCEPTANCE_POLICY, type BlindMappingRecord } from '../design-generation-p05/evaluation-protocol';
import { digestField, EvidenceReader, requireEvidence, same, verifyOutput, verifyWire, type OutputMapping, type RuntimeIdentity } from './integrity';
import type { ComparisonPair, ExperimentMembership } from './types';

export interface ReferenceRecord {
  mediaId: string;
  benchmarkProductId: string;
  derivativePath: string;
  derivativeSha256: string;
  derivativeBytes: number;
  sourceSha256: string;
  sourceBytes: number;
  sourcePageUrl: string;
  originalImageUrl: string;
  sourceProvider: string;
  conditioningEligible: boolean;
  semanticRoles: string[];
}

interface P05Output extends OutputMapping {
  pairId: string;
  conditionId: BlindMappingRecord['conditionId'];
  compilerVersion: string;
  terminalReceiptPath: string;
  terminalStatus: string;
  submittedRequestDigest: string;
  referenceDigests: string[];
  frozenPayloadDigest: string;
  outputResolution: string;
  runtimeRevision: string;
  endToEndDurationMs: number;
  inferenceDurationMs: number;
}

interface PackageFile { file: string; sha256: string; bytes: number }
interface SanitizedImage { reviewItemId: string; sanitizedFile: string; sanitizedSha256: string; sanitizedBytes: number }
export interface P05CampaignMapping { productId: string; campaignSetLabel: string; conditionId: BlindMappingRecord['conditionId']; pairIds: string[] }

export function loadP05References(reader: EvidenceReader): ReferenceRecord[] {
  const refs = reader.json<ReferenceRecord[]>('p05Freeze', 'manifests/reference-manifest.json');
  same(new Set(refs.map(ref => ref.mediaId)).size, 8, 'P05 registered reference inventory');
  for (const ref of refs) reader.bytes('p05Freeze', ref.derivativePath, { sha256: ref.derivativeSha256, sizeBytes: ref.derivativeBytes });
  return refs;
}

function verifyBlindedPackage(reader: EvidenceReader, outputs: P05Output[], mapping: BlindMappingRecord[]) {
  const root = 'outputs/blinded/';
  const document = reader.json<{ sanitizedImages: SanitizedImage[]; pairSheets: PackageFile[]; campaignSheets: PackageFile[]; referenceSheets: PackageFile[]; rubricSha256: string }>('p05Run', root + 'reviewer-package-integrity.json');
  const provenance = reader.json<(SanitizedImage & { rawRestrictedSha256: string })[]>('p05Run', 'integrity/sanitized-provenance.restricted.json');
  same([document.sanitizedImages.length, document.pairSheets.length, document.campaignSheets.length, document.referenceSheets.length], [18, 9, 6, 3], 'P05 blinded package inventory');
  same(new Set(document.sanitizedImages.map(item => item.reviewItemId)).size, 18, 'P05 unique reviewer IDs');
  const files = ['rubric.json', 'REVIEWER_INSTRUCTIONS.md'];
  reader.bytes('p05Run', root + 'rubric.json', document.rubricSha256);
  const rubric = reader.json<{ imageLevelRubric: unknown; campaignLevelMetrics: unknown; proposedAcceptancePolicy: unknown }>('p05Run', root + 'rubric.json');
  same(rubric.imageLevelRubric, IMAGE_LEVEL_RUBRIC, 'P05 frozen image rubric');
  same(rubric.campaignLevelMetrics, CAMPAIGN_LEVEL_METRICS, 'P05 campaign rubric');
  same(rubric.proposedAcceptancePolicy, PROPOSED_PILOT_ACCEPTANCE_POLICY, 'P05 frozen acceptance policy');
  reader.bytes('p05Run', root + 'REVIEWER_INSTRUCTIONS.md');
  for (const item of document.sanitizedImages) {
    const blind = mapping.find(row => row.reviewItemId === item.reviewItemId);
    const source = outputs.find(row => row.pairId === blind?.pairId && row.conditionId === blind.conditionId);
    const sanitized = provenance.find(row => row.reviewItemId === item.reviewItemId);
    requireEvidence(source && sanitized, 'Unmapped P05 reviewer item: ' + item.reviewItemId);
    same(sanitized.rawRestrictedSha256, source.outputSha256, 'P05 blinded image provenance');
    same(sanitized.sanitizedSha256, item.sanitizedSha256, 'P05 blinded hash provenance');
    same(item.sanitizedFile, item.reviewItemId + '.png', 'P05 reviewer filename');
    const file = 'images/' + item.sanitizedFile;
    reader.bytes('p05Run', root + file, { sha256: item.sanitizedSha256, sizeBytes: item.sanitizedBytes });
    files.push(file);
  }
  for (const item of [...document.pairSheets, ...document.campaignSheets, ...document.referenceSheets]) {
    requireEvidence(/^(pair|campaign|reference)-sheets\/[A-Z0-9_]+\.png$/.test(item.file), 'Unsafe P05 reviewer sheet name');
    reader.bytes('p05Run', root + item.file, { sha256: item.sha256, sizeBytes: item.bytes });
    files.push(item.file);
  }
  return files;
}

export async function auditP05(reader: EvidenceReader) {
  const freeze = reader.json<ExperimentFreezeManifest>('p05Freeze', 'manifests/freeze-manifest.json');
  const bundle = reader.json<ControlledExperimentBundle>('p05Freeze', 'manifests/experiment.json');
  digestField(freeze, 'freezeDigest', 'P05 freeze');
  digestField(bundle, 'manifestDigest', 'P05 experiment');
  same(bundle.manifestDigest, freeze.manifestDigest, 'P05 manifest/freeze binding');
  reader.pins('p05Freeze', freeze.artifactDigests);
  const approval = reader.json<{ independentApprovals: { evaluationThresholdsApproved: boolean }; evaluationApproved: { separateCommonAndExtendedGroups: boolean; thresholds: Record<string, unknown>; assignedReviewers: string[] } }>('p05Freeze', 'approvals/operator-approval-record.json');
  const { reportAllOperationalFailures, ...thresholds } = PROPOSED_PILOT_ACCEPTANCE_POLICY.rules;
  same(approval.evaluationApproved.thresholds, thresholds, 'P05 operator-approved evaluation thresholds');
  same(approval.independentApprovals.evaluationThresholdsApproved, true, 'P05 operator approval');
  same(approval.evaluationApproved.separateCommonAndExtendedGroups, true, 'P05 comparison strata approval');
  same(approval.evaluationApproved.assignedReviewers, ['reviewer-01', 'reviewer-02'], 'P05 reviewer assignment approval');
  same(reportAllOperationalFailures, true, 'P05 operational reporting requirement');
  const provenance = bundle.sourceProvenance;
  const source = Object.fromEntries(Object.entries(provenance.unitDigests).map(([file, hash]) => [file, reader.bytes('source', file, hash)]));
  const extra = Object.fromEntries(Object.entries(provenance.extraDependencyDigests ?? {}).map(([file, hash]) => [file, reader.bytes('source', file, hash)]));
  const current = computeCompilerSourceProvenance({ sourceContents: source, extraDependencyContents: extra });
  same(current.v1SourceDigest, provenance.v1SourceDigest, 'P05 v1 source');
  same(current.v21SourceDigest, provenance.v21SourceDigest, 'P05 v2.1 source');
  const refs = loadP05References(reader);
  const buffers = new Map(refs.map(ref => [ref.derivativeSha256, reader.bytes('p05Freeze', ref.derivativePath)]));
  const profile = validateDesign<WorkerProfile>('Profile', reader.json<{ capabilities: unknown }>('source', 'ai/design-worker/flux3-int8-convrot-profile.json').capabilities, 'worker');
  const dryRun = runOfflineExecutionDryRun({ bundle, profile, referenceBuffersBySha256: buffers, executionOrderSeed: 20261218 });
  const execution = reader.json<{ freezeDigest: string; totalOutputs: number; outputs: P05Output[] }>('p05Run', 'provenance/consolidated-output-manifest.json');
  same(execution.freezeDigest, freeze.freezeDigest, 'P05 execution-to-freeze binding');
  same(execution.totalOutputs, 18, 'P05 declared outputs');
  same(execution.outputs.length, bundle.entries.length, 'P05 executed versus frozen inventory');
  same(bundle.entries.length, 18, 'P05 frozen requests');
  const runtime = reader.json<RuntimeIdentity & { runtimeRevision: string }>('p05Run', 'preflight/live-capabilities.json');
  const ledger = reader.json<{ freezeDigest: string; manifestDigest: string; workerEpoch: string; items: Record<string, P05Output & { state: string; receiptPath: string }> }>('p05Run', 'execution-ledger.json');
  same([ledger.freezeDigest, ledger.manifestDigest, ledger.workerEpoch, Object.keys(ledger.items).length], [freeze.freezeDigest, bundle.manifestDigest, runtime.workerEpoch, 18], 'P05 ledger identity and inventory');
  const telemetry = reader.json<{ perCondition: Record<string, P05Output> }>('p05Run', 'telemetry/runtime-telemetry.json');
  same(Object.keys(telemetry.perCondition).length, 18, 'P05 persisted telemetry inventory');
  const mapping = reader.json<BlindMappingRecord[]>('p05Freeze', 'evaluation/blind-mapping.json');
  same(new Set(mapping.map(row => row.reviewItemId)).size, 18, 'P05 blind mapping count');
  const assets = [];
  const memberships: ExperimentMembership[] = [];
  const pairs: ComparisonPair[] = [];
  for (const entry of bundle.entries) {
    const id = entry.pairId + '_' + entry.conditionId;
    const matches = execution.outputs.filter(row => row.pairId === entry.pairId && row.conditionId === entry.conditionId);
    requireEvidence(matches.length === 1 && entry.workerRequestPreview, 'Missing or ambiguous P05 request mapping: ' + id);
    const output = matches[0];
    const key = entry.pairId + '__' + entry.conditionId;
    const recorded = ledger.items[key];
    requireEvidence(recorded, id + ' missing ledger entry');
    for (const field of ['attemptId', 'workerEpoch', 'submittedRequestDigest', 'outputPath', 'outputSha256', 'outputBytes'] as const) same(output[field], recorded[field], id + ' ledger ' + field);
    same(recorded.receiptPath, output.terminalReceiptPath, id + ' ledger receipt path');
    same(recorded.state, 'SUCCEEDED', id + ' ledger status');
    const measured = telemetry.perCondition[key];
    requireEvidence(measured, id + ' missing telemetry entry');
    for (const field of ['attemptId', 'inferenceDurationMs', 'endToEndDurationMs', 'outputSha256'] as const) same(output[field], measured[field], id + ' persisted telemetry ' + field);
    same(output.compilerVersion, entry.compilerVersion, id + ' compiler');
    same(output.frozenPayloadDigest, entry.generationSpecDigest, id + ' spec');
    same(output.referenceDigests, entry.referenceContentDigests, id + ' reference digests');
    same(output.runtimeRevision, runtime.runtimeRevision, id + ' runtime revision');
    same(output.terminalStatus, 'SUCCEEDED', id + ' terminal state');
    const request = reader.json<{ pairId: string; conditionId: string; canonicalRequest: unknown; canonicalWireSha256: string }>('p05Run', 'requests/' + id + '.request.json');
    same([request.pairId, request.conditionId], [entry.pairId, entry.conditionId], id + ' persisted request mapping');
    same(designDigest(request.canonicalRequest), request.canonicalWireSha256, id + ' wire digest');
    const wire = verifyWire(request.canonicalRequest, { ...entry.workerRequestPreview, references: [...entry.workerRequestPreview.references] }, runtime, output, output.submittedRequestDigest);
    for (const ref of wire.references) same(buffers.get(ref.sha256)?.length, ref.sizeBytes, id + ' reference length');
    same(output.outputResolution, wire.inference.width + 'x' + wire.inference.height, id + ' output resolution');
    const receipt = reader.json<{ pairId: string; conditionId: string; terminalStatus: unknown }>('p05Run', output.terminalReceiptPath);
    same([receipt.pairId, receipt.conditionId], [entry.pairId, entry.conditionId], id + ' persisted receipt mapping');
    const result = await verifyOutput(reader, 'p05Run', 'P05_COMPILER', id, output, wire, receipt.terminalStatus, entry.compilerVersion);
    assets.push(result);
    const blind = mapping.find(row => row.pairId === entry.pairId && row.conditionId === entry.conditionId);
    same(blind?.generationSpecDigest, entry.generationSpecDigest, id + ' issued blind mapping');
    memberships.push({ imageId: result.image.imageId, cohort: 'P05_COMPILER', comparisonId: entry.pairId,
      context: { productId: entry.benchmarkProductId, product: entry.benchmarkProductId, theme: entry.themeId, role: entry.effectiveRole,
        restrictions: entry.benchmarkProductId === 'P01_SERUM' ? ['no water droplets'] : [] } });
    if (entry.conditionId === 'CONDITION_A_V1') {
      const b = bundle.entries.find(row => row.pairId === entry.pairId && row.conditionId === 'CONDITION_B_V2_1');
      same(b?.comparisonGroup, entry.comparisonGroup, id + ' comparison group');
      pairs.push({ id: entry.pairId, cohort: 'P05_COMPILER', group: entry.comparisonGroup, before: result.image.imageId, after: 'P05_COMPILER:' + entry.pairId + '_CONDITION_B_V2_1' });
    }
  }
  same(pairs.filter(pair => pair.group === 'COMMON_CAPABILITY_COMPARISON').length, 6, 'P05 common-support pairs');
  same(pairs.filter(pair => pair.group === 'EXTENDED_CAPABILITY_COMPARISON').length, 3, 'P05 extended-support pairs');
  const reviewerFiles = verifyBlindedPackage(reader, execution.outputs, mapping);
  const campaigns = reader.json<{ mappings: P05CampaignMapping[] }>('p05Run', 'integrity/campaign-blind-mapping.restricted.json').mappings;
  same(new Set(campaigns.map(row => row.productId + ':' + row.campaignSetLabel)).size, 6, 'P05 campaign assignments');
  const requests = bundle.entries.map(row => row.workerRequestPreview?.requestDigest);
  const timings = execution.outputs.map(row => ({ id: row.pairId + '_' + row.conditionId, endToEndSec: row.endToEndDurationMs / 1000, inferenceSec: row.inferenceDurationMs / 1000 }));
  return { assets, memberships, pairs, mapping, campaigns, reviewerFiles, approval, dryRun, requests, timings, requestInventoryDigest: sha256(JSON.stringify(requests)) };
}
