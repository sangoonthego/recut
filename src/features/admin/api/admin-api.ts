import { publicClient } from '@/api/client';
import type { components } from '../../../../contracts/generated/public';
import { buildStrictQuery, clampPage, clampPageSize } from '../model/admin-rules';
import type {
  AdminAiRunItem,
  AdminAiRunListParams,
  AdminAuditItem,
  AdminAuditListParams,
  AdminJobItem,
  AdminJobListParams,
  AdminOverviewData,
  AdminTimeseriesData,
  AdminUserDetailData,
  AdminUserItem,
  AdminUserListParams,
  AssignableRole,
  MeProfile,
  PaginatedResult,
  StatsRange,
  TimeseriesMetric,
  UserStatus,
} from '../model/admin-types';

function mapMe(dto: components['schemas']['Me']): MeProfile {
  return {
    id: dto.id,
    email: dto.email,
    fullName: dto.fullName,
    avatarUrl: dto.avatarUrl,
    role: dto.role,
    status: dto.status,
  };
}

function mapUserRow(dto: components['schemas']['AdminUserRow']): AdminUserItem {
  return {
    id: dto.id,
    email: dto.email,
    fullName: dto.fullName,
    role: dto.role,
    status: dto.status,
    createdAt: dto.createdAt,
    lastActivityAt: dto.lastActivityAt,
    projectCount: dto.projectCount,
  };
}

function mapUserDetail(dto: components['schemas']['AdminUserDetail']): AdminUserDetailData {
  return {
    ...mapUserRow(dto),
    projectsByStatus: { ...dto.projectsByStatus },
    jobs: { total: dto.jobs.total, failed: dto.jobs.failed },
    aiRuns: { total: dto.aiRuns.total, failed: dto.aiRuns.failed },
  };
}

function mapJobRow(dto: components['schemas']['AdminJobRow']): AdminJobItem {
  return {
    id: dto.id,
    projectId: dto.projectId,
    ownerUserId: dto.ownerUserId,
    jobType: dto.jobType,
    status: dto.status,
    stage: dto.stage,
    attempt: dto.attempt,
    maxAttempts: dto.maxAttempts,
    errorCode: dto.errorCode,
    createdAt: dto.createdAt,
    startedAt: dto.startedAt,
    completedAt: dto.completedAt,
  };
}

function mapAiRunRow(dto: components['schemas']['AdminAiRunRow']): AdminAiRunItem {
  return {
    id: dto.id,
    projectId: dto.projectId,
    jobId: dto.jobId,
    capability: dto.capability,
    provider: dto.provider,
    model: dto.model,
    promptVersion: dto.promptVersion,
    status: dto.status,
    provenance: dto.provenance,
    latencyMs: dto.latencyMs,
    errorCode: dto.errorCode,
    createdAt: dto.createdAt,
    completedAt: dto.completedAt,
  };
}

function mapAuditRow(dto: components['schemas']['AuditEntry']): AdminAuditItem {
  return {
    id: dto.id,
    actorId: dto.actorId,
    actorKind: dto.actorKind,
    action: dto.action,
    targetUserId: dto.targetUserId,
    before: { ...dto.before },
    after: { ...dto.after },
    reason: dto.reason,
    requestId: dto.requestId,
    createdAt: dto.createdAt,
  };
}

export async function getMe(signal?: AbortSignal): Promise<MeProfile> {
  const dto = await publicClient('get', '/api/v1/me', { signal });
  return mapMe(dto);
}

export async function getAdminOverview(range: StatsRange, signal?: AbortSignal): Promise<AdminOverviewData> {
  const dto = await publicClient('get', '/api/v1/admin/stats/overview', {
    query: { range },
    signal,
  });
  return {
    range: dto.range,
    from: dto.from,
    to: dto.to,
    generatedAt: dto.generatedAt,
    users: {
      total: dto.users.total,
      newInRange: dto.users.newInRange,
      disabled: dto.users.disabled,
      activeInRange: dto.users.activeInRange,
      byRole: { ...dto.users.byRole },
    },
    projects: {
      total: dto.projects.total,
      newInRange: dto.projects.newInRange,
      byStatus: { ...dto.projects.byStatus },
    },
    jobs: {
      byType: dto.jobs.byType.map(entry => ({
        jobType: entry.jobType,
        byStatus: { ...entry.byStatus },
        successRate: entry.successRate,
        waitMs: entry.waitMs ? { ...entry.waitMs } : null,
        runMs: entry.runMs ? { ...entry.runMs } : null,
      })),
      queued: dto.jobs.queued,
      running: dto.jobs.running,
      stuck: dto.jobs.stuck,
      topErrorCodes: dto.jobs.topErrorCodes.map(item => ({ ...item })),
      retryRate: dto.jobs.retryRate,
    },
    aiRuns: dto.aiRuns.map(item => ({
      capability: item.capability,
      provider: item.provider,
      model: item.model,
      provenance: item.provenance,
      count: item.count,
      succeeded: item.succeeded,
      failed: item.failed,
      running: item.running,
      unknownStatus: item.unknownStatus,
      failureRate: item.failureRate,
      latencyMs: item.latencyMs ? { ...item.latencyMs } : null,
    })),
  };
}

export async function getAdminTimeseries(
  metric: TimeseriesMetric,
  range: StatsRange,
  signal?: AbortSignal,
): Promise<AdminTimeseriesData> {
  const dto = await publicClient('get', '/api/v1/admin/stats/timeseries', {
    query: { metric, range },
    signal,
  });
  return {
    metric: dto.metric,
    range: dto.range,
    points: dto.points.map(point => ({ date: point.date, value: point.value })),
  };
}

export async function listAdminUsers(
  params: AdminUserListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<AdminUserItem>> {
  const dto = await publicClient('get', '/api/v1/admin/users', {
    query: buildStrictQuery({
      q: params.q,
      role: params.role,
      status: params.status,
      sort: params.sort,
      page: clampPage(params.page),
      pageSize: clampPageSize(params.pageSize),
    }),
    signal,
  });
  return {
    items: dto.items.map(mapUserRow),
    page: dto.page,
    pageSize: dto.pageSize,
    total: dto.total,
  };
}

export async function getAdminUser(userId: string, signal?: AbortSignal): Promise<AdminUserDetailData> {
  const dto = await publicClient('get', '/api/v1/admin/users/{userId}', {
    params: { userId },
    signal,
  });
  return mapUserDetail(dto);
}

export async function updateAdminUserStatus(
  userId: string,
  input: { status: UserStatus; reason: string },
): Promise<AdminUserItem> {
  const dto = await publicClient('patch', '/api/v1/admin/users/{userId}/status', {
    params: { userId },
    body: { status: input.status, reason: input.reason },
  });
  return mapUserRow(dto);
}

export async function updateAdminUserRole(
  userId: string,
  input: { role: AssignableRole; reason: string },
): Promise<AdminUserItem> {
  const dto = await publicClient('patch', '/api/v1/admin/users/{userId}/role', {
    params: { userId },
    body: { role: input.role, reason: input.reason },
  });
  return mapUserRow(dto);
}

export async function listAdminJobs(
  params: AdminJobListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<AdminJobItem>> {
  const dto = await publicClient('get', '/api/v1/admin/jobs', {
    query: buildStrictQuery({
      type: params.type,
      status: params.status,
      userId: params.userId,
      from: params.from,
      to: params.to,
      page: clampPage(params.page),
      pageSize: clampPageSize(params.pageSize),
    }),
    signal,
  });
  return {
    items: dto.items.map(mapJobRow),
    page: dto.page,
    pageSize: dto.pageSize,
    total: dto.total,
  };
}

export async function listAdminAiRuns(
  params: AdminAiRunListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<AdminAiRunItem>> {
  const dto = await publicClient('get', '/api/v1/admin/ai-runs', {
    query: buildStrictQuery({
      capability: params.capability,
      provider: params.provider,
      status: params.status,
      from: params.from,
      to: params.to,
      page: clampPage(params.page),
      pageSize: clampPageSize(params.pageSize),
    }),
    signal,
  });
  return {
    items: dto.items.map(mapAiRunRow),
    page: dto.page,
    pageSize: dto.pageSize,
    total: dto.total,
  };
}

export async function listAdminAuditLog(
  params: AdminAuditListParams,
  signal?: AbortSignal,
): Promise<PaginatedResult<AdminAuditItem>> {
  const dto = await publicClient('get', '/api/v1/admin/audit-log', {
    query: buildStrictQuery({
      actorId: params.actorId,
      targetUserId: params.targetUserId,
      action: params.action,
      from: params.from,
      to: params.to,
      page: clampPage(params.page),
      pageSize: clampPageSize(params.pageSize),
    }),
    signal,
  });
  return {
    items: dto.items.map(mapAuditRow),
    page: dto.page,
    pageSize: dto.pageSize,
    total: dto.total,
  };
}
