import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { jobs, projects, aiRuns } from '../../../../../shared/database/schema';
import type { AdminJobReader, AdminAiRunReader, JobListQuery, AiRunListQuery, OpsListWindow } from '../../../application/ports/ops-reader';
import { timestampBoundary } from './timestamp-boundary';
import { aiRunProvenance } from './ai-run-provenance';

function timeFilters(at: typeof jobs.createdAt | typeof aiRuns.createdAt, query: OpsListWindow): SQL[] {
  const filters: SQL[] = [];
  if (query.from !== undefined) filters.push(sql`${at} >= ${timestampBoundary(query.from)}::timestamptz`);
  if (query.to !== undefined) filters.push(sql`${at} < ${timestampBoundary(query.to)}::timestamptz`);
  return filters;
}
export class PostgresAdminOpsReader implements AdminJobReader, AdminAiRunReader {
  constructor(private readonly database: RecutDatabase) {}
  async listJobs(query: JobListQuery) {
    const filters = timeFilters(jobs.createdAt, query);
    if (query.type !== undefined) filters.push(eq(jobs.jobType, query.type));
    if (query.status !== undefined) filters.push(eq(jobs.status, query.status));
    if (query.userId !== undefined) filters.push(eq(projects.ownerUserId, query.userId));
    const condition = and(...filters);
    return this.database.transaction(async tx => {
      const [aggregate] = await tx.select({ total: count() }).from(jobs)
        .innerJoin(projects, eq(projects.id, jobs.projectId)).where(condition);
      const items = await tx.select({ id: jobs.id, projectId: jobs.projectId, ownerUserId: projects.ownerUserId,
        jobType: jobs.jobType, status: jobs.status, stage: jobs.stage, attempt: jobs.attempt, maxAttempts: jobs.maxAttempts,
        errorCode: jobs.errorCode, createdAt: jobs.createdAt, startedAt: jobs.startedAt, completedAt: jobs.completedAt })
        .from(jobs).innerJoin(projects, eq(projects.id, jobs.projectId)).where(condition)
        .orderBy(desc(jobs.createdAt), desc(jobs.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
      return { items, total: aggregate.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
  async listAiRuns(query: AiRunListQuery) {
    const filters = timeFilters(aiRuns.createdAt, query);
    if (query.capability !== undefined) filters.push(eq(aiRuns.capability, query.capability));
    if (query.provider !== undefined) filters.push(eq(aiRuns.provider, query.provider));
    if (query.status !== undefined) filters.push(eq(aiRuns.status, query.status));
    const condition = and(...filters);
    return this.database.transaction(async tx => {
      const [aggregate] = await tx.select({ total: count() }).from(aiRuns).where(condition);
      const items = await tx.select({ id: aiRuns.id, projectId: aiRuns.projectId, jobId: aiRuns.jobId,
        capability: aiRuns.capability, provider: aiRuns.provider, model: aiRuns.model, promptVersion: aiRuns.promptVersion,
        status: aiRuns.status, provenance: aiRunProvenance, latencyMs: aiRuns.latencyMs, errorCode: aiRuns.errorCode,
        createdAt: aiRuns.createdAt, completedAt: aiRuns.completedAt }).from(aiRuns).where(condition)
        .orderBy(desc(aiRuns.createdAt), desc(aiRuns.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize);
      return { items, total: aggregate.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
}
