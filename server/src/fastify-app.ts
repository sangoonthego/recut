import { randomUUID, timingSafeEqual } from 'node:crypto';
import Fastify, { type FastifyReply } from 'fastify';
import { ContractViolation, validateContract } from '../../contracts/runtime';
import type { ProductProfileApplicationService } from './workflows/generate-product-profile/service';
import type { CreativeSetupApplicationService } from './workflows/creative-setup/service';
import type { CreativeAngleApplicationService } from './workflows/creative-angle/service';
import { AppError, errorDto } from './shared/errors';

type SchemaName = Parameters<typeof validateContract>[0];

export interface FastifyAppServices {
  productProfile: ProductProfileApplicationService;
  creativeSetup?: CreativeSetupApplicationService;
  creativeAngle?: CreativeAngleApplicationService;
}

function tokenOwner(authorization: string | undefined, identities: ReadonlyMap<string, string>) {
  const token = /^Bearer (\S+)$/i.exec(authorization ?? '')?.[1] ?? '';
  const supplied = Buffer.from(token);
  return [...identities].find(([candidate]) => Buffer.byteLength(candidate) === supplied.length
    && timingSafeEqual(Buffer.from(candidate), supplied))?.[1];
}

function send(reply: FastifyReply, status: number, schema: SchemaName, value: unknown) {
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

export function buildFastifyApp(
  serviceOrServices: ProductProfileApplicationService | FastifyAppServices,
  identities: ReadonlyMap<string, string>,
  logger = true,
  creativeSetupParam?: CreativeSetupApplicationService,
) {
  const service = 'productProfile' in serviceOrServices ? serviceOrServices.productProfile : serviceOrServices;
  const creativeSetupService = 'creativeSetup' in serviceOrServices ? serviceOrServices.creativeSetup : creativeSetupParam;
  const creativeAngleService = 'creativeAngle' in serviceOrServices ? serviceOrServices.creativeAngle : undefined;
  const jobService = async (ownerId: string, jobId: string) =>
    creativeAngleService && await creativeAngleService.handlesJob(ownerId, jobId) ? creativeAngleService : service;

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

  app.get('/api/v1/health', async (_request, reply) => send(reply, 200, 'Health', { status: 'ok', mode: 'postgresql' }));

  app.post('/api/v1/projects', async (request, reply) => {
    const value = await service.createProject(request.ownerUserId, String(request.headers['idempotency-key'] ?? ''), request.body as never);
    return send(reply, 201, 'Project', value);
  });
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId', async (request, reply) =>
    send(reply, 200, 'Project', await service.getProject(request.ownerUserId, request.params.projectId)));
  app.put<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product', async (request, reply) =>
    send(reply, 200, 'Product', await service.putProduct(request.ownerUserId, request.params.projectId, request.body as never)));
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product', async (request, reply) =>
    send(reply, 200, 'Product', await service.getProduct(request.ownerUserId, request.params.projectId)));
  app.patch<{ Params: { productId: string } }>('/api/v1/products/:productId', async (request, reply) =>
    send(reply, 200, 'Product', await service.updateProduct(request.ownerUserId, request.params.productId, request.body as never)));
  app.post<{ Params: { productId: string } }>('/api/v1/products/:productId/product-profile-jobs', async (request, reply) => {
    const value = await service.startGeneration(request.ownerUserId, request.params.productId,
      String(request.headers['idempotency-key'] ?? ''), request.body as never);
    reply.header('Location', value.statusUrl);
    return send(reply, 202, 'JobAccepted', value);
  });
  app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-profile', async (request, reply) =>
    send(reply, 200, 'ProductProfileState', await service.getState(request.ownerUserId, request.params.projectId)));
  app.post<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/product-profile-jobs', async (request, reply) => {
    const body = request.body as { input: never };
    const product = await service.putProduct(request.ownerUserId, request.params.projectId, body.input);
    const value = await service.startGeneration(request.ownerUserId, product.id,
      String(request.headers['idempotency-key'] ?? ''), {});
    reply.header('Location', value.statusUrl);
    return send(reply, 202, 'JobAccepted', value);
  });
  app.get<{ Params: { profileId: string } }>('/api/v1/product-profiles/:profileId', async (request, reply) =>
    send(reply, 200, 'ProductProfile', await service.getProfile(request.ownerUserId, request.params.profileId)));
  app.post<{ Params: { profileId: string } }>('/api/v1/product-profiles/:profileId/confirm', async (request, reply) =>
    send(reply, 200, 'ProductProfile', await service.confirmProfile(request.ownerUserId, request.params.profileId)));
  app.get<{ Params: { jobId: string } }>('/api/v1/jobs/:jobId', async (request, reply) =>
    send(reply, 200, 'Job', await (await jobService(request.ownerUserId, request.params.jobId)).getJob(request.ownerUserId, request.params.jobId)));
  app.post<{ Params: { jobId: string } }>('/api/v1/jobs/:jobId/retry', async (request, reply) =>
    send(reply, 200, 'Job', await (await jobService(request.ownerUserId, request.params.jobId)).retryJob(request.ownerUserId, request.params.jobId)));
  app.post<{ Params: { jobId: string } }>('/api/v1/jobs/:jobId/cancel', async (request, reply) =>
    send(reply, 200, 'Job', await (await jobService(request.ownerUserId, request.params.jobId)).cancelJob(request.ownerUserId, request.params.jobId)));

  if (creativeAngleService) {
    app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-angles', async (request, reply) =>
      send(reply, 200, 'CreativeAngleState', await creativeAngleService.getState(request.ownerUserId, request.params.projectId)));
    app.post<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-angles/generate', async (request, reply) => {
      const value = await creativeAngleService.generate(request.ownerUserId, request.params.projectId,
        String(request.headers['idempotency-key'] ?? ''), request.body as never);
      reply.header('Location', value.statusUrl);
      return send(reply, 202, 'JobAccepted', value);
    });
    app.post<{ Params: { angleId: string } }>('/api/v1/creative-angles/:angleId/confirm', async (request, reply) =>
      send(reply, 200, 'CreativeAngle', await creativeAngleService.confirm(request.ownerUserId, request.params.angleId)));
  }

  if (creativeSetupService) {
    app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-setup', async (request, reply) =>
      send(reply, 200, 'CreativeSetupState', await creativeSetupService.getState(request.ownerUserId, request.params.projectId)));

    app.put<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-setup', async (request, reply) =>
      send(reply, 200, 'CreativeSetup', await creativeSetupService.saveSetup(request.ownerUserId, request.params.projectId, request.body as never)));

    app.get<{ Params: { setupId: string } }>('/api/v1/creative-setups/:setupId', async (request, reply) =>
      send(reply, 200, 'CreativeSetup', await creativeSetupService.getSetup(request.ownerUserId, request.params.setupId)));

    app.post<{ Params: { setupId: string } }>('/api/v1/creative-setups/:setupId/confirm', async (request, reply) =>
      send(reply, 200, 'CreativeSetup', await creativeSetupService.confirmSetup(request.ownerUserId, request.params.setupId)));
  }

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
