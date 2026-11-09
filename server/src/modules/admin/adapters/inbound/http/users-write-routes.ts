import type { FastifyInstance, RouteShorthandOptions } from 'fastify';
import { validateContract } from '../../../../../../../contracts/runtime';
import type { components } from '../../../../../../../contracts/generated/public';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import { AdminUserChangeError } from '../../../domain/user-change-error';
import type { AdminFeatureServices } from './services';

const options: RouteShorthandOptions = { childLoggerFactory(logger, bindings, loggerOptions) {
  return logger.child(bindings, { ...loggerOptions, serializers: { ...loggerOptions.serializers,
    req: (request: { method: string }) => ({ method: request.method, url: '/api/v1/admin/users/:userId' }),
    err: () => ({ type: 'Error', message: 'Admin user change failed.' }), diagnostics: () => ({}),
  } });
} };
const invalid = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid user change parameters.'); };
export function registerAdminUsersWriteRoutes(app: FastifyInstance, services: NonNullable<AdminFeatureServices['userWrites']>): void {
  for (const field of ['status', 'role'] as const) {
    app.patch<{ Params: { userId: string } }>(`/users/:userId/${field}`, options, async (request, reply) => {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(request.params.userId)
        || Object.keys(request.query as object).length !== 0) return invalid();
      try { validateContract(field === 'status' ? 'StatusChange' : 'RoleChange', request.body); } catch { return invalid(); }
      const base = { actorId: request.ownerUserId, targetUserId: request.params.userId, requestId: request.id };
      const body = request.body as components['schemas']['StatusChange'] & components['schemas']['RoleChange'];
      // PostgreSQL text cannot represent U+0000. Reject before any transaction,
      // preserving the supplied reason rather than stripping or repairing it.
      if (body.reason.includes('\u0000')) return invalid();
      const row = await (field === 'status' ? services.status.execute({ ...base, value: body.status, reason: body.reason })
        : services.role.execute({ ...base, value: body.role, reason: body.reason })).catch(error => {
        if (error instanceof AdminUserChangeError) throw new AppError(error.status, error.code, error.message);
        throw error;
      });
      return send(reply, 200, 'AdminUserRow', { ...row, createdAt: row.createdAt.toISOString(), lastActivityAt: row.lastActivityAt?.toISOString() ?? null });
    });
  }
}
