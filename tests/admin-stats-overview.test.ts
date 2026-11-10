import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';
import type { OverviewQueries, AdminOverviewReader, JobsStats, StatsPeriod } from '../server/src/modules/admin';

const now = new Date('2026-10-30T12:00:00Z');
const core = { users: { total: 1, newInRange: 0, disabled: 0, activeInRange: 0, byRole: { marketer: 0, reviewer: 0, admin: 1 } },
  projects: { total: 0, newInRange: 0, byStatus: {} } };
const emptyJobs: JobsStats = { byType: [], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: null };
const headers = { authorization: 'Bearer fixture' }, id = '00000000-0000-4000-8000-000000000001';
function fixture(jobs: JobsStats = emptyJobs) {
  const events: string[] = [], periods: StatsPeriod[] = []; let clockCalls = 0, busy = false;
  const observe = async <T>(name: string, period: StatsPeriod, value: T): Promise<T> => {
    assert.equal(busy, false, 'overview reads must be sequential'); busy = true; events.push(name); periods.push(period);
    await Promise.resolve(); busy = false; return value;
  };
  const queries: OverviewQueries = { userAndProjectStats: p => observe('core', p, core), jobStats: p => observe('jobs', p, jobs), aiRunStats: p => observe('ai', p, []) };
  const reader: AdminOverviewReader = { withOverviewSnapshot: async action => { events.push('begin'); const result = await action(queries); events.push('commit'); return result; } };
  const service = typeof admin.GetOverview === 'function' ? new admin.GetOverview(reader, () => { clockCalls++; return new Date(now); })
    : { execute: async () => { throw new Error('Missing GetOverview'); } };
  const app = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService(), overview: service } } as unknown as FastifyAppServices,
    { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: id } }) },
      userRepository: { findOrProvisionUser: async () => ({ id, role: 'admin', status: 'active' }) } }, false);
  return { app, service, events, periods, clockCalls: () => clockCalls };
}
test('ADM-T20/T21: GetOverview clock once, one shared period, sequential snapshot reads; generatedAt equals to', async t => {
  assert.equal(typeof admin.GetOverview, 'function', 'Missing GetOverview');
  const f = fixture(); t.after(() => f.app.close()); const result = await f.service.execute('7d');
  assert.equal(f.clockCalls(), 1); assert.deepEqual(f.events, ['begin', 'core', 'jobs', 'ai', 'commit']);
  assert.equal(f.periods.length, 3); assert.equal(f.periods[0], f.periods[1]); assert.equal(f.periods[1], f.periods[2]);
  assert.equal(f.periods[0].from.toISOString(), '2026-10-23T12:00:00.000Z'); assert.equal(f.periods[0].to.toISOString(), now.toISOString());
  assert.deepEqual(result, { range: '7d', from: '2026-10-23T12:00:00.000Z', to: now.toISOString(), generatedAt: now.toISOString(), ...core, jobs: emptyJobs, aiRuns: [] });
  validateContract('AdminOverview', result);
});
test('ADM-T29: overview strict range validation fails before clock or snapshot reader', async t => {
  const f = fixture(); t.after(() => f.app.close());
  for (const query of ['', 'range=', 'range=week', 'range=24h&range=7d', 'range=24h&range=24h', 'range=24h&metric=users_created',
    'metric=users_created', 'range=24h&extra=1', 'range=24h&page=1']) {
    const response = await f.app.inject({ url: '/api/v1/admin/stats/overview?' + query, headers });
    assert.equal(response.statusCode, 422, query); assert.equal(response.json().code, 'VALIDATION_ERROR'); assert.deepEqual(response.json().details, {});
  }
  assert.equal(f.clockCalls(), 0); assert.deepEqual(f.events, []);
});
test('ADM-T20/T21: overview returns 200 canonical DTO for all ranges, no token/cost fields', async t => {
  for (const range of ['24h', '7d', '30d']) {
    const f = fixture(); t.after(() => f.app.close());
    const response = await f.app.inject({ url: '/api/v1/admin/stats/overview?range=' + range, headers });
    assert.equal(response.statusCode, 200); validateContract('AdminOverview', response.json()); assert.equal(response.json().range, range);
    assert.equal(response.json().generatedAt, response.json().to); assert.equal(f.clockCalls(), 1);
    assert.ok(!/token|cost/i.test(response.body));
  }
});
test('BE-08 unknown job_type propagates to send and produces safe 500 without filtering', async t => {
  const f = fixture({ ...emptyJobs, byType: [{ jobType: 'PRIVATE_UNKNOWN_JOB', byStatus: { QUEUED: 1 }, successRate: null, waitMs: null, runMs: null }] });
  t.after(() => f.app.close()); const response = await f.app.inject({ url: '/api/v1/admin/stats/overview?range=24h', headers });
  assert.equal(response.statusCode, 500); assert.equal(response.json().code, 'INTERNAL_ERROR'); assert.deepEqual(response.json().details, {});
  assert.ok(!response.body.includes('PRIVATE_UNKNOWN_JOB')); assert.deepEqual(f.events, ['begin', 'core', 'jobs', 'ai', 'commit']);
});
test('Overview route is mounted only with dedicated overview service; stats alone keeps BE-07/08 boundary', async t => {
  const app = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService(), stats: { timeseries: async () => ({ metric: 'jobs_created', range: '24h', points: [] }) } } } as unknown as FastifyAppServices, new Map(), false);
  t.after(() => app.close()); await app.ready(); assert.equal(app.hasRoute({ method: 'GET', url: '/api/v1/admin/stats/overview' }), false);
});
