import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { publicClient } from '@/api/client';
import { useRef } from 'react';
import { angleBatchCurrent } from '../api/angle-readiness';

export const creativeAngleKeys = {
  state: (projectId: string) => ['creative-angle-state', projectId] as const,
};
export function useCreativeAngleState(projectId: string, expectedJob?: string | null) {
  const recovery = useRef({ key: '', started: Date.now() });
  const key = `${projectId}/${expectedJob}`;
  if (recovery.current.key !== key) recovery.current = { key, started: Date.now() };
  return useQuery({
    queryKey: creativeAngleKeys.state(projectId),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/creative-angles', { params: { projectId }, signal }),
    enabled: Boolean(projectId && projectId !== 'demo'),
    refetchInterval: query => {
      const data = query.state.data;
      if (['QUEUED', 'RUNNING'].includes(data?.job?.state ?? '')) return 500;
      return Date.now() - recovery.current.started < 15_000 && data
        && (expectedJob && data.job?.id !== expectedJob
          || data.job?.state === 'SUCCEEDED' && data.contextCurrent && !angleBatchCurrent(data, projectId)) ? 500 : false;
    },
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
