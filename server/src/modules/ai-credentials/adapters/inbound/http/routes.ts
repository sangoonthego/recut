import type { FastifyInstance, RouteShorthandOptions } from 'fastify';
import type { components } from '../../../../../../../contracts/generated/public';
import { validateContract } from '../../../../../../../contracts/runtime';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import { isAiProviderId, type AiProviderId } from '../../../domain/provider-id';
import {
  AiProviderAdminError,
  type AiProviderAdminService,
} from '../../../application/ai-provider-admin-service';

export interface AiProviderAdminAuthUser {
  readonly id: string;
  readonly role?: string | null;
  readonly status?: string | null;
}

export interface RegisterAiProviderAdminRoutesDeps {
  readonly service: AiProviderAdminService;
  readonly isAdmin: (user: AiProviderAdminAuthUser | null | undefined) => boolean;
}

function invalidRequest(): never {
  throw new AppError(422, 'VALIDATION_ERROR', 'Invalid AI provider key request.');
}

function assertEmptyQuery(query: unknown): void {
  if (query && typeof query === 'object' && Object.keys(query).length !== 0) {
    invalidRequest();
  }
}

function maskedRouteOptions(urlPattern: string): RouteShorthandOptions {
  return {
    childLoggerFactory(logger, bindings, loggerOptions) {
      return logger.child(bindings, {
        ...loggerOptions,
        serializers: {
          ...loggerOptions.serializers,
          req: (request: { method: string }) => ({ method: request.method, url: urlPattern }),
          err: () => ({ type: 'Error', message: 'AI provider admin request failed.' }),
          diagnostics: () => ({}),
        },
      });
    },
  };
}

function mapAdminServiceError(error: unknown): never {
  if (error instanceof AiProviderAdminError) {
    throw new AppError(error.status, error.code, error.message);
  }
  throw error;
}

export function registerAiProviderAdminRoutes(
  server: FastifyInstance,
  deps: RegisterAiProviderAdminRoutesDeps,
): void {
  // Encapsulated plugin with full literal route paths on identifier `app` so scanServerRoutes discovers them (F1/H3).
  server.register(async (app) => {
    app.addHook('onRequest', async (request) => {
      if (!deps.isAdmin(request.authUser)) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      }
    });

    app.get(
      '/api/v1/admin/ai-providers',
      maskedRouteOptions('/api/v1/admin/ai-providers'),
      async (request, reply) => {
        assertEmptyQuery(request.query);
        const list = await deps.service.list().catch(mapAdminServiceError);
        return send(reply, 200, 'AiProviderList', list);
      },
    );

    app.put<{ Params: { provider: string } }>(
      '/api/v1/admin/ai-providers/:provider/key',
      maskedRouteOptions('/api/v1/admin/ai-providers/:provider/key'),
      async (request, reply) => {
        assertEmptyQuery(request.query);
        if (!isAiProviderId(request.params.provider)) invalidRequest();
        const provider: AiProviderId = request.params.provider;

        try {
          validateContract('AiProviderKeyInput', request.body);
        } catch {
          invalidRequest();
        }
        const body = request.body as components['schemas']['AiProviderKeyInput'];
        if (typeof body.reason === 'string' && body.reason.includes('\u0000')) {
          invalidRequest();
        }

        const status = await deps.service
          .setKey(request.ownerUserId, provider, {
            apiKey: body.apiKey,
            verify: body.verify,
            reason: body.reason,
          })
          .catch(mapAdminServiceError);
        return send(reply, 200, 'AiProviderStatus', status);
      },
    );

    app.delete<{ Params: { provider: string } }>(
      '/api/v1/admin/ai-providers/:provider/key',
      maskedRouteOptions('/api/v1/admin/ai-providers/:provider/key'),
      async (request, reply) => {
        assertEmptyQuery(request.query);
        if (!isAiProviderId(request.params.provider)) invalidRequest();
        const provider: AiProviderId = request.params.provider;

        const status = await deps.service
          .removeKey(request.ownerUserId, provider)
          .catch(mapAdminServiceError);
        return send(reply, 200, 'AiProviderStatus', status);
      },
    );

    app.post<{ Params: { provider: string } }>(
      '/api/v1/admin/ai-providers/:provider/test',
      maskedRouteOptions('/api/v1/admin/ai-providers/:provider/test'),
      async (request, reply) => {
        try {
          assertEmptyQuery(request.query);
          if (!isAiProviderId(request.params.provider)) invalidRequest();
          validateContract('AiProviderKeyTestInput', request.body);
        } catch {
          deps.service.recordInvalidTestAttempt(request.ownerUserId);
          invalidRequest();
        }

        const provider = request.params.provider as AiProviderId;
        const body = request.body as components['schemas']['AiProviderKeyTestInput'];
        const result = await deps.service
          .test(request.ownerUserId, provider, { apiKey: body.apiKey })
          .catch(mapAdminServiceError);
        return send(reply, 200, 'AiProviderKeyTestResult', result);
      },
    );
  });
}
