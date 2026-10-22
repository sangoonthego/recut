import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { contractDigest, validateControlScriptFreeze, validateSuccessorFreeze, publicOperationInventory, assertRouteCoverage } from '../../scripts/contracts.mjs';

function runIsolatedCli(options = {}) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const cacheRoot = resolve(root, 'node_modules/.cache');
  const tempDir = resolve(cacheRoot, `contracts-guard-${randomUUID()}`);
  try {
    mkdirSync(join(tempDir, 'scripts'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/openapi'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/schemas'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/frozen'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/generated'), { recursive: true });

    copyFileSync(join(root, 'scripts/contracts.mjs'), join(tempDir, 'scripts/contracts.mjs'));
    copyFileSync(join(root, 'contracts/openapi/public.json'), join(tempDir, 'contracts/openapi/public.json'));
    copyFileSync(join(root, 'contracts/openapi/internal-ai.json'), join(tempDir, 'contracts/openapi/internal-ai.json'));
    copyFileSync(join(root, 'contracts/schemas/foundation.json'), join(tempDir, 'contracts/schemas/foundation.json'));
    copyFileSync(join(root, 'contracts/frozen/control-script-v1.json'), join(tempDir, 'contracts/frozen/control-script-v1.json'));
    copyFileSync(join(root, 'contracts/frozen/auth-contract-v1.json'), join(tempDir, 'contracts/frozen/auth-contract-v1.json'));
    copyFileSync(join(root, 'contracts/frozen/auth-contract-v2.json'), join(tempDir, 'contracts/frozen/auth-contract-v2.json'));
    copyFileSync(join(root, 'contracts/generated/public.ts'), join(tempDir, 'contracts/generated/public.ts'));
    copyFileSync(join(root, 'contracts/generated/internal-ai.ts'), join(tempDir, 'contracts/generated/internal-ai.ts'));

    if (options.predecessorContent !== undefined) {
      const content = typeof options.predecessorContent === 'string'
        ? options.predecessorContent
        : JSON.stringify(options.predecessorContent, null, 2);
      writeFileSync(join(tempDir, 'contracts/frozen/control-script-v1.json'), content, 'utf8');
    }

    if (options.successorManifest !== undefined) {
      if (options.successorManifest === null) {
        rmSync(join(tempDir, 'contracts/frozen/auth-contract-v1.json'), { force: true });
      } else {
        const content = typeof options.successorManifest === 'string'
          ? options.successorManifest
          : JSON.stringify(options.successorManifest, null, 2);
        writeFileSync(join(tempDir, 'contracts/frozen/auth-contract-v1.json'), content, 'utf8');
      }
    }

    if (options.successorV2Manifest !== undefined) {
      if (options.successorV2Manifest === null) {
        rmSync(join(tempDir, 'contracts/frozen/auth-contract-v2.json'), { force: true });
      } else {
        const content = typeof options.successorV2Manifest === 'string'
          ? options.successorV2Manifest
          : JSON.stringify(options.successorV2Manifest, null, 2);
        writeFileSync(join(tempDir, 'contracts/frozen/auth-contract-v2.json'), content, 'utf8');
      }
    }

    if (options.foundation !== undefined) {
      const content = typeof options.foundation === 'string'
        ? options.foundation
        : JSON.stringify(options.foundation, null, 2);
      writeFileSync(join(tempDir, 'contracts/schemas/foundation.json'), content, 'utf8');
    }

    if (options.publicOpenapi !== undefined) {
      const content = typeof options.publicOpenapi === 'string'
        ? options.publicOpenapi
        : JSON.stringify(options.publicOpenapi, null, 2);
      writeFileSync(join(tempDir, 'contracts/openapi/public.json'), content, 'utf8');
    }

    const scriptPath = join(tempDir, 'scripts/contracts.mjs');
    const mode = options.mode || 'check';
    const result = spawnSync(process.execPath, [scriptPath, mode], {
      cwd: tempDir,
      encoding: 'utf8'
    });

    return {
      status: result.status,
      stdout: result.stdout || '',
      stderr: result.stderr || ''
    };
  } finally {
    assert.equal(resolve(tempDir, '..'), cacheRoot, 'Temporary CLI fixture must stay inside its cache root');
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function assertCliRejected(options, diagnostic) {
  for (const mode of ['check', 'validate']) {
    const result = runIsolatedCli({ ...options, mode });
    assert.equal(result.status, 1, `CLI ${mode} must exit 1, got ${result.status}. Stderr: ${result.stderr}`);
    assert.match(result.stderr, diagnostic);
    assert.doesNotMatch(result.stdout, new RegExp(`(?:public|internal-ai): ${mode} passed`));
  }
}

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

test('AUTH-CG-001: Real unchanged predecessor & active successor -> helper & CLI PASS (exit 0)', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const successorV2Manifest = read('contracts/frozen/auth-contract-v2.json');
  const predecessorRaw = readFileSync(new URL('../../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8');
  const v1Raw = readFileSync(new URL('../../contracts/frozen/auth-contract-v1.json', import.meta.url), 'utf8');

  assert.doesNotThrow(() => validateSuccessorFreeze(manifest, successorManifest, predecessorRaw));
  assert.doesNotThrow(() => validateSuccessorFreeze(successorManifest, successorV2Manifest, v1Raw));

  const reviewSuccessor = clone(successorManifest);
  reviewSuccessor.status = 'REVIEW';
  assert.doesNotThrow(() => validateSuccessorFreeze(manifest, reviewSuccessor, predecessorRaw));

  const reviewV2 = clone(successorV2Manifest);
  reviewV2.status = 'REVIEW';
  assert.doesNotThrow(() => validateSuccessorFreeze(successorManifest, reviewV2, v1Raw));

  const checkRes = runIsolatedCli({ mode: 'check' });
  assert.equal(checkRes.status, 0, `CLI check must exit 0, got ${checkRes.status}. Stderr: ${checkRes.stderr}`);
  assert.match(checkRes.stdout, /public: check passed/);

  const validateRes = runIsolatedCli({ mode: 'validate' });
  assert.equal(validateRes.status, 0, `CLI validate must exit 0, got ${validateRes.status}. Stderr: ${validateRes.stderr}`);
  assert.match(validateRes.stdout, /public: validate passed/);
});

test('AUTH-CG-002: Predecessor differs only in CRLF/LF line endings -> PASS (exit 0)', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const predecessorRaw = readFileSync(new URL('../../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8');
  const lfContent = predecessorRaw.replace(/\r\n/g, '\n');
  const crlfContent = lfContent.replace(/\n/g, '\r\n');

  assert.doesNotThrow(() => validateSuccessorFreeze(manifest, successorManifest, lfContent));
  assert.doesNotThrow(() => validateSuccessorFreeze(manifest, successorManifest, crlfContent));

  const lfRes = runIsolatedCli({ predecessorContent: lfContent, mode: 'check' });
  assert.equal(lfRes.status, 0, `LF predecessor must exit 0, got ${lfRes.status}. Stderr: ${lfRes.stderr}`);

  const crlfRes = runIsolatedCli({ predecessorContent: crlfContent, mode: 'check' });
  assert.equal(crlfRes.status, 0, `CRLF predecessor must exit 0, got ${crlfRes.status}. Stderr: ${crlfRes.stderr}`);
  for (const content of [lfContent, crlfContent]) {
    const result = runIsolatedCli({ predecessorContent: content, mode: 'validate' });
    assert.equal(result.status, 0, `CLI validate must accept equivalent EOL, got ${result.status}. Stderr: ${result.stderr}`);
  }
});

test('AUTH-CG-003: Successor copy with wrong predecessor taskId -> throws error & CLI exits 1', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const badSuccessorTask = clone(successorManifest);
  badSuccessorTask.predecessor.taskId = 'WRONG-TASK';

  assert.throws(() => validateSuccessorFreeze(manifest, badSuccessorTask), /taskId mismatch/i);

  assertCliRejected({ successorManifest: badSuccessorTask }, /Predecessor taskId mismatch/i);
});

test('AUTH-CG-004: Successor copy with wrong schemaVersion, baselineSecurity, manifestPath, or status -> throws & CLI exits 1', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const predecessorRaw = readFileSync(new URL('../../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8');

  // Subcase A: Wrong predecessor schemaVersion
  const badSchema = clone(successorManifest);
  badSchema.predecessor.schemaVersion = 'wrong-schema-v2';
  assert.throws(() => validateSuccessorFreeze(manifest, badSchema), /schemaVersion mismatch/i);
  assertCliRejected({ successorManifest: badSchema }, /schemaVersion mismatch/i);

  // Subcase B: Wrong predecessor baselineSecurity
  const badSec = clone(successorManifest);
  badSec.predecessor.baselineSecurity = '0000000000000000000000000000000000000000000000000000000000000000';
  assert.throws(() => validateSuccessorFreeze(manifest, badSec), /baselineSecurity mismatch/i);
  assertCliRejected({ successorManifest: badSec }, /baselineSecurity mismatch/i);

  // Subcase C: Wrong or missing predecessor manifestPath
  const badPath = clone(successorManifest);
  badPath.predecessor.manifestPath = '';
  assert.throws(() => validateSuccessorFreeze(manifest, badPath), /manifestPath/i);
  assertCliRejected({ successorManifest: badPath }, /manifestPath mismatch/i);

  // A nonempty path to a different file must not be accepted as predecessor provenance.
  const wrongPath = clone(successorManifest);
  wrongPath.predecessor.manifestPath = 'contracts/frozen/wrong.json';
  assert.throws(() => validateSuccessorFreeze(manifest, wrongPath, predecessorRaw), /manifestPath/i);
  assertCliRejected({ successorManifest: wrongPath }, /manifestPath mismatch/i);

  // Subcase D: Invalid successor status (e.g. DRAFT instead of REVIEW or FROZEN)
  const badStatus = clone(successorManifest);
  badStatus.status = 'DRAFT';
  assert.throws(() => validateSuccessorFreeze(manifest, badStatus), /Invalid successor freeze manifest/i);
  assertCliRejected({ successorManifest: badStatus }, /Invalid successor freeze manifest/i);

  // Subcase E: Predecessor status not FROZEN
  const badPredStatus = clone(manifest);
  badPredStatus.status = 'REVIEW';
  assert.throws(() => validateSuccessorFreeze(badPredStatus, successorManifest), /Predecessor manifest must be FROZEN/i);
  assertCliRejected({ predecessorContent: badPredStatus }, /Predecessor manifest must be FROZEN/i);
});

test('AUTH-CG-005: Successor copy with forged 64-hex predecessor.sha256 -> throws & CLI exits 1', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const predecessorRaw = readFileSync(new URL('../../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8');

  const badSha = clone(successorManifest);
  badSha.predecessor.sha256 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  assert.throws(() => validateSuccessorFreeze(manifest, badSha, predecessorRaw), /sha256 mismatch/i);

  assertCliRejected({ successorManifest: badSha }, /Predecessor sha256 mismatch/i);
});

test('AUTH-CG-006: Predecessor content changed, successor sha256 unchanged -> throws & CLI exits 1', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const predecessorRaw = readFileSync(new URL('../../contracts/frozen/control-script-v1.json', import.meta.url), 'utf8');

  const tamperedPredecessor = JSON.parse(predecessorRaw);
  tamperedPredecessor.authority += ' tampered';
  const tamperedPredecessorRaw = JSON.stringify(tamperedPredecessor, null, 2);

  assert.throws(() => validateSuccessorFreeze(manifest, successorManifest, tamperedPredecessorRaw), /sha256 mismatch/i);

  assertCliRejected({ predecessorContent: tamperedPredecessorRaw }, /Predecessor sha256 mismatch/i);
});

test('AUTH-CG-007: Active FROZEN successor absent or malformed JSON -> CLI exits 1', () => {
  // Subcase A: Active successor file missing (ENOENT)
  const missingRes = runIsolatedCli({ successorManifest: null, mode: 'check' });
  assert.equal(missingRes.status, 1, `CLI must exit 1 when active successor file is missing, got ${missingRes.status}`);
  assert.match(missingRes.stderr, /ENOENT/);
  assert.doesNotMatch(missingRes.stdout, /public: check passed/);

  const missingValRes = runIsolatedCli({ successorManifest: null, mode: 'validate' });
  assert.equal(missingValRes.status, 1, `CLI validate must exit 1 when active successor file is missing, got ${missingValRes.status}`);
  assert.match(missingValRes.stderr, /ENOENT/);

  // Subcase B: Active successor file has malformed JSON (SyntaxError)
  const malformedRes = runIsolatedCli({ successorManifest: '{ malformed json: true', mode: 'check' });
  assert.equal(malformedRes.status, 1, `CLI must exit 1 when active successor has malformed JSON, got ${malformedRes.status}`);
  assert.match(malformedRes.stderr, /Contract verification failed:/);
  assert.doesNotMatch(malformedRes.stdout, /public: check passed/);
  const malformedValRes = runIsolatedCli({ successorManifest: '{ malformed json: true', mode: 'validate' });
  assert.equal(malformedValRes.status, 1, `CLI validate must exit 1 when active successor has malformed JSON, got ${malformedValRes.status}`);
  assert.match(malformedValRes.stderr, /Contract verification failed:/);
});

test('AUTH-CG-008: Validator throws generic Error from successor validation -> CLI exits 1 (not swallowed)', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');

  const brokenSuccessor = clone(successorManifest);
  brokenSuccessor.taskId = 'GENERIC-ERROR-TASK-ID';
  assert.throws(() => validateSuccessorFreeze(manifest, brokenSuccessor), /Invalid successor freeze manifest/i);

  const checkRes = runIsolatedCli({ successorManifest: brokenSuccessor, mode: 'check' });
  assert.equal(checkRes.status, 1, `CLI must exit 1 when successor validation throws generic Error, got ${checkRes.status}`);
  assert.match(checkRes.stderr, /Invalid successor freeze manifest/i);
  assert.doesNotMatch(checkRes.stdout, /public: check passed/);

  const validateRes = runIsolatedCli({ successorManifest: brokenSuccessor, mode: 'validate' });
  assert.equal(validateRes.status, 1, `CLI validate must exit 1 when generic Error thrown, got ${validateRes.status}`);
  assert.match(validateRes.stderr, /Invalid successor freeze manifest/i);
  assert.doesNotMatch(validateRes.stdout, /public: validate passed/);
});

test('AUTH-CG-009: Unauthorized alteration to historical Control Script operation/component -> CLI exits 1', () => {
  const badFoundation = clone(foundation);
  badFoundation.$defs.CreativeAngleState.properties.controlScriptReady.type = 'string';
  assert.throws(
    () => validateControlScriptFreeze(badFoundation, publicDocument, internalDocument, manifest),
    /Frozen\/baseline definition drift/i
  );
  assertCliRejected({ foundation: badFoundation }, /Frozen\/baseline definition drift/i);

  const badPublic = clone(publicDocument);
  badPublic.paths['/api/v1/projects'].post.operationId = 'renamed-operation';
  assert.throws(
    () => validateControlScriptFreeze(foundation, badPublic, internalDocument, manifest),
    /Frozen\/baseline operation drift/i
  );
  assertCliRejected({ publicOpenapi: badPublic }, /Frozen\/baseline operation drift/i);

  const badArtifactRef = clone(foundation);
  badArtifactRef.$defs.ArtifactRef.properties.version.minimum = 2;
  assert.throws(
    () => validateControlScriptFreeze(badArtifactRef, publicDocument, internalDocument, manifest),
    /Frozen\/baseline definition drift: ArtifactRef/i
  );
  assertCliRejected({ foundation: badArtifactRef }, /Frozen\/baseline definition drift: ArtifactRef/i);

  const badPublicSecurity = clone(publicDocument);
  badPublicSecurity.components.securitySchemes.bearerAuth.description = 'Unreviewed security baseline';
  assert.throws(
    () => validateControlScriptFreeze(foundation, badPublicSecurity, internalDocument, manifest),
    /Existing auth contract drift/i
  );
  assertCliRejected({ publicOpenapi: badPublicSecurity }, /Existing auth contract drift/i);
});

test('AUTH-CG-010: Successor security specification or error enum modified without valid revision -> throws & CLI exits 1', () => {
  const successorManifest = read('contracts/frozen/auth-contract-v1.json');
  const successorV2Manifest = read('contracts/frozen/auth-contract-v2.json');

  const badSec = clone(successorManifest);
  badSec.securitySpecification.securitySchemes.bearerAuth.scheme = 'basic';
  assert.throws(() => validateSuccessorFreeze(manifest, badSec), /Invalid successor security specification/i);
  assertCliRejected({ successorManifest: badSec }, /Invalid successor security specification/i);

  const badErr = clone(successorManifest);
  badErr.httpErrors['401'].code = 'FORBIDDEN';
  assert.throws(() => validateSuccessorFreeze(manifest, badErr), /Invalid successor httpErrors specification/i);
  assertCliRejected({ successorManifest: badErr }, /Invalid successor httpErrors specification/i);

  const badErr503 = clone(successorV2Manifest);
  badErr503.httpErrors['503'].code = 'INTERNAL_ERROR';
  assert.throws(() => validateSuccessorFreeze(successorManifest, badErr503), /Invalid successor httpErrors specification/i);
  assertCliRejected({ successorV2Manifest: badErr503 }, /Invalid successor httpErrors specification/i);

  const badConstraint = clone(successorV2Manifest);
  badConstraint.securitySpecification.constraints.maxTokenAge = 7200;
  assert.throws(() => validateSuccessorFreeze(successorManifest, badConstraint), /Invalid successor securitySpecification constraints/i);
  assertCliRejected({ successorV2Manifest: badConstraint }, /Invalid successor securitySpecification constraints/i);

  const badEnvironment = clone(successorManifest);
  badEnvironment.environmentVariables.AUTH_MODE.enum = ['dev'];
  const badBearerType = clone(successorManifest);
  badBearerType.securitySpecification.securitySchemes.bearerAuth.type = 'apiKey';
  const badErrorDescription = clone(successorManifest);
  badErrorDescription.httpErrors['401'].description = 'Unreviewed error meaning';
  const extraEnvironment = clone(successorManifest);
  extraEnvironment.environmentVariables.NEW_UNREVIEWED = { type: 'string' };
  for (const changed of [badEnvironment, badBearerType, badErrorDescription, extraEnvironment]) {
    assert.throws(() => validateSuccessorFreeze(manifest, changed), /Unreviewed successor freeze manifest drift/i);
    assertCliRejected({ successorManifest: changed }, /Unreviewed successor freeze manifest drift/i);
  }
});

test('AUTH-CG-011: Reverting publicDocument security to baseline fails when v2 is active (downgrade probe) -> throws & CLI exits 1', () => {
  const baselinePublic = clone(publicDocument);
  baselinePublic.components.securitySchemes.bearerAuth.description =
    'Local RECut development token in this implementation; not production identity.';
  assert.throws(
    () => validateControlScriptFreeze(foundation, baselinePublic, internalDocument, manifest),
    /Existing auth contract drift: Active security downgrade rejected/i
  );
  assertCliRejected({ publicOpenapi: baselinePublic }, /Active security downgrade rejected/i);

  const emptySecPublic = clone(publicDocument);
  emptySecPublic.security = [];
  assert.throws(
    () => validateControlScriptFreeze(foundation, emptySecPublic, internalDocument, manifest),
    /Existing auth contract drift/i
  );
  assertCliRejected({ publicOpenapi: emptySecPublic }, /Existing auth contract drift/i);
});
