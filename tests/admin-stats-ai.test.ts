import assert from 'node:assert/strict';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import contract from '../contracts/schemas/admin.json';
import * as admin from '../server/src/modules/admin';
import type { AdminOverviewReader, AiRunStats } from '../server/src/modules/admin';
import { validateContract } from '../contracts/runtime';

test('ADM-T25/T26/T31: AI metadata flows into overview intact, NULL group/rate/measurement retained, no private fields', async () => {
  assert.equal(typeof admin.GetOverview, 'function', 'Missing overview use case');
  const aiRuns: AiRunStats[] = [{ capability: null, provider: null, model: null, provenance: 'unknown', count: 2,
    succeeded: 0, failed: 0, running: 1, unknownStatus: 1, failureRate: null, latencyMs: null }];
  const valid = new Ajv2020({ strict: false }).compile(contract.$defs.AdminOverview.properties.aiRuns); assert.equal(valid(aiRuns), true);
  const reader: AdminOverviewReader = { withOverviewSnapshot: action => action({
    userAndProjectStats: async () => ({ users: { total: 0, newInRange: 0, disabled: 0, activeInRange: 0, byRole: { marketer: 0, reviewer: 0, admin: 0 } }, projects: { total: 0, newInRange: 0, byStatus: {} } }),
    jobStats: async () => ({ byType: [], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: null }), aiRunStats: async () => aiRuns,
  }) };
  const result = await new admin.GetOverview(reader, () => new Date('2026-10-30T12:00:00Z')).execute('24h');
  assert.deepEqual(result.aiRuns, aiRuns); validateContract('AdminOverview', result); assert.ok(!/token|cost|snapshot/i.test(JSON.stringify(result)));
});
