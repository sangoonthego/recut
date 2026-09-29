import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '../../contracts/generated/public';
import { publicClient } from './client';

type Dto = components['schemas'];

export const productProfileKeys = {
  state: (projectId: string) => ['product-profile-state', projectId] as const,
};

export function useProductProfileState(projectId: string | undefined) {
  return useQuery({
    queryKey: productProfileKeys.state(projectId ?? 'missing'),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/product-profile', {
      params: { projectId: projectId! }, signal,
    }),
    enabled: Boolean(projectId && projectId !== 'demo'),
    refetchInterval(query) {
      if (query.state.data?.profile) return false;
      const state = query.state.data?.job?.state;
      return state === 'QUEUED' || state === 'RUNNING' || state === 'SUCCEEDED' ? 400 : false;
    },
  });
}

export function useCreateProductProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input }: { input: Dto['ProductInput'] }) => {
      const nonce = crypto.randomUUID();
      const project = await publicClient('post', '/api/v1/projects', {
        body: { name: input.name }, idempotencyKey: `project-${nonce}`,
      });
      const product = await publicClient('put', '/api/v1/projects/{projectId}/product', {
        params: { projectId: project.id }, body: input,
      });
      const accepted = await publicClient('post', '/api/v1/products/{productId}/product-profile-jobs', {
        params: { productId: product.id }, body: {}, idempotencyKey: `profile-${nonce}`,
      });
      await queryClient.invalidateQueries({ queryKey: productProfileKeys.state(project.id) });
      return { project, product, accepted };
    },
  });
}

export function useUpdateProduct(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, input }: { productId: string; input: Dto['UpdateProductRequest'] }) =>
      publicClient('patch', '/api/v1/products/{productId}', { params: { productId }, body: input }),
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
