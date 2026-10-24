import { useQuery } from '@tanstack/react-query';
import { publicClient, PublicApiError } from '@/api/client';
import { useProductProfileState } from './product-profile-hooks';

/** A missing Product is input only when the project itself is an owned resource. */
export function useProductRoute(projectId: string) {
  const real = projectId !== 'demo' && projectId !== 'new';
  const state = useProductProfileState(real ? projectId : undefined);
  const missing = state.error instanceof PublicApiError && state.error.status === 404 && state.error.code === 'NOT_FOUND';
  const project = useQuery({
    queryKey: ['project', projectId],
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}', { params: { projectId }, signal }),
    enabled: real && missing,
    retry: false,
  });
  return { input: !real || missing && project.data?.id === projectId && !project.isError,
    pending: real && (state.isPending || missing && project.isPending), state };
}
