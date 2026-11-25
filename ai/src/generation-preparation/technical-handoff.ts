import { z } from 'zod';
import { sha256 } from '../local-foundation/context';
import { normalizeAdaptiveContext, type CompilationOptions } from './adaptive-context';
import { validateGenerationSpec } from './adaptive-compiler';
import { adaptGenerationSpec, bindingOptionsSchema, ModelCapabilityRegistry, type BindingOptions, type WorkerAsset } from './model-adapter';
import { freeze, GenerationError, parse, providerDescriptorSchema, type GenerationProviderDescriptor } from './generation-spec';

/** recut-sorted-json-v1: finite plain JSON, UTF-16 code-unit key order, array order retained,
 * ECMAScript JSON primitive encoding, UTF-8 SHA-256. No getters/toJSON, sparse arrays or cycles.
 * This is a private integrity format, not a change to any existing compiler/contract digest. */
export function canonicalHandoffJson(value: unknown): string {
  const active = new Set<object>(); let count = 0;
  const encode = (item: unknown, depth: number): string => {
    if (++count > 100_000 || depth > 64) throw new GenerationError('GEN_HANDOFF_JSON_INVALID');
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return JSON.stringify(item);
    if (typeof item === 'number' && Number.isFinite(item)) return JSON.stringify(item);
    if (!item || typeof item !== 'object' || active.has(item)) throw new GenerationError('GEN_HANDOFF_JSON_INVALID');
    const array = Array.isArray(item), prototype = Object.getPrototypeOf(item);
    if (prototype !== (array ? Array.prototype : Object.prototype) && !(prototype === null && !array))
      throw new GenerationError('GEN_HANDOFF_JSON_INVALID');
    const keys = Reflect.ownKeys(item).filter(key => !(array && key === 'length'));
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
      if (typeof key !== 'string' || !descriptor.enumerable || !('value' in descriptor)) throw new GenerationError('GEN_HANDOFF_JSON_INVALID');
    }
    active.add(item);
    let encoded: string;
    if (array) {
      if (keys.length !== item.length || keys.some((key, i) => key !== String(i))) throw new GenerationError('GEN_HANDOFF_JSON_INVALID');
      encoded = `[${item.map(child => encode(child, depth + 1)).join(',')}]`;
    } else encoded = `{${(keys as string[]).sort().map(key => `${JSON.stringify(key)}:${encode((item as Record<string, unknown>)[key], depth + 1)}`).join(',')}}`;
    active.delete(item); return encoded;
  };
  return encode(value, 0);
}
const hash = (value: unknown) => sha256(canonicalHandoffJson(value));
const byteLengthOf = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype), 'byteLength')!.get!;
const exactJson = (value: unknown) => { canonicalHandoffJson(value); return JSON.stringify(value); };
const decode = (value: string): unknown => { try { return JSON.parse(value); } catch { throw new GenerationError('GEN_HANDOFF_JSON_INVALID'); } };
const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
const manifestSchema = z.array(z.object({ assetId: z.string(), reference: z.unknown(), mediaType: z.string(),
  declaredSha256: hashSchema.nullable(), observedSha256: hashSchema.nullable(), sizeBytes: z.number().int().positive().nullable(),
  verification: z.enum(['bytes-matched', 'metadata-only']) }).strict()).max(64);
const workerSchema = z.array(z.object({ assetId: z.string(), sha256: hashSchema, workerFile: z.string() }).strict()).max(64);
const workflowSchema = z.object({ templateJson: z.string(), bindingJson: z.string(), workerAssets: workerSchema,
  boundJson: z.string(), compatibility: z.literal('UNKNOWN') }).strict().nullable();
const payloadSchema = z.object({ format: z.literal('recut-technical-handoff-v1'),
  contextJson: z.string(), compilationJson: z.string(), specJson: z.string(),
  assets: manifestSchema, workflow: workflowSchema,
  gate: z.object({ state: z.literal('TECHNICAL_CANDIDATE'), backendAuthorization: z.literal('PENDING'),
    assetAccess: z.literal('NOT_VERIFIED'), snapshotFreshness: z.literal('NOT_VERIFIED'), executionAllowed: z.literal(false) }).strict(),
}).strict();
const integritySchema = z.object({ algorithm: z.literal('sha256'), serialization: z.literal('recut-sorted-json-v1'),
  contextSha256: hashSchema, specSha256: hashSchema, assetManifestSha256: hashSchema, workflowSha256: hashSchema,
  payloadSha256: hashSchema }).strict();
const candidateSchema = z.object({ payload: payloadSchema, integrity: integritySchema }).strict();
export type TechnicalHandoff = z.infer<typeof candidateSchema>;
export interface TechnicalHandoffInput {
  context: unknown; compilation: CompilationOptions; spec: unknown;
  provider: GenerationProviderDescriptor;
  assets: readonly { assetId: string; bytes: Uint8Array }[];
  workflow?: { registry: ModelCapabilityRegistry; binding: BindingOptions; workerAssets: WorkerAsset[] };
}
function integrity(payload: TechnicalHandoff['payload']): TechnicalHandoff['integrity'] {
  return { algorithm: 'sha256', serialization: 'recut-sorted-json-v1',
    contextSha256: hash(decode(payload.contextJson)), specSha256: hash(decode(payload.specJson)),
    assetManifestSha256: hash(payload.assets), workflowSha256: hash(payload.workflow), payloadSha256: hash(payload) };
}
function checkSource(payload: TechnicalHandoff['payload'], provider: GenerationProviderDescriptor, registry?: ModelCapabilityRegistry): void {
  const context = normalizeAdaptiveContext(decode(payload.contextJson), decode(payload.compilationJson) as CompilationOptions);
  const spec = validateGenerationSpec(decode(payload.specJson), context);
  const descriptor = parse(providerDescriptorSchema, provider, 'GEN_PROVIDER_INVALID');
  const actual = Object.fromEntries(Object.keys(descriptor).map(key => [key, spec.provenance[key as keyof typeof spec.provenance]]));
  if (hash(actual) !== hash(descriptor)) throw new GenerationError('GEN_HANDOFF_PROVIDER_MISMATCH');
  if (payload.assets.length !== context.source.assets.length || payload.assets.some((asset, i) => {
    const source = context.source.assets[i];
    return asset.assetId !== source.id || hash(asset.reference) !== hash(source.reference) || asset.mediaType !== source.mediaType
      || asset.declaredSha256 !== (source.sha256 ?? null)
      || (asset.verification === 'bytes-matched' ? asset.observedSha256 !== source.sha256 || !asset.sizeBytes
        : asset.observedSha256 !== null || asset.sizeBytes !== null);
  })) throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH');
  if (payload.workflow) {
    if (!registry) throw new GenerationError('GEN_HANDOFF_REGISTRY_REQUIRED');
    const binding = parse(bindingOptionsSchema, decode(payload.workflow.bindingJson), 'GEN_ADAPTATION_INVALID');
    const template = registry.get(binding.targetProfileId ?? spec.targetCapabilityId);
    if (hash(template) !== hash(decode(payload.workflow.templateJson))) throw new GenerationError('GEN_HANDOFF_TEMPLATE_MISMATCH');
    if (payload.workflow.workerAssets.some(asset => !context.source.assets.some(source => source.id === asset.assetId && source.sha256 === asset.sha256)))
      throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH');
    const bound = adaptGenerationSpec(spec, context, registry, binding, payload.workflow.workerAssets);
    if (hash(bound) !== hash(decode(payload.workflow.boundJson))) throw new GenerationError('GEN_HANDOFF_BINDING_MISMATCH');
  }
}
/** Stateless technical evidence only. No actor/client flag can confer Backend authority here.
 * References are declarations; matching supplied bytes does not prove asset access or retention. */
export function createTechnicalHandoff(input: TechnicalHandoffInput): TechnicalHandoff {
  exactJson(input.context); exactJson(input.compilation); exactJson(input.spec);
  const context = normalizeAdaptiveContext(input.context, input.compilation), spec = validateGenerationSpec(input.spec, context);
  const supplied = parse(z.array(z.object({ assetId: z.string(), bytes: z.instanceof(Uint8Array) }).strict()).max(64), input.assets, 'GEN_HANDOFF_ASSET_MISMATCH');
  if (new Set(supplied.map(asset => asset.assetId)).size !== supplied.length
    || supplied.some(asset => !context.source.assets.some(source => source.id === asset.assetId))) throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH');
  let captured: { assetId: string; bytes: Uint8Array }[];
  try {
    for (const asset of supplied) {
      const size = byteLengthOf.call(asset.bytes);
      if (!size || size > 10_000_000) throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH');
    }
    captured = supplied.map(asset => ({ assetId: asset.assetId, bytes: new Uint8Array(asset.bytes) }));
  }
  catch { throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH'); }
  const assets = context.source.assets.map(source => {
    const bytes = captured.find(asset => asset.assetId === source.id)?.bytes;
    if (bytes && (!bytes.byteLength || bytes.byteLength > 10_000_000 || !source.sha256 || sha256(bytes) !== source.sha256))
      throw new GenerationError('GEN_HANDOFF_ASSET_MISMATCH');
    return { assetId: source.id, reference: structuredClone(source.reference), mediaType: source.mediaType,
      declaredSha256: source.sha256 ?? null, observedSha256: bytes ? sha256(bytes) : null, sizeBytes: bytes?.byteLength ?? null,
      verification: bytes ? 'bytes-matched' as const : 'metadata-only' as const };
  });
  let workflow: TechnicalHandoff['payload']['workflow'] = null;
  if (input.workflow) {
    const { registry } = input.workflow, binding = parse(bindingOptionsSchema, input.workflow.binding, 'GEN_ADAPTATION_INVALID');
    const workerAssets = parse(workerSchema, input.workflow.workerAssets, 'GEN_HANDOFF_ASSET_MISMATCH');
    workflow = { templateJson: exactJson(registry.get(binding.targetProfileId ?? spec.targetCapabilityId)), bindingJson: exactJson(binding), workerAssets,
      boundJson: exactJson(adaptGenerationSpec(spec, context, registry, binding, workerAssets)), compatibility: 'UNKNOWN' };
  }
  const payload = parse(payloadSchema, { format: 'recut-technical-handoff-v1', contextJson: exactJson(context.source),
    compilationJson: exactJson(context.options), specJson: exactJson(spec), assets, workflow,
    gate: { state: 'TECHNICAL_CANDIDATE', backendAuthorization: 'PENDING', assetAccess: 'NOT_VERIFIED', snapshotFreshness: 'NOT_VERIFIED', executionAllowed: false } }, 'GEN_HANDOFF_INVALID');
  checkSource(payload, input.provider, input.workflow?.registry);
  return freeze({ payload, integrity: integrity(payload) });
}
/** expectedSha256 must come from a separately retained trusted record, never the same client body.
 * Integrity validation is not authentication, freshness, replay protection or business approval. */
export function validateTechnicalHandoff(raw: unknown, expectedSha256: string, provider: GenerationProviderDescriptor,
  registry?: ModelCapabilityRegistry): TechnicalHandoff {
  exactJson(raw);
  const candidate = parse(candidateSchema, raw, 'GEN_HANDOFF_INVALID');
  parse(hashSchema, expectedSha256, 'GEN_HANDOFF_PIN_REQUIRED');
  const computed = integrity(candidate.payload);
  if (computed.payloadSha256 !== expectedSha256 || hash(computed) !== hash(candidate.integrity)) throw new GenerationError('GEN_HANDOFF_INTEGRITY_MISMATCH');
  checkSource(candidate.payload, provider, registry);
  return freeze(candidate);
}
