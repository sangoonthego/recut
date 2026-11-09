import { and, count, eq, sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { users } from '../../../../../shared/database/schema';
import type { BootstrapSelector, BootstrapUserWriter } from '../../../application/ports/bootstrap-user-writer';
import { withAdminGovernanceLock, type AdminGovernanceTx } from './governance-lock';

export class PostgresBootstrapUserWriter implements BootstrapUserWriter<AdminGovernanceTx> {
  constructor(private readonly database: RecutDatabase) {}

  withGovernanceLock<T>(action: (tx: AdminGovernanceTx) => Promise<T>): Promise<T> {
    return withAdminGovernanceLock(this.database, action);
  }
  lockCandidates(tx: AdminGovernanceTx, selector: BootstrapSelector) {
    const condition = selector.id !== undefined ? eq(users.id, selector.id)
      : sql`lower(${users.email}) = lower(${selector.email})`;
    // Two matches are enough to prove ambiguity. Lock in id order and never pick
    // the first matching identity when case-distinct stored emails both match.
    return tx.select({ id: users.id, role: users.role, status: users.status }).from(users).where(condition)
      .orderBy(users.id).limit(2).for('update');
  }
  async countActiveAdmins(tx: AdminGovernanceTx) {
    const [row] = await tx.select({ total: count() }).from(users).where(and(eq(users.role, 'admin'),
      sql`coalesce(${users.status}, 'active') = 'active'`));
    return row.total;
  }
  async grantRole(tx: AdminGovernanceTx, id: string, updatedAt: Date): Promise<void> {
    await tx.update(users).set({ role: 'admin', updatedAt }).where(eq(users.id, id));
  }
}
