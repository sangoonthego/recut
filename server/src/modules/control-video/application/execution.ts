import type { Attempt, ExecutionEvidence } from '../domain/model';
import type { VideoAttempts, VideoExecutionAdapters } from './ports';

export class VideoExecution {
  constructor(private readonly store: VideoAttempts, private readonly adapters: VideoExecutionAdapters) {}

  async run(jobId: string): Promise<boolean> {
    const attempt = await this.store.reserve(jobId);
    if (!attempt || !await this.store.authorizeSubmission(attempt)) return false;
    let evidence: ExecutionEvidence;
    try {
      evidence = await this.adapters.submit(attempt);
    } catch {
      // The durable submission record already holds the project for an unknown outcome.
      return false;
    }
    return this.resolve(attempt, evidence);
  }

  async reconcile(jobId: string, attemptId: string): Promise<boolean> {
    const attempt = await this.store.unresolved(jobId, attemptId);
    if (!attempt) return false;
    let evidence: ExecutionEvidence;
    try {
      evidence = await this.adapters.inspect(attempt);
    } catch {
      return false;
    }
    return this.resolve(attempt, evidence);
  }

  private async resolve(attempt: Attempt, evidence: ExecutionEvidence): Promise<boolean> {
    if (evidence.jobId !== attempt.jobId || evidence.attemptId !== attempt.attemptId) return false;
    const { outcome } = evidence;
    if (outcome.kind === 'unknown') return false;
    if (outcome.kind !== 'succeeded') return this.store.settle(attempt, outcome.kind);
    let artifact;
    try {
      artifact = await this.adapters.verify(attempt, outcome.reference);
    } catch {
      return false;
    }
    return artifact ? this.store.publish(attempt, artifact) : false;
  }
}
