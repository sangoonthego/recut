import { createHash } from 'node:crypto';
import { compileAdaptiveGeneration, type GenerationPromptProvider } from '../../../../../../../ai/src/generation-preparation/adaptive-compiler';
import { normalizeAdaptiveContext } from '../../../../../../../ai/src/generation-preparation/adaptive-context';
import { GenerationError, parse, providerDescriptorSchema } from '../../../../../../../ai/src/generation-preparation/generation-spec';
import type { BindingOptions, ModelCapabilityRegistry } from '../../../../../../../ai/src/generation-preparation/model-adapter';
import { canonicalHandoffJson, createTechnicalHandoff, validateTechnicalHandoff } from '../../../../../../../ai/src/generation-preparation/technical-handoff';
import type { VideoPreparation } from '../../../application/ports';
import { VideoPreparationError, type Attempt, type PreparedVideo } from '../../../domain/model';
import { videoDigest } from '../../../domain/preparation-digest';

export interface ControlVideoPreparationOptions {
  provider: GenerationPromptProvider;
  registry: ModelCapabilityRegistry;
  targetCapabilityId: string;
  binding: BindingOptions;
  readHero(reference: { projectId: string; assetId: string }): Promise<Uint8Array>;
}

function translate(error: unknown): never {
  if (error instanceof VideoPreparationError) throw error;
  if (error instanceof GenerationError) throw new VideoPreparationError(error.code, error.retryable);
  throw new VideoPreparationError('VIDEO_PREPARATION_FAILED');
}

/** Isolated adapter for the actual AI pipeline. Only simulation providers and fixture workflows qualify. */
export function createControlVideoPreparation(options: ControlVideoPreparationOptions) {
  const { registry, readHero } = options;
  const descriptor = parse(providerDescriptorSchema, options.provider.descriptor, 'GEN_PROVIDER_INVALID');
  const binding = structuredClone(options.binding);
  const compilation = { targetCapabilityId: options.targetCapabilityId };
  if (!descriptor.simulated || binding.mode !== 'fixture'
    || binding.targetProfileId && binding.targetProfileId !== compilation.targetCapabilityId) {
    throw new VideoPreparationError('VIDEO_OFFLINE_CONFIGURATION_REQUIRED');
  }
  const compile = options.provider.compile.bind(options.provider);
  let template = null;
  try { template = registry.get(compilation.targetCapabilityId); }
  catch (error) { if (!(error instanceof GenerationError) || error.code !== 'GEN_MODEL_UNAVAILABLE') throw error; }
  const configurationDigest = videoDigest({ descriptor, compilation, binding, template,
    integrationVersion: 'control-video-preparation-v1', compilerVersion: 'adaptive-v1', adapterVersion: 'generation-binding-v2' });

  function input(attempt: Attempt) {
    if (videoDigest(attempt.snapshot) !== attempt.snapshotDigest) throw new VideoPreparationError('VIDEO_SNAPSHOT_MISMATCH');
    // JSONB may reorder keys. Normalize order before the existing order-sensitive compiler fingerprint.
    const normalized = normalizeAdaptiveContext(JSON.parse(canonicalHandoffJson(attempt.snapshot.context)), compilation);
    const { source } = normalized;
    const { approvedScript: script } = source;
    const pin = attempt.snapshot.source;
    if (source.source.kind !== 'backend-approved' || source.projectId !== attempt.projectId
      || script.id !== pin.scriptId || script.version !== pin.scriptVersion || script.revision !== pin.scriptRevision
      || script.context.contextDigest !== pin.contextDigest) throw new VideoPreparationError('VIDEO_SNAPSHOT_MISMATCH');
    const heroes = source.assets.filter(asset => asset.role === 'hero' && asset.required);
    const hero = heroes[0];
    if (heroes.length !== 1 || !hero || hero.id !== pin.heroAssetId || hero.sha256 !== pin.heroSha256
      || hero.reference.kind !== 'backend-asset' || hero.reference.assetId !== pin.heroAssetId) {
      throw new VideoPreparationError('VIDEO_HERO_MISMATCH');
    }
    if (hero.mediaType !== 'image/png') throw new VideoPreparationError('VIDEO_HERO_FORMAT_UNSUPPORTED');
    return { normalized, hero };
  }

  async function verifiedBytes(attempt: Attempt, assetId: string) {
    try {
      const bytes = await readHero({ projectId: attempt.projectId, assetId });
      if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > 10_000_000)
        throw new VideoPreparationError('VIDEO_HERO_INVALID');
      const captured = new Uint8Array(bytes);
      if (createHash('sha256').update(captured).digest('hex') !== attempt.snapshot.source.heroSha256)
        throw new VideoPreparationError('VIDEO_HERO_MISMATCH');
      return captured;
    } catch (error) {
      if (error instanceof VideoPreparationError) throw error;
      throw new VideoPreparationError('VIDEO_HERO_UNAVAILABLE');
    }
  }

  async function restore(attempt: Attempt, value: PreparedVideo) {
    try {
      const { normalized, hero } = input(attempt);
      const { id, ...body } = value;
      if (Object.keys(value).length !== 9 || value.handoffJson.length > 2_000_000
        || value.jobId !== attempt.jobId || value.projectId !== attempt.projectId || value.snapshotDigest !== attempt.snapshotDigest
        || value.configurationDigest !== configurationDigest || videoDigest(body) !== id) {
        throw new VideoPreparationError('VIDEO_PREPARATION_MISMATCH');
      }
      const handoff = validateTechnicalHandoff(JSON.parse(value.handoffJson), value.handoffDigest, descriptor, registry);
      if (!handoff.payload.workflow || handoff.integrity.specSha256 !== value.specDigest
        || handoff.integrity.workflowSha256 !== value.workflowDigest
        || canonicalHandoffJson(JSON.parse(handoff.payload.contextJson)) !== canonicalHandoffJson(normalized.source)
        || canonicalHandoffJson(JSON.parse(handoff.payload.compilationJson)) !== canonicalHandoffJson(normalized.options)
        || canonicalHandoffJson(JSON.parse(handoff.payload.workflow.bindingJson)) !== canonicalHandoffJson(binding)
        || !handoff.payload.assets.some(asset => asset.assetId === hero.id && asset.verification === 'bytes-matched'
          && asset.observedSha256 === hero.sha256)) throw new VideoPreparationError('VIDEO_PREPARATION_MISMATCH');
      const bytes = await verifiedBytes(attempt, hero.id);
      return { normalized, hero, bytes, handoff, registry, binding: structuredClone(binding),
        spec: JSON.parse(handoff.payload.specJson) as unknown, template: registry.get(compilation.targetCapabilityId) };
    } catch (error) { return translate(error); }
  }

  return {
    configurationDigest,
    async prepare(attempt) {
      try {
        const { normalized, hero } = input(attempt);
        registry.get(compilation.targetCapabilityId);
        const bytes = await verifiedBytes(attempt, hero.id);
        const spec = await compileAdaptiveGeneration(normalized.source, normalized.options, { descriptor, compile });
        const handoff = createTechnicalHandoff({ context: normalized.source, compilation: normalized.options, spec,
          provider: descriptor, assets: [{ assetId: hero.id, bytes }],
          workflow: { registry, binding, workerAssets: [{ assetId: hero.id, sha256: attempt.snapshot.source.heroSha256,
            workerFile: 'asset-' + attempt.snapshot.source.heroSha256.slice(0, 24) + '.png' }] } });
        const body = { jobId: attempt.jobId, projectId: attempt.projectId, snapshotDigest: attempt.snapshotDigest,
          configurationDigest, specDigest: handoff.integrity.specSha256, workflowDigest: handoff.integrity.workflowSha256,
          handoffDigest: handoff.integrity.payloadSha256, handoffJson: JSON.stringify(handoff) };
        if (body.handoffJson.length > 2_000_000) throw new VideoPreparationError('VIDEO_HANDOFF_TOO_LARGE');
        return { ...body, id: videoDigest(body) };
      } catch (error) { return translate(error); }
    },
    async validate(attempt, value) { await restore(attempt, value); },
    restore,
  } satisfies VideoPreparation & { restore: typeof restore };
}
