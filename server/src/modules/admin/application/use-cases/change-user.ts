import { randomUUID } from 'node:crypto';
import { AdminUserChangeError } from '../../domain/user-change-error';
import { effectiveRole, isActiveAdmin } from '../../domain/identity';
import type { AdminUserWriter, ChangedUserReader, UserChange, UserWriteCommand } from '../ports/user-writer';
import type { AdminAuditRepository } from '../ports/audit-repository';

class ChangeUser<Tx, Value extends string> {
  constructor(private readonly writer: AdminUserWriter<Tx>,
    private readonly audit: Pick<AdminAuditRepository<Tx>, 'append'>,
    private readonly reader: ChangedUserReader, private readonly field: 'status' | 'role') {}

  async execute(command: UserWriteCommand<Value>) {
    await this.writer.withGovernanceLock(tx => this.executeInTransaction(tx, command));
    // Do not hold the governance lock while computing the response aggregates.
    const row = await this.reader.get(command.targetUserId);
    if (!row) throw new AdminUserChangeError(404, 'NOT_FOUND', 'User not found.');
    return { id: row.id, email: row.email, fullName: row.fullName, role: row.role, status: row.status,
      createdAt: row.createdAt, lastActivityAt: row.lastActivityAt, projectCount: row.projectCount };
  }

  /** For composition within an ALREADY locked governance transaction. The
   * PostgreSQL port binds Tx to AdminGovernanceTx, never an unlocked transaction. */
  async executeInTransaction(tx: Tx, command: UserWriteCommand<Value>): Promise<void> {
    // This MUST be a new statement after the awaited advisory lock. READ COMMITTED
    // gives the actor recheck a fresh snapshot after any previous holder commits.
    const actor = await this.writer.readActor(tx, command.actorId);
    if (!actor || actor.status === 'disabled') throw new AdminUserChangeError(401, 'UNAUTHORIZED', 'Authentication required.');
    if (!isActiveAdmin(actor)) throw new AdminUserChangeError(403, 'FORBIDDEN', 'Access denied.');
    const target = await this.writer.lockTarget(tx, command.targetUserId);
    if (!target) throw new AdminUserChangeError(404, 'NOT_FOUND', 'User not found.');
    if (actor.id === target.id) throw new AdminUserChangeError(409, 'SELF_MODIFICATION_FORBIDDEN', 'Self modification is not allowed.');
    const before = this.field === 'role' ? effectiveRole(target.role) : target.status ?? 'active';
    if (before === command.value) throw new AdminUserChangeError(409, this.field === 'role' ? 'ROLE_UNCHANGED' : 'STATUS_UNCHANGED', 'Value is unchanged.');
    const remaining = await this.writer.countOtherActiveAdmins(tx, target.id);
    if (remaining + (isActiveAdmin({ ...target, [this.field]: command.value }) ? 1 : 0) < 1) {
      throw new AdminUserChangeError(409, 'LAST_ADMIN_PROTECTED', 'An active administrator is required.');
    }
    const timestamp = new Date();
    const change = { field: this.field, value: command.value } as UserChange;
    await this.writer.updateUser(tx, target.id, change, timestamp);
    await this.audit.append(tx, { id: randomUUID(), actorId: actor.id, actorKind: 'user', targetUserId: target.id,
      action: this.field === 'role' ? 'user.role_changed' : 'user.status_changed',
      before: { [this.field]: before }, after: { [this.field]: command.value },
      reason: command.reason, requestId: command.requestId, createdAt: timestamp });
  }
}
export class ChangeUserStatus<Tx = unknown> extends ChangeUser<Tx, 'active' | 'disabled'> {
  constructor(writer: AdminUserWriter<Tx>, audit: Pick<AdminAuditRepository<Tx>, 'append'>, reader: ChangedUserReader) {
    super(writer, audit, reader, 'status');
  }
}
export class ChangeUserRole<Tx = unknown> extends ChangeUser<Tx, 'marketer' | 'admin'> {
  constructor(writer: AdminUserWriter<Tx>, audit: Pick<AdminAuditRepository<Tx>, 'append'>, reader: ChangedUserReader) {
    super(writer, audit, reader, 'role');
  }
}
