export type UserRole = 'marketer' | 'reviewer' | 'admin';
export type AssignableRole = 'marketer' | 'admin';
export type UserStatus = 'active' | 'disabled';
export type AdminUserSort = 'createdAt_desc' | 'createdAt_asc' | 'email_asc' | 'lastActivityAt_desc';
export type StatsRange = '24h' | '7d' | '30d';
export type TimeseriesMetric = 'users_created' | 'projects_created' | 'jobs_created' | 'jobs_failed';
export type AdminJobType = 'PRODUCT_PROFILE' | 'CREATIVE_ANGLE' | 'CONTROL_SCRIPT';
export type AdminJobStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'CANCELLED';
export type AdminAiRunStatus = 'running' | 'succeeded' | 'failed';
export type AiProvenance = 'simulated' | 'real' | 'unknown';
export type AuditActorKind = 'user' | 'system';
export type AuditAction = 'user.status_changed' | 'user.role_changed';
export type AiProviderId = 'xkiro' | 'groq' | 'openai' | 'gemini';
export type AiProviderKeySource = 'db' | 'env' | 'none';
export type AiProviderStep = 'product_profile' | 'creative_angle' | 'control_script';
export type AiProviderHealthState = 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable' | 'not_configured';
export type AiProviderKeyTestOutcome = 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable';

export interface MeProfile {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
  readonly avatarUrl: string | null;
  readonly role: UserRole;
  readonly status: UserStatus;
}

export interface LatencyMeasurement {
  readonly p50: number;
  readonly p95: number;
  readonly sampleCount: number;
}

export interface AdminOverviewData {
  readonly range: StatsRange;
  readonly from: string;
  readonly to: string;
  readonly generatedAt: string;
  readonly users: {
    readonly total: number;
    readonly newInRange: number;
    readonly disabled: number;
    readonly activeInRange: number;
    readonly byRole: Readonly<Record<string, number>>;
  };
  readonly projects: {
    readonly total: number;
    readonly newInRange: number;
    readonly byStatus: Readonly<Record<string, number>>;
  };
  readonly jobs: {
    readonly byType: readonly {
      readonly jobType: AdminJobType;
      readonly byStatus: Readonly<Record<string, number>>;
      readonly successRate: number | null;
      readonly waitMs: LatencyMeasurement | null;
      readonly runMs: LatencyMeasurement | null;
    }[];
    readonly queued: number;
    readonly running: number;
    readonly stuck: number;
    readonly topErrorCodes: readonly { readonly code: string; readonly count: number }[];
    readonly retryRate: number | null;
  };
  readonly aiRuns: readonly {
    readonly capability: string | null;
    readonly provider: string | null;
    readonly model: string | null;
    readonly provenance: AiProvenance;
    readonly count: number;
    readonly succeeded: number;
    readonly failed: number;
    readonly running: number;
    readonly unknownStatus: number;
    readonly failureRate: number | null;
    readonly latencyMs: LatencyMeasurement | null;
  }[];
}

export interface TimeseriesPoint {
  readonly date: string;
  readonly value: number;
}

export interface AdminTimeseriesData {
  readonly metric: TimeseriesMetric;
  readonly range: StatsRange;
  readonly points: readonly TimeseriesPoint[];
}

export interface AdminUserItem {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly createdAt: string;
  readonly lastActivityAt: string | null;
  readonly projectCount: number;
}

export interface AdminUserDetailData extends AdminUserItem {
  readonly projectsByStatus: Readonly<Record<string, number>>;
  readonly jobs: { readonly total: number; readonly failed: number };
  readonly aiRuns: { readonly total: number; readonly failed: number };
}

export interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}

export interface AdminUserListParams {
  readonly q?: string;
  readonly role?: UserRole;
  readonly status?: UserStatus;
  readonly sort?: AdminUserSort;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AdminJobItem {
  readonly id: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly jobType: AdminJobType;
  readonly status: AdminJobStatus;
  readonly stage: string | null;
  readonly attempt: number;
  readonly maxAttempts: number;
  readonly errorCode: string | null;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}

export interface AdminJobListParams {
  readonly type?: AdminJobType;
  readonly status?: AdminJobStatus;
  readonly userId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AdminAiRunItem {
  readonly id: string;
  readonly projectId: string;
  readonly jobId: string | null;
  readonly capability: string | null;
  readonly provider: string | null;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly status: AdminAiRunStatus | null;
  readonly provenance: AiProvenance;
  readonly latencyMs: number | null;
  readonly errorCode: string | null;
  readonly createdAt: string;
  readonly completedAt: string | null;
}

export interface AdminAiRunListParams {
  readonly capability?: string;
  readonly provider?: string;
  readonly status?: AdminAiRunStatus;
  readonly from?: string;
  readonly to?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AdminAuditItem {
  readonly id: string;
  readonly actorId: string | null;
  readonly actorKind: AuditActorKind;
  readonly action: AuditAction;
  readonly targetUserId: string | null;
  readonly before: { readonly role?: UserRole; readonly status?: UserStatus };
  readonly after: { readonly role?: UserRole; readonly status?: UserStatus };
  readonly reason: string;
  readonly requestId: string | null;
  readonly createdAt: string;
}

export interface AdminAuditListParams {
  readonly actorId?: string;
  readonly targetUserId?: string;
  readonly action?: AuditAction;
  readonly from?: string;
  readonly to?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AiProviderHealthData {
  readonly state: AiProviderHealthState;
  readonly lastOkAt: string | null;
  readonly lastErrorAt: string | null;
  readonly lastErrorCategory: AiProviderHealthState | null;
}

export interface AiProviderStatusData {
  readonly provider: AiProviderId;
  readonly label: string;
  readonly configured: boolean;
  readonly source: AiProviderKeySource;
  readonly last4: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
  readonly health: AiProviderHealthData | null;
  readonly usedBy: readonly AiProviderStep[];
}

export interface AiProviderListData {
  readonly storeEnabled: boolean;
  readonly providers: readonly AiProviderStatusData[];
}

export interface AiProviderKeyTestResultData {
  readonly provider: AiProviderId;
  readonly result: AiProviderKeyTestOutcome;
  readonly testedAt: string;
}
