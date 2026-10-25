import type { FastifyInstance } from 'fastify';
import { validateContract } from '../../../../../../../contracts/runtime';
import { send } from '../../../../../app/server/http';
import type { ControlScriptService } from '../../../application/use-cases/control-script-service';
import { AppError } from '../../../../../shared/errors';
import { ScriptIdempotencyKeyError, ScriptLifecycleError } from '../../../domain/errors';

async function command<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof ScriptIdempotencyKeyError)
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
    if (error instanceof ScriptLifecycleError) throw new AppError(error.code === 'NOT_FOUND' ? 404 : 409,
      error.code, error.code === 'NOT_FOUND' ? 'Resource not found.' : 'Control Script state does not allow this operation.');
    throw error;
  }
}

/** The existing generic Job routes use the same inbound error mapping as Script routes. */
export function controlScriptJobService(service: ControlScriptService) {
  return {
    getJob: (ownerId: string, jobId: string) => command(() => service.getJob(ownerId, jobId)),
    retryJob: (ownerId: string, jobId: string) => command(() => service.retryJob(ownerId, jobId)),
    cancelJob: (ownerId: string, jobId: string) => command(() => service.cancelJob(ownerId, jobId)),
  };
}

export function registerControlScriptRoutes(app: FastifyInstance, service: ControlScriptService): void {
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/control-script', async (request, reply) =>
    send(reply, 200, 'ControlScriptState', await command(() => service.getState(request.ownerUserId, request.params.projectId))));
  app.post<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/control-scripts/generate', async (request, reply) => {
    const key = String(request.headers['idempotency-key'] ?? '');
    const accepted = await command(async () => {
      service.validateGenerationKey(key);
      validateContract('GenerateControlScriptRequest', request.body ?? {});
      return service.generate(request.ownerUserId, request.params.projectId, key);
    });
    reply.header('Location', accepted.statusUrl);
    return send(reply, 202, 'JobAccepted', accepted);
  });
  app.get<{ Params: { scriptId: string } }>('/api/v1/control-scripts/:scriptId', async (request, reply) =>
    send(reply, 200, 'ControlScript', await command(() => service.getVersion(request.ownerUserId, request.params.scriptId))));
}
