import type { components, paths } from '../../contracts/generated/public';
import { publicClient, PublicApiError } from './client';

export type DesignCampaignDto = components['schemas']['DesignCampaign'];
export type DesignDraftDto = components['schemas']['DesignDraft'];
export type DesignPatchDraftDto = components['schemas']['DesignPatchDraft'];
export type DesignConfirmDto = components['schemas']['DesignConfirm'];
export type DesignConfirmedDto = components['schemas']['DesignConfirmed'];
export type DesignGenerateDto = components['schemas']['DesignGenerate'];
export type DesignAcceptedDto = components['schemas']['DesignAccepted'];
export type DesignJobDto = components['schemas']['DesignJob'];
export type DesignAssetDto = components['schemas']['DesignAsset'];
export type ProjectDto = components['schemas']['Project'];
export type ProductDto = components['schemas']['Product'];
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
  if (blob.size < 1 || (blob.type && !blob.type.startsWith('image/'))) {
    throw new PublicApiError({
      code: 'BAD_RESPONSE',
      message: 'Artifact endpoint returned non-image or empty binary payload.',
      retryable: false,
    });
  }
  return blob;
}
