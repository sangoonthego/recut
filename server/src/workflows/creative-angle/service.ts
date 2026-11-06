import { ContractViolation, validateContract } from '../../../../contracts/runtime';
import { CreativeAngleStateError, type AngleDto, type CreativeAngleRepository } from '../../modules/creative-angle/repository';
import { executeValidatedCreativeAngles, type CreativeAngleProvider } from '../../integrations/ai/creative-angle';
import { AppError } from '../../shared/errors';
import { dispatchProvider, type ProviderRoute } from '../../shared/kernel/provider-route';

export class CreativeAngleApplicationService {
  private working = false;
  constructor(private readonly repository: CreativeAngleRepository, private readonly provider: CreativeAngleProvider,
    private readonly route?: ProviderRoute<CreativeAngleProvider>) {}

  private async command<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof CreativeAngleStateError) throw new AppError(error.code === 'NOT_FOUND' ? 404 : 409, error.code,
        'Creative Angle state does not allow this operation.');
      throw error;
    }
  }
  getState(ownerId: string, projectId: string) {
    return this.command(() => this.repository.getState(projectId, ownerId));
  }
  async generate(ownerId: string, projectId: string, key: string, body: AngleDto['GenerateCreativeAnglesRequest']) {
    validateContract('GenerateCreativeAnglesRequest', body);
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
    const job = await this.command(() => this.repository.start(projectId, ownerId, key));
    return { jobId: job.snapshot.id, statusUrl: `/api/v1/jobs/${job.snapshot.id}`,
      simulated: this.provider.descriptor.simulated } satisfies AngleDto['JobAccepted'];
  }
  confirm(ownerId: string, angleId: string) {
    return this.command(() => this.repository.confirm(angleId, ownerId));
  }
  async handlesJob(ownerId: string, jobId: string) { return Boolean(await this.repository.getJob(jobId, ownerId)); }
  async getJob(ownerId: string, jobId: string) {
    const job = await this.repository.getJob(jobId, ownerId);
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
    return job.snapshot;
  }
  private async changeJob(ownerId: string, jobId: string, operation: 'retry' | 'cancel') {
    const job = await this.command(() => this.repository.changeJob(jobId, ownerId, operation));
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
    return job.snapshot;
  }
  retryJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'retry'); }
  cancelJob(ownerId: string, jobId: string) { return this.changeJob(ownerId, jobId, 'cancel'); }
  recoverInterruptedJobs() { return this.repository.recover(); }

  async processNext(): Promise<boolean> {
    if (this.working) return false;
    this.working = true;
    try {
      const job = await this.repository.claim();
      if (!job) return false;
      let runId: string | undefined;
      let startedAt = performance.now();
      try {
        const output = await dispatchProvider(this.provider, this.route, async (provider, started) => {
          runId = undefined;
          runId = await this.repository.beginRun(job, provider.descriptor);
          started(runId);
          startedAt = performance.now();
          return executeValidatedCreativeAngles(provider, job.input);
        });
        if (!runId) throw new Error('Missing Creative Angle run.');
        await this.repository.complete(job, runId, output, Math.round(performance.now() - startedAt));
      } catch (error) {
        const final = error instanceof ContractViolation || error instanceof AppError || error instanceof CreativeAngleStateError;
        const code = error instanceof ContractViolation ? 'AI_SCHEMA_INVALID'
          : error instanceof AppError || error instanceof CreativeAngleStateError ? error.code : 'AI_PROVIDER_ERROR';
        await this.repository.fail(job, runId, code, !final, Math.round(performance.now() - startedAt));
      }
      return true;
    } finally { this.working = false; }
  }
}
