import { VideoPreparationError, type Attempt, type ExecutionEvidence } from '../domain/model';
import type { VideoAttempts, VideoExecutionAdapters, VideoPreparation } from './ports';

export class VideoExecution {
  constructor(private readonly store: VideoAttempts, private readonly adapters: VideoExecutionAdapters,
    private readonly preparation?: VideoPreparation) {}

  async run(jobId: string): Promise<boolean> {
    let attempt = await this.store.reserve(jobId);
    if (attempt && this.preparation) attempt = await this.prepare(attempt, this.preparation);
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

  private async prepare(attempt: Attempt, preparation: VideoPreparation): Promise<Attempt | undefined> {
    const reusable = await this.store.reusablePreparation(attempt, preparation.configurationDigest);
    let value;
    try {
      value = reusable?.value ?? await preparation.prepare(attempt);
      await preparation.validate(attempt, value);
    } catch (error) {
      const failure = error instanceof VideoPreparationError ? error : new VideoPreparationError('VIDEO_PREPARATION_FAILED');
      await this.store.failPreparation(attempt, failure.code, failure.retryable);
      return undefined;
    }
    if (!await this.store.recordPreparation(attempt, value, reusable?.attemptId)) return undefined;
    return { ...attempt, preparation: value };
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
    if (evidence.jobId !== attempt.jobId || evidence.attemptId !== attempt.attemptId
      || evidence.preparationId !== attempt.preparation?.id) return false;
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
