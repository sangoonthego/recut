import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { publicClient } from './client';

export const creativeAngleKeys = {
  state: (projectId: string) => ['creative-angle-state', projectId] as const,
};
export function useCreativeAngleState(projectId: string) {
  return useQuery({
    queryKey: creativeAngleKeys.state(projectId),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/creative-angles', { params: { projectId }, signal }),
    enabled: Boolean(projectId && projectId !== 'demo'),
    refetchInterval: query => ['QUEUED', 'RUNNING'].includes(query.state.data?.job?.state ?? '') ? 500 : false,
  });
}
export function useGenerateCreativeAngles(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    // Caller keeps key for an ambiguous request retry, never automatically retries a mutation.
    mutationFn: (idempotencyKey: string) => publicClient('post', '/api/v1/projects/{projectId}/creative-angles/generate',
      { params: { projectId }, body: {}, idempotencyKey }),
    onSettled: () => client.invalidateQueries({ queryKey: creativeAngleKeys.state(projectId) }),
  });
}
export function useConfirmCreativeAngle(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (angleId: string) => publicClient('post', '/api/v1/creative-angles/{angleId}/confirm', { params: { angleId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: creativeAngleKeys.state(projectId) }),
  });
}
export function useCreativeAngleJobAction(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, action }: { jobId: string; action: 'retry' | 'cancel' }) =>
      action === 'retry' ? publicClient('post', '/api/v1/jobs/{jobId}/retry', { params: { jobId } })
        : publicClient('post', '/api/v1/jobs/{jobId}/cancel', { params: { jobId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: creativeAngleKeys.state(projectId) }),
  });
}
