import type { Attempt, ExecutionEvidence, PreparedVideo, VerifiedVideo, VideoRequest, VideoStatus } from '../domain/model';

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
