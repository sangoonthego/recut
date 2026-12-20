import { designDigest } from '../../src/design-generation/contract';
import type { components } from '../../../contracts/generated/internal-ai-design-generation-worker-v1';
import { digestField, EvidenceReader, requireEvidence, same, verifyOutput, verifyWire, type FilePin, type OutputMapping, type RuntimeIdentity } from './integrity';
import type { auditP05, ReferenceRecord } from './p05';
import type { ArtifactRoot, CampaignEvaluationRecord, ComparisonPair, ExperimentMembership, ReviewContext } from './types';

type Wire = components['schemas']['Request'];
type FrozenPayload = Omit<Pick<Wire, 'generationId' | 'slotId' | 'effectiveRole' | 'specDigest' | 'inference' | 'prompt' | 'references'>, 'prompt' | 'references'> & {
  prompt: { text: string; compilerVersion: string; textDigest: string };
  modelProfileId: string;
  modelDigest: string;
  workflowDigest: string;
  references: { slot: number; sha256: string; mediaId: string }[];
};
interface FrozenManifest { manifestDigest: string; runId: string }
interface Freeze { freezeDigest: string; manifestDigest: string; fileCount?: number; artifactCount?: number; fileDigests?: Record<string, FilePin>; artifactDigests?: Record<string, FilePin> }
interface CompilerEvidence { provenanceCaptureMode: string; combinedSourceByteDigest: string; experimentalSourceByteDigest: string; transitiveFrozenSourceByteDigest: string; experimentalUnitDigests: Record<string, FilePin>; transitiveFrozenUnitDigests: Record<string, FilePin>; workerProfileSha256: string }
interface CandidateOutput extends OutputMapping { candidateId: string; canonicalRequestDigest: string; terminalState: string; reconciledExistingAttempt: boolean }
interface Envelope { candidateId: string; campaignId?: string; attemptId: string; workerEpoch: string; frozenSpecDigest: string; frozenClosureRequestDigest?: string; frozenPayloadDigest?: string; canonicalWireSha256: string; canonicalRequestDigest: string; createdAt: string; completedAt: string }
interface WorkflowEvidence { candidateId: string; evidenceType: string; profileWorkflowDigest: string; workflowGraphSha256: string; verifiedFields: { promptMatched: boolean; seed: number; steps: number; cfg: number; sampler: string; scheduler: string; width: number; height: number; referenceCount: number } }
interface ProductEvidence { campaignId: string; benchmarkProductId: string; explicitRestrictions: string[]; registeredReferences: (ReferenceRecord & { originalPath: string })[] }

function frozen<T extends FrozenManifest>(reader: EvidenceReader, root: 'closure' | 'cel03Run', prefix: string) {
  const index = reader.checksums(root, prefix + 'checksums.sha256', prefix);
  const manifest = reader.json<T>(root, prefix + 'manifest.json');
  const freeze = reader.json<Freeze>(root, prefix + 'freeze.json');
  digestField(manifest, 'manifestDigest', root);
  digestField(freeze, 'freezeDigest', root);
  same(manifest.manifestDigest, freeze.manifestDigest, root + ' freeze binding');
  const pins = freeze.fileDigests ?? freeze.artifactDigests;
  requireEvidence(pins && index.has(prefix + 'manifest.json') && index.has(prefix + 'freeze.json'), root + ' missing frozen inventory');
  same(Object.keys(pins).length, freeze.fileCount ?? freeze.artifactCount, root + ' frozen inventory length');
  requireEvidence(index.size === Object.keys(pins).length + 1 && Object.keys(pins).every(file => index.has(prefix + file)), root + ' frozen checksum coverage');
  reader.pins(root, Object.fromEntries(Object.entries(pins).map(([file, pin]) => [prefix + file, pin])));
  const source = reader.json<CompilerEvidence>(root, prefix + 'provenance/compiler-source-provenance.json');
  same(source.provenanceCaptureMode, 'FILE_BYTES', root + ' source evidence');
  reader.pins('source', { ...source.experimentalUnitDigests, ...source.transitiveFrozenUnitDigests, 'ai/design-worker/flux3-int8-convrot-profile.json': source.workerProfileSha256 });
  same(designDigest(source.experimentalUnitDigests), source.experimentalSourceByteDigest, root + ' experimental source digest');
  same(designDigest(source.transitiveFrozenUnitDigests), source.transitiveFrozenSourceByteDigest, root + ' frozen source digest');
  same(designDigest({ experimentalSourceByteDigest: source.experimentalSourceByteDigest, transitiveFrozenSourceByteDigest: source.transitiveFrozenSourceByteDigest }), source.combinedSourceByteDigest, root + ' combined source digest');
  return { manifest, freeze, source };
}

function verifyReferences(reader: EvidenceReader, records: ReferenceRecord[], payload: FrozenPayload, wire: Wire) {
  for (const [index, ref] of payload.references.entries()) {
    const record = records.find(item => item.mediaId === ref.mediaId);
    requireEvidence(record?.conditioningEligible, 'Unavailable or ineligible reference: ' + ref.mediaId);
    same(ref.sha256, record.derivativeSha256, ref.mediaId + ' frozen reference hash');
    same(wire.references[index].sizeBytes, record.derivativeBytes, ref.mediaId + ' wire reference size');
    reader.bytes('p05Freeze', record.derivativePath, { sha256: record.derivativeSha256, sizeBytes: record.derivativeBytes });
  }
}

function verifyWorkflow(reader: EvidenceReader, root: ArtifactRoot, directory: string, id: string, wire: Wire, summary: WorkflowEvidence) {
  const evidence = reader.json<WorkflowEvidence>(root, directory + 'workflow-evidence.json');
  same(evidence, summary, id + ' workflow summary');
  same(evidence.candidateId, id, id + ' workflow mapping');
  same(evidence.evidenceType, 'DETERMINISTICALLY_RECONSTRUCTED_WORKFLOW', id + ' workflow evidence type');
  same(evidence.profileWorkflowDigest, wire.workflowDigest, id + ' profile workflow digest');
  const graph = reader.json<unknown>(root, directory + 'reconstructed-workflow.json');
  same(designDigest(graph), evidence.workflowGraphSha256, id + ' reconstructed graph');
  const { guidance, seed, steps, sampler, scheduler, width, height } = wire.inference;
  same(evidence.verifiedFields, { promptMatched: true, seed, steps, cfg: guidance, sampler, scheduler, width, height, referenceCount: wire.references.length }, id + ' reconstructed settings');
}

async function candidate(reader: EvidenceReader, options: { root: 'cel02Run' | 'cel03Run'; output: CandidateOutput; prefix: string; frozen: FrozenPayload; runtime: RuntimeIdentity; envelope: Envelope; wireData: unknown; receipt: string; workflow: WorkflowEvidence; refs: ReferenceRecord[] }) {
  const { root, output, prefix, frozen, runtime, envelope, wireData, refs } = options;
  const id = output.candidateId;
  same(output.terminalState, 'SUCCEEDED', id + ' terminal state');
  same(envelope.candidateId, id, id + ' envelope identity');
  same(envelope.workerEpoch, runtime.workerEpoch, id + ' envelope epoch');
  same(envelope.attemptId, output.attemptId, id + ' envelope attempt');
  same(envelope.frozenSpecDigest, frozen.specDigest, id + ' envelope frozen spec');
  same(envelope.canonicalRequestDigest, output.canonicalRequestDigest, id + ' envelope request digest');
  same(designDigest(wireData), envelope.canonicalWireSha256, id + ' canonical wire digest');
  same([frozen.modelProfileId, frozen.modelDigest, frozen.workflowDigest], [runtime.profileId, runtime.modelDigest, runtime.workflowDigest], id + ' frozen model profile');
  const wire = verifyWire(wireData, { ...frozen, prompt: frozen.prompt.text }, runtime, output, output.canonicalRequestDigest);
  verifyReferences(reader, refs, frozen, wire);
  verifyWorkflow(reader, root, prefix + 'workflow/' + id + '/', id, wire, options.workflow);
  const receipt = reader.json<{ candidateId: string; terminalStatus: unknown; reconciledExistingAttempt: boolean }>(root, options.receipt);
  same(receipt.candidateId, id, id + ' terminal receipt mapping');
  same(receipt.reconciledExistingAttempt, output.reconciledExistingAttempt, id + ' reconciliation flag');
  return verifyOutput(reader, root, root === 'cel02Run' ? 'CEL02_CINEMATIC' : 'CEL03_CAMPAIGN', id, output, wire, receipt.terminalStatus, frozen.prompt.compilerVersion);
}

export async function auditCEL02(reader: EvidenceReader, refs: ReferenceRecord[], p05: Awaited<ReturnType<typeof auditP05>>) {
  interface Case { pilotCaseId: string; baselinePairId: string; requestFile: string; requestDigest: string; seed: number; referenceDigests: string[]; dominantMechanism: string; productIdentity: string; benchmarkProductId: string; themeId: string; effectiveRole: Wire['effectiveRole'] }
  const closure = frozen<FrozenManifest & { candidates: Case[]; compiler: { closureExperimentalVersion: string; experimentalSourceByteDigest: string } }>(reader, 'closure', '');
  const index = reader.checksums('cel02Run', 'integrity/checksums.sha256');
  for (const file of ['execution-manifest.json', 'integrity/runtime-provenance.json', 'evaluation/evaluation-rubric.json', 'telemetry/timing-telemetry.json']) requireEvidence(index.has(file), 'CEL-02 checksum missing ' + file);
  const exec = reader.json<{ executionManifestDigest: string; closureManifestDigest: string; closureFreezeDigest: string; workerEpoch: string; candidates: CandidateOutput[] }>('cel02Run', 'execution-manifest.json');
  digestField(exec, 'executionManifestDigest', 'CEL-02 execution');
  same(exec.closureManifestDigest, closure.manifest.manifestDigest, 'CEL-02 closure manifest');
  same(exec.closureFreezeDigest, closure.freeze.freezeDigest, 'CEL-02 closure freeze');
  same(closure.manifest.compiler.experimentalSourceByteDigest, closure.source.experimentalSourceByteDigest, 'CEL-02 frozen compiler provenance');
  const runtime = reader.json<RuntimeIdentity & { workflowEvidenceSummary: WorkflowEvidence[] }>('cel02Run', 'integrity/runtime-provenance.json');
  same(runtime.workerEpoch, exec.workerEpoch, 'CEL-02 execution epoch');
  const links = reader.json<{ pilotCaseId: string; originalP05PairId: string; v21Baseline: { p05B3OutputSha256: string; p05B3AttemptId: string; p05B3WorkerEpoch: string } }[]>('closure', 'provenance/baseline-mapping.json');
  same([exec.candidates.length, closure.manifest.candidates.length, links.length], [3, 3, 3], 'CEL-02 inventory');
  const assets = [];
  const pairs: ComparisonPair[] = [];
  const memberships: ExperimentMembership[] = [];
  for (const slot of closure.manifest.candidates) {
    const id = slot.pilotCaseId;
    for (const file of ['requests/' + id + '.json', 'execution-envelopes/' + id + '.envelope.json', 'receipts/' + id + '.receipt.json', 'outputs/cinematic/' + id + '.png', 'workflow/' + id + '/reconstructed-workflow.json', 'workflow/' + id + '/workflow-evidence.json']) requireEvidence(index.has(file), 'CEL-02 checksum missing ' + file);
    const row = exec.candidates.find(item => item.candidateId === id);
    const workflow = runtime.workflowEvidenceSummary.find(item => item.candidateId === id);
    const link = links.find(item => item.pilotCaseId === id);
    const baseline = p05.assets.find(item => item.image.imageId === 'P05_COMPILER:' + slot.baselinePairId + '_CONDITION_B_V2_1');
    requireEvidence(row && link && workflow && baseline, id + ' missing execution, workflow or P05 comparison');
    requireEvidence(row.outputPath.replaceAll('\\', '/').endsWith('/outputs/cinematic/' + id + '.png'), id + ' output path membership');
    same(link.originalP05PairId, slot.baselinePairId, id + ' P05 pair');
    same([baseline.image.sha256, baseline.image.attemptId, baseline.image.workerEpoch], [link.v21Baseline.p05B3OutputSha256, link.v21Baseline.p05B3AttemptId, link.v21Baseline.p05B3WorkerEpoch], id + ' P05 reuse identity');
    const baselineContext = p05.memberships.find(item => item.imageId === baseline.image.imageId)?.context;
    requireEvidence(baselineContext?.role === 'artistic' && baselineContext.productId === slot.benchmarkProductId && baselineContext.theme === slot.themeId, id + ' mismatched comparator context');
    const source = reader.json<{ requestDigest: string; frozenGenerationPayload: FrozenPayload; futureExecutionEnvelope: { proposedAttemptId: string } }>('closure', slot.requestFile);
    const payload = source.frozenGenerationPayload;
    same(source.requestDigest, slot.requestDigest, id + ' closure request identity');
    same(source.requestDigest, designDigest({ ...payload, attemptId: source.futureExecutionEnvelope.proposedAttemptId }), id + ' reconstructed frozen request digest');
    same(payload.inference.seed, slot.seed, id + ' frozen seed');
    same(payload.references.map(ref => ref.sha256), slot.referenceDigests, id + ' frozen reference membership');
    same(payload.prompt.compilerVersion, closure.manifest.compiler.closureExperimentalVersion, id + ' closure compiler');
    const envelope = reader.json<Envelope>('cel02Run', 'execution-envelopes/' + id + '.envelope.json');
    same(envelope.frozenClosureRequestDigest, slot.requestDigest, id + ' runtime to closure request');
    const result = await candidate(reader, { root: 'cel02Run', prefix: '', output: row, frozen: { ...payload, effectiveRole: slot.effectiveRole }, runtime, envelope, refs, workflow, wireData: reader.json('cel02Run', 'requests/' + id + '.json'), receipt: 'receipts/' + id + '.receipt.json' });
    assets.push(result);
    const context: ReviewContext = { ...baselineContext, product: slot.productIdentity, mechanism: slot.dominantMechanism };
    pairs.push({ id, cohort: 'CEL02_CINEMATIC', group: 'COMBINED_INTERVENTION', before: baseline.image.imageId, after: result.image.imageId });
    for (const imageId of [baseline.image.imageId, result.image.imageId]) memberships.push({ cohort: 'CEL02_CINEMATIC', imageId, comparisonId: id, context });
  }
  same(new Set(pairs.map(pair => pair.before)).size, 3, 'Distinct CEL-02 P05 reuse identities');
  return { assets, pairs, memberships, source: closure.source };
}

interface Campaign { campaignId: string; benchmarkProductId: string; registeredReferenceCount: number; authorizedRequestedRoles: string[]; acknowledgedFallbackRoles: string[]; excludedRoles: CampaignEvaluationRecord['excludedRoles']; slotCandidateIds: string[] }
interface Slot { campaignId: string; candidateId: string; benchmarkProductId: string; productIdentity: string; themeId: string; requestedRole: string; effectiveRole: string; visualTreatment: string; effectMode: string; dominantMechanism: string; payloadDigest: string; specDigest: string; promptTextDigest: string; seed: number; executionOrder: number }

export async function auditCEL03(reader: EvidenceReader, refs: ReferenceRecord[]) {
  const plan = frozen<FrozenManifest & { campaigns: Campaign[]; executionOrder: Slot[]; workerProfileId: string; modelDigest: string; workflowDigest: string; experimentalCompilerVersion: string; compilerSourceByteDigest: string }>(reader, 'cel03Run', 'frozen/');
  const index = reader.checksums('cel03Run', 'execution/integrity/checksums.sha256');
  for (const file of ['execution/integrity/execution-manifest.json', 'execution/workflow/workflow-summary.json', 'execution/telemetry/performance-telemetry.json']) requireEvidence(index.has(file), 'CEL-03 checksum missing ' + file);
  const exec = reader.json<{ executionManifestDigest: string; frozenManifestDigest: string; frozenFreezeDigest: string; compilerSourceByteDigest: string; workerEpoch: string; slots: (CandidateOutput & Slot & { inferenceSec: number | 'NOT_MEASURED'; endToEndSec: number | 'NOT_MEASURED' })[]; newAttemptsAllocated: number; successfulAttempts: number; failedAttempts: number; automaticRetries: number; replacementAttempts: number }>('cel03Run', 'execution/integrity/execution-manifest.json');
  digestField(exec, 'executionManifestDigest', 'CEL-03 execution');
  same(exec.frozenManifestDigest, plan.manifest.manifestDigest, 'CEL-03 execution manifest binding');
  same(exec.frozenFreezeDigest, plan.freeze.freezeDigest, 'CEL-03 execution freeze binding');
  same([exec.compilerSourceByteDigest, plan.manifest.compilerSourceByteDigest], [plan.source.experimentalSourceByteDigest, plan.source.experimentalSourceByteDigest], 'CEL-03 compiler source binding');
  same([exec.slots.length, plan.manifest.executionOrder.length, plan.manifest.campaigns.length], [12, 12, 3], 'CEL-03 inventory');
  same([exec.newAttemptsAllocated, exec.successfulAttempts, exec.failedAttempts, exec.automaticRetries, exec.replacementAttempts], [12, 12, 0, 0, 0], 'CEL-03 attempts and retries');
  const runtime = { workerEpoch: exec.workerEpoch, profileId: plan.manifest.workerProfileId, modelDigest: plan.manifest.modelDigest, workflowDigest: plan.manifest.workflowDigest };
  requireEvidence(index.has('execution/readiness.json'), 'CEL-03 checksum missing readiness');
  const worker = reader.json<{ workerPreflight: RuntimeIdentity }>('cel03Run', 'execution/readiness.json').workerPreflight;
  for (const key of ['profileId', 'modelDigest', 'workflowDigest', 'workerEpoch'] as const) same(runtime[key], worker[key], 'CEL-03 worker preflight ' + key);
  const summary = reader.json<{ actualSubmittedWorkflowsCaptured: number; deterministicallyReconstructedWorkflows: number; records: WorkflowEvidence[] }>('cel03Run', 'execution/workflow/workflow-summary.json');
  same([summary.actualSubmittedWorkflowsCaptured, summary.deterministicallyReconstructedWorkflows, summary.records.length], [0, 12, 12], 'CEL-03 workflow inventory');
  const campaigns: CampaignEvaluationRecord[] = [];
  const memberships: ExperimentMembership[] = [];
  const assets = [];
  const envelopes: Envelope[] = [];
  const originalIds = new Set<string>();
  for (const campaign of plan.manifest.campaigns) {
    const id = campaign.campaignId;
    const evidence = reader.json<ProductEvidence>('cel03Run', 'frozen/product-evidence/' + id + '.evidence.json');
    const guidance = reader.json<{ themeVisualDna: { visualLanguage: string } }>('cel03Run', 'frozen/campaign-plans/' + id + '.plan.json');
    same(evidence.campaignId, id, 'CEL-03 product evidence campaign');
    same(evidence.benchmarkProductId, campaign.benchmarkProductId, id + ' reference product');
    same(evidence.registeredReferences.length, campaign.registeredReferenceCount, id + ' registered reference count');
    for (const ref of evidence.registeredReferences) {
      const registered = refs.find(item => item.mediaId === ref.mediaId);
      same([ref.sourceSha256, ref.derivativeSha256], [registered?.sourceSha256, registered?.derivativeSha256], ref.mediaId + ' historical reference binding');
      reader.bytes('references', ref.originalPath, { sha256: ref.sourceSha256, sizeBytes: ref.sourceBytes });
      reader.bytes('p05Freeze', ref.derivativePath, { sha256: ref.derivativeSha256, sizeBytes: ref.derivativeBytes });
      originalIds.add(ref.mediaId);
    }
    const slots = plan.manifest.executionOrder.filter(slot => slot.campaignId === id);
    same(slots.map(slot => slot.candidateId), campaign.slotCandidateIds, id + ' candidate membership');
    same(slots.map(slot => slot.requestedRole), campaign.authorizedRequestedRoles, id + ' eligible role membership');
    same(slots.length, 4, id + ' eligible role count');
    same(slots.filter(slot => slot.effectiveRole !== slot.requestedRole).map(slot => slot.requestedRole), campaign.acknowledgedFallbackRoles, id + ' acknowledged role fallbacks');
    requireEvidence(campaign.excludedRoles.some(role => role.role === 'texture' && role.reason === 'MISSING_TEXTURE') && !slots.some(slot => slot.requestedRole === 'texture'), id + ' evidence-backed texture exclusion');
    campaigns.push({ id, productId: campaign.benchmarkProductId, eligibleRoles: campaign.authorizedRequestedRoles, acknowledgedFallbackRoles: campaign.acknowledgedFallbackRoles, excludedRoles: campaign.excludedRoles, themeGuidance: guidance.themeVisualDna.visualLanguage });
    for (const slot of slots) {
      const key = slot.candidateId;
      const output = exec.slots.find(row => row.candidateId === key);
      const workflow = summary.records.find(row => row.candidateId === key);
      requireEvidence(output && workflow, key + ' missing execution evidence');
      const outputFile = 'execution/outputs/' + id + '/' + key + '.png';
      requireEvidence(output.outputPath.replaceAll('\\', '/').endsWith('/' + outputFile), key + ' output campaign membership');
      for (const file of [outputFile, 'execution/envelopes/' + key + '.envelope.json', 'execution/envelopes/' + key + '.wire-request.json', 'execution/receipts/' + key + '.receipt.json', 'execution/workflow/' + key + '/reconstructed-workflow.json', 'execution/workflow/' + key + '/workflow-evidence.json']) requireEvidence(index.has(file), 'CEL-03 checksum missing ' + file);
      for (const field of ['campaignId', 'benchmarkProductId', 'themeId', 'requestedRole', 'effectiveRole', 'visualTreatment', 'effectMode', 'seed', 'executionOrder'] as const) same(output[field], slot[field], key + ' execution slot ' + field);
      const source = reader.json<{ payloadDigest: string; frozenGenerationPayload: FrozenPayload }>('cel03Run', 'frozen/requests/' + key + '.json');
      same([source.payloadDigest, designDigest(source.frozenGenerationPayload)], [slot.payloadDigest, slot.payloadDigest], key + ' frozen payload');
      same(source.frozenGenerationPayload.specDigest, slot.specDigest, key + ' frozen spec');
      same(source.frozenGenerationPayload.prompt.textDigest, slot.promptTextDigest, key + ' frozen prompt');
      same(source.frozenGenerationPayload.prompt.compilerVersion, plan.manifest.experimentalCompilerVersion, key + ' frozen compiler');
      const path = 'execution/envelopes/' + key;
      const envelope = reader.json<Envelope>('cel03Run', path + '.envelope.json');
      same(envelope.frozenPayloadDigest, slot.payloadDigest, key + ' submitted payload identity');
      same(envelope.campaignId, id, key + ' envelope campaign');
      const result = await candidate(reader, { root: 'cel03Run', prefix: 'execution/', output, frozen: source.frozenGenerationPayload, runtime, envelope, refs: evidence.registeredReferences, workflow, wireData: reader.json('cel03Run', path + '.wire-request.json'), receipt: 'execution/receipts/' + key + '.receipt.json' });
      assets.push(result);
      envelopes.push(envelope);
      memberships.push({ imageId: result.image.imageId, cohort: 'CEL03_CAMPAIGN', campaignId: id,
        context: { productId: slot.benchmarkProductId, product: slot.productIdentity, theme: slot.themeId, role: slot.effectiveRole, requestedRole: slot.requestedRole,
          restrictions: evidence.explicitRestrictions, treatment: slot.visualTreatment, mechanism: slot.dominantMechanism } });
    }
  }
  same(originalIds.size, 8, 'CEL-03 original reference inventory');
  same(new Set(assets.map(item => item.image.imageId)).size, 12, 'CEL-03 unique slot identities');
  return { assets, memberships, campaigns, envelopes, source: plan.source, timingPins: exec.slots.map(({ candidateId, inferenceSec, endToEndSec }) => ({ candidateId, inferenceSec, endToEndSec })),
    treatmentFamilies: [...new Set(plan.manifest.executionOrder.map(slot => slot.visualTreatment))].sort(),
    effectModes: plan.manifest.executionOrder.map(slot => slot.effectMode) };
}
