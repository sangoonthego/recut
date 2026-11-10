import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { HTTPMethods } from 'fastify';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import { DevIdentityVerifier } from '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';

type ManifestOperation = { method: HTTPMethods; path: string; operationId: string; deliveredBy: string };
type RouteDeliveryApp = {
  hasRoute(options: { method: HTTPMethods; url: string }): boolean;
  inject(options: { method: HTTPMethods; url: string; headers?: { authorization: string } }): PromiseLike<{
    statusCode: number;
    json(): { code?: unknown; details?: unknown };
  }>;
};

const manifest = JSON.parse(readFileSync(new URL('../contracts/frozen/admin-contract-v1.json', import.meta.url), 'utf8')) as {
  status: string; revision: string; semanticDigest: string; publicOperations: ManifestOperation[];
};
assert.equal(manifest.status, 'FROZEN');
assert.equal(manifest.revision, 'admin-contract-v1-r1');
assert.equal(manifest.semanticDigest, '1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d');
const manifestOperations = manifest.publicOperations;

// Each delivering BE task adds its METHOD /path keys here. ADMIN-BE-10 closes delivery.
const DELIVERED: readonly string[] = ['GET /api/v1/me', 'GET /api/v1/admin/audit-log',
  'GET /api/v1/admin/users', 'GET /api/v1/admin/users/{userId}',
  'PATCH /api/v1/admin/users/{userId}/status', 'PATCH /api/v1/admin/users/{userId}/role',
  'GET /api/v1/admin/stats/timeseries', 'GET /api/v1/admin/stats/overview',
  'GET /api/v1/admin/jobs', 'GET /api/v1/admin/ai-runs'];
const COMPLETE = true;
const fixtureId = '00000000-0000-4000-8000-000000000002';
const operationKey = (operation: ManifestOperation) => `${operation.method} ${operation.path}`;
const nonAdminToken = 'delivery-marketer-test-only-token';

async function checkRouteDelivery(
  app: RouteDeliveryApp,
  delivered: readonly string[],
  operations: readonly ManifestOperation[],
  complete: boolean,
): Promise<void> {
  const byKey = new Map(operations.map(operation => [operationKey(operation), operation]));
  for (const key of delivered) assert.ok(byKey.has(key), `Unknown delivered operation: ${key}`);
  const required = complete ? operations.map(operationKey) : delivered;
  for (const key of required) {
    const operation = byKey.get(key);
    assert.ok(operation, `Unknown delivered operation: ${key}`);
    assert.ok(app.hasRoute({ method: operation.method, url: operation.path.replace(/\{(\w+)\}/g, ':$1') }),
      `Missing delivered route: ${key}`);
    const response = await app.inject({ method: operation.method, url: operation.path.replace(/\{\w+\}/g, fixtureId) });
    assert.equal(response.statusCode, 401, `${key}: expected anonymous 401`);
    assert.equal(response.json().code, 'UNAUTHORIZED', `${key}: expected UNAUTHORIZED`);
    if (operation.path.startsWith('/api/v1/admin/')) {
      const forbidden = await app.inject({ method: operation.method, url: operation.path.replace(/\{\w+\}/g, fixtureId),
        headers: { authorization: `Bearer ${nonAdminToken}` } });
      assert.equal(forbidden.statusCode, 403, `${key}: expected authenticated non-admin 403`);
      assert.equal(forbidden.json().code, 'FORBIDDEN', `${key}: expected FORBIDDEN`);
      assert.deepEqual(forbidden.json().details, {}, `${key}: safe forbidden details`);
    }
  }
}

function fakeApp(operations: readonly ManifestOperation[], statusCode = 401, code = 'UNAUTHORIZED',
  nonAdminStatus = 403, nonAdminCode = 'FORBIDDEN', details: unknown = {}): RouteDeliveryApp {
  const routes = new Set(operations.map(op => `${op.method} ${op.path.replace(/\{(\w+)\}/g, ':$1')}`));
  const requests = new Set(operations.map(op => `${op.method} ${op.path.replace(/\{\w+\}/g, fixtureId)}`));
  return {
    hasRoute: ({ method, url }) => routes.has(`${method} ${url}`),
    inject: async ({ method, url, headers }) => requests.has(`${method} ${url}`)
      ? headers ? { statusCode: nonAdminStatus, json: () => ({ code: nonAdminCode, details }) }
        : { statusCode, json: () => ({ code }) }
      : { statusCode: 404, json: () => ({ code: 'NOT_FOUND' }) },
  };
}

function deliveryApp(omit?: 'jobs' | 'aiRuns') {
  const token = 'route-delivery-test-only-token-1234567890';
  const owner = '00000000-0000-4000-8000-000000000001';
  const service = {
    getProject: async () => ({ id: fixtureId, name: 'Route delivery fixture', createdAt: '2026-10-28T00:00:00.000Z' }),
  } as unknown as ProductProfileApplicationService;
  const auth = { mode: 'dev' as const, verifier: new DevIdentityVerifier(new Map([[token, owner], [nonAdminToken, owner]])),
    userRepository: { findOrProvisionUser: async () => ({ id: owner, role: 'marketer', status: 'active', email: 'fixture@example.test' }) } };
  const options = { documentation: true, nodeEnv: 'development' };
  const services = { productProfile: service, admin: { identity: {
    getMe: () => { throw new Error('Anonymous requests must not access the profile'); },
  }, audit: { list: async () => { throw new Error('Guard must reject before audit service executes'); } }, users: {
    list: async () => { throw new Error('Guard must reject before users list executes'); },
    get: async () => { throw new Error('Guard must reject before users detail executes'); },
  }, userWrites: {
    status: { execute: async () => { throw new Error('Guard must reject before status writer executes'); } },
    role: { execute: async () => { throw new Error('Guard must reject before role writer executes'); } },
  }, stats: { timeseries: async () => { throw new Error('Guard must reject before stats service executes'); } },
  overview: { execute: async () => { throw new Error('Guard must reject before overview service executes'); } },
  jobs: { list: async () => { throw new Error('Guard must reject before jobs service executes'); } },
  aiRuns: { list: async () => { throw new Error('Guard must reject before AI runs service executes'); } } } };
  return buildFastifyApp({ ...services, admin: { ...services.admin, ...(omit ? { [omit]: undefined } : {}) } }, auth, false, undefined, options);
}
test('ADM-T86: current delivery set is checked against the same assembled app used by Swagger tests', async t => {
  const app = deliveryApp();
  t.after(() => app.close());
  await app.ready();
  await checkRouteDelivery(app, DELIVERED, manifestOperations, COMPLETE);
});

test('ADM-T86: an empty delivery set requires no route before delivery is complete', async () => {
  await checkRouteDelivery(fakeApp([]), [], manifestOperations, false);
});
test('ADM-T86/T88: ADMIN-BE-10 completes delivery of exactly all ten manifest operations', () => {
  assert.equal(COMPLETE, true); assert.equal(DELIVERED.length, 10);
  assert.deepEqual([...DELIVERED].sort(), manifestOperations.map(operationKey).sort());
});

test('ADM-T88: removing each ops capability from a real app produces Missing delivered route', async t => {
  for (const missing of ['jobs', 'aiRuns'] as const) {
    const key = missing === 'jobs' ? 'GET /api/v1/admin/jobs' : 'GET /api/v1/admin/ai-runs';
    // First prove the actual app has both routes; then assemble it with one omitted.
    const full = deliveryApp(); t.after(() => full.close()); await full.ready();
    assert.equal(full.hasRoute({ method: 'GET', url: '/api/v1/admin/jobs' }), true);
    assert.equal(full.hasRoute({ method: 'GET', url: '/api/v1/admin/ai-runs' }), true);
    const app = deliveryApp(missing);
    t.after(() => app.close()); await app.ready();
    await assert.rejects(checkRouteDelivery(app, DELIVERED, manifestOperations, COMPLETE),
      { message: 'Missing delivered route: ' + key });
  }
});

test('ADM-T86: every selected manifest operation must exist and return anonymous 401 UNAUTHORIZED', async () => {
  await checkRouteDelivery(fakeApp(manifestOperations), manifestOperations.map(operationKey), manifestOperations, false);
});

test('ADM-T86: a delivered route returning anonymous success is rejected', async () => {
  await assert.rejects(
    checkRouteDelivery(fakeApp(manifestOperations, 200), [operationKey(manifestOperations[0])], manifestOperations, false),
    /401/,
  );
});

test('ADM-T86: a 401 response with the wrong error code is rejected', async () => {
  await assert.rejects(
    checkRouteDelivery(fakeApp(manifestOperations, 401, 'FORBIDDEN'), [operationKey(manifestOperations[0])], manifestOperations, false),
    /UNAUTHORIZED/,
  );
});

test('ADM-T87: removing a delivered route makes the checker fail', async () => {
  await assert.rejects(
    checkRouteDelivery(fakeApp([]), [operationKey(manifestOperations[0])], manifestOperations, false),
    /Missing delivered route/,
  );
});

test('ADM-T87: unknown delivered operations are rejected in both delivery modes', async () => {
  for (const complete of [false, true]) {
    await assert.rejects(
      checkRouteDelivery(fakeApp(manifestOperations), ['GET /api/v1/admin/unreviewed'], manifestOperations, complete),
      /Unknown delivered operation/,
    );
  }
});

test('ADM-T88: COMPLETE requires every manifest operation even when DELIVERED is empty', async () => {
  for (const missing of manifestOperations) {
    await assert.rejects(
      checkRouteDelivery(fakeApp(manifestOperations.filter(op => op !== missing)), [], manifestOperations, true),
      { message: `Missing delivered route: ${operationKey(missing)}` },
    );
  }
});

test('ADM-T88: COMPLETE accepts all manifest routes with anonymous 401 UNAUTHORIZED', async () => {
  await checkRouteDelivery(fakeApp(manifestOperations), [], manifestOperations, true);
});

test('ADM-T90: delivered admin routes require authenticated non-admin 403 as well as anonymous 401', async () => {
  await checkRouteDelivery(fakeApp(manifestOperations), DELIVERED, manifestOperations, false);
});
test('ADM-T91: non-admin success/not-found/server-error/wrong-code or nonempty details fails the ratchet', async () => {
  for (const [status, code, details] of [[200, 'FORBIDDEN', {}], [404, 'FORBIDDEN', {}], [500, 'FORBIDDEN', {}],
    [403, 'UNAUTHORIZED', {}], [403, 'FORBIDDEN', { internal: true }]] as const) {
    await assert.rejects(checkRouteDelivery(fakeApp(manifestOperations, 401, 'UNAUTHORIZED', status, code, details),
      ['GET /api/v1/admin/audit-log'], manifestOperations, false));
  }
});
test('ADM-T90: /me is exempt from the admin-only 403 assertion', async () => {
  await checkRouteDelivery(fakeApp(manifestOperations, 401, 'UNAUTHORIZED', 200, 'NOT_ADMIN_ONLY'),
    ['GET /api/v1/me'], manifestOperations, false);
});
