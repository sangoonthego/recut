export type UserRole = 'marketer' | 'reviewer' | 'admin';
export type UserStatus = 'active' | 'disabled';
export type UserSort = 'createdAt_desc' | 'createdAt_asc' | 'email_asc' | 'lastActivityAt_desc';
export interface UserListQuery {
  q?: string;
  role?: UserRole;
  status?: UserStatus;
  sort?: UserSort;
  page: number;
  pageSize: number;
}
export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
  lastActivityAt: Date | null;
  projectCount: number;
}
export interface AdminUserDetailRecord extends AdminUserRecord {
  projectsByStatus: Record<string, number>;
  jobs: { total: number; failed: number };
  aiRuns: { total: number; failed: number };
}
export const userSorts: readonly UserSort[] = ['createdAt_desc', 'createdAt_asc', 'email_asc', 'lastActivityAt_desc'];

/** Defend direct reader callers as well as HTTP. No user input appears in errors. */
export function validateUserListQuery(query: UserListQuery): void {
  if (!Number.isSafeInteger(query.page) || query.page < 1 || !Number.isSafeInteger(query.pageSize)
    || query.pageSize < 1 || query.pageSize > 100 || !Number.isSafeInteger((query.page - 1) * query.pageSize)
    || (query.sort !== undefined && !userSorts.includes(query.sort))
    || (query.q !== undefined && (typeof query.q !== 'string' || query.q.length > 256 || query.q.includes('\u0000')))
    || (query.role !== undefined && !['marketer', 'reviewer', 'admin'].includes(query.role))
    || (query.status !== undefined && !['active', 'disabled'].includes(query.status))) {
    throw new RangeError('Invalid user list query.');
  }
}
