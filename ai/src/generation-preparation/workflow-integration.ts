import sharp from 'sharp';
import { z } from 'zod';
import { sha256 } from '../local-foundation/context';
import { normalizeAdaptiveContext, type CompilationOptions } from './adaptive-context';
import { validateGenerationSpec } from './adaptive-compiler';
import { adaptGenerationSpec, bindingOptionsSchema, ModelCapabilityRegistry, type BindingOptions, type BoundWorkflow } from './model-adapter';
import { ComfyUIClientAdapter, type ComfyOutput } from './comfyui-client';
import { freeze, GenerationError, parse } from './generation-spec';
import { preflightBoundWorkflow, validateMockTarget, type MockWorkflowTarget, type IntegrationDiagnostic } from './workflow-preflight';

export interface MockExecutionInput {
  context: unknown; compilation: CompilationOptions; spec: unknown; registry: ModelCapabilityRegistry;
  binding: BindingOptions; target: MockWorkflowTarget;
  authorization: { kind: 'test-only'; purpose: string };
  assets: { assetId: string; bytes: Uint8Array }[];
  requiredCapabilities?: ('technical-product-lock' | 'audio-generation' | 'timeline-transitions' | 'numeric-camera-control')[];
}
export interface MockIntegrationResult {
  status: 'MOCK_EXECUTED' | 'REJECTED';
  states: { specValidated: boolean; workflowBound: boolean; mockExecuted: boolean; productionExecutionAuthorized: false };
  workflows: readonly BoundWorkflow[];
  assets: { assetId: string; sourceSha256: string; executionSha256: string; workerFile: string;
    adaptation: 'none' | 'svg-to-png'; toolVersion: string }[];
  executions: { sceneId: string; promptId: string; kind: 'mock-descriptor'; outputs: readonly ComfyOutput[] }[];
  diagnostics: IntegrationDiagnostic[];
  mapping: { executable: string[]; promptOnly: string[]; metadataOnly: string[]; unsupported: string[] };
  externalExecution: false;
}
const authorizationSchema = z.object({ kind: z.literal('test-only'), purpose: z.string().trim().min(1).max(200) }).strict();
const requirements = z.array(z.enum(['technical-product-lock', 'audio-generation', 'timeline-transitions', 'numeric-camera-control']));

/** Offline integration only. Source validation never confers business approval or GPU readiness. */
export async function executeGenerationMock(input: MockExecutionInput, client: ComfyUIClientAdapter): Promise<MockIntegrationResult> {
  const result: MockIntegrationResult = { status: 'REJECTED', states: { specValidated: false, workflowBound: false,
    mockExecuted: false, productionExecutionAuthorized: false }, workflows: [], assets: [], executions: [], diagnostics: [], externalExecution: false,
    mapping: { executable: ['positive/negative prompt inputs', 'reference image conditioning', 'width/height', 'frame count/FPS', 'seed/sampling'],
      promptOnly: ['product/brand identity', 'visual intent/style', 'camera movement', 'subject motion/pacing'],
      metadataOnly: ['approved shot order/roles/start/end', 'compiler/provider provenance', 'locked-attribute declarations', 'later-composition copy/audio'],
      unsupported: ['technical-product-lock', 'audio-generation', 'timeline-transitions', 'numeric-camera-control', 'production execution'] } };
  let stage: IntegrationDiagnostic['stage'] = 'spec';
  try {
    const context = normalizeAdaptiveContext(input.context, input.compilation);
    const spec = validateGenerationSpec(input.spec, context); result.states.specValidated = true;
    stage = 'authorization'; parse(authorizationSchema, input.authorization, 'GEN_EXECUTION_NOT_APPROVED');
    const binding = parse(bindingOptionsSchema, input.binding, 'GEN_ADAPTATION_INVALID');
    if (binding.mode !== 'fixture') throw new GenerationError('GEN_EXECUTION_NOT_APPROVED');
    const required = parse(requirements, input.requiredCapabilities ?? [], 'GEN_REQUIREMENTS_INVALID');
    if (required.length) throw new GenerationError('GEN_CAPABILITY_UNSUPPORTED');
    stage = 'preflight'; const target = validateMockTarget(input.target);
    const template = input.registry.get(binding.targetProfileId ?? spec.targetCapabilityId);
    if (template.profile.verification !== 'fixture') throw new GenerationError('GEN_FIXTURE_MODE_REQUIRED');
    for (const name of template.profile.requiredCheckpoints) if (!Object.hasOwn(target.models, name)) throw new GenerationError('GEN_MODEL_MISSING');
    stage = 'assets';
    if (new Set(input.assets.map(a => a.assetId)).size !== input.assets.length) throw new GenerationError('GEN_ASSET_AMBIGUOUS');
    const suppliedAssets = input.assets.map(a => ({ assetId: a.assetId, bytes: new Uint8Array(a.bytes) }));
    const used = [...new Set(spec.shots.flatMap(s => s.referenceAssetIds))];
    const workers: { assetId: string; sha256: string; workerFile: string }[] = [];
    for (const id of used) {
      const declared = context.source.assets.find(a => a.id === id), supplied = suppliedAssets.find(a => a.assetId === id);
      if (!declared?.sha256 || !supplied || !supplied.bytes.length || supplied.bytes.length > 10_000_000
        || sha256(supplied.bytes) !== declared.sha256) throw new GenerationError('GEN_ASSET_BYTES_INVALID');
      let bytes = new Uint8Array(supplied.bytes), adaptation: 'none' | 'svg-to-png' = 'none';
      if (declared.mediaType === 'image/svg+xml') {
        // Only in-memory diagrams; refuse external references/scripts before the existing rasterizer.
        const svg = Buffer.from(bytes).toString('utf8');
        if (/<!DOCTYPE|<!ENTITY|<script|<image|(?:href|src)\s*=|url\s*\(/i.test(svg)) throw new GenerationError('GEN_ASSET_FORMAT_UNSUPPORTED');
        bytes = new Uint8Array(await sharp(bytes, { limitInputPixels: 16_777_216 }).png().toBuffer()); adaptation = 'svg-to-png';
      } else if (declared.mediaType !== 'image/png') throw new GenerationError('GEN_ASSET_FORMAT_UNSUPPORTED');
      if (!target.mediaTypes.includes('image/png')) throw new GenerationError('GEN_ASSET_FORMAT_UNSUPPORTED');
      const metadata = await sharp(bytes, { limitInputPixels: 16_777_216 }).metadata();
      if (metadata.format !== 'png' || !metadata.width || !metadata.height) throw new GenerationError('GEN_ASSET_BYTES_INVALID');
      try { await sharp(bytes, { limitInputPixels: 16_777_216 }).raw().toBuffer(); }
      catch { throw new GenerationError('GEN_ASSET_BYTES_INVALID'); }
      const executionSha256 = sha256(bytes), filename = `asset-${executionSha256.slice(0, 24)}.png`;
      const upload = await client.uploadImage(bytes, filename);
      if (upload.sha256 !== executionSha256 || upload.workerFile !== filename || upload.mock !== true) throw new GenerationError('GEN_ASSET_UPLOAD_MISMATCH');
      workers.push({ assetId: id, sha256: declared.sha256, workerFile: upload.workerFile });
      result.assets.push({ assetId: id, sourceSha256: declared.sha256, executionSha256, workerFile: upload.workerFile,
        adaptation, toolVersion: `sharp-${sharp.versions.sharp}/vips-${sharp.versions.vips}` });
    }
    stage = 'binding';
    result.workflows = adaptGenerationSpec(spec, context, input.registry, binding, workers); result.states.workflowBound = true;
    stage = 'preflight';
    const uploadedTarget = { ...target, images: [...target.images, ...workers.map(a => a.workerFile)] };
    result.diagnostics.push(...result.workflows.flatMap(w => preflightBoundWorkflow(w, template, uploadedTarget)));
    if (result.diagnostics.length) return freeze(result);
    for (const workflow of result.workflows) {
      stage = 'submission'; const submitted = await client.submit(workflow);
      stage = 'execution'; const outputs = await client.waitForOutputs(submitted.promptId, workflow.outputNodeIds, { maxPolls: 4, intervalMs: 0 });
      result.executions.push({ sceneId: workflow.sceneId, promptId: submitted.promptId, kind: 'mock-descriptor', outputs });
    }
    result.states.mockExecuted = true; result.status = 'MOCK_EXECUTED';
  } catch (error) {
    const code = error instanceof GenerationError && /^(?:GEN|COMFY)_[A-Z0-9_]+$/.test(error.code) ? error.code : 'GEN_INTEGRATION_FAILED';
    result.diagnostics.push({ stage, code, recoverable: error instanceof GenerationError && error.retryable, externalExecution: false });
  }
  return freeze(result);
}
