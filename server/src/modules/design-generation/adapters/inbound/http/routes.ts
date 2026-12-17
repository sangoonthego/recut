import type { FastifyBaseLogger, FastifyInstance, FastifyReply } from 'fastify';
import type { components } from '../../../../../../../contracts/generated/public';
import type { DesignGenerationFacade } from '../../../application/campaign/design-generation-facade';
import { mapDesignHttpError } from './error-mapper';
import {
  toWireAccepted,
  toWireCampaign,
  toWireConfirmed,
  toWireDraft,
  toWireJob,
} from './response-mapper';
import {
  assertValidRouteId,
  requireIdempotencyKeyHeader,
  validateDesignRequest,
  validateDesignResponse,
  type DesignWireSchemaName,
} from './schema-validator';

type PatchDraftBody = components['schemas']['DesignPatchDraft'];
type AtRevisionBody = components['schemas']['DesignAtRevision'];
type ConfirmBody = components['schemas']['DesignConfirm'];
type GenerateBody = components['schemas']['DesignGenerate'];

function sendValidated(
  reply: FastifyReply,
  status: number,
  schema: DesignWireSchemaName,
  payload: unknown,
) {
  const checked = validateDesignResponse(schema, payload);
  reply.header('Cache-Control', 'private, no-store');
  return reply.code(status).send(checked);
}

function safeErrorDiagnostics(error: unknown): Record<string, unknown> {
  if (!error || typeof error !== 'object') {
    return { errType: typeof error };
  }
  const rec = error as Record<string, unknown>;
  return {
    errName: typeof rec.name === 'string' ? rec.name : 'Error',
    ...(typeof rec.code === 'string' ? { errCode: rec.code } : {}),
    ...(Array.isArray(rec.paths) ? { errPaths: rec.paths.slice(0, 10) } : {}),
  };
}

async function runMapped<T>(log: FastifyBaseLogger, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const mapped = mapDesignHttpError(error);
    if (mapped.status >= 500 && mapped !== error) {
      log.error(safeErrorDiagnostics(error), 'unmapped_design_generation_error');
    }
    throw mapped;
  }
}

/**
 * Registers the 9 core public Design Generation vertical-slice routes (candidate `design-generation-v1-r1`).
 * Mounted ONLY when explicitly feature-gated in development composition (`RECUT_DESIGN_GENERATION_ENABLED=true`).
 */
export function registerDesignGenerationRoutes(
  app: FastifyInstance,
  facade: DesignGenerationFacade,
): void {
  app.put<{ Params: { projectId: string } }>(
    '/api/v1/projects/:projectId/design-campaign',
    async (request, reply) => runMapped(request.log, async () => {
      const projectId = assertValidRouteId(request.params.projectId, 'projectId');
      if (request.body !== undefined) {
        validateDesignRequest('DesignWireEmpty', request.body);
      }
      const view = await facade.ensureCampaign(request.ownerUserId, projectId);
      return sendValidated(reply, view.created ? 201 : 200, 'DesignWireCampaign', toWireCampaign(view));
    }),
  );

  app.get<{ Params: { projectId: string }; Querystring: { generationId?: string } }>(
    '/api/v1/projects/:projectId/design-campaign',
    async (request, reply) => runMapped(request.log, async () => {
      const projectId = assertValidRouteId(request.params.projectId, 'projectId');
      const generationId = request.query?.generationId !== undefined
        ? assertValidRouteId(request.query.generationId, 'generationId')
        : undefined;
      const view = await facade.readCampaign(request.ownerUserId, projectId, generationId);
      return sendValidated(reply, 200, 'DesignWireCampaign', toWireCampaign(view));
    }),
  );

  app.patch<{ Params: { campaignId: string } }>(
    '/api/v1/design-campaigns/:campaignId',
    async (request, reply) => runMapped(request.log, async () => {
      const campaignId = assertValidRouteId(request.params.campaignId, 'campaignId');
      const body = validateDesignRequest<PatchDraftBody>('DesignWirePatchDraft', request.body);
      const updated = await facade.updateDraft(request.ownerUserId, campaignId, {
        expectedRevision: body.expectedRevision,
        title: body.title,
        referenceIds: body.referenceIds,
        primaryMediaId: body.primaryMediaId,
        settings: body.settings,
      });
      return sendValidated(reply, 200, 'DesignWireDraft', toWireDraft(updated));
    }),
  );

  app.post<{ Params: { campaignId: string } }>(
    '/api/v1/design-campaigns/:campaignId/analyses',
    async (request, reply) => runMapped(request.log, async () => {
      const campaignId = assertValidRouteId(request.params.campaignId, 'campaignId');
      const idempotencyKey = requireIdempotencyKeyHeader(request.headers['idempotency-key']);
      const body = validateDesignRequest<AtRevisionBody>('DesignWireAtRevision', request.body);
      const accepted = await facade.analyzeProduct({
        ownerUserId: request.ownerUserId,
        campaignId,
        idempotencyKey,
        expectedRevision: body.expectedRevision,
      });
      reply.header('Location', accepted.statusUrl);
      return sendValidated(reply, 202, 'DesignWireAccepted', toWireAccepted(accepted));
    }),
  );

  app.post<{ Params: { campaignId: string } }>(
    '/api/v1/design-campaigns/:campaignId/confirm',
    async (request, reply) => runMapped(request.log, async () => {
      const campaignId = assertValidRouteId(request.params.campaignId, 'campaignId');
      const idempotencyKey = requireIdempotencyKeyHeader(request.headers['idempotency-key']);
      const body = validateDesignRequest<ConfirmBody>('DesignWireConfirm', request.body);
      const confirmed = await facade.confirmProduct({
        ownerUserId: request.ownerUserId,
        campaignId,
        idempotencyKey,
        expectedRevision: body.expectedRevision,
        analysisId: body.analysisId,
        decisions: body.decisions,
      });
      return sendValidated(reply, 200, 'DesignWireConfirmed', toWireConfirmed(confirmed));
    }),
  );

  app.post<{ Params: { campaignId: string } }>(
    '/api/v1/design-campaigns/:campaignId/generate',
    async (request, reply) => runMapped(request.log, async () => {
      const campaignId = assertValidRouteId(request.params.campaignId, 'campaignId');
      const idempotencyKey = requireIdempotencyKeyHeader(request.headers['idempotency-key']);
      const body = validateDesignRequest<GenerateBody>('DesignWireGenerate', request.body);
      const accepted = await facade.submitGeneration({
        ownerUserId: request.ownerUserId,
        campaignId,
        idempotencyKey,
        expectedRevision: body.expectedRevision,
        eligibilityDigest: body.eligibilityDigest,
        acceptedFallbackRoles: body.acceptedFallbackRoles,
      });
      reply.header('Location', accepted.statusUrl);
      return sendValidated(reply, 202, 'DesignWireAccepted', toWireAccepted(accepted));
    }),
  );

  app.get<{ Params: { jobId: string } }>(
    '/api/v1/design-jobs/:jobId',
    async (request, reply) => runMapped(request.log, async () => {
      const jobId = assertValidRouteId(request.params.jobId, 'jobId');
      const job = await facade.readJob(request.ownerUserId, jobId);
      return sendValidated(reply, 200, 'DesignWireJob', toWireJob(job, request.id));
    }),
  );

  app.post<{ Params: { jobId: string } }>(
    '/api/v1/design-jobs/:jobId/cancel',
    async (request, reply) => runMapped(request.log, async () => {
      const jobId = assertValidRouteId(request.params.jobId, 'jobId');
      requireIdempotencyKeyHeader(request.headers['idempotency-key']);
      if (request.body !== undefined) {
        validateDesignRequest('DesignWireEmpty', request.body);
      }
      const result = await facade.cancelJob(request.ownerUserId, jobId);
      if (!result.immediate) {
        reply.header('Location', result.statusUrl);
      }
      return sendValidated(reply, result.immediate ? 200 : 202, 'DesignWireAccepted', toWireAccepted(result));
    }),
  );

  app.get<{ Params: { artifactId: string } }>(
    '/api/v1/design-artifacts/:artifactId/content',
    async (request, reply) => runMapped(request.log, async () => {
      const artifactId = assertValidRouteId(request.params.artifactId, 'artifactId');
      const content = await facade.readArtifactContent(request.ownerUserId, artifactId);
      reply.header('Content-Type', content.mime);
      reply.header('Content-Length', String(content.sizeBytes));
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      reply.header('X-Content-SHA256', content.sha256);
      reply.header('Content-Disposition', `inline; filename="${content.artifactId}.png"`);
      return reply.code(200).send(content.bytes);
    }),
  );
}

