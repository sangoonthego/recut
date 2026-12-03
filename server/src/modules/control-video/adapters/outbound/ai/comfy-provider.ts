import sharp from 'sharp';
import { setTimeout as delay } from 'node:timers/promises';
import { ComfyUIClientAdapter, type ComfyHttpConfig, type ComfyObservation } from '../../../../../../../ai/src/generation-preparation/comfyui-client';
import { adaptGenerationSpec } from '../../../../../../../ai/src/generation-preparation/model-adapter';
import { preflightBoundWorkflow, validateMockTarget, type MockWorkflowTarget } from '../../../../../../../ai/src/generation-preparation/workflow-preflight';
import { GenerationError, generationSpecSchema } from '../../../../../../../ai/src/generation-preparation/generation-spec';
import type { VideoRemoteProvider } from '../../../application/ports';
import { VideoPreparationError } from '../../../domain/model';
import type { RemoteObservation, RetrievedVideo } from '../../../domain/remote';
import type { createControlVideoPreparation } from './preparation';

export interface ComfyVideoOptions {
  http: ComfyHttpConfig;
  target: MockWorkflowTarget;
  modelFolders: Readonly<Record<string, readonly string[]>>;
  executionMs: number;
  monitorLeaseMs: number;
  pollReads: number;
  pollDelayMs: number;
}

/** Loopback fixture integration. Trusted deployment configuration is injected at composition. */
export function createComfyVideoProvider(options: ComfyVideoOptions,
  preparation: Pick<ReturnType<typeof createControlVideoPreparation>, 'restore'>): VideoRemoteProvider {
  const client = new ComfyUIClientAdapter(options.http);
  const endpointKey = client.endpointKey;
  const { executionMs, monitorLeaseMs, pollReads, pollDelayMs } = options;
  const { maxUploadBytes, maxDownloadBytes } = options.http;
  const target = validateMockTarget(options.target);
  const folders = Object.entries(structuredClone(options.modelFolders));
  if (!endpointKey || !bounded(executionMs, 1_000, 86_400_000) || !bounded(monitorLeaseMs, 100, 120_000)
    || !bounded(pollReads, 1, 5) || !bounded(pollDelayMs, 0, 5_000)
    || !folders.length || folders.length > 10 || folders.some(([folder, names]) => !/^[A-Za-z0-9_-]{1,100}$/.test(folder)
      || !Array.isArray(names) || names.some(name => !Object.hasOwn(target.models, name)))) {
    throw new VideoPreparationError('VIDEO_WORKER_CONFIGURATION');
  }

  return {
    endpointKey, monitorLeaseMs,
    async stage(attempt) {
      try {
        if (!attempt.preparation) throw new VideoPreparationError('VIDEO_PREPARATION_REQUIRED');
        const { normalized, hero, bytes, registry, binding, spec, template } = await preparation.restore(attempt, attempt.preparation);
        if (!target.mediaTypes.includes('image/png') || hero.mediaType !== 'image/png'
          || bytes.length > maxUploadBytes) throw new VideoPreparationError('VIDEO_HERO_UNSUPPORTED');
        const image = sharp(bytes, { limitInputPixels: 16_777_216 });
        if ((await image.metadata()).format !== 'png') throw new VideoPreparationError('VIDEO_HERO_UNSUPPORTED');
        await image.raw().toBuffer();
        const info = await client.objectInfo() as MockWorkflowTarget['definitions'];
        if (!info || typeof info !== 'object' || Array.isArray(info)
          || template.profile.outputNodes.length !== 1 || template.profile.outputNodes[0]!.classType !== 'SaveVideo'
          || template.profile.outputNodes.some(node => !Object.hasOwn(info, node.classType)
            || (info[node.classType] as { output_node?: boolean })?.output_node !== true)) {
          throw new VideoPreparationError('VIDEO_WORKER_OUTPUT_UNSUPPORTED');
        }
        const models: Record<string, string> = Object.create(null);
        for (const [folder, required] of folders) {
          const available = await client.models(folder);
          for (const name of required) {
            if (!available.includes(name)) throw new VideoPreparationError('VIDEO_WORKER_MODEL_MISSING');
            models[name] = target.models[name];
          }
        }
        const directory = 'recut-' + attempt.attemptId;
        const filename = 'hero-' + attempt.snapshot.source.heroSha256.slice(0, 24) + '.png';
        const expectedFile = directory + '/' + filename;
        const workflows = adaptGenerationSpec(spec, normalized, registry, binding, [{
          assetId: hero.id, sha256: attempt.snapshot.source.heroSha256, workerFile: expectedFile,
        }]);
        const observed = validateMockTarget({ ...target, definitions: info, models,
          availableClasses: Object.keys(info), images: [expectedFile] });
        if (workflows.some(workflow => preflightBoundWorkflow(workflow, template, observed).length))
          throw new VideoPreparationError('VIDEO_WORKER_CAPABILITY_MISMATCH');
        const upload = await client.uploadImage(bytes, filename, directory);
        if (upload.workerFile !== expectedFile || upload.sha256 !== attempt.snapshot.source.heroSha256)
          throw new VideoPreparationError('VIDEO_WORKER_UPLOAD_MISMATCH');
        const prompts = workflows.map((workflow, index) => ({ workflow,
          wire: client.preparePrompt(workflow, attempt.attemptId + '-' + index) }));
        const plan = generationSpecSchema.parse(spec);
        return {
          intent: { endpointKey, executionMs, uploadDigest: upload.sha256, preparedWorkflowDigest: attempt.preparation.workflowDigest,
            mediaPlan: { specDigest: attempt.preparation.specDigest, width: binding.width, height: binding.height,
              fps: workflows[0]!.fps, aspectRatio: plan.output.aspectRatio, audio: plan.output.audioHandling,
              durationSeconds: plan.output.durationSeconds, scenes: plan.shots.map((shot, index) => ({
                sceneId: shot.sceneId, startSeconds: shot.startSeconds, endSeconds: shot.endSeconds,
                generatedFrames: workflows[index]!.frames,
              })) },
            prompts: prompts.map(({ workflow, wire }) => ({ sceneId: workflow.sceneId, outputNodeIds: workflow.outputNodeIds,
              clientId: wire.clientId, graphDigest: wire.graphDigest, payloadDigest: wire.payloadDigest })) },
          async submit(sceneId) {
            const prompt = prompts.find(item => item.workflow.sceneId === sceneId);
            if (!prompt) throw new VideoPreparationError('VIDEO_WORKER_PROMPT_MISSING');
            return client.submitPrompt(prompt.wire);
          },
        };
      } catch (error) {
        if (error instanceof VideoPreparationError) throw error;
        // Preserve only bounded machine codes. A preflight failure cannot imply model execution.
        const code = error instanceof GenerationError && /^(?:COMFY|GEN)_[A-Z0-9_]{1,55}$/.test(error.code)
          ? 'VIDEO_' + error.code : 'VIDEO_WORKER_PREFLIGHT_FAILED';
        throw new VideoPreparationError(code);
      }
    },

    async observe(run) {
      const observations: RemoteObservation[] = [];
      const retrieved: RetrievedVideo[] = [];
      if (run.endpointKey !== endpointKey) return { observations, retrieved };
      // A finite read-only pass. The DB monitor fence remains the final authority.
      const signal = AbortSignal.timeout(monitorLeaseMs);
      const completed: { prompt: typeof run.prompts[number]; evidence: Extract<ComfyObservation, { kind: 'succeeded' }> }[] = [];
      for (const prompt of run.prompts) {
        if (prompt.state !== 'accepted' || !prompt.promptId || signal.aborted) continue;
        const identity = { promptId: prompt.promptId, clientId: prompt.clientId, graphDigest: prompt.graphDigest };
        let evidence: ComfyObservation = { kind: 'unknown' };
        for (let read = 0; read < pollReads && !signal.aborted; read++) {
          try { evidence = await client.observe(identity, prompt.outputNodeIds, signal); }
          catch { evidence = { kind: 'unknown' }; }
          if (evidence.kind === 'failed' || evidence.kind === 'succeeded') break;
          if (read + 1 < pollReads) await delay(pollDelayMs, undefined, { signal }).catch(() => {});
        }
        observations.push({ sceneId: prompt.sceneId, promptId: prompt.promptId, kind: evidence.kind });
        if (evidence.kind === 'succeeded') completed.push({ prompt, evidence });
      }
      if (completed.length === run.prompts.length) {
        try {
          const outputs = completed.map(item => item.evidence.outputs[0]!);
          if (new Set(outputs.map(output => output.subfolder + '/' + output.filename)).size !== outputs.length)
            return { observations, retrieved: [] };
          let total = 0;
          for (const [index, { prompt }] of completed.entries()) {
            const artifact = await client.retrieveVideo(outputs[index]!, signal);
            total += artifact.sizeBytes;
            if (total > maxDownloadBytes) return { observations, retrieved: [] };
            retrieved.push({ ...artifact, sceneId: prompt.sceneId, promptId: prompt.promptId!, endpointKey,
              payloadDigest: prompt.payloadDigest });
          }
        } catch { return { observations, retrieved: [] }; }
      }
      return { observations, retrieved };
    },
  };
}

function bounded(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
