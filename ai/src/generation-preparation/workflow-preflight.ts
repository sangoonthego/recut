import { z } from 'zod';
import { GenerationError, parse } from './generation-spec';
import { validateApiGraph, type BoundWorkflow, type WorkflowTemplate } from './model-adapter';
import type { WorkflowGraphEvidence } from './workflow-audit';

/** Inventory assertions are injected test data, never an attestation about an installed worker. */
export interface MockWorkflowTarget {
  kind: 'mock-source-contract'; revision: string;
  modelId: string; checkpointRevision: string;
  definitions: NonNullable<WorkflowGraphEvidence['nodeDefinitions']>;
  availableClasses: string[]; models: Record<string, string>; images: string[];
  modelBindings: { nodeId: string; classType: string; input: string; filename: string; revision: string }[];
  imageBinding: { classType: string; input: string };
  mediaTypes: string[]; fps: number[];
}
export interface IntegrationDiagnostic {
  stage: 'spec' | 'authorization' | 'assets' | 'binding' | 'preflight' | 'submission' | 'execution';
  code: string; field?: string; node?: string; expected?: string; actual?: string;
  recoverable: boolean; externalExecution: false;
}
const targetSchema = z.object({ kind: z.literal('mock-source-contract'), revision: z.string().min(1), modelId: z.string().min(1), checkpointRevision: z.string().min(1),
  definitions: z.record(z.object({ input: z.object({ required: z.record(z.unknown()).optional(), optional: z.record(z.unknown()).optional() }), output: z.array(z.string()) })),
  availableClasses: z.array(z.string()), models: z.record(z.string()), images: z.array(z.string()),
  modelBindings: z.array(z.object({ nodeId: z.string(), classType: z.string(), input: z.string(), filename: z.string(), revision: z.string() })),
  imageBinding: z.object({ classType: z.string(), input: z.string() }), mediaTypes: z.array(z.string()), fps: z.array(z.number().positive()) }).strict();
export function validateMockTarget(raw: unknown): MockWorkflowTarget { return parse(targetSchema, structuredClone(raw), 'GEN_TARGET_INVALID'); }

/** Checks real API node maps and typed source contracts; never flattens UI graphs/subgraphs. */
export function preflightBoundWorkflow(workflow: Pick<BoundWorkflow, 'graph' | 'executionTarget' | 'profileId' | 'fps'>
  & Partial<Pick<BoundWorkflow, 'frames' | 'seed' | 'generatedDurationSeconds' | 'targetDurationSeconds' | 'trimTailSeconds'>>,
  template: WorkflowTemplate, rawTarget: MockWorkflowTarget): IntegrationDiagnostic[] {
  const target = validateMockTarget(rawTarget), issues: IntegrationDiagnostic[] = [];
  const add = (code: string, node?: string, field?: string, expected?: string, actual?: string) => issues.push({
    stage: 'preflight', code, ...(node && Object.hasOwn(template.api, node) && /^[A-Za-z0-9_-]{1,100}$/.test(node) ? { node } : {}),
    ...(field && node && Object.hasOwn(template.api[node]?.inputs ?? {}, field) && /^[A-Za-z0-9_-]{1,100}$/.test(field) ? { field } : {}),
    ...(expected ? { expected } : {}), ...(actual ? { actual } : {}), recoverable: false, externalExecution: false });
  try { validateApiGraph(workflow.graph); } catch (error) {
    add(error instanceof GenerationError ? error.code : 'GEN_GRAPH_INVALID'); return issues;
  }
  if (workflow.executionTarget !== 'comfyui-api-mock' || workflow.profileId !== template.profile.id) add('GEN_TARGET_MISMATCH');
  const profile = template.profile, bound = (key: keyof typeof profile.bindings) => {
    const binding = profile.bindings[key]; return binding ? workflow.graph[binding.nodeId]?.inputs[binding.input] : undefined;
  };
  if (profile.model !== target.modelId || profile.checkpointRevision !== target.checkpointRevision) add('GEN_TARGET_MODEL_MISMATCH');
  const fps = bound('fps'), frames = bound('frames');
  if (fps !== workflow.fps || fps !== profile.fps || typeof fps !== 'number' || !target.fps.includes(fps)) add('GEN_FPS_UNSUPPORTED');
  if (!profile.resolutions.some(r => r.width === bound('width') && r.height === bound('height'))) add('GEN_RESOLUTION_UNSUPPORTED');
  if (typeof frames !== 'number' || !Number.isSafeInteger(frames) || frames < profile.minFrames || frames > profile.maxFrames
    || (frames - profile.frameOffset) % profile.frameStep !== 0 || workflow.frames !== undefined && frames !== workflow.frames)
    add('GEN_FRAME_CONFIGURATION_INVALID');
  for (const [key, expected] of Object.entries(profile.sampling)) if (bound(key as 'seed' | 'steps' | 'sampler' | 'scheduler') !== expected)
    add('GEN_SAMPLING_CONFIGURATION_INVALID', profile.bindings[key as 'seed' | 'steps' | 'sampler' | 'scheduler'].nodeId,
      profile.bindings[key as 'seed' | 'steps' | 'sampler' | 'scheduler'].input);
  if (workflow.seed !== undefined && bound('seed') !== workflow.seed) add('GEN_SAMPLING_CONFIGURATION_INVALID');
  if (typeof frames === 'number' && typeof fps === 'number' && fps > 0 && workflow.generatedDurationSeconds !== undefined
    && (Math.abs(frames / fps - workflow.generatedDurationSeconds) > 1e-8 || workflow.targetDurationSeconds === undefined
      || workflow.trimTailSeconds === undefined || Math.abs(frames / fps - workflow.targetDurationSeconds - workflow.trimTailSeconds) > 1e-8))
    add('GEN_TIMING_CONFIGURATION_INVALID');
  for (const name of template.profile.requiredCheckpoints) if (!Object.hasOwn(target.models, name)) add('GEN_MODEL_MISSING');
  for (const name of template.profile.requiredCustomNodes) if (!target.availableClasses.includes(name)) add('GEN_NODE_UNAVAILABLE');
  for (const expected of target.modelBindings) {
    const node = workflow.graph[expected.nodeId];
    if (!node || node.class_type !== expected.classType || node.inputs[expected.input] !== expected.filename
      || target.models[expected.filename] !== expected.revision) add('GEN_MODEL_REFERENCE_INVALID', expected.nodeId, expected.input);
  }
  const outputs = template.profile.outputNodes;
  for (const expected of outputs) if (workflow.graph[expected.nodeId]?.class_type !== expected.classType) add('GEN_OUTPUT_NODE_INVALID', expected.nodeId);
  for (const [id, node] of Object.entries(workflow.graph)) {
    const definition = target.definitions[node.class_type];
    if (!definition || !target.availableClasses.includes(node.class_type)) { add('GEN_NODE_UNAVAILABLE', id); continue; }
    const required = definition.input.required ?? {}, inputs = { ...definition.input.optional, ...required };
    for (const name of Object.keys(required)) if (!Object.hasOwn(node.inputs, name)) add('GEN_INPUT_MISSING', id, name);
    for (const [name, value] of Object.entries(node.inputs)) {
      const spec = inputs[name];
      if (!Array.isArray(spec) || !spec.length) { add('GEN_INPUT_UNKNOWN', id, name); continue; }
      const type = spec[0], limits = spec[1] as { min?: number; max?: number; step?: number } | undefined;
      if (Array.isArray(value)) {
        const upstream = workflow.graph[value[0]], actual = target.definitions[upstream?.class_type]?.output[value[1]];
        if (typeof type !== 'string' || actual !== type) add('GEN_CONNECTION_TYPE_INVALID', id, name,
          typeof type === 'string' && /^[A-Z_]+$/.test(type) ? type : 'typed output', actual && /^[A-Z_]+$/.test(actual) ? actual : 'missing output');
      } else if (node.class_type === target.imageBinding.classType && name === target.imageBinding.input) {
        if (typeof value !== 'string' || !target.images.includes(value)) add('GEN_IMAGE_UNRESOLVED', id, name);
      } else if (Array.isArray(type)) {
        if (!type.includes(value)) add('GEN_ENUM_INVALID', id, name);
      } else if (type === 'STRING') { if (typeof value !== 'string') add('GEN_PARAMETER_TYPE_INVALID', id, name, 'string', typeof value); }
      else if (type === 'INT' || type === 'FLOAT') {
        if (typeof value !== 'number' || !Number.isFinite(value) || type === 'INT' && !Number.isSafeInteger(value)) add('GEN_PARAMETER_TYPE_INVALID', id, name, type, typeof value);
        else if (limits && (limits.min !== undefined && value < limits.min || limits.max !== undefined && value > limits.max)) add('GEN_PARAMETER_RANGE_INVALID', id, name);
      } else if (type === 'BOOLEAN') { if (typeof value !== 'boolean') add('GEN_PARAMETER_TYPE_INVALID', id, name); }
      else add('GEN_CONNECTION_REQUIRED', id, name);
    }
  }
  const connected = new Set<string>();
  const visit = (id: string) => { if (connected.has(id)) return; connected.add(id);
    for (const value of Object.values(workflow.graph[id]?.inputs ?? {})) if (Array.isArray(value)) visit(value[0]); };
  outputs.forEach(o => visit(o.nodeId));
  for (const binding of Object.values(template.profile.bindings)) if (binding && !connected.has(binding.nodeId)) add('GEN_BINDING_DISCONNECTED', binding.nodeId, binding.input);
  for (const binding of target.modelBindings) if (!connected.has(binding.nodeId)) add('GEN_MODEL_DISCONNECTED', binding.nodeId, binding.input);
  return issues;
}
