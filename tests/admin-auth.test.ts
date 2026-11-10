import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { createHttpServer, type AuthConfig } from '../server/src/app/server/http';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import type { IdentityVerifier } from '../server/src/modules/auth/domain/identityVerifier';
import type { RecutDatabase } from '../server/src/shared/database/client';
import type { FoundationRepository } from '../server/src/modules/foundation';
import { validateContract } from '../contracts/runtime';

type AdminModule = typeof import('../server/src/modules/admin');
type User = { id: string; role?: string | null; status?: string | null; email?: string; fullName?: string | null; avatarUrl?: string | null };
const moduleUrl = new URL('../server/src/modules/admin/index.ts', import.meta.url);
const token = 'admin-auth-fixture-token';
const headers = { authorization: `Bearer ${token}` };
async function adminModule() { return existsSync(moduleUrl) ? await import(moduleUrl.href) as AdminModule : undefined; }

async function fixture(change: Partial<User> = {}, mode: 'repo' | 'none' | 'map' = 'repo') {
  const user: User = { id: 'user-1', email: 'database@example.test', fullName: null, avatarUrl: null,
    role: 'marketer', status: 'active', ...change };
  let calls = 0, hits = 0;
  const principal = { subject: 'user-1', issuerEmail: 'issuer@example.test', role: 'admin', user_metadata: { role: 'admin' } };
  const verifier: IdentityVerifier = { verify: async value => value === token
    ? { kind: 'verified', principal } : { kind: 'invalid' } };
  const auth: AuthConfig = mode === 'map' ? new Map([[token, user.id]]) : {
    mode: 'supabase', verifier,
    ...(mode === 'repo' ? { userRepository: { findOrProvisionUser: async () => { calls++; return { ...user }; } } } : {}),
  };
  const app = createHttpServer(auth, false);
  const probe: FastifyPluginAsync = async scoped => {
    const handler = async (request: FastifyRequest) => {
      hits++; return { protected: true, role: request.role, status: request.status, owner: request.ownerUserId };
    };
    scoped.get('/probe', handler);
    scoped.get('/probe/:value', handler);
    scoped.options('/probe', handler);
  };
  const admin = await adminModule();
  if (admin) admin.registerAdminRoutes(app, { identity: new admin.AdminIdentityService(), routes: probe });
  else {
    // Pre-implementation callable seam: real auth, but no admin guard or /me yet.
    // It makes missing policy fail behavioral assertions instead of an import error.
    await app.register(probe, { prefix: '/api/v1/admin' });
  }
  await app.ready();
  return { app, user, calls: () => calls, hits: () => hits };
}
function safeError(response: { statusCode: number; json(): Record<string, unknown>; body: string }, status: number, code: string) {
  assert.equal(response.statusCode, status);
  assert.equal(response.json().code, code);
  assert.deepEqual(response.json().details, {});
  for (const value of [token, 'database@example.test', 'issuer@example.test', 'marketer']) assert.ok(!response.body.includes(value));
}

test('ADM-T03/T05: domain role/default and active-admin predicate follow D7/D11 exactly', async () => {
  const admin = await adminModule(); assert.ok(admin, 'Missing approved admin identity policy');
  assert.equal(admin.effectiveRole(null), 'marketer'); assert.equal(admin.effectiveRole('reviewer'), 'reviewer');
  assert.equal(admin.effectiveRole('admin'), 'admin');
  for (const role of ['admin', 'marketer', 'reviewer', null, undefined]) {
    for (const status of ['active', 'disabled', null, undefined, 'unknown']) {
      assert.equal(admin.isActiveAdmin({ role, status }), role === 'admin' && (status === 'active' || status == null));
    }
  }
  assert.equal(admin.isActiveAdmin(undefined), false);
});

test('ADM-T01: missing token is 401 before admin guard', async t => {
  const f = await fixture(); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe' }), 401, 'UNAUTHORIZED');
  assert.equal(f.calls(), 0); assert.equal(f.hits(), 0);
});
test('ADM-T01: invalid token is 401 before admin guard', async t => {
  const f = await fixture(); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers: { authorization: 'Bearer invalid' } }), 401, 'UNAUTHORIZED');
  assert.equal(f.calls(), 0); assert.equal(f.hits(), 0);
});
test('ADM-T02: DB marketer is forbidden despite forged role/admin metadata in verified principal', async t => {
  const f = await fixture(); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
  assert.equal(f.calls(), 1); assert.equal(f.hits(), 0);
});
test('ADM-T03: DB NULL role is forbidden', async t => {
  const f = await fixture({ role: null }); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
});
test('ADM-T04: disabled admin is 401 before the guard', async t => {
  const f = await fixture({ role: 'admin', status: 'disabled' }); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 401, 'UNAUTHORIZED');
  assert.equal(f.hits(), 0);
});
test('ADM-T05: admin with NULL status is active', async t => {
  const f = await fixture({ role: 'admin', status: null }); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/probe', headers });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { protected: true, role: 'admin', status: null, owner: 'user-1' });
  assert.equal(f.calls(), 1); assert.equal(f.hits(), 1);
});
test('ADM-T08: reviewer keeps their role on /me while admin scope is forbidden', async t => {
  const f = await fixture({ role: 'reviewer', fullName: 'Fixture name', avatarUrl: 'https://example.test/avatar.png' });
  t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/me', headers });
  assert.equal(response.statusCode, 200); validateContract('Me', response.json());
  assert.equal(response.json().role, 'reviewer'); assert.equal(response.json().fullName, 'Fixture name');
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
});
test('ADM-T06: promotion is effective on the next request with the same token', async t => {
  const f = await fixture(); t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
  f.user.role = 'admin';
  assert.equal((await f.app.inject({ url: '/api/v1/admin/probe', headers })).statusCode, 200);
  assert.equal(f.calls(), 2);
});
test('ADM-T07: demotion is effective on the next request with the same token', async t => {
  const f = await fixture({ role: 'admin' }); t.after(() => f.app.close());
  assert.equal((await f.app.inject({ url: '/api/v1/admin/probe', headers })).statusCode, 200);
  f.user.role = 'marketer';
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
  assert.equal(f.calls(), 2);
});
test('ADM-T08: /me maps only the current DB profile and normalizes NULL role/status', async t => {
  const f = await fixture({ role: null, status: null }); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/me', headers });
  assert.equal(response.statusCode, 200); validateContract('Me', response.json());
  assert.deepEqual(response.json(), { id: 'user-1', email: 'database@example.test', fullName: null, avatarUrl: null,
    role: 'marketer', status: 'active' });
});
test('ADM-T76: absent repository (options or Map) cannot grant admin or fabricate /me', async () => {
  for (const mode of ['none', 'map'] as const) {
    const f = await fixture({ role: 'admin' }, mode);
    try {
      safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
      safeError(await f.app.inject({ url: '/api/v1/me', headers }), 401, 'UNAUTHORIZED');
    } finally { await f.app.close(); }
  }
});
test('ADM-T76: a provisioned row without role fails closed', async t => {
  const f = await fixture(); delete f.user.role; t.after(() => f.app.close());
  safeError(await f.app.inject({ url: '/api/v1/admin/probe', headers }), 403, 'FORBIDDEN');
  safeError(await f.app.inject({ url: '/api/v1/me', headers }), 401, 'UNAUTHORIZED');
});
test('ADM-T08: invalid outbound /me is rejected by schema validation with a safe 500', async t => {
  const f = await fixture({ email: 'invalid-email' }); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/me', headers });
  safeError(response, 500, 'INTERNAL_ERROR'); assert.ok(!response.body.includes('invalid-email'));
});
test('ADM-T02/T76: path/method variants never execute a protected handler for a non-admin', async t => {
  const f = await fixture(); t.after(() => f.app.close());
  const variants = [
    ['GET', '/api/v1/admin/probe'], ['GET', '/api/v1/admin/probe?role=admin'],
    ['GET', '/api/v1/admin/probe/'], ['GET', '/api/v1/admin/%70robe'],
    ['GET', '/api/v1/%61dmin/probe'], ['GET', '/api/v1/admin/probe/%61'],
    ['GET', '/api/v1/admin/probe%2Fsegment'], ['GET', '/api/v1/admin/missing/nested'],
    ['HEAD', '/api/v1/admin/probe'], ['OPTIONS', '/api/v1/admin/probe'],
  ] as const;
  for (const [method, url] of variants) {
    for (const authorization of [undefined, 'Bearer invalid', `Bearer ${token}`]) {
      const response = await f.app.inject({ method, url, headers: authorization ? { authorization } : {} });
      if (authorization !== `Bearer ${token}`) assert.equal(response.statusCode, 401, `${method} ${url}`);
      else assert.equal(response.statusCode, 403, `${method} ${url}`);
      if (method !== 'HEAD') assert.ok(!response.body.includes('"protected":true'));
    }
  }
  assert.equal(f.hits(), 0);
});
test('ADM-T05: scoped guard permits active admin GET HEAD OPTIONS probe routes', async t => {
  const f = await fixture({ role: 'admin' }); t.after(() => f.app.close());
  for (const method of ['GET', 'HEAD', 'OPTIONS'] as const) assert.equal((await f.app.inject({ method, url: '/api/v1/admin/probe', headers })).statusCode, 200);
});
test('ADM-T86: canonical composition supplies admin services; default factory stays opt-in', async t => {
  const admin = await adminModule(); assert.ok(admin, 'Missing admin assembly');
  const { composeBackend } = await import('../server/src/app/composition/backend');
  const composition = composeBackend({} as RecutDatabase, {} as FoundationRepository, {});
  assert.ok(composition.services.admin, 'Canonical composition must supply admin identity service');
  const app = buildFastifyApp(composition.services, new Map([[token, 'user-1']]), false);
  t.after(() => app.close()); await app.ready();
  assert.equal(app.hasRoute({ method: 'GET', url: '/api/v1/me' }), true);
  safeError(await app.inject({ url: '/api/v1/me' }), 401, 'UNAUTHORIZED');
  const legacy = buildFastifyApp({ productProfile: {} } as FastifyAppServices, new Map([[token, 'user-1']]), false);
  t.after(() => legacy.close()); await legacy.ready();
  assert.equal(legacy.hasRoute({ method: 'GET', url: '/api/v1/me' }), false);
});
