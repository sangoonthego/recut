import type { DatabaseConfig } from '../../infrastructure/database/config';
import { createDatabaseContext, type DatabasePoolErrorHandler } from '../../infrastructure/database/client';
import { GrantFirstAdmin } from './application/use-cases/grant-first-admin';
import { PostgresBootstrapUserWriter } from './adapters/outbound/persistence/postgres-bootstrap-user-writer';
import { PostgresAdminAuditRepository } from './adapters/outbound/persistence/postgres-audit-repository';

/** Explicit module composition for the standalone CLI; importing the public
 * surface never connects. Pool ownership is returned to the caller for cleanup. */
export async function createAdminBootstrapRuntime(config: DatabaseConfig, onPoolError: DatabasePoolErrorHandler) {
  const context = createDatabaseContext(config, onPoolError);
  try {
    return { grant: new GrantFirstAdmin(new PostgresBootstrapUserWriter(context.db), new PostgresAdminAuditRepository(context.db)), close: () => context.close() };
  } catch (error) { await context.close(); throw error; }
}

export { effectiveRole, isActiveAdmin } from './domain/identity';
export type { AdminIdentity } from './domain/identity';
export { AdminIdentityService } from './application/identity-service';
export { registerAdminRoutes } from './adapters/inbound/http/routes';
export type { AdminServices } from './adapters/inbound/http/routes';
export { AdminAuditService } from './application/use-cases/list-audit-log';
export type { AdminAuditRepository, AdminAuditReader, AuditEntryRecord, AuditListQuery, AuditAction } from './application/ports/audit-repository';
export { PostgresAdminAuditRepository } from './adapters/outbound/persistence/postgres-audit-repository';
export { withAdminGovernanceLock, ADMIN_GOVERNANCE_LOCK } from './adapters/outbound/persistence/governance-lock';
export type { AdminGovernanceTx } from './adapters/outbound/persistence/governance-lock';
export { registerAdminAuditRoutes } from './adapters/inbound/http/audit-routes';
export type { AdminAuditServices } from './adapters/inbound/http/audit-routes';
export { AdminUsersService } from './application/use-cases/read-users';
export { PostgresAdminUserReader } from './adapters/outbound/persistence/postgres-user-reader';
export { registerAdminUsersRoutes } from './adapters/inbound/http/users-routes';
export type { AdminFeatureServices } from './adapters/inbound/http/services';
export type { AdminUserReader, UserListQuery, AdminUserRecord, AdminUserDetailRecord } from './application/ports/user-reader';
export { ChangeUserStatus, ChangeUserRole } from './application/use-cases/change-user';
export { PostgresAdminUserWriter } from './adapters/outbound/persistence/postgres-user-writer';
export { registerAdminUsersWriteRoutes } from './adapters/inbound/http/users-write-routes';
export type { AdminUserWriter, UserWriteCommand, UserChange, WriteUser } from './application/ports/user-writer';
export { AdminUserChangeError } from './domain/user-change-error';
export { GrantFirstAdmin } from './application/use-cases/grant-first-admin';
export { PostgresBootstrapUserWriter } from './adapters/outbound/persistence/postgres-bootstrap-user-writer';
export type { BootstrapSelector, BootstrapUserWriter } from './application/ports/bootstrap-user-writer';
export { statisticsPeriod } from './domain/statistics';
export type { StatsRange, StatsMetric, StatsPeriod, StatsClock } from './domain/statistics';
export type { AdminStatsReader, UserStats, ProjectStats, CoreStats, StatsPoint } from './application/ports/stats-reader';
export { AdminStatsService } from './application/use-cases/read-timeseries';
export { PostgresAdminStatsReader } from './adapters/outbound/persistence/postgres-stats-reader';
export { registerAdminStatsRoutes } from './adapters/inbound/http/stats-routes';
export { JOB_STUCK_AFTER_MS, jobStuckCutoff } from './domain/job-statistics';
export type { JobMeasurement, JobTypeStats, JobsStats } from './application/ports/stats-reader';
export type { AiRunStats, OverviewQueries, AdminOverviewReader } from './application/ports/stats-reader';
export { GetOverview } from './application/use-cases/get-overview';
export { registerAdminOverviewRoutes } from './adapters/inbound/http/overview-routes';
export type { JobListQuery, AiRunListQuery, AdminJobRecord, AdminAiRunRecord, AdminJobReader, AdminAiRunReader } from './application/ports/ops-reader';
export { AdminJobsService, AdminAiRunsService } from './application/use-cases/list-ops';
export { PostgresAdminOpsReader } from './adapters/outbound/persistence/postgres-ops-reader';
export { registerAdminJobsRoutes, registerAdminAiRunsRoutes } from './adapters/inbound/http/ops-routes';
