import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { ContractViolation, validateContract } from '../../../../contracts/runtime';
import type { components } from '../../../../contracts/generated/public';
import { FileRepository, type Database, type JobRecord } from '../../modules/job/repository';
import { projectResponse, profileResponse } from '../../modules/product/mappers';
import { AppError, errorDto } from '../../shared/errors';
import { localProductIntelligence, validatedProductIntelligence, type ProductIntelligence } from '../../integrations/ai/product-intelligence';

type Dto = components['schemas'];
const now = () => new Date().toISOString();
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value);
}
function replay(db: Database, scope: string, key: string, input: unknown) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
  const digest = createHash('sha256').update(canonical(input)).digest('hex');
  const existing = db.commands.find(c => c.scope === scope && c.key === key);
  if (existing && existing.digest !== digest) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Key already used for different input.');
  return { existing, digest };
}

export class GenerationService {
  private working = false;
  constructor(private repository: FileRepository, private provider: ProductIntelligence = localProductIntelligence) {
    if (repository.read().jobs.some(j => j.snapshot.state === 'RUNNING')) repository.transaction(db => {
      for (const job of db.jobs.filter(j => j.snapshot.state === 'RUNNING')) {
        job.snapshot.state = 'FAILED_RETRYABLE';
        job.snapshot.updatedAt = now();
        job.snapshot.error = errorDto(new AppError(503, 'WORKER_INTERRUPTED', 'Retry interrupted work with the same job ID.'), job.requestId);
      }
    });
  }
  createProject(ownerId: string, key: string, input: Dto['CreateProjectRequest']) {
    validateContract('CreateProjectRequest', input);
    return this.repository.transaction(db => {
      const scope = `${ownerId}:projects`;
      const { existing, digest } = replay(db, scope, key, input);
      if (existing) return projectResponse(db.projects.find(p => p.id === existing.resourceId)!);
      const project = { id: randomUUID(), ownerId, title: input.name, createdAt: now() };
      db.projects.push(project);
      db.commands.push({ scope, key, digest, resourceId: project.id });
      return projectResponse(project);
    });
  }
  getProject(ownerId: string, id: string) {
    const project = this.repository.read().projects.find(p => p.id === id && p.ownerId === ownerId);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    return projectResponse(project);
  }
  submitProfile(ownerId: string, projectId: string, key: string, input: Dto['ProductProfileRequest'], requestId: string): Dto['JobAccepted'] {
    this.getProject(ownerId, projectId);
    validateContract('ProductProfileRequest', input);
    return this.repository.transaction(db => {
      const scope = `${ownerId}:${projectId}:product-profile`;
      const { existing, digest } = replay(db, scope, key, input);
      const id = existing?.resourceId ?? randomUUID();
      if (!existing) {
        db.jobs.push({ ownerId, input: input.input, requestId, snapshot: {
          id, projectId, state: 'QUEUED', attempt: 0, createdAt: now(), updatedAt: now(),
        } });
        db.commands.push({ scope, key, digest, resourceId: id });
      }
      return { jobId: id, statusUrl: `/api/v1/jobs/${id}`, simulated: true };
    });
  }
  private ownedJob(ownerId: string, id: string): JobRecord {
    const job = this.repository.read().jobs.find(j => j.snapshot.id === id && j.ownerId === ownerId);
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
    return job;
  }
  getJob(ownerId: string, id: string) { return this.ownedJob(ownerId, id).snapshot; }
  getProfile(ownerId: string, id: string) {
    const profile = this.repository.read().profiles.find(p => p.id === id && p.ownerId === ownerId);
    if (!profile) throw new AppError(404, 'NOT_FOUND', 'Product profile not found.');
    return profileResponse(profile);
  }
  retry(ownerId: string, id: string) {
    const snapshot = this.getJob(ownerId, id);
    if (['QUEUED', 'RUNNING', 'SUCCEEDED'].includes(snapshot.state)) return snapshot;
    if (snapshot.state !== 'FAILED_RETRYABLE') throw new AppError(409, 'JOB_NOT_RETRYABLE', 'This job cannot be retried.');
    return this.repository.transaction(db => {
      const job = db.jobs.find(j => j.snapshot.id === id)!;
      job.snapshot.state = 'QUEUED'; job.snapshot.updatedAt = now();
      delete job.snapshot.error;
      return job.snapshot;
    });
  }
  cancel(ownerId: string, id: string) {
    const snapshot = this.getJob(ownerId, id);
    if (snapshot.state === 'CANCELLED') return snapshot;
    if (!['QUEUED', 'FAILED_RETRYABLE'].includes(snapshot.state)) throw new AppError(409, 'JOB_NOT_CANCELLABLE', 'Job already started or finished.');
    return this.repository.transaction(db => {
      const job = db.jobs.find(j => j.snapshot.id === id)!;
      job.snapshot.state = 'CANCELLED'; job.snapshot.updatedAt = now();
      delete job.snapshot.error;
      return job.snapshot;
    });
  }
  async processNext(): Promise<boolean> {
    if (this.working) return false;
    const queued = this.repository.read().jobs.find(j => j.snapshot.state === 'QUEUED');
    if (!queued) return false;
    this.working = true;
    try {
      const job = this.repository.transaction(db => {
        const job = db.jobs.find(j => j.snapshot.id === queued.snapshot.id)!;
        job.snapshot.state = 'RUNNING'; job.snapshot.stage = 'ANALYZING';
        job.snapshot.attempt++; job.snapshot.updatedAt = now();
        return job;
      });
      try {
        const output = await validatedProductIntelligence(this.provider, { taskId: job.snapshot.id, input: job.input });
        if (output.taskId !== job.snapshot.id || !isDeepStrictEqual(
          [output.facts.name, output.facts.brand, output.facts.category], [job.input.name, job.input.brand, job.input.category]
        )) throw new AppError(422, 'AI_IDENTITY_MISMATCH', 'Analysis does not match the requested product.');
        this.repository.transaction(db => {
          const current = db.jobs.find(j => j.snapshot.id === job.snapshot.id)!;
          const revision = Math.max(0, ...db.profiles.filter(p => p.projectId === job.snapshot.projectId).map(p => p.revision)) + 1;
          const id = randomUUID();
          db.profiles.push({ id, ownerId: job.ownerId, projectId: job.snapshot.projectId, revision, analysis: output.facts, provenance: output.provenance });
          current.snapshot.state = 'SUCCEEDED'; current.snapshot.updatedAt = now();
          current.snapshot.result = { kind: 'PRODUCT_PROFILE', id, version: revision };
        });
      } catch (error) {
        this.repository.transaction(db => {
          const current = db.jobs.find(j => j.snapshot.id === job.snapshot.id)!;
          const final = error instanceof ContractViolation || error instanceof AppError || current.snapshot.attempt >= 3;
          current.snapshot.state = final ? 'FAILED_FINAL' : 'FAILED_RETRYABLE';
          current.snapshot.updatedAt = now();
          current.snapshot.error = errorDto(new AppError(502, final ? 'AI_RESULT_REJECTED' : 'AI_TEMPORARY_FAILURE',
            final ? 'Analysis could not be accepted.' : 'Analysis interrupted; retry is available.'), job.requestId);
        });
      }
      return true;
    } finally { this.working = false; }
  }
}
