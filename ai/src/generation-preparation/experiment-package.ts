import sharp from 'sharp';
import { sha256, validateGenerationContext } from '../local-foundation/context';
import { groundProduct } from '../local-foundation/product-grounding';
import type { Diagnostic, LocalFoundationResult, ProductResearchEvidence } from '../local-foundation/types';
import { planShots, validateShotManifest } from './shot-planning';
import { compilePrompts, validatePromptManifest } from './prompt-compiler';
import { auditWorkflows, validateWorkflowAudit, type WorkflowAudit } from './workflow-audit';
import { PreparationError, type PromptManifest, type ShotManifest, type ShotPlanningInput } from './types';

export const FROZEN_CONTEXT_SEMANTIC_DIGEST = '3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72';
export type PackageFiles = Record<string, Uint8Array>;
export const jsonBytes = (value: unknown) => Buffer.from(JSON.stringify(value));
const jsonHash = (value: unknown) => sha256(jsonBytes(value));
export function portablePath(path: string): boolean {
  return path.length < 200 && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/.test(path)
    && path.split('/').every(part => part !== '.' && part !== '..' && !part.endsWith('.') && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}
export interface PackageBuildInput {
  input: ShotPlanningInput; contextBytes: Uint8Array; evidenceBytes: Uint8Array;
  shots: ShotManifest; prompts: PromptManifest; workflow: WorkflowAudit; probeId: string;
}
export interface ExperimentPackageManifest {
  format: 'recut-experiment-package-v1'; stage: 'S07'; experimentId: string; identityKind: 'research-package-only';
  context: ShotPlanningInput['validated']['identity']; frozenContract: { version: 'generation-context-v1'; semanticDigest: string };
  contextDigestBasis: ShotPlanningInput['validated']['digestBasis'];
  files: Record<string, { bytes: number; sha256: string }>;
  inputHashes: Record<string, string>; configuration: { probeId: string; candidateId: string | null; scope: 'offline-preparation' };
  readiness: 'LOCAL_PACKAGE_VALID'; gpuHandoff: 'CONDITIONAL' | 'BLOCKED'; issues: Diagnostic[];
  executionReady: false; runtimeTested: false; productionExportReady: false;
  rights: { offlineResearchOnly: true; externalUploadApproved: false; trainingApproved: false; publicationApproved: false };
  absentArtifacts: string[]; tools: { node: string; sharp: string; vips: string; implementation: 'recut-generation-preparation-v1' };
}
export interface PackageVerification {
  valid: boolean; readiness: 'LOCAL_PACKAGE_VALID' | 'INVALID'; gpuHandoff: 'CONDITIONAL' | 'BLOCKED'; issues: Diagnostic[];
}
function issue(code: string): Diagnostic { return { code, severity: 'error', message: code }; }
function required(condition: unknown, code: string): asserts condition { if (!condition) throw new PreparationError(code); }

function inferenceProposal(shots: ShotManifest, prompts: PromptManifest, workflow: WorkflowAudit, probeId: string) {
  const probe = shots.researchProbes.find(row => row.id === probeId);
  required(probe, 'PREP_PROBE_NOT_FOUND');
  const proposed = workflow.candidates.find(row => row.id === workflow.recommendedCandidateId);
  return { format: 'recut-inference-proposal-v1', status: 'PROPOSED_NOT_EXECUTABLE', candidateId: workflow.recommendedCandidateId,
    configuration: proposed?.configuration ?? null, probeId: probe.id, originalSceneDurationSeconds: probe.originalDurationSeconds,
    researchSamplingSpanSeconds: proposed ? (proposed.configuration.frameCount - 1) / proposed.configuration.fps : null,
    encodedDurationSeconds: proposed ? proposed.configuration.frameCount / proposed.configuration.fps : null,
    modelInput: 'assets/model-input.png', promptId: prompts.prompts.find(row => row.probeId === probe.id)?.id ?? null,
    maskUsage: 'evaluation-only', externalUploadApproved: false, gpuExecutionValidated: false,
    missingRuntimeInputs: ['immutable checkpoint revision and checksum', 'verified quantized loader/runtime graph', 'T4 memory/runtime measurements', 'image external-upload rights'] };
}

/** No video scores: these are future P0-F acceptance instructions tied to this exact shot. */
export function qualityRubric(shots: ShotManifest, prompts: PromptManifest, probeId: string) {
  const probe = shots.researchProbes.find(row => row.id === probeId);
  required(probe, 'PREP_PROBE_NOT_FOUND');
  const criteria = [
    ['product-shape', 'Product fidelity', 'Bottle shape, proportions, cap/dropper and identity remain stable.'],
    ['product-colour', 'Product fidelity', 'All source-bound bottle, cap and label colours remain preserved.'],
    ['label-logo', 'Product fidelity', 'Label/logo remain recognizable; no invented or replaced wording.'],
    ['shot-action', 'Instruction adherence', 'Correct parent shot, framing, visibility and planned visual action.'],
    ['camera-motion', 'Instruction adherence', probe.motion.description + ' ' + probe.motion.evaluation],
    ['temporal-stability', 'Temporal quality', 'Required motion is visible; no severe flicker, deformation or identity drift.'],
    ['visual-quality', 'Visual quality', 'Recognizable product, reasonable lighting and no severe halos or broken geometry.'],
    ['claims', 'Claim compliance', 'No unsupported clinical effects, invented concentrations or unapproved benefit captions.'],
    ['audio-caption', 'Audio alignment', 'Probe is product-only; approved Script audio/captions are retained for later composition only.'],
  ].map(([id, category, expected]) => ({ id, category, expected, evidence: ['planning/shot-manifest.json', 'planning/prompt-manifest.json', 'assets/prepared-reference.png', 'assets/product-mask.png'],
    method: 'manual-frame-and-playback-review', automated: false, gpuOutputRequired: true,
    pass: 'Observed output satisfies the stated expectation throughout the probe.',
    fail: 'Observed output violates an identity lock, instruction, quality or claim restriction.',
    needsReview: 'Ambiguous, unreadable or insufficient output evidence; no score is inferred.', result: 'NOT_EVALUATED' }));
  return { format: 'recut-shot-quality-rubric-v1', source: 'https://arxiv.org/html/2610.10047v1',
    scope: 'AdSpark-inspired subset; not an AdSpark-Bench reproduction', probeId, parentSceneId: probe.parentSceneId,
    promptManifestSha256: jsonHash(prompts), criteria, videoScores: null, observedCtrCvrRoas: null,
    localChecks: { method: 'automatic-manifest-and-byte-validation', checks: ['lineage', 'timing', 'claim-restrictions', 'reference-hashes'], gpuOutputRequired: false } };
}

/** Build an in-memory portable research package. Caller owns all filesystem effects. */
export async function buildExperimentPackage(input: PackageBuildInput): Promise<{ files: PackageFiles; manifest: ExperimentPackageManifest }> {
  const { shots, prompts, workflow } = input;
  required(validateShotManifest(shots, input.input).length === 0, 'PREP_S04_INVALID');
  required(validatePromptManifest(prompts, { input: input.input, shots }).length === 0, 'PREP_S05_INVALID');
  required(validateWorkflowAudit(workflow, { prompts, assets: shots.assets }).length === 0, 'PREP_S06_INVALID');
  const validated = validateGenerationContext(JSON.parse(Buffer.from(input.contextBytes).toString('utf8')), input.contextBytes);
  required(validated.identity.contextSha256 === input.input.validated.identity.contextSha256, 'PREP_CONTEXT_BYTES_MISMATCH');
  const evidence = JSON.parse(Buffer.from(input.evidenceBytes).toString('utf8')) as ProductResearchEvidence;
  required(evidence.contextSha256 === validated.identity.contextSha256 && evidence.heroSha256 === input.input.foundation.prepared.sourceSha256, 'PREP_EVIDENCE_BYTES_MISMATCH');
  const probe = shots.researchProbes.find(row => row.id === input.probeId);
  required(probe, 'PREP_PROBE_NOT_FOUND');
  const proposed = workflow.candidates.find(row => row.id === workflow.recommendedCandidateId);
  const foundation = input.input.foundation, prepared = foundation.prepared;
  const hero = foundation.intake.assets.find(row => row.id === prepared.sourceAssetId);
  required(hero, 'PREP_SOURCE_MISSING');
  const files: PackageFiles = {};
  const put = (path: string, bytes: Uint8Array) => { required(portablePath(path) && !files[path], 'PREP_PACKAGE_PATH_INVALID'); files[path] = Uint8Array.from(bytes); };
  const putJson = (path: string, value: unknown) => put(path, jsonBytes(value));
  put(shots.assets.source.path, hero.bytes);
  // Preserve the unmodified context's package-relative asset references, rooted at the package.
  for (const declaration of validated.context.assets) {
    required(declaration.reference.kind === 'package-relative', 'PREP_BACKEND_ASSET_UNSUPPORTED');
    const asset = foundation.intake.assets.find(row => row.id === declaration.id);
    if (!asset) { required(!declaration.required, 'PREP_SOURCE_MISSING'); continue; }
    if (files[declaration.reference.path]) required(sha256(files[declaration.reference.path]) === asset.sha256, 'PREP_PACKAGE_PATH_COLLISION');
    else put(declaration.reference.path, asset.bytes);
  }
  put(shots.assets.reference.path, prepared.referencePng); put(shots.assets.mask.path, prepared.maskPng);
  put('context/generation-context.json', input.contextBytes); put('context/evidence.json', input.evidenceBytes);
  putJson('context/product-grounding.json', foundation.grounding);
  putJson('context/asset-intake.json', { ...foundation.intake, assets: foundation.intake.assets.map(asset =>
    Object.fromEntries(Object.entries(asset).filter(([key]) => key !== 'bytes'))) });
  const preparedMetadata = Object.fromEntries(Object.entries(prepared).filter(([key]) => !['referencePng', 'maskPng'].includes(key)));
  putJson('context/preparation.json', preparedMetadata);
  putJson('planning/shot-manifest.json', shots); putJson('planning/prompt-manifest.json', prompts);
  putJson('workflow/workflow-audit.json', workflow);
  // A proposal is not an executable API workflow. Missing graphs/checkpoints remain explicit.
  const width = proposed?.configuration.width ?? prepared.width, height = proposed?.configuration.height ?? prepared.height;
  required(Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0 && width <= 4096 && height <= 4096, 'PREP_MODEL_DIMENSION_INVALID');
  const modelImage = await sharp(prepared.referencePng).flatten({ background: '#f2f2f2' }).toColourspace('srgb')
    .resize(width, height, { fit: 'contain', background: '#f2f2f2', kernel: 'lanczos3' }).removeAlpha().png().toBuffer();
  const modelMask = await sharp(prepared.maskPng).toColourspace('b-w')
    .resize(width, height, { fit: 'contain', background: '#000000', kernel: 'lanczos3' }).png().toBuffer();
  put('assets/model-input.png', modelImage); put('assets/model-mask.png', modelMask);
  const scale = Math.min(width / prepared.width, height / prepared.height);
  putJson('workflow/media-adaptation.json', { format: 'recut-model-media-adaptation-v1', source: shots.assets.reference,
    maskSource: shots.assets.mask, output: { path: 'assets/model-input.png', sha256: sha256(modelImage), width, height, channels: 3 },
    maskOutput: { path: 'assets/model-mask.png', sha256: sha256(modelMask), channels: 1, usage: 'evaluation-only; no model mask input assumed' },
    transform: { mode: 'contain', scale, paddingX: (width - Math.round(prepared.width * scale)) / 2,
      paddingY: (height - Math.round(prepared.height * scale)) / 2, crop: false, rgbCompositeBackground: '#f2f2f2', maskPadding: '#000000', kernel: 'lanczos3' },
    tool: { sharp: sharp.versions.sharp, vips: sharp.versions.vips } });
  putJson('workflow/inference-config.json', inferenceProposal(shots, prompts, workflow, probe.id));
  putJson('evaluation/quality-rubric.json', qualityRubric(shots, prompts, probe.id));
  const entries = Object.fromEntries(Object.keys(files).sort().map(path => [path, { bytes: files[path].byteLength, sha256: sha256(files[path]) }]));
  const manifest: ExperimentPackageManifest = { format: 'recut-experiment-package-v1', stage: 'S07',
    experimentId: 'research-' + jsonHash(entries).slice(0, 24), identityKind: 'research-package-only', context: validated.identity,
    frozenContract: { version: 'generation-context-v1', semanticDigest: FROZEN_CONTEXT_SEMANTIC_DIGEST }, contextDigestBasis: input.input.validated.digestBasis, files: entries,
    inputHashes: { context: sha256(input.contextBytes), evidence: sha256(input.evidenceBytes), source: hero.sha256,
      reference: prepared.imageSha256, mask: prepared.maskSha256, modelInput: sha256(modelImage), shots: jsonHash(shots), prompts: jsonHash(prompts), workflow: jsonHash(workflow) },
    configuration: { probeId: probe.id, candidateId: workflow.recommendedCandidateId, scope: 'offline-preparation' }, readiness: 'LOCAL_PACKAGE_VALID',
    gpuHandoff: workflow.gpuHandoff, issues: [...shots.issues, ...prompts.issues, ...workflow.issues], executionReady: false, runtimeTested: false, productionExportReady: false,
    rights: { offlineResearchOnly: true, externalUploadApproved: false, trainingApproved: false, publicationApproved: false },
    absentArtifacts: ['workflow/workflow-api.json', 'model checkpoints', 'LoRA weights', 'GPU outputs', 'execution manifest and runtime logs'],
    tools: { node: process.versions.node, sharp: sharp.versions.sharp, vips: sharp.versions.vips, implementation: 'recut-generation-preparation-v1' } };
  putJson('package-manifest.json', manifest);
  const verification = await verifyExperimentPackage(files);
  required(verification.valid, verification.issues[0]?.code ?? 'PREP_PACKAGE_INVALID');
  return { files, manifest };
}

/** Verification is filesystem-independent, rejects extra/missing files and revalidates stage semantics. */
export async function verifyExperimentPackage(files: PackageFiles): Promise<PackageVerification> {
  const issues: Diagnostic[] = [];
  try {
    required(Object.keys(files).length <= 128 && Object.values(files).every(bytes => bytes instanceof Uint8Array && bytes.byteLength <= 32 * 1024 * 1024)
      && Object.values(files).reduce((sum, bytes) => sum + bytes.byteLength, 0) <= 64 * 1024 * 1024, 'PREP_PACKAGE_SIZE_INVALID');
    // Own a byte snapshot before awaiting decoders, so concurrent caller edits cannot cross the hash check.
    files = Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, Uint8Array.from(bytes)]));
    const read = <T,>(path: string): T => { required(files[path], 'PREP_PACKAGE_FILE_MISSING'); return JSON.parse(Buffer.from(files[path]).toString('utf8')) as T; };
    const manifest = read<ExperimentPackageManifest>('package-manifest.json');
    required(JSON.stringify(Object.keys(manifest).sort()) === JSON.stringify(['format', 'stage', 'experimentId', 'identityKind', 'context',
      'frozenContract', 'contextDigestBasis', 'files', 'inputHashes', 'configuration', 'readiness', 'gpuHandoff', 'issues',
      'executionReady', 'runtimeTested', 'productionExportReady', 'rights', 'absentArtifacts', 'tools'].sort()), 'PREP_PACKAGE_FORMAT_INVALID');
    required(manifest.format === 'recut-experiment-package-v1' && manifest.stage === 'S07' && manifest.identityKind === 'research-package-only', 'PREP_PACKAGE_FORMAT_INVALID');
    required(manifest.readiness === 'LOCAL_PACKAGE_VALID' && manifest.executionReady === false && manifest.runtimeTested === false && manifest.productionExportReady === false,
      'PREP_FALSE_READINESS');
    required(manifest.rights.offlineResearchOnly === true && manifest.rights.externalUploadApproved === false && manifest.rights.trainingApproved === false && manifest.rights.publicationApproved === false,
      'PREP_RIGHTS_PROMOTION');
    required(manifest.frozenContract.version === 'generation-context-v1' && manifest.frozenContract.semanticDigest === FROZEN_CONTEXT_SEMANTIC_DIGEST, 'PREP_FROZEN_BINDING_INVALID');
    required(Object.keys(files).length === Object.keys(manifest.files).length + 1 && !('package-manifest.json' in manifest.files), 'PREP_PACKAGE_FILE_SET_INVALID');
    for (const [path, entry] of Object.entries(manifest.files)) {
      required(portablePath(path), 'PREP_PACKAGE_PATH_INVALID'); required(files[path], 'PREP_PACKAGE_FILE_MISSING');
      required(files[path].byteLength === entry.bytes && sha256(files[path]) === entry.sha256, 'PREP_PACKAGE_HASH_MISMATCH');
      if (path.endsWith('.json')) {
        const text = Buffer.from(files[path]).toString('utf8'); JSON.parse(text);
        required(!/(?:^|["\s])(?:[A-Za-z]:[\\/]|file:\/\/|\/(?:Users|home|tmp|mnt)\/)/.test(text), 'PREP_ABSOLUTE_PATH_LEAK');
        required(!/"(?:apiKey|api_key|access_token|password|secret)"\s*:/i.test(text) && !/\bsk-[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{12,}/.test(text), 'PREP_SECRET_DETECTED');
      }
    }
    required(manifest.experimentId === 'research-' + jsonHash(manifest.files).slice(0, 24), 'PREP_PACKAGE_ID_INVALID');
    const contextBytes = files['context/generation-context.json'];
    required(['supplied-bytes', 'json-serialization'].includes(manifest.contextDigestBasis), 'PREP_CONTEXT_DIGEST_BASIS_INVALID');
    const parsedContext = read('context/generation-context.json');
    const validated = validateGenerationContext(parsedContext, manifest.contextDigestBasis === 'supplied-bytes' ? contextBytes : undefined);
    required(jsonHash(validated.identity) === jsonHash(manifest.context), 'PREP_PACKAGE_CONTEXT_MISMATCH');
    const shots = read<ShotManifest>('planning/shot-manifest.json'), prompts = read<PromptManifest>('planning/prompt-manifest.json');
    const workflow = read<WorkflowAudit>('workflow/workflow-audit.json');
    const intake = read<LocalFoundationResult['intake']>('context/asset-intake.json');
    intake.assets = intake.assets.map(asset => ({ ...asset, bytes: files[asset.sourceReference] }));
    required(intake.assets.every(asset => asset.bytes), 'PREP_SOURCE_MISSING');
    const metadata = read<Omit<LocalFoundationResult['prepared'], 'referencePng' | 'maskPng'>>('context/preparation.json');
    const foundation: LocalFoundationResult = { context: validated.identity, intake,
      prepared: { ...metadata, referencePng: files[shots.assets.reference.path], maskPng: files[shots.assets.mask.path] },
      grounding: read('context/product-grounding.json'), technicalStatus: 'PASS', creativeReadiness: shots.readiness, productionExportReady: false };
    const input = { validated, foundation };
    issues.push(...validateShotManifest(shots, input), ...validatePromptManifest(prompts, { input, shots }), ...validateWorkflowAudit(workflow, { prompts, assets: shots.assets }));
    required(jsonHash(manifest.configuration) === jsonHash({ probeId: manifest.configuration.probeId,
      candidateId: workflow.recommendedCandidateId, scope: 'offline-preparation' })
      && shots.researchProbes.some(row => row.id === manifest.configuration.probeId), 'PREP_PACKAGE_CONFIG_MISMATCH');
    required(jsonHash(manifest.issues) === jsonHash([...shots.issues, ...prompts.issues, ...workflow.issues]), 'PREP_PACKAGE_ISSUES_MISMATCH');
    const evidence = read<ProductResearchEvidence>('context/evidence.json');
    try {
      required(jsonHash(groundProduct({ validated, intake, prepared: foundation.prepared, evidence,
        observations: foundation.grounding.observations })) === jsonHash(foundation.grounding), 'PREP_GROUNDING_REPLAY_MISMATCH');
    } catch { throw new PreparationError('PREP_GROUNDING_REPLAY_MISMATCH'); }
    required(manifest.gpuHandoff === workflow.gpuHandoff, 'PREP_FALSE_READINESS');
    const config = read<{ status: string; externalUploadApproved: boolean; gpuExecutionValidated: boolean; modelInput: string; configuration: unknown }>('workflow/inference-config.json');
    required(config.status === 'PROPOSED_NOT_EXECUTABLE' && config.externalUploadApproved === false && config.gpuExecutionValidated === false && files[config.modelInput], 'PREP_INFERENCE_CONFIG_INVALID');
    const candidate = workflow.candidates.find(row => row.id === workflow.recommendedCandidateId);
    required(jsonHash(config.configuration) === jsonHash(candidate?.configuration ?? null), 'PREP_MODEL_CONFIG_MISMATCH');
    required(jsonHash(config) === jsonHash(inferenceProposal(shots, prompts, workflow, manifest.configuration.probeId)), 'PREP_INFERENCE_CONFIG_INVALID');
    required(sha256(files[shots.assets.source.path]) === foundation.prepared.sourceSha256, 'PREP_SOURCE_COPY_MISMATCH');
    for (const asset of validated.context.assets) {
      if (asset.reference.kind === 'package-relative' && asset.required)
        required(files[asset.reference.path] && sha256(files[asset.reference.path]) === asset.sha256, 'PREP_DECLARED_ASSET_MISMATCH');
    }
    const modelWidth = candidate?.configuration.width ?? metadata.width, modelHeight = candidate?.configuration.height ?? metadata.height;
    // Full bounded decode proves that hash-consistent PNG headers do not hide truncated media.
    for (const bytes of [...intake.assets.map(asset => asset.bytes), foundation.prepared.referencePng,
      foundation.prepared.maskPng, files['assets/model-input.png'], files['assets/model-mask.png']]) {
      try { await sharp(bytes, { limitInputPixels: 16 * 1024 * 1024, failOn: 'warning' }).raw().toBuffer(); }
      catch { throw new PreparationError('PREP_MEDIA_DECODE_INVALID'); }
    }
    for (const [path, colourType] of [['assets/model-input.png', 2], ['assets/model-mask.png', 0]] as const) {
      const bytes = Buffer.from(files[path]);
      required(bytes.length > 33 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        && bytes.toString('ascii', 12, 16) === 'IHDR' && bytes.readUInt32BE(16) === modelWidth && bytes.readUInt32BE(20) === modelHeight
        && bytes[24] === 8 && bytes[25] === colourType, 'PREP_MODEL_MEDIA_INVALID');
    }
    const adaptation = read<{ source: unknown; maskSource: unknown; output: { path: string; sha256: string; width: number; height: number; channels: number };
      maskOutput: { path: string; sha256: string; channels: number; usage: string }; transform: { mode: string; scale: number; crop: boolean; rgbCompositeBackground: string; maskPadding: string; kernel: string; paddingX: number; paddingY: number } }>('workflow/media-adaptation.json');
    const scale = Math.min(modelWidth / metadata.width, modelHeight / metadata.height);
    required(jsonHash(adaptation.source) === jsonHash(shots.assets.reference) && jsonHash(adaptation.maskSource) === jsonHash(shots.assets.mask)
      && adaptation.output.path === 'assets/model-input.png' && adaptation.output.sha256 === sha256(files['assets/model-input.png'])
      && adaptation.output.width === modelWidth && adaptation.output.height === modelHeight && adaptation.output.channels === 3
      && adaptation.maskOutput.path === 'assets/model-mask.png' && adaptation.maskOutput.sha256 === sha256(files['assets/model-mask.png'])
      && adaptation.maskOutput.channels === 1 && adaptation.maskOutput.usage === 'evaluation-only; no model mask input assumed'
      && adaptation.transform.mode === 'contain' && adaptation.transform.crop === false && adaptation.transform.scale === scale
      && adaptation.transform.paddingX === (modelWidth - Math.round(metadata.width * scale)) / 2
      && adaptation.transform.paddingY === (modelHeight - Math.round(metadata.height * scale)) / 2
      && adaptation.transform.rgbCompositeBackground === '#f2f2f2' && adaptation.transform.maskPadding === '#000000'
      && adaptation.transform.kernel === 'lanczos3', 'PREP_ADAPTATION_INVALID');
    const expectedImage = await sharp(foundation.prepared.referencePng).flatten({ background: '#f2f2f2' }).toColourspace('srgb')
      .resize(modelWidth, modelHeight, { fit: 'contain', background: '#f2f2f2', kernel: 'lanczos3' }).removeAlpha().png().toBuffer();
    const expectedMask = await sharp(foundation.prepared.maskPng).toColourspace('b-w')
      .resize(modelWidth, modelHeight, { fit: 'contain', background: '#000000', kernel: 'lanczos3' }).png().toBuffer();
    required(sha256(expectedImage) === sha256(files['assets/model-input.png']) && sha256(expectedMask) === sha256(files['assets/model-mask.png']),
      'PREP_MEDIA_TRANSFORM_MISMATCH');
    required(jsonHash(read('evaluation/quality-rubric.json')) === jsonHash(qualityRubric(shots, prompts, manifest.configuration.probeId)), 'PREP_RUBRIC_INVALID');
    const hashes = { context: sha256(contextBytes), evidence: sha256(files['context/evidence.json']), source: foundation.prepared.sourceSha256,
      reference: foundation.prepared.imageSha256, mask: foundation.prepared.maskSha256, modelInput: sha256(files['assets/model-input.png']), shots: jsonHash(shots), prompts: jsonHash(prompts), workflow: jsonHash(workflow) };
    required(jsonHash(hashes) === jsonHash(manifest.inputHashes), 'PREP_INPUT_HASH_BINDING_INVALID');
    // Deterministic recompilation prevents a rehashed edit from silently changing derived planning.
    required(jsonHash(planShots(input)) === jsonHash(shots) && jsonHash(compilePrompts({ input, shots })) === jsonHash(prompts), 'PREP_RECOMPILE_MISMATCH');
    required(jsonHash(auditWorkflows({ prompts, assets: shots.assets })) === jsonHash(workflow), 'PREP_AUDIT_RECOMPILE_MISMATCH');
    return { valid: issues.length === 0, readiness: issues.length ? 'INVALID' : 'LOCAL_PACKAGE_VALID', gpuHandoff: issues.length ? 'BLOCKED' : workflow.gpuHandoff, issues };
  } catch (error) { issues.push(issue(error instanceof PreparationError ? error.code : 'PREP_PACKAGE_MALFORMED')); }
  return { valid: false, readiness: 'INVALID', gpuHandoff: 'BLOCKED', issues };
}
