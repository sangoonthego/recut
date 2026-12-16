import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { aiConnectionsApi as api } from '../api/ai-connections-api';
export const managedAiKey=['admin','managed-ai'] as const;
export function useConnections(){return useInfiniteQuery({queryKey:[...managedAiKey,'connections'],initialPageParam:undefined as string|undefined,
  queryFn:({pageParam,signal})=>api.connections(pageParam,signal),getNextPageParam:p=>p.nextCursor??undefined});}
export function useModelSelections(){return useInfiniteQuery({queryKey:[...managedAiKey,'selections'],initialPageParam:undefined as string|undefined,
  queryFn:({pageParam,signal})=>api.selections(pageParam,signal),getNextPageParam:p=>p.nextCursor??undefined});}
export function useAiProjects(q:string,enabled=true){return useInfiniteQuery({queryKey:[...managedAiKey,'projects',q],enabled,initialPageParam:undefined as string|undefined,
  queryFn:({pageParam,signal})=>api.projects(q,pageParam,signal),getNextPageParam:p=>p.nextCursor??undefined});}
export function useAiConfig(projectId:string){return useQuery({queryKey:[...managedAiKey,'config',projectId],enabled:!!projectId,
  queryFn:({signal})=>api.config(projectId,signal)});}
