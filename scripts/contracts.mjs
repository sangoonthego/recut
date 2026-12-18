import { readFileSync, readdirSync } from 'node:fs';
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
// AIC-CONTRACT-01: exact review bundle approved by the user on 2026-11-23.
const approvedAiConnectionsDigest = 'bf73f06d45a963ba0fa56dc3db5daeb3788b2f19ada756d483d5bfee8be55579';

export function validateAiConnectionsFreeze(document, registry, schema) {
  const entries = registry?.entries?.filter(entry => entry.taskId === 'AIC-CONTRACT-01');
  if (entries?.length !== 1) throw new Error('AI connections registration drift');
  const current = entries[0];
  if (current.status !== 'delivered') throw new Error('AI connections delivery downgrade drift');
  // AIC-CONTRACT-03 changes delivery metadata only. Rebuild the user-approved planned
  // bundle in memory so the original semantic pin stays authoritative.
  const entry = structuredClone(current);
  entry.status = 'planned';
  const operations = entry.operations.map(operation => {
    const actual = document.paths[operation.path]?.[operation.method.toLowerCase()];
    if (!actual || actual['x-recut-delivery'] || contractDigest(actual) !== operation.digest)
      throw new Error('AI connections delivered operation drift');
    const approved = { ...actual, 'x-recut-delivery': { taskId: 'AIC-CONTRACT-01', status: 'contract-only' } };
    operation.digest = contractDigest(approved);
    return { method: operation.method, path: operation.path, operation: approved };
  });
  const bundle = {
    revision: 'ai-connections-v1-r1', schema,
    operations,
    components: Object.fromEntries(Object.keys(entry.components.public)
      .map(name => [name, document.components.schemas[name]])),
    registry: entry,
  };
  if (contractDigest(bundle) !== approvedAiConnectionsDigest) throw new Error('AI connections approved bundle drift');
}
const predecessorManifestPath = 'contracts/frozen/control-script-v1.json';
// AUTH-CONTRACT-01 reviewed manifest, pinned outside the manifest itself. Status may be REVIEW or FROZEN.
const reviewedAuthContractV1Digest = '81e6a0a2de1f6687ec07d8b5e1b8db3b1206426392132bfe85dcdfcb5ec44eca';
// AUTH-CONTRACT-REPAIR-04 reviewed manifest, pinned outside the manifest itself. Status may be REVIEW or FROZEN.
const reviewedAuthContractV2Digest = '6c9a68fb286eecf802d23b0e99876e8bc6ce20e962c77731a44c31a1a86768b4';
// CS-CONTRACT-CANCEL-02: explicit human wire-only activation, not G1/G2 or runtime approval.
const cancellationManifestPath = 'contracts/frozen/control-script-cancellation-v1.1.json';
const reviewedCancellationDigest = '2b650331b6582e5c0557a03402bea7b85ef9f93e0b4965e3437ab4b08f5c85a0';
const cancellationSourcePaths = [
  predecessorManifestPath, 'contracts/frozen/auth-contract-v2.json',
  'contracts/schemas/foundation.json', 'contracts/openapi/internal-ai.json',
  'contracts/fixtures/control-script-v1.json',
];
// CS-MVP-M1 (CS-CONTRACT-CANCEL-02): human-approved forward MVP wire successor of cancellation-v1.1.
const mvpManifestPath = 'contracts/frozen/control-script-mvp-v1.2.json';
const reviewedMvpDigest = 'e18a453f4a37af7596fd81a63b9971d0e003b7a98783be79a1cd2d123e3da63b';
const mvpSourcePaths = [
  predecessorManifestPath, cancellationManifestPath, 'contracts/frozen/auth-contract-v2.json',
  'contracts/schemas/foundation.json', 'contracts/openapi/internal-ai.json', 'contracts/fixtures/control-script-v1.json',
];
// PROJECT-LIST-CONTRACT-01: human-approved additive public GET, pinned outside its manifest.
const projectListManifestPath = 'contracts/frozen/project-list-v1.json';
const reviewedProjectListDigest = 'a3adf25f98e1f3f96875d87486ae29378d1bd392c5e2a95a7c82fe0e6c6b92a7';
const projectListSourcePaths = [
  'contracts/schemas/foundation.json', 'contracts/openapi/internal-ai.json',
  'contracts/frozen/auth-contract-v2.json', mvpManifestPath,
];
const adminManifestPath = 'contracts/frozen/admin-contract-v1.json';
const adminSchemaPath = 'contracts/schemas/admin.json';
// M2: explicit owner approval in chat, 2026-10-27, for this exact revision/digest.
// The external pin and matching FROZEN approval metadata are both required.
const adminManifestPin = {
  status: 'FROZEN', revision: 'admin-contract-v1-r1',
  semanticDigest: '1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d',
};
const methods = ['get', 'post', 'put', 'patch', 'delete'];
const requireContract = (condition, message) => { if (!condition) throw new Error(message); };

const readCanonicalSource = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

// Semantic digest of the approved foundation at the transition to additive definitions.
// Historical manifests keep their byte pins. New definitions undergo registry inventory,
// definition digest and Ajv checks in the full validator.
const foundationPath = 'contracts/schemas/foundation.json';
const approvedFoundationProjection = '9c48a9358490a843fef4470bcb1948e85929fb7d785c9a10620c46308643f679';

function verifyFrozenSource(path, raw, expectedSha) {
  if (path !== foundationPath) return verifyPredecessorSha(raw, expectedSha);
  const foundation = JSON.parse(raw);
  const original = JSON.parse(readCanonicalSource(predecessorManifestPath));
  const names = new Set([...Object.keys(original.baseline.definitions), ...Object.keys(original.definitions)]);
  const definitions = Object.fromEntries([...names].map(name => [name, foundation.$defs[name]]));
  requireContract(contractDigest({ ...foundation, $defs: definitions }) === approvedFoundationProjection,
    'Approved foundation projection drift');
}

export function validateCancellationSuccessor(predecessor, successor, sources) {
  requireContract(successor?.taskId === 'CS-CONTRACT-CANCEL-02' && successor.status === 'FROZEN'
    && successor.activation?.scope === 'PUBLIC_CONFIRMATION_WIRE_ONLY',
  'Invalid cancellation successor registration');
  requireContract(contractDigest(successor) === reviewedCancellationDigest,
    'Unreviewed cancellation successor drift');
  const rawSources = sources ?? Object.fromEntries(cancellationSourcePaths.map(p => [p, readCanonicalSource(p)]));
  requireContract(contractDigest(predecessor) === contractDigest(JSON.parse(rawSources[predecessorManifestPath])),
    'Cancellation predecessor object drift');
  for (const path of cancellationSourcePaths) {
    try { verifyFrozenSource(path, rawSources[path], successor.activation.unchangedSources[path]); }
    catch (error) { throw new Error('Cancellation source drift: ' + path, { cause: error }); }
  }
  const expected = [...predecessor.baseline.publicOperations, ...predecessor.publicOperations];
  for (const entry of successor.activation.changedPublicOperations) {
    requireContract(expected.some(old => old.method === entry.method && old.path === entry.path
      && old.operationId === entry.operationId && old.digest === entry.predecessorDigest),
    'Cancellation predecessor operation drift: ' + entry.path);
  }
  const policyClosure = Object.fromEntries(Object.entries(successor).filter(([k]) => k.startsWith('approved'))
    .map(([k, value]) => [k, contractDigest(value)]));
  requireContract(contractDigest(policyClosure) === successor.activation.selectedPolicyClosureDigest,
    'Cancellation selected policy closure drift');
  return successor.activation;
}

export function validateMvpSuccessor(predecessor, cancellation, successor, sources) {
  requireContract(successor?.taskId === 'CS-CONTRACT-CANCEL-02' && successor.status === 'FROZEN'
    && successor.revision === 'control-script-mvp-v1.2' && successor.activation?.scope === 'PUBLIC_MVP_WIRE_ALIGNMENT',
  'Invalid MVP wire successor registration');
  requireContract(contractDigest(successor) === reviewedMvpDigest, 'Unreviewed MVP wire successor drift');
  requireContract(successor.predecessor?.manifestPath === cancellationManifestPath
    && successor.predecessor.digest === contractDigest(cancellation), 'MVP successor predecessor drift');
  const rawSources = sources ?? Object.fromEntries(mvpSourcePaths.map(p => [p, readCanonicalSource(p)]));
  for (const path of mvpSourcePaths) {
    try { verifyFrozenSource(path, rawSources[path], successor.activation.unchangedSources[path]); }
    catch (error) { throw new Error('MVP successor source drift: ' + path, { cause: error }); }
  }
  requireContract(Object.keys(successor.activation.addedPublicComponents).length === 0
    && JSON.stringify(successor.activation.deferredPublicComponents)
      === JSON.stringify(Object.keys(cancellation.activation.addedPublicComponents)),
  'MVP successor component allowance drift');
  const v1 = [...predecessor.baseline.publicOperations, ...predecessor.publicOperations];
  for (const entry of successor.activation.changedPublicOperations) {
    const prior = cancellation.activation.changedPublicOperations
      .find(old => old.method === entry.method && old.path === entry.path);
    const original = v1.find(old => old.method === entry.method && old.path === entry.path);
    requireContract(original?.operationId === entry.operationId
      && entry.predecessorDigest === (prior ? prior.candidateDigest : original.digest),
    'MVP predecessor operation drift: ' + entry.path);
  }
  return successor.activation;
}

export function validateProjectListSuccessor(document, successor, predecessor, sources) {
  requireContract(successor?.taskId === 'PROJECT-LIST-CONTRACT-01' && successor.status === 'FROZEN'
    && successor.revision === 'project-list-v1'
    && successor.activation?.scope === 'ADDITIVE_OWNER_PROJECT_LIST_WIRE',
  'Invalid project-list successor registration');
  requireContract(contractDigest(successor) === reviewedProjectListDigest,
    'Unreviewed project-list manifest drift');
  requireContract(successor.predecessor?.manifestPath === mvpManifestPath
    && successor.predecessor.digest === contractDigest(predecessor),
  'Project-list predecessor drift');
  const rawSources = sources ?? Object.fromEntries(projectListSourcePaths.map(p => [p, readCanonicalSource(p)]));
  requireContract(JSON.stringify(Object.keys(successor.activation.unchangedSources).sort())
    === JSON.stringify([...projectListSourcePaths].sort()), 'Project-list source inventory drift');
  for (const path of projectListSourcePaths) {
    try { verifyFrozenSource(path, rawSources[path], successor.activation.unchangedSources[path]); }
    catch (error) { throw new Error('Project-list source drift: ' + path, { cause: error }); }
  }
  const operations = successor.activation.addedPublicOperations;
  requireContract(operations.length === 1 && operations[0].method === 'GET'
    && operations[0].path === '/api/v1/projects' && operations[0].operationId === 'listProjects',
  'Project-list operation inventory drift');
  const operation = document.paths['/api/v1/projects']?.get;
  requireContract(operation?.operationId === 'listProjects'
    && operation['x-recut-delivery']?.taskId === successor.taskId
    && operation['x-recut-delivery']?.schemaVersion === successor.revision
    && operation['x-recut-delivery']?.status === 'contract-only'
    && contractDigest(operation) === operations[0].digest,
  'Project-list operation drift');
  const expectedComponents = ['ProjectListItem', 'ProjectListPage'];
  requireContract(JSON.stringify(Object.keys(successor.activation.addedPublicComponents).sort())
    === JSON.stringify(expectedComponents.sort()), 'Project-list component inventory drift');
  for (const name of expectedComponents) requireContract(
    document.components.schemas[name]
      && contractDigest(document.components.schemas[name]) === successor.activation.addedPublicComponents[name],
    'Project-list component drift: ' + name);
  return successor.activation;
}

// Effective digest of each changed public operation: the latest frozen successor wins.
function effectiveOperationDigests(...activations) {
  const digests = new Map();
  for (const activation of activations) {
    for (const entry of activation.changedPublicOperations) digests.set(entry.method + ' ' + entry.path, entry.candidateDigest);
  }
  return digests;
}

function canonicalOperationDigests(manifest) {
  const cancellation = JSON.parse(readCanonicalSource(cancellationManifestPath));
  const mvp = validateMvpSuccessor(manifest, cancellation, JSON.parse(readCanonicalSource(mvpManifestPath)));
  return effectiveOperationDigests(cancellation.activation, mvp);
}

function assertInventory(actual, expected, name) {
  requireContract(JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort()),
    'Frozen inventory drift: ' + name);
}

const deliveryRegistryPath = 'contracts/delivery-registry.json';

function canonicalDeliveryRegistry() {
  try {
    return JSON.parse(readCanonicalSource(deliveryRegistryPath));
  } catch (error) {
    if (error.code === 'ENOENT') return { entries: [] };
    throw error;
  }
}

function normalizeDeliveryRegistry(registry, scriptManifest, extraForbiddenPublicComponents = []) {
  const entries = Array.isArray(registry) ? registry : (registry?.entries ?? []);
  requireContract(Array.isArray(entries), 'Invalid delivery registry');
  const operations = new Map();
  const operationIds = new Set();
  const definitions = new Map();
  const publicComponents = new Map();
  const internalComponents = new Map();

  const baselinePublicOps = scriptManifest.baseline?.publicOperations ?? [];
  const scriptPublicOps = scriptManifest.publicOperations ?? [];
  const baselineInternalOps = scriptManifest.baseline?.internalOperations ?? [];
  const scriptInternalOps = scriptManifest.internalOperations ?? [];

  const forbiddenOpKeys = new Set(
    [...baselinePublicOps, ...scriptPublicOps, ...baselineInternalOps, ...scriptInternalOps]
      .map(o => o.method.toUpperCase() + ' ' + o.path),
  );
  const forbiddenOpIds = new Set(
    [...baselinePublicOps, ...scriptPublicOps, ...baselineInternalOps, ...scriptInternalOps]
      .map(o => o.operationId),
  );
  const forbiddenDefs = new Set([
    ...Object.keys(scriptManifest.baseline?.definitions ?? {}),
    ...Object.keys(scriptManifest.definitions ?? {}),
  ]);
  const forbiddenPubComps = new Set([
    ...Object.keys(scriptManifest.publicComponents ?? {}),
    ...extraForbiddenPublicComponents,
  ]);
  const forbiddenIntlComps = new Set(Object.keys(scriptManifest.internalComponents ?? {}));

  for (const entry of entries) {
    requireContract(entry && typeof entry.taskId === 'string' && entry.taskId.trim().length > 0
      && entry.taskId !== scriptManifest.taskId
      && ['planned', 'delivered'].includes(entry.status)
      && (entry.operations === undefined || Array.isArray(entry.operations)),
    'Invalid delivery registry entry');
    for (const op of entry.operations ?? []) {
      requireContract(op && typeof op.method === 'string' && typeof op.path === 'string'
        && typeof op.operationId === 'string' && typeof op.digest === 'string',
      'Invalid delivery registry operation');
      const key = op.method.toUpperCase() + ' ' + op.path;
      requireContract(!forbiddenOpKeys.has(key) && !forbiddenOpIds.has(op.operationId),
        'Invalid delivery registry collision: ' + key);
      requireContract(!operations.has(key), 'Duplicate delivery registry operation: ' + key);
      requireContract(!operationIds.has(op.operationId), 'Duplicate operationId: ' + op.operationId);
      operationIds.add(op.operationId);
      operations.set(key, {
        taskId: entry.taskId,
        status: entry.status,
        method: op.method.toUpperCase(),
        path: op.path,
        operationId: op.operationId,
        digest: op.digest,
      });
    }

    const entryDefs = entry.definitions ?? {};
    requireContract(entryDefs && typeof entryDefs === 'object' && !Array.isArray(entryDefs),
      'Invalid delivery registry definitions');
    for (const [name, digest] of Object.entries(entryDefs)) {
      requireContract(typeof digest === 'string' && digest.length > 0,
        'Invalid delivery registry definition digest: ' + name);
      requireContract(!forbiddenDefs.has(name), 'Invalid delivery registry definition collision: ' + name);
      requireContract(!definitions.has(name), 'Duplicate delivery registry definition: ' + name);
      definitions.set(name, digest);
    }

    const entryComps = entry.components ?? {};
    requireContract(entryComps && typeof entryComps === 'object' && !Array.isArray(entryComps),
      'Invalid delivery registry components');
    for (const scopeKey of Object.keys(entryComps)) {
      requireContract(scopeKey === 'public' || scopeKey === 'internal',
        'Invalid delivery registry component scope: ' + scopeKey);
    }
    const pubComps = entryComps.public ?? {};
    requireContract(pubComps && typeof pubComps === 'object' && !Array.isArray(pubComps),
      'Invalid delivery registry public components');
    for (const [name, digest] of Object.entries(pubComps)) {
      requireContract(typeof digest === 'string' && digest.length > 0,
        'Invalid delivery registry component digest: ' + name);
      requireContract(!forbiddenPubComps.has(name), 'Invalid delivery registry component collision: ' + name);
      requireContract(!publicComponents.has(name), 'Duplicate delivery registry public component: ' + name);
      publicComponents.set(name, digest);
    }
    const intlComps = entryComps.internal ?? {};
    requireContract(intlComps && typeof intlComps === 'object' && !Array.isArray(intlComps),
      'Invalid delivery registry internal components');
    for (const [name, digest] of Object.entries(intlComps)) {
      requireContract(typeof digest === 'string' && digest.length > 0,
        'Invalid delivery registry component digest: ' + name);
      requireContract(!forbiddenIntlComps.has(name), 'Invalid delivery registry component collision: ' + name);
      requireContract(!internalComponents.has(name), 'Duplicate delivery registry internal component: ' + name);
      internalComponents.set(name, digest);
    }
  }
  return { operations, definitions, publicComponents, internalComponents };
}

export function adminSemanticDigest(manifest) {
  const { status, approval, semanticDigest, ...semantics } = manifest;
  return contractDigest(semantics);
}

function validateAdminRegistration(manifest, pin = adminManifestPin) {
  requireContract(manifest?.taskId === 'ADMIN-CONTRACT-01' && manifest.schemaVersion === 'admin-contract-v1'
    && manifest.scope === 'ADMIN_P0_PUBLIC_WIRE', 'Invalid admin successor registration');
  requireContract(['REVIEW', 'FROZEN'].includes(manifest.status), 'Invalid admin manifest status');
  requireContract(manifest.semanticDigest === adminSemanticDigest(manifest), 'Admin semantic digest drift');
  requireContract(pin && manifest.revision === pin.revision && manifest.semanticDigest === pin.semanticDigest
    && manifest.status === pin.status, 'Admin external revision/digest/status pin mismatch');
  if (manifest.status === 'REVIEW') {
    requireContract(!Object.hasOwn(manifest, 'approval'), 'Admin REVIEW must not have approval');
  } else {
    requireContract(manifest.approval?.revision === manifest.revision
      && manifest.approval?.semanticDigest === manifest.semanticDigest
      && typeof manifest.approval.approvedAt === 'string'
      && /^\d{4}-\d{2}-\d{2}T.*Z$/.test(manifest.approval.approvedAt)
      && Number.isFinite(Date.parse(manifest.approval.approvedAt)), 'Invalid admin FROZEN approval');
  }
  requireContract(contractDigest(manifest.routeEnforcement) === contractDigest({
    testFile: 'tests/admin-route-delivery.test.ts', createdBy: 'ADMIN-BE-01', completedBy: 'ADMIN-BE-10',
  }), 'Admin route enforcement registration drift');
  requireContract(Array.isArray(manifest.publicOperations) && manifest.publicOperations.length === 10,
    'Admin registration must pin exactly ten operations');
  const keys = manifest.publicOperations.map(o => o.method + ' ' + o.path);
  requireContract(new Set(keys).size === 10, 'Duplicate admin operation registration');
}

/** Additive Admin wire verification; old Auth/Control Script pins remain authoritative. */
export function validateAdminContract(document, admin, manifest, predecessorRaw, pin) {
  validateAdminRegistration(manifest, pin);
  const predecessor = manifest.predecessor;
  requireContract(predecessor?.manifestPath === 'contracts/frozen/auth-contract-v2.json'
    && predecessor.taskId === 'AUTH-CONTRACT-REPAIR-04' && predecessor.schemaVersion === 'auth-contract-v2',
  'Admin predecessor registration drift');
  const raw = predecessorRaw ?? readCanonicalSource(predecessor.manifestPath);
  verifyPredecessorSha(raw, predecessor.sha256);
  const auth = JSON.parse(raw);
  requireContract(auth.status === 'FROZEN' && auth.taskId === predecessor.taskId
    && auth.schemaVersion === predecessor.schemaVersion, 'Admin predecessor must be frozen Auth v2');
  for (const [path, sha] of Object.entries(manifest.baseline.unchangedSources)) {
    try { verifyFrozenSource(path, readCanonicalSource(path), sha); }
    catch (error) { throw new Error('Admin baseline source drift: ' + path, { cause: error }); }
  }
  requireContract(manifest.baseline.publicOperations.length === 26, 'Admin baseline must preserve 26 operations');
  for (const entry of [...manifest.baseline.publicOperations, ...manifest.publicOperations]) {
    const op = document.paths[entry.path]?.[entry.method.toLowerCase()];
    requireContract(op?.operationId === entry.operationId && contractDigest(op) === entry.digest,
      'Frozen/baseline operation drift: ' + entry.method + ' ' + entry.path);
  }
  for (const entry of manifest.publicOperations) {
    const op = document.paths[entry.path][entry.method.toLowerCase()];
    requireContract(!Object.hasOwn(op, 'x-recut-delivery'), 'Admin operation cannot use x-recut-delivery: ' + entry.path);
    requireContract(contractDigest(op.security) === contractDigest([{bearerAuth: []}]),
      'Admin operation requires bearerAuth: ' + entry.path);
    const errors = ['401', '422', '500', ...(entry.path === '/api/v1/me' ? [] : ['403']),
      ...(entry.path.includes('{userId}') ? ['404'] : []), ...(entry.method === 'PATCH' ? ['409'] : [])];
    for (const code of errors) requireContract(op.responses[code]?.content?.['application/json']?.schema?.$ref
      === '../schemas/foundation.json#/$defs/Error', 'Admin Error response drift: ' + entry.path + ' ' + code);
  }
  assertInventory(Object.keys(admin.$defs), Object.keys(manifest.definitions), 'admin definitions');
  assertInventory(Object.keys(manifest.publicComponents), Object.keys(manifest.definitions), 'admin components');
  const foundation = JSON.parse(readCanonicalSource('contracts/schemas/foundation.json'));
  for (const [name, digest] of Object.entries(manifest.definitions)) {
    requireContract(!Object.hasOwn(foundation.$defs, name), 'Duplicate admin/foundation definition: ' + name);
    requireContract(contractDigest(admin.$defs[name]) === digest, 'Admin definition digest drift: ' + name);
    requireContract(document.components.schemas[name]?.$ref === '../schemas/admin.json#/$defs/' + name
      && contractDigest(document.components.schemas[name]) === manifest.publicComponents[name],
    'Admin component mapping drift: ' + name);
  }
  requireContract(contractDigest(admin) === manifest.schemaDigest, 'Admin schema root digest drift');
  for (const name of ['AdminJobRow', 'AdminAiRunRow']) {
    requireContract(admin.$defs[name].additionalProperties === false, 'Admin metadata DTO must be closed: ' + name);
    for (const key of manifest.privacy.forbiddenFields) requireContract(!Object.hasOwn(admin.$defs[name].properties, key),
      'Forbidden admin metadata field: ' + name + '.' + key);
  }
}

// Freeze-time delivery metadata is not runtime implementation evidence. Only these reviewed
// operations may be absent; old routes can never acquire an exemption through a new annotation.
export function publicOperationInventory(document, manifest, operationDigests, registry,
  adminManifest = JSON.parse(readCanonicalSource(adminManifestPath))) {
  requireContract(manifest.taskId === 'CS-CONTRACT-01' && ['REVIEW', 'FROZEN'].includes(manifest.status),
    'Invalid Control Script freeze manifest');
  const effective = operationDigests ?? canonicalOperationDigests(manifest);
  validateAdminRegistration(adminManifest);
  const implemented = [], contractOnly = [], adminPlanned = [], ids = new Set();
  const planned = new Map(manifest.publicOperations.map(o => [o.method + ' ' + o.path, o]));
  const { operations: registryOps } = normalizeDeliveryRegistry(registry ?? canonicalDeliveryRegistry(), manifest);
  const projectList = JSON.parse(readCanonicalSource(projectListManifestPath));
  requireContract(contractDigest(projectList) === reviewedProjectListDigest,
    'Unreviewed project-list manifest drift');
  const plannedProjectList = new Map(projectList.activation.addedPublicOperations
    .map(o => [o.method + ' ' + o.path, o]));
  let seenReviewedPlanned = 0;
  const seenRegistryKeys = new Set();
  const adminOperations = new Map(adminManifest.publicOperations.map(o => [o.method + ' ' + o.path, o]));
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of Object.keys(item).filter(m => methods.includes(m))) {
      const operation = item[method], key = method.toUpperCase() + ' ' + path;
      requireContract(!ids.has(operation.operationId), 'Duplicate operationId: ' + operation.operationId);
      ids.add(operation.operationId);
      const adminExpected = adminOperations.get(key);
      const regExpected = registryOps.get(key);
      if (adminExpected || path === '/api/v1/me' || (!regExpected && path.startsWith('/api/v1/admin/'))) {
        requireContract(!regExpected, 'Admin operation cannot also be in delivery registry: ' + key);
        requireContract(adminExpected && adminExpected.operationId === operation.operationId
          && adminExpected.digest === contractDigest(operation) && !Object.hasOwn(operation, 'x-recut-delivery'),
        'Unreviewed admin operation/digest: ' + key);
        adminPlanned.push(key);
        continue;
      }
      const delivery = operation['x-recut-delivery'], expected = planned.get(key);
      const projectExpected = plannedProjectList.get(key);
      if (expected || projectExpected || delivery?.taskId === manifest.taskId || delivery?.taskId === projectList.taskId) {
        requireContract((expected && expected.operationId === operation.operationId
          && delivery?.taskId === manifest.taskId && delivery?.schemaVersion === manifest.schemaVersion
          && (effective.get(key) ?? expected.digest) === contractDigest(operation))
          || (projectExpected && projectExpected.operationId === operation.operationId
            && delivery?.taskId === projectList.taskId && delivery?.schemaVersion === projectList.revision
            && projectExpected.digest === contractDigest(operation)),
        'Unreviewed contract-only operation: ' + key);
        requireContract(delivery?.status === 'contract-only', 'Unreviewed contract-only status: ' + key);
        contractOnly.push(key);
        seenReviewedPlanned++;
      } else if (delivery || regExpected) {
        if (regExpected?.status === 'delivered') {
          requireContract(!delivery && regExpected.operationId === operation.operationId
            && regExpected.digest === contractDigest(operation),
          'Unreviewed contract-only operation: ' + key);
          implemented.push(key);
          seenRegistryKeys.add(key);
        } else {
          requireContract(regExpected && regExpected.status === 'planned'
            && regExpected.operationId === operation.operationId
            && delivery?.taskId === regExpected.taskId
            && delivery?.status === 'contract-only'
            && regExpected.digest === contractDigest(operation),
          'Unreviewed contract-only operation: ' + key);
          contractOnly.push(key);
          seenRegistryKeys.add(key);
        }
      } else implemented.push(key);
    }
  }
  for (const key of registryOps.keys()) {
    requireContract(seenRegistryKeys.has(key), 'Unreviewed contract-only operation: ' + key);
  }
  // Reviewed Control Script and project-list operations only; delivery-registry operations are counted separately.
  requireContract(seenReviewedPlanned === planned.size + plannedProjectList.size,
    'Missing reviewed contract-only operation');
  requireContract(adminPlanned.length === adminOperations.size, 'Missing reviewed admin operation');
  return { implemented: implemented.sort(), contractOnly: contractOnly.sort(), adminPlanned: adminPlanned.sort() };
}

export function assertRouteCoverage(routes, document, manifest, operationDigests, registry,
  adminManifest = JSON.parse(readCanonicalSource(adminManifestPath))) {
  const inventory = publicOperationInventory(document, manifest, operationDigests, registry, adminManifest);
  const registered = new Set(routes);
  for (const key of inventory.implemented) requireContract(registered.has(key), 'Missing implemented route: ' + key);
  const all = new Set([...inventory.implemented, ...inventory.contractOnly, ...inventory.adminPlanned]);
  for (const key of registered) requireContract(all.has(key), 'Uncontracted route: ' + key);
}

export function scanServerRoutes(rootDir, parseRoutes) {
  const files = ['server/src/fastify-app.ts'];
  for (const entry of readdirSync(resolve(rootDir, 'server/src/modules'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const candidate = `server/src/modules/${entry.name}/adapters/inbound/http/routes.ts`;
    try {
      readFileSync(resolve(rootDir, candidate), 'utf8');
      files.push(candidate);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return files.flatMap(file => parseRoutes(readFileSync(resolve(rootDir, file), 'utf8'), file));
}

export function validateControlScriptFreeze(foundation, publicDocument, internalDocument, manifest, successorManifest,
  cancellationManifest, cancellationSources, mvpManifest, mvpSources, registry) {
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
  let successor = successorManifest;
  if (successor === undefined) {
    try {
      const v2Path = resolve(fileURLToPath(new URL('../contracts/frozen/auth-contract-v2.json', import.meta.url)));
      successor = JSON.parse(readFileSync(v2Path, 'utf8'));
    } catch {
      try {
        const v1Path = resolve(fileURLToPath(new URL('../contracts/frozen/auth-contract-v1.json', import.meta.url)));
        successor = JSON.parse(readFileSync(v1Path, 'utf8'));
      } catch {
        successor = null;
      }
    }
  }
  const publicSecurity = {
    security: publicDocument.security,
    securitySchemes: publicDocument.components.securitySchemes,
  };
  const publicSecDigest = contractDigest(publicSecurity);

  if (successor && ['REVIEW', 'FROZEN'].includes(successor.status)) {
    const successorSecWire = successor.securitySpecification ? {
      security: successor.securitySpecification.security,
      securitySchemes: successor.securitySpecification.securitySchemes,
    } : null;
    const expectedSecDigest = successorSecWire ? contractDigest(successorSecWire) : null;
    if (publicSecDigest === manifest.baseline.security && expectedSecDigest !== manifest.baseline.security) {
      requireContract(false, 'Existing auth contract drift: Active security downgrade rejected');
    }
    requireContract(expectedSecDigest && publicSecDigest === expectedSecDigest, 'Existing auth contract drift');
  } else {
    requireContract(publicSecDigest === manifest.baseline.security, 'Existing auth contract drift');
  }

  const cancellationObject = cancellationManifest === undefined
    ? JSON.parse(readCanonicalSource(cancellationManifestPath)) : cancellationManifest;
  const cancellation = validateCancellationSuccessor(manifest, cancellationObject, cancellationSources);
  const mvpObject = mvpManifest === undefined ? JSON.parse(readCanonicalSource(mvpManifestPath)) : mvpManifest;
  const mvp = validateMvpSuccessor(manifest, cancellationObject, mvpObject, mvpSources);
  const projectList = validateProjectListSuccessor(publicDocument,
    JSON.parse(readCanonicalSource(projectListManifestPath)), mvpObject);
  const operationDigests = effectiveOperationDigests(cancellation, mvp);
  for (const [name, digest] of Object.entries(cancellation.addedPublicComponents)) requireContract(
    publicDocument.components.schemas[name] && contractDigest(publicDocument.components.schemas[name]) === digest,
    'Frozen cancellation component drift: ' + name);
  const adminManifest = JSON.parse(readCanonicalSource(adminManifestPath));
  validateAdminRegistration(adminManifest);

  const reg = normalizeDeliveryRegistry(
    registry ?? canonicalDeliveryRegistry(),
    manifest,
    Object.keys(cancellation.addedPublicComponents),
  );
  checkDefinitions(Object.fromEntries(reg.definitions));
  for (const [name, hash] of reg.publicComponents) requireContract(
    publicDocument.components.schemas[name] && contractDigest(publicDocument.components.schemas[name]) === hash,
    'Frozen component mapping drift: ' + name);
  for (const [name, hash] of reg.internalComponents) requireContract(
    internalDocument.components.schemas[name] && contractDigest(internalDocument.components.schemas[name]) === hash,
    'Frozen component mapping drift: ' + name);

  assertInventory(Object.keys(publicDocument.components.schemas),
    [...Object.keys(manifest.publicComponents), ...Object.keys(cancellation.addedPublicComponents),
      ...Object.keys(projectList.addedPublicComponents), ...Object.keys(adminManifest.publicComponents),
      ...reg.publicComponents.keys()], 'public components');
  assertInventory(Object.keys(internalDocument.components.schemas),
    [...Object.keys(manifest.internalComponents), ...reg.internalComponents.keys()], 'internal components');
  assertInventory(Object.keys(foundation.$defs),
    new Set([...Object.keys(manifest.baseline.definitions), ...Object.keys(manifest.definitions), ...reg.definitions.keys()]), 'foundation definitions');
  for (const [document, operations] of [
    [publicDocument, [...manifest.baseline.publicOperations, ...manifest.publicOperations,
      ...projectList.addedPublicOperations.map(({ method, path, operationId, digest }) => ({ method, path, operationId, digest })),
      ...reg.operations.values()]],
    [internalDocument, [...manifest.baseline.internalOperations, ...manifest.internalOperations]],
  ]) {
    for (const entry of operations) {
      const operation = document.paths[entry.path]?.[entry.method.toLowerCase()];
      const override = document === publicDocument && operationDigests.get(entry.method + ' ' + entry.path);
      requireContract(operation?.operationId === entry.operationId
        && contractDigest(operation) === (override || entry.digest),
        'Frozen/baseline operation drift: ' + entry.method + ' ' + entry.path);
    }
    const keys = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.keys(item).filter(m => [...methods, 'head', 'options', 'trace'].includes(m))
        .map(m => m.toUpperCase() + ' ' + path));
    const adminKeys = document === publicDocument ? adminManifest.publicOperations.map(o => o.method + ' ' + o.path) : [];
    assertInventory(keys, [...operations.map(entry => entry.method + ' ' + entry.path), ...adminKeys], 'operations');
  }
  requireContract(JSON.stringify(foundation.$defs.ArtifactRef.properties.kind.enum)
    === JSON.stringify([...manifest.baseline.artifactRefKinds, 'CONTROL_SCRIPT']),
  'ArtifactRef extension must retain all existing discriminators');
  const oldRef = structuredClone(foundation.$defs.ArtifactRef);
  oldRef.properties.kind.enum = manifest.baseline.artifactRefKinds;
  requireContract(contractDigest(oldRef) === manifest.baseline.artifactRefDigest, 'Existing ArtifactRef shape drift');
  publicOperationInventory(publicDocument, manifest, operationDigests, registry, adminManifest);
  validateAdminContract(publicDocument, JSON.parse(readCanonicalSource(adminSchemaPath)), adminManifest);
}

export function verifyPredecessorSha(rawContent, expectedSha) {
  const lf = String(rawContent).replace(/\r\n/g, '\n');
  const crlf = lf.replace(/\n/g, '\r\n');
  const shaLF = createHash('sha256').update(lf).digest('hex');
  const shaCRLF = createHash('sha256').update(crlf).digest('hex');
  requireContract(
    expectedSha === shaLF || expectedSha === shaCRLF,
    `Predecessor sha256 mismatch: expected ${expectedSha}, got LF:${shaLF} or CRLF:${shaCRLF}`
  );
}

export function validateSuccessorFreeze(predecessorManifest, successorManifest, predecessorRawContent) {
  const isV1 = successorManifest.taskId === 'AUTH-CONTRACT-01';
  const isV2 = ['AUTH-CONTRACT-REPAIR-04', 'AUTH-CONTRACT-02'].includes(successorManifest.taskId);

  requireContract(
    (isV1 || isV2) && ['REVIEW', 'FROZEN'].includes(successorManifest.status),
    'Invalid successor freeze manifest'
  );
  requireContract(successorManifest.predecessor, 'Successor freeze must declare predecessor');
  requireContract(predecessorManifest.status === 'FROZEN', 'Predecessor manifest must be FROZEN');
  requireContract(
    successorManifest.predecessor.taskId === predecessorManifest.taskId,
    'Predecessor taskId mismatch: expected ' + predecessorManifest.taskId + ', got ' + successorManifest.predecessor.taskId
  );
  requireContract(
    successorManifest.predecessor.schemaVersion === predecessorManifest.schemaVersion,
    'Predecessor schemaVersion mismatch: expected ' + predecessorManifest.schemaVersion + ', got ' + successorManifest.predecessor.schemaVersion
  );

  if (isV1) {
    requireContract(
      successorManifest.predecessor.baselineSecurity === predecessorManifest.baseline?.security,
      'Predecessor baselineSecurity mismatch'
    );
    requireContract(
      successorManifest.predecessor.manifestPath === predecessorManifestPath,
      'Predecessor manifestPath mismatch: expected ' + predecessorManifestPath
    );
  } else {
    requireContract(
      successorManifest.predecessor.baselineSecurity === reviewedAuthContractV1Digest,
      'Predecessor baselineSecurity mismatch'
    );
    requireContract(
      successorManifest.predecessor.manifestPath === 'contracts/frozen/auth-contract-v1.json',
      'Predecessor manifestPath mismatch: expected contracts/frozen/auth-contract-v1.json'
    );
  }

  requireContract(
    successorManifest.securitySpecification?.securitySchemes?.bearerAuth?.scheme === 'bearer',
    'Invalid successor security specification: bearerAuth required'
  );

  if (isV1) {
    requireContract(
      successorManifest.httpErrors?.['401']?.code === 'UNAUTHORIZED' &&
      successorManifest.httpErrors?.['404']?.code === 'NOT_FOUND' &&
      successorManifest.httpErrors?.['409']?.code === 'IDENTITY_COLLISION',
      'Invalid successor httpErrors specification'
    );
  } else {
    requireContract(
      successorManifest.httpErrors?.['401']?.code === 'UNAUTHORIZED' &&
      successorManifest.httpErrors?.['404']?.code === 'NOT_FOUND' &&
      successorManifest.httpErrors?.['409']?.code === 'IDENTITY_COLLISION' &&
      successorManifest.httpErrors?.['503']?.code === 'SERVICE_UNAVAILABLE',
      'Invalid successor httpErrors specification'
    );
    const constraints = successorManifest.securitySpecification?.constraints;
    requireContract(
      constraints &&
      constraints.maxTokenAge === 900 &&
      Array.isArray(constraints.requiredClaims) &&
      constraints.requiredClaims.includes('exp') &&
      constraints.requiredClaims.includes('iat') &&
      constraints.clockToleranceSeconds?.default === 5 &&
      constraints.clockToleranceSeconds?.minimum === 0 &&
      constraints.clockToleranceSeconds?.maximum === 5 &&
      constraints.jwks?.timeoutDurationMs === 5000 &&
      constraints.jwks?.cooldownDurationMs === 30000 &&
      constraints.jwks?.requireHttps === true &&
      constraints.jwks?.sameOriginRequired === true,
      'Invalid successor securitySpecification constraints'
    );
  }

  let raw = predecessorRawContent;
  if (raw === undefined) {
    const targetPath = resolve(fileURLToPath(new URL('../', import.meta.url)), successorManifest.predecessor.manifestPath);
    raw = readFileSync(targetPath, 'utf8');
  }
  verifyPredecessorSha(raw, successorManifest.predecessor.sha256);

  if (isV1) {
    requireContract(
      contractDigest({ ...successorManifest, status: 'FROZEN' }) === reviewedAuthContractV1Digest,
      'Unreviewed successor freeze manifest drift'
    );
  } else {
    requireContract(
      contractDigest({ ...successorManifest, status: 'FROZEN' }) === reviewedAuthContractV2Digest,
      'Unreviewed successor freeze manifest drift'
    );
  }
}

/** Structural OpenAPI validation alone does not validate every unused 3.1 Schema Object. */
export function validateJsonSchemas(foundation, documents, admin = JSON.parse(readCanonicalSource(adminSchemaPath)), standaloneSchemas = []) {
  // Keep the Admin schema argument and develop's standalone-schema array callers.
  if (Array.isArray(admin)) {
    standaloneSchemas = admin;
    admin = JSON.parse(readCanonicalSource(adminSchemaPath));
  }
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  const foundationUrl = new URL('../contracts/schemas/foundation.json', import.meta.url).href;
  ajv.addSchema(foundation, foundationUrl);
  for (const name of Object.keys(foundation.$defs)) {
    ajv.getSchema(`${foundationUrl}#/$defs/${pointerToken(name)}`);
  }
  const adminUrl = new URL('../' + adminSchemaPath, import.meta.url).href;
  ajv.addSchema(admin, adminUrl);
  for (const name of Object.keys(admin.$defs)) {
    requireContract(!Object.hasOwn(foundation.$defs, name), 'Duplicate admin/foundation definition: ' + name);
    ajv.getSchema(`${adminUrl}#/$defs/${pointerToken(name)}`);
  }
  for (const { url, document } of documents) ajv.addSchema(document, url);
  for (const { url, document } of standaloneSchemas) ajv.addSchema(document, url);
  for (const { url, document } of standaloneSchemas) {
    ajv.getSchema(url);
    for (const name of Object.keys(document.$defs ?? {})) ajv.getSchema(`${url}#/$defs/${pointerToken(name)}`);
  }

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
  return ajv;
}

const designCandidatePath = 'contracts/candidates/design-generation-v1-r1.json';
const designFixturesPath = 'contracts/fixtures/design-generation-v1.json';
const designDocuments = ['design-generation-ai-v1', 'design-generation-worker-v1'];
const designSchemaNames = {
  public: 'design-generation-v1',
  ai: 'design-generation-ai-v1',
  worker: 'design-generation-worker-v1',
};
const designSchemaPaths = Object.values(designSchemaNames).map(name => 'contracts/schemas/' + name + '.json');

export function validateDesignCandidate(ajv, publicDocument, candidate = JSON.parse(readCanonicalSource(designCandidatePath))) {
  requireContract(candidate.revision === 'design-generation-v1-r1' && candidate.status === 'DELIVERED'
    && candidate.workerProtocol === 'design-worker.v1' && candidate.provenanceVersion === 'design-provenance.v1',
  'Unexpected Design candidate revision or review status');
  const sourcePaths = [...designSchemaPaths, designFixturesPath,
    ...designDocuments.map(name => 'contracts/openapi/' + name + '.json')];
  assertInventory(Object.keys(candidate.sources), sourcePaths, 'Design candidate sources');
  for (const path of sourcePaths) {
    requireContract(contractDigest(JSON.parse(readCanonicalSource(path))) === candidate.sources[path],
      'Design candidate source drift: ' + path);
  }
  const entry = canonicalDeliveryRegistry().entries.find(item => item.taskId === 'DG-CONTRACT-01');
  requireContract(entry?.status === 'delivered' && contractDigest(entry) === candidate.publicRegistrationDigest
    && entry.operations.every(op => !publicDocument.paths[op.path]?.[op.method.toLowerCase()]?.['x-recut-delivery']),
  'Design delivery registration drift');
  requireContract(contractDigest(publicDocument.components.responses.DesignErrorResponse) === candidate.publicErrorResponseDigest,
    'Design public error response drift');

  const fixtures = JSON.parse(readCanonicalSource(designFixturesPath));
  requireContract(fixtures.revision === candidate.revision, 'Design fixture revision drift');
  const cases = new Map();
  const validators = new Map();
  for (const row of fixtures.valid) {
    requireContract(!cases.has(row.caseId) && Object.hasOwn(designSchemaNames, row.scope),
      'Invalid Design fixture case: ' + row.caseId);
    const sharedMedia = row.schema === 'ProductMedia' && row.scope === 'public';
    const schemaName = sharedMedia ? 'product-media-v1' : designSchemaNames[row.scope];
    const definition = row.scope === 'public' && !sharedMedia ? 'DesignWire' + row.schema : row.schema;
    const url = new URL('../contracts/schemas/' + schemaName + '.json', import.meta.url);
    const validate = ajv.getSchema(url.href + '#/$defs/' + pointerToken(definition));
    requireContract(validate && validate(row.value), 'Invalid Design positive fixture ' + row.caseId
      + ': ' + ajv.errorsText(validate?.errors));
    cases.set(row.caseId, row.value);
    validators.set(row.caseId, validate);
  }
  const invalidCases = new Set();
  for (const row of fixtures.invalid) {
    const validate = validators.get(row.from);
    requireContract(validate && !invalidCases.has(row.caseId), 'Invalid Design negative case ' + row.caseId);
    invalidCases.add(row.caseId);
    const value = structuredClone(cases.get(row.from));
    const path = row.field.split('.');
    const key = path.pop();
    const parent = path.reduce((part, segment) => part[segment], value);
    if (row.remove) {
      requireContract(Object.hasOwn(parent, key), 'Missing Design fixture field: ' + row.field);
      delete parent[key];
    } else parent[key] = row.value;
    requireContract(!validate(value), 'Design schema accepted negative fixture ' + row.caseId);
  }
  const { requestDigest, ...request } = cases.get('WORKER-SUBMIT');
  const receipt = cases.get('WORKER-RECEIPT');
  const { specDigest, ...spec } = cases.get('COMPILE-OUT');
  const fixturePlan = cases.get('PLANNER-OUT').plan;
  const provenance = cases.get('PROVENANCE');
  const campaign = cases.get('CAMPAIGN');
  const confirmedFactIds = cases.get('CONFIRM').decisions.map(item => item.factId);
  const analysisFactIds = campaign.analysis.facts.map(item => item.factId);
  requireContract(confirmedFactIds.length === analysisFactIds.length
    && new Set(confirmedFactIds).size === analysisFactIds.length
    && analysisFactIds.every(id => confirmedFactIds.includes(id))
    && contractDigest(campaign.analysis.facts) === contractDigest(cases.get('UNDERSTANDING-OUT').facts)
    && cases.get('GENERATE').eligibilityDigest === campaign.eligibility.digest
    && campaign.generation.assets.every((asset, i) => asset.requestedRole === fixturePlan.assets[i]?.requestedRole
      && asset.effectiveRole === fixturePlan.assets[i]?.effectiveRole && asset.candidate?.exportEligible === false),
  'Design confirmation, role assignment or pending review fixture drift');
  requireContract(contractDigest(request) === requestDigest && receipt.requestDigest === requestDigest
    && request.attemptId === receipt.attemptId && request.expectedWorkerEpoch === receipt.workerEpoch
    && contractDigest(spec) === specDigest && request.specDigest === specDigest && receipt.specDigest === specDigest
    && createHash('sha256').update(spec.prompt.text, 'utf8').digest('hex') === spec.prompt.textDigest
    && request.references.every((ref, index) => ref.slot === spec.bindings[index]?.slot
      && ref.sha256 === spec.bindings[index]?.sha256)
    && request.references.length === spec.bindings.length
    && request.prompt === spec.prompt.text && request.effectiveRole === spec.effectiveRole
    && request.workflowDigest === spec.workflowDigest && request.modelDigest === spec.modelDigest
    && contractDigest(request.inference) === contractDigest(spec.inference)
    && provenance.workerRequestDigest === requestDigest
    && provenance.outputDigest === cases.get('WORKER-STATUS').output.sha256
    && contractDigest(fixturePlan) === contractDigest(cases.get('COMPILE-IN').plan)
    && contractDigest(fixturePlan) === provenance.planDigest
    && contractDigest(provenance.imageSpec) === contractDigest(cases.get('COMPILE-OUT')),
  'Design producer/consumer fixture correlation or request digest drift');
  return { valid: cases.size, invalid: invalidCases.size };
}

export function assertGeneratedCurrent(name, current, generated) {
  if (normalizeNewlines(current) !== normalizeNewlines(generated)) {
    throw new Error(`${name} types are stale; run npm run contracts:generate`);
  }
}

export async function runContracts(mode = 'check') {
  if (!['generate', 'check', 'validate'].includes(mode)) throw new Error('Use generate, check or validate');
  const documents = [];
  for (const name of ['public', 'internal-ai', ...designDocuments]) {
    const input = new URL(`../contracts/openapi/${name}.json`, import.meta.url);
    await SwaggerParser.validate(fileURLToPath(input));
    documents.push({ name, url: input.href, document: JSON.parse(await readFile(input, 'utf8')) });
  }
  const foundation = JSON.parse(await readFile(new URL('../contracts/schemas/foundation.json', import.meta.url), 'utf8'));
  const generationContextUrl = new URL('../contracts/schemas/generation-context-v1.json', import.meta.url);
  const productMediaUrl = new URL('../contracts/schemas/product-media-v1.json', import.meta.url);
  const generationContextExportUrl = new URL('../contracts/schemas/generation-context-export-v1.json', import.meta.url);
  const aiProviderKeysUrl = new URL('../contracts/schemas/ai-provider-keys-v1.json', import.meta.url);
  const aiConnectionsUrl = new URL('../contracts/schemas/ai-connections-v1.json', import.meta.url);
  const designSchemas = await Promise.all(designSchemaPaths.map(async path => {
    const url = new URL('../' + path, import.meta.url);
    return { url: url.href, document: JSON.parse(await readFile(url, 'utf8')) };
  }));
  const ajv = validateJsonSchemas(foundation, documents, [
    { url: generationContextUrl.href, document: JSON.parse(await readFile(generationContextUrl, 'utf8')) },
    { url: productMediaUrl.href, document: JSON.parse(await readFile(productMediaUrl, 'utf8')) },
    { url: generationContextExportUrl.href, document: JSON.parse(await readFile(generationContextExportUrl, 'utf8')) },
    { url: aiProviderKeysUrl.href, document: JSON.parse(await readFile(aiProviderKeysUrl, 'utf8')) },
    ...designSchemas,
    { url: aiConnectionsUrl.href, document: JSON.parse(await readFile(aiConnectionsUrl, 'utf8')) },
  ]);
  console.log('generation-context-v1: validate passed (review candidate; not frozen)');
  console.log('ai-connections-v1: schema validate passed (approved bundle checked below)');
  console.log('product-media-v1: validate passed (review candidate; not frozen)');
  console.log('generation-context-export-v1: validate passed (review candidate; not frozen)');
  console.log('ai-provider-keys-v1: validate passed (review candidate; not frozen)');

  const csUrl = new URL('../contracts/frozen/control-script-v1.json', import.meta.url);
  const csRaw = await readFile(csUrl, 'utf8');
  const csManifest = JSON.parse(csRaw);

  const authV1Url = new URL('../contracts/frozen/auth-contract-v1.json', import.meta.url);
  const authV1Raw = await readFile(authV1Url, 'utf8');
  const authV1Manifest = JSON.parse(authV1Raw);

  const authV2Url = new URL('../contracts/frozen/auth-contract-v2.json', import.meta.url);
  const authV2Raw = await readFile(authV2Url, 'utf8');
  const authV2Manifest = JSON.parse(authV2Raw);

  validateSuccessorFreeze(csManifest, authV1Manifest, csRaw);
  validateSuccessorFreeze(authV1Manifest, authV2Manifest, authV1Raw);
  const cancellationManifest = JSON.parse(await readFile(new URL('../' + cancellationManifestPath, import.meta.url), 'utf8'));
  const cancellationSources = Object.fromEntries(await Promise.all(cancellationSourcePaths.map(async path =>
    [path, await readFile(new URL('../' + path, import.meta.url), 'utf8')])));
  const mvpManifest = JSON.parse(await readFile(new URL('../' + mvpManifestPath, import.meta.url), 'utf8'));
  const mvpSources = Object.fromEntries(await Promise.all(mvpSourcePaths.map(async path =>
    [path, await readFile(new URL('../' + path, import.meta.url), 'utf8')])));
  validateControlScriptFreeze(foundation, documents[0].document, documents[1].document, csManifest, authV2Manifest,
    cancellationManifest, cancellationSources, mvpManifest, mvpSources);
  const designCases = validateDesignCandidate(ajv, documents[0].document);
  console.log(`design-generation-v1-r1: review candidate fixture validation passed (${designCases.valid} valid, ${designCases.invalid} invalid)`);
  validateAiConnectionsFreeze(documents[0].document,
    JSON.parse(await readFile(new URL('../contracts/delivery-registry.json', import.meta.url), 'utf8')),
    JSON.parse(await readFile(aiConnectionsUrl, 'utf8')));

  for (const { name, url } of documents) {
    if (mode !== 'validate') {
      const generated = '// Generated by npm run contracts:generate. Do not edit.\n' + astToString(await openapiTS(new URL(url)));
      // The existing FE boundary rule rejects generated internal-ai DTO imports.
      const artifactName = designDocuments.includes(name) ? `internal-ai-${name}` : name;
      const output = new URL(`../contracts/generated/${artifactName}.ts`, import.meta.url);
      if (mode === 'generate') {
        const { mkdir } = await import('node:fs/promises');
        await mkdir(new URL('../contracts/generated/', import.meta.url), { recursive: true });
        let current;
        try { current = await readFile(output, 'utf8'); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        if (current === undefined || normalizeNewlines(current) !== normalizeNewlines(generated)) {
          await writeFile(output, generated);
        }
      } else assertGeneratedCurrent(name, await readFile(output, 'utf8'), generated);
    }
    console.log(`${name}: ${mode} passed`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runContracts(process.argv[2] ?? 'check');
  } catch (err) {
    console.error('Contract verification failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
