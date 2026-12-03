export const videoJobType = 'CONTROL_VIDEO_GENERATION';

export type VideoRequest = {
  scriptId: string;
  scriptRevision: number;
  contextDigest: string;
  heroAssetId: string;
  heroSha256: string;
};

export type VideoSource = VideoRequest & { scriptVersion: number };

export type VideoSnapshot = {
  source: VideoSource;
  context: Readonly<Record<string, unknown>>;
};

export type Attempt = {
  jobId: string;
  projectId: string;
  attemptId: string;
  snapshot: VideoSnapshot;
  snapshotDigest: string;
  preparation?: PreparedVideo;
};

/** Private, reproducible input for a worker. The Backend binds it to a reservation separately. */
export type PreparedVideo = {
  id: string;
  jobId: string;
  projectId: string;
  snapshotDigest: string;
  configurationDigest: string;
  specDigest: string;
  workflowDigest: string;
  handoffDigest: string;
  handoffJson: string;
};

export class VideoPreparationError extends Error {
  constructor(readonly code: string, readonly retryable = false) { super(code); }
}

export type VideoArtifact = {
  assetId: string;
  mediaType: 'video/mp4';
  sha256: string;
  sizeBytes: number;
  durationMs: number;
};

export type VerifiedVideo = VideoArtifact & {
  jobId: string;
  projectId: string;
  attemptId: string;
  storageKey: string;
  generationSpecRef?: string;
  technicalHandoffRef?: string;
  preparationId?: string;
};

export type ExecutionOutcome =
  | { kind: 'unknown' }
  | { kind: 'not-submitted' }
  | { kind: 'failed' }
  | { kind: 'succeeded'; reference: string };

export type ExecutionEvidence = { jobId: string; attemptId: string; preparationId?: string; outcome: ExecutionOutcome };

export type VideoStatus = {
  jobId: string;
  projectId: string;
  source: VideoSource;
  state: string;
  attempt: number;
  createdAt: string;
  updatedAt: string;
  reconciliation: 'NONE' | 'PENDING' | 'REQUIRED';
  result?: VideoArtifact;
  error?: { code: string; message: string; requestId: string; details: Record<string, never> };
};

export class VideoCommandError extends Error {
  constructor(readonly code:
    | 'NOT_FOUND'
    | 'SCRIPT_NOT_APPROVED'
    | 'SCRIPT_CONTEXT_STALE'
    | 'VIDEO_SOURCE_STALE'
    | 'VIDEO_APPROVAL_REVOKED'
    | 'IDEMPOTENCY_CONFLICT'
    | 'VIDEO_GENERATION_ACTIVE'
    | 'VIDEO_GENERATION_DISABLED',
  ) {
    super(code);
  }
}
