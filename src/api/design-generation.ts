import type { components, paths } from '../../contracts/generated/public';
import { publicClient, PublicApiError } from './client';

export type DesignCampaignDto = components['schemas']['DesignCampaign'];
export type DesignAdaptiveConfigurationDto = components['schemas']['DesignAdaptiveConfiguration'];
export type DesignAdaptiveConfigurationInputDto = components['schemas']['DesignAdaptiveConfigurationInput'];
export type DesignAdaptiveCampaignPlanDto = components['schemas']['DesignAdaptiveCampaignPlan'];
export type DesignAdaptivePlanCreateInputDto = components['schemas']['DesignAdaptivePlanCreateInput'];
export type DesignAdaptivePlanConfirmInputDto = components['schemas']['DesignAdaptivePlanConfirmInput'];
export type DesignAdaptivePlanGenerateInputDto = components['schemas']['DesignAdaptivePlanGenerateInput'];
export type DesignAdaptiveGenerationExecutionDto = components['schemas']['DesignAdaptiveGenerationExecution'];
export type DesignAdaptiveAssetRefineInputDto = components['schemas']['DesignAdaptiveAssetRefineInput'];
export type DesignAdaptiveAssetRefinePreviewInputDto =
  components['schemas']['DesignAdaptiveAssetRefinePreviewInput'];
export type DesignAdaptiveAssetRefinePreviewDto =
  components['schemas']['DesignAdaptiveAssetRefinePreview'];
export type DesignAdaptiveAssetSelectVersionInputDto = components['schemas']['DesignAdaptiveAssetSelectVersionInput'];
export type DesignProductIntelligenceDto = components['schemas']['DesignProductIntelligence'];
export type DesignDraftDto = components['schemas']['DesignDraft'];
export type DesignPatchDraftDto = components['schemas']['DesignPatchDraft'];
export type DesignConfirmDto = components['schemas']['DesignConfirm'];
export type DesignConfirmedDto = components['schemas']['DesignConfirmed'];
export type DesignProfileFieldChangesDto = components['schemas']['DesignProfileFieldChanges'];
export type DesignProfileRevisionInputDto = components['schemas']['DesignProfileRevisionInput'];
export type DesignProfileRevisionResultDto = components['schemas']['DesignProfileRevisionResult'];
export type DesignGenerateDto = components['schemas']['DesignGenerate'];
export type DesignAcceptedDto = components['schemas']['DesignAccepted'];
export type DesignJobDto = components['schemas']['DesignJob'];
export type DesignAssetDto = components['schemas']['DesignAsset'];
export type ProjectDto = components['schemas']['Project'];
export type ProductDto = components['schemas']['Product'];
export type ProductProfileDto = components['schemas']['ProductProfile'];
export type PutProductInputDto =
  paths['/api/v1/projects/{projectId}/product']['put']['requestBody']['content']['application/json'];

export async function createDesignProject(
  name: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<ProjectDto> {
  return publicClient('post', '/api/v1/projects', {
    body: { name },
    idempotencyKey,
    signal,
  });
}

export async function saveDesignProjectProduct(
  projectId: string,
  body: PutProductInputDto,
  signal?: AbortSignal,
): Promise<ProductDto> {
  return publicClient('put', '/api/v1/projects/{projectId}/product', {
    params: { projectId },
    body,
    signal,
  });
}

export async function ensureDesignCampaign(
  projectId: string,
  signal?: AbortSignal,
): Promise<DesignCampaignDto> {
  return publicClient('put', '/api/v1/projects/{projectId}/design-campaign', {
    params: { projectId },
    body: {},
    signal,
  });
}

export async function readDesignCampaign(
  projectId: string,
  generationId?: string,
  signal?: AbortSignal,
): Promise<DesignCampaignDto> {
  return publicClient('get', '/api/v1/projects/{projectId}/design-campaign', {
    params: { projectId },
    query: generationId ? { generationId } : undefined,
    signal,
  });
}

export async function patchDesignDraft(
  campaignId: string,
  body: DesignPatchDraftDto,
  signal?: AbortSignal,
): Promise<DesignDraftDto> {
  return publicClient('patch', '/api/v1/design-campaigns/{campaignId}', {
    params: { campaignId },
    body,
    signal,
  });
}

export async function analyzeDesignProduct(
  campaignId: string,
  expectedRevision: number,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/analyses', {
    params: { campaignId },
    body: { expectedRevision },
    idempotencyKey,
    signal,
  });
}

export async function readDesignAdaptiveConfiguration(
  campaignId: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveConfigurationDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/adaptive-configuration', {
    params: { campaignId },
    signal,
  });
}

export async function saveDesignAdaptiveConfiguration(
  campaignId: string,
  body: DesignAdaptiveConfigurationInputDto,
  signal?: AbortSignal,
): Promise<DesignAdaptiveConfigurationDto> {
  return publicClient('put', '/api/v1/design-campaigns/{campaignId}/adaptive-configuration', {
    params: { campaignId },
    body,
    signal,
  });
}

export async function readDesignAdaptivePlan(
  campaignId: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveCampaignPlanDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/plan', {
    params: { campaignId },
    signal,
  });
}

export async function createDesignAdaptivePlan(
  campaignId: string,
  body: DesignAdaptivePlanCreateInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveCampaignPlanDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/plan', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
    timeoutMs: 60_000,
  });
}

export async function confirmDesignAdaptivePlan(
  campaignId: string,
  body: DesignAdaptivePlanConfirmInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveCampaignPlanDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/plan/confirm', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
  });
}

export async function generateDesignAdaptiveCampaign(
  campaignId: string,
  body: DesignAdaptivePlanGenerateInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/plan/generate', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
  });
}

export async function readDesignAdaptiveGenerationExecution(
  campaignId: string,
  generationId: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveGenerationExecutionDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/execution', {
    params: { campaignId, generationId },
    signal,
  });
}

export async function previewDesignAdaptiveAssetRefinement(
  params: { campaignId: string; generationId: string; slotId: string },
  body: DesignAdaptiveAssetRefinePreviewInputDto,
  signal?: AbortSignal,
): Promise<DesignAdaptiveAssetRefinePreviewDto> {
  return publicClient(
    'post',
    '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/assets/{slotId}/refine-preview',
    { params, body, signal },
  );
}

export async function refineDesignAdaptiveAsset(
  params: { campaignId: string; generationId: string; slotId: string },
  body: DesignAdaptiveAssetRefineInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient(
    'post',
    '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/assets/{slotId}/refine',
    { params, body, idempotencyKey, signal },
  );
}

export async function selectDesignAdaptiveAssetVersion(
  params: { campaignId: string; generationId: string; slotId: string },
  body: DesignAdaptiveAssetSelectVersionInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAdaptiveGenerationExecutionDto> {
  return publicClient(
    'post',
    '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/assets/{slotId}/select-version',
    { params, body, idempotencyKey, signal },
  );
}

export async function readDesignProductIntelligence(
  campaignId: string,
  analysisId: string,
  signal?: AbortSignal,
): Promise<DesignProductIntelligenceDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/analyses/{analysisId}/intelligence', {
    params: { campaignId, analysisId },
    signal,
  });
}

export async function readDesignConfirmedProductIntelligence(
  campaignId: string,
  visualProfileId: string,
  signal?: AbortSignal,
): Promise<DesignProductIntelligenceDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/profiles/{visualProfileId}/intelligence', {
    params: { campaignId, visualProfileId },
    signal,
  });
}

export async function confirmDesignProduct(
  campaignId: string,
  body: DesignConfirmDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignConfirmedDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/confirm', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
  });
}

export async function reviseDesignProductProfile(
  campaignId: string,
  body: DesignProfileRevisionInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignProfileRevisionResultDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/profile-revisions', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
  });
}

export async function generateDesignCampaign(
  campaignId: string,
  body: DesignGenerateDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generate', {
    params: { campaignId },
    body,
    idempotencyKey,
    signal,
  });
}

export async function readDesignJob(
  jobId: string,
  signal?: AbortSignal,
): Promise<DesignJobDto> {
  return publicClient('get', '/api/v1/design-jobs/{jobId}', {
    params: { jobId },
    signal,
  });
}

export async function cancelDesignJob(
  jobId: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient('post', '/api/v1/design-jobs/{jobId}/cancel', {
    params: { jobId },
    body: {},
    idempotencyKey,
    signal,
  });
}

export async function fetchDesignArtifactBlob(
  artifactId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const blob = await publicClient('get', '/api/v1/design-artifacts/{artifactId}/content', {
    responseType: 'blob',
    params: { artifactId },
    signal,
    timeoutMs: 30_000,
  });
  if (blob.size < 1 || blob.size > 16 * 1024 * 1024 || !['image/png', 'image/webp'].includes(blob.type)) {
    throw new PublicApiError({
      code: 'BAD_RESPONSE',
      message: 'Artifact endpoint returned non-image or empty binary payload.',
      retryable: false,
    });
  }
  return blob;
}

type Wire = components['schemas'];
export type DesignDeliveryDto = Wire['DesignWireDelivery'];
export type DesignContentDto = Wire['DesignContent'];
export type DesignContentRewriteIntentDto = Wire['DesignContentRewriteIntent'];
export type DesignAdaptiveContentGenerateInputDto = Wire['DesignAdaptiveContentGenerateInput'];
export type DesignAdaptiveContentSelectVersionInputDto = Wire['DesignAdaptiveContentSelectVersionInput'];
export type DesignContentVersionItemDto = Wire['DesignContentVersionItem'];
export type DesignContentHistoryDto = Wire['DesignContentHistory'];
export type DesignManifestDto = Wire['DesignExportManifest'];
export type DesignDecisionDto = Wire['DesignConfirm']['decisions'][number];
export type DesignSelectionDto = Wire['DesignExportSelection'];

export function readDesignProduct(projectId: string, signal?: AbortSignal) {
  return publicClient('get', '/api/v1/projects/{projectId}/product', { params: { projectId }, signal });
}

export function readDesignProductProfile(profileId: string, signal?: AbortSignal): Promise<ProductProfileDto> {
  return publicClient('get', '/api/v1/product-profiles/{profileId}', { params: { profileId }, signal });
}

type GenerationTarget = { campaignId: string; generationId: string };
type SlotTarget = GenerationTarget & { slotId: string };

export function retryDesignJob(jobId: string, idempotencyKey: string, signal?: AbortSignal) {
  return publicClient('post', '/api/v1/design-jobs/{jobId}/retry', {
    params: { jobId }, body: {}, idempotencyKey, signal,
  });
}

export function regenerateDesignAsset(
  params: SlotTarget, body: Wire['DesignAssetCommand'], idempotencyKey: string, signal?: AbortSignal,
) {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/assets/{slotId}/regenerate',
    { params, body, idempotencyKey, signal });
}

export function reviewDesignAsset(
  params: SlotTarget, body: Wire['DesignReview'], idempotencyKey: string, signal?: AbortSignal,
) {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/assets/{slotId}/review',
    { params, body, idempotencyKey, signal });
}

export function updateDesignContent(
  params: GenerationTarget, body: Wire['DesignCopyWrite'], idempotencyKey: string, signal?: AbortSignal,
) {
  return publicClient('patch', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content',
    { params, body, idempotencyKey, signal });
}

export function regenerateDesignContent(
  params: GenerationTarget, body: Wire['DesignCopyRegenerate'], idempotencyKey: string, signal?: AbortSignal,
) {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content/regenerate',
    { params, body, idempotencyKey, signal });
}

export function listDesignContentVersions(
  params: GenerationTarget, signal?: AbortSignal,
): Promise<DesignContentHistoryDto> {
  return publicClient('get', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content/versions',
    { params, signal });
}

export function generateDesignAdaptiveContent(
  params: GenerationTarget,
  body: DesignAdaptiveContentGenerateInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignAcceptedDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content/generate',
    { params, body, idempotencyKey, signal });
}

export function selectDesignContentVersion(
  params: GenerationTarget,
  body: DesignAdaptiveContentSelectVersionInputDto,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DesignContentHistoryDto> {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content/select-version',
    { params, body, idempotencyKey, signal });
}

export function prepareDesignExport(params: GenerationTarget, body: DesignSelectionDto, signal?: AbortSignal) {
  return publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/export',
    { params, body, signal });
}
