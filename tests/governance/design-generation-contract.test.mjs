import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { tsImport } from 'tsx/esm/api';
import { publicOperationInventory, runContracts } from '../../scripts/contracts.mjs';

const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const publicDocument = read('contracts/openapi/public.json');
const delivery = read('contracts/delivery-registry.json');
const entry = delivery.entries.find(item => item.taskId === 'DG-CONTRACT-01');

test('DG-C01 Design wire examples, negative cases and generated types pass the canonical contract gate', async () => {
  await runContracts('check');
});

test('DG-C02 Design operations are authenticated and planned, and generated names are isolated', () => {
  const freeze = read('contracts/frozen/control-script-v1.json');
  const inventory = publicOperationInventory(publicDocument, freeze, undefined, delivery);
  assert.equal(entry.status, 'planned');
  assert.equal(entry.operations.length, 15);
  for (const { method, path, operationId } of entry.operations) {
    const operation = publicDocument.paths[path][method.toLowerCase()];
    assert.equal(operation.operationId, operationId);
    assert.deepEqual(operation.security ?? publicDocument.security, [{ bearerAuth: [] }]);
    assert.deepEqual(operation['x-recut-delivery'], {
      taskId: 'DG-CONTRACT-01', schemaVersion: 'design-generation-v1-r1', status: 'contract-only',
    });
    assert.ok(inventory.contractOnly.includes(method + ' ' + path));
    assert.ok(!inventory.implemented.includes(method + ' ' + path));
  }
  const schemas = read('contracts/schemas/design-generation-v1.json').$defs;
  for (const name of Object.keys(schemas)) assert.match(name, /^DesignWire/);
  assert.ok(Object.keys(publicDocument.paths).every(path => !/^\/(?:worker|capabilities)\//.test(path)));
});

test('DG-C03 ordinary Fastify composition registers none of the Design candidate routes', async t => {
  const { buildFastifyApp } = await tsImport('../../server/src/fastify-app.ts', import.meta.url);
  const app = buildFastifyApp({}, new Map([['local-design-contract-test-token', 'owner_1']]),
    false, undefined, { documentation: false });
  t.after(() => app.close());
  await app.ready();
  for (const { method, path } of entry.operations) {
    const url = path.replace(/\{(\w+)\}/g, ':$1');
    assert.equal(app.hasRoute({ method, url }), false, method + ' ' + path);
  }
});
