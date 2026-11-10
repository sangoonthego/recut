import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import { AdminIdentityService } from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import contract from '../contracts/schemas/admin.json';

const id = '00000000-0000-4000-8000-000000000001';
const headers = { authorization: 'Bearer fixture' };
const createdAt = '2026-10-31T00:00:00.000Z';
const job = { id, projectId: id, ownerUserId: id, jobType: 'CONTROL_SCRIPT', status: 'QUEUED', stage: null,
  attempt: 0, maxAttempts: 3, errorCode: null, createdAt, startedAt: null, completedAt: null };
const run = { id, projectId: id, jobId: null, capability: null, provider: null, model: null, promptVersion: null,
  status: null, provenance: 'unknown', latencyMs: null, errorCode: null, createdAt, completedAt: null };
const definitions = [
  { key: 'jobs', schema: 'AdminJobPage', rowSchema: 'AdminJobRow', row: job },
  { key: 'ai-runs', schema: 'AdminAiRunPage', rowSchema: 'AdminAiRunRow', row: run },
] as const;
function fixture(extra?: Record<string, unknown>, present = ['jobs', 'aiRuns']) {
  const calls: { route: string; query: unknown }[] = [];
  const service = (route: string, row: object) => ({ list: async (query: { page: number; pageSize: number }) => {
    calls.push({ route, query }); return { items: [{ ...row, ...extra }], page: query.page, pageSize: query.pageSize, total: 7 };
  } });
  const services = { productProfile: {}, admin: { identity: new AdminIdentityService(),
    ...(present.includes('jobs') ? { jobs: service('jobs', job) } : {}),
    ...(present.includes('aiRuns') ? { aiRuns: service('ai-runs', run) } : {}),
  } } as unknown as FastifyAppServices;
  const app = buildFastifyApp(services, { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: id } }) },
    userRepository: { findOrProvisionUser: async () => ({ id, role: 'admin', status: 'active', email: 'actor@example.test' }) } }, false);
  return { app, calls };
}
test('ADM-T61: both HTTP pages have exactly schema metadata keys and pass send validation', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const d of definitions) {
    const response = await f.app.inject({ url: '/api/v1/admin/' + d.key, headers });
    assert.equal(response.statusCode, 200); validateContract(d.schema, response.json());
    assert.deepEqual(response.json(), { items: [d.row], page: 1, pageSize: 20, total: 7 });
    assert.deepEqual(Object.keys(response.json().items[0]).sort(), Object.keys(contract.$defs[d.rowSchema].properties).sort());
  }
  assert.deepEqual(f.calls, [{ route: 'jobs', query: { page: 1, pageSize: 20 } }, { route: 'ai-runs', query: { page: 1, pageSize: 20 } }]);
});
test('ADM-T60/T79: filters, exact empty strings and sub-microsecond UTC bounds reach services unchanged', async t => {
  const f = fixture(); t.after(() => f.app.close());
  const from = '2031-01-01t00:00:00.0000004Z', to = '2031-01-01T00:00:00.0000014Z';
  const common = { from, to, page: '2', pageSize: '100' };
  for (const [route, filters] of [['jobs', { type: 'CONTROL_SCRIPT', status: 'FAILED_FINAL', userId: id }],
    ['ai-runs', { capability: '', provider: ' A_% ', status: 'succeeded' }]] as const) {
    const response = await f.app.inject({ url: '/api/v1/admin/' + route + '?' + new URLSearchParams({ ...common, ...filters }), headers });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(f.calls.at(-1), { route, query: { ...filters, from, to, page: 2, pageSize: 100 } });
  }
});
test('ADM-T60/T79: every invalid query is safe 422 before either service is called', async t => {
  const f = fixture(); t.after(() => f.app.close());
  const common = ['unknown=x', 'page=0', 'page=-1', 'page=1.5', 'page=1e2', 'page=01', 'page=', 'page=true',
    'pageSize=0', 'pageSize=-1', 'pageSize=101', 'pageSize=NaN', 'page=9007199254740992', 'page=9007199254740991&pageSize=100',
    'page=1&page=2', 'pageSize=20&pageSize=20', 'page[x]=1', 'status=x', 'status=', 'status=%00', 'status=x&status=x',
    'from=2026-02-30T00:00:00Z', 'from=0000-01-01T00:00:00Z', 'from=2026-10-31T24:00:00Z', 'from=bad',
    'to=2026-10-31T00:00:00z', 'from=2026-10-31T00:00:00%2B07:00', 'from=2026-10-31', 'from=%00',
    'from=2026-10-31T00:00:00Z&from=2026-10-31T00:00:00Z', 'to=x&to=x',
    'from=2026-10-31T00:00:00Z&to=2026-10-31T00:00:00Z', 'from=2026-11-01T00:00:00Z&to=2026-10-31T00:00:00Z',
    'from=2026-10-31T00:00:00.00000040Z&to=2026-10-31T00:00:00.0000004Z'];
  for (const route of ['jobs', 'ai-runs']) {
    const own = route === 'jobs' ? ['type=PRIVATE', 'type=', 'type=%00', 'type=CONTROL_SCRIPT&type=CONTROL_SCRIPT',
      'userId=x', 'userId=', 'userId=%00', `userId=${id}&userId=${id}`, 'capability=x']
      : ['status=SUCCEEDED', 'capability=%00', 'provider=a%00b', 'capability=a&capability=b', 'provider=a&provider=a', 'userId=' + id];
    for (const query of [...common, ...own]) {
      const response = await f.app.inject({ url: '/api/v1/admin/' + route + '?' + query, headers });
      assert.equal(response.statusCode, 422, route + '?' + query); assert.equal(response.json().code, 'VALIDATION_ERROR');
      assert.deepEqual(response.json().details, {});
    }
  }
  assert.deepEqual(f.calls, []);
});
test('ADM-T61: invalid service DTOs including private fields fail closed through send', async t => {
  for (const extra of [{ payload: 'PRIVATE_SENTINEL' }, { jobType: 'PRIVATE_UNKNOWN_JOB' }, { attempt: -1 }]) {
    const f = fixture(extra); t.after(() => f.app.close());
    for (const d of definitions) {
      const response = await f.app.inject({ url: '/api/v1/admin/' + d.key, headers });
      assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR'); assert.deepEqual(response.json().details, {});
      assert.ok(!response.body.includes('PRIVATE')); assert.ok(!response.body.includes('payload'));
    }
  }
});
test('ADM-T86: optional jobs and aiRuns capabilities register independently', async t => {
  for (const present of [[], ['jobs'], ['aiRuns']]) {
    const f = fixture(undefined, present); t.after(() => f.app.close()); await f.app.ready();
    assert.equal(f.app.hasRoute({ method: 'GET', url: '/api/v1/admin/jobs' }), present.includes('jobs'));
    assert.equal(f.app.hasRoute({ method: 'GET', url: '/api/v1/admin/ai-runs' }), present.includes('aiRuns'));
  }
});
