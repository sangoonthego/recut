import { and, count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { adminAuditLog } from '../../../../../shared/database/schema';
import type { AdminAuditRepository, AuditEntryRecord, AuditListQuery } from '../../../application/ports/audit-repository';
import type { AdminGovernanceTx } from './governance-lock';

function timestampBoundary(value: string): string {
  const match = /^(.*?)(?:\.(\d+))?Z$/.exec(value);
  if (!match) throw new Error('Invalid audit time bound.');
  const stem = match[1].replace('t', 'T'), fraction = match[2] ?? '';
  let micros = Number(fraction.padEnd(6, '0').slice(0, 6));
  if (/[1-9]/.test(fraction.slice(6))) micros++;
  if (micros === 1000000) {
    return new Date(Date.parse(stem + 'Z') + 1000).toISOString()
      .replace(/^\+0*(\d{5,})-/, '$1-').replace('.000Z', '.000000Z');
  }
  return stem + '.' + String(micros).padStart(6, '0') + 'Z';
}

export class PostgresAdminAuditRepository implements AdminAuditRepository<AdminGovernanceTx> {
  constructor(private readonly database: RecutDatabase) {}

  async append(tx: AdminGovernanceTx, entry: AuditEntryRecord): Promise<void> {
    // The caller owns this transaction and its governance lock; never commit independently.
    await tx.insert(adminAuditLog).values({ id: entry.id, actorUserId: entry.actorId, actorKind: entry.actorKind,
      action: entry.action, targetUserId: entry.targetUserId, before: entry.before, after: entry.after,
      reason: entry.reason, requestId: entry.requestId, createdAt: entry.createdAt });
  }

  async list(query: AuditListQuery) {
    const filters: SQL[] = [];
    if (query.actorId !== undefined) filters.push(eq(adminAuditLog.actorUserId, query.actorId));
    if (query.targetUserId !== undefined) filters.push(eq(adminAuditLog.targetUserId, query.targetUserId));
    if (query.action !== undefined) filters.push(eq(adminAuditLog.action, query.action));
    // Stored timestamps lie on PostgreSQL's microsecond grid. Ceiling BOTH bounds
    // preserves [from,to) membership, unlike timestamptz's nearest rounding.
    if (query.from !== undefined) filters.push(sql`${adminAuditLog.createdAt} >= ${timestampBoundary(query.from)}::timestamptz`);
    if (query.to !== undefined) filters.push(sql`${adminAuditLog.createdAt} < ${timestampBoundary(query.to)}::timestamptz`);
    const condition = and(...filters);
    return this.database.transaction(async tx => {
      const [aggregate] = await tx.select({ total: count() }).from(adminAuditLog).where(condition);
      const rows = await tx.select().from(adminAuditLog).where(condition)
        .orderBy(desc(adminAuditLog.createdAt), desc(adminAuditLog.id))
        .limit(query.pageSize).offset((query.page - 1) * query.pageSize);
      const items: AuditEntryRecord[] = rows.map(row => ({ id: row.id, actorId: row.actorUserId,
        actorKind: row.actorKind as AuditEntryRecord['actorKind'], action: row.action as AuditEntryRecord['action'],
        targetUserId: row.targetUserId, before: row.before, after: row.after, reason: row.reason,
        requestId: row.requestId, createdAt: row.createdAt }));
      return { items, total: aggregate.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }
}
