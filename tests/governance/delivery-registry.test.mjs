import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { contractDigest, publicOperationInventory, assertRouteCoverage, scanServerRoutes } from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const publicDocument = JSON.parse(read('contracts/openapi/public.json'));
const manifest = JSON.parse(read('contracts/frozen/control-script-v1.json'));
const deliveryRegistry = JSON.parse(read('contracts/delivery-registry.json'));
const clone = value => structuredClone(value);

function parseFastifyRoutes(text, file = 'routes.ts') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const routes = [];
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.expression.getText(source) === 'app'
      && ['get', 'post', 'put', 'patch', 'delete'].includes(node.expression.name.text)
      && ts.isStringLiteral(node.arguments[0])) {
      routes.push(`${node.expression.name.text.toUpperCase()} ${node.arguments[0].text.replace(/:(\w+)/g, '{$1}')}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return routes;
}

const allCanonicalServerRoutes = scanServerRoutes(root, parseFastifyRoutes);

function withTempServerTree(moduleRoutesMap, fn) {
  const tempRoot = mkdtempSync(join(tmpdir(), 'recut-delivery-registry-'));
  try {
    mkdirSync(join(tempRoot, 'server/src/modules/control-script/adapters/inbound/http'), { recursive: true });
    writeFileSync(join(tempRoot, 'server/src/fastify-app.ts'), read('server/src/fastify-app.ts'));
    writeFileSync(
      join(tempRoot, 'server/src/modules/control-script/adapters/inbound/http/routes.ts'),
      read('server/src/modules/control-script/adapters/inbound/http/routes.ts'),
    );
    for (const [moduleName, routeSource] of Object.entries(moduleRoutesMap)) {
      const dir = join(tempRoot, `server/src/modules/${moduleName}/adapters/inbound/http`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'routes.ts'), routeSource);
    }
    return fn(tempRoot);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

function makePlannedOperation(taskId = 'PM-CONTRACT-01', operationId = 'getProductMediaState') {
  const op = clone(publicDocument.paths['/api/v1/projects/{projectId}'].get);
  op.operationId = operationId;
  op.summary = 'Planned product media operation fixture';
  op['x-recut-delivery'] = {
    taskId,
    status: 'contract-only',
  };
  return op;
}

test('REG-TC-001: empty registry => inventory identical (21/5) and all existing governance checks pass unchanged', () => {
  assert.deepEqual(deliveryRegistry, { entries: [] });
  const defaultInventory = publicOperationInventory(publicDocument, manifest);
  const explicitEmptyInventory = publicOperationInventory(publicDocument, manifest, undefined, { entries: [] });
  assert.deepEqual(explicitEmptyInventory, defaultInventory);
  assert.equal(defaultInventory.implemented.length, 21);
  assert.equal(defaultInventory.contractOnly.length, 5);
  assertRouteCoverage(allCanonicalServerRoutes, publicDocument, manifest, undefined, { entries: [] });
});

test('REG-TC-002: planned operation with matching digest => contract-only, no route required', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  doc.paths[path] = { get: plannedOp };
  const digest = contractDigest(plannedOp);
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest,
          },
        ],
      },
    ],
  };

  const inventory = publicOperationInventory(doc, manifest, undefined, registry);
  assert.equal(inventory.implemented.length, 21);
  assert.equal(inventory.contractOnly.length, 6);
  assert.ok(inventory.contractOnly.includes(`GET ${path}`));
  assert.doesNotThrow(() => assertRouteCoverage(allCanonicalServerRoutes, doc, manifest, undefined, registry));
});

test('REG-TC-003: marker without a registry entry => Unreviewed contract-only operation', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  doc.paths[path] = { get: makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState') };

  assert.throws(
    () => publicOperationInventory(doc, manifest, undefined, { entries: [] }),
    /Unreviewed contract-only operation: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );
});

test('REG-TC-004: operation changed after review (digest mismatch) => rejected', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  const reviewedDigest = contractDigest(plannedOp);
  plannedOp.summary = 'Mutated summary after review';
  doc.paths[path] = { get: plannedOp };

  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest: reviewedDigest,
          },
        ],
      },
    ],
  };

  assert.throws(
    () => publicOperationInventory(doc, manifest, undefined, registry),
    /Unreviewed contract-only operation: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );
});

test('REG-TC-005: registry entry for an operation absent from public.json => rejected', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest: contractDigest(plannedOp),
          },
        ],
      },
    ],
  };

  assert.throws(
    () => publicOperationInventory(doc, manifest, undefined, registry),
    /Unreviewed contract-only operation: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );
});

test('REG-TC-006: marker removed but no route => Missing implemented route', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  const deliveredOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  delete deliveredOp['x-recut-delivery'];
  doc.paths[path] = { get: deliveredOp };

  const inventory = publicOperationInventory(doc, manifest, undefined, { entries: [] });
  assert.equal(inventory.implemented.length, 22);
  assert.ok(inventory.implemented.includes(`GET ${path}`));
  assert.throws(
    () => assertRouteCoverage(allCanonicalServerRoutes, doc, manifest, undefined, { entries: [] }),
    /Missing implemented route: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );
});

test('REG-TC-007: module route without a contract => Uncontracted route', () => {
  withTempServerTree({
    'product-media': `
      export function registerProductMediaRoutes(app) {
        app.post('/api/v1/projects/:projectId/uncontracted-module-route', async () => {});
      }
    `,
  }, tempRoot => {
    const scannedRoutes = scanServerRoutes(tempRoot, parseFastifyRoutes);
    assert.throws(
      () => assertRouteCoverage(scannedRoutes, publicDocument, manifest, undefined, { entries: [] }),
      /Uncontracted route: POST \/api\/v1\/projects\/\{projectId\}\/uncontracted-module-route/,
    );
  });
});

test('REG-TC-008: delivered operation whose route lives in a module routes.ts => accepted', () => {
  const doc = clone(publicDocument);
  const path = '/api/v1/projects/{projectId}/product-media';
  const deliveredOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  delete deliveredOp['x-recut-delivery'];
  doc.paths[path] = { get: deliveredOp };

  withTempServerTree({
    'product-media': `
      export function registerProductMediaRoutes(app) {
        app.get('/api/v1/projects/:projectId/product-media', async () => {});
      }
    `,
  }, tempRoot => {
    const scannedRoutes = scanServerRoutes(tempRoot, parseFastifyRoutes);
    const inventory = publicOperationInventory(doc, manifest, undefined, { entries: [] });
    assert.equal(inventory.implemented.length, 22);
    assert.equal(inventory.contractOnly.length, 5);
    assert.doesNotThrow(() => assertRouteCoverage(scannedRoutes, doc, manifest, undefined, { entries: [] }));
  });
});
