import report from './adaptive-generation-groq-final-report.json';
import api from '../kaggle-t4-runtime/workflow/wan22-ti2v-api.json';
import source from '../kaggle-t4-runtime/workflow/node-contracts.json';
import runtime from '../kaggle-t4-runtime/runtime/runtime-config.json';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { validateGenerationSpec } from '../src/generation-preparation/adaptive-compiler';
import { digest } from '../src/generation-preparation/generation-spec';
import { ModelCapabilityRegistry, type WorkflowTemplate, type ApiGraph } from '../src/generation-preparation/model-adapter';
import type { MockWorkflowTarget } from '../src/generation-preparation/workflow-preflight';
import type { MockExecutionInput } from '../src/generation-preparation/workflow-integration';
import type { GenerationContextView } from '../src/local-foundation/types';

export const P0B_PROFILE_ID = 'p0b-wan-source-api-fixture-v1';
/** A descendant test configuration of the real pinned API graph, not a new production model route.
 * 576x1024 retains9:16;125frames at25FPS realizes each5s scene and4n+1 alignment.
 * Source node ranges permit these parameters; GPU fit, conditioning quality and installed nodes remain unverified. */
export function p0bWorkflowFixture(): { template: WorkflowTemplate; target: MockWorkflowTarget } {
  const b = (nodeId: string, classType: string, input: string, type: 'number' | 'string' = 'number') => ({ nodeId, classType, input, type });
  const models = [runtime.models.diffusion, runtime.models.text_encoder, runtime.models.vae];
  const filenames = models.map(m => m.path.split('/').at(-1)!);
  const template: WorkflowTemplate = { api: structuredClone(api) as ApiGraph, profile: {
    id: P0B_PROFILE_ID, model: 'Wan-AI/Wan2.2-TI2V-5B', checkpointRevision: runtime.models.diffusion.revision,
    templateVersion: `pinned-comfy-${runtime.sources.comfyui.revision}:p0b-test-v1`, verification: 'fixture',
    evidence: [source.limitation, 'Pinned API graph and source-contract inputs/outputs; no UI/subgraph flattening.',
      'Test-only576x1024/25FPS/4n+1 configuration; no production or GPU compatibility attestation.'], templateSha256: digest(api),
    capabilities: { textToVideo: false, imageToVideo: true, maxReferences: 1, negativePrompt: true, audio: false,
      multiShot: false, firstLastFrame: false, cameraControl: 'prompt-only' },
    resolutions: [{ width: 576, height: 1024 }], fps: 25, minFrames: 1, maxFrames: 201, frameStep: 4, frameOffset: 1,
    sampling: { seed: 42, steps: 20, sampler: 'uni_pc', scheduler: 'simple' }, requiredCustomNodes: Object.keys(source.nodes),
    requiredCheckpoints: filenames, outputNodes: [{ nodeId: '58', classType: 'SaveVideo' }], bindings: {
      prompt: b('6', 'CLIPTextEncode', 'text', 'string'), negativePrompt: b('7', 'CLIPTextEncode', 'text', 'string'),
      reference: b('56', 'LoadImage', 'image', 'string'), width: b('55', 'Wan22ImageToVideoLatent', 'width'), height: b('55', 'Wan22ImageToVideoLatent', 'height'),
      frames: b('55', 'Wan22ImageToVideoLatent', 'length'), fps: b('57', 'CreateVideo', 'fps'), seed: b('3', 'KSampler', 'seed'),
      steps: b('3', 'KSampler', 'steps'), sampler: b('3', 'KSampler', 'sampler_name', 'string'), scheduler: b('3', 'KSampler', 'scheduler', 'string') } } };
  const target: MockWorkflowTarget = { kind: 'mock-source-contract', revision: runtime.sources.comfyui.revision,
    modelId: template.profile.model, checkpointRevision: template.profile.checkpointRevision,
    definitions: structuredClone(source.nodes), availableClasses: Object.keys(source.nodes),
    models: Object.fromEntries(filenames.map((name, i) => [name, models[i].revision])), images: [],
    modelBindings: ['37', '38', '39'].map((nodeId, i) => ({ nodeId, classType: api[nodeId as keyof typeof api].class_type,
      input: ['unet_name', 'clip_name', 'vae_name'][i], filename: filenames[i], revision: models[i].revision })),
    imageBinding: { classType: 'LoadImage', input: 'image' }, mediaTypes: ['image/png'], fps: [25] };
  return { template, target };
}
export function p0bCase(id: 'A' | 'B' | 'C' | 'D') {
  const row = report.cases.find(c => c.caseId === id)!;
  const compilation = { targetCapabilityId: row.spec.targetCapabilityId };
  const context = normalizeAdaptiveContext(row.input.context, compilation);
  const spec = validateGenerationSpec(row.spec, context);
  const { template, target } = p0bWorkflowFixture();
  const input: MockExecutionInput = { context: context.source, compilation, spec, registry: new ModelCapabilityRegistry([template]),
    binding: { width: 576, height: 1024, fps: 25, timing: 'exact', mode: 'fixture', targetProfileId: P0B_PROFILE_ID }, target,
    authorization: { kind: 'test-only', purpose: 'P0-B offline integration of persisted Groq evidence.' },
    assets: [{ assetId: context.source.assets[0].id, bytes: Buffer.from(row.input.referenceSvg) }] };
  return { row, input, template, target, source: context.source as GenerationContextView,
    evidence: { reportDigest: digest(report), caseId: id, originalProvider: row.providerModel, sourceSpecSha256: digest(spec) } };
}
