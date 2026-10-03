import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import SwaggerParser from '@apidevtools/swagger-parser';
import openapiTS, { astToString } from 'openapi-typescript';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const normalizeNewlines = value => value.replace(/\r\n/g, '\n');
const pointerToken = value => value.replace(/~/g, '~0').replace(/\//g, '~1');

const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const contractDigest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const methods = ['get', 'post', 'put', 'patch', 'delete'];
const requireContract = (condition, message) => { if (!condition) throw new Error(message); };

// Freeze-time delivery metadata is not runtime implementation evidence. Only these reviewed
// operations may be absent; old routes can never acquire an exemption through a new annotation.
export function publicOperationInventory(document, manifest) {
  requireContract(manifest.taskId === 'CS-CONTRACT-01' && ['REVIEW', 'FROZEN'].includes(manifest.status),
    'Invalid Control Script freeze manifest');
  const implemented = [], contractOnly = [], ids = new Set();
  const planned = new Map(manifest.publicOperations.map(o => [o.method + ' ' + o.path, o]));
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of Object.keys(item).filter(m => methods.includes(m))) {
      const operation = item[method], key = method.toUpperCase() + ' ' + path;
      requireContract(!ids.has(operation.operationId), 'Duplicate operationId: ' + operation.operationId);
      ids.add(operation.operationId);
      const delivery = operation['x-recut-delivery'], expected = planned.get(key);
      if (delivery || expected) {
        requireContract(expected && expected.operationId === operation.operationId
          && delivery?.taskId === manifest.taskId && delivery?.schemaVersion === manifest.schemaVersion
          && delivery?.status === 'contract-only' && expected.digest === contractDigest(operation),
        'Unreviewed contract-only operation: ' + key);
        contractOnly.push(key);
      } else implemented.push(key);
    }
  }
  requireContract(contractOnly.length === planned.size, 'Missing reviewed Control Script operation');
  return { implemented: implemented.sort(), contractOnly: contractOnly.sort() };
}

export function assertRouteCoverage(routes, document, manifest) {
  const inventory = publicOperationInventory(document, manifest);
  const registered = new Set(routes);
  for (const key of inventory.implemented) requireContract(registered.has(key), 'Missing implemented route: ' + key);
  const all = new Set([...inventory.implemented, ...inventory.contractOnly]);
  for (const key of registered) requireContract(all.has(key), 'Uncontracted route: ' + key);
}

export function validateControlScriptFreeze(foundation, publicDocument, internalDocument, manifest) {
  const checkDefinitions = definitions => {
    for (const [name, hash] of Object.entries(definitions)) {
      requireContract(foundation.$defs[name] && contractDigest(foundation.$defs[name]) === hash,
        'Frozen/baseline definition drift: ' + name);
    }
  };
  checkDefinitions(manifest.baseline.definitions);
  checkDefinitions(manifest.definitions);
  for (const [document, components] of [
    [publicDocument, manifest.publicComponents], [internalDocument, manifest.internalComponents],
  ]) {
    for (const [name, hash] of Object.entries(components)) requireContract(
      document.components.schemas[name] && contractDigest(document.components.schemas[name]) === hash,
      'Frozen component mapping drift: ' + name);
  }
  requireContract(contractDigest({ security: publicDocument.security,
    securitySchemes: publicDocument.components.securitySchemes }) === manifest.baseline.security,
  'Existing auth contract drift');
  for (const [document, operations] of [
    [publicDocument, [...manifest.baseline.publicOperations, ...manifest.publicOperations]],
    [internalDocument, [...manifest.baseline.internalOperations, ...manifest.internalOperations]],
  ]) {
    for (const entry of operations) {
      const operation = document.paths[entry.path]?.[entry.method.toLowerCase()];
      requireContract(operation?.operationId === entry.operationId && contractDigest(operation) === entry.digest,
        'Frozen/baseline operation drift: ' + entry.method + ' ' + entry.path);
    }
  }
  requireContract(JSON.stringify(foundation.$defs.ArtifactRef.properties.kind.enum)
    === JSON.stringify([...manifest.baseline.artifactRefKinds, 'CONTROL_SCRIPT']),
  'ArtifactRef extension must retain all existing discriminators');
  const oldRef = structuredClone(foundation.$defs.ArtifactRef);
  oldRef.properties.kind.enum = manifest.baseline.artifactRefKinds;
  requireContract(contractDigest(oldRef) === manifest.baseline.artifactRefDigest, 'Existing ArtifactRef shape drift');
  publicOperationInventory(publicDocument, manifest);
}

/** Structural OpenAPI validation alone does not validate every unused 3.1 Schema Object. */
export function validateJsonSchemas(foundation, documents) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const foundationUrl = new URL('../contracts/schemas/foundation.json', import.meta.url).href;
  ajv.addSchema(foundation, foundationUrl);
  for (const name of Object.keys(foundation.$defs)) {
    ajv.getSchema(`${foundationUrl}#/$defs/${pointerToken(name)}`);
  }
  for (const { url, document } of documents) ajv.addSchema(document, url);

  // Compile schema roots; Ajv handles nested keywords/refs. Do not interpret examples as schemas.
  const visit = (value, pointer, url) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'example' || key === 'examples' || key.startsWith('x-')) continue;
      const next = `${pointer}/${pointerToken(key)}`;
      if (key === 'schema' || pointer === '#/components/schemas') {
        if (!ajv.getSchema(`${url}${next}`)) throw new Error(`Missing schema: ${url}${next}`);
      } else visit(child, next, url);
    }
  };
  for (const { url, document } of documents) visit(document, '#', url);
}

export function assertGeneratedCurrent(name, current, generated) {
  if (normalizeNewlines(current) !== normalizeNewlines(generated)) {
    throw new Error(`${name} types are stale; run npm run contracts:generate`);
  }
}

export async function runContracts(mode = 'check') {
  if (!['generate', 'check', 'validate'].includes(mode)) throw new Error('Use generate, check or validate');
  const documents = [];
  for (const name of ['public', 'internal-ai']) {
    const input = new URL(`../contracts/openapi/${name}.json`, import.meta.url);
    await SwaggerParser.validate(fileURLToPath(input));
    documents.push({ name, url: input.href, document: JSON.parse(await readFile(input, 'utf8')) });
  }
  const foundation = JSON.parse(await readFile(new URL('../contracts/schemas/foundation.json', import.meta.url), 'utf8'));
  validateJsonSchemas(foundation, documents);
  const manifest = JSON.parse(await readFile(new URL('../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8'));
  validateControlScriptFreeze(foundation, documents[0].document, documents[1].document, manifest);
  for (const { name, url } of documents) {
    if (mode !== 'validate') {
      const generated = '// Generated by npm run contracts:generate. Do not edit.\n' + astToString(await openapiTS(new URL(url)));
      const output = new URL(`../contracts/generated/${name}.ts`, import.meta.url);
      if (mode === 'generate') {
        const { mkdir } = await import('node:fs/promises');
        await mkdir(new URL('../contracts/generated/', import.meta.url), { recursive: true });
        await writeFile(output, generated);
      } else assertGeneratedCurrent(name, await readFile(output, 'utf8'), generated);
    }
    console.log(`${name}: ${mode} passed`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runContracts(process.argv[2] ?? 'check');
}
