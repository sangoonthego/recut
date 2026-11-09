import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { StatsPeriod, StatsMetric } from '../server/src/modules/admin/domain/statistics';

const actorId = '00000000-0000-4000-8000-000000000001';
const headers = { authorization: 'Bearer fixture' };
const now = new Date('2026-10-30T12:34:56.789Z');
function fixture(points = [{ date: '2026-10-30', value: 2 }]) {
  const calls: { metric: StatsMetric; period: StatsPeriod }[] = []; let clockCalls = 0;
  const reader = { timeseries: async (metric: StatsMetric, period: StatsPeriod) => { calls.push({ metric, period }); return points; } };
  const service = typeof admin.AdminStatsService === 'function'
    ? new admin.AdminStatsService(reader, () => { clockCalls++; return new Date(now); }) : reader;
  const app = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService(), stats: service } } as unknown as FastifyAppServices,
    { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: actorId } }) },
      userRepository: { findOrProvisionUser: async () => ({ id: actorId, role: 'admin', status: 'active' }) } }, false);
  return { app, calls, clockCalls: () => clockCalls };
}
test('ADM-T27: shared sliding period samples the injected clock once; exact elapsed 24h/7d/30d bounds', () => {
  assert.equal(typeof admin.statisticsPeriod, 'function', 'Missing shared stats period');
  for (const [range, from] of [['24h', '2026-10-29T12:34:56.789Z'], ['7d', '2026-10-23T12:34:56.789Z'],
    ['30d', '2026-09-30T12:34:56.789Z']] as const) {
    let calls = 0; const clockValue = new Date(now);
    const period = admin.statisticsPeriod(range, () => { calls++; return clockValue; });
    assert.equal(calls, 1); assert.equal(period.from.toISOString(), from); assert.equal(period.to.toISOString(), now.toISOString());
    assert.equal(period.range, range); assert.notEqual(period.to, clockValue, 'capture clock value rather than mutable reference');
  }
});
test('ADM-T27/T29: HTTP accepts all metric/range enums, passes injected bounds, and validates sparse AdminTimeseries', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const metric of ['users_created', 'projects_created', 'jobs_created', 'jobs_failed'] as const) {
    for (const [range, from] of [['24h', '2026-10-29T12:34:56.789Z'], ['7d', '2026-10-23T12:34:56.789Z'],
      ['30d', '2026-09-30T12:34:56.789Z']] as const) {
      const response = await f.app.inject({ url: `/api/v1/admin/stats/timeseries?metric=${metric}&range=${range}`, headers });
      assert.equal(response.statusCode, 200); validateContract('AdminTimeseries', response.json());
      assert.deepEqual(response.json(), { metric, range, points: [{ date: '2026-10-30', value: 2 }] });
      assert.deepEqual(f.calls.at(-1), { metric, period: { range, from: new Date(from), to: now } });
    }
  }
  assert.equal(f.clockCalls(), 12);
});
test('ADM-T29: missing/unknown/repeated/invalid params fail safe422 before clock or reader', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const query of ['', 'metric=users_created', 'range=24h', 'metric=other&range=24h', 'metric=users_created&range=week',
    'metric=&range=24h', 'metric=users_created&range=', 'metric=users_created&range=24h&extra=1',
    'metric=users_created&metric=jobs_created&range=24h', 'metric=users_created&metric=users_created&range=24h',
    'metric=users_created&range=24h&range=7d', 'metric=users_created&range=24h&page=1']) {
    const response = await f.app.inject({ url: '/api/v1/admin/stats/timeseries?' + query, headers });
    assert.equal(response.statusCode, 422, query); assert.equal(response.json().code, 'VALIDATION_ERROR'); assert.deepEqual(response.json().details, {});
  }
  assert.deepEqual(f.calls, []); assert.equal(f.clockCalls(), 0);
});
test('ADM-T20: no data returns valid sparse empty points', async t => {
  const f = fixture([]); t.after(() => f.app.close());
  const response = await f.app.inject({ url: '/api/v1/admin/stats/timeseries?metric=users_created&range=24h', headers });
  assert.equal(response.statusCode, 200); assert.deepEqual(response.json(), { metric: 'users_created', range: '24h', points: [] });
});
test('ADM-T28: malformed date/count from reader is rejected by send schema validation', async t => {
  for (const points of [[{ date: '2026-02-30', value: 1 }], [{ date: '2026-10-30', value: -1 }]]) {
    const f = fixture(points); t.after(() => f.app.close());
    const response = await f.app.inject({ url: '/api/v1/admin/stats/timeseries?metric=users_created&range=24h', headers });
    assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR'); assert.deepEqual(response.json().details, {});
  }
});
test('ADM-T86: timeseries is optional and overview remains unregistered even when stats is supplied', async t => {
  const withStats = fixture(); t.after(() => withStats.app.close()); await withStats.app.ready();
  assert.equal(withStats.app.hasRoute({ method: 'GET', url: '/api/v1/admin/stats/timeseries' }), true);
  assert.equal(withStats.app.hasRoute({ method: 'GET', url: '/api/v1/admin/stats/overview' }), false);
  const response = await withStats.app.inject({ url: '/api/v1/admin/stats/overview', headers }); assert.equal(response.statusCode, 404);
  const without = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService() } } as unknown as FastifyAppServices, new Map(), false);
  t.after(() => without.close()); await without.ready();
  assert.equal(without.hasRoute({ method: 'GET', url: '/api/v1/admin/stats/timeseries' }), false);
});

