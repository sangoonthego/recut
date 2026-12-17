import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import {
  assertRouteCoverage,
  contractDigest,
  publicOperationInventory,
  scanServerRoutes,
} from '../../scripts/contracts.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const BASE_REF = '4861f52';
const TASK_ID = 'AIK-CONTRACT-01';
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const AIK_OPS = [
  { method: 'GET', path: '/api/v1/admin/ai-providers', operationId: 'listAdminAiProviders' },
  { method: 'PUT', path: '/api/v1/admin/ai-providers/{provider}/key', operationId: 'putAdminAiProviderKey' },
  { method: 'DELETE', path: '/api/v1/admin/ai-providers/{provider}/key', operationId: 'deleteAdminAiProviderKey' },
  { method: 'POST', path: '/api/v1/admin/ai-providers/{provider}/test', operationId: 'testAdminAiProviderKey' },
];
const AIK_KEYS = new Set(AIK_OPS.map(op => `${op.method} ${op.path}`));

const readJson = rel => JSON.parse(readFileSync(resolve(root, rel), 'utf8'));
const gitShowBuffer = rel => execFileSync('git', ['-C', root, 'show', `${BASE_REF}:${rel}`], {
  encoding: 'buffer',
  maxBuffer: 1 << 26,
});
const gitShowJson = rel => JSON.parse(gitShowBuffer(rel).toString('utf8'));
const normalizeLf = buffer => buffer.toString('utf8').replace(/\r\n/g, '\n');

function listLiveFiles(relDir) {
  const results = [];
  const walk = currentRel => {
    for (const entry of readdirSync(resolve(root, currentRel), { withFileTypes: true })) {
      const childRel = `${currentRel}/${entry.name}`;
      if (entry.isDirectory()) walk(childRel);
      else results.push(childRel);
    }
  };
  walk(relDir);
  return results.sort();
}

function listBaseFiles(relDir) {
  return execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', BASE_REF, '--', relDir], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .sort();
}

function collectOperations(doc) {
  const map = new Map();
  for (const [path, item] of Object.entries(doc.paths ?? {})) {
    for (const method of Object.keys(item).filter(m => HTTP_METHODS.includes(m))) {
      map.set(`${method.toUpperCase()} ${path}`, item[method]);
    }
  }
  return map;
}

// Copied from tests/governance/api-contracts.test.mjs (no cross-test-file import).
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

test('AIK-D01: delivery-registry entry AIK-CONTRACT-01 is delivered with marker-free digests and preserves 4861f52 definitions/components/order', () => {
  const liveRegistry = readJson('contracts/delivery-registry.json');
  const baseRegistry = gitShowJson('contracts/delivery-registry.json');
  const livePublic = readJson('contracts/openapi/public.json');

  const matches = (liveRegistry.entries ?? []).filter(entry => entry.taskId === TASK_ID);
  assert.equal(matches.length, 1, 'Expected exactly one AIK-CONTRACT-01 entry in delivery-registry.json');
  const liveEntry = matches[0];

  const baseEntry = (baseRegistry.entries ?? []).find(entry => entry.taskId === TASK_ID);
  assert.ok(baseEntry, `Missing ${TASK_ID} entry at ${BASE_REF}`);

  assert.equal(liveEntry.status, 'delivered');
  assert.equal(liveEntry.operations?.length, 4);
  assert.deepEqual(
    liveEntry.operations.map(({ method, path, operationId }) => ({ method, path, operationId })),
    baseEntry.operations.map(({ method, path, operationId }) => ({ method, path, operationId })),
    'Operation method, path, operationId and order must match 4861f52',
  );

  for (const regOp of liveEntry.operations) {
    const liveOp = livePublic.paths[regOp.path]?.[regOp.method.toLowerCase()];
    assert.ok(liveOp, `Missing live operation ${regOp.method} ${regOp.path}`);
    assert.equal(regOp.digest, contractDigest(liveOp), `Operation digest mismatch: ${regOp.method} ${regOp.path}`);
  }

  assert.deepEqual(liveEntry.definitions, baseEntry.definitions);
  assert.deepEqual(liveEntry.components, baseEntry.components);
});

test('AIK-D02: four AIK operations drop x-recut-delivery and deep-equal 4861f52 without the marker', () => {
  const livePublic = readJson('contracts/openapi/public.json');
  const basePublic = gitShowJson('contracts/openapi/public.json');

  for (const spec of AIK_OPS) {
    const liveOp = livePublic.paths[spec.path]?.[spec.method.toLowerCase()];
    assert.ok(liveOp, `Missing live operation ${spec.method} ${spec.path}`);
    assert.equal(
      Object.hasOwn(liveOp, 'x-recut-delivery'),
      false,
      `Delivered operation must not keep x-recut-delivery: ${spec.method} ${spec.path}`,
    );

    const baseOp = structuredClone(basePublic.paths[spec.path]?.[spec.method.toLowerCase()]);
    assert.ok(baseOp, `Missing ${BASE_REF} operation ${spec.method} ${spec.path}`);
    delete baseOp['x-recut-delivery'];

    assert.deepEqual(
      liveOp,
      baseOp,
      `Operation differs from ${BASE_REF} beyond removing x-recut-delivery: ${spec.method} ${spec.path}`,
    );
  }
});

test('AIK-D03: publicOperationInventory classifies the four AIK keys as implemented and assertRouteCoverage enforces all four scanned routes', () => {
  const livePublic = readJson('contracts/openapi/public.json');
  const manifest = readJson('contracts/frozen/control-script-v1.json');
  const liveRegistry = readJson('contracts/delivery-registry.json');
  const routes = scanServerRoutes(root, parseFastifyRoutes);

  const inventory = publicOperationInventory(livePublic, manifest, undefined, liveRegistry);
  for (const key of AIK_KEYS) {
    assert.ok(inventory.implemented.includes(key), `${key} must be in implemented`);
    assert.ok(!inventory.contractOnly.includes(key), `${key} must not be in contractOnly`);
    assert.ok(routes.includes(key), `Scanned server routes must include ${key}`);
  }

  assert.doesNotThrow(() => assertRouteCoverage(routes, livePublic, manifest, undefined, liveRegistry));

  for (const key of AIK_KEYS) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.throws(
      () => assertRouteCoverage(routes.filter(r => r !== key), livePublic, manifest, undefined, liveRegistry),
      new RegExp(`Missing implemented route: ${escaped}`),
      `Dropping ${key} must fail assertRouteCoverage`,
    );
  }
});

test('AIK-D04: preserve the 4861f52 wire and sources alongside Control Video, Design Generation and AI Connections', () => {
  const livePublic = readJson('contracts/openapi/public.json');
  const basePublic = gitShowJson('contracts/openapi/public.json');
  const liveRegistry = readJson('contracts/delivery-registry.json');
  const baseRegistry = gitShowJson('contracts/delivery-registry.json');
  const video = liveRegistry.entries.find(entry => entry.taskId === 'CONTRACT-VIDEO-GENERATION-REGISTER-01');
  assert.equal(video?.status, 'planned');
  const design = liveRegistry.entries.find(entry => entry.taskId === 'DG-CONTRACT-01');
  const connections = liveRegistry.entries.find(entry => entry.taskId === 'AIC-CONTRACT-01');
  assert.equal(design?.status, 'delivered');
  assert.equal(connections?.status, 'delivered');
  const designBindings = liveRegistry.entries.find(entry => entry.taskId === 'DGA-CONTRACT-01');
  assert.equal(designBindings?.status, 'delivered');
  assert.equal(contractDigest(designBindings), 'ec3be9433d0d73edc230927cbfbbaa07abf639c0812e6be435111b19b8479cf1');
  const defaults = liveRegistry.entries.find(entry => entry.taskId === 'AID-CONTRACT-01');
  assert.equal(defaults?.status, 'delivered');
  assert.equal(contractDigest(defaults), '4cf22ed07c9b83ddbf80ccc5436ad1812a5e024ddee3cc1689b960974f5dfeaa');
  const successors = [video, design, connections, designBindings, defaults];
  assert.deepEqual(successors.map(entry => entry.operations.length), [2, 15, 11, 4, 4]);

  const liveOps = collectOperations(livePublic);
  const baseOps = collectOperations(basePublic);
  const addedOps = [...liveOps.keys()].filter(key => !baseOps.has(key));
  assert.deepEqual(addedOps.sort(), successors.flatMap(entry => entry.operations).map(op => `${op.method} ${op.path}`).sort());

  for (const [key, baseOp] of baseOps.entries()) {
    if (AIK_KEYS.has(key)) continue;
    assert.equal(
      contractDigest(liveOps.get(key)),
      contractDigest(baseOp),
      `Non-AIK operation digest changed relative to ${BASE_REF}: ${key}`,
    );
  }

  const liveComponents = structuredClone(livePublic.components);
  for (const name of successors.flatMap(entry => Object.keys(entry.components.public))) {
    assert.ok(!Object.hasOwn(basePublic.components.schemas, name), `Successors cannot replace ${name}`);
    assert.ok(Object.hasOwn(liveComponents.schemas, name), `Missing successor component ${name}`);
    delete liveComponents.schemas[name];
  }
  assert.equal(contractDigest(liveComponents.responses.DesignErrorResponse),
    readJson('contracts/candidates/design-generation-v1-r1.json').publicErrorResponseDigest);
  delete liveComponents.responses.DesignErrorResponse;
  assert.deepEqual(liveComponents, basePublic.components, `Public components changed relative to ${BASE_REF}`);

  for (const dir of ['contracts/schemas', 'contracts/frozen']) {
    const additions = dir === 'contracts/schemas' ? [
      'ai-connections-v1', 'design-generation-ai-v1', 'design-generation-v1', 'design-generation-worker-v1',
    ].map(name => dir + '/' + name + '.json') : [];
    assert.deepEqual(listLiveFiles(dir), [...listBaseFiles(dir), ...additions].sort(), `File inventory changed under ${dir} relative to ${BASE_REF}`);
  }

  const unchangedFiles = [
    ...listBaseFiles('contracts/schemas'),
    ...listBaseFiles('contracts/frozen'),
    'contracts/openapi/internal-ai.json',
    'contracts/generated/internal-ai.ts',
  ];
  for (const rel of unchangedFiles) {
    const liveNorm = normalizeLf(readFileSync(resolve(root, rel)));
    const baseNorm = normalizeLf(gitShowBuffer(rel));
    assert.equal(liveNorm, baseNorm, `File differs from ${BASE_REF}: ${rel}`);
  }

  // The approved AIC validator extends the runtime at b951bf8. Preserve that exact source.
  assert.equal(createHash('sha256').update(normalizeLf(readFileSync(resolve(root, 'contracts/runtime.ts')))).digest('hex'),
    '5b5c02226fd4e642e4bb9fa999c6b17535232cf8afa42908115db8f1517b9a9b');
  const plannedEntries = (liveRegistry.entries ?? []).filter(entry => entry.status === 'planned');
  assert.deepEqual(plannedEntries, [video], 'The Control Video candidate is the sole planned entry');
  assert.deepEqual(
    (liveRegistry.entries ?? []).filter(entry => entry.taskId !== TASK_ID && !successors.includes(entry)),
    (baseRegistry.entries ?? []).filter(entry => entry.taskId !== TASK_ID),
    `Non-AIK registry entries changed relative to ${BASE_REF}`,
  );
});
