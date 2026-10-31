import type { AdminJobReader, AdminAiRunReader, JobListQuery, AiRunListQuery } from '../ports/ops-reader';

export class AdminJobsService {
  constructor(private readonly reader: AdminJobReader) {}
  async list(query: JobListQuery) {
    const result = await this.reader.listJobs(query);
    return { items: result.items.map(row => ({ id: row.id, projectId: row.projectId, ownerUserId: row.ownerUserId,
      jobType: row.jobType, status: row.status, stage: row.stage, attempt: row.attempt, maxAttempts: row.maxAttempts,
      errorCode: row.errorCode, createdAt: row.createdAt.toISOString(), startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null })), page: query.page, pageSize: query.pageSize, total: result.total };
  }
}
export class AdminAiRunsService {
  constructor(private readonly reader: AdminAiRunReader) {}
  async list(query: AiRunListQuery) {
    const result = await this.reader.listAiRuns(query);
    return { items: result.items.map(row => ({ id: row.id, projectId: row.projectId, jobId: row.jobId, capability: row.capability,
      provider: row.provider, model: row.model, promptVersion: row.promptVersion, status: row.status, provenance: row.provenance,
      latencyMs: row.latencyMs, errorCode: row.errorCode, createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null })), page: query.page, pageSize: query.pageSize, total: result.total };
  }
}
