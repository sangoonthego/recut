import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getAdminOverview,
  getAdminTimeseries,
  getAdminUser,
  listAdminAiRuns,
  listAdminAuditLog,
  listAdminJobs,
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '../api/admin-api';
import { listAdminAiProviders } from '../api/ai-providers-api';
import type {
  AdminAiRunListParams,
  AdminAuditListParams,
  AdminJobListParams,
  AdminUserListParams,
  AssignableRole,
  StatsRange,
  TimeseriesMetric,
  UserStatus,
} from '../model/admin-types';
import { adminQueryKeys } from './admin-query-keys';

export function useAdminOverview(range: StatsRange) {
  return useQuery({
    queryKey: adminQueryKeys.overview(range),
    queryFn: ({ signal }) => getAdminOverview(range, signal),
  });
}

export function useAdminTimeseries(metric: TimeseriesMetric, range: StatsRange) {
  return useQuery({
    queryKey: adminQueryKeys.timeseries(metric, range),
    queryFn: ({ signal }) => getAdminTimeseries(metric, range, signal),
  });
}

export function useAdminUsers(params: AdminUserListParams) {
  return useQuery({
    queryKey: adminQueryKeys.users(params),
    queryFn: ({ signal }) => listAdminUsers(params, signal),
  });
}

export function useAdminUserDetail(userId: string) {
  return useQuery({
    queryKey: adminQueryKeys.user(userId),
    queryFn: ({ signal }) => getAdminUser(userId, signal),
    enabled: userId.length > 0,
  });
}

export function useUpdateAdminUserStatus(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { status: UserStatus; reason: string }) => updateAdminUserStatus(userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.user(userId) });
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.usersRoot });
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.auditLogRoot });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    },
  });
}

export function useUpdateAdminUserRole(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { role: AssignableRole; reason: string }) => updateAdminUserRole(userId, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.user(userId) });
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.usersRoot });
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.auditLogRoot });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'overview'] });
    },
  });
}

export function useAdminJobs(params: AdminJobListParams) {
  return useQuery({
    queryKey: adminQueryKeys.jobs(params),
    queryFn: ({ signal }) => listAdminJobs(params, signal),
  });
}

export function useAdminAiRuns(params: AdminAiRunListParams) {
  return useQuery({
    queryKey: adminQueryKeys.aiRuns(params),
    queryFn: ({ signal }) => listAdminAiRuns(params, signal),
  });
}

export function useAdminAuditLog(params: AdminAuditListParams, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: adminQueryKeys.auditLog(params),
    queryFn: ({ signal }) => listAdminAuditLog(params, signal),
    enabled: options.enabled ?? true,
  });
}

export function useAdminAiProviders() {
  return useQuery({
    queryKey: adminQueryKeys.aiProviders,
    queryFn: ({ signal }) => listAdminAiProviders(signal),
  });
}
