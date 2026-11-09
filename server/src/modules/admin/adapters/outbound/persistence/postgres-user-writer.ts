import { and, count, eq, ne, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { users } from '../../../../../shared/database/schema';
import type { AdminUserWriter, UserChange } from '../../../application/ports/user-writer';
import { withAdminGovernanceLock, type AdminGovernanceTx } from './governance-lock';

const fields = { id: users.id, role: users.role, status: users.status };
export class PostgresAdminUserWriter implements AdminUserWriter<AdminGovernanceTx> {
  constructor(private readonly database: RecutDatabase) {}

  withGovernanceLock<T>(action: (tx: AdminGovernanceTx) => Promise<T>): Promise<T> {
    return withAdminGovernanceLock(this.database, action);
  }
  async readActor(tx: AdminGovernanceTx, id: string) {
    const [row] = await tx.select(fields).from(users).where(eq(users.id, id));
    return row ?? null;
  }
  async lockTarget(tx: AdminGovernanceTx, id: string) {
    const [row] = await tx.select(fields).from(users).where(eq(users.id, id)).for('update');
    return row ?? null;
  }
  async countOtherActiveAdmins(tx: AdminGovernanceTx, targetId: string) {
    // D11: same predicate as domain.isActiveAdmin, including NULL status.
    const [row] = await tx.select({ total: count() }).from(users).where(and(ne(users.id, targetId),
      eq(users.role, 'admin'), sql`coalesce(${users.status}, 'active') = 'active'`));
    return row.total;
  }
  async updateUser(tx: AdminGovernanceTx, id: string, change: UserChange, updatedAt: Date): Promise<void> {
    await tx.update(users).set(change.field === 'role' ? { role: change.value, updatedAt }
      : { status: change.value, updatedAt }).where(eq(users.id, id));
  }
}
