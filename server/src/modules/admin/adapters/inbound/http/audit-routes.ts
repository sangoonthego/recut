import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import { invalidQuery as invalid, uuidQueryPattern as uuid, parseListWindowQuery } from './list-query';
import type { AuditAction, AuditListQuery } from '../../../application/ports/audit-repository';
import type { AdminAuditService } from '../../../application/use-cases/list-audit-log';
import type { AdminServices } from './routes';

export type AdminAuditServices = AdminServices & { audit?: Pick<AdminAuditService, 'list'> };
export function parseAuditQuery(input: unknown): AuditListQuery {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const allowed = new Set(['actorId', 'targetUserId', 'action', 'from', 'to', 'page', 'pageSize']);
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.has(key) || typeof value !== 'string') return invalid();
    query[key] = value;
  }
  const result: AuditListQuery = parseListWindowQuery(query);
  for (const key of ['actorId', 'targetUserId'] as const) {
    if (query[key] !== undefined) { if (!uuid.test(query[key])) return invalid(); result[key] = query[key]; }
  }
  if (query.action !== undefined) {
    if (!['user.status_changed', 'user.role_changed'].includes(query.action)) return invalid();
    result.action = query.action as AuditAction;
  }
  return result;
}

/** Mounted via AdminServices.routes, after the unchanged BE-02 guard. */
export function registerAdminAuditRoutes(app: FastifyInstance, service: Pick<AdminAuditService, 'list'>): void {
  app.get('/audit-log', async (request, reply) =>
    send(reply, 200, 'AdminAuditLogPage', await service.list(parseAuditQuery(request.query))));
}
