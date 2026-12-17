import type { components } from '../../../../contracts/generated/public';
import { publicClient, PublicApiError } from '@/api/client';

export type ProductCommercial = components['schemas']['ProductCommercial'];

export async function getProductCommercial(projectId: string, signal?: AbortSignal): Promise<ProductCommercial> {
  const commercial = await publicClient('get', '/api/v1/projects/{projectId}/product-commercial', {
    params: { projectId },
    signal,
  });
  if (!commercial || commercial.projectId !== projectId) {
    throw new PublicApiError({ code: 'BAD_RESPONSE' });
  }
  return commercial;
}

export async function putProductCommercial(
  projectId: string,
  amount: number | undefined,
  signal?: AbortSignal,
): Promise<ProductCommercial> {
  const commercial = await publicClient('put', '/api/v1/projects/{projectId}/product-commercial', {
    params: { projectId },
    body: amount === undefined ? {} : { price: { amount, currency: 'VND' } },
    signal,
  });
  if (!commercial || commercial.projectId !== projectId) {
    throw new PublicApiError({ code: 'BAD_RESPONSE' });
  }
  return commercial;
}
