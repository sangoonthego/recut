import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { BootstrapUserWriter, BootstrapSelector } from '../server/src/modules/admin/application/ports/bootstrap-user-writer';
import type { WriteUser } from '../server/src/modules/admin/application/ports/user-writer';
import type { AuditEntryRecord } from '../server/src/modules/admin/application/ports/audit-repository';

const targetId = '00000000-0000-4000-8000-000000000001';
const email = 'private-target@example.test';
const fakeUrl = 'postgresql://fixture:private-password@private-host/private-database';
const cliUrl = new URL('../server/src/modules/admin/adapters/inbound/cli/grant-first-admin.ts', import.meta.url);
async function cli() {
  assert.ok(existsSync(cliUrl), 'Missing grant-first-admin CLI entry');
  return import(cliUrl.href) as Promise<typeof import('../server/src/modules/admin/adapters/inbound/cli/grant-first-admin')>;
}
function fake(targets: WriteUser[] = [{ id: targetId, role: null, status: null }], count = 0) {
  const events: string[] = [], entries: AuditEntryRecord[] = [], grants: string[] = [];
  const tx = { locked: true };
  const writer: BootstrapUserWriter<typeof tx> = {
    withGovernanceLock: async action => { events.push('begin', 'lock'); const result = await action(tx); events.push('commit'); return result; },
    lockCandidates: async (_tx, selector) => { assert.equal(_tx, tx); assert.ok('id' in selector || 'email' in selector); events.push('target'); return targets; },
    countActiveAdmins: async _tx => { assert.equal(_tx, tx); events.push('count'); return count; },
    grantRole: async (_tx, id, timestamp) => { assert.equal(_tx, tx); assert.ok(timestamp instanceof Date); events.push('grant'); grants.push(id); },
  };
  const audit = { append: async (_tx: typeof tx, entry: AuditEntryRecord) => { assert.equal(_tx, tx); events.push('audit'); entries.push(entry); } };
  const feature = () => { assert.equal(typeof admin.GrantFirstAdmin, 'function', 'Missing GrantFirstAdmin use case'); return new admin.GrantFirstAdmin(writer, audit); };
  return { feature, events, entries, grants };
}
function io() {
  const stdout: string[] = [], stderr: string[] = [];
  return { stdout, stderr, output: { stdout: (value: string) => { stdout.push(value); }, stderr: (value: string) => { stderr.push(value); } } };
}
test('ADM-T10: lock→target→active→count→grant→system audit→commit; NULL before becomes marketer', async () => {
  const f = fake(); const result = await f.feature().execute({ email });
  assert.equal(result, targetId); assert.deepEqual(f.events, ['begin', 'lock', 'target', 'count', 'grant', 'audit', 'commit']);
  assert.deepEqual(f.grants, [targetId]); assert.equal(f.entries.length, 1);
  const entry = f.entries[0]; assert.equal(entry.actorKind, 'system'); assert.equal(entry.actorId, null); assert.equal(entry.requestId, null);
  assert.equal(entry.targetUserId, targetId); assert.equal(entry.action, 'user.role_changed');
  assert.deepEqual(entry.before, { role: 'marketer' }); assert.deepEqual(entry.after, { role: 'admin' });
  assert.equal(entry.reason, 'Bootstrap grant via grant-first-admin CLI.');
  validateContract('AuditEntry', { ...entry, createdAt: entry.createdAt.toISOString() });
});
test('ADM-T09/T11/T12: nonexistent, ambiguous, disabled or existing-admin state refuses without grant/audit', async () => {
  for (const [targets, count, events] of [
    [[], 0, ['begin', 'lock', 'target']],
    [[{ id: targetId, role: null, status: 'disabled' }], 0, ['begin', 'lock', 'target']],
    [[{ id: targetId, role: null, status: null }, { id: targetId + '2', role: 'reviewer', status: 'active' }], 0, ['begin', 'lock', 'target']],
    [[{ id: targetId, role: 'marketer', status: 'active' }], 1, ['begin', 'lock', 'target', 'count']],
  ] as [WriteUser[], number, string[]][]) {
    const f = fake(targets, count);
    await assert.rejects(f.feature().execute({ email }));
    assert.deepEqual(f.events, events); assert.deepEqual(f.grants, []); assert.deepEqual(f.entries, []);
  }
});
test('CLI usage rejects missing/both/repeated/unknown flags and invalid UUID before env/config/connect', async () => {
  const module = await cli(); let connects = 0;
  const env = new Proxy({}, { get: () => { assert.fail('Usage errors must not read database config'); } });
  for (const args of [[], ['--id'], ['--email'], ['--id', 'invalid'], ['--email', ''], ['--email', '--id'],
    ['--email', email, '--id', targetId], ['--email', email, '--email', email], ['--id', targetId, '--id', targetId],
    ['--unknown', email], ['--email', email, 'unexpected'], ['--email', 'bad\u0000email']]) {
    const out = io();
    assert.equal(await module.runGrantFirstAdmin(args, env, out.output, { connect: () => { connects++; throw new Error('Must not connect'); } }), 2);
    assert.deepEqual(out.stdout, []); assert.ok(out.stderr.length > 0); assert.ok(!out.stderr.join('').includes(email));
  }
  assert.equal(connects, 0);
});
test('ADM-T09/T11: injectable CLI returns nonzero, closes runtime and never prints private failure details', async () => {
  const module = await cli();
  for (const targets of [[], [{ id: targetId, role: 'marketer', status: 'disabled' }],
    [{ id: targetId, role: null, status: null }, { id: 'second', role: 'marketer', status: 'active' }]]) {
    const f = fake(targets); const out = io(); let closed = 0;
    const exit = await module.runGrantFirstAdmin(['--email', email], { DATABASE_URL: fakeUrl }, out.output,
      { connect: () => ({ grant: f.feature(), close: async () => { closed++; } }) });
    assert.equal(exit, 1); assert.equal(closed, 1); assert.deepEqual(f.grants, []); assert.deepEqual(f.entries, []); assert.deepEqual(out.stdout, []);
    for (const value of [email, fakeUrl, 'private-password', 'private-host', 'private-database']) assert.ok(!out.stderr.join('').includes(value));
  }
});
test('CLI success prints ONLY target id after close; config, connect, execute and close failures stay safe/nonzero', async () => {
  const module = await cli();
  for (const selector of [{ id: targetId }, { email }] satisfies BootstrapSelector[]) {
    const f = fake(); const out = io(); let closed = false;
    const exit = await module.runGrantFirstAdmin('id' in selector ? ['--id', targetId] : ['--email', email], { DATABASE_URL: fakeUrl },
      { ...out.output, stdout: value => { assert.equal(closed, true); out.stdout.push(value); } },
      { connect: config => { assert.equal(config.connectionString, fakeUrl); return { grant: f.feature(), close: async () => { closed = true; } }; } });
    assert.equal(exit, 0); assert.deepEqual(out.stdout, [targetId + '\n']); assert.deepEqual(out.stderr, []);
  }
  for (const mode of ['config', 'connect', 'execute', 'close'] as const) {
    const out = io(); let closed = 0, connected = 0;
    const secretError = new Error(fakeUrl + ' ' + email);
    const exit = await module.runGrantFirstAdmin(['--id', targetId], mode === 'config' ? {} : { DATABASE_URL: fakeUrl }, out.output,
      { connect: () => { connected++; if (mode === 'connect') throw secretError; return {
        grant: { execute: async () => { if (mode === 'execute') throw secretError; return targetId; } },
        close: async () => { closed++; if (mode === 'close') throw secretError; },
      }; } });
    assert.equal(exit, 1); assert.equal(connected, mode === 'config' ? 0 : 1);
    assert.equal(closed, mode === 'execute' || mode === 'close' ? 1 : 0); assert.deepEqual(out.stdout, []);
    for (const secret of [fakeUrl, 'private-password', 'private-host', 'private-database', email]) assert.ok(!out.stderr.join('').includes(secret));
  }
});
test('CLI import does not execute main or mutate process.exitCode', async () => {
  const previous = process.exitCode; const module = await cli();
  assert.equal(typeof module.runGrantFirstAdmin, 'function'); assert.equal(process.exitCode, previous);
});
