import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { tsImport } from 'tsx/esm/api';
import { contractDigest, publicOperationInventory } from '../../scripts/contracts.mjs';
import * as contractTools from '../../scripts/contracts.mjs';

const taskId = 'AIC-CONTRACT-01';
const schemaPath = 'contracts/schemas/ai-connections-v1.json';
const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const schema = () => {
  assert.ok(existsSync(new URL('../../' + schemaPath, import.meta.url)), 'Custom connection schema must exist');
  return read(schemaPath);
};
const ops = [
  ['get', '/ai-connections', 'listAiConnections'],
  ['post', '/ai-connections', 'createAiConnection'],
  ['get', '/ai-connections/{connectionId}/versions', 'listAiConnectionVersions'],
  ['post', '/ai-connections/{connectionId}/versions', 'createAiConnectionVersion'],
  ['post', '/ai-connection-versions/{versionId}/catalog', 'discoverAiConnectionModels'],
  ['get', '/ai-model-selections', 'listAiModelSelections'],
  ['post', '/ai-model-selections', 'createAiModelSelection'],
  ['post', '/ai-model-selections/{selectionId}/tests', 'testAiModelSelection'],
  ['get', '/ai-projects', 'listAiConfigurationProjects'],
  ['get', '/ai-projects/{projectId}/config', 'getProjectAiConfig'],
  ['put', '/ai-projects/{projectId}/config', 'putProjectAiConfig'],
].map(([method, suffix, id]) => ({ method, path: '/api/v1/admin' + suffix, id }));
function validator(name) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(read('contracts/schemas/foundation.json'), 'https://recut.test/foundation.json');
  ajv.addSchema(schema(), 'https://recut.test/ai-connections-v1.json');
  const validate = ajv.getSchema('https://recut.test/ai-connections-v1.json#/$defs/' + name);
  assert.ok(validate, name);
  return value => validate(value);
}
const id = '00000000-0000-4000-8000-000000000001';
const date = '2026-11-23T10:00:00Z';
const connectionInput = () => ({ name: 'My gateway', baseUrl: 'https://gateway.example/v1', protocol: 'openai_chat_completions', apiKey: 'synthetic-test-key', reason: 'Configure gateway' });
const bindings = () => ({ product_profile: id, creative_angle: null, control_script: null });

test('AICC01 eleven delivered operations have admin guards, safe errors and idempotent writes', () => {
  const doc = read('contracts/openapi/public.json');
  const found = [];
  for (const [path, item] of Object.entries(doc.paths)) for (const [method, operation] of Object.entries(item)) {
    if (ops.some(o=>o.id===operation.operationId)) found.push(method + ' ' + path);
  }
  assert.deepEqual(found.sort(), ops.map(o => o.method + ' ' + o.path).sort());
  for (const { path, method, id: operationId } of ops) {
    const op = doc.paths[path][method];
    assert.equal(op.operationId, operationId);
    assert.deepEqual(op.security, [{ bearerAuth: [] }]);
    assert.match(op.description, /active admin/i);
    assert.equal(op['x-recut-delivery'], undefined);
    for (const [status, response] of Object.entries(op.responses)) {
      assert.match(response.headers['Cache-Control'].description, /no-store/);
      if (Number(status) >= 400) assert.equal(response.content['application/json'].schema.$ref, '../schemas/foundation.json#/$defs/Error');
    }
    for (const status of ['401', '403', '422', '500']) assert.ok(op.responses[status]);
    if (method !== 'get') {
      assert.ok(op.parameters.some(p => p.in === 'header' && p.name === 'Idempotency-Key' && p.required));
      assert.ok(op.responses['409']);
    } else assert.equal(op.requestBody, undefined);
  }
});

test('AICC02 all success response references are closed and recursively secret-free', () => {
  const doc = read('contracts/openapi/public.json');
  const defs = schema().$defs;
  const seen = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.$ref) {
      const name = node.$ref.split('/').at(-1);
      if (defs[name] && !seen.has(name)) { seen.add(name); visit(defs[name]); }
    }
    if (node.type === 'object') assert.equal(node.additionalProperties, false);
    for (const key of Object.keys(node.properties ?? {})) assert.ok(!/^(apiKey|secret|ciphertext|iv|authTag|token|password|prompt|inputSnapshot|outputSnapshot|headers)$/i.test(key), key);
    Object.values(node).forEach(visit);
  }
  for (const { path, method } of ops) for (const [status, response] of Object.entries(doc.paths[path][method].responses)) {
    if (Number(status) < 300) visit(response.content['application/json'].schema);
  }
  assert.ok(seen.has('AiConnectionVersion'));
  assert.ok(seen.has('AiModelSelection'));
});

test('AICC03 creation/version input requires key re-entry, explicit protocol and bounded HTTPS syntax', () => {
  const valid = validator('AiConnectionCreateInput');
  const base = connectionInput();
  assert.equal(valid(base), true);
  for (const baseUrl of ['http://gateway.example/v1', 'https://user:password@gateway.example/v1', 'https://gateway.example/v1?key=x', 'https://gateway.example/v1#x', 'https://gateway.example/v1\n']) {
    assert.equal(valid({ ...base, baseUrl }), false, baseUrl);
  }
  for (const value of [{ ...base, apiKey: '' }, { ...base, apiKey: 'a\nbbbbbbbb' }, { ...base, apiKey: 'x'.repeat(513) }, { ...base, protocol: 'anthropic' }, { ...base, headers: {} }]) assert.equal(valid(value), false);
  const version = validator('AiConnectionVersionInput');
  const input = { ...base, expectedRevision: 1 };
  delete input.name;
  assert.equal(version(input), true);
  delete input.apiKey;
  assert.equal(version(input), false);
  assert.equal(schema().$defs.AiConnectionSecret.writeOnly, true);
});

test('AICC04 catalog result never turns an unsuccessful or partial response into selectable models', () => {
  const valid = validator('AiModelCatalog');
  const base = { id, connectionVersionId: id, fetchedAt: date, result: 'ok', models: [{ id: 'vendor/model-1' }] };
  assert.equal(valid(base), true);
  assert.equal(valid({ ...base, result: 'auth_rejected', models: [] }), true);
  assert.equal(valid({ ...base, result: 'auth_rejected' }), false);
  assert.equal(valid({ ...base, result: 'partial' }), false);
  assert.equal(valid({ ...base, models: Array.from({ length: 501 }, (_, n) => ({ id: String(n) })) }), false);
  assert.equal(valid({ ...base, models: [{ id: 'm', endpoint: 'https://evil.example' }] }), false);
});

test('AICC05 model tests require explicit provider consent and disjoint smoke/capability modes', () => {
  const valid = validator('AiModelTestInput');
  const base = { mode: 'smoke', capability: null, consentToProviderRequest: true, maxOutputTokens: 1024 };
  assert.equal(valid(base), true);
  assert.equal(valid({ ...base, mode: 'capability', capability: 'control_script' }), true);
  for (const value of [{ ...base, consentToProviderRequest: false }, { ...base, mode: 'capability' }, { ...base, capability: 'control_script' }, { ...base, maxOutputTokens: 4097 }, { ...base, capability: 'video' }, { ...base, prompt: 'private project' }]) assert.equal(valid(value), false);
});

test('AICC06 configuration requires a complete three-capability map and expected revision', () => {
  const valid = validator('AiProjectConfigInput');
  const base = { expectedRevision: 0, bindings: bindings(), reason: 'Apply selected model' };
  assert.equal(valid(base), true);
  for (const value of [{ ...base, expectedRevision: -1 }, { ...base, expectedRevision: 1.5 }, { ...base, bindings: { ...bindings(), video: id } }, { ...base, bindings: { product_profile: id } }, { ...base, secret: 'x' }]) assert.equal(valid(value), false);
  delete base.expectedRevision;
  assert.equal(valid(base), false);
});

test('AICC07 saved selection metadata binds exact version/model and uses explicit unknown test results', () => {
  const valid = validator('AiModelSelection');
  const value = { id, name: 'Model 1', connectionVersionId: id, modelId: 'vendor/model-1', protocol: 'openai_responses', createdAt: date, smokeTest: null, capabilityTests: { product_profile: null, creative_angle: null, control_script: null } };
  assert.equal(valid(value), true);
  assert.equal(valid({ ...value, apiKey: 'hidden' }), false);
  assert.equal(valid({ ...value, protocol: 'auto' }), false);
  assert.equal(valid({ ...value, capabilityTests: { product_profile: 'compatible' } }), false);
  const create = validator('AiModelSelectionInput');
  assert.equal(create({ name: 'Model 1', catalogId: id, modelId: 'vendor/model-1', reason: 'Save model choice' }), true);
  assert.equal(create({ name: 'Model 1', catalogId: id, modelId: 'vendor/model-1', reason: 'Save model choice', compatible: true }), false);
});

test('AICC08 registry is digest-bound, delivered, and rejects operation drift', () => {
  const doc = read('contracts/openapi/public.json');
  const registry = read('contracts/delivery-registry.json');
  const entry = registry.entries.find(e => e.taskId === taskId);
  assert.ok(entry);
  assert.equal(entry.status, 'delivered');
  assert.equal(entry.operations.length, 11);
  for (const item of entry.operations) assert.equal(item.digest, contractDigest(doc.paths[item.path][item.method.toLowerCase()]));
  const manifest = read('contracts/frozen/control-script-v1.json');
  const inventory = publicOperationInventory(doc, manifest, undefined, registry);
  for (const o of ops) assert.ok(inventory.implemented.includes(o.method.toUpperCase() + ' ' + o.path));
  doc.paths[ops[0].path].get.description += ' unreviewed change';
  assert.throws(() => publicOperationInventory(doc, manifest, undefined, registry), /Unreviewed/);
});

test('AICC09 runtime validator accepts the new contract and rejects invalid input', async () => {
  schema();
  const { validateContract } = await tsImport('../../contracts/runtime.ts', import.meta.url);
  assert.doesNotThrow(() => validateContract('AiConnectionCreateInput', connectionInput()));
  assert.throws(() => validateContract('AiConnectionCreateInput', { ...connectionInput(), apiKey: '' }), /Invalid AiConnectionCreateInput/);
});

test('AICC10 existing public operations, components, registry and protected schemas are preserved', () => {
  const original = path => JSON.parse(execFileSync('git', ['show', 'HEAD:' + path], { encoding: 'utf8' }));
  const before = original('contracts/openapi/public.json');
  const now = read('contracts/openapi/public.json');
  for (const [path, value] of Object.entries(before.paths)) assert.deepEqual(now.paths[path], value, path);
  for (const [name, value] of Object.entries(before.components.schemas)) assert.deepEqual(now.components.schemas[name], value, name);
  assert.deepEqual(now.components.securitySchemes, before.components.securitySchemes);
  for (const entry of original('contracts/delivery-registry.json').entries) assert.deepEqual(read('contracts/delivery-registry.json').entries.find(e => e.taskId === entry.taskId), entry);
  for (const path of ['contracts/schemas/foundation.json', 'contracts/schemas/admin.json', 'contracts/schemas/ai-provider-keys-v1.json', 'contracts/openapi/internal-ai.json']) assert.deepEqual(read(path), original(path));
});

test('AICC11 all new definitions compile and all objects are closed', () => {
  const defs = schema().$defs;
  for (const [name, def] of Object.entries(defs)) {
    validator(name);
    if (def.type === 'object') assert.equal(def.additionalProperties, false, name);
  }
});

test('AICC12 public generated types include all eleven operations and input/output schemas', () => {
  schema();
  const types = readFileSync(new URL('../../contracts/generated/public.ts', import.meta.url), 'utf8');
  for (const o of ops) assert.ok(types.includes(o.id + ':'), o.id);
  for (const name of ['AiConnectionCreateInput', 'AiModelSelection', 'AiProjectConfigInput']) assert.ok(types.includes(name + ':'), name);
});

test('AICC13 exact human-approved bundle is pinned and schema/operation changes fail closed', () => {
  assert.equal(typeof contractTools.validateAiConnectionsFreeze, 'function');
  const { validateAiConnectionsFreeze } = contractTools;
  const doc = read('contracts/openapi/public.json');
  const registry = read('contracts/delivery-registry.json');
  const original = schema();
  assert.doesNotThrow(() => validateAiConnectionsFreeze(doc, registry, original));
  const changed = structuredClone(original);
  changed.$defs.AiConnectionSecret.maxLength = 1024;
  assert.throws(() => validateAiConnectionsFreeze(doc, registry, changed), /AI connections.*drift/i);
  const bad = structuredClone(doc);
  bad.paths['/api/v1/admin/ai-connections'].post.description += ' changed';
  assert.throws(() => validateAiConnectionsFreeze(bad, registry, original), /AI connections.*drift/i);
});

test('AICC14 delivery transition cannot downgrade back to planned or change the approved wire',()=>{
  const doc=read('contracts/openapi/public.json'),registry=read('contracts/delivery-registry.json');
  const entry=registry.entries.find(e=>e.taskId===taskId);
  entry.status='planned';
  for(const o of entry.operations){
    const operation=doc.paths[o.path][o.method.toLowerCase()];
    operation['x-recut-delivery']={taskId,status:'contract-only'};
    o.digest=contractDigest(operation);
  }
  assert.throws(()=>contractTools.validateAiConnectionsFreeze(doc,registry,schema()),/AI connections.*drift/i);
});
