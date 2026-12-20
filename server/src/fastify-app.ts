import type { ProductProfileApplicationService } from './workflows/generate-product-profile/service';
import type { CreativeSetupApplicationService } from './workflows/creative-setup/service';
import type { CreativeAngleApplicationService } from './workflows/creative-angle/service';
import type { FastifyServerOptions } from 'fastify';
import { createHttpServer, send, type AuthConfig, type HttpServerOptions } from './app/server/http';
import { registerControlScriptRoutes, controlScriptJobService, type ControlScriptService } from './modules/control-script';
import { registerProductMediaRoutes, type ProductMediaService } from './modules/product-media';
import { registerDesignGenerationRoutes, type CampaignWorkspaceService, type DesignGenerationService } from './modules/design-generation';
import { registerGenerationContextRoutes, type GenerationContextService } from './modules/generation-context';
import type { ListProjectsUseCase } from './modules/foundation/application/use-cases/list-projects';
import { registerProjectListRoutes } from './modules/foundation/adapters/inbound/http/project-list-routes';
import { AppError } from './shared/errors';
import { isActiveAdmin, registerAdminRoutes, registerAdminAuditRoutes, registerAdminUsersRoutes, registerAdminUsersWriteRoutes, registerAdminStatsRoutes, registerAdminOverviewRoutes, registerAdminJobsRoutes, registerAdminAiRunsRoutes, type AdminFeatureServices } from './modules/admin';
import { registerAiProviderAdminRoutes, type AiProviderAdminService } from './modules/ai-credentials';
import { registerAiConnectionsRoutes, type AiConnectionsService } from './modules/ai-connections';

function assertEmptyConfirmationBody(body: unknown): void {
  if (body === undefined) return;
  if (body !== null && typeof body === 'object'
    && (Object.getPrototypeOf(body) === Object.prototype || Object.getPrototypeOf(body) === null)
    && Reflect.ownKeys(body).length === 0) return;
  throw new AppError(422, 'VALIDATION_ERROR', 'Confirmation accepts only an empty JSON object.');
}

export type { AuthConfig, AuthOptions, UserProvisioner } from './app/server/http';

export interface FastifyAppServices {
  productProfile: ProductProfileApplicationService;
  projectList?: ListProjectsUseCase;
  creativeSetup?: CreativeSetupApplicationService;
  creativeAngle?: CreativeAngleApplicationService;
  controlScript?: ControlScriptService;
  productMedia?: ProductMediaService;
  designGeneration?: DesignGenerationService;
  designWorkspace?: CampaignWorkspaceService;
  generationContext?: GenerationContextService;
  admin?: AdminFeatureServices;
  aiProviders?: AiProviderAdminService;
  aiConnections?: AiConnectionsService;
}

export function buildFastifyApp(
  serviceOrServices: ProductProfileApplicationService | FastifyAppServices,
  authConfig: AuthConfig,
  logger: FastifyServerOptions['logger'] = true,
  creativeSetupParam?: CreativeSetupApplicationService,
  httpOptions?: HttpServerOptions,
) {
  const service = 'productProfile' in serviceOrServices ? serviceOrServices.productProfile : serviceOrServices;
  const creativeSetupService = 'creativeSetup' in serviceOrServices ? serviceOrServices.creativeSetup : creativeSetupParam;
  const creativeAngleService = 'creativeAngle' in serviceOrServices ? serviceOrServices.creativeAngle : undefined;
  const controlScriptService = 'controlScript' in serviceOrServices ? serviceOrServices.controlScript : undefined;
  const projectListService = 'projectList' in serviceOrServices ? serviceOrServices.projectList : undefined;
  const adminServices = 'admin' in serviceOrServices ? serviceOrServices.admin : undefined;
  const aiProvidersService = 'aiProviders' in serviceOrServices ? serviceOrServices.aiProviders : undefined;
  const jobService = async (ownerId: string, jobId: string) => {
    const [isScript, isAngle] = await Promise.all([
      controlScriptService ? controlScriptService.handlesJob(ownerId, jobId) : false,
      creativeAngleService ? creativeAngleService.handlesJob(ownerId, jobId) : false,
    ]);
    return isScript && controlScriptService ? controlScriptJobService(controlScriptService)
      : isAngle && creativeAngleService ? creativeAngleService : service;
  };

  const app = createHttpServer(authConfig, logger, httpOptions);
  if ('aiConnections' in serviceOrServices && serviceOrServices.aiConnections)
    registerAiConnectionsRoutes(app, serviceOrServices.aiConnections, isActiveAdmin);
  if (controlScriptService) registerControlScriptRoutes(app, controlScriptService);
  const productMediaService = 'productMedia' in serviceOrServices ? serviceOrServices.productMedia : undefined;
  if (productMediaService) registerProductMediaRoutes(app, productMediaService);
  const designGenerationService = 'designGeneration' in serviceOrServices ? serviceOrServices.designGeneration : undefined;
  if (designGenerationService) registerDesignGenerationRoutes(app, designGenerationService,
    'designWorkspace' in serviceOrServices ? serviceOrServices.designWorkspace : undefined);
  const generationContextService = 'generationContext' in serviceOrServices ? serviceOrServices.generationContext : undefined;
  if (generationContextService) registerGenerationContextRoutes(app, generationContextService);
  if (projectListService) registerProjectListRoutes(app, projectListService);
  if (adminServices) registerAdminRoutes(app, { identity: adminServices.identity, routes: async scoped => {
    if (adminServices.audit) registerAdminAuditRoutes(scoped, adminServices.audit);
    if (adminServices.users) registerAdminUsersRoutes(scoped, adminServices.users);
    if (adminServices.userWrites) registerAdminUsersWriteRoutes(scoped, adminServices.userWrites);
    if (adminServices.stats) registerAdminStatsRoutes(scoped, adminServices.stats);
    if (adminServices.overview) registerAdminOverviewRoutes(scoped, adminServices.overview);
    if (adminServices.jobs) registerAdminJobsRoutes(scoped, adminServices.jobs);
    if (adminServices.aiRuns) registerAdminAiRunsRoutes(scoped, adminServices.aiRuns);
    if (adminServices.routes) await scoped.register(adminServices.routes);
  } });
  if (aiProvidersService) registerAiProviderAdminRoutes(app, { service: aiProvidersService, isAdmin: isActiveAdmin });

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
  app.post<{ Params: { profileId: string } }>('/api/v1/product-profiles/:profileId/confirm', async (request, reply) => {
    assertEmptyConfirmationBody(request.body);
    return send(reply, 200, 'ProductProfile', await service.confirmProfile(request.ownerUserId, request.params.profileId));
  });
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
    app.post<{ Params: { angleId: string } }>('/api/v1/creative-angles/:angleId/confirm', async (request, reply) => {
      assertEmptyConfirmationBody(request.body);
      return send(reply, 200, 'CreativeAngle', await creativeAngleService.confirm(request.ownerUserId, request.params.angleId));
    });
  }

  if (creativeSetupService) {
    app.get<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-setup', async (request, reply) =>
      send(reply, 200, 'CreativeSetupState', await creativeSetupService.getState(request.ownerUserId, request.params.projectId)));

    app.put<{ Params: { projectId: string } }>('/api/v1/projects/:projectId/creative-setup', async (request, reply) =>
      send(reply, 200, 'CreativeSetup', await creativeSetupService.saveSetup(request.ownerUserId, request.params.projectId, request.body as never)));

    app.get<{ Params: { setupId: string } }>('/api/v1/creative-setups/:setupId', async (request, reply) =>
      send(reply, 200, 'CreativeSetup', await creativeSetupService.getSetup(request.ownerUserId, request.params.setupId)));

    app.post<{ Params: { setupId: string } }>('/api/v1/creative-setups/:setupId/confirm', async (request, reply) => {
      assertEmptyConfirmationBody(request.body);
      return send(reply, 200, 'CreativeSetup', await creativeSetupService.confirmSetup(request.ownerUserId, request.params.setupId));
    });
  }


  return app;
}
