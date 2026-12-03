import { publicBinary, publicRequest } from './client';

export type ProductMediaRole = 'hero' | 'gallery' | 'demo' | 'extra_upload';

export interface ProductMediaItem {
  id: string;
  projectId: string;
  productId: string;
  role: ProductMediaRole;
  mediaType: string;
  sizeBytes: number;
  sha256: string;
  width: number;
  height: number;
  originalFilename?: string;
  createdAt: string;
}

export interface ProductMediaListResponse {
  items: ProductMediaItem[];
}

export async function listProductMedia(
  projectId: string,
  signal?: AbortSignal,
): Promise<ProductMediaListResponse> {
  return publicRequest<ProductMediaListResponse>('get', '/api/v1/projects/{projectId}/product-media', {
    params: { projectId },
    signal,
  });
}

export async function uploadProductMedia(options: {
  projectId: string;
  file: File;
  role?: ProductMediaRole;
  idempotencyKey: string;
  signal?: AbortSignal;
}): Promise<ProductMediaItem> {
  const form = new FormData();
  form.append('file', options.file, options.file.name || 'product-image');
  if (options.role) form.append('role', options.role);
  return publicRequest<ProductMediaItem>('post', '/api/v1/projects/{projectId}/product-media', {
    params: { projectId: options.projectId },
    body: form,
    idempotencyKey: options.idempotencyKey,
    signal: options.signal,
    timeoutMs: 30_000,
  });
}

export async function fetchProductMediaBlob(mediaId: string, signal?: AbortSignal): Promise<Blob> {
  return publicBinary('/api/v1/product-media/{mediaId}/content', {
    params: { mediaId },
    signal,
    timeoutMs: 30_000,
  });
}
