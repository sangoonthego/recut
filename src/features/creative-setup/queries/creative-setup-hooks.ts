import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '../../../../contracts/generated/public';
import { publicClient } from '@/api/client';

type Dto = components['schemas'];

export const creativeSetupKeys = {
  state: (projectId: string) => ['creative-setup-state', projectId] as const,
};

export function useCreativeSetupState(projectId: string | undefined) {
  return useQuery({
    queryKey: creativeSetupKeys.state(projectId ?? 'missing'),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/creative-setup', {
      params: { projectId: projectId! },
      signal,
    }),
    enabled: Boolean(projectId && projectId !== 'demo'),
  });
}

export function useSaveCreativeSetup(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Dto['CreativeSetupInput']) =>
      publicClient('put', '/api/v1/projects/{projectId}/creative-setup', {
        params: { projectId },
        body: input,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: creativeSetupKeys.state(projectId) }),
  });
}

export function useConfirmCreativeSetup(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (setupId: string) =>
      publicClient('post', '/api/v1/creative-setups/{setupId}/confirm', {
        params: { setupId },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: creativeSetupKeys.state(projectId) }),
  });
}
