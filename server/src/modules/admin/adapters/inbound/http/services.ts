import type { AdminServices } from './routes';
import type { AdminAuditService } from '../../../application/use-cases/list-audit-log';
import type { AdminUsersService } from '../../../application/use-cases/read-users';
import type { ChangeUserStatus, ChangeUserRole } from '../../../application/use-cases/change-user';

/** Assembled optional capabilities; guard extension stays the BE-02 boundary. */
export interface AdminFeatureServices extends AdminServices {
  audit?: Pick<AdminAuditService, 'list'>;
  users?: Pick<AdminUsersService, 'list' | 'get'>;
  userWrites?: { status: Pick<ChangeUserStatus, 'execute'>; role: Pick<ChangeUserRole, 'execute'> };
}
