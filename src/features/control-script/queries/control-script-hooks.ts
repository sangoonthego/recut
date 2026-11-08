import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { components } from '../../../../contracts/generated/public';
import { publicClient } from '@/api/client';
import { useRef } from 'react';

type Dto = components['schemas'];

export const controlScriptKeys = {
  state: (projectId: string) => ['control-script-state', projectId] as const,
};

export function useControlScriptState(projectId: string | undefined, expectedJobId?: string | null) {
  const recovery = useRef({ key: '', started: Date.now() });
  const key = `${projectId}/${expectedJobId}`;
  if (recovery.current.key !== key) recovery.current = { key, started: Date.now() };
  return useQuery({
    queryKey: controlScriptKeys.state(projectId ?? 'missing'),
    queryFn: ({ signal }) => publicClient('get', '/api/v1/projects/{projectId}/control-script', {
      params: { projectId: projectId! }, signal,
    }),
    enabled: Boolean(projectId && projectId !== 'demo' && projectId !== 'new'),
    refetchInterval(query) {
      const state = query.state.data;
      if (!state) return false;
      if (['QUEUED', 'RUNNING'].includes(state.job?.state ?? '')) return 500;
      if (Date.now() - recovery.current.started < 15_000 && state.job?.state === 'SUCCEEDED'
        && state.job.result?.kind === 'CONTROL_SCRIPT' && state.script?.jobId !== state.job.id) return 500;
      if (Date.now() - recovery.current.started < 15_000 && expectedJobId
        && (state.job?.id !== expectedJobId || state.job.state === 'SUCCEEDED'
          && state.script?.jobId !== expectedJobId)) return 500;
      return false;
    },
  });
}

export function useControlScriptVersion(projectId: string, scriptId: string | undefined) {
  return useQuery({
    queryKey: ['control-script-version', projectId, scriptId ?? 'missing'],
    queryFn: ({ signal }) => publicClient('get', '/api/v1/control-scripts/{scriptId}', {
      params: { scriptId: scriptId! }, signal,
    }),
    enabled: Boolean(projectId && scriptId),
    retry: false,
  });
}

export function useGenerateControlScript(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (key: string) => publicClient('post', '/api/v1/projects/{projectId}/control-scripts/generate', {
      params: { projectId }, body: {}, idempotencyKey: key,
    }),
    onSettled: () => client.invalidateQueries({ queryKey: controlScriptKeys.state(projectId) }),
  });
}

export function useSaveControlScript(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ scriptId, body }: { scriptId: string; body: Dto['UpdateControlScriptRequest'] }) =>
      publicClient('put', '/api/v1/control-scripts/{scriptId}', { params: { scriptId }, body }),
    onSettled: () => client.invalidateQueries({ queryKey: controlScriptKeys.state(projectId) }),
  });
}

export function useConfirmControlScript(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ scriptId, expectedRevision }: { scriptId: string; expectedRevision: number }) =>
      publicClient('post', '/api/v1/control-scripts/{scriptId}/confirm', {
        params: { scriptId }, body: { expectedRevision },
      }),
    onSettled: () => client.invalidateQueries({ queryKey: controlScriptKeys.state(projectId) }),
  });
}

export function useScriptJobAction(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ jobId, action }: { jobId: string; action: 'retry' | 'cancel' }) =>
      action === 'retry' ? publicClient('post', '/api/v1/jobs/{jobId}/retry', { params: { jobId } })
        : publicClient('post', '/api/v1/jobs/{jobId}/cancel', { params: { jobId } }),
    onSettled: () => client.invalidateQueries({ queryKey: controlScriptKeys.state(projectId) }),
  });
}
