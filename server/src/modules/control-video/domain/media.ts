import type { VerifiedVideo } from './model';

export type MediaPlan = {
  specDigest: string;
  width: number;
  height: number;
  fps: number;
  aspectRatio: '9:16' | '1:1' | '16:9';
  audio: 'later-composition';
  durationSeconds: number;
  scenes: { sceneId: string; startSeconds: number; endSeconds: number; generatedFrames: number }[];
};

export type MediaSource = {
  sceneId: string;
  promptId: string;
  payloadDigest: string;
  endpointKey: string;
  sha256: string;
  sizeBytes: number;
};

export type MediaLease = { assetId: string; sources: MediaSource[] };

export type MediaManifest = {
  snapshotDigest: string;
  specDigest: string;
  configurationDigest: string;
  toolchain: { ffmpeg: string; ffprobe: string };
  profile: { width: number; height: number; fps: number; aspectRatio: string; codec: 'h264'; pixelFormat: 'yuv420p'; audio: 'later-composition' };
  scenes: (MediaSource & { sourceSeconds: number; sourceWidth: number; sourceHeight: number; sourceFps: string;
    sourceAudio: boolean; normalizedSha256: string; normalizedSeconds: number; startFrame: number; endFrame: number;
    operations: readonly string[] })[];
  output: { sha256: string; sizeBytes: number; durationMs: number; frames: number };
};

export type AssembledVideo = VerifiedVideo & { manifest: MediaManifest };
export type MediaFailureCode = 'VIDEO_MEDIA_INPUT' | 'VIDEO_MEDIA_LIMIT' | 'VIDEO_MEDIA_PROBE'
  | 'VIDEO_MEDIA_DURATION' | 'VIDEO_MEDIA_NORMALIZE' | 'VIDEO_MEDIA_ASSEMBLY' | 'VIDEO_MEDIA_QUALITY'
  | 'VIDEO_MEDIA_TIMEOUT' | 'VIDEO_MEDIA_STORAGE' | 'VIDEO_MEDIA_BUSY';

export class VideoMediaError extends Error {
  constructor(readonly code: MediaFailureCode, readonly retryable = false) { super(code); }
}

export const mediaAssetId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const mediaKey = (assetId: string) => 'control-video/' + assetId + '.mp4';
