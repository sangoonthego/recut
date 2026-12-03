import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import { mediaKey, VideoMediaError, type MediaManifest, type MediaPlan, type MediaFailureCode } from '../../../domain/media';
import { videoDigest } from '../../../domain/preparation-digest';
import type { VideoMediaProcessor } from '../../../application/ports';
import type { LocalVideoStorage } from './local-storage';

const execute = promisify(execFile);
const MiB = 1024 * 1024;
const limits = {
  scenes: 20, clipBytes: 16 * MiB, inputBytes: 64 * MiB, outputBytes: 32 * MiB,
  duration: 90, pixels: 1920 * 1080, dimension: 1920, fps: 60, processMs: 25_000,
};
const acceptedCodecs = new Set(['h264', 'hevc', 'mpeg4', 'vp9', 'av1']);
const acceptedBrands = new Set(['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'avc1', 'mp41', 'mp42', 'dash']);
const inputOptions = ['-protocol_whitelist', 'file', '-enable_drefs', '0', '-use_absolute_path', '0', '-f', 'mov'];
const hashBytes = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
let rendering = false;

type Stream = {
  codec_type?: string; codec_name?: string; width?: number; height?: number; pix_fmt?: string;
  avg_frame_rate?: string; time_base?: string; duration?: string; nb_frames?: string; start_time?: string;
  sample_aspect_ratio?: string; sample_rate?: string; channels?: number; channel_layout?: string;
  disposition?: { attached_pic?: number }; side_data_list?: { rotation?: number }[];
};

function requireMedia(condition: unknown, code: MediaFailureCode): asserts condition {
  if (!condition) throw new VideoMediaError(code);
}

function rational(value?: string) {
  const components = /^(\d{1,9})\/(\d{1,9})$/.exec(value ?? '');
  if (!components || +components[1]! < 1 || +components[2]! < 1) throw new VideoMediaError('VIDEO_MEDIA_PROBE');
  const numerator = Number(components[1]), denominator = Number(components[2]);
  return { numerator, denominator, value: numerator / denominator };
}

function seconds(value?: string) {
  requireMedia(typeof value === 'string' && /^\d{1,4}(?:\.\d{1,10})?$/.test(value), 'VIDEO_MEDIA_PROBE');
  const duration = Number(value);
  requireMedia(duration > 0 && duration <= limits.duration + 2, 'VIDEO_MEDIA_DURATION');
  return duration;
}

function supportedSize(width: unknown, height: unknown): boolean {
  return typeof width === 'number' && typeof height === 'number' && [width, height].every(x =>
    Number.isInteger(x) && x >= 2 && x <= limits.dimension) && width * height <= limits.pixels;
}

function inspectProbe(raw: string) {
  let data: { format?: { duration?: string; format_name?: string; tags?: { major_brand?: string } }; streams?: Stream[] };
  try { data = JSON.parse(raw); } catch { throw new VideoMediaError('VIDEO_MEDIA_PROBE'); }
  const format = data?.format;
  requireMedia(format && format.format_name?.split(',').includes('mp4')
    && acceptedBrands.has(format.tags?.major_brand ?? '') && Array.isArray(data.streams), 'VIDEO_MEDIA_PROBE');
  const videos = data.streams.filter(item => item.codec_type === 'video');
  const video = videos[0];
  const audio = data.streams.filter(item => item.codec_type === 'audio');
  requireMedia(videos.length === 1 && audio.length <= 1 && data.streams.length === videos.length + audio.length
    && video && !video.disposition?.attached_pic && acceptedCodecs.has(video.codec_name ?? '')
    && supportedSize(video.width, video.height) && video.pix_fmt
    && audio.every(item => Number(item.sample_rate) >= 8000 && Number(item.sample_rate) <= 192000
      && Number.isInteger(item.channels) && item.channels! >= 1 && item.channels! <= 8), 'VIDEO_MEDIA_PROBE');
  const rotation = video.side_data_list?.find(item => item.rotation !== undefined)?.rotation ?? 0;
  const rate = rational(video.avg_frame_rate), base = rational(video.time_base);
  requireMedia(rate.value >= 1 && rate.value <= 120 && rotation % 90 === 0 && Math.abs(rotation) <= 360
    && (video.sample_aspect_ratio === undefined || /^(?:N\/A|[1-9]\d{0,3}:[1-9]\d{0,3})$/.test(video.sample_aspect_ratio)),
  'VIDEO_MEDIA_PROBE');
  const videoSeconds = seconds(video.duration), containerSeconds = seconds(format.duration);
  const start = Number(video.start_time);
  requireMedia(Number.isFinite(start) && Math.abs(start) <= 1 / rate.value
    && containerSeconds + base.value + 0.001 >= videoSeconds, 'VIDEO_MEDIA_PROBE');
  return { video, audio, rate, base, rotation, videoSeconds, containerSeconds };
}

function framesFor(plan: MediaPlan) {
  const { width, height, fps, aspectRatio, durationSeconds, scenes } = plan;
  const [aspectWidth, aspectHeight] = aspectRatio.split(':').map(Number);
  requireMedia(supportedSize(width, height) && width % 2 === 0 && height % 2 === 0
    && width * aspectHeight! === height * aspectWidth! && Number.isInteger(fps) && fps > 0 && fps <= limits.fps
    && durationSeconds > 0 && durationSeconds <= limits.duration && plan.audio === 'later-composition'
    && scenes.length > 0 && scenes.length <= limits.scenes, 'VIDEO_MEDIA_LIMIT');
  let priorEnd = 0;
  const topology = scenes.map(scene => {
    const startFrame = Math.round(scene.startSeconds * fps), endFrame = Math.round(scene.endSeconds * fps);
    const frames = endFrame - startFrame;
    requireMedia(Math.abs(scene.startSeconds - priorEnd) < 1e-7 && frames > 0 && Number.isSafeInteger(scene.generatedFrames)
      && scene.generatedFrames >= frames && scene.generatedFrames <= (limits.duration + 2) * fps, 'VIDEO_MEDIA_DURATION');
    priorEnd = scene.endSeconds;
    return { ...scene, startFrame, endFrame, frames };
  });
  requireMedia(Math.abs(priorEnd - durationSeconds) < 1e-7
    && new Set(scenes.map(scene => scene.sceneId)).size === scenes.length, 'VIDEO_MEDIA_INPUT');
  return topology;
}

function assertOutput(probed: ReturnType<typeof inspectProbe>, plan: MediaPlan, frames: number) {
  const { video, rate, base, audio, rotation, videoSeconds, containerSeconds } = probed;
  const expect = frames / plan.fps;
  // FFprobe decimals and MP4 movie-header timestamps are quantized. Frame counts are exact.
  const tolerance = base.value + 0.001;
  requireMedia(video.codec_name === 'h264' && video.width === plan.width && video.height === plan.height
    && video.pix_fmt === 'yuv420p' && video.sample_aspect_ratio === '1:1' && audio.length === 0 && rotation === 0
    && rate.numerator === plan.fps * rate.denominator && Number(video.nb_frames) === frames
    && Math.abs(Number(video.start_time)) <= base.value
    && Math.abs(videoSeconds - expect) <= tolerance && Math.abs(containerSeconds - expect) <= tolerance, 'VIDEO_MEDIA_QUALITY');
}

type Timings = { probeMs: number; normalizeMs: number; assemblyMs: number; verificationMs: number; storageMs: number; totalMs: number };

export function createFfmpegVideoProcessor(input: {
  ffmpeg: string; ffprobe: string; storage: LocalVideoStorage; timeoutMs?: number; measure?: (timings: Timings) => void;
}): VideoMediaProcessor {
  const { ffmpeg, ffprobe, storage, measure, timeoutMs = 90_000 } = input;
  requireMedia(isAbsolute(ffmpeg) && isAbsolute(ffprobe) && Number.isInteger(timeoutMs)
    && timeoutMs >= 1 && timeoutMs <= 105_000, 'VIDEO_MEDIA_INPUT');
  const configurationDigest = videoDigest({ revision: 1, limits, timeoutMs, ffmpeg, ffprobe,
    profile: 'h264-yuv420p-scale-pad-visual-only', temporalPolicy: 'rounded-boundaries-bound-tail' });
  return {
    leaseMs: timeoutMs + 5_000,
    configurationDigest,
    discard: storage.discard,
    async assemble(attempt, plan, lease, clips) {
      const topology = framesFor(plan);
      const preparation = attempt.preparation;
      requireMedia(preparation && preparation.specDigest === plan.specDigest && clips.length === topology.length
        && lease.sources.length === topology.length && new Set(clips.map(clip => clip.sceneId)).size === clips.length, 'VIDEO_MEDIA_INPUT');
      let totalBytes = 0;
      const ordered = topology.map(scene => {
        const clip = clips.find(item => item.sceneId === scene.sceneId);
        const source = lease.sources.find(item => item.sceneId === scene.sceneId);
        requireMedia(clip && source && clip.mediaType === 'video/mp4' && clip.bytes instanceof Uint8Array
          && source.promptId === clip.promptId && source.endpointKey === clip.endpointKey
          && source.payloadDigest === clip.payloadDigest && source.sizeBytes === clip.sizeBytes
          && source.sha256 === clip.sha256 && clip.sizeBytes === clip.bytes.byteLength, 'VIDEO_MEDIA_INPUT');
        totalBytes += clip.sizeBytes;
        requireMedia(clip.sizeBytes > 0 && clip.sizeBytes <= limits.clipBytes && totalBytes <= limits.inputBytes, 'VIDEO_MEDIA_LIMIT');
        return { scene, clip, source };
      });
      requireMedia(ordered.every(({ clip }) => hashBytes(clip.bytes) === clip.sha256), 'VIDEO_MEDIA_INPUT');
      if (rendering) throw new VideoMediaError('VIDEO_MEDIA_BUSY', true);
      rendering = true;
      const started = performance.now();
      const timing = { probeMs: 0, normalizeMs: 0, assemblyMs: 0, verificationMs: 0, storageMs: 0, totalMs: 0 };
      let work: string | undefined;
      try {
        work = await storage.createWork(lease.assetId);
        async function command(binary: string, args: string[], code: MediaFailureCode) {
          const remaining = Math.floor(timeoutMs - (performance.now() - started));
          if (remaining <= 0) throw new VideoMediaError('VIDEO_MEDIA_TIMEOUT', true);
          try {
            const { stdout } = await execute(binary, args, { cwd: work, timeout: Math.min(remaining, limits.processMs),
              maxBuffer: 128 * 1024, windowsHide: true, shell: false });
            return stdout;
          } catch (error) {
            const timedOut = (error as { killed?: boolean }).killed;
            throw new VideoMediaError(timedOut ? 'VIDEO_MEDIA_TIMEOUT' : code, Boolean(timedOut));
          }
        }
        async function probe(file: string) {
          return inspectProbe(await command(ffprobe, ['-v', 'error', '-max_alloc', String(64 * MiB),
            ...inputOptions, '-show_streams', '-show_format', '-of', 'json', file], 'VIDEO_MEDIA_PROBE'));
        }
        const render = (args: string[], code: MediaFailureCode) => command(ffmpeg,
          ['-nostdin', '-hide_banner', '-v', 'error', '-xerror', '-max_alloc', String(64 * MiB), ...args], code);
        async function version(binary: string) {
          const name = /^(?:ffprobe|ffmpeg) version ([A-Za-z0-9.+_-]{1,150})\s/.exec(await command(binary, ['-version'], 'VIDEO_MEDIA_PROBE'));
          requireMedia(name, 'VIDEO_MEDIA_PROBE');
          return name[1]!;
        }
        const toolchain = { ffmpeg: await version(ffmpeg), ffprobe: await version(ffprobe) };

        const scenes: MediaManifest['scenes'] = [];
        const entries: string[] = [];
        let normalizedBudget = limits.outputBytes;
        for (const [index, { scene, clip, source }] of ordered.entries()) {
          const name = 'input-' + index + '.mp4', output = 'normalized-' + index + '.mp4';
          await writeFile(join(work, name), clip.bytes, { flag: 'wx', mode: 0o600 });
          const probeStart = performance.now(), original = await probe(name);
          timing.probeMs += performance.now() - probeStart;
          const { videoSeconds, containerSeconds, rate } = original;
          // Allow one source-frame quantization at a bound edge, then require exact normalized frame count.
          const edge = 1 / rate.value + original.base.value;
          requireMedia(videoSeconds + edge >= scene.frames / plan.fps
            && videoSeconds <= scene.generatedFrames / plan.fps + edge
            && containerSeconds <= scene.generatedFrames / plan.fps + edge, 'VIDEO_MEDIA_DURATION');
          const normalizeStart = performance.now();
          const scale = 'scale=' + plan.width + ':' + plan.height
            + ':force_original_aspect_ratio=decrease:force_divisible_by=2:reset_sar=1';
          const pad = 'pad=' + plan.width + ':' + plan.height + ':(ow-iw)/2:(oh-ih)/2';
          const filter = [scale, pad, 'fps=' + plan.fps + ':start_time=0', 'trim=end_frame=' + scene.frames,
            'setpts=PTS-STARTPTS', 'format=yuv420p'].join(',');
          requireMedia(normalizedBudget > 0, 'VIDEO_MEDIA_LIMIT');
          await render(['-filter_threads', '1', '-threads', '1', '-err_detect', 'explode', ...inputOptions, '-i', name,
            '-map', '0:v:0', '-an', '-sn', '-dn', '-map_metadata', '-1', '-vf', filter,
            '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-g', String(plan.fps), '-bf', '0',
            '-video_track_timescale', String(plan.fps * 1000), '-fs', String(normalizedBudget), '-n', output],
          'VIDEO_MEDIA_NORMALIZE');
          const normalized = await probe(output);
          assertOutput(normalized, plan, scene.frames);
          const normalizedPath = join(work, output), size = (await stat(normalizedPath)).size;
          requireMedia(size > 0 && size <= normalizedBudget, 'VIDEO_MEDIA_LIMIT');
          normalizedBudget -= size;
          const normalizedSha256 = hashBytes(await readFile(normalizedPath));
          timing.normalizeMs += performance.now() - normalizeStart;
          entries.push("file '" + output + "'", 'duration ' + (scene.frames / plan.fps).toFixed(9));
          scenes.push({ ...source, sourceSeconds: videoSeconds, sourceWidth: original.video.width!, sourceHeight: original.video.height!,
            sourceFps: original.video.avg_frame_rate!, sourceAudio: original.audio.length > 0, normalizedSha256,
            normalizedSeconds: normalized.videoSeconds, startFrame: scene.startFrame, endFrame: scene.endFrame,
            operations: ['scale-to-fit', 'center-pad', 'constant-fps', 'bound-tail', 'video-only'] });
        }
        const assemblyStart = performance.now();
        await writeFile(join(work, 'timeline.ffconcat'), 'ffconcat version 1.0\n' + entries.join('\n') + '\n', { flag: 'wx' });
        await render(['-protocol_whitelist', 'file', '-f', 'concat', '-safe', '1', '-i', 'timeline.ffconcat',
          '-map', '0:v:0', '-c', 'copy', '-map_metadata', '-1', '-movflags', '+faststart',
          '-fs', String(limits.outputBytes), '-n', 'final.mp4'], 'VIDEO_MEDIA_ASSEMBLY');
        timing.assemblyMs = performance.now() - assemblyStart;
        const verificationStart = performance.now(), final = await probe('final.mp4');
        const frames = topology.at(-1)!.endFrame;
        assertOutput(final, plan, frames);
        const decoded = await render(['-threads', '1', '-err_detect', 'explode', ...inputOptions, '-i', 'final.mp4',
          '-map', '0:v:0', '-an', '-progress', 'pipe:1', '-nostats', '-f', 'null', '-'], 'VIDEO_MEDIA_QUALITY');
        requireMedia(Number([...decoded.matchAll(/^frame=(\d+)\r?$/gm)].at(-1)?.[1]) === frames
          && /^progress=end\r?$/m.test(decoded), 'VIDEO_MEDIA_QUALITY');
        const finalPath = join(work, 'final.mp4'), sizeBytes = (await stat(finalPath)).size;
        requireMedia(sizeBytes > 0 && sizeBytes <= limits.outputBytes, 'VIDEO_MEDIA_LIMIT');
        const bytes = await readFile(finalPath), sha256 = hashBytes(bytes);
        requireMedia(bytes.length === sizeBytes, 'VIDEO_MEDIA_QUALITY');
        timing.verificationMs = performance.now() - verificationStart;
        const storageStart = performance.now(), storageKey = mediaKey(lease.assetId);
        const stored = await storage.blob.put(storageKey, bytes, 'video/mp4');
        const durable = await storage.verify(storageKey);
        requireMedia(stored.key === storageKey && stored.mediaType === 'video/mp4' && stored.sizeBytes === sizeBytes
          && durable.sizeBytes === sizeBytes && durable.sha256 === sha256, 'VIDEO_MEDIA_STORAGE');
        timing.storageMs = performance.now() - storageStart;
        const durationMs = Math.round(final.videoSeconds * 1000);
        const manifest: MediaManifest = { snapshotDigest: attempt.snapshotDigest, specDigest: plan.specDigest,
          configurationDigest, toolchain, profile: { width: plan.width, height: plan.height, fps: plan.fps, aspectRatio: plan.aspectRatio,
            codec: 'h264', pixelFormat: 'yuv420p', audio: plan.audio }, scenes, output: { sha256, sizeBytes, durationMs, frames } };
        timing.totalMs = performance.now() - started;
        measure?.(timing);
        return { assetId: lease.assetId, jobId: attempt.jobId, projectId: attempt.projectId, attemptId: attempt.attemptId,
          storageKey, sha256, sizeBytes, durationMs, mediaType: 'video/mp4', preparationId: preparation.id,
          generationSpecRef: preparation.specDigest, technicalHandoffRef: preparation.handoffDigest, manifest };
      } catch (error) {
        if (error instanceof VideoMediaError) throw error;
        throw new VideoMediaError('VIDEO_MEDIA_STORAGE', true);
      } finally {
        try { if (work) await storage.removeWork(lease.assetId); }
        finally { rendering = false; }
      }
    },
  };
}
