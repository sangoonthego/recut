import { randomUUID } from 'node:crypto';
import { effectiveRole } from '../../domain/identity';
import { BootstrapRefused } from '../../domain/bootstrap-refused';
import type { BootstrapSelector, BootstrapUserWriter } from '../ports/bootstrap-user-writer';
import type { AdminAuditRepository } from '../ports/audit-repository';

export class GrantFirstAdmin<Tx = unknown> {
  constructor(private readonly writer: BootstrapUserWriter<Tx>, private readonly audit: Pick<AdminAuditRepository<Tx>, 'append'>) {}

  execute(selector: BootstrapSelector): Promise<string> {
    return this.writer.withGovernanceLock(tx => this.executeInTransaction(tx, selector));
  }

  /** Composable operation for an ALREADY locked governance transaction.
   * The PostgreSQL port binds Tx to the helper's branded AdminGovernanceTx. */
  async executeInTransaction(tx: Tx, selector: BootstrapSelector): Promise<string> {
    const candidates = await this.writer.lockCandidates(tx, selector);
    if (candidates.length !== 1) throw new BootstrapRefused();
    const target = candidates[0];
    if ((target.status ?? 'active') !== 'active') throw new BootstrapRefused();
    if (await this.writer.countActiveAdmins(tx) >= 1) throw new BootstrapRefused();
    const timestamp = new Date();
    await this.writer.grantRole(tx, target.id, timestamp);
    await this.audit.append(tx, { id: randomUUID(), actorId: null, actorKind: 'system', targetUserId: target.id,
      action: 'user.role_changed', before: { role: effectiveRole(target.role) }, after: { role: 'admin' },
      reason: 'Bootstrap grant via grant-first-admin CLI.', requestId: null, createdAt: timestamp });
    return target.id;
  }
}
