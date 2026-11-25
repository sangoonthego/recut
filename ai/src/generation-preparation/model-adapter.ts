import { z } from 'zod';
import type { AdaptiveContext } from './adaptive-context';
import { validateGenerationSpec } from './adaptive-compiler';
import { digest, freeze, GenerationError, parse, type GenerationSpec } from './generation-spec';

export type ApiGraph = Record<string, { class_type: string; inputs: Record<string, unknown> }>;
const bindingSchema = z.object({ nodeId: z.string().min(1), classType: z.string().min(1), input: z.string().min(1),
  type: z.enum(['string', 'number']) }).strict();
export const workflowProfileSchema = z.object({
  id: z.string().min(1), model: z.string().min(1), checkpointRevision: z.string().min(1), templateVersion: z.string().min(1),
  verification: z.enum(['fixture', 'runtime-verified']), evidence: z.array(z.string().min(1)).min(1),
  templateSha256: z.string().regex(/^[a-f0-9]{64}$/),
  capabilities: z.object({ textToVideo: z.boolean(), imageToVideo: z.boolean(), maxReferences: z.number().int().nonnegative(),
    negativePrompt: z.boolean(), audio: z.literal(false), multiShot: z.literal(false),
    firstLastFrame: z.literal(false), cameraControl: z.literal('prompt-only') }).strict(),
  resolutions: z.array(z.object({ width: z.number().int().positive(), height: z.number().int().positive() }).strict()).min(1),
  fps: z.number().int().positive().max(120), minFrames: z.number().int().positive(), maxFrames: z.number().int().positive(),
  frameStep: z.number().int().positive(), frameOffset: z.number().int().nonnegative(),
  sampling: z.object({ seed: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), steps: z.number().int().positive(),
    sampler: z.string().min(1), scheduler: z.string().min(1) }).strict(),
  requiredCustomNodes: z.array(z.string().min(1)), requiredCheckpoints: z.array(z.string().min(1)).min(1),
  outputNodes: z.array(z.object({ nodeId: z.string().min(1), classType: z.string().min(1) }).strict()).min(1),
  bindings: z.object({ prompt: bindingSchema, width: bindingSchema, height: bindingSchema, frames: bindingSchema,
    fps: bindingSchema, seed: bindingSchema, steps: bindingSchema, sampler: bindingSchema, scheduler: bindingSchema,
    negativePrompt: bindingSchema.optional(), reference: bindingSchema.optional() }).strict(),
}).strict();
export type ModelCapabilityProfile = z.infer<typeof workflowProfileSchema>;
export interface WorkflowTemplate { profile: ModelCapabilityProfile; api: ApiGraph }

/** No built-in production route: the pinned WAN research graph has no real execution evidence. */
export const BUILTIN_MODEL_STATUS = freeze([
  { id: 'wan22-gguf-t4-v1', status: 'UNAVAILABLE', reason: 'Pinned research graph; loading, inference, timing and quality unverified.' },
  { id: 'ltx', status: 'UNAVAILABLE', reason: 'No inspected compatible local API graph or execution evidence.' },
]);
export class ModelCapabilityRegistry {
  private readonly templates = new Map<string, WorkflowTemplate>();
  constructor(entries: WorkflowTemplate[] = []) {
    for (const entry of entries) {
      const profile = parse(workflowProfileSchema, entry.profile, 'GEN_PROFILE_INVALID');
      if (this.templates.has(profile.id) || profile.minFrames > profile.maxFrames || profile.frameOffset >= profile.frameStep)
        throw new GenerationError('GEN_PROFILE_INVALID');
      const api = structuredClone(entry.api);
      validateApiGraph(api);
      if (digest(api) !== profile.templateSha256) throw new GenerationError('GEN_TEMPLATE_HASH_MISMATCH');
      for (const output of profile.outputNodes) if (api[output.nodeId]?.class_type !== output.classType)
        throw new GenerationError('GEN_OUTPUT_NODE_INVALID');
      this.templates.set(profile.id, freeze({ profile, api }));
    }
  }
  get(id: string): WorkflowTemplate {
    const entry = this.templates.get(id);
    if (!entry) throw new GenerationError('GEN_MODEL_UNAVAILABLE');
    return entry;
  }
}
export function validateApiGraph(raw: unknown): asserts raw is ApiGraph {
  const graph = parse(z.record(z.object({ class_type: z.string().min(1), inputs: z.record(z.unknown()) }).strict()), raw, 'GEN_GRAPH_INVALID');
  if (!Object.keys(graph).length) throw new GenerationError('GEN_GRAPH_INVALID');
  const visited = new Set<string>(), active = new Set<string>();
  const visit = (id: string) => {
    if (active.has(id)) throw new GenerationError('GEN_GRAPH_CYCLE');
    if (visited.has(id)) return;
    active.add(id);
    for (const value of Object.values(graph[id].inputs)) {
      if (Array.isArray(value)) {
        if (value.length !== 2 || typeof value[0] !== 'string' || !Object.hasOwn(graph, value[0]) || !Number.isInteger(value[1]) || value[1] < 0)
          throw new GenerationError('GEN_GRAPH_LINK_INVALID');
        visit(value[0]);
      } else if (!['string', 'number', 'boolean'].includes(typeof value) || typeof value === 'number' && !Number.isFinite(value))
        throw new GenerationError('GEN_GRAPH_VALUE_INVALID');
    }
    active.delete(id); visited.add(id);
  };
  Object.keys(graph).forEach(visit);
}
function bind(graph: ApiGraph, binding: z.infer<typeof bindingSchema> | undefined, value: string | number): void {
  if (!binding) throw new GenerationError('GEN_BINDING_MISSING');
  const node = graph[binding.nodeId];
  if (!node || node.class_type !== binding.classType || !Object.hasOwn(node.inputs, binding.input)
    || typeof node.inputs[binding.input] !== binding.type || typeof value !== binding.type)
    throw new GenerationError('GEN_BINDING_MISMATCH');
  node.inputs[binding.input] = value;
}
const workerFileSchema = z.string().regex(/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/)
  .refine(s => !s.split('/').some(p => p === '..' || p.endsWith('.')));
export interface WorkerAsset { assetId: string; sha256: string; workerFile: string }
export interface BoundWorkflow {
  sceneId: string; profileId: string; graph: ApiGraph; graphSha256: string;
  templateSha256: string; configurationFingerprint: string;
  frames: number; fps: number; generatedDurationSeconds: number; targetDurationSeconds: number;
  trimTailSeconds: number; seed: number; fixture: boolean; submissionReady: false;
  outputNodeIds: string[];
  bindingVersion: 'generation-binding-v2'; executionTarget: 'comfyui-api-mock';
  provenance: { specSha256: string; specFormat: string; compilerVersion: string; compilerProvenance: GenerationSpec['provenance'];
    requestedCapabilityId: string; selectedProfileId: string; templateVersion: string; model: string; checkpointRevision: string;
    sceneOrder: number; sceneRole: string; startSeconds: number; endSeconds: number; sourceContextDigest: string; referenceAssetIds: string[] };
  creative: { objective: string; platform: string; tone: string; angleId: string; setupId: string };
}
const issuedBindings = new WeakSet<object>();
/** Only a frozen binding produced by this module is accepted at the submission boundary. */
export function assertBoundWorkflow(value: BoundWorkflow): void {
  if (!value || !issuedBindings.has(value) || !Object.isFrozen(value) || value.submissionReady !== false || !value.fixture
    || digest(value.graph) !== value.graphSha256) throw new GenerationError('COMFY_WORKFLOW_INVALID');
}
export const bindingOptionsSchema = z.object({ width: z.number().int().positive(), height: z.number().int().positive(),
  timing: z.enum(['exact', 'trim-tail']), mode: z.enum(['fixture', 'production']),
  targetProfileId: z.string().min(1).optional(), fps: z.number().int().positive().optional() }).strict();
export type BindingOptions = z.infer<typeof bindingOptionsSchema>;
export function adaptGenerationSpec(raw: unknown, context: AdaptiveContext, registry: ModelCapabilityRegistry,
  options: BindingOptions,
  assets: WorkerAsset[] = []): readonly BoundWorkflow[] {
  const spec = validateGenerationSpec(raw, context), configuration = parse(bindingOptionsSchema, options, 'GEN_ADAPTATION_INVALID');
  // An explicit fixture target selection is recorded, never a production model fallback.
  if (configuration.mode === 'production' && configuration.targetProfileId && configuration.targetProfileId !== spec.targetCapabilityId)
    throw new GenerationError('GEN_PRODUCTION_HANDOFF_REQUIRED');
  const template = registry.get(configuration.targetProfileId ?? spec.targetCapabilityId), p = template.profile;
  if (configuration.mode === 'production') {
    if (p.verification !== 'runtime-verified') throw new GenerationError('GEN_WORKFLOW_UNVERIFIED');
    // This local compiler cannot authorize approved human review, freshness, media bytes or a Backend Job.
    throw new GenerationError('GEN_PRODUCTION_HANDOFF_REQUIRED');
  }
  if (p.verification !== 'fixture') throw new GenerationError('GEN_FIXTURE_MODE_REQUIRED');
  if (configuration.fps !== undefined && configuration.fps !== p.fps) throw new GenerationError('GEN_FPS_UNSUPPORTED');
  const resolution = p.resolutions.find(r => r.width === configuration.width && r.height === configuration.height);
  const [aw, ah] = spec.output.aspectRatio.split(':').map(Number);
  if (!resolution || resolution.width * ah !== resolution.height * aw) throw new GenerationError('GEN_RESOLUTION_UNSUPPORTED');
  if (new Set(assets.map(a => a.assetId)).size !== assets.length) throw new GenerationError('GEN_ASSET_AMBIGUOUS');
  return freeze(spec.shots.map(shot => {
    const references = shot.referenceAssetIds;
    if (references.length > p.capabilities.maxReferences || references.length > 1
      || references.length > 0 && !p.capabilities.imageToVideo || !references.length && !p.capabilities.textToVideo
      || shot.negativePrompt && !p.capabilities.negativePrompt) throw new GenerationError('GEN_CAPABILITY_UNSUPPORTED');
    const desiredFrames = shot.targetDurationSeconds * p.fps;
    const frames = Math.ceil((Math.max(p.minFrames, desiredFrames) - p.frameOffset) / p.frameStep) * p.frameStep + p.frameOffset;
    if (frames > p.maxFrames || configuration.timing === 'exact' && Math.abs(frames - desiredFrames) > 1e-8)
      throw new GenerationError('GEN_DURATION_UNSUPPORTED');
    const graph = structuredClone(template.api);
    const b = p.bindings;
    const targets = Object.values(b).filter(v => v !== undefined).map(v => `${v.nodeId}:${v.input}`);
    if (new Set(targets).size !== targets.length) throw new GenerationError('GEN_BINDING_AMBIGUOUS');
    bind(graph, b.prompt, [shot.visualPrompt,
      `Source product identity: ${JSON.stringify({ name: context.source.profile.facts.name, brand: context.source.profile.facts.brand })}. Preserve the bound reference packaging.`,
      `Camera: ${shot.camera.instruction} ${shot.cameraMotion}`,
      `Subject motion: ${shot.subjectMotion}`, `Pacing: ${shot.pacing}`,
      'Preserve the supplied product and brand identity. Do not render captions, claims or narration.'].join('\n'));
    bind(graph, b.width, resolution.width); bind(graph, b.height, resolution.height);
    bind(graph, b.frames, frames); bind(graph, b.fps, p.fps); bind(graph, b.seed, p.sampling.seed);
    bind(graph, b.steps, p.sampling.steps); bind(graph, b.sampler, p.sampling.sampler); bind(graph, b.scheduler, p.sampling.scheduler);
    if (p.capabilities.negativePrompt) bind(graph, b.negativePrompt, shot.negativePrompt);
    if (references.length) {
      const asset = assets.find(a => a.assetId === references[0]), declaration = context.source.assets.find(a => a.id === references[0]);
      if (!asset || !declaration?.sha256 || asset.sha256 !== declaration.sha256) throw new GenerationError('GEN_ASSET_UNRESOLVED');
      const file = parse(workerFileSchema, asset.workerFile, 'GEN_WORKER_FILE_INVALID');
      bind(graph, b.reference, file);
    } else if (b.reference) throw new GenerationError('GEN_UNEXPECTED_REFERENCE_BINDING');
    validateApiGraph(graph);
    const bound: BoundWorkflow = { sceneId: shot.sceneId, profileId: p.id, graph, graphSha256: digest(graph), templateSha256: p.templateSha256,
      configurationFingerprint: digest({ profile: p, configuration, assets, specDigest: digest(spec) }), frames, fps: p.fps,
      generatedDurationSeconds: frames / p.fps, targetDurationSeconds: shot.targetDurationSeconds,
      trimTailSeconds: frames / p.fps - shot.targetDurationSeconds, seed: p.sampling.seed,
      outputNodeIds: p.outputNodes.map(n => n.nodeId), fixture: true, submissionReady: false,
      bindingVersion: 'generation-binding-v2', executionTarget: 'comfyui-api-mock',
      creative: { objective: context.source.setup.objective, platform: context.source.setup.platform, tone: context.source.setup.tone,
        angleId: context.source.selectedAngle.id, setupId: context.source.setup.id },
      provenance: { specSha256: digest(spec), specFormat: spec.format, compilerVersion: spec.compilerVersion,
        compilerProvenance: structuredClone(spec.provenance), requestedCapabilityId: spec.targetCapabilityId,
        selectedProfileId: p.id, templateVersion: p.templateVersion, model: p.model, checkpointRevision: p.checkpointRevision,
        sceneOrder: shot.order, sceneRole: shot.role, startSeconds: shot.startSeconds, endSeconds: shot.endSeconds,
        sourceContextDigest: spec.context.contextDigest, referenceAssetIds: [...shot.referenceAssetIds] } };
    freeze(bound); issuedBindings.add(bound); return bound;
  }));
}
