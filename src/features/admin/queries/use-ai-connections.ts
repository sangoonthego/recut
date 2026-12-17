import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { aiConnectionsApi as api } from '../api/ai-connections-api';
export const managedAiKey=['admin','managed-ai'] as const;
export function useConnections(){return useInfiniteQuery({queryKey:[...managedAiKey,'connections'],initialPageParam:undefined as string|undefined,
  queryFn:({pageParam,signal})=>api.connections(pageParam,signal),getNextPageParam:p=>p.nextCursor??undefined});}
export function useModelSelections(){return useInfiniteQuery({queryKey:[...managedAiKey,'selections'],initialPageParam:undefined as string|undefined,
  queryFn:({pageParam,signal})=>api.selections(pageParam,signal),getNextPageParam:p=>p.nextCursor??undefined});}
export const videoConfigKey = (projectId?: string) => [...managedAiKey, 'config', projectId ?? 'defaults'] as const;
export function useAiConfig(projectId: string | undefined, enabled: boolean) {
  return useQuery({ queryKey: videoConfigKey(projectId), enabled, retry: false,
    queryFn: ({ signal }) => api.config(projectId, signal) });
}

export const designConfigKey = (projectId?: string) => [...managedAiKey, 'design-config', projectId ?? 'defaults'] as const;
export function useDesignConfig(projectId?: string) {
  return useQuery({ queryKey: designConfigKey(projectId), retry: false,
    queryFn: ({ signal }) => api.designConfig(projectId, signal) });
}

export function designCheckQuery(selectionId: string) {
  return {
    queryKey: [...managedAiKey, 'design-checks', selectionId],
    queryFn: ({ signal }: { signal: AbortSignal }) => api.designChecks(selectionId, signal),
    retry: false, staleTime: 60_000,
  };
}
