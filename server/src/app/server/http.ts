import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyReply, type FastifyServerOptions } from 'fastify';
import { ContractViolation, validateContract } from '../../../../contracts/runtime';
import { AppError, errorDto } from '../../shared/errors';
import type { IdentityVerifier, VerifiedPrincipal } from '../../modules/auth/domain/identityVerifier';
import { DevIdentityVerifier } from '../../modules/auth/infrastructure/adapters/devIdentityVerifier';
import { registerApiDocumentation } from './swagger';

type SchemaName = Parameters<typeof validateContract>[0];

export interface ProvisionedUser {
  id: string;
  status?: string | null;
  role?: string | null;
  email?: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export interface UserProvisioner {
  findOrProvisionUser(principal: VerifiedPrincipal): Promise<ProvisionedUser>;
}

export interface AuthOptions {
  verifier?: IdentityVerifier;
  mode?: 'dev' | 'supabase';
  userRepository?: UserProvisioner;
}

export type AuthConfig = ReadonlyMap<string, string> | AuthOptions;

export interface HttpServerOptions {
  documentation?: boolean;
  nodeEnv?: string;
}

function isIdentityMap(config: AuthConfig): config is ReadonlyMap<string, string> {
  return config instanceof Map || ('get' in config && typeof config.get === 'function');
}

export function send(reply: FastifyReply, status: number, schema: SchemaName, value: unknown) {
  try {
    validateContract(schema, value);
  } catch (error) {
    throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', {
      schema,
      issues: error instanceof ContractViolation ? error.issues : undefined,
      cause: error,
    }, false);
  }
  return reply.code(status).send(value);
}

function fastifyStatus(error: unknown, statusCode: number) {
  return typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === statusCode;
}

function fastifyCode(error: unknown, code: string) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

export function createHttpServer(authConfig: AuthConfig, logger: FastifyServerOptions['logger'] = true, options: HttpServerOptions = {}) {
  const documentation = options.documentation === true && options.nodeEnv !== 'production'
    && (isIdentityMap(authConfig) || authConfig.mode === 'dev');
  const verifier: IdentityVerifier | undefined = isIdentityMap(authConfig)
    ? new DevIdentityVerifier(authConfig)
    : authConfig.verifier;
  const userRepository = isIdentityMap(authConfig) ? undefined : authConfig.userRepository;
  const app = Fastify({
    logger,
    bodyLimit: 64 * 1024,
    requestIdHeader: false,
    genReqId: (request) => {
      const supplied = request.headers['x-request-id'];
      return typeof supplied === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(supplied) ? supplied : randomUUID();
    },
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Request-Id', request.id);
    if (request.url === '/api/v1/health') return;
    if (documentation && ['GET', 'HEAD'].includes(request.method) && request.routeOptions.config.recutPublicDocs === true) return;
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    if (!verifier) throw new AppError(500, 'INTERNAL_ERROR', 'Authentication verifier not configured.');

    const result = await verifier.verify(token);
    if (result.kind === 'invalid') throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    if (result.kind === 'unavailable') {
      throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Authentication service unavailable.', {}, true);
    }

    if (userRepository) {
      const user = await userRepository.findOrProvisionUser(result.principal);
      if (user.status === 'disabled') throw new AppError(401, 'UNAUTHORIZED', 'Account is disabled.');
      request.ownerUserId = user.id;
      request.authUser = user;
      request.role = user.role;
      request.status = user.status;
    } else {
      request.ownerUserId = result.principal.subject;
    }
  });

  app.setNotFoundHandler(() => { throw new AppError(404, 'NOT_FOUND', 'Endpoint not found.'); });
  app.setErrorHandler((error, request, reply) => {
    const appError = error instanceof AppError ? error
      : error instanceof ContractViolation ? new AppError(422, 'VALIDATION_ERROR', 'Invalid request.', {
        schema: error.schemaName,
        issues: error.issues,
      })
        : fastifyStatus(error, 413)
          ? new AppError(413, 'BODY_TOO_LARGE', 'Maximum request size is 64 KiB.')
          : fastifyStatus(error, 400)
            ? new AppError(400, 'INVALID_JSON', 'Invalid JSON body.')
          : fastifyCode(error, 'FST_ERR_CTP_INVALID_MEDIA_TYPE')
            ? new AppError(415, 'JSON_REQUIRED', 'Use application/json.')
            : new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.');
    const context = {
      errorCode: appError.code,
      statusCode: appError.status,
      requestId: request.id,
      route: request.routeOptions.url,
    };
    if (appError.status >= 500) {
      request.log.error({ ...context, err: error, diagnostics: appError.details }, 'request failed');
    } else if ([401, 409, 413, 415, 422].includes(appError.status)) {
      request.log.warn(context, 'request rejected');
    }
    return send(reply, appError.status, 'Error', errorDto(appError, request.id));
  });

  if (documentation) app.register(registerApiDocumentation);
  return app;
}
declare module 'fastify' {
  interface FastifyContextConfig {
    recutPublicDocs?: boolean;
  }
  interface FastifyRequest {
    ownerUserId: string;
    authUser?: ProvisionedUser;
    role?: string | null;
    status?: string | null;
  }
}
