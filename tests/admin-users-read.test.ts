import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FastifyServerOptions } from 'fastify';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { AdminUserReader, UserListQuery, AdminUserRecord, AdminUserDetailRecord } from '../server/src/modules/admin/application/ports/user-reader';

const id = '00000000-0000-4000-8000-000000000001';
const headers = { authorization: 'Bearer fixture' };
const row: AdminUserRecord = { id, email: 'private@example.test', fullName: null, role: 'marketer', status: 'active',
  createdAt: new Date('2026-10-28T01:00:00Z'), lastActivityAt: null, projectCount: 0 };
const detail: AdminUserDetailRecord = { ...row, projectsByStatus: {}, jobs: { total: 0, failed: 0 }, aiRuns: { total: 0, failed: 0 } };
function fixture(value: AdminUserDetailRecord | null = detail, items = [row], logger: FastifyServerOptions['logger'] = false, failure?: Error) {
  const calls: UserListQuery[] = [], ids: string[] = [];
  const reader: AdminUserReader = { list: async q => { calls.push(q); if (failure) throw failure; return { items, total: items.length }; },
    get: async userId => { ids.push(userId); return value; } };
  const users = typeof admin.AdminUsersService === 'function' ? new admin.AdminUsersService(reader) : reader;
  const services = { productProfile: {}, admin: { identity: new admin.AdminIdentityService(), users } } as unknown as FastifyAppServices;
  const app = buildFastifyApp(services, { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: id } }) },
    userRepository: { findOrProvisionUser: async () => ({ id, role: 'admin', status: 'active', email: 'actor@example.test' }) } }, logger);
  return { app, calls, ids };
}
test('ADM-T40/T41/T92: HTTP defaults, four sorts and effective role/status filters reach the reader; DTO page is validated', async t => {
  const f = fixture(); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/users', headers });
  assert.equal(response.statusCode, 200); validateContract('AdminUserPage', response.json());
  assert.deepEqual(response.json(), { items: [{ ...row, createdAt: row.createdAt.toISOString() }], page: 1, pageSize: 20, total: 1 });
  assert.deepEqual(f.calls, [{ page: 1, pageSize: 20, sort: 'createdAt_desc' }]);
  for (const sort of ['createdAt_desc', 'createdAt_asc', 'email_asc', 'lastActivityAt_desc']) {
    const query = new URLSearchParams({ q: 'Name_%\\', role: 'reviewer', status: 'disabled', sort, page: '2', pageSize: '100' });
    assert.equal((await f.app.inject({ url: '/api/v1/admin/users?' + query, headers })).statusCode, 200);
    assert.deepEqual(f.calls.at(-1), { q: 'Name_%\\', role: 'reviewer', status: 'disabled', sort, page: 2, pageSize: 100 });
  }
});
test('ADM-T41/T92: invalid/unknown/repeated parameters are safe 422 and never reach the reader', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const query of ['pageSize=101', 'pageSize=0', 'pageSize=-1', 'page=0', 'page=1.5', 'page=1e2', 'page=01',
    'page=9007199254740992', 'page=9007199254740991&pageSize=100', 'role=owner', 'status=unknown', 'sort=createdAt',
    'sort=', 'sort=email_asc&sort=createdAt_desc', 'q=a&q=b', 'role=admin&role=marketer', 'status=active&status=disabled',
    'page=1&page=2', 'pageSize=20&pageSize=30', 'unknown=private@example.test', 'q=%00', 'q=' + 'x'.repeat(257)]) {
    const response = await f.app.inject({ url: '/api/v1/admin/users?' + query, headers });
    assert.equal(response.statusCode, 422, query); assert.equal(response.json().code, 'VALIDATION_ERROR');
    assert.deepEqual(response.json().details, {}); assert.ok(!response.body.includes('private@example.test'));
  }
  assert.equal(f.calls.length, 0);
});
test('ADM-T40: empty q means no filter, 256 characters and whitespace are preserved literally', async t => {
  const f = fixture(null, []); t.after(() => f.app.close());
  for (const q of ['', 'x'.repeat(256), '  ']) {
    const response = await f.app.inject({ url: '/api/v1/admin/users?' + new URLSearchParams({ q }), headers });
    assert.equal(response.statusCode, 200); assert.deepEqual(response.json().items, []);
    assert.equal(f.calls.at(-1)?.q, q === '' ? undefined : q);
  }
});
test('ADM-T42: missing UUID returns 404 while invalid UUID and unknown detail query return 422 before reader', async t => {
  const f = fixture(null); t.after(() => f.app.close());
  for (const path of ['not-a-uuid', id + '?unknown=1']) {
    const response = await f.app.inject({ url: '/api/v1/admin/users/' + path, headers });
    assert.equal(response.statusCode, 422); assert.equal(response.json().code, 'VALIDATION_ERROR'); assert.deepEqual(response.json().details, {});
  }
  assert.deepEqual(f.ids, []);
  const missing = await f.app.inject({ url: '/api/v1/admin/users/' + id, headers });
  assert.equal(missing.statusCode, 404); assert.equal(missing.json().code, 'NOT_FOUND'); assert.deepEqual(missing.json().details, {});
  assert.deepEqual(f.ids, [id]);
});
test('ADM-T78: detail maps UTC dates and returns exactly the metadata contract', async t => {
  const f = fixture({ ...detail, lastActivityAt: new Date('2026-10-28T02:00:00Z'), projectCount: 2,
    projectsByStatus: { UNKNOWN: 1, DRAFT: 1 }, jobs: { total: 3, failed: 1 }, aiRuns: { total: 4, failed: 2 } });
  t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/users/' + id, headers });
  assert.equal(response.statusCode, 200); validateContract('AdminUserDetail', response.json());
  assert.deepEqual(response.json(), { ...detail, createdAt: row.createdAt.toISOString(), lastActivityAt: '2026-10-28T02:00:00.000Z',
    projectCount: 2, projectsByStatus: { UNKNOWN: 1, DRAFT: 1 }, jobs: { total: 3, failed: 1 }, aiRuns: { total: 4, failed: 2 } });
});
test('ADM-T78/D3: malformed reader DTOs fail send schema validation with safe 500', async t => {
  const f = fixture({ ...detail, projectCount: -1 }, [{ ...row, email: 'invalid-email' }]); t.after(() => f.app.close());
  for (const path of ['', '/' + id]) {
    const response = await f.app.inject({ url: '/api/v1/admin/users' + path, headers });
    assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR');
    assert.deepEqual(response.json().details, {}); assert.ok(!response.body.includes('invalid-email'));
  }
});
test('ADM-T86: users routes are registered only when the users service is supplied', async t => {
  const app = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService() } } as unknown as FastifyAppServices, new Map(), false);
  t.after(() => app.close()); await app.ready();
  assert.equal(app.hasRoute({ method: 'GET', url: '/api/v1/admin/users' }), false);
  assert.equal(app.hasRoute({ method: 'GET', url: '/api/v1/admin/users/:userId' }), false);
});
test('ADM-T69/D3: request and failure logs never contain search/email/name or SQL diagnostics', async t => {
  const logs: string[] = [];
  const secret = 'PRIVATE-search@example.test';
  const f = fixture(detail, [row], { stream: { write: (line: string) => { logs.push(line); } } }, new Error('SQL binding ' + secret));
  t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/users?' + new URLSearchParams({ q: secret }), headers });
  assert.equal(response.statusCode, 500);
  await f.app.inject({ url: '/api/v1/admin/users?' + new URLSearchParams({ q: secret, sort: 'bad' }), headers });
  const output = logs.join(''); assert.ok(output.includes('request failed'));
  for (const value of [secret, encodeURIComponent(secret), row.email, 'SQL binding']) assert.ok(!output.includes(value), value);
});
