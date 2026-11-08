import { isDeepStrictEqual } from 'node:util';
import { sha256 } from '../local-foundation/context';
import type { Diagnostic } from '../local-foundation/types';
import { PreparationError, type PreparedAssetReferences, type PromptManifest, type StageHeader } from './types';

export type WorkflowFamily = 'WAN2.2-TI2V-5B' | 'LTX-2.3';
export interface WorkflowEvidence {
  classification: 'VERIFIED' | 'INFERRED' | 'PROPOSED' | 'TODO VERIFY' | 'BLOCKED';
  kind: 'official-metadata' | 'repository-inventory' | 'proposal' | 'supplied-static-graph';
  url: string | null; revision: string | null; statement: string;
}
export interface WorkflowConfiguration {
  width: number; height: number; fps: number; frameCount: number; seed: number;
  conditioning: 'image-to-video' | 'text-to-video'; sampler: string | null; scheduler: string | null;
  steps: number | null; guidanceScale: number | null; shift: number | null;
  precision: string | null; checkpoint: string | null; checkpointRevision: string | null;
  referencePath: string; maskPath: string; maskConditioning: boolean;
  compositeBackground: string; referenceChannels: 3; maskChannels: 1;
  cpuOffload: boolean; textEncoderOnCpu: boolean; attention: string | null;
  negativePromptSupport: 'official-interface-metadata-only' | 'TODO VERIFY';
}
export interface WorkflowCheckpoint {
  modelId: string; revision: string; path: string; sha256: string; architecture: string; precision: string;
  tensors?: Record<string, number[]>;
}
export interface WorkflowLora {
  modelId: string; baseModelId: string; baseRevision: string; architecture: string;
  sha256: string; loader: string; licenseUrl: string | null;
  /** Exact target tensor names/shapes inspected from metadata, not guessed from the filename. */
  targetTensors: Record<string, number[]>;
}
export interface WorkflowGraphEvidence {
  api: unknown;
  /** Caller-inspected ComfyUI object_info excerpts; no definitions are invented by this audit. */
  nodeDefinitions?: Record<string, { input: { required?: Record<string, unknown>; optional?: Record<string, unknown> }; output: string[] }>;
  bindings: { modelLoader: string; imageLoader: string; conditioning: string; sampler: string; output: string; loraLoader?: string;
    checkpointInput: string; imageInput: string; imageConditioningInput: string; samplerConditioningInput: string };
  requiredCustomNodes: string[]; installedCustomNodes: string[]; definitionsRevision: string | null;
  controlBindings?: Partial<Record<'width' | 'height' | 'fps' | 'frameCount' | 'seed' | 'sampler' | 'scheduler' | 'steps', { node: string; input: string }>>;
}
export interface WorkflowCandidate {
  id: string; family: WorkflowFamily; modelId: string; architecture: string;
  configuration: WorkflowConfiguration; checkpoint: WorkflowCheckpoint | null; lora: WorkflowLora | null;
  loraRequired: boolean; graph: WorkflowGraphEvidence | null; evidence: WorkflowEvidence[];
  resources: { targetDevice: string; targetVramGiB: number; officialMinimumVramGiB: number | null;
    measuredPeakVramGiB: null; runtimeTested: false };
  researchPriority: boolean;
}
export interface WorkflowCandidateAudit extends WorkflowCandidate {
  metadataStatus: 'METADATA_VALIDATED' | 'TODO VERIFY';
  staticWorkflowStatus: 'STATIC_WORKFLOW_VALIDATED' | 'TODO VERIFY' | 'BLOCKED';
  compatibility: 'COMPATIBILITY_CONDITIONAL' | 'GPU_PREFLIGHT_BLOCKED';
  gpuPreflight: 'GPU_PREFLIGHT_BLOCKED'; runtimeStatus: 'RUNTIME_NOT_TESTED'; runnableArtifact: false;
  samplingSpanSeconds: number | null; encodedDurationSeconds: number | null;
  issues: Diagnostic[]; adaptations: string[];
}
export interface WorkflowAuditInput { prompts: PromptManifest; assets: PreparedAssetReferences; candidates?: WorkflowCandidate[] }
export interface WorkflowAudit extends StageHeader {
  stage: 'S06'; format: 'recut-workflow-audit-v1'; candidates: WorkflowCandidateAudit[];
  recommendedCandidateId: string | null; gpuHandoff: 'CONDITIONAL' | 'BLOCKED'; runtimeTested: false;
}

const baseConfiguration: WorkflowConfiguration = { width: 704, height: 1280, fps: 24, frameCount: 121, seed: 42,
  conditioning: 'image-to-video', sampler: 'unipc', scheduler: 'flow-matching', steps: 50, guidanceScale: 5, shift: 5,
  precision: null, checkpoint: null, checkpointRevision: null, referencePath: 'assets/model-input.png', maskPath: 'assets/model-mask.png',
  maskConditioning: false, compositeBackground: '#f2f2f2', referenceChannels: 3, maskChannels: 1,
  cpuOffload: true, textEncoderOnCpu: true, attention: null, negativePromptSupport: 'official-interface-metadata-only' };

function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(immutable); Object.freeze(value);
  }
  return value;
}

/** Source inspection on 2026-10-27. No network or filesystem operation occurs at runtime.
 * Local inventory found no checkpoints, LoRAs or API graphs; upstream metadata is not local/runtime evidence. */
export const DEFAULT_WORKFLOW_CANDIDATES: readonly WorkflowCandidate[] = immutable<WorkflowCandidate[]>([
  { id: 'wan22-ti2v5b-research-proposal', family: 'WAN2.2-TI2V-5B', modelId: 'Wan-AI/Wan2.2-TI2V-5B', architecture: 'WanTI2V-5B',
    configuration: { ...baseConfiguration, precision: 'UNRESOLVED_QUANTIZED' }, checkpoint: null, lora: null,
    loraRequired: false, graph: null, researchPriority: true,
    resources: { targetDevice: 'Kaggle T4 (proposed, allocation unverified)', targetVramGiB: 16, officialMinimumVramGiB: 24,
      measuredPeakVramGiB: null, runtimeTested: false }, evidence: [
      { classification: 'VERIFIED', kind: 'official-metadata', url: 'https://github.com/Wan-Video/Wan2.2/blob/main/README.md',
        revision: 'main inspected 2026-10-27; upstream HEAD UI 1ea34ff',
        statement: 'Official TI2V-5B guidance lists 704x1280 or 1280x704, 24 fps and at least 24 GB VRAM with model offload/dtype conversion/T5 on CPU. This does not establish T4 feasibility.' },
      { classification: 'VERIFIED', kind: 'official-metadata', url: 'https://raw.githubusercontent.com/Wan-Video/Wan2.2/1ea34ff/wan/configs/wan_ti2v_5B.py',
        revision: '1ea34ff', statement: 'Inspected TI2V config: 121 frames, 24 fps, 50 steps, guidance 5 and shift 5; VAE stride4x16x16. These are upstream settings, not a local quantized checkpoint.' },
      { classification: 'VERIFIED', kind: 'official-metadata', url: 'https://raw.githubusercontent.com/Wan-Video/Wan2.2/main/wan/textimage2video.py',
        revision: 'main inspected 2026-10-27', statement: 'WanTI2V image input is three-channel RGB; img selects image conditioning and n_prompt accepts a negative prompt. The loader/quantization backend must still be established.' },
      { classification: 'PROPOSED', kind: 'proposal', url: null, revision: null,
        statement: 'Research-first candidate only: a suitable quantized checkpoint, exact loader and attention backend must be selected and measured on the allocated device. No prior T4 experiment files were found or assumed.' },
    ] },
  { id: 'ltx23-product-ad-lora-unverified', family: 'LTX-2.3', modelId: 'Lightricks/LTX-2.3', architecture: 'LTX-2.3-22B',
    configuration: { ...baseConfiguration, sampler: null, scheduler: null, steps: null, guidanceScale: null, shift: null, precision: 'bf16', negativePromptSupport: 'TODO VERIFY' },
    checkpoint: null, lora: null, loraRequired: true, graph: null, researchPriority: false,
    resources: { targetDevice: 'Kaggle T4 (proposed, allocation unverified)', targetVramGiB: 16, officialMinimumVramGiB: null,
      measuredPeakVramGiB: null, runtimeTested: false }, evidence: [
      { classification: 'VERIFIED', kind: 'official-metadata', url: 'https://huggingface.co/Lightricks/LTX-2.3',
        revision: 'c1521179de480464f366a98a9d9b2acc4cc097b9 (HF API metadata; current card inspected, pinned card fetch unavailable)',
        statement: 'Official card identifies 22B dev/bf16 and distilled variants, dimensions divisible by32 and8k+1 frames. Published distillation LoRAs do not establish a product-ad-style LoRA or its tensor compatibility. Community licence requires separate usage review.' },
      { classification: 'VERIFIED', kind: 'official-metadata', url: 'https://raw.githubusercontent.com/Lightricks/LTX-2/main/README.md',
        revision: 'main inspected 2026-10-27; upstream HEAD UI e98f6d9',
        statement: 'Official code documentation separates model versions and says LoRAs require their trained base model. No specific product-ad adapter, loader, tensor keys/shapes, licence approval or measured T4 memory is established.' },
    ] },
]);

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = (value: unknown, min = 1) => Number.isSafeInteger(value) && Number(value) >= min;
const safePath = (value: unknown): value is string => text(value) && /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(value)
  && !value.split('/').some(part => part.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
const issue = (code: string, message: string, severity: Diagnostic['severity'] = 'error'): Diagnostic => ({ code, severity, message });
const contentHash = (value: unknown) => sha256(JSON.stringify(value));

function inputIssues(input: WorkflowAuditInput): Diagnostic[] {
  if (!record(input) || !record(input.prompts) || !record(input.assets)) throw new PreparationError('S06_INPUT_INVALID');
  const { prompts, assets } = input, issues: Diagnostic[] = [];
  if (prompts.stage !== 'S05' || prompts.format !== 'recut-prompt-manifest-v1' || !record(prompts.context)
    || !digest(prompts.context.contextSha256) || !record(prompts.anchor) || !Array.isArray(prompts.prompts))
    throw new PreparationError('S06_PROMPT_MANIFEST_INVALID');
  if (!record(assets.source) || !record(assets.reference) || !record(assets.mask)) throw new PreparationError('S06_ASSETS_INVALID');
  if (![assets.source, assets.reference, assets.mask].every(asset => safePath(asset.path) && digest(asset.sha256)))
    issues.push(issue('S06_ASSET_REFERENCE_INVALID', 'Prepared assets need safe package-relative paths and exact byte hashes.'));
  if (assets.reference.mediaType !== 'image/png' || assets.reference.channels !== 4 || assets.mask.mediaType !== 'image/png'
    || assets.mask.channels !== 3 || assets.mask.meaning !== 'equal-rgb-alpha-intensity')
    issues.push(issue('S06_INPUT_MEDIA_UNSUPPORTED', 'Expected the unchanged P0-D RGBA reference and equal-channel RGB alpha-intensity mask.'));
  if (![assets.reference.width, assets.reference.height, assets.mask.width, assets.mask.height].every(value => integer(value))
    || assets.reference.width !== assets.mask.width || assets.reference.height !== assets.mask.height)
    issues.push(issue('S06_ASSET_DIMENSIONS_INVALID', 'Reference and mask dimensions must be positive and aligned.'));
  if (prompts.anchor.sourceImageSha256 !== assets.source.sha256 || prompts.anchor.preparedImageSha256 !== assets.reference.sha256
    || prompts.anchor.foreground.referencePath !== assets.reference.path || prompts.anchor.foreground.maskPath !== assets.mask.path
    || prompts.prompts.some(prompt => prompt.reference.path !== assets.reference.path || prompt.reference.sha256 !== assets.reference.sha256
      || prompt.reference.maskPath !== assets.mask.path || prompt.reference.maskSha256 !== assets.mask.sha256))
    issues.push(issue('S06_PROMPT_ASSET_MISMATCH', 'Prompt identity and conditioning references must bind the same prepared bytes.'));
  if (prompts.readiness === 'BLOCKED') issues.push(issue('S06_UPSTREAM_BLOCKED', 'Upstream prompt preparation is blocked.'));
  return issues;
}

function inspectGraph(candidate: WorkflowCandidate, issues: Diagnostic[]): WorkflowCandidateAudit['staticWorkflowStatus'] {
  const graph = candidate.graph;
  if (!graph) { issues.push(issue('S06_GRAPH_MISSING', 'No actual API graph was supplied; proposed configuration is not a runnable workflow.')); return 'TODO VERIFY'; }
  if (!record(graph.api) || Object.keys(graph.api).length === 0 || Object.keys(graph.api).length > 1024) {
    issues.push(issue('S06_GRAPH_INVALID', 'Expected an actual ComfyUI API node map, not a UI graph or proposal.')); return 'BLOCKED';
  }
  const nodes = graph.api, errorsBefore = issues.length;
  let definitionsComplete = !!graph.nodeDefinitions && text(graph.definitionsRevision);
  const edges = new Map<string, string[]>();
  for (const [id, node] of Object.entries(nodes)) {
    if (!record(node) || !text(node.class_type) || !record(node.inputs)) {
      issues.push(issue('S06_GRAPH_INVALID', `Node ${id} lacks a class_type/input map.`)); continue;
    }
    const definition = graph.nodeDefinitions?.[node.class_type];
    if (!definition || !record(definition.input) || !Array.isArray(definition.output)) {
      definitionsComplete = false; issues.push(issue('S06_NODE_DEFINITION_MISSING', `Node definitions unavailable for ${node.class_type}.`));
    } else {
      const allowed = { ...definition.input.required, ...definition.input.optional }, inputs = node.inputs;
      if (Object.keys(inputs).some(name => !Object.hasOwn(allowed, name))
        || Object.keys(definition.input.required ?? {}).some(name => !Object.hasOwn(inputs, name)))
        issues.push(issue('S06_NODE_INPUT_INVALID', `Node ${id} does not match supplied object_info input names.`));
      for (const [name, value] of Object.entries(inputs)) {
        const specification = allowed[name];
        const type = Array.isArray(specification) ? specification[0] : undefined;
        const options = Array.isArray(specification) && record(specification[1]) ? specification[1] : {};
        if (Array.isArray(value)) {
          if (value.length !== 2 || !text(value[0]) || !integer(value[1], 0)) continue;
          const upstream = nodes[value[0]];
          const outputType = record(upstream) && text(upstream.class_type) ? graph.nodeDefinitions?.[upstream.class_type]?.output[value[1]] : undefined;
          if (!text(type) || type === '*' || !text(outputType) || outputType === '*') {
            definitionsComplete = false; issues.push(issue('S06_NODE_TYPE_UNVERIFIED', `Connection type for ${id}.${name} is unavailable or wildcard.`, 'warning'));
          } else if (type !== outputType) issues.push(issue('S06_CONNECTION_TYPE_MISMATCH', `Connection ${id}.${name} expects ${type}, received ${outputType}.`));
        } else {
          let valid: boolean | undefined;
          if (Array.isArray(type)) valid = type.includes(value);
          else if (type === 'INT') valid = Number.isSafeInteger(value);
          else if (type === 'FLOAT') valid = typeof value === 'number' && Number.isFinite(value);
          else if (type === 'STRING') valid = typeof value === 'string';
          else if (type === 'BOOLEAN') valid = typeof value === 'boolean';
          if (valid === true && typeof value === 'number') {
            if (typeof options.min === 'number' && value < options.min || typeof options.max === 'number' && value > options.max) valid = false;
          }
          if (valid === false) issues.push(issue('S06_NODE_VALUE_INVALID', `Widget value ${id}.${name} violates inspected primitive/enum/range metadata.`));
          else if (valid === undefined) {
            definitionsComplete = false; issues.push(issue('S06_NODE_TYPE_UNVERIFIED', `Literal input semantics for ${id}.${name} are not established.`, 'warning'));
          }
        }
      }
    }
    const dependencies: string[] = [];
    for (const value of Object.values(node.inputs)) if (Array.isArray(value)) {
      if (value.length !== 2 || !text(value[0]) || !integer(value[1], 0) || !Object.hasOwn(nodes, value[0])) {
        issues.push(issue('S06_DANGLING_CONNECTION', `Node ${id} has an invalid API connection.`)); continue;
      }
      dependencies.push(value[0]);
      const upstream = nodes[value[0]];
      const outputs = record(upstream) && text(upstream.class_type) && graph.nodeDefinitions?.[upstream.class_type]?.output;
      if (outputs && value[1] >= outputs.length) issues.push(issue('S06_DANGLING_CONNECTION', `Node ${id} references an unavailable output slot.`));
    }
    edges.set(id, dependencies);
  }
  const visiting = new Set<string>(), visited = new Set<string>();
  const cycles = (id: string): boolean => {
    if (visiting.has(id)) return true; if (visited.has(id)) return false;
    visiting.add(id); if ((edges.get(id) ?? []).some(cycles)) return true;
    visiting.delete(id); visited.add(id); return false;
  };
  if ([...edges.keys()].some(cycles)) issues.push(issue('S06_GRAPH_CYCLE', 'API graph contains a dependency cycle.'));
  const dependsOn = (from: string, target: string, seen = new Set<string>()): boolean => {
    if (from === target) return true; if (seen.has(from)) return false; seen.add(from);
    return (edges.get(from) ?? []).some(id => dependsOn(id, target, seen));
  };
  if (!Array.isArray(graph.requiredCustomNodes) || !Array.isArray(graph.installedCustomNodes)
    || graph.requiredCustomNodes.some(name => !graph.installedCustomNodes.includes(name)))
    issues.push(issue('S06_CUSTOM_NODE_MISSING', 'Required custom node installation is absent or unverified.'));
  const b = graph.bindings;
  if (!record(b) || ![b.modelLoader, b.imageLoader, b.conditioning, b.sampler, b.output].every(id => text(id) && Object.hasOwn(nodes, id))) {
    issues.push(issue('S06_CONDITIONING_INVALID', 'Explicit loader/image/conditioning/sampler/output bindings are missing.'));
  } else {
    const nodeInput = (id: string, name: string): unknown => record(nodes[id]) && record(nodes[id].inputs) ? nodes[id].inputs[name] : undefined;
    const connected = (value: unknown, id: string) => Array.isArray(value) && text(value[0]) && dependsOn(value[0], id);
    if (candidate.configuration.conditioning !== 'image-to-video'
      || nodeInput(b.imageLoader, b.imageInput) !== candidate.configuration.referencePath
      || !connected(nodeInput(b.conditioning, b.imageConditioningInput), b.imageLoader)
      || !connected(nodeInput(b.sampler, b.samplerConditioningInput), b.conditioning)
      || !dependsOn(b.sampler, b.modelLoader) || !dependsOn(b.output, b.sampler))
      issues.push(issue('S06_CONDITIONING_INVALID', 'The inspected graph does not establish the proposed image/model/conditioning/output path.'));
    if (!candidate.checkpoint || nodeInput(b.modelLoader, b.checkpointInput) !== candidate.checkpoint.path)
      issues.push(issue('S06_LOADER_MISMATCH', 'Graph loader checkpoint does not match inspected checkpoint metadata.'));
    const loraNode = b.loraLoader ? nodes[b.loraLoader] : undefined;
    if (candidate.lora && (!b.loraLoader || !record(loraNode) || loraNode.class_type !== candidate.lora.loader
      || !dependsOn(b.sampler, b.loraLoader) || !dependsOn(b.loraLoader, b.modelLoader)))
      issues.push(issue('S06_LORA_INCOMPATIBLE', 'LoRA loader does not participate in the inspected base-model-to-sampler path.'));
    for (const key of ['width', 'height', 'fps', 'frameCount', 'seed', 'sampler', 'scheduler', 'steps'] as const) {
      const binding = graph.controlBindings?.[key];
      if (!binding) {
        definitionsComplete = false; issues.push(issue('S06_GRAPH_CONTROLS_UNVERIFIED', `No graph binding establishes ${key}.`));
      } else if (!text(binding.node) || !text(binding.input) || !dependsOn(b.output, binding.node)
        || !isDeepStrictEqual(nodeInput(binding.node, binding.input), candidate.configuration[key]))
        issues.push(issue('S06_GRAPH_CONTROL_MISMATCH', `Graph ${key} differs from the proposed configuration or is disconnected.`));
    }
  }
  return issues.slice(errorsBefore).some(item => !['S06_NODE_DEFINITION_MISSING', 'S06_GRAPH_CONTROLS_UNVERIFIED', 'S06_NODE_TYPE_UNVERIFIED'].includes(item.code))
    ? 'BLOCKED' : definitionsComplete ? 'STATIC_WORKFLOW_VALIDATED' : 'TODO VERIFY';
}

function inspectCandidate(candidate: WorkflowCandidate): WorkflowCandidateAudit {
  if (!record(candidate) || !text(candidate.id) || !['WAN2.2-TI2V-5B', 'LTX-2.3'].includes(candidate.family)
    || !record(candidate.configuration) || !record(candidate.resources) || !Array.isArray(candidate.evidence))
    throw new PreparationError('S06_CANDIDATE_INVALID');
  const configuration = candidate.configuration, issues: Diagnostic[] = [];
  const expectedModel = candidate.family === 'WAN2.2-TI2V-5B' ? 'Wan-AI/Wan2.2-TI2V-5B' : 'Lightricks/LTX-2.3';
  if (candidate.modelId !== expectedModel) issues.push(issue('S06_CHECKPOINT_IDENTITY_MISMATCH', 'Candidate model identity does not match its exact family.'));
  if (!integer(configuration.fps) || configuration.fps > 120 || candidate.family === 'WAN2.2-TI2V-5B' && configuration.fps !== 24 || !integer(configuration.frameCount, 2)
    || (configuration.frameCount - 1) % (candidate.family === 'WAN2.2-TI2V-5B' ? 4 : 8) !== 0 || !integer(configuration.seed, 0))
    issues.push(issue('S06_FRAME_CONFIG_INVALID', 'FPS, seed and model-specific temporal frame alignment must be valid.'));
  if (!integer(configuration.width) || !integer(configuration.height)
    || candidate.family === 'WAN2.2-TI2V-5B' && ![[704, 1280], [1280, 704]].some(([w, h]) => w === configuration.width && h === configuration.height)
    || candidate.family === 'LTX-2.3' && (configuration.width % 32 !== 0 || configuration.height % 32 !== 0))
    issues.push(issue('S06_RESOLUTION_INVALID', 'Resolution is incompatible with inspected model metadata.'));
  if (configuration.conditioning !== 'image-to-video' || !safePath(configuration.referencePath) || !safePath(configuration.maskPath)
    || configuration.referencePath === configuration.maskPath || configuration.maskConditioning !== false)
    issues.push(issue('S06_CONDITIONING_INVALID', 'Product conditioning requires a separate RGB image; no mask-conditioning support is established.'));
  if (configuration.referenceChannels !== 3 || configuration.maskChannels !== 1 || !/^#[a-f0-9]{6}$/i.test(configuration.compositeBackground))
    issues.push(issue('S06_MODEL_MEDIA_INVALID', 'RGB composite and evaluation-only grayscale mask adaptation must be explicit.'));
  const checkpoint = candidate.checkpoint;
  if (!checkpoint) issues.push(issue('S06_CHECKPOINT_MISSING', 'Exact local checkpoint/quantization/revision/checksum metadata is absent.'));
  else if (!digest(checkpoint.sha256) || !text(checkpoint.revision) || !safePath(checkpoint.path)
    || checkpoint.modelId !== candidate.modelId || checkpoint.architecture !== candidate.architecture
    || checkpoint.precision !== configuration.precision || configuration.checkpoint !== checkpoint.path
    || configuration.checkpointRevision !== checkpoint.revision)
    issues.push(issue('S06_CHECKPOINT_IDENTITY_MISMATCH', 'Checkpoint identity, precision, revision and configuration must agree.'));
  if (!text(configuration.precision) || /UNRESOLVED/i.test(configuration.precision))
    issues.push(issue('S06_PRECISION_UNVERIFIED', 'Exact quantization and its supported loader/attention backend are not established.'));
  if (!text(configuration.sampler) || !text(configuration.scheduler) || !integer(configuration.steps))
    issues.push(issue('S06_SAMPLER_UNVERIFIED', 'Exact sampler, scheduler and steps need model/loader evidence.'));
  if (candidate.family === 'WAN2.2-TI2V-5B' && (!['unipc', 'dpm++'].includes(configuration.sampler ?? '')
    || configuration.scheduler !== 'flow-matching' || !Number.isFinite(configuration.guidanceScale) || Number(configuration.guidanceScale) < 0
    || !Number.isFinite(configuration.shift) || Number(configuration.shift) <= 0))
    issues.push(issue('S06_SAMPLER_UNSUPPORTED', 'WAN sampler/scheduler/guidance/shift differ from the inspected official interface.'));
  if (candidate.loraRequired && !candidate.lora) issues.push(issue('S06_LORA_MISSING', 'No exact product-ad-style LoRA metadata was supplied.'));
  if (candidate.lora) {
    const lora = candidate.lora, targets = lora.targetTensors;
    if (!checkpoint || !digest(lora.sha256) || lora.baseModelId !== candidate.modelId || lora.baseRevision !== checkpoint.revision
      || lora.architecture !== checkpoint.architecture || !text(lora.loader) || !text(lora.licenseUrl)
      || !record(targets) || Object.keys(targets).length === 0 || !checkpoint.tensors
      || Object.entries(targets).some(([name, shape]) => !Array.isArray(shape) || !shape.every(value => integer(value))
        || !isDeepStrictEqual(shape, checkpoint.tensors?.[name])))
      issues.push(issue('S06_LORA_INCOMPATIBLE', 'LoRA base/revision/architecture/target tensors/loader/licence compatibility is unverified or mismatched.'));
  }
  const r = candidate.resources;
  if (!Number.isFinite(r.targetVramGiB) || r.targetVramGiB <= 0 || r.measuredPeakVramGiB !== null || r.runtimeTested !== false)
    issues.push(issue('S06_RUNTIME_CLAIM_FORBIDDEN', 'This offline audit cannot establish measured VRAM or GPU execution.'));
  if (candidate.family === 'WAN2.2-TI2V-5B' && r.targetVramGiB < 24)
    issues.push(issue('S06_VRAM_BELOW_OFFICIAL_FLOOR', 'Proposed 16 GB T4 is below the official 24 GB path; quantized feasibility remains a separate unmeasured hypothesis.'));
  issues.push(issue('S06_VRAM_UNMEASURED', 'Peak VRAM, exact runtime packages and allocated GPU remain unmeasured.', 'warning'));
  issues.push(issue('S06_LOADER_CAPABILITIES_UNVERIFIED', 'Static input names and connections do not establish real precision/quantization, VAE/text encoder or kernel compatibility.', 'warning'));
  const staticWorkflowStatus = inspectGraph(candidate, issues);
  const malformed = issues.some(item => ['S06_FRAME_CONFIG_INVALID', 'S06_RESOLUTION_INVALID', 'S06_CONDITIONING_INVALID',
    'S06_MODEL_MEDIA_INVALID', 'S06_CHECKPOINT_IDENTITY_MISMATCH', 'S06_RUNTIME_CLAIM_FORBIDDEN', 'S06_GRAPH_INVALID',
    'S06_DANGLING_CONNECTION', 'S06_NODE_INPUT_INVALID', 'S06_GRAPH_CYCLE', 'S06_LOADER_MISMATCH', 'S06_GRAPH_CONTROL_MISMATCH',
    'S06_LORA_INCOMPATIBLE', 'S06_CUSTOM_NODE_MISSING', 'S06_SAMPLER_UNSUPPORTED', 'S06_CONNECTION_TYPE_MISMATCH', 'S06_NODE_VALUE_INVALID'].includes(item.code));
  const metadata = candidate.evidence.some(item => item.classification === 'VERIFIED' && item.kind === 'official-metadata'
    && text(item.url) && text(item.revision));
  return structuredClone({ ...candidate, metadataStatus: metadata ? 'METADATA_VALIDATED' : 'TODO VERIFY', staticWorkflowStatus,
    compatibility: candidate.researchPriority && metadata && !malformed ? 'COMPATIBILITY_CONDITIONAL' : 'GPU_PREFLIGHT_BLOCKED',
    gpuPreflight: 'GPU_PREFLIGHT_BLOCKED', runtimeStatus: 'RUNTIME_NOT_TESTED', runnableArtifact: false,
    samplingSpanSeconds: integer(configuration.fps) && integer(configuration.frameCount, 2) ? (configuration.frameCount - 1) / configuration.fps : null,
    encodedDurationSeconds: integer(configuration.fps) && integer(configuration.frameCount, 2) ? configuration.frameCount / configuration.fps : null,
    issues, adaptations: [
      'Keep original source and P0-D RGBA reference unchanged; create a separate RGB composite using contain with recorded padding/background, without arbitrary crop.',
      'Create a separate one-channel grayscale model-resolution alpha mask for evaluation only; it is not established as a model conditioning input.',
      'Sampling span is(frameCount-1)/fps; encoded duration is frameCount/fps. Probe generation is separate from approved scene timing; later trim/composition must preserve explicit parent-shot metadata.',
      'Checkpoint bytes, VAE/text encoder, exact loader/precision/attention, node definitions and installed custom nodes require separate validation; this report creates no executable API graph.',
    ] });
}

export function auditWorkflows(input: WorkflowAuditInput): WorkflowAudit {
  try {
    const issues = inputIssues(input);
    const candidates = (input.candidates ?? structuredClone(DEFAULT_WORKFLOW_CANDIDATES)).map(inspectCandidate);
    if (new Set(candidates.map(candidate => candidate.id)).size !== candidates.length) throw new PreparationError('S06_DUPLICATE_CANDIDATE');
    const recommended = issues.some(item => item.severity === 'error') ? undefined
      : candidates.find(candidate => candidate.compatibility === 'COMPATIBILITY_CONDITIONAL');
    return structuredClone({ stage: 'S06', format: 'recut-workflow-audit-v1', context: input.prompts.context,
      inputHashes: { prompts: contentHash(input.prompts), assets: contentHash(input.assets) },
      configuration: { policy: 'offline-evidence-audit-v1', inferenceExecuted: false, localInventory: 'No model weights, LoRAs or actual API workflow graphs found in canonical repository audit; ignored storage/secrets not inspected.' },
      readiness: recommended ? 'NEEDS_REVIEW' : 'BLOCKED', issues, executionReady: false,
      candidates, recommendedCandidateId: recommended?.id ?? null, gpuHandoff: recommended ? 'CONDITIONAL' : 'BLOCKED', runtimeTested: false });
  } catch (error) {
    if (error instanceof PreparationError) throw error;
    throw new PreparationError('S06_INPUT_INVALID');
  }
}

/** Deterministic replay validates evidence/configuration/bindings, not GPU execution. */
export function validateWorkflowAudit(manifest: unknown, input: WorkflowAuditInput): Diagnostic[] {
  try { return isDeepStrictEqual(manifest, auditWorkflows(input)) ? [] : [issue('S06_MANIFEST_MISMATCH', 'Workflow audit no longer matches its source prompts, assets or evidence.')]; }
  catch (error) { return [issue(error instanceof PreparationError ? error.code : 'S06_INPUT_INVALID', 'Workflow audit inputs are invalid.')]; }
}
