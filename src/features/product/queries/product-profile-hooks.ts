import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import type { components } from '../../../../contracts/generated/public';
import { publicClient, PublicApiError } from '@/api/client';
import { profilePredatesProduct, profileStateIsCurrent } from '../api/profile-readiness';
import { uploadProductImage, type PendingProductImage } from '../api/product-media';
import { putProductCommercial } from '../api/product-commercial';
import { productMediaKeys } from './product-media-hooks';
import { productCommercialKeys } from './product-commercial-hooks';

type Dto = components['schemas'];

export const productProfileKeys = {
  state: (projectId: string) => ['product-profile-state', projectId] as const,
};

export function useProductProfileState(projectId: string | undefined, expectedJobId?: string | null) {
  const recovery = useRef({ key: `${projectId}/${expectedJobId}`, started: Date.now() });
  if (recovery.current.key !== `${projectId}/${expectedJobId}`) recovery.current = { key: `${projectId}/${expectedJobId}`, started: Date.now() };
  return useQuery({
    queryKey: productProfileKeys.state(projectId ?? 'missing'),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/product-profile', {
      params: { projectId: projectId! }, signal,
    }),
    enabled: Boolean(projectId && projectId !== 'demo' && projectId !== 'new'),
    retryOnMount: false,
    retry: (count, error) => count < 2 && error instanceof PublicApiError && error.retryable,
    refetchInterval(query) {
      if (query.state.data && expectedJobId && query.state.data.job?.id !== expectedJobId
        && Date.now() - recovery.current.started < 15_000) return 400;
      const state = query.state.data?.job?.state;
      return state === 'QUEUED' || state === 'RUNNING'
        || state === 'SUCCEEDED' && !profilePredatesProduct(query.state.data) && !profileStateIsCurrent(query.state.data, projectId!) ? 400 : false;
    },
  });
}

export function useCreateProductProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input, priceAmount, image, onUploading, onImageSaved, projectId, onProject, nonce = crypto.randomUUID(), signal }: { input: Dto['ProductInput']; priceAmount?: number; image?: PendingProductImage; onUploading?: () => void; onImageSaved?: () => void; projectId?: string; onProject?: (id: string) => void; nonce?: string; signal?: AbortSignal }) => {
      const project = projectId ? await publicClient('get', '/api/v1/projects/{projectId}', { params: { projectId }, signal }) : await publicClient('post', '/api/v1/projects', {
        body: { name: input.name }, idempotencyKey: `project-${nonce}`, signal,
      });
      signal?.throwIfAborted();
      if (projectId && project.id !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      onProject?.(project.id);
      const product = await publicClient('put', '/api/v1/projects/{projectId}/product', {
        params: { projectId: project.id }, body: input, signal,
      });
      signal?.throwIfAborted();
      if (product.projectId !== project.id) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      if (priceAmount !== undefined) {
        await putProductCommercial(project.id, priceAmount, signal);
        signal?.throwIfAborted();
        await queryClient.invalidateQueries({ queryKey: productCommercialKeys.detail(project.id) });
        signal?.throwIfAborted();
      }
      if (image) {
        onUploading?.();
        await uploadProductImage(project.id, image, signal);
        signal?.throwIfAborted();
        onImageSaved?.();
        await queryClient.invalidateQueries({ queryKey: productMediaKeys.list(project.id) });
        signal?.throwIfAborted();
      }
      const accepted = await publicClient('post', '/api/v1/products/{productId}/product-profile-jobs', {
        params: { productId: product.id }, body: {}, idempotencyKey: `profile-${nonce}`, signal,
      });
      await queryClient.invalidateQueries({ queryKey: productProfileKeys.state(project.id) });
      return { project, product, accepted };
    },
  });
}

export function useUpdateProduct(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, input, signal }: { productId: string; input: Dto['UpdateProductRequest']; signal?: AbortSignal }) =>
      publicClient('patch', '/api/v1/products/{productId}', { params: { productId }, body: input, signal }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productProfileKeys.state(projectId) }),
  });
}

export function useRegenerateProductProfile(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => publicClient('post', '/api/v1/products/{productId}/product-profile-jobs', {
      params: { productId }, body: { reason: 'Product information updated during review.' },
      idempotencyKey: `profile-${crypto.randomUUID()}`,
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productProfileKeys.state(projectId) }),
  });
}

export function useConfirmProductProfile(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profileId: string) => publicClient('post', '/api/v1/product-profiles/{profileId}/confirm', {
      params: { profileId },
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productProfileKeys.state(projectId) }),
  });
}

export function useRetryProductProfile(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (jobId: string) => publicClient('post', '/api/v1/jobs/{jobId}/retry', { params: { jobId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: productProfileKeys.state(projectId) }),
  });
}
