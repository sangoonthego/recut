import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { AuditEntryRecord, AuditListQuery } from '../server/src/modules/admin/application/ports/audit-repository';

const actor = '00000000-0000-4000-8000-000000000001';
const target = '00000000-0000-4000-8000-000000000002';
const entry: AuditEntryRecord = { id: '00000000-0000-4000-8000-000000000003', actorId: actor,
  actorKind: 'user', action: 'user.status_changed', targetUserId: target, before: { status: 'active' },
  after: { status: 'disabled' }, reason: 'Private audit fixture reason', requestId: 'request-1', createdAt: new Date('2026-10-28T01:00:00Z') };
const headers = { authorization: 'Bearer fixture' };

function fixture(items: AuditEntryRecord[] = [entry], total = items.length) {
  const calls: AuditListQuery[] = [];
  const repository = { list: async (query: AuditListQuery) => { calls.push(query); return { items, total }; } };
  const service = typeof admin.AdminAuditService === 'function' ? new admin.AdminAuditService(repository)
    : { list: async () => { throw new Error('Missing audit use case'); } };
  const services = { productProfile: {}, admin: { identity: new admin.AdminIdentityService(), audit: service } } as unknown as FastifyAppServices;
  const app = buildFastifyApp(services, { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: actor } }) },
    userRepository: { findOrProvisionUser: async () => ({ id: actor, role: 'admin', status: 'active', email: 'admin@example.test' }) } }, false);
  return { app, calls };
}

test('ADM-T62: audit HTTP passes all filters/pagination to the reader and validates the metadata page', async t => {
  const f = fixture([entry], 5); t.after(() => f.app.close());
  const query = new URLSearchParams({ actorId: actor, targetUserId: target, action: 'user.status_changed',
    from: '2026-10-28T00:00:00Z', to: '2026-10-29T00:00:00Z', page: '2', pageSize: '3' });
  const response = await f.app.inject({ url: '/api/v1/admin/audit-log?' + query, headers });
  assert.equal(response.statusCode, 200); validateContract('AdminAuditLogPage', response.json());
  assert.deepEqual(f.calls, [{ actorId: actor, targetUserId: target, action: 'user.status_changed',
    from: '2026-10-28T00:00:00Z', to: '2026-10-29T00:00:00Z', page: 2, pageSize: 3 }]);
  assert.deepEqual(response.json(), { items: [{ ...entry, createdAt: '2026-10-28T01:00:00.000Z' }], page: 2, pageSize: 3, total: 5 });
});
test('ADM-T62: default pagination and empty pages are valid', async t => {
  const f = fixture([]); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/audit-log', headers });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { items: [], page: 1, pageSize: 20, total: 0 });
  assert.deepEqual(f.calls, [{ page: 1, pageSize: 20 }]);
});
test('ADM-T62: valid UTC fractions above database precision remain accepted and pass unchanged to the reader', async t => {
  const f = fixture([]); t.after(() => f.app.close());
  const from = '2031-01-01T00:00:00.0000004Z', to = '2031-01-01T00:00:00.0000014Z';
  const response = await f.app.inject({ url: '/api/v1/admin/audit-log?' + new URLSearchParams({ from, to }), headers });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(f.calls, [{ page: 1, pageSize: 20, from, to }]);
});
test('ADM-T62: invalid, repeated and ambiguous query parameters fail 422 before repository access', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const query of ['page=0','page=-1','page=1.5','page=1e2','page=9007199254740992','pageSize=0','pageSize=101',
    'actorId=not-a-uuid','targetUserId=not-a-uuid',"actorId=%27%20OR%201%3D1--",'action=user.deleted',
    'from=2026-02-30T00:00:00Z','from=2026-10-28T00:00:00%2B07:00','to=invalid',
    'from=2026-10-28T00:00:00Z&to=2026-10-28T00:00:00Z',
    'from=2026-10-29T00:00:00Z&to=2026-10-28T00:00:00Z','page=1&page=2','unknown=value']) {
    const response = await f.app.inject({ url: '/api/v1/admin/audit-log?' + query, headers });
    assert.equal(response.statusCode, 422, query); assert.equal(response.json().code, 'VALIDATION_ERROR');
    assert.deepEqual(response.json().details, {}); assert.ok(!response.body.includes(entry.reason));
  }
  assert.equal(f.calls.length, 0);
});
test('ADM-T77: system audit entries retain actorId null and ISO UTC time', async t => {
  const f = fixture([{ ...entry, actorKind: 'system', actorId: null }]); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/audit-log', headers });
  assert.equal(response.statusCode, 200); assert.equal(response.json().items[0].actorId, null);
  assert.equal(response.json().items[0].actorKind, 'system'); assert.match(response.json().items[0].createdAt, /Z$/);
});
test('ADM-T62: malformed stored before/after is rejected by send without data repair or reason leakage', async t => {
  const f = fixture([{ ...entry, before: { role: 'admin', status: 'active' } }]); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/audit-log', headers });
  assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR');
  assert.deepEqual(response.json().details, {}); assert.ok(!response.body.includes(entry.reason));
});
