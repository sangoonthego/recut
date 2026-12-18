import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import {
  assertRouteCoverage,
  contractDigest,
  publicOperationInventory,
  scanServerRoutes,
  validateJsonSchemas,
} from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const readText = rel => readFileSync(resolve(root, rel), 'utf8');
const readJson = rel => JSON.parse(readText(rel));
const clone = value => structuredClone(value);

const TASK_ID = 'AIK-CONTRACT-01';
const SCHEMA_REL = 'contracts/schemas/ai-provider-keys-v1.json';
const SCHEMA_REF_PREFIX = '../schemas/ai-provider-keys-v1.json#/$defs/';
const ERROR_REF = '../schemas/foundation.json#/$defs/Error';
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const EXPECTED_DEFS = [
  'AiProviderId',
  'AiProviderKeySource',
  'AiProviderStep',
  'AiProviderHealthState',
  'AiProviderHealth',
  'AiProviderStatus',
  'AiProviderList',
  'AiProviderKeyInput',
  'AiProviderKeyTestInput',
  'AiProviderKeyTestResult',
];

const EXPECTED_COMPONENTS = [
  'AiProviderList',
  'AiProviderStatus',
  'AiProviderKeyInput',
  'AiProviderKeyTestInput',
  'AiProviderKeyTestResult',
];

const EXPECTED_OPS = [
  {
    id: 'O1',
    method: 'GET',
    path: '/api/v1/admin/ai-providers',
    operationId: 'listAdminAiProviders',
    allowedMethods: ['get'],
    hasProviderParam: false,
    bodyRef: null,
    successRef: `${SCHEMA_REF_PREFIX}AiProviderList`,
    responses: {
      '200': null,
      '401': ['UNAUTHORIZED'],
      '403': ['FORBIDDEN'],
      '500': ['INTERNAL_ERROR'],
    },
  },
  {
    id: 'O2',
    method: 'PUT',
    path: '/api/v1/admin/ai-providers/{provider}/key',
    operationId: 'putAdminAiProviderKey',
    allowedMethods: ['delete', 'put'],
    hasProviderParam: true,
    bodyRef: `${SCHEMA_REF_PREFIX}AiProviderKeyInput`,
    successRef: `${SCHEMA_REF_PREFIX}AiProviderStatus`,
    responses: {
      '200': null,
      '401': ['UNAUTHORIZED'],
      '403': ['FORBIDDEN'],
      '422': ['VALIDATION_ERROR', 'AI_KEY_REJECTED'],
      '500': ['INTERNAL_ERROR'],
      '503': ['CREDENTIAL_STORE_DISABLED', 'AI_KEY_VERIFY_UNAVAILABLE'],
    },
  },
  {
    id: 'O3',
    method: 'DELETE',
    path: '/api/v1/admin/ai-providers/{provider}/key',
    operationId: 'deleteAdminAiProviderKey',
    allowedMethods: ['delete', 'put'],
    hasProviderParam: true,
    bodyRef: null,
    successRef: `${SCHEMA_REF_PREFIX}AiProviderStatus`,
    responses: {
      '200': null,
      '401': ['UNAUTHORIZED'],
      '403': ['FORBIDDEN'],
      '422': ['VALIDATION_ERROR'],
      '500': ['INTERNAL_ERROR'],
      '503': ['CREDENTIAL_STORE_DISABLED'],
    },
  },
  {
    id: 'O4',
    method: 'POST',
    path: '/api/v1/admin/ai-providers/{provider}/test',
    operationId: 'testAdminAiProviderKey',
    allowedMethods: ['post'],
    hasProviderParam: true,
    bodyRef: `${SCHEMA_REF_PREFIX}AiProviderKeyTestInput`,
    successRef: `${SCHEMA_REF_PREFIX}AiProviderKeyTestResult`,
    responses: {
      '200': null,
      '401': ['UNAUTHORIZED'],
      '403': ['FORBIDDEN'],
      '409': ['AI_PROVIDER_NOT_CONFIGURED'],
      '422': ['VALIDATION_ERROR'],
      '429': ['RATE_LIMITED'],
      '500': ['INTERNAL_ERROR'],
    },
  },
];

function loadPublic() {
  return readJson('contracts/openapi/public.json');
}

function loadSchema() {
  const fullPath = resolve(root, SCHEMA_REL);
  assert.ok(existsSync(fullPath), `Missing schema file: ${SCHEMA_REL}`);
  return JSON.parse(readFileSync(fullPath, 'utf8'));
}

function buildAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const foundationUrl = new URL('../../contracts/schemas/foundation.json', import.meta.url).href;
  const keysUrl = new URL('../../contracts/schemas/ai-provider-keys-v1.json', import.meta.url).href;
  ajv.addSchema(readJson('contracts/schemas/foundation.json'), foundationUrl);
  ajv.addSchema(loadSchema(), keysUrl);
  return { ajv, foundationUrl, keysUrl };
}

function parseFastifyRoutes(text, file = 'routes.ts') {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const routes = [];
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.expression.getText(source) === 'app'
      && HTTP_METHODS.includes(node.expression.name.text)
      && ts.isStringLiteral(node.arguments[0])) {
      routes.push(`${node.expression.name.text.toUpperCase()} ${node.arguments[0].text.replace(/:(\w+)/g, '{$1}')}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return routes;
}

test('AIK-C01: four operations exist with exact method, path, unique operationId, Admin tag and exclusive path methods', () => {
  const doc = loadPublic();
  const allIds = Object.values(doc.paths).flatMap(item =>
    Object.entries(item)
      .filter(([method]) => HTTP_METHODS.includes(method))
      .map(([, op]) => op?.operationId),
  );
  for (const spec of EXPECTED_OPS) {
    const pathItem = doc.paths[spec.path];
    assert.ok(pathItem, `Missing path ${spec.path}`);
    const declaredMethods = Object.keys(pathItem).filter(m => HTTP_METHODS.includes(m)).sort();
    assert.deepEqual(declaredMethods, spec.allowedMethods, `Unexpected methods on ${spec.path}`);
    const op = pathItem[spec.method.toLowerCase()];
    assert.ok(op, `Missing ${spec.method} ${spec.path}`);
    assert.equal(op.operationId, spec.operationId);
    assert.equal(allIds.filter(id => id === spec.operationId).length, 1, `Duplicate operationId: ${spec.operationId}`);
    assert.ok(Array.isArray(op.tags) && op.tags.includes('Admin'), `${spec.id} must have Admin tag`);
  }
});

test('AIK-C02: bearerAuth security is explicit on all four operations and provider path param is typed by AiProviderId', () => {
  const doc = loadPublic();
  for (const spec of EXPECTED_OPS) {
    const op = doc.paths[spec.path]?.[spec.method.toLowerCase()];
    assert.ok(op, `Missing ${spec.method} ${spec.path}`);
    assert.deepEqual(op.security, [{ bearerAuth: [] }], `${spec.id} must require bearerAuth`);
    if (spec.hasProviderParam) {
      assert.deepEqual(op.parameters, [{
        name: 'provider',
        in: 'path',
        required: true,
        schema: { $ref: `${SCHEMA_REF_PREFIX}AiProviderId` },
      }], `${spec.id} provider parameter mismatch`);
    } else {
      assert.ok(op.parameters === undefined || op.parameters.length === 0, `${spec.id} must not declare parameters`);
    }
  }
});

test('AIK-C03: requestBody presence, requiredness, application/json media type and DTO refs match spec', () => {
  const doc = loadPublic();
  for (const spec of EXPECTED_OPS) {
    const op = doc.paths[spec.path]?.[spec.method.toLowerCase()];
    assert.ok(op, `Missing ${spec.method} ${spec.path}`);
    if (spec.bodyRef === null) {
      assert.equal(op.requestBody, undefined, `${spec.id} must not have requestBody`);
    } else {
      assert.ok(op.requestBody, `${spec.id} must declare requestBody`);
      assert.equal(op.requestBody.required, true, `${spec.id} requestBody must be required`);
      assert.deepEqual(Object.keys(op.requestBody.content ?? {}), ['application/json']);
      assert.equal(op.requestBody.content['application/json'].schema?.$ref, spec.bodyRef);
    }
  }
});

test('AIK-C04: status code matrix, Error schema refs and x-recut-error-codes match exact table', () => {
  const doc = loadPublic();
  for (const spec of EXPECTED_OPS) {
    const op = doc.paths[spec.path]?.[spec.method.toLowerCase()];
    assert.ok(op, `Missing ${spec.method} ${spec.path}`);
    const actualStatuses = Object.keys(op.responses ?? {}).sort();
    const expectedStatuses = Object.keys(spec.responses).sort();
    assert.deepEqual(actualStatuses, expectedStatuses, `${spec.id} status codes mismatch`);
    for (const [status, expectedCodes] of Object.entries(spec.responses)) {
      if (status === '200') continue;
      const resp = op.responses[status];
      assert.equal(resp?.content?.['application/json']?.schema?.$ref, ERROR_REF, `${spec.id} ${status} Error $ref`);
      assert.deepEqual(resp?.['x-recut-error-codes'], expectedCodes, `${spec.id} ${status} x-recut-error-codes`);
    }
  }
});

test('AIK-C05: 200 responses reference exact DTOs and declare Cache-Control no-store header', () => {
  const doc = loadPublic();
  for (const spec of EXPECTED_OPS) {
    const resp200 = doc.paths[spec.path]?.[spec.method.toLowerCase()]?.responses?.['200'];
    assert.ok(resp200, `${spec.id} missing 200 response`);
    assert.deepEqual(Object.keys(resp200.content ?? {}), ['application/json']);
    assert.equal(resp200.content['application/json'].schema?.$ref, spec.successRef);
    const cacheHeader = resp200.headers?.['Cache-Control'];
    assert.ok(cacheHeader, `${spec.id} 200 must declare Cache-Control header`);
    assert.match(String(cacheHeader.description ?? ''), /no-store/i, `${spec.id} Cache-Control must describe no-store`);
  }
});

test('AIK-C06: standalone schema uses 2020-12, defines exact 10 closed $defs and exact ordered enums', () => {
  const schema = loadSchema();
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.title, 'AiProviderKeysV1');
  assert.deepEqual(Object.keys(schema.$defs ?? {}).sort(), [...EXPECTED_DEFS].sort());
  assert.equal(Object.keys(schema.$defs).length, 10);

  for (const [name, def] of Object.entries(schema.$defs)) {
    if (def.type === 'object') {
      assert.equal(def.additionalProperties, false, `${name} must set additionalProperties: false`);
    }
  }

  assert.deepEqual(schema.$defs.AiProviderId.enum, ['xkiro', 'groq', 'openai', 'gemini']);
  assert.deepEqual(schema.$defs.AiProviderKeySource.enum, ['db', 'env', 'none']);
  assert.deepEqual(schema.$defs.AiProviderStep.enum, ['product_profile', 'creative_angle', 'control_script']);
  assert.deepEqual(schema.$defs.AiProviderHealthState.enum, [
    'ok',
    'auth_rejected',
    'quota_limited',
    'upstream_unavailable',
    'not_configured',
  ]);
  assert.deepEqual(schema.$defs.AiProviderKeyTestResult.properties.result.enum, [
    'ok',
    'auth_rejected',
    'quota_limited',
    'upstream_unavailable',
  ]);
});

test('AIK-C07: no secret fields anywhere in 200 response schemas; apiKey only in input DTOs with writeOnly: true', () => {
  const doc = loadPublic();
  const keysSchema = loadSchema();
  const foundation = readJson('contracts/schemas/foundation.json');
  const forbiddenProps = new Set([
    'apiKey',
    'key',
    'secret',
    'ciphertext',
    'iv',
    'authTag',
    'token',
    'password',
  ]);

  const resolveRef = ref => {
    if (ref.startsWith(SCHEMA_REF_PREFIX)) {
      return keysSchema.$defs[ref.slice(SCHEMA_REF_PREFIX.length)];
    }
    if (ref.startsWith('#/$defs/')) {
      return keysSchema.$defs[ref.slice('#/$defs/'.length)];
    }
    if (ref.startsWith('../schemas/foundation.json#/$defs/')) {
      return foundation.$defs[ref.slice('../schemas/foundation.json#/$defs/'.length)];
    }
    if (ref.startsWith('foundation.json#/$defs/')) {
      return foundation.$defs[ref.slice('foundation.json#/$defs/'.length)];
    }
    if (ref.startsWith('#/components/schemas/')) {
      return doc.components?.schemas?.[ref.slice('#/components/schemas/'.length)];
    }
    return undefined;
  };

  const visited = new Set();
  const walkResponseSchema = (node, trail) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.$ref === 'string') {
      if (visited.has(node.$ref)) return;
      visited.add(node.$ref);
      const target = resolveRef(node.$ref);
      assert.ok(target, `Unresolved ref ${node.$ref} at ${trail}`);
      walkResponseSchema(target, `${trail}->${node.$ref}`);
      return;
    }
    if (node.properties && typeof node.properties === 'object') {
      for (const [propName, propSchema] of Object.entries(node.properties)) {
        assert.ok(!forbiddenProps.has(propName), `Forbidden secret property "${propName}" reachable at ${trail}`);
        walkResponseSchema(propSchema, `${trail}.${propName}`);
      }
    }
    if (node.items) walkResponseSchema(node.items, `${trail}[]`);
    for (const kw of ['anyOf', 'oneOf', 'allOf']) {
      if (Array.isArray(node[kw])) {
        node[kw].forEach((branch, idx) => walkResponseSchema(branch, `${trail}.${kw}[${idx}]`));
      }
    }
  };

  for (const spec of EXPECTED_OPS) {
    const schema200 = doc.paths[spec.path]?.[spec.method.toLowerCase()]?.responses?.['200']?.content?.['application/json']?.schema;
    assert.ok(schema200, `${spec.id} missing 200 schema`);
    walkResponseSchema(schema200, spec.id);
  }

  for (const [defName, def] of Object.entries(keysSchema.$defs)) {
    const props = def.properties ?? {};
    if (Object.hasOwn(props, 'apiKey')) {
      assert.ok(
        defName === 'AiProviderKeyInput' || defName === 'AiProviderKeyTestInput',
        `apiKey must not appear in ${defName}`,
      );
      assert.equal(props.apiKey.writeOnly, true, `${defName}.apiKey must have writeOnly: true`);
    }
  }
});

test('AIK-C08: Ajv compiles AiProviderKeyInput and enforces length, ASCII printable, reason, verify and closed shape', () => {
  const { ajv, keysUrl } = buildAjv();
  const validate = ajv.getSchema(`${keysUrl}#/$defs/AiProviderKeyInput`);
  assert.ok(validate, 'Missing AiProviderKeyInput schema');

  assert.equal(validate({ apiKey: 'sk-test-12345678' }), true);
  assert.equal(validate({ apiKey: 'sk-test-12345678', verify: false, reason: 'Rotate after quota exhaustion' }), true);
  assert.equal(validate({ apiKey: '12345678', verify: true, reason: 'a' }), true);
  assert.equal(validate({ apiKey: 'a'.repeat(512), reason: 'b'.repeat(500) }), true);

  const invalidCases = [
    {},
    { verify: true },
    { apiKey: 'sk-test-12345678', extra: true },
    { apiKey: '1234567' },
    { apiKey: 'a'.repeat(513) },
    { apiKey: 'sk-test 12345678' },
    { apiKey: 'sk-test\t12345678' },
    { apiKey: 'sk-test-tiếng-việt' },
    { apiKey: 'sk-test-12345678', reason: '' },
    { apiKey: 'sk-test-12345678', reason: 'a'.repeat(501) },
    { apiKey: 'sk-test-12345678', verify: 'true' },
  ];
  for (const sample of invalidCases) {
    assert.equal(validate(sample), false, `Expected rejection for ${JSON.stringify(sample)}`);
  }
});

test('AIK-C09: Ajv compiles AiProviderList and AiProviderStatus and enforces counts, nulls, enums and uniqueness', () => {
  const { ajv, keysUrl } = buildAjv();
  const validateList = ajv.getSchema(`${keysUrl}#/$defs/AiProviderList`);
  const validateStatus = ajv.getSchema(`${keysUrl}#/$defs/AiProviderStatus`);
  assert.ok(validateList && validateStatus, 'Missing AiProviderList or AiProviderStatus schema');

  const mkStatus = (provider, overrides = {}) => ({
    provider,
    label: provider.toUpperCase(),
    configured: true,
    source: 'db',
    last4: 'a3f9',
    updatedAt: '2026-11-16T00:00:00Z',
    updatedBy: 'user-1',
    health: {
      state: 'ok',
      lastOkAt: '2026-11-16T00:00:00Z',
      lastErrorAt: null,
      lastErrorCategory: null,
    },
    usedBy: ['product_profile'],
    ...overrides,
  });

  const noneStatus = mkStatus('openai', {
    configured: false,
    source: 'none',
    last4: null,
    updatedAt: null,
    updatedBy: null,
    health: null,
    usedBy: [],
  });
  assert.equal(validateStatus(noneStatus), true, JSON.stringify(validateStatus.errors));

  const validList = {
    storeEnabled: true,
    providers: [
      mkStatus('xkiro'),
      mkStatus('groq', { source: 'env', updatedAt: null, updatedBy: null }),
      noneStatus,
      mkStatus('gemini', { usedBy: ['control_script'] }),
    ],
  };
  assert.equal(validateList(validList), true, JSON.stringify(validateList.errors));

  assert.equal(validateList({ ...validList, providers: validList.providers.slice(0, 3) }), false);
  assert.equal(validateList({ ...validList, providers: [...validList.providers, mkStatus('xkiro')] }), false);
  assert.equal(validateList({ ...validList, extra: 1 }), false);
  assert.equal(validateStatus({ ...noneStatus, source: 'file' }), false);
  assert.equal(validateStatus({ ...noneStatus, last4: '12345' }), false);
  assert.equal(validateStatus({ ...noneStatus, last4: '123' }), false);
  assert.equal(validateStatus({ ...noneStatus, usedBy: ['product_profile', 'product_profile'] }), false);
  assert.equal(validateStatus({ ...noneStatus, extra: true }), false);
});

test('AIK-C10: AiProviderKeyTestInput accepts {} and valid apiKey; AiProviderKeyTestResult rejects not_configured', () => {
  const { ajv, keysUrl } = buildAjv();
  const validateTestInput = ajv.getSchema(`${keysUrl}#/$defs/AiProviderKeyTestInput`);
  const validateTestResult = ajv.getSchema(`${keysUrl}#/$defs/AiProviderKeyTestResult`);
  assert.ok(validateTestInput && validateTestResult);

  assert.equal(validateTestInput({}), true);
  assert.equal(validateTestInput({ apiKey: 'sk-test-12345678' }), true);
  assert.equal(validateTestInput({ extra: true }), false);
  assert.equal(validateTestInput({ apiKey: 'short' }), false);

  assert.equal(validateTestResult({
    provider: 'openai',
    result: 'ok',
    testedAt: '2026-11-16T00:00:00Z',
  }), true);
  assert.equal(validateTestResult({
    provider: 'openai',
    result: 'not_configured',
    testedAt: '2026-11-16T00:00:00Z',
  }), false);
});

test('AIK-C11: delivery-registry entry is lifecycle-consistent, digest-bound, and marker matches status', () => {
  const doc = loadPublic();
  const registry = readJson('contracts/delivery-registry.json');
  const matches = (registry.entries ?? []).filter(entry => entry.taskId === TASK_ID);
  assert.equal(matches.length, 1, 'Expected exactly one registry entry for AIK-CONTRACT-01');
  const entry = matches[0];

  assert.ok(['planned', 'delivered'].includes(entry.status), `Unexpected entry status: ${entry.status}`);
  assert.deepEqual(entry.definitions, {});
  assert.deepEqual(entry.components?.internal, {});
  assert.deepEqual(Object.keys(entry.components?.public ?? {}).sort(), [...EXPECTED_COMPONENTS].sort());

  for (const compName of EXPECTED_COMPONENTS) {
    const schemaComp = doc.components?.schemas?.[compName];
    assert.ok(schemaComp, `Missing public component projection ${compName}`);
    assert.equal(schemaComp.$ref, `${SCHEMA_REF_PREFIX}${compName}`);
    assert.equal(entry.components.public[compName], contractDigest(schemaComp), `Component digest mismatch: ${compName}`);
  }

  assert.equal(entry.operations?.length, 4);
  for (const spec of EXPECTED_OPS) {
    const regOp = entry.operations.find(op => op.method === spec.method && op.path === spec.path);
    assert.ok(regOp, `Missing registry operation ${spec.method} ${spec.path}`);
    assert.equal(regOp.operationId, spec.operationId);
    const liveOp = doc.paths[spec.path]?.[spec.method.toLowerCase()];
    assert.ok(liveOp, `Missing live operation ${spec.method} ${spec.path}`);
    if (entry.status === 'planned') {
      assert.deepEqual(liveOp['x-recut-delivery'], { taskId: TASK_ID, status: 'contract-only' });
    } else {
      assert.equal(liveOp['x-recut-delivery'], undefined, `Delivered operation must carry no marker: ${spec.method} ${spec.path}`);
    }
    assert.equal(regOp.digest, contractDigest(liveOp), `Operation digest mismatch: ${spec.method} ${spec.path}`);
  }
});

test('AIK-C12: inventory classification matches registry status (planned vs delivered) and delivered requires live routes', () => {
  const doc = loadPublic();
  const manifest = readJson('contracts/frozen/control-script-v1.json');
  const registry = readJson('contracts/delivery-registry.json');
  const routes = scanServerRoutes(root, parseFastifyRoutes);
  const entry = (registry.entries ?? []).find(e => e.taskId === TASK_ID);
  assert.ok(entry, 'Missing AIK-CONTRACT-01 registry entry');
  assert.ok(['planned', 'delivered'].includes(entry.status), `Unexpected entry status: ${entry.status}`);

  const inventory = publicOperationInventory(doc, manifest, undefined, registry);
  if (entry.status === 'planned') {
    for (const spec of EXPECTED_OPS) {
      const key = `${spec.method} ${spec.path}`;
      assert.ok(inventory.contractOnly.includes(key), `${key} must be in contractOnly`);
      assert.ok(!inventory.implemented.includes(key), `${key} must not be in implemented`);
    }
  } else {
    for (const spec of EXPECTED_OPS) {
      const key = `${spec.method} ${spec.path}`;
      assert.ok(inventory.implemented.includes(key), `${key} must be in implemented`);
      assert.ok(!inventory.contractOnly.includes(key), `${key} must not be in contractOnly`);
      assert.ok(routes.includes(key), `${key} must have a scanned server route`);
    }
  }
  assert.doesNotThrow(() => assertRouteCoverage(routes, doc, manifest, undefined, registry));

  const deliveredDoc = clone(doc);
  const deliveredRegistry = clone(registry);
  const deliveredEntry = deliveredRegistry.entries.find(e => e.taskId === TASK_ID);
  assert.ok(deliveredEntry, 'Missing AIK-CONTRACT-01 registry entry');
  deliveredEntry.status = 'delivered';
  for (const spec of EXPECTED_OPS) {
    const op = deliveredDoc.paths[spec.path][spec.method.toLowerCase()];
    delete op['x-recut-delivery'];
    const regOp = deliveredEntry.operations.find(o => o.method === spec.method && o.path === spec.path);
    regOp.digest = contractDigest(op);
  }

  const deliveredInv = publicOperationInventory(deliveredDoc, manifest, undefined, deliveredRegistry);
  for (const spec of EXPECTED_OPS) {
    const key = `${spec.method} ${spec.path}`;
    assert.ok(deliveredInv.implemented.includes(key), `${key} must move to implemented when delivered`);
  }
  const opKeys = EXPECTED_OPS.map(s => `${s.method} ${s.path}`);
  assert.throws(
    () => assertRouteCoverage(routes.filter(r => !opKeys.includes(r)), deliveredDoc, manifest, undefined, deliveredRegistry),
    /Missing implemented route/,
  );
  assert.doesNotThrow(() => assertRouteCoverage([...routes, ...opKeys], deliveredDoc, manifest, undefined, deliveredRegistry));
});

test('AIK-C13: contracts/runtime.ts validates AiProviderKeyInput and rejects collisions with existing schemas', () => {
  const newSchema = loadSchema();
  const existingFiles = [
    'contracts/schemas/foundation.json',
    'contracts/schemas/admin.json',
    'contracts/schemas/product-media-v1.json',
    'contracts/schemas/generation-context-export-v1.json',
  ];
  const newNames = new Set(Object.keys(newSchema.$defs));
  for (const rel of existingFiles) {
    const existing = readJson(rel);
    const overlap = Object.keys(existing.$defs ?? {}).filter(name => newNames.has(name));
    assert.deepEqual(overlap, [], `DTO name collision with ${rel}: ${overlap.join(', ')}`);
  }

  const runnerCode = String.raw`
    import assert from 'node:assert/strict';
    import { validateContract, ContractViolation } from './contracts/runtime.ts';

    assert.doesNotThrow(() => validateContract('AiProviderKeyInput', { apiKey: 'sk-test-12345678' }));
    assert.doesNotThrow(() => validateContract('AiProviderKeyTestInput', {}));
    assert.throws(() => validateContract('AiProviderKeyInput', { apiKey: 'short' }), ContractViolation);
    assert.throws(() => validateContract('AiProviderKeyInput', { apiKey: 'sk-test-12345678', extra: true }), ContractViolation);
  `;
  assert.doesNotThrow(() => {
    execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', runnerCode], {
      cwd: root,
      encoding: 'utf8',
    });
  });
});

test('AIK-C14: validateJsonSchemas validates ai-provider-keys-v1.json and rejects malformed copies', () => {
  const foundation = readJson('contracts/schemas/foundation.json');
  const documents = ['public', 'internal-ai'].map(name => ({
    url: new URL(`../../contracts/openapi/${name}.json`, import.meta.url).href,
    document: readJson(`contracts/openapi/${name}.json`),
  }));
  const standalone = [
    {
      url: new URL('../../contracts/schemas/generation-context-v1.json', import.meta.url).href,
      document: readJson('contracts/schemas/generation-context-v1.json'),
    },
    {
      url: new URL('../../contracts/schemas/product-media-v1.json', import.meta.url).href,
      document: readJson('contracts/schemas/product-media-v1.json'),
    },
    {
      url: new URL('../../contracts/schemas/generation-context-export-v1.json', import.meta.url).href,
      document: readJson('contracts/schemas/generation-context-export-v1.json'),
    },
    {
      url: new URL('../../contracts/schemas/ai-provider-keys-v1.json', import.meta.url).href,
      document: loadSchema(),
    },
    {
      url: new URL('../../contracts/schemas/ai-connections-v1.json', import.meta.url).href,
      document: readJson('contracts/schemas/ai-connections-v1.json'),
    },
    {
      url: new URL('../../contracts/schemas/design-generation-v1.json', import.meta.url).href,
      document: readJson('contracts/schemas/design-generation-v1.json'),
    },
  ];
  assert.doesNotThrow(() => validateJsonSchemas(foundation, documents, standalone));

  const broken = clone(standalone);
  broken[3].document.$defs.AiProviderKeyInput.properties.apiKey.type = 'strng';
  assert.throws(() => validateJsonSchemas(foundation, documents, broken), /schema is invalid|type/i);
});

test('AIK-C16: publicOperationInventory allows registry-registered /api/v1/admin/* operations while failing closed on unreviewed admin paths', () => {
  const manifest = readJson('contracts/frozen/control-script-v1.json');
  const adminManifest = readJson('contracts/frozen/admin-contract-v1.json');
  const baseDoc = loadPublic();
  const baseRegistry = readJson('contracts/delivery-registry.json');

  // Hermetic probe on /api/v1/admin/ai-providers-probe
  const probePath = '/api/v1/admin/ai-providers-probe';
  const probeOp = {
    operationId: 'probeAdminAiProviders',
    summary: 'Probe planned admin operation',
    tags: ['Admin'],
    security: [{ bearerAuth: [] }],
    responses: { '200': { description: 'ok' } },
    'x-recut-delivery': { taskId: 'AIK-PROBE-01', status: 'contract-only' },
  };
  const probeDoc = clone(baseDoc);
  probeDoc.paths[probePath] = { get: probeOp };
  const probeRegistry = clone(baseRegistry);
  probeRegistry.entries.push({
    taskId: 'AIK-PROBE-01',
    status: 'planned',
    operations: [
      { method: 'GET', path: probePath, operationId: 'probeAdminAiProviders', digest: contractDigest(probeOp) },
    ],
    definitions: {},
    components: { public: {}, internal: {} },
  });

  const inv = publicOperationInventory(probeDoc, manifest, undefined, probeRegistry, adminManifest);
  assert.ok(inv.contractOnly.includes(`GET ${probePath}`));

  // Unreviewed /api/v1/admin/unreviewed (in neither admin manifest nor registry) must fail closed
  const unreviewedDoc = clone(probeDoc);
  unreviewedDoc.paths['/api/v1/admin/unreviewed'] = {
    get: { operationId: 'unreviewedAdmin', responses: {} },
  };
  assert.throws(
    () => publicOperationInventory(unreviewedDoc, manifest, undefined, probeRegistry, adminManifest),
    /Unreviewed admin operation/,
  );

  // /api/v1/me stays owned by the admin manifest: a registry entry cannot claim a new /api/v1/me operation
  const meOp = {
    operationId: 'probeMePost',
    responses: { '200': { description: 'ok' } },
    'x-recut-delivery': { taskId: 'AIK-PROBE-ME-01', status: 'contract-only' },
  };
  const meDoc = clone(probeDoc);
  meDoc.paths['/api/v1/me'].post = meOp;
  const meRegistry = clone(probeRegistry);
  meRegistry.entries.push({
    taskId: 'AIK-PROBE-ME-01',
    status: 'planned',
    operations: [{ method: 'POST', path: '/api/v1/me', operationId: 'probeMePost', digest: contractDigest(meOp) }],
    definitions: {},
    components: { public: {}, internal: {} },
  });
  assert.throws(
    () => publicOperationInventory(meDoc, manifest, undefined, meRegistry, adminManifest),
    /Unreviewed admin operation|Admin operation cannot also be in delivery registry/,
  );

  // Same key in both admin manifest and registry must fail
  const collideRegistry = clone(probeRegistry);
  const existingAdminOp = adminManifest.publicOperations[0];
  collideRegistry.entries.push({
    taskId: 'AIK-COLLIDE-01',
    status: 'planned',
    operations: [{ ...existingAdminOp }],
    definitions: {},
    components: { public: {}, internal: {} },
  });
  assert.throws(
    () => publicOperationInventory(probeDoc, manifest, undefined, collideRegistry, adminManifest),
    /collision|admin|unreviewed/i,
  );

  // Mutating an admin manifest operation's digest still fails
  const driftedDoc = clone(probeDoc);
  driftedDoc.paths['/api/v1/admin/users'].get.summary = 'drifted summary';
  assert.throws(
    () => publicOperationInventory(driftedDoc, manifest, undefined, probeRegistry, adminManifest),
    /Unreviewed admin operation/,
  );
});

test('AIK-C15: frozen schemas, internal-ai.json, contracts/frozen/** and existing public operation digests (ignoring AIK delivery marker) are unchanged from HEAD', () => {
  const guarded = [
    'contracts/schemas/foundation.json',
    'contracts/schemas/admin.json',
    'contracts/schemas/product-media-v1.json',
    'contracts/schemas/generation-context-v1.json',
    'contracts/schemas/generation-context-export-v1.json',
    'contracts/openapi/internal-ai.json',
  ];
  const diff = execFileSync('git', ['-C', root, 'diff', 'HEAD', '--stat', '--', ...guarded, 'contracts/frozen/'], {
    encoding: 'utf8',
  });
  assert.equal(diff.trim(), '', 'Frozen sources must have zero diff against HEAD');

  const normalize = buffer => buffer.toString('utf8').replace(/\r\n/g, '\n');
  for (const rel of guarded) {
    const head = execFileSync('git', ['-C', root, 'show', `HEAD:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 26 });
    assert.equal(normalize(readFileSync(resolve(root, rel))), normalize(head), rel);
  }

  const headPublic = JSON.parse(
    execFileSync('git', ['-C', root, 'show', 'HEAD:contracts/openapi/public.json'], { encoding: 'utf8', maxBuffer: 1 << 26 }),
  );
  const livePublic = loadPublic();
  const aikKeys = new Set(EXPECTED_OPS.map(spec => `${spec.method} ${spec.path}`));
  const withoutDeliveryMarker = op => {
    const copy = clone(op);
    delete copy['x-recut-delivery'];
    return copy;
  };
  for (const [path, item] of Object.entries(headPublic.paths)) {
    for (const method of Object.keys(item).filter(m => HTTP_METHODS.includes(m))) {
      const liveOp = livePublic.paths[path]?.[method];
      assert.ok(liveOp, `Removed existing operation ${method.toUpperCase()} ${path}`);
      const key = `${method.toUpperCase()} ${path}`;
      const actualDigest = aikKeys.has(key) ? contractDigest(withoutDeliveryMarker(liveOp)) : contractDigest(liveOp);
      const expectedDigest = aikKeys.has(key) ? contractDigest(withoutDeliveryMarker(item[method])) : contractDigest(item[method]);
      assert.equal(
        actualDigest,
        expectedDigest,
        `Existing operation digest changed: ${key}`,
      );
    }
  }
});
