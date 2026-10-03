import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { contractDigest, validateControlScriptFreeze, publicOperationInventory, assertRouteCoverage } from '../../scripts/contracts.mjs';

const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const foundation = read('contracts/schemas/foundation.json');
const publicDocument = read('contracts/openapi/public.json');
const internalDocument = read('contracts/openapi/internal-ai.json');
const manifest = read('contracts/frozen/control-script-v1.json');
const fixture = read('contracts/fixtures/control-script-v1.json');
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundation, 'https://recut.test/foundation');
const check = (name, value) => ajv.getSchema('https://recut.test/foundation#/$defs/' + name)(value);
const clone = value => structuredClone(value);
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

test('new frozen definitions and operations preserve audited old semantic digests', () => {
  validateControlScriptFreeze(foundation, publicDocument, internalDocument, manifest);
  assert.equal(Object.keys(manifest.definitions).length, 14); // 13 new + ArtifactRef.
  assert.equal(Object.keys(manifest.baseline.definitions).length, 35);
  assert.equal(manifest.publicOperations.length, 5);
  assert.equal(manifest.baseline.publicOperations.length, 21);
  assert.equal(manifest.internalOperations.length, 1);
  assert.equal(manifest.baseline.internalOperations.length, 3);
  const bad = clone(foundation);
  bad.$defs.CreativeAngleState.properties.controlScriptReady.type = 'string';
  assert.throws(() => validateControlScriptFreeze(bad, publicDocument, internalDocument, manifest), /definition drift/);
  const badNew = clone(foundation);
  badNew.$defs.ControlScriptScene.properties.voiceOver.maxLength++;
  assert.throws(() => validateControlScriptFreeze(badNew, publicDocument, internalDocument, manifest), /definition drift/);
  const badOp = clone(publicDocument);
  badOp.paths['/api/v1/projects'].post.operationId = 'renamed';
  assert.throws(() => validateControlScriptFreeze(foundation, badOp, internalDocument, manifest), /operation drift/);
  const badMapping = clone(publicDocument);
  badMapping.components.schemas.ControlScript.$ref = '../schemas/foundation.json#/$defs/Project';
  assert.throws(() => validateControlScriptFreeze(foundation, badMapping, internalDocument, manifest), /component mapping drift/);
  const badAuth = clone(publicDocument); badAuth.security = [];
  assert.throws(() => validateControlScriptFreeze(foundation, badAuth, internalDocument, manifest), /auth contract drift/);
});

test('old routes cannot hide behind new delivery metadata; planned operations are digest-bound', () => {
  const bad = clone(publicDocument);
  bad.paths['/api/v1/projects'].post['x-recut-delivery'] = {
    taskId: manifest.taskId, schemaVersion: manifest.schemaVersion, status: 'contract-only',
  };
  assert.throws(() => publicOperationInventory(bad, manifest), /Unreviewed contract-only/);
  const changed = clone(publicDocument);
  changed.paths['/api/v1/control-scripts/{scriptId}'].put.parameters.pop();
  assert.throws(() => publicOperationInventory(changed, manifest), /Unreviewed contract-only/);
  const unknown = clone(publicDocument);
  unknown.paths['/api/v1/speculative'] = clone(publicDocument.paths['/api/v1/control-scripts/{scriptId}/confirm']);
  unknown.paths['/api/v1/speculative'].post.operationId = 'speculative';
  assert.throws(() => publicOperationInventory(unknown, manifest), /Unreviewed contract-only/);
});

test('route coverage retains all old requirements and rejects uncontracted registration', () => {
  const inventory = publicOperationInventory(publicDocument, manifest);
  assertRouteCoverage(inventory.implemented, publicDocument, manifest);
  assert.throws(() => assertRouteCoverage(inventory.implemented.slice(1), publicDocument, manifest), /Missing implemented route/);
  assert.throws(() => assertRouteCoverage([...inventory.implemented, 'GET /api/v1/unknown'], publicDocument, manifest), /Uncontracted route/);
});

test('all public/internal fixtures and all six reused Job states validate', () => {
  for (const [schema, key] of [
    ['ControlScriptGenerationInput', 'input'], ['ControlScriptGenerationResult', 'result'],
    ['ControlScript', 'draft'], ['ControlScript', 'approved'], ['ControlScript', 'editFork'],
    ['ControlScriptState', 'emptyState'], ['ControlScriptState', 'readyState'], ['ControlScriptState', 'staleState'],
    ['GenerateControlScriptRequest', 'generate'], ['UpdateControlScriptRequest', 'update'],
    ['ConfirmControlScriptRequest', 'confirm'], ['JobAccepted', 'jobAccepted'],
  ]) assert.equal(check(schema, fixture[key]), true, schema);
  for (const job of fixture.jobs) assert.equal(check('Job', job), true, job.state);
});

test('public commands cannot override context, provenance, setup fields or readiness', () => {
  for (const field of ['profile', 'setup', 'angle', 'platform', 'context', 'provenance', 'status', 'version', 'controlledVariantsReady']) {
    assert.equal(check('GenerateControlScriptRequest', { [field]: 'override' }), false, field);
    assert.equal(check('UpdateControlScriptRequest', { ...fixture.update, [field]: 'override' }), false, field);
  }
  for (const field of ['language', 'durationSeconds', 'cta']) {
    assert.equal(check('UpdateControlScriptRequest', { ...fixture.update, [field]: fixture.draft.content[field] }), false);
  }
  assert.equal(check('ConfirmControlScriptRequest', {}), false);
  assert.equal(check('ConfirmControlScriptRequest', { expectedRevision: 0 }), false);
});

test('closed resources/results reject speculative performance, DB and provider leakage', () => {
  for (const field of ['ownerId', 'aiRunId', 'rawPrompt', 'providerResponse', 'predictedCTR', 'viralScore', 'winner', 'causalUplift']) {
    assert.equal(check('ControlScript', { ...fixture.draft, [field]: 42 }), false, field);
    assert.equal(check('ControlScriptGenerationResult', { ...fixture.result, [field]: 42 }), false, field);
  }
  assert.equal(check('ControlScriptGenerationResult', { ...fixture.result, id: 'persisted-script' }), false);
  assert.equal(check('ControlScriptGenerationResult', 'free-form-only'), false);
});

test('AI input requires approved Profile/Setup and selected Angle snapshots, not persistence rows', () => {
  for (const [key, status] of [['profile', 'draft'], ['setup', 'superseded'], ['angle', 'candidate']]) {
    const bad = clone(fixture.input); bad[key].status = status;
    assert.equal(check('ControlScriptGenerationInput', bad), false);
    const missing = clone(fixture.input); delete missing[key].confirmedAt;
    assert.equal(check('ControlScriptGenerationInput', missing), false);
  }
  assert.equal(check('ControlScriptGenerationInput', { ...fixture.input, schemaVersion: 'unknown' }), false);
  assert.equal(check('ControlScriptGenerationInput', { ...fixture.input, durationSeconds: 30 }), false);
});

test('scene boundaries reject unsupported roles, missing direction, invalid bounds and oversized arrays', () => {
  const scene = fixture.draft.content.scenes[0];
  for (const bad of [
    { ...scene, functionalRole: 'VIRAL' }, { ...scene, visualDirection: '' },
    { ...scene, startSeconds: -1 }, { ...scene, endSeconds: 301 },
    { ...scene, order: 20 }, { ...scene, evidence: [{ source: 'internet', field: '/claim', value: 'unsupported' }] },
  ]) assert.equal(check('ControlScriptScene', bad), false);
  assert.equal(check('ControlScriptContent', { ...fixture.draft.content, scenes: [] }), false);
  assert.equal(check('ControlScriptContent', { ...fixture.draft.content, scenes: Array(21).fill(scene) }), false);
});

test('decimal seconds remain shape-valid; millisecond precision is an application obligation', () => {
  for (const endSeconds of [1.001, 27.333]) {
    assert.equal(check('ControlScriptScene', { ...fixture.draft.content.scenes[0], endSeconds }), true);
  }
  // Deliberately not JSON-Schema-enforced; BE/AI semantic validation must reject sub-ms timing.
  assert.equal(check('ControlScriptScene', { ...fixture.draft.content.scenes[0], endSeconds: 1.0001 }), true);
});

test('confirmation timestamp/readiness structure is enforced without duplicating job states', () => {
  const missing = clone(fixture.approved); delete missing.confirmedAt;
  assert.equal(check('ControlScript', missing), false);
  assert.equal(check('ControlScript', { ...fixture.draft, confirmedAt: fixture.approved.confirmedAt }), false);
  assert.equal(check('ControlScript', { ...fixture.draft, status: 'generating' }), false);
  assert.equal(check('ControlScriptState', { ...fixture.emptyState, controlledVariantsReady: true }), false);
  assert.equal(check('ControlScriptState', { ...fixture.readyState, approvedScript: fixture.draft }), false);
  assert.equal(check('ControlScriptState', { ...fixture.emptyState, script: null }), false);
});

test('Job result extension retains old accepted values and explicitly records closed-client upgrade requirement', () => {
  const old = clone(foundation);
  old.$defs.ArtifactRef.properties.kind.enum = manifest.baseline.artifactRefKinds;
  const oldAjv = new Ajv2020({ strict: false }); addFormats(oldAjv);
  oldAjv.addSchema(old, 'https://recut.test/old');
  const validateOld = oldAjv.getSchema('https://recut.test/old#/$defs/ArtifactRef');
  for (const kind of manifest.baseline.artifactRefKinds) {
    const value = { kind, id: 'artifact-1', version: 1 };
    assert.equal(validateOld(value), true);
    assert.equal(check('ArtifactRef', value), true);
  }
  assert.equal(validateOld({ kind: 'CONTROL_SCRIPT', id: 'script-1', version: 1 }), false);
  assert.equal(check('ArtifactRef', { kind: 'CONTROL_SCRIPT', id: 'script-1', version: 1 }), true);
  assert.equal(check('ArtifactRef', { kind: 'UNREVIEWED', id: 'x', version: 1 }), false);
});

// Reference fixture oracle ONLY: executable examples of the frozen semantic requirements.
// It is not an application validator, provider or evidence that a runtime lifecycle is implemented.
function semanticFixtureErrors(content, input) {
  const errors = [], ids = new Set();
  const ms = value => Math.round(value * 1000);
  if (content.language !== input.setup.language) errors.push('language');
  if (content.durationSeconds !== input.setup.durationSeconds) errors.push('duration');
  if (content.cta !== (input.setup.cta ?? '')) errors.push('cta');
  if (content.cta && !content.scenes.some(s => s.isCTA
    && (s.voiceOver.includes(content.cta) || s.onScreenText.includes(content.cta)))) errors.push('cta-quote');
  if (!content.cta && content.scenes.some(s => s.isCTA || s.functionalRole === 'CTA')) errors.push('cta-absent');
  if (!content.scenes.some(s => s.productDirection.visible)) errors.push('product');
  content.scenes.forEach((scene, index) => {
    if (ids.has(scene.id)) errors.push('duplicate-id'); ids.add(scene.id);
    if (scene.order !== index) errors.push('order');
    if ([scene.startSeconds, scene.endSeconds].some(v => Math.abs(v * 1000 - ms(v)) > 0.000001)) errors.push('precision');
    if (ms(scene.startSeconds) >= ms(scene.endSeconds)) errors.push('interval');
    if (ms(scene.startSeconds) !== (index ? ms(content.scenes[index - 1].endSeconds) : 0)) errors.push('continuity');
    if (scene.functionalRole === 'CTA' && !scene.isCTA) errors.push('cta-role');
    for (const evidence of scene.evidence) {
      const source = { 'product-profile': input.profile, 'creative-setup': input.setup, 'creative-angle': input.angle }[evidence.source];
      const value = evidence.field.slice(1).split('/').map(t => t.replace(/~1/g, '/').replace(/~0/g, '~'))
        .reduce((v, token) => v && Object.hasOwn(v, token) ? v[token] : undefined, source);
      if (value === undefined || evidence.value !== (typeof value === 'string' ? value : JSON.stringify(value))) errors.push('evidence');
    }
  });
  if (ms(content.scenes.at(-1).endSeconds) !== input.setup.durationSeconds * 1000) errors.push('bounds');
  return errors;
}

test('reference fixtures demonstrate timing, ordering, duplicate-ID, evidence and setup consistency obligations', () => {
  assert.deepEqual(semanticFixtureErrors(fixture.result.content, fixture.input), []);
  const cases = [
    ['order', c => { c.scenes[0].order = 1; }],
    ['duplicate-id', c => { c.scenes[1].id = c.scenes[0].id; }],
    ['continuity', c => { c.scenes[1].startSeconds = 4; }],
    ['continuity', c => { c.scenes[1].startSeconds = 2; }],
    ['interval', c => { c.scenes[1].endSeconds = 2; }],
    ['bounds', c => { c.scenes[2].endSeconds = 14; }],
    ['precision', c => { c.scenes[0].endSeconds = 3.0001; }],
    ['language', c => { c.language = 'en'; }],
    ['cta', c => { c.cta = 'Ưu đãi chưa được xác nhận'; }],
    ['cta-quote', c => { c.scenes[2].voiceOver = ''; c.scenes[2].onScreenText = ''; }],
    ['product', c => { c.scenes.forEach(s => { s.productDirection.visible = false; }); }],
    ['cta-role', c => { c.scenes[2].isCTA = false; }],
    ['evidence', c => { c.scenes[0].evidence[0].value = 'Invented brand'; }],
  ];
  for (const [code, change] of cases) {
    const content = clone(fixture.result.content); change(content);
    assert(semanticFixtureErrors(content, fixture.input).includes(code), code);
  }
});

test('context tuple and original AI input digest are exact; edits retain generation provenance', () => {
  const c = fixture.draft.context;
  const tuple = ['control-script-v1', fixture.input.projectId, c.profileId, c.profileVersion,
    c.setupId, c.setupVersion, c.angleId, c.angleBatch, c.angleGenerationId];
  assert.equal(hash(tuple), c.contextDigest);
  assert.equal(hash(fixture.input), fixture.result.provenance.inputDigest);
  assert.notEqual(hash([...tuple.slice(0, -1), 'new-angle-generation']), c.contextDigest);
  assert.deepEqual(fixture.editFork.provenance, fixture.approved.provenance);
  assert.equal(fixture.editFork.parentScriptId, fixture.approved.id);
  assert.equal(fixture.editFork.userEdited, true);
  assert.equal(fixture.staleState.controlledVariantsReady, false);
  assert.equal(contractDigest({ b: 1, a: 2 }), contractDigest({ a: 2, b: 1 }));
});
