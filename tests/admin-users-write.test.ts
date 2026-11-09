import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FastifyServerOptions } from 'fastify';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { AdminUserWriter, WriteUser, UserChange } from '../server/src/modules/admin/application/ports/user-writer';
import type { AuditEntryRecord } from '../server/src/modules/admin/application/ports/audit-repository';

const actorId = '00000000-0000-4000-8000-000000000001', targetId = '00000000-0000-4000-8000-000000000002';
const reason = 'Private fixture reason';
const command = { actorId, targetUserId: targetId, value: 'disabled' as const, reason, requestId: 'fixture-request' };
const row = { id: targetId, email: 'private@example.test', fullName: 'Private Name', role: 'marketer' as const, status: 'disabled' as const,
  createdAt: new Date('2026-01-01Z'), lastActivityAt: null, projectCount: 0 };
function fake(options: { actor?: WriteUser | null; target?: WriteUser | null; count?: number } = {}) {
  const events: string[] = [], audits: AuditEntryRecord[] = [], changes: UserChange[] = [];
  const tx = { locked: true };
  let committed = false;
  const writer: AdminUserWriter<typeof tx> = {
    withGovernanceLock: async action => { events.push('begin', 'lock'); const result = await action(tx); committed = true; events.push('commit'); return result; },
    readActor: async (_tx, id) => { assert.equal(_tx, tx); assert.equal(id, actorId); events.push('actor');
      return options.actor === undefined ? { id: actorId, role: 'admin', status: 'active' } : options.actor; },
    lockTarget: async (_tx, id) => { assert.equal(_tx, tx); events.push('target');
      return options.target === undefined ? { id, role: null, status: null } : options.target; },
    countOtherActiveAdmins: async (_tx, id) => { assert.equal(_tx, tx); assert.equal(id, options.target?.id ?? targetId); events.push('count'); return options.count ?? 1; },
    updateUser: async (_tx, id, change, timestamp) => { assert.equal(_tx, tx); assert.equal(id, options.target?.id ?? targetId); assert.ok(timestamp instanceof Date); events.push('update'); changes.push(change); },
  };
  const audit = { append: async (_tx: typeof tx, entry: AuditEntryRecord) => { assert.equal(_tx, tx); events.push('audit'); audits.push(entry); } };
  const reader = { get: async (id: string) => { assert.equal(committed, true, 'response read must happen AFTER commit'); assert.equal(id, targetId); events.push('read-after-commit'); return row; } };
  function feature() {
    assert.equal(typeof admin.ChangeUserStatus, 'function', 'Missing ChangeUserStatus');
    assert.equal(typeof admin.ChangeUserRole, 'function', 'Missing ChangeUserRole');
    return { status: new admin.ChangeUserStatus(writer, audit, reader), role: new admin.ChangeUserRole(writer, audit, reader) };
  }
  return { feature, events, audits, changes };
}
function http(logger: FastifyServerOptions['logger'] = false, failure?: Error) {
  const calls: unknown[] = [];
  const service = { execute: async (input: unknown) => { calls.push(input); if (failure) throw failure; return row; } };
  const services = { productProfile: {}, admin: { identity: new admin.AdminIdentityService(), userWrites: { status: service, role: service } } } as unknown as FastifyAppServices;
  const app = buildFastifyApp(services, { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: actorId } }) },
    userRepository: { findOrProvisionUser: async () => ({ id: actorId, role: 'admin', status: 'active' }) } }, logger);
  return { app, calls };
}
const headers = { authorization: 'Bearer fixture', 'x-request-id': 'fixture-request' };
test('ADM-T43/T50/T64: use-case lock→fresh actor→target→count→update→audit→commit→response reader; effective audit values', async () => {
  for (const kind of ['status', 'role'] as const) {
    const f = fake(); const input = { ...command, value: kind === 'status' ? 'disabled' : 'admin' };
    const result = await f.feature()[kind].execute(input as never);
    assert.deepEqual(result, row);
    assert.deepEqual(f.events, ['begin', 'lock', 'actor', 'target', 'count', 'update', 'audit', 'commit', 'read-after-commit']);
    assert.deepEqual(f.changes, [{ field: kind, value: input.value }]); assert.equal(f.audits.length, 1);
    const entry = f.audits[0]; assert.deepEqual(entry.before, { [kind]: kind === 'status' ? 'active' : 'marketer' });
    assert.deepEqual(entry.after, { [kind]: input.value }); assert.equal(entry.actorId, actorId); assert.equal(entry.actorKind, 'user');
    assert.equal(entry.targetUserId, targetId); assert.equal(entry.requestId, command.requestId); assert.equal(entry.reason, reason);
    assert.equal(entry.action, 'user.' + kind + '_changed'); assert.ok(entry.createdAt instanceof Date);
    validateContract('AuditEntry', { ...entry, createdAt: entry.createdAt.toISOString() });
  }
});
test('ADM-T45/T47/T53/T55/T59/T64: precedence actor401/403→404→self409→effective unchanged409→last admin409', async () => {
  const cases = [
    { actor: null, target: null, code: 'UNAUTHORIZED', status: 401, events: ['begin', 'lock', 'actor'] },
    { actor: { id: actorId, role: 'admin', status: 'disabled' }, target: null, code: 'UNAUTHORIZED', status: 401, events: ['begin', 'lock', 'actor'] },
    { actor: { id: actorId, role: 'marketer', status: 'active' }, target: null, code: 'FORBIDDEN', status: 403, events: ['begin', 'lock', 'actor'] },
    { target: null, code: 'NOT_FOUND', status: 404, events: ['begin', 'lock', 'actor', 'target'] },
  ];
  for (const kind of ['status', 'role'] as const) {
    for (const c of cases) {
      const f = fake(c); await assert.rejects(f.feature()[kind].execute({ ...command, value: kind === 'status' ? 'disabled' : 'admin' } as never),
        (err: unknown) => err instanceof admin.AdminUserChangeError && err.status === c.status && err.code === c.code);
      assert.deepEqual(f.events, c.events); assert.deepEqual(f.changes, []); assert.deepEqual(f.audits, []);
    }
    const self = fake({ target: { id: actorId, role: 'admin', status: 'active' } });
    await assert.rejects(self.feature()[kind].execute({ ...command, targetUserId: actorId, value: kind === 'status' ? 'active' : 'admin' } as never),
      (err: unknown) => err instanceof admin.AdminUserChangeError && err.code === 'SELF_MODIFICATION_FORBIDDEN');
    assert.deepEqual(self.changes, []); assert.deepEqual(self.audits, []); assert.ok(!self.events.includes('count'));
    for (const nullable of [true, false]) {
      const target = { id: targetId, role: nullable ? null : 'marketer', status: nullable ? null : 'disabled' };
      const f = fake({ target });
      await assert.rejects(f.feature()[kind].execute({ ...command, value: kind === 'status' ? nullable ? 'active' : 'disabled' : 'marketer' } as never),
        (err: unknown) => err instanceof admin.AdminUserChangeError && err.code === (kind === 'status' ? 'STATUS_UNCHANGED' : 'ROLE_UNCHANGED'));
      assert.deepEqual(f.changes, []); assert.deepEqual(f.audits, []); assert.ok(!f.events.includes('count'));
    }
    const last = fake({ count: 0, target: { id: targetId, role: 'admin', status: null } });
    await assert.rejects(last.feature()[kind].execute({ ...command, value: kind === 'status' ? 'disabled' : 'marketer' } as never),
      (err: unknown) => err instanceof admin.AdminUserChangeError && err.status === 409 && err.code === 'LAST_ADMIN_PROTECTED');
    assert.deepEqual(last.changes, []); assert.deepEqual(last.audits, []);
  }
});
test('ADM-T48/T54: boundary validates closed bodies, UUID and reason before any writer call', async t => {
  const f = http(); t.after(() => f.app.close());
  for (const kind of ['status', 'role']) {
    const value = kind === 'status' ? 'disabled' : 'admin';
    for (const payload of [{ [kind]: value }, { [kind]: value, reason: 'x'.repeat(9) }, { [kind]: value, reason: 'x'.repeat(501) },
      { [kind]: value, reason, actorId }, { [kind]: 'reviewer', reason }, { [kind]: 'unknown', reason }, null, [],
      { [kind]: value, reason: 20 }, { [kind]: value, reason: reason + '\u0000' }]) {
      const response = await f.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${targetId}/${kind}`,
        headers: { ...headers, 'content-type': 'application/json' }, payload: JSON.stringify(payload) });
      assert.equal(response.statusCode, 422); assert.equal(response.json().code, 'VALIDATION_ERROR'); assert.deepEqual(response.json().details, {});
    }
    const invalid = await f.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/not-uuid/${kind}`, headers, payload: { [kind]: value, reason } });
    assert.equal(invalid.statusCode, 422);
  }
  assert.equal(f.calls.length, 0);
});
test('ADM-T43/T50: HTTP takes actor from request and maps only AdminUserRow after service completes', async t => {
  const f = http(); t.after(() => f.app.close());
  for (const [kind, value] of [['status', 'disabled'], ['role', 'admin']] as const) {
    for (const length of [10, 500]) {
      const response = await f.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${targetId}/${kind}`, headers, payload: { [kind]: value, reason: 'x'.repeat(length) } });
      assert.equal(response.statusCode, 200); validateContract('AdminUserRow', response.json());
      assert.deepEqual(response.json(), { ...row, createdAt: row.createdAt.toISOString() });
      assert.deepEqual(f.calls.at(-1), { actorId, targetUserId: targetId, value, reason: 'x'.repeat(length), requestId: command.requestId });
    }
  }
});
test('ADM-T64/D8: private reason, identity and token never enter failure logs or public error', async t => {
  const logs: string[] = [];
  const f = http({ stream: { write: (line: string) => { logs.push(line); } } }, new Error(reason + ' private@example.test Private Name'));
  t.after(() => f.app.close());
  const response = await f.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${targetId}/role`, headers, payload: { role: 'admin', reason } });
  assert.equal(response.statusCode, 500); assert.deepEqual(response.json().details, {});
  const text = logs.join('') + response.body;
  for (const secret of [reason, row.email, row.fullName, 'Bearer fixture']) assert.ok(!text.includes(secret));
});
