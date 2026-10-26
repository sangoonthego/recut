import { ScriptBoundaryError, ScriptIdempotencyKeyError, ScriptLifecycleError } from '../../domain/errors';
import type { ControlScriptRepository } from '../ports/repository';
import type { ScriptProvider } from '../ports/provider';
import { ScriptProviderFailure } from '../ports/provider';
import type { ScriptResultBoundary } from '../ports/result-boundary';

export class ControlScriptService {
  private working = false;
  constructor(private readonly repository: ControlScriptRepository,
    private readonly provider: ScriptProvider, private readonly boundary: ScriptResultBoundary,
    private readonly options: { timeoutMs: number }) {}

  validateGenerationKey(key: string) {
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key))
      throw new ScriptIdempotencyKeyError();
  }

  async generate(ownerId: string, projectId: string, key: string) {
    this.validateGenerationKey(key);
    const { jobId } = await this.repository.accept(projectId, ownerId, key);
    return { jobId, statusUrl: '/api/v1/jobs/' + jobId, simulated: this.provider.descriptor.simulated };
  }
  getState(ownerId: string, projectId: string) {
    return this.repository.getState(projectId, ownerId);
  }
  getVersion(ownerId: string, scriptId: string) {
    return this.repository.getVersion(scriptId, ownerId);
  }
  handlesJob(ownerId: string, jobId: string) { return this.repository.ownsJob(jobId, ownerId); }
  save(ownerId: string, scriptId: string, body: unknown) { return this.repository.save(scriptId, ownerId, body); }
  confirm(ownerId: string, scriptId: string, body: unknown) { return this.repository.confirm(scriptId, ownerId, body); }
  async getJob(ownerId: string, jobId: string) {
    const job = await this.repository.getJob(jobId, ownerId);
    if (!job) throw new ScriptLifecycleError('NOT_FOUND');
    return job;
  }

  private async changeJob(ownerId: string, jobId: string, operation: 'retry' | 'cancel') {
    const job = await this.repository.changeJob(jobId, ownerId, operation);
    if (!job) throw new ScriptLifecycleError('NOT_FOUND');
    return job;
  }
  retryJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'retry'); }
  cancelJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'cancel'); }
  recoverInterruptedJobs() { return this.repository.recover(); }

  async processNext(): Promise<boolean> {
    if (this.working) return false;
    this.working = true;
    try {
      const claimed = await this.repository.claim();
      if (!claimed) return false;
      const { job, snapshot } = claimed;
      if (!snapshot) return true;
      let runId: string | undefined;
      let startedAt = performance.now();
      const timeout = new Error('Control Script attempt timed out.');
      try {
        runId = await this.repository.beginRun(job, snapshot, this.provider.descriptor, this.options.timeoutMs);
        if (!runId) return true;
        startedAt = performance.now();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let raw: unknown;
        try {
          const deadline = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => reject(timeout), this.options.timeoutMs);
          });
          raw = await Promise.race([this.provider.generate(snapshot.snapshot), deadline]);
        } finally { clearTimeout(timer); }
        const result = this.boundary.parseResult(raw, { snapshot, descriptor: this.provider.descriptor });
        await this.repository.complete(job, runId, result, Math.round(performance.now() - startedAt));
      } catch (error) {
        const code = error instanceof ScriptBoundaryError || error instanceof ScriptProviderFailure ? error.code
          : error === timeout ? 'AI_PROVIDER_ERROR' : 'INTERNAL_ERROR';
        const retryable = error instanceof ScriptBoundaryError ? false
          : error instanceof ScriptProviderFailure ? error.retryable : true;
        try {
          await this.repository.fail(job, runId, code, retryable,
            error === timeout ? null : Math.round(performance.now() - startedAt));
        } catch { /* Recovery closes interrupted work when failure recording is itself unavailable. */ }
      }
      return true;
    } finally { this.working = false; }
  }
}
