import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import type { JobListQuery, AiRunListQuery } from '../../../application/ports/ops-reader';
import type { AdminJobsService, AdminAiRunsService } from '../../../application/use-cases/list-ops';
import { invalidQuery, uuidQueryPattern, parseListWindowQuery } from './list-query';

function parameters(input: unknown, allowed: readonly string[]): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalidQuery();
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.includes(key) || typeof value !== 'string' || value.includes('\0')) return invalidQuery();
    query[key] = value;
  }
  return query;
}
export function parseJobListQuery(input: unknown): JobListQuery {
  const query = parameters(input, ['type', 'status', 'userId', 'from', 'to', 'page', 'pageSize']);
  const result: JobListQuery = parseListWindowQuery(query);
  if (query.type !== undefined) {
    if (!['PRODUCT_PROFILE', 'CREATIVE_ANGLE', 'CONTROL_SCRIPT'].includes(query.type)) return invalidQuery();
    result.type = query.type;
  }
  if (query.status !== undefined) {
    if (!['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'].includes(query.status)) return invalidQuery();
    result.status = query.status;
  }
  if (query.userId !== undefined) {
    if (!uuidQueryPattern.test(query.userId)) return invalidQuery();
    result.userId = query.userId;
  }
  return result;
}
export function parseAiRunListQuery(input: unknown): AiRunListQuery {
  const query = parameters(input, ['capability', 'provider', 'status', 'from', 'to', 'page', 'pageSize']);
  const result: AiRunListQuery = parseListWindowQuery(query);
  for (const key of ['capability', 'provider'] as const) if (query[key] !== undefined) result[key] = query[key];
  if (query.status !== undefined) {
    if (!['running', 'succeeded', 'failed'].includes(query.status)) return invalidQuery();
    result.status = query.status;
  }
  return result;
}
/** Register only within the existing guarded scope; retain default operational logs. */
export function registerAdminJobsRoutes(app: FastifyInstance, service: Pick<AdminJobsService, 'list'>): void {
  app.get('/jobs', async (request, reply) => send(reply, 200, 'AdminJobPage', await service.list(parseJobListQuery(request.query))));
}
export function registerAdminAiRunsRoutes(app: FastifyInstance, service: Pick<AdminAiRunsService, 'list'>): void {
  app.get('/ai-runs', async (request, reply) => send(reply, 200, 'AdminAiRunPage', await service.list(parseAiRunListQuery(request.query))));
}
