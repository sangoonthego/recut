import type { components } from '../../../../contracts/generated/public';
import { publicClient, PublicApiError } from '@/api/client';

export type ProductMedia = components['schemas']['ProductMedia'];
export interface PendingProductImage { file: File; key: string }
const mediaTypes = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_PRODUCT_IMAGES = 10;

export function validateProductImage(file: Pick<File, 'type' | 'size'>): string | undefined {
  if (!mediaTypes.includes(file.type)) return 'Vui lòng chọn ảnh PNG, JPEG hoặc WebP. Video chưa được hỗ trợ.';
  if (file.size === 0 || file.size > 10 * 1024 * 1024) return 'Ảnh phải có dung lượng lớn hơn 0 và không vượt quá 10 MiB.';
}

export function productMediaError(error: unknown): string {
  const code = error instanceof PublicApiError ? error.code : '';
  if (code === 'MEDIA_TOO_LARGE') return 'Ảnh vượt quá giới hạn 10 MiB.';
  if (code === 'UNSUPPORTED_MEDIA_TYPE') return 'Không đọc được ảnh. Vui lòng dùng PNG, JPEG hoặc WebP hợp lệ.';
  if (code === 'MEDIA_LIMIT_REACHED') return 'Sản phẩm đã có tối đa 10 ảnh.';
  if (code === 'UNAUTHORIZED' || code === 'AUTH_CONFIGURATION') return 'Cần đăng nhập hợp lệ để lưu hoặc xem ảnh sản phẩm.';
  if (code === 'NOT_FOUND') return 'Không tìm thấy ảnh hoặc sản phẩm thuộc tài khoản này.';
  return 'Chưa lưu hoặc tải được ảnh sản phẩm. Vui lòng thử lại.';
}

function assertMedia(media: ProductMedia, projectId: string): void {
  if (!media || media.projectId !== projectId || !media.id || !media.productId
    || !mediaTypes.includes(media.mediaType) || !['hero', 'gallery', 'demo', 'extra_upload'].includes(media.role)
    || !Number.isInteger(media.sizeBytes) || media.sizeBytes < 1 || media.sizeBytes > 10 * 1024 * 1024
    || !Number.isInteger(media.width) || media.width < 1 || !Number.isInteger(media.height) || media.height < 1
    || !/^[a-f0-9]{64}$/.test(media.sha256)) throw new PublicApiError({ code: 'BAD_RESPONSE' });
}

export async function uploadProductImage(projectId: string, image: PendingProductImage, signal?: AbortSignal) {
  if (validateProductImage(image.file)) throw new PublicApiError({ code: 'UNSUPPORTED_MEDIA_TYPE' });
  const body = new FormData();
  body.append('file', image.file); body.append('role', 'hero');
  const media = await publicClient('post', '/api/v1/projects/{projectId}/product-media', {
    params: { projectId }, body, idempotencyKey: `media-${image.key}`, signal, timeoutMs: 60_000,
  });
  assertMedia(media, projectId);
  return media;
}

export async function listProductImages(projectId: string, signal?: AbortSignal) {
  const result = await publicClient('get', '/api/v1/projects/{projectId}/product-media', { params: { projectId }, signal });
  if (!Array.isArray(result?.items) || result.items.length > MAX_PRODUCT_IMAGES) throw new PublicApiError({ code: 'BAD_RESPONSE' });
  result.items.forEach(media => assertMedia(media, projectId));
  return result.items;
}

export async function readProductImage(media: ProductMedia, signal?: AbortSignal) {
  const blob = await publicClient('get', '/api/v1/product-media/{mediaId}/content', {
    params: { mediaId: media.id }, signal, responseType: 'blob',
  });
  if (blob.type !== media.mediaType || blob.size !== media.sizeBytes) throw new PublicApiError({ code: 'BAD_RESPONSE' });
  return blob;
}
