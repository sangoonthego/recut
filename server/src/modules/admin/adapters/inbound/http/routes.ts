import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import type { AdminIdentityService } from '../../../application/identity-service';
import { isActiveAdmin } from '../../../domain/identity';

export interface AdminServices {
  identity: AdminIdentityService;
  /** Feature route plugins are mounted only inside the guarded admin scope. */
  routes?: FastifyPluginAsync;
}

export function registerAdminRoutes(app: FastifyInstance, services: AdminServices): void {
  app.get('/api/v1/me', async (request, reply) => {
    const profile = services.identity.getMe(request.authUser);
    if (!profile) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    return send(reply, 200, 'Me', profile);
  });
  app.register(async admin => {
    // Encapsulation inherits the parent authentication hook before this policy.
    // Route matching selects this scope; no raw URL/prefix comparison is used.
    admin.addHook('onRequest', async request => {
      if (!isActiveAdmin(request.authUser)) throw new AppError(403, 'FORBIDDEN', 'Access denied.');
    });
    admin.setNotFoundHandler(() => { throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.'); });
    if (services.routes) await admin.register(services.routes);
  }, { prefix: '/api/v1/admin' });
}
