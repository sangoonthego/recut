import { VideoPreparationError, type Attempt, type ExecutionEvidence } from '../domain/model';
import { VideoMediaError, type AssembledVideo, type MediaFailureCode } from '../domain/media';
import type { RemoteVideoExecution, VideoAttempts, VideoExecutionAdapters, VideoPreparation, VideoRemoteAttempts, VideoRemoteProvider } from './ports';

export class VideoExecution {
  constructor(private readonly store: VideoAttempts, private readonly adapters: VideoExecutionAdapters,
    private readonly preparation?: VideoPreparation, private readonly remote?: RemoteVideoExecution & { store: VideoRemoteAttempts }) {}

  async run(jobId: string): Promise<boolean> {
    let attempt = await this.store.reserve(jobId);
    if (attempt && this.preparation) attempt = await this.prepare(attempt, this.preparation);
    if (attempt && this.remote) return this.dispatch(attempt, this.remote);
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

  private async dispatch(attempt: Attempt, remote: NonNullable<VideoExecution['remote']>): Promise<boolean> {
    let staged;
    try {
      staged = await remote.provider.stage(attempt);
    } catch (error) {
      const failure = error instanceof VideoPreparationError ? error : new VideoPreparationError('VIDEO_WORKER_PREFLIGHT_FAILED');
      await this.store.failPreparation(attempt, failure.code, failure.retryable);
      return false;
    }
    if (!await remote.store.beginRemote(attempt, staged.intent)) return false;
    try {
      for (const { sceneId } of staged.intent.prompts) {
        if (!await remote.store.claimRemotePrompt(attempt, sceneId)) break;
        let receipt;
        try { receipt = await staged.submit(sceneId); }
        catch { break; } // Any response failure leaves the per-scene submission unresolved.
        if (!await remote.store.recordRemoteReceipt(attempt, sceneId, receipt) || receipt.kind === 'rejected') break;
      }
    } finally { await remote.store.finishRemoteDispatch(attempt); }
    return this.monitor(attempt, remote);
  }

  private async monitor(attempt: Attempt, remote: NonNullable<VideoExecution['remote']>): Promise<boolean> {
    const run = await remote.store.claimRemoteMonitor(attempt, remote.provider.endpointKey, remote.provider.monitorLeaseMs);
    if (!run?.monitor) return false;
    let observations: Awaited<ReturnType<VideoRemoteProvider['observe']>>['observations'] = [];
    let artifact;
    let clips: Awaited<ReturnType<VideoRemoteProvider['observe']>>['retrieved'] = [];
    try {
      const observation = await remote.provider.observe(run);
      observations = observation.observations;
      clips = observation.retrieved;
      if (clips.length && remote.verify) artifact = await remote.verify(attempt, clips);
    } catch { /* A failed read or verifier does not resolve the hold. */ }
    if (remote.media && run.mediaPlan && clips.length) {
      const sources = clips.map(({ sceneId, promptId, endpointKey, payloadDigest, sha256, sizeBytes }) =>
        ({ sceneId, promptId, endpointKey, payloadDigest, sha256, sizeBytes }));
      const lease = await remote.store.claimRemoteMedia(attempt, run.monitor.token, observations, sources,
        remote.media.configurationDigest, remote.media.leaseMs);
      if (lease) {
        let outcome: AssembledVideo | { code: MediaFailureCode; retryable: boolean };
        try { outcome = await remote.media.assemble(attempt, run.mediaPlan, lease, clips); }
        catch (error) {
          outcome = error instanceof VideoMediaError ? { code: error.code, retryable: error.retryable }
            : { code: 'VIDEO_MEDIA_STORAGE', retryable: true };
        }
        try { return await remote.store.finishRemoteMedia(attempt, run.monitor.token, outcome); }
        finally { await this.cleanupMedia(attempt.jobId, attempt.attemptId); }
      }
    }
    return remote.store.finishRemoteMonitor(attempt, run.monitor.token, observations, artifact);
  }

  /** Safe to call after restart or an ambiguous database commit. An active or published key is excluded in the store. */
  async cleanupMedia(jobId: string, attemptId: string): Promise<void> {
    const remote = this.remote;
    if (!remote?.media) return;
    const candidates = await remote.store.discardableMedia(jobId, attemptId).catch(() => []);
    for (const assetId of candidates) await remote.media.discard(assetId).catch(() => {});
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
    await this.cleanupMedia(jobId, attemptId);
    const attempt = await this.store.unresolved(jobId, attemptId);
    if (!attempt) return false;
    if (this.remote) return this.monitor(attempt, this.remote);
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
