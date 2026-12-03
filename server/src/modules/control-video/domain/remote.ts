import type { MediaPlan, MediaSource } from './media';

export type RemotePrompt = {
  sceneId: string;
  clientId: string;
  graphDigest: string;
  payloadDigest: string;
  outputNodeIds: readonly string[];
};

export type RemoteIntent = {
  endpointKey: string;
  uploadDigest: string;
  preparedWorkflowDigest: string;
  executionMs: number;
  mediaPlan?: MediaPlan;
  prompts: readonly RemotePrompt[];
};

export type RemotePromptState = RemotePrompt & {
  state: 'ready' | 'sending' | 'accepted' | 'rejected' | 'skipped';
  promptId?: string;
  sendingAt?: string;
  receiptAt?: string;
  observation?: 'queued' | 'running' | 'unknown' | 'failed' | 'succeeded';
  observedAt?: string;
};

export type RemoteRun = Omit<RemoteIntent, 'prompts'> & {
  prompts: RemotePromptState[];
  deadline: string;
  dispatchFinished: boolean;
  monitor?: { token: string; expiresAt: string };
  remoteCompleted?: boolean;
  media?: { configurationDigest: string; sources: MediaSource[]; candidates: string[]; lastFailure?: string };
};

export type RemoteReceipt = { kind: 'accepted'; promptId: string } | { kind: 'rejected' };
export type RemoteObservation = {
  sceneId: string;
  promptId: string;
  kind: NonNullable<RemotePromptState['observation']>;
};

/** Raw, bounded candidate bytes and their provenance, prior to Phase 3 media verification. */
export type RetrievedVideo = {
  sceneId: string;
  endpointKey: string;
  promptId: string;
  payloadDigest: string;
  bytes: Uint8Array;
  sha256: string;
  sizeBytes: number;
  mediaType: 'video/mp4';
};
