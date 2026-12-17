import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import ts from 'typescript';
import { tsImport } from 'tsx/esm/api';
import {
  contractDigest,
  publicOperationInventory,
  assertRouteCoverage,
  scanServerRoutes,
  validateJsonSchemas,
} from '../../scripts/contracts.mjs';

const { inspectGenerationContext } = await tsImport('../../contracts/generation-context.ts', import.meta.url);
const { validateContract, ContractViolation } = await tsImport('../../contracts/runtime.ts', import.meta.url);

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const readJson = path => JSON.parse(read(path));
const foundation = readJson('contracts/schemas/foundation.json');
const generationContext = readJson('contracts/schemas/generation-context-v1.json');
const exportSchema = readJson('contracts/schemas/generation-context-export-v1.json');
const publicDocument = readJson('contracts/openapi/public.json');
const internalDocument = readJson('contracts/openapi/internal-ai.json');
const manifest = readJson('contracts/frozen/control-script-v1.json');
const deliveryRegistry = readJson('contracts/delivery-registry.json');
const fixtureContext = readJson('ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/generation-context.json');
const clone = value => structuredClone(value);

const TASK_ID = 'CONTRACT-GENCTX-EXPORT-01';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
const OP_PATH = '/api/v1/projects/{projectId}/generation-context';
const componentNames = ['GenerationContextExport', 'GenerationContextReport', 'GenerationContextIssue'];
const href = path => new URL(`../../${path}`, import.meta.url).href;
const exportUrl = href('contracts/schemas/generation-context-export-v1.json');

function buildAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(foundation, href('contracts/schemas/foundation.json'));
  ajv.addSchema(generationContext, href('contracts/schemas/generation-context-v1.json'));
  ajv.addSchema(exportSchema, exportUrl);
  return ajv;
}
const validateDef = name => buildAjv().getSchema(`${exportUrl}#/$defs/${name}`);

function validExport() {
  return { context: clone(fixtureContext), report: inspectGenerationContext(fixtureContext) };
}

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

const operation = () => publicDocument.paths[OP_PATH]?.get;

test('GCE-TC-001: standalone schema validates, is closed everywhere, and exposes exactly the three $defs', () => {
  const documents = ['public', 'internal-ai'].map(name => ({
    name, url: href(`contracts/openapi/${name}.json`), document: readJson(`contracts/openapi/${name}.json`),
  }));
  assert.doesNotThrow(() => validateJsonSchemas(foundation, documents, [
    { url: href('contracts/schemas/generation-context-v1.json'), document: generationContext },
    { url: href('contracts/schemas/product-media-v1.json'), document: readJson('contracts/schemas/product-media-v1.json') },
    { url: exportUrl, document: exportSchema },
    { url: href('contracts/schemas/ai-provider-keys-v1.json'), document: readJson('contracts/schemas/ai-provider-keys-v1.json') },
    { url: href('contracts/schemas/ai-connections-v1.json'), document: readJson('contracts/schemas/ai-connections-v1.json') },
    { url: href('contracts/schemas/design-generation-v1.json'), document: readJson('contracts/schemas/design-generation-v1.json') },
  ]));
  assert.deepEqual(Object.keys(exportSchema.$defs).sort(), [...componentNames].sort());
  for (const [name, def] of Object.entries(exportSchema.$defs)) {
    assert.equal(def.additionalProperties, false, `${name} must be closed`);
  }
  assert.deepEqual([...exportSchema.$defs.GenerationContextExport.required].sort(), ['context', 'report']);
  assert.equal(exportSchema.$defs.GenerationContextExport.properties.context.$ref, 'generation-context-v1.json');
  assert.deepEqual([...exportSchema.$defs.GenerationContextReport.required].sort(),
    ['contractReady', 'deferredChecks', 'executionReady', 'issues', 'schemaValid', 'semanticValid']);
  assert.equal(exportSchema.$defs.GenerationContextReport.properties.executionReady.const, false);
  assert.deepEqual([...exportSchema.$defs.GenerationContextIssue.required].sort(), ['code', 'path']);
});

test('GCE-TC-002: a real assembled-shape example (existing fixture + inspector report) is accepted, including a not-ready report', () => {
  const validate = validateDef('GenerationContextExport');
  const example = validExport();
  assert.equal(example.report.contractReady, true);
  assert.equal(validate(example), true, JSON.stringify(validate.errors));

  // contractReady=false is still a valid 200 body: issues carry the reason, executionReady stays false.
  const notReady = {
    context: example.context,
    report: { ...example.report, semanticValid: false, contractReady: false, issues: [{ code: 'EXAMPLE_ISSUE', path: '' }] },
  };
  assert.equal(validate(notReady), true, JSON.stringify(validate.errors));
});

test('GCE-TC-003: invalid exports are rejected (missing parts, executionReady true, extra properties, wrong types, unknown schemaVersion)', () => {
  const validate = validateDef('GenerationContextExport');
  const base = validExport();
  const mutate = fn => { const value = clone(base); fn(value); return value; };
  const cases = {
    'missing report': mutate(v => { delete v.report; }),
    'missing context': mutate(v => { delete v.context; }),
    'executionReady true': mutate(v => { v.report.executionReady = true; }),
    'extra top-level property': mutate(v => { v.extra = true; }),
    'extra report property': mutate(v => { v.report.extra = true; }),
    'extra issue property': mutate(v => { v.report.issues = [{ code: 'X', path: '', extra: 1 }]; }),
    'schemaValid not boolean': mutate(v => { v.report.schemaValid = 'yes'; }),
    'contractReady not boolean': mutate(v => { v.report.contractReady = 1; }),
    'issues not array': mutate(v => { v.report.issues = {}; }),
    'issue code empty': mutate(v => { v.report.issues = [{ code: '', path: '' }]; }),
    'issue path missing': mutate(v => { v.report.issues = [{ code: 'X' }]; }),
    'deferredChecks empty string': mutate(v => { v.report.deferredChecks = ['']; }),
    'deferredChecks missing': mutate(v => { delete v.report.deferredChecks; }),
    'unknown context schemaVersion': mutate(v => { v.context.schemaVersion = 'generation-context-v2'; }),
    'context not an object': mutate(v => { v.context = 'text'; }),
  };
  for (const [label, value] of Object.entries(cases)) {
    assert.equal(validate(value), false, `${label} must be rejected`);
  }
  assert.equal(validateDef('GenerationContextReport')({ ...base.report, executionReady: true }), false);
  assert.equal(validateDef('GenerationContextIssue')({ code: 'X', path: '' }), true);
});

test('GCE-TC-004: getGenerationContext has the exact method/path/operationId, inherited bearer security, and documented responses', () => {
  const op = operation();
  assert.ok(op, `Missing GET ${OP_PATH}`);
  assert.equal(op.operationId, 'getGenerationContext');
  assert.ok(typeof op.summary === 'string' && op.summary.length > 0);
  assert.equal(Object.keys(publicDocument.paths[OP_PATH]).join(','), 'get', 'only GET is declared (read-only)');
  assert.equal(op.security, undefined, 'default bearer security is inherited');
  assert.deepEqual(publicDocument.security, [{ bearerAuth: [] }]);
  assert.equal(op.requestBody, undefined);
  assert.deepEqual(op.parameters, [{
    name: 'projectId', in: 'path', required: true, schema: { $ref: '../schemas/foundation.json#/$defs/Id' },
  }]);
  assert.deepEqual(Object.keys(op.responses).sort(), ['200', '401', '404', '409', 'default']);
  assert.equal(op.responses['200'].content['application/json'].schema.$ref,
    '../schemas/generation-context-export-v1.json#/$defs/GenerationContextExport');
  const errorRef = '../schemas/foundation.json#/$defs/Error';
  for (const status of ['401', '404', '409', 'default']) {
    assert.equal(op.responses[status].content['application/json'].schema.$ref, errorRef, status);
  }
  assert.deepEqual(op.responses['401']['x-recut-error-codes'], ['UNAUTHORIZED']);
  assert.deepEqual(op.responses['404']['x-recut-additional-error-codes'], ['NOT_FOUND']);
  assert.deepEqual(op.responses['409']['x-recut-additional-error-codes'],
    ['ANGLE_NOT_SELECTED', 'SCRIPT_NOT_APPROVED', 'SCRIPT_CONTEXT_STALE', 'UPSTREAM_INCONSISTENT']);
  assert.match(op.description, /200 is returned even when report\.contractReady is false/);
  assert.match(op.description, /409 means a prerequisite is missing, stale or inconsistent/);
  assert.match(op.description, /Read-only/);
  for (const name of componentNames) {
    assert.equal(publicDocument.components.schemas[name].$ref,
      `../schemas/generation-context-export-v1.json#/$defs/${name}`);
  }
});

test('GCE-TC-005: delivered state: marker absent; registry entry delivered with the marker-free digest; component digests match', () => {
  assert.equal(operation()['x-recut-delivery'], undefined, 'delivered operation carries no delivery marker');
  const entries = deliveryRegistry.entries.filter(entry => entry.taskId === TASK_ID);
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.status, 'delivered');
  assert.deepEqual(entry.operations, [{
    method: 'GET', path: OP_PATH, operationId: 'getGenerationContext', digest: contractDigest(operation()),
  }]);
  assert.deepEqual(entry.definitions, {});
  assert.deepEqual(entry.components.internal, {});
  assert.deepEqual(Object.keys(entry.components.public).sort(), [...componentNames].sort());
  for (const [name, hash] of Object.entries(entry.components.public)) {
    assert.equal(contractDigest(publicDocument.components.schemas[name]), hash, name);
  }
  assert.equal(internalDocument.components.schemas.GenerationContextExport, undefined);

  // Every still-planned registry operation must keep its marker; delivered ones must not carry one.
  for (const registered of deliveryRegistry.entries) {
    for (const op of registered.operations) {
      const live = publicDocument.paths[op.path]?.[op.method.toLowerCase()];
      assert.deepEqual(live?.['x-recut-delivery'],
        registered.status === 'planned' ? { taskId: registered.taskId, status: 'contract-only' } : undefined, op.operationId);
    }
  }
  const inventory = publicOperationInventory(publicDocument, manifest, undefined, deliveryRegistry);
  assert.ok(inventory.implemented.includes(`GET ${OP_PATH}`));
  assert.ok(!inventory.contractOnly.includes(`GET ${OP_PATH}`));
});

test('GCE-TC-006: delivered route is required by coverage; planned semantics hold hermetically with and without a route', () => {
  const operationKey = `GET ${OP_PATH}`;
  const allOperations = Object.entries(publicDocument.paths).flatMap(([path, item]) => Object.keys(item)
    .filter(method => METHODS.includes(method)).map(method => `${method.toUpperCase()} ${path}`));

  // a. Delivered state with the real contract, registry and scanned routes.
  const routes = scanServerRoutes(root, parseFastifyRoutes);
  assert.doesNotThrow(() => assertRouteCoverage(routes, publicDocument, manifest, undefined, deliveryRegistry));
  const inventory = publicOperationInventory(publicDocument, manifest, undefined, deliveryRegistry);
  assert.ok(inventory.implemented.includes(operationKey));
  assert.ok(routes.includes(operationKey), 'the delivered operation must have a live route');
  assert.throws(
    () => assertRouteCoverage(routes.filter(route => route !== operationKey), publicDocument, manifest, undefined, deliveryRegistry),
    /Missing implemented route: GET \/api\/v1\/projects\/\{projectId\}\/generation-context/,
  );
  // Derived counts: contract-only = operations still marked contract-only (frozen freeze-time operations + still-planned registry operations).
  const planned = deliveryRegistry.entries.filter(e => e.status === 'planned')
    .flatMap(e => e.operations.map(op => `${op.method} ${op.path}`));
  const markedContractOnly = allOperations.filter(key => {
    const [method, path] = key.split(' ');
    return publicDocument.paths[path][method.toLowerCase()]['x-recut-delivery']?.status === 'contract-only';
  });
  assert.equal(inventory.contractOnly.length, new Set([...markedContractOnly, ...planned]).size);
  assert.equal(inventory.implemented.length, allOperations.length - inventory.contractOnly.length - inventory.adminPlanned.length);
  for (const key of inventory.implemented) assert.ok(routes.includes(key), `Missing implemented route: ${key}`);

  // b. Planned semantics preserved on clones: marker restored and registry entry set back to planned.
  const plannedDocument = clone(publicDocument);
  plannedDocument.paths[OP_PATH].get['x-recut-delivery'] = { taskId: TASK_ID, status: 'contract-only' };
  const plannedRegistry = clone(deliveryRegistry);
  const plannedEntry = plannedRegistry.entries.find(entry => entry.taskId === TASK_ID);
  plannedEntry.status = 'planned';
  plannedEntry.operations[0].digest = contractDigest(plannedDocument.paths[OP_PATH].get);
  const plannedInventory = publicOperationInventory(plannedDocument, manifest, undefined, plannedRegistry);
  assert.ok(plannedInventory.contractOnly.includes(operationKey));
  assert.ok(!plannedInventory.implemented.includes(operationKey));
  assert.equal(plannedInventory.contractOnly.length, inventory.contractOnly.length + 1);
  assert.doesNotThrow(() => assertRouteCoverage(routes, plannedDocument, manifest, undefined, plannedRegistry),
    'planned operation may have a route');
  assert.doesNotThrow(() => assertRouteCoverage(routes.filter(route => route !== operationKey),
    plannedDocument, manifest, undefined, plannedRegistry), 'planned operation needs no route');
});

test('GCE-TC-007: foundation.json, generation-context-v1.json and contracts/frozen/** are byte-identical to HEAD', () => {
  const diff = execFileSync('git', ['-C', root, 'diff', 'HEAD', '--stat', '--',
    'contracts/schemas/foundation.json', 'contracts/schemas/generation-context-v1.json', 'contracts/frozen/'],
  { encoding: 'utf8' });
  assert.equal(diff.trim(), '', 'frozen sources must have zero diff against HEAD');
  for (const path of ['contracts/schemas/foundation.json', 'contracts/schemas/generation-context-v1.json']) {
    const head = execFileSync('git', ['-C', root, 'show', `HEAD:${path}`], { encoding: 'buffer', maxBuffer: 1 << 26 });
    const normalize = buffer => buffer.toString('utf8').replace(/\r\n/g, '\n');
    assert.equal(normalize(readFileSync(resolve(root, path))), normalize(head), path);
  }
});

test('GCE-TC-008: validateContract(GenerationContextExport) resolves the nested generation-context-v1 reference', () => {
  const example = validExport();
  assert.doesNotThrow(() => validateContract('GenerationContextExport', example));
  assert.doesNotThrow(() => validateContract('GenerationContextReport', example.report));
  assert.doesNotThrow(() => validateContract('GenerationContextIssue', { code: 'X', path: '$.a' }));
  assert.throws(() => validateContract('GenerationContextExport', { ...example, extra: 1 }), ContractViolation);
  assert.throws(() => validateContract('GenerationContextExport', { report: example.report }), ContractViolation);
  const badVersion = clone(example);
  badVersion.context.schemaVersion = 'generation-context-v2';
  assert.throws(() => validateContract('GenerationContextExport', badVersion), ContractViolation);
  assert.throws(() => validateContract('GenerationContextReport', { ...example.report, executionReady: true }), ContractViolation);
  // Existing names keep resolving to their original owners.
  assert.doesNotThrow(() => validateContract('Money', { amount: 1, currency: 'VND' }));
  assert.ok(!Object.keys(foundation.$defs).some(name => componentNames.includes(name)), 'no collision with foundation');
});
