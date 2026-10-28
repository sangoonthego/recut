import type { FastifyInstance, RouteShorthandOptions } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import { validateUserListQuery, type UserListQuery } from '../../../domain/user-read-model';
import type { AdminUsersService } from '../../../application/use-cases/read-users';

const invalid = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid user parameters.'); };
function integer(value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value)) return invalid();
  return Number(value);
}
export function parseUserQuery(input: unknown): UserListQuery {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const allowed = new Set(['q', 'role', 'status', 'sort', 'page', 'pageSize']);
  const raw: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!allowed.has(key) || typeof value !== 'string') return invalid();
    raw[key] = value;
  }
  const result: UserListQuery = { page: integer(raw.page, 1), pageSize: integer(raw.pageSize, 20),
    sort: (raw.sort ?? 'createdAt_desc') as UserListQuery['sort'] };
  if (raw.q) result.q = raw.q;
  if (raw.role !== undefined) result.role = raw.role as UserListQuery['role'];
  if (raw.status !== undefined) result.status = raw.status as UserListQuery['status'];
  try { validateUserListQuery(result); } catch { return invalid(); }
  return result;
}

// Route-local logging excludes query strings and untrusted error/SQL bindings.
// The shared authentication and error policies remain unchanged.
const options: RouteShorthandOptions = {
  childLoggerFactory(logger, bindings, loggerOptions) {
    return logger.child(bindings, { ...loggerOptions, serializers: {
      ...loggerOptions.serializers,
      req: (request: { method: string }) => ({ method: request.method, url: '/api/v1/admin/users' }),
      err: () => ({ type: 'Error', message: 'Admin users request failed.' }),
      diagnostics: () => ({}),
    } });
  },
};
export function registerAdminUsersRoutes(app: FastifyInstance, service: Pick<AdminUsersService, 'list' | 'get'>): void {
  app.get('/users', options, async (request, reply) =>
    send(reply, 200, 'AdminUserPage', await service.list(parseUserQuery(request.query))));
  app.get<{ Params: { userId: string } }>('/users/:userId', options, async (request, reply) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request.params.userId)
      || Object.keys(request.query as object).length !== 0) return invalid();
    const result = await service.get(request.params.userId);
    if (!result) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    return send(reply, 200, 'AdminUserDetail', result);
  });
}
