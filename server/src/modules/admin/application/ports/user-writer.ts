import type { AdminUserRecord } from '../../domain/user-read-model';

export interface WriteUser { id: string; role: string | null; status: string | null }
export type UserChange = { field: 'role'; value: 'marketer' | 'admin' } | { field: 'status'; value: 'active' | 'disabled' };
export interface UserWriteCommand<Value extends string> {
  actorId: string;
  targetUserId: string;
  value: Value;
  reason: string;
  requestId: string;
}
export interface AdminUserWriter<Tx> {
  /** The callback receives a transaction only AFTER the shared governance lock. */
  withGovernanceLock<T>(action: (tx: Tx) => Promise<T>): Promise<T>;
  readActor(tx: Tx, id: string): Promise<WriteUser | null>;
  lockTarget(tx: Tx, id: string): Promise<WriteUser | null>;
  countOtherActiveAdmins(tx: Tx, targetId: string): Promise<number>;
  updateUser(tx: Tx, id: string, change: UserChange, updatedAt: Date): Promise<void>;
}
export interface ChangedUserReader { get(id: string): Promise<AdminUserRecord | null> }
