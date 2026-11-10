import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  contractDigest,
  publicOperationInventory,
  assertRouteCoverage,
  scanServerRoutes,
} from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const readJson = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const publicDocument = readJson('contracts/openapi/public.json');
const manifest = readJson('contracts/frozen/control-script-v1.json');
const deliveryRegistry = readJson('contracts/delivery-registry.json');
const clone = value => structuredClone(value);

const TASK_ID = 'CONTRACT-ASSET-CONTENT-01';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const OP_PATH = '/api/v1/assets/{assetId}/content';
const OP_KEY = `GET ${OP_PATH}`;
const errorRef = '../schemas/foundation.json#/$defs/Error';

const operation = () => publicDocument.paths[OP_PATH]?.get;
const entries = () => deliveryRegistry.entries.filter(entry => entry.taskId === TASK_ID);
const isPlanned = () => operation()?.['x-recut-delivery'] !== undefined;

function parseFastifyRoutes(text, file = 'routes.ts') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const routes = [];
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.expression.getText(source) === 'app'
      && METHODS.includes(node.expression.name.text)
      && ts.isStringLiteral(node.arguments[0])) {
      routes.push(`${node.expression.name.text.toUpperCase()} ${node.arguments[0].text.replace(/:(\w+)/g, '{$1}')}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return routes;
}

test('ACC-TC-001: getAssetContent has the exact method, path and operationId and is read-only', () => {
  const op = operation();
  assert.ok(op, `Missing GET ${OP_PATH}`);
  assert.equal(op.operationId, 'getAssetContent');
  assert.equal(op.summary, 'Resolve an asset by id and return its original bytes');
  assert.equal(Object.keys(publicDocument.paths[OP_PATH]).join(','), 'get', 'only GET is declared');
  assert.equal(op.requestBody, undefined);
  const ids = Object.values(publicDocument.paths).flatMap(item => Object.values(item).map(o => o?.operationId));
  assert.equal(ids.filter(id => id === 'getAssetContent').length, 1, 'operationId must be unique');
});

test('ACC-TC-002: bearer security is inherited and assetId is a required path parameter typed by foundation Id', () => {
  const op = operation();
  assert.ok(op);
  assert.equal(op.security, undefined, 'default bearer security is inherited');
  assert.deepEqual(publicDocument.security, [{ bearerAuth: [] }]);
  assert.deepEqual(op.parameters, [{
    name: 'assetId', in: 'path', required: true, schema: { $ref: '../schemas/foundation.json#/$defs/Id' },
  }]);
});

test('ACC-TC-003: 200 returns original image bytes with documented integrity and no-store headers', () => {
  const ok = operation()?.responses?.['200'];
  assert.ok(ok, 'Missing 200 response');
  assert.equal(ok.description, 'Original asset bytes');
  assert.deepEqual(Object.keys(ok.content).sort(), ['image/jpeg', 'image/png', 'image/webp']);
  for (const [type, media] of Object.entries(ok.content)) {
    assert.deepEqual(media.schema, { type: 'string', format: 'binary' }, type);
  }
  const headers = ok.headers;
  assert.deepEqual(Object.keys(headers).sort(),
    ['Cache-Control', 'ETag', 'X-Content-SHA256', 'X-Content-Type-Options']);
  const sha = headers['X-Content-SHA256'];
  assert.equal(sha.schema.type, 'string');
  assert.equal(sha.schema.pattern, '^[a-f0-9]{64}$');
  assert.match(sha.description, /SHA-256 of the original bytes/);
  assert.match(sha.description, /sha256 in GenerationContext/);
  for (const name of ['ETag', 'Cache-Control', 'X-Content-Type-Options']) {
    assert.equal(headers[name].schema.type, 'string', name);
    assert.ok(headers[name].description.length > 0, name);
  }
  assert.match(headers['Cache-Control'].description, /private, no-store/);
  assert.match(headers['X-Content-Type-Options'].description, /nosniff/);
});

test('ACC-TC-004: 401, 404, 500 and default carry the documented error envelopes and codes', () => {
  const op = operation();
  assert.ok(op);
  assert.deepEqual(Object.keys(op.responses).sort(), ['200', '401', '404', '500', 'default']);
  for (const status of ['401', '404', '500', 'default']) {
    assert.equal(op.responses[status].content['application/json'].schema.$ref, errorRef, status);
  }
  assert.deepEqual(op.responses['401']['x-recut-error-codes'], ['UNAUTHORIZED']);
  assert.deepEqual(op.responses['404']['x-recut-additional-error-codes'], ['NOT_FOUND']);
  assert.deepEqual(op.responses['500']['x-recut-additional-error-codes'], ['ASSET_INTEGRITY_FAILED']);
  for (const phrase of ['missing', 'not owned', 'not ready', 'deleted', 'not-an-image', 'indistinguishable']) {
    assert.ok(op.responses['404'].description.includes(phrase), `404 description must mention "${phrase}"`);
  }
  assert.match(op.responses['500'].description, /no longer match the recorded SHA-256/);
  assert.match(op.responses['500'].description, /never sent/);
});

test('ACC-TC-005: registry entry is lifecycle-consistent and its digest equals the live operation digest', () => {
  const found = entries();
  assert.equal(found.length, 1, 'exactly one registry entry');
  const [entry] = found;
  assert.ok(['planned', 'delivered'].includes(entry.status));
  assert.deepEqual(entry.definitions, {});
  assert.deepEqual(entry.components, { public: {}, internal: {} });
  assert.equal(entry.operations.length, 1);
  assert.deepEqual(entry.operations, [{
    method: 'GET', path: OP_PATH, operationId: 'getAssetContent', digest: contractDigest(operation()),
  }]);
  if (entry.status === 'planned') {
    assert.deepEqual(operation()['x-recut-delivery'], { taskId: TASK_ID, status: 'contract-only' });
  } else {
    assert.equal(operation()['x-recut-delivery'], undefined, 'delivered operation carries no marker');
  }
  assert.equal(isPlanned(), entry.status === 'planned');
});

test('ACC-TC-006: inventory counts are derived; planned needs no route, delivered requires its route', () => {
  const allOperations = Object.entries(publicDocument.paths).flatMap(([path, item]) => Object.keys(item)
    .filter(method => METHODS.includes(method)).map(method => `${method.toUpperCase()} ${path}`));
  const plannedKeys = deliveryRegistry.entries.filter(e => e.status === 'planned')
    .flatMap(e => e.operations.map(op => `${op.method} ${op.path}`));
  const markedContractOnly = allOperations.filter(key => {
    const [method, path] = key.split(' ');
    return publicDocument.paths[path][method.toLowerCase()]['x-recut-delivery']?.status === 'contract-only';
  });
  const routes = scanServerRoutes(root, parseFastifyRoutes);
  const inventory = publicOperationInventory(publicDocument, manifest, undefined, deliveryRegistry);
  assert.equal(inventory.contractOnly.length, new Set([...markedContractOnly, ...plannedKeys]).size);
  assert.equal(inventory.implemented.length, allOperations.length - inventory.contractOnly.length - inventory.adminPlanned.length);
  assert.doesNotThrow(() => assertRouteCoverage(routes, publicDocument, manifest, undefined, deliveryRegistry));

  const [entry] = entries();
  if (entry.status === 'planned') {
    assert.ok(inventory.contractOnly.includes(OP_KEY));
    assert.ok(!inventory.implemented.includes(OP_KEY));
    assert.doesNotThrow(() => assertRouteCoverage(routes.filter(r => r !== OP_KEY),
      publicDocument, manifest, undefined, deliveryRegistry), 'planned operation needs no route');
    assert.doesNotThrow(() => assertRouteCoverage([...routes.filter(r => r !== OP_KEY), OP_KEY],
      publicDocument, manifest, undefined, deliveryRegistry), 'planned operation may have a route');
  } else {
    assert.ok(inventory.implemented.includes(OP_KEY));
    assert.ok(routes.includes(OP_KEY), 'the delivered operation must have a live route');
    assert.throws(() => assertRouteCoverage(routes.filter(r => r !== OP_KEY),
      publicDocument, manifest, undefined, deliveryRegistry), /Missing implemented route: GET \/api\/v1\/assets\/\{assetId\}\/content/);
  }

  // Hermetic clones: the opposite lifecycle state is evaluated without touching real files.
  const plannedDocument = clone(publicDocument);
  plannedDocument.paths[OP_PATH].get['x-recut-delivery'] = { taskId: TASK_ID, status: 'contract-only' };
  const plannedRegistry = clone(deliveryRegistry);
  const plannedEntry = plannedRegistry.entries.find(e => e.taskId === TASK_ID);
  plannedEntry.status = 'planned';
  plannedEntry.operations[0].digest = contractDigest(plannedDocument.paths[OP_PATH].get);
  const plannedInventory = publicOperationInventory(plannedDocument, manifest, undefined, plannedRegistry);
  assert.ok(plannedInventory.contractOnly.includes(OP_KEY));
  assert.ok(!plannedInventory.implemented.includes(OP_KEY));
  assert.doesNotThrow(() => assertRouteCoverage(routes.filter(r => r !== OP_KEY),
    plannedDocument, manifest, undefined, plannedRegistry));
  assert.doesNotThrow(() => assertRouteCoverage([...routes.filter(r => r !== OP_KEY), OP_KEY],
    plannedDocument, manifest, undefined, plannedRegistry));

  const deliveredDocument = clone(publicDocument);
  delete deliveredDocument.paths[OP_PATH].get['x-recut-delivery'];
  const deliveredRegistry = clone(deliveryRegistry);
  const deliveredEntry = deliveredRegistry.entries.find(e => e.taskId === TASK_ID);
  deliveredEntry.status = 'delivered';
  deliveredEntry.operations[0].digest = contractDigest(deliveredDocument.paths[OP_PATH].get);
  const deliveredInventory = publicOperationInventory(deliveredDocument, manifest, undefined, deliveredRegistry);
  assert.ok(deliveredInventory.implemented.includes(OP_KEY));
  assert.throws(() => assertRouteCoverage(routes.filter(r => r !== OP_KEY),
    deliveredDocument, manifest, undefined, deliveredRegistry), /Missing implemented route/);
  assert.doesNotThrow(() => assertRouteCoverage([...routes.filter(r => r !== OP_KEY), OP_KEY],
    deliveredDocument, manifest, undefined, deliveredRegistry));
});

test('ACC-TC-007: foundation, generation-context, export, product-media schemas and frozen manifests are byte-identical to HEAD', () => {
  const guarded = [
    'contracts/schemas/foundation.json',
    'contracts/schemas/generation-context-v1.json',
    'contracts/schemas/generation-context-export-v1.json',
    'contracts/schemas/product-media-v1.json',
  ];
  const diff = execFileSync('git', ['-C', root, 'diff', 'HEAD', '--stat', '--', ...guarded, 'contracts/frozen/'],
    { encoding: 'utf8' });
  assert.equal(diff.trim(), '', 'frozen sources must have zero diff against HEAD');
  const normalize = buffer => buffer.toString('utf8').replace(/\r\n/g, '\n');
  for (const path of guarded) {
    const head = execFileSync('git', ['-C', root, 'show', `HEAD:${path}`], { encoding: 'buffer', maxBuffer: 1 << 26 });
    assert.equal(normalize(readFileSync(resolve(root, path))), normalize(head), path);
  }
});
