import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import ts from 'typescript';
import { assertGeneratedCurrent, validateJsonSchemas, publicOperationInventory, assertRouteCoverage, scanServerRoutes } from '../../scripts/contracts.mjs';
import * as contractTools from '../../scripts/contracts.mjs';
import { analyzeSources } from '../../scripts/check-boundaries.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const read = path => readFileSync(resolve(root, path), 'utf8');
const foundation = JSON.parse(read('contracts/schemas/foundation.json'));
const freeze = JSON.parse(read('contracts/frozen/control-script-v1.json'));
const projectListFreeze = JSON.parse(read('contracts/frozen/project-list-v1.json'));
const mvpFreeze = JSON.parse(read('contracts/frozen/control-script-mvp-v1.2.json'));
const documents = ['public', 'internal-ai'].map(name => ({
  url: new URL(`../../contracts/openapi/${name}.json`, import.meta.url).href,
  document: JSON.parse(read(`contracts/openapi/${name}.json`)),
}));
const standaloneSchemas = [
  {
    url: new URL('../../contracts/schemas/generation-context-v1.json', import.meta.url).href,
    document: JSON.parse(read('contracts/schemas/generation-context-v1.json')),
  },
  {
    url: new URL('../../contracts/schemas/product-media-v1.json', import.meta.url).href,
    document: JSON.parse(read('contracts/schemas/product-media-v1.json')),
  },
  {
    url: new URL('../../contracts/schemas/generation-context-export-v1.json', import.meta.url).href,
    document: JSON.parse(read('contracts/schemas/generation-context-export-v1.json')),
  },
];

test('all shared definitions and public/internal OpenAPI schema roots compile eagerly', () => {
  validateJsonSchemas(foundation, documents, standaloneSchemas);
});

test('PL-CG-001: exact project-list successor accepts only the reviewed additive wire', () => {
  assert.equal(typeof contractTools.validateProjectListSuccessor, 'function');
  assert.doesNotThrow(() => contractTools.validateProjectListSuccessor(documents[0].document,
    projectListFreeze, mvpFreeze));
  const changed = structuredClone(documents[0].document);
  changed.paths['/api/v1/projects'].get.responses['200'].description = 'forged';
  assert.throws(() => contractTools.validateProjectListSuccessor(changed, projectListFreeze, mvpFreeze),
    /project-list.*drift|operation drift/i);
});

test('PL-CG-002: changed, forged or missing project-list manifest is rejected', () => {
  assert.equal(typeof contractTools.validateProjectListSuccessor, 'function');
  const forged = structuredClone(projectListFreeze);
  forged.activation.addedPublicOperations[0].digest = '0'.repeat(64);
  assert.throws(() => contractTools.validateProjectListSuccessor(documents[0].document, forged, mvpFreeze),
    /manifest|drift/i);
  const removed = structuredClone(documents[0].document);
  delete removed.components.schemas.ProjectListPage;
  assert.throws(() => contractTools.validateProjectListSuccessor(removed, projectListFreeze, mvpFreeze),
    /component|drift/i);
});

test('invalid OpenAPI structure is rejected independently of type generation', async () => {
  await assert.rejects(SwaggerParser.validate({ openapi: '3.1.0', paths: {} }), /info/);
});

test('unused invalid shared JSON Schema cannot hide behind lazy runtime validation', () => {
  const bad = structuredClone(foundation);
  bad.$defs.UnusedInvalid = { type: 'not-json-schema-type' };
  assert.throws(() => validateJsonSchemas(bad, documents), /schema is invalid/);
});

test('unused invalid OpenAPI 3.1 component is rejected even when SwaggerParser accepts it', async () => {
  const document = { openapi: '3.1.0', info: { title: 'Probe', version: '1' }, paths: {},
    components: { schemas: { UnusedInvalid: { type: 'not-json-schema-type' } } } };
  await SwaggerParser.validate(structuredClone(document));
  assert.throws(() => validateJsonSchemas(foundation, [{ url: documents[0].url, document }]), /type|schema/);
});

test('invalid inline request/parameter schema and unresolved refs are rejected', () => {
  const bad = structuredClone(documents);
  bad[0].document.paths['/api/v1/projects'].post.parameters[0].schema.type = 'invalid';
  assert.throws(() => validateJsonSchemas(foundation, bad), /type|schema/);
  const badBody = structuredClone(documents);
  badBody[0].document.paths['/api/v1/projects'].post.requestBody.content['application/json'].schema = { type: 'invalid' };
  assert.throws(() => validateJsonSchemas(foundation, badBody), /type|schema/);
  const missing = structuredClone(foundation);
  missing.$defs.UnusedRef = { $ref: '#/$defs/DoesNotExist' };
  assert.throws(() => validateJsonSchemas(missing, documents), /resolve reference/);
});

test('examples are data, not an alternative schema source', () => {
  const withExample = structuredClone(documents);
  withExample[0].document.paths['/api/v1/projects'].post.requestBody.content['application/json'].example = {
    schema: 'not a JSON Schema Object',
  };
  validateJsonSchemas(foundation, withExample, standaloneSchemas);
});

test('generated drift rejects stale public and internal output but permits newline normalization', () => {
  for (const name of ['public', 'internal-ai']) {
    const actual = read(`contracts/generated/${name}.ts`);
    assertGeneratedCurrent(name, actual.replace(/\r?\n/g, '\r\n'), actual);
    assert.throws(() => assertGeneratedCurrent(name, actual + '\n// stale', actual), /types are stale/);
  }
});

function operations(document) {
  return Object.entries(document.paths).flatMap(([path, item]) => Object.keys(item)
    .filter(method => ['get', 'post', 'put', 'patch', 'delete'].includes(method))
    .map(method => `${method.toUpperCase()} ${path}`)).sort();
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

test('Fastify inventory covers implemented public operations; only digest-bound contract-only routes may be absent', () => {
  const routes = scanServerRoutes(root, parseFastifyRoutes);
  assertRouteCoverage(routes, documents[0].document, freeze);
  const inventory = publicOperationInventory(documents[0].document, freeze);
  const plannedSet = new Set(inventory.contractOnly);
  assert.deepEqual(routes.filter(route => !plannedSet.has(route)).sort(), inventory.implemented);
  // Derived from the contract and registry, not hardcoded: contract-only = the frozen freeze-time operations
  // (five Control Script operations plus the project-list freeze, still marked contract-only) plus every planned
  // registry operation.
  const publicDoc = documents[0].document;
  const registry = JSON.parse(read('contracts/delivery-registry.json'));
  const plannedOps = registry.entries.filter(entry => entry.status === 'planned')
    .flatMap(entry => entry.operations.map(op => `${op.method} ${op.path}`));
  const markedOps = Object.entries(publicDoc.paths).flatMap(([path, item]) => Object.entries(item)
    .filter(([method, op]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method)
      && op['x-recut-delivery']?.status === 'contract-only')
    .map(([method, op]) => ({ key: `${method.toUpperCase()} ${path}`, tags: op.tags ?? [] })));
  const controlScriptOps = markedOps.filter(op => op.tags.includes('Control Script')).map(op => op.key);
  const allOps = operations(publicDoc);
  const expectedContractOnly = [...new Set(markedOps.map(op => op.key))].sort();
  assert.equal(controlScriptOps.length, 5, 'five Control Script freeze-time operations stay contract-only');
  assert.ok(inventory.contractOnly.includes('GET /api/v1/projects'), 'project-list freeze stays contract-only');
  assert.deepEqual(plannedOps.filter(key => !expectedContractOnly.includes(key)), [],
    'every planned registry operation carries its contract-only marker');
  assert.deepEqual([...inventory.contractOnly].sort(), expectedContractOnly);
  assert.equal(inventory.contractOnly.length, controlScriptOps.length + 1 + plannedOps.length);
  assert.equal(inventory.implemented.length, allOps.length - expectedContractOnly.length);
  assert.deepEqual([...inventory.implemented, ...inventory.contractOnly].sort(), allOps);
});

test('actual Fastify registration/auth covers implemented routes and never skips an old route', () => {
  // Inject fake services only: exercises real registration/auth/error validation without a DB/server.
  const output = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', String.raw`
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { buildFastifyApp } from './server/src/fastify-app.ts';
    import { publicOperationInventory } from './scripts/contracts.mjs';
    const document = JSON.parse(readFileSync('contracts/openapi/public.json', 'utf8'));
    const freeze = JSON.parse(readFileSync('contracts/frozen/control-script-v1.json', 'utf8'));
    const planned = new Set(publicOperationInventory(document, freeze).contractOnly);
    const app = buildFastifyApp({ productProfile: {}, creativeSetup: {}, creativeAngle: {}, productMedia: {}, generationContext: {} }, new Map(), false);
    try {
      await app.ready();
      for (const [path, item] of Object.entries(document.paths)) {
        for (const method of Object.keys(item).filter(m => ['get','post','put','patch','delete'].includes(m))) {
          const registered = app.hasRoute({ method: method.toUpperCase(), url: path.replace(/\{(\w+)\}/g, ':$1') });
          if (!registered) {
            assert(planned.has(method.toUpperCase() + ' ' + path), 'Missing implemented route: ' + path);
            continue;
          }
          const response = await app.inject({ method: method.toUpperCase(), url: path.replace(/\{\w+\}/g, 'id-1') });
          assert.equal(response.statusCode, path === '/api/v1/health' ? 200 : 401);
          if (path !== '/api/v1/health') {
            assert.equal(response.json().code, 'UNAUTHORIZED');
            assert.deepEqual(response.json().details, {});
          }
        }
      }
      console.log('registration/auth PASS');
    } finally { await app.close(); }
  `], { cwd: root, encoding: 'utf8', timeout: 15000 });
  assert.match(output, /registration\/auth PASS/);
});

function duplicateNames(text, names) {
  const source = ts.createSourceFile('api.ts', text, ts.ScriptTarget.Latest, true);
  return source.statements.filter(node => (ts.isInterfaceDeclaration(node)
    || (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type)))
    && names.has(node.name.text)).map(node => node.name.text);
}

test('feature API adapters do not declare handwritten DTOs with canonical public schema names', () => {
  const names = new Set(Object.keys(documents[0].document.components.schemas));
  assert.deepEqual(duplicateNames('interface Product { id: string }', names), ['Product']);
  assert.deepEqual(duplicateNames("type Product = components['schemas']['Product']; interface ProductForm { name: string }", names), []);
  const walk = (directory, api = false) => {
    for (const entry of readdirSync(resolve(root, directory), { withFileTypes: true })) {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) walk(path, api || entry.name === 'api');
      else if (api && /\.tsx?$/.test(entry.name)) assert.deepEqual(duplicateNames(read(path), names), [], path);
    }
  };
  walk('src');
  // Name-collision guard only; structurally similar differently named forms/views still need review.
});

test('target domain cannot reverse authority by importing generated public DTOs', () => {
  assert.match(analyzeSources({
    'server/src/modules/probe/domain/entity.ts': "import type { components } from '../../../../../contracts/generated/public';",
  }).join('\n'), /BE domain/);
});
