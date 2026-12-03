import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { tsImport } from 'tsx/esm/api';
import { contractDigest, publicOperationInventory } from '../../scripts/contracts.mjs';

const url = path => new URL('../../' + path, import.meta.url);
const read = path => JSON.parse(readFileSync(url(path), 'utf8'));
const foundationPath = 'contracts/schemas/foundation.json';
const adminPath = 'contracts/schemas/admin.json';
const publicPath = 'contracts/openapi/public.json';
const publicDocument = read(publicPath);
const admin = read(adminPath);
const schemas = publicDocument.components.schemas;
const registry = read('contracts/delivery-registry.json');
const taskId = 'CONTRACT-VIDEO-GENERATION-REGISTER-01';
const postPath = '/api/v1/projects/{projectId}/control-videos/generate';
const getPath = '/api/v1/control-video-jobs/{jobId}';
const post = publicDocument.paths[postPath].post;
const get = publicDocument.paths[getPath].get;
const adminOverviewPath = '/api/v1/admin/stats/overview';
const adminJobsPath = '/api/v1/admin/jobs';
const videoKind = 'CONTROL_VIDEO_GENERATION';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
for (const path of [foundationPath, adminPath, publicPath]) ajv.addSchema(read(path), url(path).href);
const publicSchema = (name, subpath = '') =>
  ajv.getSchema(url(publicPath).href + '#/components/schemas/' + name + subpath);
const check = (validate, input, expected = true) => {
  assert.equal(validate(input), expected, JSON.stringify(validate.errors));
};

const readyContext = read('ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/generation-context.json');
const hero = readyContext.assets.find(asset => asset.role === 'hero' && asset.required);
hero.reference = { kind: 'backend-asset', assetId: hero.id };
const input = {
  scriptId: readyContext.approvedScript.id,
  scriptRevision: readyContext.approvedScript.revision,
  contextDigest: readyContext.approvedScript.context.contextDigest,
  heroAssetId: hero.reference.assetId,
  heroSha256: hero.sha256,
};
const accepted = { jobId: 'video-job-1', statusUrl: '/api/v1/control-video-jobs/video-job-1' };
const job = {
  jobId: accepted.jobId,
  projectId: readyContext.projectId,
  source: { ...input, scriptVersion: readyContext.approvedScript.version },
  state: 'QUEUED',
  attempt: 0,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  reconciliation: 'NONE',
};
const artifact = { assetId: 'video-1', mediaType: 'video/mp4', sha256: 'a'.repeat(64), sizeBytes: 1, durationMs: 1 };
const error = { code: 'VIDEO_EXECUTION_FAILED', message: 'Video generation failed.', requestId: 'req-1', details: {} };

test('Control Video operations are registered as planned and keep bearer security and safe errors', () => {
  const entry = registry.entries.find(entry => entry.taskId === taskId);
  assert.equal(entry.status, 'planned');
  assert.deepEqual(entry.definitions, {});
  assert.deepEqual(entry.components.internal, {});
  assert.deepEqual(Object.keys(entry.components.public).sort(), [
    'AdminVideoJobRowReview', 'AdminVideoJobsTypeFilterReview', 'AdminVideoOverviewReview',
    'ControlVideoAcceptedSource', 'ControlVideoArtifact', 'ControlVideoJob', 'ControlVideoJobAccepted',
    'ControlVideoJobError', 'ControlVideoJobStatusUrl', 'GenerateControlVideoRequest',
  ].sort());
  const manifest = read('contracts/frozen/control-script-v1.json');
  const inventory = publicOperationInventory(publicDocument, manifest, undefined, registry);
  for (const [method, path, operation] of [['POST', postPath, post], ['GET', getPath, get]]) {
    assert.deepEqual(operation.security, [{ bearerAuth: [] }]);
    assert.deepEqual(operation['x-recut-delivery'], { taskId, status: 'contract-only' });
    assert.ok(inventory.contractOnly.includes(method + ' ' + path));
    assert.ok(!inventory.implemented.includes(method + ' ' + path));
    assert.deepEqual(entry.operations.find(item => item.path === path), {
      method, path, operationId: operation.operationId, digest: contractDigest(operation),
    });
    for (const [status, response] of Object.entries(operation.responses)) {
      if (Number(status) >= 400) {
        assert.equal(response.content['application/json'].schema.$ref, '../schemas/foundation.json#/$defs/Error');
      }
    }
    assert.deepEqual(operation.responses[401]['x-recut-error-codes'], ['UNAUTHORIZED']);
    assert.deepEqual(operation.responses[404]['x-recut-error-codes'], ['NOT_FOUND']);
  }
  assert.equal(entry.operations.length, 2);
  const scriptPost = publicDocument.paths['/api/v1/projects/{projectId}/control-scripts/generate'].post;
  assert.deepEqual(post.parameters.find(param => param.name === 'Idempotency-Key'),
    scriptPost.parameters.find(param => param.name === 'Idempotency-Key'));
  assert.ok(post.responses[409]['x-recut-error-codes'].includes('IDEMPOTENCY_CONFLICT'));
  assert.ok(post.responses[409]['x-recut-error-codes'].includes('VIDEO_GENERATION_ACTIVE'));
  assert.deepEqual(post.responses[503]['x-recut-error-codes'], ['VIDEO_GENERATION_DISABLED']);
  assert.equal(post.requestBody.content['application/json'].schema.$ref, '#/components/schemas/GenerateControlVideoRequest');
  assert.equal(get.responses[200].content['application/json'].schema.$ref, '#/components/schemas/ControlVideoJob');
});

test('one contract-ready Generation Context supplies all five Video request fields', async () => {
  const { inspectGenerationContext } = await tsImport('../../contracts/generation-context.ts', import.meta.url);
  const { validateContract } = await tsImport('../../contracts/runtime.ts', import.meta.url);
  const report = inspectGenerationContext(readyContext);
  assert.equal(report.contractReady, true);
  assert.doesNotThrow(() => validateContract('GenerationContextExport', { context: readyContext, report }));
  assert.equal(hero.reference.kind, 'backend-asset');
  check(publicSchema('GenerateControlVideoRequest'), input);
});

test('Video input rejects missing fields, approval assertions, malformed IDs, hashes and revisions', () => {
  const validate = publicSchema('GenerateControlVideoRequest');
  assert.deepEqual([...schemas.GenerateControlVideoRequest.required].sort(), Object.keys(input).sort());
  for (const field of Object.keys(input)) {
    const omitted = { ...input };
    delete omitted[field];
    check(validate, omitted, false);
  }
  for (const overrides of [
    { approvalId: 'claimed-approval' }, { executionAllowed: true }, { scriptId: 'bad/id' },
    { contextDigest: 'A'.repeat(64) }, { heroSha256: 'a'.repeat(63) },
    { scriptRevision: 0 }, { scriptRevision: 1.5 },
  ]) check(validate, { ...input, ...overrides }, false);
});

test('Video acceptance and Location share a dedicated relative polling URL schema', () => {
  const body = publicSchema('ControlVideoJobAccepted');
  const location = publicSchema('ControlVideoJobStatusUrl');
  assert.equal(post.responses[202].content['application/json'].schema.$ref, '#/components/schemas/ControlVideoJobAccepted');
  assert.equal(post.responses[202].headers.Location.required, true);
  assert.deepEqual(post.responses[202].headers.Location.schema, schemas.ControlVideoJobAccepted.properties.statusUrl);
  assert.equal(accepted.statusUrl, getPath.replace('{jobId}', accepted.jobId));
  check(body, accepted);
  for (const statusUrl of [
    '/api/v1/jobs/video-job-1', 'https://example.test' + accepted.statusUrl, accepted.statusUrl + '?debug=1', getPath,
  ]) {
    check(body, { ...accepted, statusUrl }, false);
    check(location, statusUrl, false);
  }
  check(body, { ...accepted, attempt: 0 }, false);
});

test('Video lifecycle permits only a verified-result shape on success and safe errors on failure', () => {
  const validate = publicSchema('ControlVideoJob');
  const variants = [
    job, { ...job, state: 'RUNNING', attempt: 1, reconciliation: 'PENDING' },
    { ...job, state: 'SUCCEEDED', attempt: 1, result: artifact },
    { ...job, state: 'FAILED_RETRYABLE', attempt: 1, error },
    { ...job, state: 'FAILED_FINAL', attempt: 1, error, reconciliation: 'REQUIRED' },
    { ...job, state: 'CANCELLED', attempt: 1 },
  ];
  for (const variant of variants) check(validate, variant);
  for (const variant of variants.filter(v => v.state !== 'SUCCEEDED')) {
    check(validate, { ...variant, result: artifact }, false);
  }
  for (const change of [
    { state: 'SUCCEEDED' }, { state: 'FAILED_FINAL' }, { state: 'RUNNING', attempt: 0 },
    { state: 'FAILED_FINAL', error: { ...error, details: { workerId: 'private' } } },
    { state: 'CANCELLED', error }, { state: 'SUCCEEDED', result: artifact, error },
    { source: { ...job.source, handoff: {} } }, { generationSpec: {} },
  ]) check(validate, { ...job, ...change }, false);
});

test('Video reconciliation rejects invalid state and hold combinations', () => {
  const validate = publicSchema('ControlVideoJob');
  for (const [state, reconciliation] of [
    ['QUEUED', 'PENDING'], ['RUNNING', 'REQUIRED'], ['CANCELLED', 'REQUIRED'],
    ['FAILED_RETRYABLE', 'REQUIRED'], ['FAILED_FINAL', 'PENDING'], ['RUNNING', 'UNKNOWN'],
  ]) check(validate, { ...job, state, attempt: 1, reconciliation, ...(state.startsWith('FAILED') ? { error } : {}) }, false);
  check(validate, { ...job, state: 'UNKNOWN' }, false);
  check(validate, { ...job, state: 'SUCCEEDED', result: artifact, reconciliation: 'REQUIRED' }, false);
});

test('Video artifact admits MP4 metadata with positive integer sizes and durations only', () => {
  const validate = publicSchema('ControlVideoArtifact');
  check(validate, artifact);
  for (const change of [
    { mediaType: 'image/png' }, { sizeBytes: 0 }, { durationMs: 0 },
    { durationMs: 1.5 }, { sha256: 'bad' }, { workerUrl: 'https://example.test' },
  ]) check(validate, { ...artifact, ...change }, false);
});

test('Admin review components extend just the three projected enums while the active wire stays frozen', () => {
  const liveType = publicDocument.paths[adminJobsPath].get.parameters.find(param => param.name === 'type').schema;
  const rowType = '/properties/jobType';
  const overviewType = '/properties/jobs/properties/byType/items/properties/jobType';
  const cases = [
    ['AdminVideoJobRowReview', admin.$defs.AdminJobRow, rowType],
    ['AdminVideoOverviewReview', admin.$defs.AdminOverview, overviewType],
    ['AdminVideoJobsTypeFilterReview', liveType, ''],
  ];
  const project = (object, pointer) => pointer.split('/').slice(1).reduce((value, key) => value[key], object);
  for (const [name, baseline, pointer] of cases) {
    const candidate = structuredClone(schemas[name]);
    delete candidate.description;
    if (name === 'AdminVideoJobRowReview') {
      for (const property of Object.values(candidate.properties)) {
        if (property.$ref) property.$ref = property.$ref.replace(/^\.\.\/schemas\//, '');
      }
    }
    const values = project(candidate, pointer).enum;
    assert.deepEqual(values.slice(0, -1), project(baseline, pointer).enum);
    assert.equal(values.pop(), videoKind);
    assert.deepEqual(candidate, baseline);
    const validate = publicSchema(name, pointer);
    for (const value of [...values, videoKind]) check(validate, value);
    check(validate, 'UNREGISTERED_JOB_TYPE', false);
  }
  const adminV1 = url(adminPath).href;
  check(ajv.getSchema(adminV1 + '#/$defs/AdminJobRow' + rowType), videoKind, false);
  check(ajv.getSchema(adminV1 + '#/$defs/AdminOverview' + overviewType), videoKind, false);
  assert.equal(publicDocument.paths[adminJobsPath].get.responses[200].content['application/json'].schema.$ref,
    '../schemas/admin.json#/$defs/AdminJobPage');
  assert.equal(publicDocument.paths[adminOverviewPath].get.responses[200].content['application/json'].schema.$ref,
    '../schemas/admin.json#/$defs/AdminOverview');
  assert.ok(!liveType.enum.includes(videoKind));
});
