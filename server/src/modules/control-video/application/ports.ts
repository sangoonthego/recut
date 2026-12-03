import type { Attempt, ExecutionEvidence, PreparedVideo, VerifiedVideo, VideoRequest, VideoStatus } from '../domain/model';
import type { RemoteIntent, RemoteObservation, RemoteReceipt, RemoteRun, RetrievedVideo } from '../domain/remote';
import type { AssembledVideo, MediaFailureCode, MediaLease, MediaPlan, MediaSource } from '../domain/media';

export interface VideoAdmission {
  accept(ownerId: string, projectId: string, key: string, input: VideoRequest, enabled: boolean): Promise<string>;
  status(ownerId: string, jobId: string): Promise<VideoStatus>;
}

export interface VideoAttempts {
  reserve(jobId: string): Promise<Attempt | undefined>;
  authorizeSubmission(attempt: Attempt): Promise<boolean>;
  reusablePreparation(attempt: Attempt, configurationDigest: string): Promise<{ attemptId: string; value: PreparedVideo } | undefined>;
  recordPreparation(attempt: Attempt, value: PreparedVideo, reusedFrom?: string): Promise<boolean>;
  failPreparation(attempt: Attempt, code: string, retryable: boolean): Promise<void>;
  unresolved(jobId: string, attemptId: string): Promise<Attempt | undefined>;
  settle(attempt: Attempt, outcome: 'not-submitted' | 'failed'): Promise<boolean>;
  publish(attempt: Attempt, artifact: VerifiedVideo): Promise<boolean>;
}

export interface VideoRemoteAttempts extends VideoAttempts {
  beginRemote(attempt: Attempt, intent: RemoteIntent): Promise<boolean>;
  claimRemotePrompt(attempt: Attempt, sceneId: string): Promise<boolean>;
  recordRemoteReceipt(attempt: Attempt, sceneId: string, receipt: RemoteReceipt): Promise<boolean>;
  finishRemoteDispatch(attempt: Attempt): Promise<void>;
  claimRemoteMonitor(attempt: Attempt, endpointKey: string, leaseMs: number): Promise<RemoteRun | undefined>;
  finishRemoteMonitor(attempt: Attempt, token: string, observations: RemoteObservation[], artifact?: VerifiedVideo): Promise<boolean>;
  claimRemoteMedia(attempt: Attempt, token: string, observations: RemoteObservation[], sources: MediaSource[],
    configurationDigest: string, leaseMs: number): Promise<MediaLease | undefined>;
  finishRemoteMedia(attempt: Attempt, token: string, outcome: AssembledVideo | { code: MediaFailureCode; retryable: boolean }): Promise<boolean>;
  discardableMedia(jobId: string, attemptId: string): Promise<string[]>;
}

export interface VideoRemoteProvider {
  readonly endpointKey: string;
  readonly monitorLeaseMs: number;
  stage(attempt: Attempt): Promise<{ intent: RemoteIntent; submit(sceneId: string): Promise<RemoteReceipt> }>;
  observe(run: RemoteRun): Promise<{ observations: RemoteObservation[]; retrieved: RetrievedVideo[] }>;
}

export type VerifyRetrievedVideo = (attempt: Attempt, retrieved: readonly RetrievedVideo[]) => Promise<VerifiedVideo | undefined>;

export interface VideoMediaProcessor {
  readonly leaseMs: number;
  readonly configurationDigest: string;
  assemble(attempt: Attempt, plan: MediaPlan, lease: MediaLease, retrieved: readonly RetrievedVideo[]): Promise<AssembledVideo>;
  discard(assetId: string): Promise<void>;
}

export type RemoteVideoExecution = { provider: VideoRemoteProvider } &
  ({ verify: VerifyRetrievedVideo; media?: never } | { media: VideoMediaProcessor; verify?: never });

export interface VideoPreparation {
  readonly configurationDigest: string;
  prepare(attempt: Attempt): Promise<PreparedVideo>;
  validate(attempt: Attempt, preparation: PreparedVideo): Promise<void>;
}

/** Backend-only adapters. The HTTP application has no access to execution or reconciliation. */
export interface VideoExecutionAdapters {
  submit(attempt: Attempt): Promise<ExecutionEvidence>;
  inspect(attempt: Attempt): Promise<ExecutionEvidence>;
  /** Returns evidence of previously stored, private bytes verified for this attempt. */
  verify(attempt: Attempt, reference: string): Promise<VerifiedVideo | undefined>;
}
