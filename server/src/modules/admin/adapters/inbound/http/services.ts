import type { AdminServices } from './routes';
import type { AdminAuditService } from '../../../application/use-cases/list-audit-log';
import type { AdminUsersService } from '../../../application/use-cases/read-users';
import type { ChangeUserStatus, ChangeUserRole } from '../../../application/use-cases/change-user';
import type { AdminStatsService } from '../../../application/use-cases/read-timeseries';
import type { GetOverview } from '../../../application/use-cases/get-overview';
import type { AdminJobsService, AdminAiRunsService } from '../../../application/use-cases/list-ops';

/** Assembled optional capabilities; guard extension stays the BE-02 boundary. */
export interface AdminFeatureServices extends AdminServices {
  audit?: Pick<AdminAuditService, 'list'>;
  users?: Pick<AdminUsersService, 'list' | 'get'>;
  userWrites?: { status: Pick<ChangeUserStatus, 'execute'>; role: Pick<ChangeUserRole, 'execute'> };
  stats?: Pick<AdminStatsService, 'timeseries'>;
  overview?: Pick<GetOverview, 'execute'>;
  jobs?: Pick<AdminJobsService, 'list'>;
  aiRuns?: Pick<AdminAiRunsService, 'list'>;
}
