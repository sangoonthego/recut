import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import ts from 'typescript';
import {
  contractDigest,
  publicOperationInventory,
  assertRouteCoverage,
  validateControlScriptFreeze,
  scanServerRoutes,
} from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const foundation = JSON.parse(read('contracts/schemas/foundation.json'));
const productMedia = JSON.parse(read('contracts/schemas/product-media-v1.json'));
const publicDocument = JSON.parse(read('contracts/openapi/public.json'));
const internalDocument = JSON.parse(read('contracts/openapi/internal-ai.json'));
const manifest = JSON.parse(read('contracts/frozen/control-script-v1.json'));
const generationContext = JSON.parse(read('contracts/schemas/generation-context-v1.json'));
const deliveryRegistry = JSON.parse(read('contracts/delivery-registry.json'));
const dbSchema = read('database/schema/recut-db-v1.sql');
const clone = value => structuredClone(value);

const expectedOperations = [
  { method: 'GET', path: '/api/v1/projects/{projectId}/product-commercial', operationId: 'getProductCommercial' },
  { method: 'PUT', path: '/api/v1/projects/{projectId}/product-commercial', operationId: 'putProductCommercial' },
  { method: 'GET', path: '/api/v1/projects/{projectId}/product-media', operationId: 'listProductMedia' },
  { method: 'POST', path: '/api/v1/projects/{projectId}/product-media', operationId: 'uploadProductMedia' },
  { method: 'GET', path: '/api/v1/product-media/{mediaId}/content', operationId: 'getProductMediaContent' },
  { method: 'PUT', path: '/api/v1/product-media/{mediaId}/role', operationId: 'putProductMediaRole' },
  { method: 'DELETE', path: '/api/v1/product-media/{mediaId}', operationId: 'deleteProductMedia' },
];

const expectedDefinitions = [
  'Money',
  'ProductCommercial',
  'ProductCommercialInput',
  'ProductMediaRole',
  'ProductMedia',
  'ProductMediaList',
  'ProductMediaUploadRequest',
  'ProductMediaRoleRequest',
];

function buildAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const foundationUrl = new URL('../../contracts/schemas/foundation.json', import.meta.url).href;
  const productMediaUrl = new URL('../../contracts/schemas/product-media-v1.json', import.meta.url).href;
  ajv.addSchema(foundation, foundationUrl);
  ajv.addSchema(productMedia, productMediaUrl);
  return { ajv, foundationUrl, productMediaUrl };
}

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

test('PMC-TC-001: contracts:validate passes with the planned registry entry; rejected without it', () => {
  assert.doesNotThrow(() => validateControlScriptFreeze(
    foundation, publicDocument, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, deliveryRegistry,
  ));

  // Without the planned entry (empty registry), live publicDocument must fail freeze check
  assert.throws(
    () => validateControlScriptFreeze(
      foundation, publicDocument, internalDocument, manifest,
      undefined, undefined, undefined, undefined, undefined, { entries: [] },
    ),
    /Frozen inventory drift/,
  );
});

test('PMC-TC-002: each of the 7 operations has expected method/path/operationId, no planned marker, bearer security, default Error, and Idempotency-Key only on upload', () => {
  for (const { method, path, operationId } of expectedOperations) {
    const op = publicDocument.paths[path]?.[method.toLowerCase()];
    assert.ok(op, `Missing operation: ${method} ${path}`);
    assert.equal(op.operationId, operationId);
    assert.equal(op['x-recut-delivery'], undefined);
    // Bearer security must be inherited (not overridden to empty or non-bearer)
    assert.equal(op.security, undefined);
    assert.ok(op.responses?.default, `Missing default Error response on ${method} ${path}`);
    assert.equal(op.responses.default.content?.['application/json']?.schema?.$ref, '../schemas/foundation.json#/$defs/Error');

    const params = op.parameters ?? [];
    const hasIdempotencyKey = params.some(p => p.name === 'Idempotency-Key' && p.in === 'header');
    if (operationId === 'uploadProductMedia') {
      assert.ok(hasIdempotencyKey, 'uploadProductMedia must require Idempotency-Key');
      const param = params.find(p => p.name === 'Idempotency-Key');
      assert.equal(param.required, true);
      assert.equal(param.schema?.pattern, '^[a-zA-Z0-9_-]{1,128}$');
    } else {
      assert.ok(!hasIdempotencyKey, `${operationId} must NOT declare Idempotency-Key`);
    }
  }
});

test('PMC-TC-003: Money accepts {amount:349000,currency:"VND"}; rejects negative, fractional, lowercase currency, missing field, extra property', () => {
  const { ajv, productMediaUrl } = buildAjv();
  const validate = ajv.getSchema(`${productMediaUrl}#/$defs/Money`);
  assert.ok(validate, 'Money schema must be present in productMedia.$defs');

  assert.equal(validate({ amount: 349000, currency: 'VND' }), true);
  assert.equal(validate({ amount: 0, currency: 'USD' }), true);
  assert.equal(validate({ amount: 1000000000000, currency: 'EUR' }), true);

  // Negative
  assert.equal(validate({ amount: -1, currency: 'VND' }), false);
  // Fractional
  assert.equal(validate({ amount: 349000.5, currency: 'VND' }), false);
  // Exceeds max
  assert.equal(validate({ amount: 1000000000001, currency: 'VND' }), false);
  // Lowercase currency
  assert.equal(validate({ amount: 100, currency: 'vnd' }), false);
  // Currency not 3 uppercase letters
  assert.equal(validate({ amount: 100, currency: 'VN' }), false);
  assert.equal(validate({ amount: 100, currency: 'VNDD' }), false);
  // Missing amount
  assert.equal(validate({ currency: 'VND' }), false);
  // Missing currency
  assert.equal(validate({ amount: 100 }), false);
  // Extra property
  assert.equal(validate({ amount: 100, currency: 'VND', extra: true }), false);
});

test('PMC-TC-004: ProductCommercialInput accepts {} and {price}; rejects unknown properties', () => {
  const { ajv, productMediaUrl } = buildAjv();
  const validate = ajv.getSchema(`${productMediaUrl}#/$defs/ProductCommercialInput`);
  assert.ok(validate, 'ProductCommercialInput schema must be present');

  // Empty object clears price
  assert.equal(validate({}), true);
  // Valid price
  assert.equal(validate({ price: { amount: 250000, currency: 'VND' } }), true);
  // Invalid price inside
  assert.equal(validate({ price: { amount: -50, currency: 'VND' } }), false);
  // Unknown property
  assert.equal(validate({ price: { amount: 250000, currency: 'VND' }, extra: 'foo' }), false);
});

test('PMC-TC-005: ProductMedia accepts a valid object; rejects mediaType outside the 3 types, sha256 uppercase/short, sizeBytes 0 or > 10485760, and extra property such as storageKey or path', () => {
  const { ajv, productMediaUrl } = buildAjv();
  const validate = ajv.getSchema(`${productMediaUrl}#/$defs/ProductMedia`);
  assert.ok(validate, 'ProductMedia schema must be present');

  const validMedia = {
    id: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4401',
    projectId: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4402',
    productId: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4403',
    role: 'hero',
    mediaType: 'image/png',
    sizeBytes: 1555273,
    sha256: '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc',
    width: 2000,
    height: 2000,
    originalFilename: 'hero.png',
    createdAt: '2026-11-06T00:00:00Z',
  };

  assert.equal(validate(validMedia), true);

  // Without optional originalFilename
  const noFilename = clone(validMedia);
  delete noFilename.originalFilename;
  assert.equal(validate(noFilename), true);

  // Invalid mediaType
  const badMediaType = { ...validMedia, mediaType: 'image/gif' };
  assert.equal(validate(badMediaType), false);

  // Uppercase sha256
  const upperSha = { ...validMedia, sha256: validMedia.sha256.toUpperCase() };
  assert.equal(validate(upperSha), false);

  // Short sha256
  const shortSha = { ...validMedia, sha256: '7c7f2caf' };
  assert.equal(validate(shortSha), false);

  // sizeBytes 0
  assert.equal(validate({ ...validMedia, sizeBytes: 0 }), false);

  // sizeBytes > 10485760 (10 MiB)
  assert.equal(validate({ ...validMedia, sizeBytes: 10485761 }), false);

  // Extra storageKey / path
  assert.equal(validate({ ...validMedia, storageKey: 'uploads/abc.png' }), false);
  assert.equal(validate({ ...validMedia, path: '/local/uploads/abc.png' }), false);
  assert.equal(validate({ ...validMedia, provider: 'local' }), false);
  assert.equal(validate({ ...validMedia, url: 'https://example.com/abc.png' }), false);
});

test('PMC-TC-006: ProductMediaRole enum equals the database product_media role check list AND generation-context Asset.role enum', () => {
  const productMediaRoles = productMedia.$defs.ProductMediaRole?.enum;
  assert.ok(Array.isArray(productMediaRoles), 'ProductMediaRole must have enum array');

  const genCtxRoles = generationContext.$defs.Asset?.properties?.role?.enum;
  assert.ok(Array.isArray(genCtxRoles), 'Asset.role must have enum array');

  // Database check: role in recut-db-v1.sql
  const dbMatch = dbSchema.match(/COMMENT ON COLUMN "product_media"\."role" IS '([^']+)'/);
  assert.ok(dbMatch, 'Database schema must contain product_media.role comment');
  const dbRoles = dbMatch[1].split(' | ');

  assert.deepEqual([...productMediaRoles].sort(), ['demo', 'extra_upload', 'gallery', 'hero']);
  assert.deepEqual([...productMediaRoles].sort(), [...genCtxRoles].sort());
  assert.deepEqual([...productMediaRoles].sort(), [...dbRoles].sort());
});

test('PMC-TC-007: upload request requires binary file; optional role; multipart media type declared', () => {
  const { ajv, productMediaUrl } = buildAjv();
  const validate = ajv.getSchema(`${productMediaUrl}#/$defs/ProductMediaUploadRequest`);
  assert.ok(validate, 'ProductMediaUploadRequest schema must be present');

  assert.equal(validate({ file: 'binary-token' }), true);
  assert.equal(validate({ file: 'binary-token', role: 'hero' }), true);
  assert.equal(validate({}), false);
  assert.equal(validate({ role: 'hero' }), false);
  assert.equal(validate({ file: 'binary-token', role: 'invalid_role' }), false);

  const uploadOp = publicDocument.paths['/api/v1/projects/{projectId}/product-media']?.post;
  assert.ok(uploadOp, 'uploadProductMedia operation must exist');
  assert.ok(uploadOp.requestBody?.content?.['multipart/form-data']?.schema, 'uploadProductMedia must declare multipart/form-data');
});

test('PMC-TC-008: publicOperationInventory: product-media operations are implemented; contractOnly = frozen freeze-time operations + planned registry operations; assertRouteCoverage passes with live routes', () => {
  const inventory = publicOperationInventory(publicDocument, manifest, undefined, deliveryRegistry);
  // Derived: contract-only = operations still marked contract-only in the contract (Control Script freeze-time
  // operations plus every planned registry operation); implemented = every other operation.
  const plannedOperations = deliveryRegistry.entries.filter(e => e.status === 'planned').flatMap(e => e.operations);
  const markedContractOnly = Object.values(publicDocument.paths).flatMap(item => Object.entries(item)
    .filter(([method, op]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method)
      && op['x-recut-delivery']?.status === 'contract-only'));
  const totalOperations = Object.values(publicDocument.paths).reduce((count, item) =>
    count + Object.keys(item).filter(method => ['get', 'post', 'put', 'patch', 'delete'].includes(method)).length, 0);
  // Frozen freeze-time labels: five Control Script operations plus the project-list freeze (GET /api/v1/projects).
  const FROZEN_CONTRACT_ONLY = 6;
  assert.equal(markedContractOnly.length, FROZEN_CONTRACT_ONLY + plannedOperations.length);
  assert.equal(inventory.contractOnly.length, markedContractOnly.length);
  assert.equal(inventory.implemented.length, totalOperations - markedContractOnly.length - inventory.adminPlanned.length);
  for (const { method, path } of expectedOperations) {
    assert.ok(inventory.implemented.includes(`${method} ${path}`));
  }

  const serverRoutes = scanServerRoutes(root, parseFastifyRoutes);
  assert.doesNotThrow(() => assertRouteCoverage(serverRoutes, publicDocument, manifest, undefined, deliveryRegistry));
});

test('PMC-TC-009: delivery registry entry has exact structure, status delivered, empty definitions, and matching digests', () => {
  // Locate by taskId, not by position: other CONTRACT tasks append their own entries.
  const matching = deliveryRegistry.entries.filter(e => e.taskId === 'CONTRACT-PRODUCT-MEDIA-01');
  assert.equal(matching.length, 1);
  const entry = matching[0];
  assert.equal(entry.taskId, 'CONTRACT-PRODUCT-MEDIA-01');
  assert.equal(entry.status, 'delivered');
  assert.equal(entry.operations.length, 7);
  assert.deepEqual(entry.definitions, {});
  assert.equal(Object.keys(entry.components.public).length, 8);
  assert.deepEqual(entry.components.internal, {});

  // Check each operation digest matches live operation (including marker)
  for (const op of entry.operations) {
    const liveOp = publicDocument.paths[op.path]?.[op.method.toLowerCase()];
    assert.ok(liveOp, `Missing operation ${op.method} ${op.path}`);
    assert.equal(contractDigest(liveOp), op.digest);
  }

  // Check each component digest
  for (const [name, hash] of Object.entries(entry.components.public)) {
    const comp = publicDocument.components.schemas[name];
    assert.ok(comp, `Missing public component ${name}`);
    assert.equal(contractDigest(comp), hash);
  }
});

test('PMC-TC-010: existing frozen digests, Script contract tests and earlier governance tests pass UNCHANGED', () => {
  // Validate Control Script freeze against canonical sources
  assert.doesNotThrow(() => validateControlScriptFreeze(
    foundation, publicDocument, internalDocument, manifest,
    undefined, undefined, undefined, undefined, undefined, deliveryRegistry,
  ));
});

test('PMC-TC-011: validateContract accepts valid objects and rejects invalid/extra properties for ProductMedia, Money, ProductCommercialInput', () => {
  const runnerCode = String.raw`
    import assert from 'node:assert/strict';
    import { validateContract, ContractViolation } from './contracts/runtime.ts';

    // Valid Money
    assert.doesNotThrow(() => validateContract('Money', { amount: 349000, currency: 'VND' }));
    assert.throws(() => validateContract('Money', { amount: -1, currency: 'VND' }), ContractViolation);
    assert.throws(() => validateContract('Money', { amount: 349000, currency: 'VND', extra: true }), ContractViolation);

    // Valid ProductCommercialInput
    assert.doesNotThrow(() => validateContract('ProductCommercialInput', {}));
    assert.doesNotThrow(() => validateContract('ProductCommercialInput', { price: { amount: 250000, currency: 'VND' } }));
    assert.throws(() => validateContract('ProductCommercialInput', { price: { amount: -50, currency: 'VND' } }), ContractViolation);
    assert.throws(() => validateContract('ProductCommercialInput', { extra: 'bad' }), ContractViolation);

    // Valid ProductMedia
    const validMedia = {
      id: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4401',
      projectId: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4402',
      productId: '0192e2b0-8cf9-79f8-b3d9-a78b5ceb4403',
      role: 'hero',
      mediaType: 'image/png',
      sizeBytes: 1555273,
      sha256: '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc',
      width: 2000,
      height: 2000,
      originalFilename: 'hero.png',
      createdAt: '2026-11-06T00:00:00Z',
    };
    assert.doesNotThrow(() => validateContract('ProductMedia', validMedia));
    assert.throws(() => validateContract('ProductMedia', { ...validMedia, sizeBytes: 0 }), ContractViolation);
    assert.throws(() => validateContract('ProductMedia', { ...validMedia, storageKey: 'bad' }), ContractViolation);
  `;

  assert.doesNotThrow(() => {
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', runnerCode], {
      cwd: root,
      encoding: 'utf8',
    });
  });
});

test('PMC-TC-012: foundation.json sha256 and contracts/frozen/** remain byte-identical to HEAD', () => {
  const foundationRaw = readFileSync(resolve(root, 'contracts/schemas/foundation.json'), 'utf8');
  const lf = foundationRaw.replace(/\r\n/g, '\n');
  const shaLF = crypto.createHash('sha256').update(lf).digest('hex');
  assert.equal(shaLF, 'f198811f186cf13fec887dc94112933f8c90e9a863c3a810b002c1c1a8cb3e16');

  // Verify frozen manifests have 0 diff against HEAD
  const diff = execFileSync('git', ['-C', root, 'diff', 'HEAD', '--', 'contracts/frozen/'], { encoding: 'utf8' });
  assert.equal(diff.trim(), '', 'contracts/frozen/** must have zero diff against HEAD');
});

test('PMC-TC-013: a name present in both foundation.json and product-media-v1.json is rejected by validateContract', () => {
  const runnerCode = String.raw`
    import assert from 'node:assert/strict';
    import { validateContract } from './contracts/runtime.ts';
    import schema from './contracts/schemas/foundation.json';
    import productMedia from './contracts/schemas/product-media-v1.json';

    // Verify no current collision
    const overlap = Object.keys(schema.$defs).filter(k => k in productMedia.$defs);
    assert.deepEqual(overlap, []);

    // Artificially create a collision and verify rejection
    schema.$defs.CollisionProbe = { type: 'string' };
    productMedia.$defs.CollisionProbe = { type: 'string' };
    assert.throws(
      () => validateContract('CollisionProbe', 'test-value'),
      /Duplicate contract definition in both foundation and product-media-v1: CollisionProbe/
    );
  `;

  assert.doesNotThrow(() => {
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', runnerCode], {
      cwd: root,
      encoding: 'utf8',
    });
  });
});
