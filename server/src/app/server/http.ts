import { randomUUID, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyReply } from 'fastify';
import { ContractViolation, validateContract } from '../../../../contracts/runtime';
import { AppError, errorDto } from '../../shared/errors';

type SchemaName = Parameters<typeof validateContract>[0];

function tokenOwner(authorization: string | undefined, identities: ReadonlyMap<string, string>) {
  const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1] ?? '';
  const supplied = Buffer.from(token);
  return [...identities].find(([candidate]) => Buffer.byteLength(candidate) === supplied.length
    && timingSafeEqual(Buffer.from(candidate), supplied))?.[1];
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

export function createHttpServer(identities: ReadonlyMap<string, string>, logger = true) {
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
    const ownerUserId = tokenOwner(request.headers.authorization, identities);
    if (!ownerUserId) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    request.ownerUserId = ownerUserId;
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

  return app;
}
declare module 'fastify' {
  interface FastifyRequest {
    ownerUserId: string;
  }
}
