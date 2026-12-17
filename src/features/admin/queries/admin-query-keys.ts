import type {
  AdminAiRunListParams,
  AdminAuditListParams,
  AdminJobListParams,
  AdminUserListParams,
  StatsRange,
  TimeseriesMetric,
} from '../model/admin-types';

export const adminQueryKeys = {
  me: ['auth', 'me'] as const,
  root: ['admin'] as const,
  overview: (range: StatsRange) => ['admin', 'overview', range] as const,
  timeseries: (metric: TimeseriesMetric, range: StatsRange) => ['admin', 'timeseries', metric, range] as const,
  users: (params: AdminUserListParams) => ['admin', 'users', params] as const,
  usersRoot: ['admin', 'users'] as const,
  user: (userId: string) => ['admin', 'user', userId] as const,
  jobs: (params: AdminJobListParams) => ['admin', 'jobs', params] as const,
  aiRuns: (params: AdminAiRunListParams) => ['admin', 'ai-runs', params] as const,
  auditLog: (params: AdminAuditListParams) => ['admin', 'audit-log', params] as const,
  auditLogRoot: ['admin', 'audit-log'] as const,
  aiProviders: ['admin', 'ai-providers'] as const,
};
