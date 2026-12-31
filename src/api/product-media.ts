import type { components } from '../../contracts/generated/public';
import { publicClient } from './client';

export type ProductMediaRole = components['schemas']['ProductMediaRole'];
export type ProductMediaItem = components['schemas']['ProductMedia'];
export type ProductMediaListResponse = components['schemas']['ProductMediaList'];

export async function listProductMedia(
  projectId: string,
  signal?: AbortSignal,
): Promise<ProductMediaListResponse> {
  return publicClient('get', '/api/v1/projects/{projectId}/product-media', {
    params: { projectId },
    signal,
  });
}

export async function uploadProductMedia(options: {
  projectId: string;
  file: File;
  role?: ProductMediaRole;
  idempotencyKey: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<ProductMediaItem> {
  const form = new FormData();
  form.append('file', options.file, options.file.name || 'product-image');
  if (options.role) form.append('role', options.role);
  return publicClient('post', '/api/v1/projects/{projectId}/product-media', {
    params: { projectId: options.projectId },
    body: form,
    idempotencyKey: options.idempotencyKey,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? 30_000,
  });
}

export async function fetchProductMediaBlob(mediaId: string, signal?: AbortSignal): Promise<Blob> {
  return publicClient('get', '/api/v1/product-media/{mediaId}/content', {
    responseType: 'blob',
    params: { mediaId },
    signal,
    timeoutMs: 30_000,
  });
}

export async function deleteProductMedia(mediaId: string, signal?: AbortSignal): Promise<void> {
  await publicClient('delete', '/api/v1/product-media/{mediaId}', {
    params: { mediaId },
    signal,
    timeoutMs: 15_000,
  });
}
