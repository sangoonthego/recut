import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import * as admin from '../server/src/modules/admin';

test('ADM-T24: named stuck cutoff uses period.to, exactly 15 elapsed minutes, without mutating shared period', () => {
  assert.equal(typeof admin.jobStuckCutoff, 'function', 'Missing stuck cutoff');
  const period = { range: '24h' as const, from: new Date('2026-10-29T12:00:00Z'), to: new Date('2026-10-30T12:00:00Z') };
  assert.equal(admin.jobStuckCutoff(period).toISOString(), '2026-10-30T11:45:00.000Z');
  assert.equal(admin.jobStuckCutoff({ ...period, to: new Date('2026-10-30T12:00:00.001Z') }).toISOString(), '2026-10-30T11:45:00.001Z');
  assert.equal(period.to.toISOString(), '2026-10-30T12:00:00.000Z');
});
test('ADM-T21: jobs query capability is available without registering overview or any new HTTP route', async t => {
  assert.equal(typeof admin.PostgresAdminStatsReader.prototype.jobStats, 'function', 'Missing jobStats query');
  const id = '00000000-0000-4000-8000-000000000001'; let queries = 0;
  const app = buildFastifyApp({ productProfile: {}, admin: { identity: new admin.AdminIdentityService(), stats: {
    timeseries: async () => ({ metric: 'jobs_created', range: '24h', points: [] }),
    jobStats: async () => { queries++; throw new Error('No overview route should call jobs query'); },
  } } } as unknown as FastifyAppServices,
    { mode: 'dev', verifier: { verify: async () => ({ kind: 'verified', principal: { subject: id } }) },
      userRepository: { findOrProvisionUser: async () => ({ id, role: 'admin', status: 'active' }) } }, false);
  t.after(() => app.close()); await app.ready();
  assert.equal(app.hasRoute({ method: 'GET', url: '/api/v1/admin/stats/overview' }), false);
  const response = await app.inject({ url: '/api/v1/admin/stats/overview', headers: { authorization: 'Bearer fixture' } });
  assert.equal(response.statusCode, 404); assert.equal(queries, 0);
});
