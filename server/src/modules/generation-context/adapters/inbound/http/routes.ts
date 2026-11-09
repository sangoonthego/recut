import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import { GenerationContextNotReadyError } from '../../../domain/errors';
import type { GenerationContextService } from '../../../application/use-cases/generation-context-service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Malformed identifiers are indistinguishable from missing resources. */
function resourceId(value: string): string {
  if (!UUID_PATTERN.test(value)) throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
  return value;
}

function isNotFoundError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === 'NOT_FOUND';
}

async function query<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof GenerationContextNotReadyError) {
      throw new AppError(409, error.code, error.message);
    }
    if (error instanceof AppError) throw error;
    if (isNotFoundError(error)) {
      throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
    }
    throw error;
  }
}

export function registerGenerationContextRoutes(app: FastifyInstance, service: GenerationContextService): void {
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/generation-context', async (request, reply) => {
    const projectId = resourceId(request.params.projectId);
    const result = await query(() => service.assemble(request.ownerUserId, projectId));
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    return send(reply, 200, 'GenerationContextExport', result);
  });
}
