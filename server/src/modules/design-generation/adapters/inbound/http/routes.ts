import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import publicDocument from '../../../../../../../contracts/openapi/public.json';
import foundationSchema from '../../../../../../../contracts/schemas/foundation.json';
import productMediaSchema from '../../../../../../../contracts/schemas/product-media-v1.json';
import designGenerationSchema from '../../../../../../../contracts/schemas/design-generation-v1.json';
import { AppError } from '../../../../../shared/errors';
import { DesignDomainError, type DesignErrorCode } from '../../../domain/model';
import type { CampaignWorkspaceService, WorkspaceInput, WorkspaceQuery, WorkspaceUpdate } from '../../../application/use-cases/campaign-workspace';
import type {
  ConfirmDesignAdaptivePlanInput,
  ConfirmDesignProductInput,
  CreateDesignAdaptivePlanInput,
  DesignAcceptedView,
  DesignAdaptiveAssetRefineInput,
  DesignAdaptiveAssetRefinePreviewInput,
  DesignAdaptiveAssetSelectVersionInput,
  DesignAdaptiveConfigurationInput,
  DesignAdaptiveContentGenerateInput,
  DesignAdaptiveContentSelectVersionInput,
  DesignExportSelection,
  DesignGenerationService,
  GenerateDesignAdaptiveCampaignInput,
  GenerateDesignCampaignInput,
  PatchDesignDraftInput,
  ReviseDesignProductProfileInput,
} from '../../../application/ports/service';

const DESIGN_BODY_LIMIT_BYTES = 64 * 1024;
const MAX_DESIGN_ARTIFACT_BYTES = 16_777_216;
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

const PUBLIC_ID = 'https://recut.invalid/contracts/openapi/public.json';
const FOUNDATION_ID = 'https://recut.invalid/contracts/schemas/foundation.json';
const PRODUCT_MEDIA_ID = 'https://recut.invalid/contracts/schemas/product-media-v1.json';
const DESIGN_GEN_ID = 'https://recut.invalid/contracts/schemas/design-generation-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundationSchema, FOUNDATION_ID);
ajv.addSchema(productMediaSchema, PRODUCT_MEDIA_ID);
ajv.addSchema(designGenerationSchema, DESIGN_GEN_ID);
ajv.addSchema(publicDocument, PUBLIC_ID);

function compileComponent(name: string): ValidateFunction {
  const validator = ajv.getSchema(`${PUBLIC_ID}#/components/schemas/${name}`);
  if (!validator) {
    throw new Error(`Missing Design public schema component: ${name}`);
  }
  return validator;
}

const validators = {
  DesignEmpty: compileComponent('DesignEmpty'),
  DesignWorkspaceQuery: compileComponent('DesignWorkspaceQuery'),
  DesignWorkspaceCreate: compileComponent('DesignWorkspaceCreate'),
  DesignWorkspaceUpdate: compileComponent('DesignWorkspaceUpdate'),
  DesignWorkspaceRevision: compileComponent('DesignWorkspaceRevision'),
  DesignWorkspaceItem: compileComponent('DesignWorkspaceItem'),
  DesignWorkspaceList: compileComponent('DesignWorkspaceList'),
  DesignPatchDraft: compileComponent('DesignPatchDraft'),
  DesignAtRevision: compileComponent('DesignAtRevision'),
  DesignConfirm: compileComponent('DesignConfirm'),
  DesignProfileRevisionInput: compileComponent('DesignProfileRevisionInput'),
  DesignProfileRevisionResult: compileComponent('DesignProfileRevisionResult'),
  DesignGenerate: compileComponent('DesignGenerate'),
  DesignAssetCommand: compileComponent('DesignAssetCommand'),
  DesignReview: compileComponent('DesignReview'),
  DesignCopyWrite: compileComponent('DesignCopyWrite'),
  DesignCopyRegenerate: compileComponent('DesignCopyRegenerate'),
  DesignExportSelection: compileComponent('DesignExportSelection'),
  DesignCampaign: compileComponent('DesignCampaign'),
  DesignAdaptiveConfigurationInput: compileComponent('DesignAdaptiveConfigurationInput'),
  DesignAdaptiveConfiguration: compileComponent('DesignAdaptiveConfiguration'),
  DesignAdaptivePlanCreateInput: compileComponent('DesignAdaptivePlanCreateInput'),
  DesignAdaptivePlanConfirmInput: compileComponent('DesignAdaptivePlanConfirmInput'),
  DesignAdaptiveCampaignPlan: compileComponent('DesignAdaptiveCampaignPlan'),
  DesignAdaptivePlanGenerateInput: compileComponent('DesignAdaptivePlanGenerateInput'),
  DesignAdaptiveGenerationExecution: compileComponent('DesignAdaptiveGenerationExecution'),
  DesignAdaptiveAssetRefineInput: compileComponent('DesignAdaptiveAssetRefineInput'),
  DesignAdaptiveAssetRefinePreviewInput: compileComponent('DesignAdaptiveAssetRefinePreviewInput'),
  DesignAdaptiveAssetRefinePreview: compileComponent('DesignAdaptiveAssetRefinePreview'),
  DesignAdaptiveAssetSelectVersionInput: compileComponent('DesignAdaptiveAssetSelectVersionInput'),
  DesignAdaptiveContentGenerateInput: compileComponent('DesignAdaptiveContentGenerateInput'),
  DesignAdaptiveContentSelectVersionInput: compileComponent('DesignAdaptiveContentSelectVersionInput'),
  DesignContentHistory: compileComponent('DesignContentHistory'),
  DesignProductIntelligence: compileComponent('DesignProductIntelligence'),
  DesignDraft: compileComponent('DesignDraft'),
  DesignAccepted: compileComponent('DesignAccepted'),
  DesignConfirmed: compileComponent('DesignConfirmed'),
  DesignJob: compileComponent('DesignJob'),
  DesignAsset: compileComponent('DesignAsset'),
  DesignContent: compileComponent('DesignContent'),
  DesignExportManifest: compileComponent('DesignExportManifest'),
} as const;

type ResponseSchemaName =
  | 'DesignWorkspaceItem'
  | 'DesignWorkspaceList'
  | 'DesignCampaign'
  | 'DesignAdaptiveConfiguration'
  | 'DesignAdaptiveCampaignPlan'
  | 'DesignAdaptiveGenerationExecution'
  | 'DesignAdaptiveAssetRefinePreview'
  | 'DesignContentHistory'
  | 'DesignProductIntelligence'
  | 'DesignDraft'
  | 'DesignAccepted'
  | 'DesignConfirmed'
  | 'DesignProfileRevisionResult'
  | 'DesignJob'
  | 'DesignAsset'
  | 'DesignContent'
  | 'DesignExportManifest';

const ERROR_STATUS_MAP: Record<DesignErrorCode, number> = {
  NOT_FOUND: 404,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  VALIDATION_ERROR: 422,
  IDEMPOTENCY_CONFLICT: 409,
  DESIGN_REVISION_CONFLICT: 409,
  DESIGN_ANALYSIS_STALE: 409,
  DESIGN_ELIGIBILITY_CHANGED: 409,
  DESIGN_JOB_ACTIVE: 409,
  DESIGN_JOB_NOT_RETRYABLE: 409,
  DESIGN_JOB_NOT_CANCELLABLE: 409,
  DESIGN_ARTIFACT_NOT_ELIGIBLE: 409,
  DESIGN_CONFIRMATION_INCOMPLETE: 422,
  DESIGN_FACT_NOT_PERMITTED: 422,
  DESIGN_REFERENCE_REQUIRED: 422,
  DESIGN_FALLBACK_NOT_ACKNOWLEDGED: 422,
  DESIGN_BUDGET_EXHAUSTED: 429,
  DESIGN_WORKER_UNAVAILABLE: 503,
  DESIGN_INTEGRITY_FAILED: 500,
  DESIGN_CAPABILITY_INVALID_OUTPUT: 500,
  DESIGN_WORKER_OUTCOME_UNKNOWN: 500,
  DESIGN_NOT_IMPLEMENTED: 501,
};

function toAppError(error: DesignDomainError): AppError {
  const status = ERROR_STATUS_MAP[error.code] ?? 500;
  return new AppError(status, error.code, error.message, error.details, error.retryable);
}

async function runCommand<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof DesignDomainError) {
      throw toAppError(error);
    }
    throw error;
  }
}

function assertResourceId(value: string): string {
  if (!ID_PATTERN.test(value)) {
    throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
  }
  return value;
}

function assertIdempotencyKey(request: FastifyRequest): string {
  const raw = request.headers['idempotency-key'];
  if (typeof raw !== 'string' || !IDEMPOTENCY_KEY_PATTERN.test(raw)) {
    throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
  }
  return raw;
}

function assertJsonContentType(request: FastifyRequest): void {
  const contentType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new AppError(415, 'JSON_REQUIRED', 'Use application/json.');
  }
}

function validateBody<T>(schema: ValidateFunction, body: unknown): T {
  if (!schema(body)) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Invalid Design Generation request.', {
      issues: schema.errors ?? [],
    });
  }
  return body as T;
}

function sendJson(
  reply: FastifyReply,
  status: number,
  schemaName: ResponseSchemaName,
  value: unknown,
) {
  const validator = validators[schemaName];
  if (!validator(value)) {
    throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', {
      schema: schemaName,
      issues: validator.errors ?? [],
    }, false);
  }
  reply.header('Cache-Control', 'private, no-store');
  return reply.code(status).send(value);
}

function sendAccepted(reply: FastifyReply, status: 200 | 202, accepted: DesignAcceptedView) {
  if (status === 202) {
    const expectedUrl = `/api/v1/design-jobs/${accepted.jobId}`;
    if (accepted.statusUrl !== expectedUrl) {
      throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', {
        reason: 'statusUrl mismatch',
      }, false);
    }
    reply.header('Location', accepted.statusUrl);
  }
  return sendJson(reply, status, 'DesignAccepted', accepted);
}

/**
 * Registers all 15 planned Design Generation public operations inside an isolated plugin scope.
 * Only the candidate composition registers these routes; fastify-app.ts stays unaffected.
 */
export function registerDesignGenerationRoutes(
  app: FastifyInstance,
  service: DesignGenerationService,
  workspace?: CampaignWorkspaceService,
): void {
  app.register(async (app) => {
    app.addHook('onRequest', async (_request, reply) => {
      reply.header('Cache-Control', 'private, no-store');
    });

    if (workspace) {
      const workspaceId = (id: string) => {
        if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
          throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
        }
        return id;
      };
      app.get('/api/v1/design-campaigns', async (request, reply) => {
        const query = validateBody<WorkspaceQuery>(validators.DesignWorkspaceQuery, request.query);
        const result = await runCommand(() => workspace.list(request.ownerUserId, query));
        return sendJson(reply, 200, 'DesignWorkspaceList', result);
      });
      app.post('/api/v1/design-campaigns', async (request, reply) => {
        assertJsonContentType(request);
        const key = assertIdempotencyKey(request);
        const body = validateBody<WorkspaceInput>(validators.DesignWorkspaceCreate, request.body);
        const result = await runCommand(() => workspace.create(request.ownerUserId, key, body));
        return sendJson(reply, result.created ? 201 : 200, 'DesignWorkspaceItem', result.item);
      });
      app.get<{ Params: { campaignId: string } }>('/api/v1/design-campaigns/:campaignId/workspace', async (request, reply) => {
        const id = workspaceId(request.params.campaignId);
        const result = await runCommand(() => workspace.read(request.ownerUserId, id));
        return sendJson(reply, 200, 'DesignWorkspaceItem', result);
      });
      app.patch<{ Params: { campaignId: string } }>('/api/v1/design-campaigns/:campaignId/workspace', async (request, reply) => {
        const id = workspaceId(request.params.campaignId);
        assertJsonContentType(request);
        const body = validateBody<WorkspaceUpdate>(validators.DesignWorkspaceUpdate, request.body);
        const result = await runCommand(() => workspace.update(request.ownerUserId, id, body));
        return sendJson(reply, 200, 'DesignWorkspaceItem', result);
      });
      app.delete<{ Params: { campaignId: string } }>('/api/v1/design-campaigns/:campaignId/workspace', async (request, reply) => {
        const id = workspaceId(request.params.campaignId);
        assertJsonContentType(request);
        const body = validateBody<{ expectedRevision: number }>(validators.DesignWorkspaceRevision, request.body);
        const result = await runCommand(() => workspace.remove(request.ownerUserId, id, body.expectedRevision));
        return sendJson(reply, 200, 'DesignWorkspaceItem', result);
      });
    }

    app.put<{ Params: { projectId: string } }>(
      '/api/v1/projects/:projectId/design-campaign',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const projectId = assertResourceId(request.params.projectId);
        assertJsonContentType(request);
        validateBody<Record<string, never>>(validators.DesignEmpty, request.body);
        const result = await runCommand(() => service.ensureDesignCampaign(request.ownerUserId, projectId));
        return sendJson(reply, result.created ? 201 : 200, 'DesignCampaign', result.campaign);
      },
    );

    app.get<{ Params: { projectId: string }; Querystring: { generationId?: unknown } }>(
      '/api/v1/projects/:projectId/design-campaign',
      async (request, reply) => {
        const projectId = assertResourceId(request.params.projectId);
        const rawGenerationId = request.query?.generationId;
        let generationId: string | undefined;
        if (rawGenerationId !== undefined) {
          if (typeof rawGenerationId !== 'string') {
            throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
          }
          generationId = assertResourceId(rawGenerationId);
        }
        const campaign = await runCommand(() =>
          service.readDesignCampaign(request.ownerUserId, projectId, generationId),
        );
        return sendJson(reply, 200, 'DesignCampaign', campaign);
      },
    );

    app.patch<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        assertJsonContentType(request);
        const body = validateBody<PatchDesignDraftInput>(validators.DesignPatchDraft, request.body);
        const draft = await runCommand(() =>
          service.updateDesignDraft(request.ownerUserId, campaignId, body),
        );
        return sendJson(reply, 200, 'DesignDraft', draft);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/analyses',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<{ expectedRevision: number }>(validators.DesignAtRevision, request.body);
        const accepted = await runCommand(() =>
          service.analyzeDesignProduct(request.ownerUserId, campaignId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.get<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/adaptive-configuration',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const config = await runCommand(() =>
          service.readDesignAdaptiveConfiguration(request.ownerUserId, campaignId),
        );
        return sendJson(reply, 200, 'DesignAdaptiveConfiguration', config);
      },
    );

    app.put<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/adaptive-configuration',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveConfigurationInput>(
          validators.DesignAdaptiveConfigurationInput,
          request.body,
        );
        const config = await runCommand(() =>
          service.saveDesignAdaptiveConfiguration(request.ownerUserId, campaignId, body),
        );
        return sendJson(reply, 200, 'DesignAdaptiveConfiguration', config);
      },
    );

    app.get<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/plan',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const plan = await runCommand(() =>
          service.readDesignAdaptivePlan(request.ownerUserId, campaignId),
        );
        return sendJson(reply, 200, 'DesignAdaptiveCampaignPlan', plan);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/plan',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<CreateDesignAdaptivePlanInput>(
          validators.DesignAdaptivePlanCreateInput,
          request.body,
        );
        const plan = await runCommand(() =>
          service.createDesignAdaptivePlan(request.ownerUserId, campaignId, key, body),
        );
        return sendJson(reply, 200, 'DesignAdaptiveCampaignPlan', plan);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/plan/confirm',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<ConfirmDesignAdaptivePlanInput>(
          validators.DesignAdaptivePlanConfirmInput,
          request.body,
        );
        const plan = await runCommand(() =>
          service.confirmDesignAdaptivePlan(request.ownerUserId, campaignId, key, body),
        );
        return sendJson(reply, 200, 'DesignAdaptiveCampaignPlan', plan);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/plan/generate',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<GenerateDesignAdaptiveCampaignInput>(
          validators.DesignAdaptivePlanGenerateInput,
          request.body,
        );
        const accepted = await runCommand(() =>
          service.generateDesignAdaptiveCampaign(request.ownerUserId, campaignId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.get<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/execution',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const execution = await runCommand(() =>
          service.readDesignAdaptiveGenerationExecution(request.ownerUserId, campaignId, generationId),
        );
        return sendJson(reply, 200, 'DesignAdaptiveGenerationExecution', execution);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string; slotId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/assets/:slotId/refine-preview',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const slotId = assertResourceId(request.params.slotId);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveAssetRefinePreviewInput>(
          validators.DesignAdaptiveAssetRefinePreviewInput,
          request.body,
        );
        const preview = await runCommand(() =>
          service.previewDesignAdaptiveAssetRefinement(
            request.ownerUserId,
            campaignId,
            generationId,
            slotId,
            body,
          ),
        );
        return sendJson(reply, 200, 'DesignAdaptiveAssetRefinePreview', preview);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string; slotId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/assets/:slotId/refine',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const slotId = assertResourceId(request.params.slotId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveAssetRefineInput>(
          validators.DesignAdaptiveAssetRefineInput,
          request.body,
        );
        const accepted = await runCommand(() =>
          service.refineDesignAdaptiveAsset(request.ownerUserId, campaignId, generationId, slotId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string; slotId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/assets/:slotId/select-version',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const slotId = assertResourceId(request.params.slotId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveAssetSelectVersionInput>(
          validators.DesignAdaptiveAssetSelectVersionInput,
          request.body,
        );
        const execution = await runCommand(() =>
          service.selectDesignAdaptiveAssetVersion(request.ownerUserId, campaignId, generationId, slotId, key, body),
        );
        return sendJson(reply, 200, 'DesignAdaptiveGenerationExecution', execution);
      },
    );

    app.get<{ Params: { campaignId: string; analysisId: string } }>(
      '/api/v1/design-campaigns/:campaignId/analyses/:analysisId/intelligence',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const analysisId = assertResourceId(request.params.analysisId);
        const intelligence = await runCommand(() =>
          service.readDesignProductIntelligence(request.ownerUserId, campaignId, analysisId),
        );
        return sendJson(reply, 200, 'DesignProductIntelligence', intelligence);
      },
    );

    app.get<{ Params: { campaignId: string; visualProfileId: string } }>(
      '/api/v1/design-campaigns/:campaignId/profiles/:visualProfileId/intelligence',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const visualProfileId = assertResourceId(request.params.visualProfileId);
        const intelligence = await runCommand(() =>
          service.readDesignConfirmedProductIntelligence(request.ownerUserId, campaignId, visualProfileId),
        );
        return sendJson(reply, 200, 'DesignProductIntelligence', intelligence);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/confirm',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<ConfirmDesignProductInput>(validators.DesignConfirm, request.body);
        const confirmed = await runCommand(() =>
          service.confirmDesignProduct(request.ownerUserId, campaignId, key, body),
        );
        return sendJson(reply, 200, 'DesignConfirmed', confirmed);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/profile-revisions',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<ReviseDesignProductProfileInput>(
          validators.DesignProfileRevisionInput,
          request.body,
        );
        const revised = await runCommand(() =>
          service.reviseDesignProductProfile(request.ownerUserId, campaignId, key, body),
        );
        return sendJson(reply, 200, 'DesignProfileRevisionResult', revised);
      },
    );

    app.post<{ Params: { campaignId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generate',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<GenerateDesignCampaignInput>(validators.DesignGenerate, request.body);
        const accepted = await runCommand(() =>
          service.generateDesignCampaign(request.ownerUserId, campaignId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.get<{ Params: { jobId: string } }>(
      '/api/v1/design-jobs/:jobId',
      async (request, reply) => {
        const jobId = assertResourceId(request.params.jobId);
        const job = await runCommand(() => service.readDesignJob(request.ownerUserId, jobId));
        return sendJson(reply, 200, 'DesignJob', job);
      },
    );

    app.post<{ Params: { jobId: string } }>(
      '/api/v1/design-jobs/:jobId/retry',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const jobId = assertResourceId(request.params.jobId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        validateBody<Record<string, never>>(validators.DesignEmpty, request.body);
        const accepted = await runCommand(() => service.retryDesignJob(request.ownerUserId, jobId, key));
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.post<{ Params: { jobId: string } }>(
      '/api/v1/design-jobs/:jobId/cancel',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const jobId = assertResourceId(request.params.jobId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        validateBody<Record<string, never>>(validators.DesignEmpty, request.body);
        const result = await runCommand(() => service.cancelDesignJob(request.ownerUserId, jobId, key));
        return sendAccepted(reply, result.alreadyCancelled ? 200 : 202, result.accepted);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string; slotId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/assets/:slotId/regenerate',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const slotId = assertResourceId(request.params.slotId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<{ expectedSlotRevision: number }>(validators.DesignAssetCommand, request.body);
        const accepted = await runCommand(() =>
          service.regenerateDesignAsset(request.ownerUserId, campaignId, generationId, slotId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string; slotId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/assets/:slotId/review',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const slotId = assertResourceId(request.params.slotId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<{
          expectedSlotRevision: number;
          assetVersionId: string;
          decision: 'APPROVE' | 'REJECT';
        }>(validators.DesignReview, request.body);
        const slot = await runCommand(() =>
          service.reviewDesignAsset(request.ownerUserId, campaignId, generationId, slotId, key, body),
        );
        return sendJson(reply, 200, 'DesignAsset', slot);
      },
    );

    app.patch<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/content',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<{
          expectedContentVersion: number;
          fields: { headline: string; caption: string; cta: string; hashtags: string[] };
        }>(validators.DesignCopyWrite, request.body);
        const content = await runCommand(() =>
          service.updateDesignContent(request.ownerUserId, campaignId, generationId, key, body),
        );
        return sendJson(reply, 200, 'DesignContent', content);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/content/regenerate',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<{ expectedContentVersion: number }>(validators.DesignCopyRegenerate, request.body);
        const accepted = await runCommand(() =>
          service.regenerateDesignContent(request.ownerUserId, campaignId, generationId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.get<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/content/versions',
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const history = await runCommand(() =>
          service.listDesignContentVersions(request.ownerUserId, campaignId, generationId),
        );
        return sendJson(reply, 200, 'DesignContentHistory', history);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/content/generate',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveContentGenerateInput>(
          validators.DesignAdaptiveContentGenerateInput,
          request.body,
        );
        const accepted = await runCommand(() =>
          service.generateDesignAdaptiveContent(request.ownerUserId, campaignId, generationId, key, body),
        );
        return sendAccepted(reply, 202, accepted);
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/content/select-version',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        const key = assertIdempotencyKey(request);
        assertJsonContentType(request);
        const body = validateBody<DesignAdaptiveContentSelectVersionInput>(
          validators.DesignAdaptiveContentSelectVersionInput,
          request.body,
        );
        const history = await runCommand(() =>
          service.selectDesignContentVersion(request.ownerUserId, campaignId, generationId, key, body),
        );
        return sendJson(reply, 200, 'DesignContentHistory', history);
      },
    );

    app.get<{ Params: { artifactId: string } }>(
      '/api/v1/design-artifacts/:artifactId/content',
      async (request, reply) => {
        const artifactId = assertResourceId(request.params.artifactId);
        const artifact = await runCommand(() =>
          service.readDesignArtifact(request.ownerUserId, artifactId),
        );
        if (
          !SHA256_PATTERN.test(artifact.sha256)
          || artifact.bytes.byteLength < 1
          || artifact.bytes.byteLength > MAX_DESIGN_ARTIFACT_BYTES
        ) {
          throw new AppError(500, 'DESIGN_INTEGRITY_FAILED', 'Design artifact failed integrity validation.', {}, false);
        }
        reply.header('Cache-Control', 'private, no-store');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('X-Content-SHA256', artifact.sha256);
        reply.header('Content-Length', artifact.bytes.byteLength);
        if (artifact.filename) {
          const safeFilename = artifact.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
          reply.header('Content-Disposition', `inline; filename="${safeFilename}"`);
        }
        return reply.code(200).type(artifact.mime).send(Buffer.from(artifact.bytes));
      },
    );

    app.post<{ Params: { campaignId: string; generationId: string } }>(
      '/api/v1/design-campaigns/:campaignId/generations/:generationId/export',
      { bodyLimit: DESIGN_BODY_LIMIT_BYTES },
      async (request, reply) => {
        const campaignId = assertResourceId(request.params.campaignId);
        const generationId = assertResourceId(request.params.generationId);
        assertJsonContentType(request);
        const body = validateBody<DesignExportSelection>(validators.DesignExportSelection, request.body);
        const manifest = await runCommand(() =>
          service.prepareDesignExport(request.ownerUserId, campaignId, generationId, body),
        );
        return sendJson(reply, 200, 'DesignExportManifest', manifest);
      },
    );
  });
}
