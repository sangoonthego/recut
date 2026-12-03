import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import ts from 'typescript';
import {
  assertGeneratedCurrent,
  contractDigest,
  publicOperationInventory,
  assertRouteCoverage,
  scanServerRoutes,
  validateControlScriptFreeze,
} from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const foundation = JSON.parse(read('contracts/schemas/foundation.json'));
const publicDocument = JSON.parse(read('contracts/openapi/public.json'));
const internalDocument = JSON.parse(read('contracts/openapi/internal-ai.json'));
const manifest = JSON.parse(read('contracts/frozen/control-script-v1.json'));
const deliveryRegistry = JSON.parse(read('contracts/delivery-registry.json'));
const clone = value => structuredClone(value);

// Baseline public document without live delivery registry entries, for testing the delivery registry mechanism in isolation
function makeBaselinePublicDocument() {
  const doc = clone(publicDocument);
  for (const entry of deliveryRegistry.entries ?? []) {
    for (const op of entry.operations ?? []) {
      const m = op.method.toLowerCase();
      if (doc.paths[op.path]?.[m]) {
        delete doc.paths[op.path][m];
        if (Object.keys(doc.paths[op.path]).filter(k => ['get', 'post', 'put', 'patch', 'delete'].includes(k)).length === 0) {
          delete doc.paths[op.path];
        }
      }
    }
    for (const compName of Object.keys(entry.components?.public ?? {})) {
      delete doc.components?.schemas?.[compName];
    }
  }
  return doc;
}
const baselinePublicDoc = makeBaselinePublicDocument();

const emptyRegistry = Object.freeze({ entries: Object.freeze([]) });

// Frozen contract-only labels that need no registry entry: the five Control Script operations plus the
// project-list freeze (GET /api/v1/projects). Planned registry operations are counted on top of this.
const frozenContractOnly = 6;

// Fixed 26-route baseline fixture (21 baseline implemented + 5 Control Script routes) for hermetic route-coverage tests
const baselineServerRoutes = Object.freeze([
  'GET /api/v1/health',
  'POST /api/v1/projects',
  'GET /api/v1/projects/{projectId}',
  'PUT /api/v1/projects/{projectId}/product',
  'GET /api/v1/projects/{projectId}/product',
  'PATCH /api/v1/products/{productId}',
  'POST /api/v1/products/{productId}/product-profile-jobs',
  'GET /api/v1/projects/{projectId}/product-profile',
  'POST /api/v1/projects/{projectId}/product-profile-jobs',
  'GET /api/v1/product-profiles/{profileId}',
  'POST /api/v1/product-profiles/{profileId}/confirm',
  'GET /api/v1/jobs/{jobId}',
  'POST /api/v1/jobs/{jobId}/retry',
  'POST /api/v1/jobs/{jobId}/cancel',
  'GET /api/v1/projects/{projectId}/creative-setup',
  'PUT /api/v1/projects/{projectId}/creative-setup',
  'GET /api/v1/creative-setups/{setupId}',
  'POST /api/v1/creative-setups/{setupId}/confirm',
  'GET /api/v1/projects/{projectId}/creative-angles',
  'POST /api/v1/projects/{projectId}/creative-angles/generate',
  'POST /api/v1/creative-angles/{angleId}/confirm',
  'GET /api/v1/projects/{projectId}/control-script',
  'POST /api/v1/projects/{projectId}/control-scripts/generate',
  'GET /api/v1/control-scripts/{scriptId}',
  'PUT /api/v1/control-scripts/{scriptId}',
  'POST /api/v1/control-scripts/{scriptId}/confirm',
]);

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
  const op = clone(baselinePublicDoc.paths['/api/v1/projects/{projectId}'].get);
  op.operationId = operationId;
  op.summary = 'Planned product media operation fixture';
  op['x-recut-delivery'] = {
    taskId,
    status: 'contract-only',
  };
  return op;
}

function makeDeliveredOperation(operationId = 'getProductMediaState') {
  const op = clone(baselinePublicDoc.paths['/api/v1/projects/{projectId}'].get);
  op.operationId = operationId;
  op.summary = 'Planned product media operation fixture';
  delete op['x-recut-delivery'];
  return op;
}

// --- CONTRACT-REGISTRY-01 cases (updated with status: 'planned' | 'delivered') ---

test('REG-TC-001: empty registry => inventory identical (21 implemented / frozen contract-only) and all existing governance checks pass unchanged', () => {
  assert.ok(Array.isArray(deliveryRegistry.entries));
  assert.deepEqual(
    [...baselineServerRoutes].sort(),
    [
      ...manifest.baseline.publicOperations.map(op => `${op.method} ${op.path}`),
      ...manifest.publicOperations.map(op => `${op.method} ${op.path}`),
    ].sort(),
  );
  const defaultInventory = publicOperationInventory(baselinePublicDoc, manifest, undefined, emptyRegistry);
  const explicitEmptyInventory = publicOperationInventory(baselinePublicDoc, manifest, undefined, { entries: [] });
  assert.deepEqual(explicitEmptyInventory, defaultInventory);
  assert.equal(defaultInventory.implemented.length, 21);
  assert.equal(defaultInventory.contractOnly.length, frozenContractOnly);
  assertRouteCoverage(baselineServerRoutes, baselinePublicDoc, manifest, undefined, emptyRegistry);
  assert.throws(
    () => assertRouteCoverage(
      baselineServerRoutes.filter(route => route !== 'GET /api/v1/health'),
      baselinePublicDoc,
      manifest,
      undefined,
      emptyRegistry,
    ),
    /Missing implemented route: GET \/api\/v1\/health/,
  );
  assert.throws(
    () => assertRouteCoverage(
      [...baselineServerRoutes, 'GET /api/v1/uncontracted-probe'],
      baselinePublicDoc,
      manifest,
      undefined,
      emptyRegistry,
    ),
    /Uncontracted route: GET \/api\/v1\/uncontracted-probe/,
  );
});

test('REG-TC-002: planned operation with matching digest => contract-only, no route required', () => {
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  doc.paths[path] = { get: plannedOp };
  const digest = contractDigest(plannedOp);
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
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
  assert.equal(inventory.contractOnly.length, frozenContractOnly + 1);
  assert.ok(inventory.contractOnly.includes(`GET ${path}`));
  assert.doesNotThrow(() => assertRouteCoverage(baselineServerRoutes, doc, manifest, undefined, registry));
  assert.doesNotThrow(() => assertRouteCoverage([...baselineServerRoutes, `GET ${path}`], doc, manifest, undefined, registry));
});

test('a planned candidate supports isolated FE, BE and AI checks and detects dependent revision drift', async () => {
  const publicCandidate = clone(baselinePublicDoc);
  const internalCandidate = clone(internalDocument);
  const path = '/api/v1/projects/{projectId}/example-draft';
  const taskId = 'EXAMPLE-CONTRACT-01';
  const operation = makePlannedOperation(taskId, 'getExampleDraft');
  const shape = {
    type: 'object', additionalProperties: false,
    properties: { value: { type: 'string' } }, required: ['value'],
  };
  const publicName = 'ExampleCandidateInput';
  const internalName = 'ExampleCandidateCapabilityInput';
  publicCandidate.components.schemas[publicName] = shape;
  internalCandidate.components.schemas[internalName] = clone(shape);
  operation.responses[200].content['application/json'].schema = { $ref: '#/components/schemas/' + publicName };
  publicCandidate.paths[path] = { get: operation };
  const registry = { entries: [{
    taskId, status: 'planned',
    operations: [{ method: 'GET', path, operationId: operation.operationId, digest: contractDigest(operation) }],
    components: { public: { [publicName]: contractDigest(shape) }, internal: { [internalName]: contractDigest(shape) } },
  }] };
  const verify = doc => validateControlScriptFreeze(
    foundation, doc, internalCandidate, manifest, undefined, undefined, undefined, undefined, undefined, registry,
  );
  assert.doesNotThrow(() => verify(publicCandidate));

  const generate = async (name, schema) => astToString(await openapiTS({
    openapi: '3.1.0', info: { title: 'Isolated candidate projection', version: '1' },
    paths: {}, components: { schemas: { [name]: schema } },
  }));
  const publicTypes = await generate(publicName, shape);
  const internalTypes = await generate(internalName, internalCandidate.components.schemas[internalName]);
  const revised = clone(publicCandidate);
  revised.components.schemas[publicName].properties.value.type = 'number';
  assert.throws(() => verify(revised), /Frozen component mapping drift: ExampleCandidateInput/);
  const revisedTypes = await generate(publicName, revised.components.schemas[publicName]);
  assert.throws(() => assertGeneratedCurrent('public candidate', publicTypes, revisedTypes), /types are stale/);

  withTempServerTree({
    example: 'export function registerExampleRoutes(app) { app.get("/api/v1/projects/:projectId/example-draft", async () => {}); }',
  }, root => {
    const routes = scanServerRoutes(root, parseFastifyRoutes);
    const key = 'GET ' + path;
    assert.ok(routes.includes(key));
    assert.doesNotThrow(() => assertRouteCoverage(routes, publicCandidate, manifest, undefined, registry));
    const inventory = publicOperationInventory(publicCandidate, manifest, undefined, registry);
    assert.ok(inventory.contractOnly.includes(key));
    assert.ok(!inventory.implemented.includes(key));
    assert.equal(registry.entries[0].status, 'planned');

    const write = (file, value) => writeFileSync(join(root, file), value);
    write('public.ts', publicTypes);
    write('internal.ts', internalTypes);
    write('frontend.ts', [
      'import type { components } from "./public";',
      'export const value: components["schemas"]["ExampleCandidateInput"] = { value: "candidate" };',
    ].join('\n'));
    write('backend.ts', [
      'import type { components as Public } from "./public";',
      'import type { components as Internal } from "./internal";',
      'export function map(value: Public["schemas"]["ExampleCandidateInput"]): Internal["schemas"]["ExampleCandidateCapabilityInput"] { return value; }',
    ].join('\n'));
    write('ai.ts', [
      'import type { components } from "./internal";',
      'export const compute = (input: components["schemas"]["ExampleCandidateCapabilityInput"]) => input.value.length;',
    ].join('\n'));
    const files = ['frontend.ts', 'backend.ts', 'ai.ts'].map(file => join(root, file));
    const checkTypes = () => ts.getPreEmitDiagnostics(ts.createProgram(files, { noEmit: true, strict: true, types: [] }));
    assert.deepEqual(checkTypes(), []);
    write('public.ts', revisedTypes);
    const affected = checkTypes().map(diagnostic => diagnostic.file?.fileName.split(/[\\/]/).at(-1));
    assert.deepEqual([...new Set(affected)].sort(), ['backend.ts', 'frontend.ts']);
  });
});

test('REG-TC-003: marker without a registry entry => Unreviewed contract-only operation', () => {
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  doc.paths[path] = { get: makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState') };

  assert.throws(
    () => publicOperationInventory(doc, manifest, undefined, emptyRegistry),
    /Unreviewed contract-only operation: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );
});

test('REG-TC-004: operation changed after review (digest mismatch) => rejected', () => {
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  const reviewedDigest = contractDigest(plannedOp);
  plannedOp.summary = 'Mutated summary after review';
  doc.paths[path] = { get: plannedOp };

  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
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
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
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
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const deliveredOp = makeDeliveredOperation('getProductMediaState');
  doc.paths[path] = { get: deliveredOp };
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'delivered',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest: contractDigest(deliveredOp),
          },
        ],
      },
    ],
  };

  const inventory = publicOperationInventory(doc, manifest, undefined, registry);
  assert.equal(inventory.implemented.length, 22);
  assert.ok(inventory.implemented.includes(`GET ${path}`));
  assert.throws(
    () => assertRouteCoverage(baselineServerRoutes, doc, manifest, undefined, registry),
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
      () => assertRouteCoverage(scannedRoutes, baselinePublicDoc, manifest, undefined, emptyRegistry),
      /Uncontracted route: POST \/api\/v1\/projects\/\{projectId\}\/uncontracted-module-route/,
    );
  });
});

test('REG-TC-008: delivered operation whose route lives in a module routes.ts => accepted', () => {
  const doc = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const deliveredOp = makeDeliveredOperation('getProductMediaState');
  doc.paths[path] = { get: deliveredOp };
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'delivered',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest: contractDigest(deliveredOp),
          },
        ],
      },
    ],
  };

  withTempServerTree({
    'product-media': `
      export function registerProductMediaRoutes(app) {
        app.get('/api/v1/projects/:projectId/product-media', async () => {});
      }
    `,
  }, tempRoot => {
    const scannedRoutes = scanServerRoutes(tempRoot, parseFastifyRoutes);
    const inventory = publicOperationInventory(doc, manifest, undefined, registry);
    assert.equal(inventory.implemented.length, 22);
    assert.equal(inventory.contractOnly.length, frozenContractOnly);
    assert.doesNotThrow(() => assertRouteCoverage(scannedRoutes, doc, manifest, undefined, registry));
  });
});

// --- CONTRACT-REGISTRY-02 cases (REG2-TC-001 through REG2-TC-010) ---

test('REG2-TC-001: empty registry => validateControlScriptFreeze passes exactly as before', () => {
  assert.doesNotThrow(() => validateControlScriptFreeze(foundation, baselinePublicDoc, internalDocument, manifest, undefined, undefined, undefined, undefined, undefined, emptyRegistry));
  assert.doesNotThrow(() => validateControlScriptFreeze(
    foundation, baselinePublicDoc, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, { entries: [] },
  ));
});

test('REG2-TC-002: registered planned operation added to public paths => freeze validation PASS and counted contract-only', () => {
  const pub = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  pub.paths[path] = { get: plannedOp };
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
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

  assert.doesNotThrow(() => validateControlScriptFreeze(
    foundation, pub, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, registry,
  ));
  const inventory = publicOperationInventory(pub, manifest, undefined, registry);
  assert.equal(inventory.implemented.length, 21);
  assert.equal(inventory.contractOnly.length, frozenContractOnly + 1);
  assert.ok(inventory.contractOnly.includes(`GET ${path}`));
});

test('REG2-TC-003: same operation WITHOUT a registry entry => Frozen inventory drift: operations', () => {
  const pub = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  pub.paths[path] = { get: makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState') };

  assert.throws(
    () => validateControlScriptFreeze(
      foundation, pub, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, emptyRegistry,
    ),
    /Frozen inventory drift: operations/,
  );
});

test('REG2-TC-004: registered new foundation definition + public component + internal component with matching digests => PASS; missing => Frozen inventory drift', () => {
  const found = clone(foundation);
  const pub = clone(baselinePublicDoc);
  const intl = clone(internalDocument);

  const newDef = {
    type: 'object',
    additionalProperties: false,
    properties: { assetId: { type: 'string' } },
    required: ['assetId'],
  };
  const newPubComp = { $ref: '../schemas/foundation.json#/$defs/ProductMediaAsset' };
  const newIntlComp = {
    type: 'object',
    additionalProperties: false,
    properties: { mediaCheck: { type: 'boolean' } },
    required: ['mediaCheck'],
  };

  found.$defs.ProductMediaAsset = newDef;
  pub.components.schemas.ProductMediaAsset = newPubComp;
  intl.components.schemas.InternalMediaProbe = newIntlComp;

  const fullRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [],
        definitions: {
          ProductMediaAsset: contractDigest(newDef),
        },
        components: {
          public: {
            ProductMediaAsset: contractDigest(newPubComp),
          },
          internal: {
            InternalMediaProbe: contractDigest(newIntlComp),
          },
        },
      },
    ],
  };

  assert.doesNotThrow(() => validateControlScriptFreeze(
    found, pub, intl, manifest,
    undefined, undefined, undefined, undefined, undefined, fullRegistry,
  ));

  // Missing definition from registry
  const missingDefReg = clone(fullRegistry);
  delete missingDefReg.entries[0].definitions.ProductMediaAsset;
  assert.throws(
    () => validateControlScriptFreeze(
      found, pub, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, missingDefReg,
    ),
    /Frozen inventory drift: foundation definitions/,
  );

  // Missing public component from registry
  const missingPubReg = clone(fullRegistry);
  delete missingPubReg.entries[0].components.public.ProductMediaAsset;
  assert.throws(
    () => validateControlScriptFreeze(
      found, pub, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, missingPubReg,
    ),
    /Frozen inventory drift: public components/,
  );

  // Missing internal component from registry
  const missingIntlReg = clone(fullRegistry);
  delete missingIntlReg.entries[0].components.internal.InternalMediaProbe;
  assert.throws(
    () => validateControlScriptFreeze(
      found, pub, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, missingIntlReg,
    ),
    /Frozen inventory drift: internal components/,
  );
});

test('REG2-TC-005: digest drift on a registered definition, component or operation => rejected', () => {
  const found = clone(foundation);
  const pub = clone(baselinePublicDoc);
  const intl = clone(internalDocument);
  const path = '/api/v1/projects/{projectId}/product-media';

  const newDef = { type: 'object', additionalProperties: false, properties: { id: { type: 'string' } } };
  const newPubComp = { $ref: '../schemas/foundation.json#/$defs/ProductMediaAsset' };
  const newIntlComp = { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean' } } };
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');

  found.$defs.ProductMediaAsset = newDef;
  pub.components.schemas.ProductMediaAsset = newPubComp;
  intl.components.schemas.InternalMediaProbe = newIntlComp;
  pub.paths[path] = { get: plannedOp };

  const baseRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(plannedOp) }],
        definitions: { ProductMediaAsset: contractDigest(newDef) },
        components: {
          public: { ProductMediaAsset: contractDigest(newPubComp) },
          internal: { InternalMediaProbe: contractDigest(newIntlComp) },
        },
      },
    ],
  };

  // Mutate definition
  const driftedFound = clone(found);
  driftedFound.$defs.ProductMediaAsset.additionalProperties = true;
  assert.throws(
    () => validateControlScriptFreeze(
      driftedFound, pub, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, baseRegistry,
    ),
    /definition drift: ProductMediaAsset/i,
  );

  // Mutate public component
  const driftedPubComp = clone(pub);
  driftedPubComp.components.schemas.ProductMediaAsset = { type: 'string' };
  assert.throws(
    () => validateControlScriptFreeze(
      found, driftedPubComp, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, baseRegistry,
    ),
    /component mapping drift: ProductMediaAsset/i,
  );

  // Mutate internal component
  const driftedIntlComp = clone(intl);
  driftedIntlComp.components.schemas.InternalMediaProbe = { type: 'string' };
  assert.throws(
    () => validateControlScriptFreeze(
      found, pub, driftedIntlComp, manifest,
      undefined, undefined, undefined, undefined, undefined, baseRegistry,
    ),
    /component mapping drift: InternalMediaProbe/i,
  );

  // Mutate operation
  const driftedPubOp = clone(pub);
  driftedPubOp.paths[path].get.summary = 'Drifted summary';
  assert.throws(
    () => validateControlScriptFreeze(
      found, driftedPubOp, intl, manifest,
      undefined, undefined, undefined, undefined, undefined, baseRegistry,
    ),
    /operation drift|Unreviewed contract-only operation/i,
  );
});

test('REG2-TC-006: registry entry colliding with a baseline/manifest name => rejected', () => {
  // Colliding with baseline operation
  const opCollisionRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [
          {
            method: 'POST',
            path: '/api/v1/projects',
            operationId: 'createProject',
            digest: contractDigest(publicDocument.paths['/api/v1/projects'].post),
          },
        ],
      },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, opCollisionRegistry,
    ),
    /Unreviewed contract-only operation|collision/i,
  );

  // Colliding with baseline definition
  const defCollisionRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [],
        definitions: { Project: contractDigest(foundation.$defs.Project) },
      },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, defCollisionRegistry,
    ),
    /collision|Invalid delivery registry/i,
  );

  // Colliding with public component
  const pubCompCollisionRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [],
        components: { public: { Project: contractDigest(publicDocument.components.schemas.Project) } },
      },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, pubCompCollisionRegistry,
    ),
    /collision|Invalid delivery registry/i,
  );

  // Colliding with cancellation component
  const cancelCompCollisionRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [],
        components: {
          public: {
            ControlScriptCancellationConsent: contractDigest(publicDocument.components.schemas.ControlScriptCancellationConsent),
          },
        },
      },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, cancelCompCollisionRegistry,
    ),
    /collision|Invalid delivery registry/i,
  );

  // Colliding with internal component
  const intlCompCollisionRegistry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [],
        components: {
          internal: {
            ControlScriptGenerationInput: contractDigest(internalDocument.components.schemas.ControlScriptGenerationInput),
          },
        },
      },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, intlCompCollisionRegistry,
    ),
    /collision|Invalid delivery registry/i,
  );
});

test('REG2-TC-007: status delivered with marker still present, or planned without marker => rejected', () => {
  const path = '/api/v1/projects/{projectId}/product-media';

  // Case A: status 'delivered' in registry, but operation still carries x-recut-delivery marker
  const pubWithMarker = clone(baselinePublicDoc);
  const opWithMarker = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  pubWithMarker.paths[path] = { get: opWithMarker };
  const deliveredRegistryWithMarkerDigest = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'delivered',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(opWithMarker) }],
      },
    ],
  };
  assert.throws(
    () => publicOperationInventory(pubWithMarker, manifest, undefined, deliveredRegistryWithMarkerDigest),
    /Unreviewed contract-only operation/,
  );
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, pubWithMarker, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, deliveredRegistryWithMarkerDigest,
    ),
    /Unreviewed contract-only operation/,
  );

  // Case B: status 'planned' in registry, but operation has no x-recut-delivery marker
  const pubWithoutMarker = clone(baselinePublicDoc);
  const opWithoutMarker = makeDeliveredOperation('getProductMediaState');
  pubWithoutMarker.paths[path] = { get: opWithoutMarker };
  const plannedRegistryWithoutMarkerDigest = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(opWithoutMarker) }],
      },
    ],
  };
  assert.throws(
    () => publicOperationInventory(pubWithoutMarker, manifest, undefined, plannedRegistryWithoutMarkerDigest),
    /Unreviewed contract-only operation/,
  );
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, pubWithoutMarker, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, plannedRegistryWithoutMarkerDigest,
    ),
    /Unreviewed contract-only operation/,
  );
});

test('REG2-TC-008: delivered operation counts as implemented; missing route => Missing implemented route; module routes.ts route => accepted', () => {
  const pub = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';
  const deliveredOp = makeDeliveredOperation('getProductMediaState');
  pub.paths[path] = { get: deliveredOp };
  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'delivered',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(deliveredOp) }],
      },
    ],
  };

  assert.doesNotThrow(() => validateControlScriptFreeze(
    foundation, pub, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, registry,
  ));

  const inventory = publicOperationInventory(pub, manifest, undefined, registry);
  assert.equal(inventory.implemented.length, 22);
  assert.equal(inventory.contractOnly.length, frozenContractOnly);
  assert.ok(inventory.implemented.includes(`GET ${path}`));

  assert.throws(
    () => assertRouteCoverage(baselineServerRoutes, pub, manifest, undefined, registry),
    /Missing implemented route: GET \/api\/v1\/projects\/\{projectId\}\/product-media/,
  );

  withTempServerTree({
    'product-media': `
      export function registerProductMediaRoutes(app) {
        app.get('/api/v1/projects/:projectId/product-media', async () => {});
      }
    `,
  }, tempRoot => {
    const scannedRoutes = scanServerRoutes(tempRoot, parseFastifyRoutes);
    assert.doesNotThrow(() => assertRouteCoverage(scannedRoutes, pub, manifest, undefined, registry));
  });
});

test('REG2-TC-009: duplicate names across entries or unknown status => rejected', () => {
  const path = '/api/v1/projects/{projectId}/product-media';
  const op = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');

  // Unknown status
  const unknownStatusReg = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'draft',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(op) }],
      },
    ],
  };
  assert.throws(
    () => publicOperationInventory(baselinePublicDoc, manifest, undefined, unknownStatusReg),
    /Invalid delivery registry/,
  );

  // Duplicate operation across entries
  const dupOpReg = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState', digest: contractDigest(op) }],
      },
      {
        taskId: 'PM-CONTRACT-02',
        status: 'planned',
        operations: [{ method: 'GET', path, operationId: 'getProductMediaState2', digest: contractDigest(op) }],
      },
    ],
  };
  assert.throws(
    () => publicOperationInventory(baselinePublicDoc, manifest, undefined, dupOpReg),
    /Unreviewed contract-only operation|Duplicate/,
  );

  // Duplicate definition across entries
  const newDef = { type: 'string' };
  const dupDefReg = {
    entries: [
      { taskId: 'PM-CONTRACT-01', status: 'planned', operations: [], definitions: { NewSharedDef: contractDigest(newDef) } },
      { taskId: 'PM-CONTRACT-02', status: 'planned', operations: [], definitions: { NewSharedDef: contractDigest(newDef) } },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, dupDefReg,
    ),
    /Duplicate|collision|Invalid delivery registry/i,
  );

  // Duplicate public component across entries
  const dupCompReg = {
    entries: [
      { taskId: 'PM-CONTRACT-01', status: 'planned', operations: [], components: { public: { NewComp: contractDigest(newDef) } } },
      { taskId: 'PM-CONTRACT-02', status: 'planned', operations: [], components: { public: { NewComp: contractDigest(newDef) } } },
    ],
  };
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, baselinePublicDoc, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, dupCompReg,
    ),
    /Duplicate|collision|Invalid delivery registry/i,
  );
});

test('REG2-TC-010: end-to-end registry with one operation, one definition and one component passes validateControlScriptFreeze AND publicOperationInventory', () => {
  const found = clone(foundation);
  const pub = clone(baselinePublicDoc);
  const path = '/api/v1/projects/{projectId}/product-media';

  const newDef = {
    type: 'object',
    additionalProperties: false,
    properties: {
      projectId: { $ref: '#/$defs/Id' },
      assets: { type: 'array', items: { type: 'string' } },
    },
    required: ['projectId', 'assets'],
  };
  const newPubComp = { $ref: '../schemas/foundation.json#/$defs/ProductMediaState' };
  const plannedOp = makePlannedOperation('PM-CONTRACT-01', 'getProductMediaState');
  plannedOp.responses['200'].content['application/json'].schema = { $ref: '#/components/schemas/ProductMediaState' };

  found.$defs.ProductMediaState = newDef;
  pub.components.schemas.ProductMediaState = newPubComp;
  pub.paths[path] = { get: plannedOp };

  const registry = {
    entries: [
      {
        taskId: 'PM-CONTRACT-01',
        status: 'planned',
        operations: [
          {
            method: 'GET',
            path,
            operationId: 'getProductMediaState',
            digest: contractDigest(plannedOp),
          },
        ],
        definitions: {
          ProductMediaState: contractDigest(newDef),
        },
        components: {
          public: {
            ProductMediaState: contractDigest(newPubComp),
          },
        },
      },
    ],
  };

  assert.doesNotThrow(() => validateControlScriptFreeze(
    found, pub, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, registry,
  ));
  const inventory = publicOperationInventory(pub, manifest, undefined, registry);
  assert.equal(inventory.implemented.length, 21);
  assert.equal(inventory.contractOnly.length, frozenContractOnly + 1);
  assert.ok(inventory.contractOnly.includes(`GET ${path}`));
});
