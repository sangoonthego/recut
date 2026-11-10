export type AuditAction = 'user.status_changed' | 'user.role_changed';
export interface AuditEntryRecord {
  id: string;
  actorId: string | null;
  actorKind: 'user' | 'system';
  action: AuditAction;
  targetUserId: string | null;
  before: unknown;
  after: unknown;
  reason: string;
  requestId: string | null;
  createdAt: Date;
}
export interface AuditListQuery {
  actorId?: string;
  targetUserId?: string;
  action?: AuditAction;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}
export interface AdminAuditRepository<Tx> {
  append(tx: Tx, entry: AuditEntryRecord): Promise<void>;
  list(query: AuditListQuery): Promise<{ items: AuditEntryRecord[]; total: number }>;
}
export type AdminAuditReader = Pick<AdminAuditRepository<unknown>, 'list'>;
