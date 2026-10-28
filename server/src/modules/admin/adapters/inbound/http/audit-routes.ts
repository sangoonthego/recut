import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import type { AuditAction, AuditListQuery } from '../../../application/ports/audit-repository';
import type { AdminAuditService } from '../../../application/use-cases/list-audit-log';
import type { AdminServices } from './routes';

export type AdminAuditServices = AdminServices & { audit?: Pick<AdminAuditService, 'list'> };
const invalid = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid query parameters.'); };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function integer(value: string | undefined, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value)) return invalid();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) return invalid();
  return parsed;
}
function utc(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})[Tt](\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/.exec(value);
  if (!match || match[1].startsWith('0000')) return invalid();
  const stem = match[1] + 'T' + match[2];
  const milliseconds = Date.parse(stem + 'Z');
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 19) !== stem) return invalid();
  return { milliseconds, fraction: match[3] ?? '' };
}
export function parseAuditQuery(input: unknown): AuditListQuery {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const allowed = new Set(['actorId', 'targetUserId', 'action', 'from', 'to', 'page', 'pageSize']);
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.has(key) || typeof value !== 'string') return invalid();
    query[key] = value;
  }
  const result: AuditListQuery = { page: integer(query.page, 1), pageSize: integer(query.pageSize, 20, 100) };
  if (!Number.isSafeInteger((result.page - 1) * result.pageSize)) return invalid();
  for (const key of ['actorId', 'targetUserId'] as const) {
    if (query[key] !== undefined) { if (!uuid.test(query[key])) return invalid(); result[key] = query[key]; }
  }
  if (query.action !== undefined) {
    if (!['user.status_changed', 'user.role_changed'].includes(query.action)) return invalid();
    result.action = query.action as AuditAction;
  }
  for (const key of ['from', 'to'] as const) if (query[key] !== undefined) { utc(query[key]); result[key] = query[key]; }
  if (result.from !== undefined && result.to !== undefined) {
    const from = utc(result.from), to = utc(result.to);
    const width = Math.max(from.fraction.length, to.fraction.length);
    if (from.milliseconds > to.milliseconds || (from.milliseconds === to.milliseconds
      && from.fraction.padEnd(width, '0') >= to.fraction.padEnd(width, '0'))) return invalid();
  }
  return result;
}

/** Mounted via AdminServices.routes, after the unchanged BE-02 guard. */
export function registerAdminAuditRoutes(app: FastifyInstance, service: Pick<AdminAuditService, 'list'>): void {
  app.get('/audit-log', async (request, reply) =>
    send(reply, 200, 'AdminAuditLogPage', await service.list(parseAuditQuery(request.query))));
}
