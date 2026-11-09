import type { AdminUserRecord, AdminUserDetailRecord, UserListQuery } from '../../domain/user-read-model';
export type { AdminUserRecord, AdminUserDetailRecord, UserListQuery } from '../../domain/user-read-model';

export interface AdminUserReader {
  list(query: UserListQuery): Promise<{ items: AdminUserRecord[]; total: number }>;
  get(userId: string): Promise<AdminUserDetailRecord | null>;
}
