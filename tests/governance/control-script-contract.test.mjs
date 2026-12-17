import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, copyFileSync, writeFileSync, rmSync, mkdtempSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { contractDigest, validateControlScriptFreeze, validateSuccessorFreeze, publicOperationInventory, assertRouteCoverage } from '../../scripts/contracts.mjs';
import * as contractTools from '../../scripts/contracts.mjs';

function runIsolatedCli(options = {}) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  // Expand Windows 8.3 aliases so Ajv resolves the same file URLs as Node.
  const cacheRoot = realpathSync.native(tmpdir());
  const tempDir = mkdtempSync(join(cacheRoot, 'recut-contract-guard-'));
  try {
    mkdirSync(join(tempDir, 'scripts'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/openapi'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/schemas'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/frozen'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/generated'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/fixtures'), { recursive: true });
    mkdirSync(join(tempDir, 'contracts/candidates'), { recursive: true });
    for (const file of [
      'candidates/design-generation-v1-r1.json', 'fixtures/design-generation-v1.json',
      'schemas/design-generation-v1.json', 'schemas/design-generation-ai-v1.json',
      'schemas/design-generation-worker-v1.json', 'openapi/design-generation-ai-v1.json',
      'openapi/design-generation-worker-v1.json', 'generated/internal-ai-design-generation-ai-v1.ts',
      'generated/internal-ai-design-generation-worker-v1.ts',
    ]) copyFileSync(join(root, 'contracts', file), join(tempDir, 'contracts', file));
    copyFileSync(join(root, 'contracts/fixtures/control-script-v1.json'), join(tempDir, 'contracts/fixtures/control-script-v1.json'));
    copyFileSync(join(root, 'contracts/frozen/control-script-cancellation-v1.1.json'), join(tempDir, 'contracts/frozen/control-script-cancellation-v1.1.json'));
    copyFileSync(join(root, 'contracts/frozen/control-script-mvp-v1.2.json'), join(tempDir, 'contracts/frozen/control-script-mvp-v1.2.json'));
    copyFileSync(join(root, 'contracts/frozen/project-list-v1.json'), join(tempDir, 'contracts/frozen/project-list-v1.json'));
    copyFileSync(join(root, 'contracts/frozen/admin-contract-v1.json'), join(tempDir, 'contracts/frozen/admin-contract-v1.json'));
    copyFileSync(join(root, 'contracts/schemas/admin.json'), join(tempDir, 'contracts/schemas/admin.json'));

    // The isolated verifier copy changes only dependency locations; its guard/generator stays exact.
    const verifier = readFileSync(join(root, 'scripts/contracts.mjs'), 'utf8')
      .replace(/from '([^'.][^']*)'/g, (_, specifier) => "from '" + import.meta.resolve(specifier) + "'");
    writeFileSync(join(tempDir, 'scripts/contracts.mjs'), verifier);
    copyFileSync(join(root, 'contracts/openapi/public.json'), join(tempDir, 'contracts/openapi/public.json'));
    copyFileSync(join(root, 'contracts/openapi/internal-ai.json'), join(tempDir, 'contracts/openapi/internal-ai.json'));
    copyFileSync(join(root, 'contracts/schemas/foundation.json'), join(tempDir, 'contracts/schemas/foundation.json'));
    copyFileSync(join(root, 'contracts/schemas/generation-context-v1.json'), join(tempDir, 'contracts/schemas/generation-context-v1.json'));
    copyFileSync(join(root, 'contracts/schemas/product-media-v1.json'), join(tempDir, 'contracts/schemas/product-media-v1.json'));
    copyFileSync(join(root, 'contracts/schemas/generation-context-export-v1.json'), join(tempDir, 'contracts/schemas/generation-context-export-v1.json'));
    copyFileSync(join(root, 'contracts/schemas/ai-provider-keys-v1.json'), join(tempDir, 'contracts/schemas/ai-provider-keys-v1.json'));
    copyFileSync(join(root, 'contracts/schemas/ai-connections-v1.json'), join(tempDir, 'contracts/schemas/ai-connections-v1.json'));
    copyFileSync(join(root, 'contracts/delivery-registry.json'), join(tempDir, 'contracts/delivery-registry.json'));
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

    for (const [option, relative] of [
      ['cancellationManifest', 'contracts/frozen/control-script-cancellation-v1.1.json'],
      ['mvpManifest', 'contracts/frozen/control-script-mvp-v1.2.json'],
      ['adminManifest', 'contracts/frozen/admin-contract-v1.json'],
      ['adminSchema', 'contracts/schemas/admin.json'],
      ['deliveryRegistry', 'contracts/delivery-registry.json'],
      ['fixtureContent', 'contracts/fixtures/control-script-v1.json'],
      ['publicGeneratedContent', 'contracts/generated/public.ts'],
      ['internalGeneratedContent', 'contracts/generated/internal-ai.ts'],
    ]) {
      if (options[option] === undefined) continue;
      if (options[option] === null) rmSync(join(tempDir, relative));
      else writeFileSync(join(tempDir, relative), typeof options[option] === 'string'
        ? options[option] : JSON.stringify(options[option], null, 2));
    }
    const beforeGenerated = Object.fromEntries(['public', 'internal-ai'].map(name => [
      name, readFileSync(join(tempDir, 'contracts/generated/' + name + '.ts'), 'utf8'),
    ]));
    const scriptPath = join(tempDir, 'scripts/contracts.mjs');
    const mode = options.mode || 'check';
    const result = spawnSync(process.execPath, [scriptPath, mode], {
      cwd: tempDir,
      encoding: 'utf8'
    });

    return {
      status: result.status,
      stdout: result.stdout || '',
      stderr: result.stderr || '',
      beforeGenerated,
      afterGenerated: options.captureGenerated ? Object.fromEntries(['public', 'internal-ai'].map(name => [
        name, readFileSync(join(tempDir, 'contracts/generated/' + name + '.ts'), 'utf8'),
      ])) : undefined
    };
  } finally {
    assert.equal(resolve(realpathSync.native(tempDir), '..'), cacheRoot, 'Temporary CLI fixture must stay inside its OS temporary root');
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

test('lean contract CLI accepts registered additive foundation definitions and rejects frozen drift', () => {
  const foundation = read('contracts/schemas/foundation.json');
  const registry = read('contracts/delivery-registry.json');
  const definition = { type: 'object', additionalProperties: false, properties: { id: { type: 'string' } }, required: ['id'] };
  foundation.$defs.LeanFixture = definition;
  const entry = { taskId: 'GOV-LEAN-FIXTURE-01', status: 'planned', operations: [],
    definitions: { LeanFixture: contractDigest(definition) }, components: { public: {}, internal: {} } };
  const deliveryRegistry = { entries: [...registry.entries, entry] };
  const positive = runIsolatedCli({ foundation, deliveryRegistry, mode: 'check' });
  assert.equal(positive.status, 0, positive.stderr);
  const unregistered = runIsolatedCli({ foundation, mode: 'validate' });
  assert.notEqual(unregistered.status, 0);
  assert.match(unregistered.stderr, /Frozen inventory drift: foundation definitions/);
  const breaking = clone(foundation);
  breaking.$defs.ArtifactRef.properties.kind.enum.push('UNREVIEWED_KIND');
  const broken = runIsolatedCli({ foundation: breaking, deliveryRegistry, mode: 'validate' });
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /(?:source drift|definition drift).*foundation|definition drift: ArtifactRef/i);
  const rootDrift = runIsolatedCli({ foundation: { ...foundation, title: 'Unreviewed root change' }, deliveryRegistry, mode: 'validate' });
  assert.notEqual(rootDrift.status, 0);
  assert.match(rootDrift.stderr, /source drift.*foundation/i);
});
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

const reviewedConfirmEntries = [
  {
    "method": "POST",
    "path": "/api/v1/product-profiles/{profileId}/confirm",
    "operationId": "confirmProductProfile",
    "predecessorDigest": "4d3897cf87a1e009d17a00bb74b183ce57ec287cb0b661c88218cabb724eabb7",
    "candidateDigest": "392d7c162545a209012251a7eecb1cfaf1695fa3f9ae44e69ab014dbd22bb23d"
  },
  {
    "method": "POST",
    "path": "/api/v1/creative-setups/{setupId}/confirm",
    "operationId": "confirmCreativeSetup",
    "predecessorDigest": "29559b4d9aadc6e18189ca6387dfccd12b803602a3131ef09b57e10723833cc3",
    "candidateDigest": "b2d3a7c974deefbbad1ac15b580323899b5016b6b596912d56a6473b8cb11597"
  },
  {
    "method": "POST",
    "path": "/api/v1/creative-angles/{angleId}/confirm",
    "operationId": "confirmCreativeAngle",
    "predecessorDigest": "2afb5c129b4c2a54b0e4d4f684e10b62133dfd074cfdfbc550446f82aaaa99eb",
    "candidateDigest": "cbf66c0cac9685115cef6a14c5096778056c6a516611aa0cabb3af6318d921f9"
  }
];
const reviewedConsentSchemas = {
  "ControlScriptCancellationConsent": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "jobId": {
        "$ref": "../schemas/foundation.json#/$defs/Id"
      },
      "expectedAttempt": {
        "type": "integer",
        "minimum": 0
      },
      "expectedContextDigest": {
        "type": "string",
        "pattern": "^[a-f0-9]{64}$",
        "description": "SHA-256 of the exact context identity tuple defined in control-script-contract.md."
      }
    },
    "required": [
      "jobId",
      "expectedAttempt",
      "expectedContextDigest"
    ]
  },
  "ConfirmWithControlScriptCancellationRequest": {
    "type": "object",
    "additionalProperties": false,
    "properties": {
      "controlScriptCancellationConsent": {
        "$ref": "#/components/schemas/ControlScriptCancellationConsent"
      }
    }
  }
};
const reviewedConsentHeader = {
  "name": "Idempotency-Key",
  "in": "header",
  "required": false,
  "description": "Required and validated against the existing 1-128 ASCII key convention only when controlScriptCancellationConsent is present. Header alone is not consent; legacy no-consent handling does not gain a new key requirement.",
  "schema": {
    "type": "string"
  },
  "x-recut-required-when": "requestBody.controlScriptCancellationConsent is present",
  "x-recut-conditional-pattern": "^[a-zA-Z0-9_-]{1,128}$"
};
const reviewedConsentBody = {
  "required": false,
  "description": "Optional closed consent envelope; absent body or {} preserves the existing no-consent path. All nested consent fields are mandatory when that object is present.",
  "content": {
    "application/json": {
      "schema": {
        "$ref": "#/components/schemas/ConfirmWithControlScriptCancellationRequest"
      }
    }
  }
};
const reviewedConsentErrors = {
  "400": {
    "description": "Existing parser errors or missing/invalid conditional Idempotency-Key",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "../schemas/foundation.json#/$defs/Error"
        }
      }
    },
    "x-recut-additional-error-codes": [
      "IDEMPOTENCY_KEY_REQUIRED"
    ]
  },
  "409": {
    "description": "Existing operation conflicts plus consent and command-replay conflicts",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "../schemas/foundation.json#/$defs/Error"
        }
      }
    },
    "x-recut-additional-error-codes": [
      "SCRIPT_CANCELLATION_CONSENT_REQUIRED",
      "SCRIPT_CANCELLATION_CONSENT_STALE",
      "IDEMPOTENCY_CONFLICT",
      "IDEMPOTENCY_KEY_EXPIRED"
    ]
  },
  "422": {
    "description": "Invalid closed consent body or field value",
    "content": {
      "application/json": {
        "schema": {
          "$ref": "../schemas/foundation.json#/$defs/Error"
        }
      }
    },
    "x-recut-additional-error-codes": [
      "VALIDATION_ERROR"
    ]
  }
};

// Reviewed wire oracle uses fixed digests; no ignored evidence or business implementation dependency.
function reviewedConsentWire(source = publicDocument) {
  const document = clone(source);
  Object.assign(document.components.schemas, clone(reviewedConsentSchemas));
  for (const entry of reviewedConfirmEntries) {
    const operation = document.paths[entry.path].post;
    operation.parameters = [...operation.parameters.filter(p => p.name !== 'Idempotency-Key'), clone(reviewedConsentHeader)];
    operation.requestBody = clone(reviewedConsentBody);
    Object.assign(operation.responses, clone(reviewedConsentErrors));
    assert.equal(contractDigest(operation), entry.candidateDigest, entry.path + ' reviewed oracle');
  }
  return document;
}

test('CS-CG-001: the exact reviewed v1.1 confirmation wire is the v1.2 predecessor, no longer the current head', () => {
  const document = reviewedConsentWire();
  assert.throws(() => validateControlScriptFreeze(foundation, document, internalDocument, manifest), /operation drift/);
  for (const entry of reviewedConfirmEntries) assert.equal(mvpEntry('POST', entry.path).predecessorDigest, entry.candidateDigest);
  for (const entry of reviewedConfirmEntries) {
    const bad = clone(document);
    bad.paths[entry.path].post.requestBody.required = true;
    assert.throws(() => validateControlScriptFreeze(foundation, bad, internalDocument, manifest), /operation drift/);
  }
});

test('CS-CG-002: missing, malformed, REVIEW, unknown or forged cancellation registration fails closed', () => {
  const active = read('contracts/frozen/control-script-cancellation-v1.1.json');
  for (const value of [null, '{broken', {...active, status:'REVIEW'}, {...active, taskId:'UNREGISTERED'},
    {...active, authority:'forged approval'}]) {
    assertCliRejected({cancellationManifest:value}, /cancellation|ENOENT|JSON/i);
  }
  assert.throws(() => validateControlScriptFreeze(foundation, reviewedConsentWire(), internalDocument, manifest,
    read('contracts/frozen/auth-contract-v2.json'), null), /cancellation/i);
});

test('CS-CG-003: cancellation grants no extra component, definition, operation or internal-IO allowance', () => {
  const document = clone(publicDocument);
  assert.doesNotThrow(() => validateControlScriptFreeze(foundation, document, internalDocument, manifest));
  for (const change of [
    d => {d.components.schemas.ControlScriptCancellationConsent.additionalProperties=true;},
    d => {d.components.schemas.Unreviewed={type:'string'};},
    d => {d.paths['/api/v1/unreviewed']={get:{operationId:'unreviewed',responses:{}}};},
    d => {d.paths['/api/v1/jobs/{jobId}/cancel'].post.operationId='cancelRunning';},
  ]) {
    const bad=clone(document);change(bad);
    assert.throws(() => validateControlScriptFreeze(foundation,bad,internalDocument,manifest), /drift|inventory/);
  }
  for (const name of ['Id','Job','Error','ArtifactRef','ControlScriptGenerationInput']) {
    const bad=clone(foundation);bad.$defs[name].description='unreviewed';
    assert.throws(() => validateControlScriptFreeze(bad,document,internalDocument,manifest), /definition drift/);
  }
  const badAi=clone(internalDocument);badAi.components.schemas.Unreviewed={type:'string'};
  assert.throws(() => validateControlScriptFreeze(foundation,document,badAi,manifest), /inventory/);
});

test('CS-CG-004: activated confirmation cannot silently revert to predecessor wire', () => {
  const document=reviewedConsentWire();
  for(const entry of reviewedConfirmEntries){
    const bad=clone(document),operation=bad.paths[entry.path].post;
    delete operation.requestBody;
    operation.parameters=operation.parameters.filter(p=>p.name!=='Idempotency-Key');
    for(const code of ['400','409','422'])delete operation.responses[code];
    assert.equal(contractDigest(operation),entry.predecessorDigest);
    assert.throws(()=>validateControlScriptFreeze(foundation,bad,internalDocument,manifest),/operation drift/);
  }
});

test('CS-CG-005: closed optional consent validates identity, attempt and digest; header condition is explicit', () => {
  const document=reviewedConsentWire(),validator=new Ajv2020({allErrors:true,strict:false});addFormats(validator);
  validator.addSchema(foundation,'https://recut.test/contracts/schemas/foundation.json');
  validator.addSchema(document,'https://recut.test/contracts/openapi/public.json');
  const valid=validator.getSchema('https://recut.test/contracts/openapi/public.json#/components/schemas/ConfirmWithControlScriptCancellationRequest');
  const consent={jobId:'00000000-0000-4000-8000-000000000001',expectedAttempt:0,expectedContextDigest:'a'.repeat(64)};
  assert.equal(valid({}),true);
  assert.equal(valid({controlScriptCancellationConsent:consent}),true);
  const invalid=[null,[],{unknown:true},{controlScriptCancellationConsent:null},
    {controlScriptCancellationConsent:{...consent,jobId:''}},
    {controlScriptCancellationConsent:{...consent,expectedAttempt:-1}},
    {controlScriptCancellationConsent:{...consent,expectedAttempt:0.5}},
    {controlScriptCancellationConsent:{...consent,expectedContextDigest:'bad'}},
    {controlScriptCancellationConsent:{...consent,extra:true}},
    ...Object.keys(consent).map(k=>({controlScriptCancellationConsent:Object.fromEntries(Object.entries(consent).filter(([p])=>p!==k))}))];
  for(const body of invalid)assert.equal(valid(body),false,JSON.stringify(body));
  for(const entry of reviewedConfirmEntries){
    const op=document.paths[entry.path].post,h=op.parameters.find(p=>p.name==='Idempotency-Key');
    assert.equal(op.requestBody.required,false);assert.equal(h.required,false);
    assert.equal(h['x-recut-conditional-pattern'],'^[a-zA-Z0-9_-]{1,128}$');
    assert.match(h['x-recut-required-when'],/controlScriptCancellationConsent/);
    assert.deepEqual(op.responses['200'],publicDocument.paths[entry.path].post.responses['200']);
    assert.deepEqual(op.responses.default,publicDocument.paths[entry.path].post.responses.default);
  }
});

test('CS-CG-006: generate preserves normalized-equal internal output bytes including CRLF', () => {
  const crlf=readFileSync(new URL('../../contracts/generated/internal-ai.ts',import.meta.url),'utf8')
    .replaceAll('\r\n','\n').replaceAll('\n','\r\n');
  const result=runIsolatedCli({mode:'generate',internalGeneratedContent:crlf,captureGenerated:true});
  assert.equal(result.status,0,result.stderr);
  assert.equal(createHash('sha256').update(result.afterGenerated['internal-ai']).digest('hex'),
    createHash('sha256').update(crlf).digest('hex'), 'Unchanged generated bytes must be preserved');
});

test('CS-CG-007: generate repairs changed public output and includes activated consent types', () => {
  const result=runIsolatedCli({mode:'generate',publicGeneratedContent:'// substantively stale',captureGenerated:true});
  assert.equal(result.status,0,result.stderr);
  assert.notEqual(result.afterGenerated.public,result.beforeGenerated.public);
  assert.match(result.afterGenerated.public,/ConfirmWithControlScriptCancellationRequest/);
});

test('CS-CG-008: check continues rejecting substantive generated type drift', () => {
  const result=runIsolatedCli({publicGeneratedContent:'// substantively stale'});
  assert.equal(result.status,1);assert.match(result.stderr,/public types are stale/);
});

test('CS-CG-009: unchanged fixture bytes are part of activation provenance', () => {
  assertCliRejected({fixtureContent:{...fixture,unreviewed:true}},/cancellation.*source|source.*drift/i);
});

// CS-MVP-M1 forward successor v1.2 (CS-CONTRACT-CANCEL-02, approved 2026-10-25).
const mvpManifest = read('contracts/frozen/control-script-mvp-v1.2.json');
const cancellationManifest = read('contracts/frozen/control-script-cancellation-v1.1.json');
function mvpEntry(method, path) {
  return mvpManifest.activation.changedPublicOperations.find(entry => entry.method === method && entry.path === path);
}
const mvpOperation = (document, entry) => document.paths[entry.path][entry.method.toLowerCase()];
const confirmPaths = ['/api/v1/product-profiles/{profileId}/confirm', '/api/v1/creative-setups/{setupId}/confirm',
  '/api/v1/creative-angles/{angleId}/confirm'];

test('CS-MVP-CG-001: canonical wire is exactly the five-operation v1.2 head with an unbroken predecessor chain', () => {
  assert.equal(mvpManifest.status, 'FROZEN');
  assert.equal(mvpManifest.predecessor.digest, contractDigest(cancellationManifest));
  assert.deepEqual(mvpManifest.activation.changedPublicOperations.map(e => e.operationId).sort(),
    ['confirmCreativeAngle', 'confirmCreativeSetup', 'confirmProductProfile', 'generateCreativeAngles', 'saveControlScript']);
  assert.deepEqual(mvpManifest.activation.addedPublicComponents, {});
  const prior = [...manifest.baseline.publicOperations, ...manifest.publicOperations];
  for (const entry of mvpManifest.activation.changedPublicOperations) {
    const v11 = cancellationManifest.activation.changedPublicOperations.find(e => e.path === entry.path && e.method === entry.method);
    const v1 = prior.find(e => e.path === entry.path && e.method === entry.method);
    assert.equal(entry.predecessorDigest, v11 ? v11.candidateDigest : v1.digest, entry.path);
    assert.equal(contractDigest(mvpOperation(publicDocument, entry)), entry.candidateDigest, entry.path);
  }
  assert.doesNotThrow(() => validateControlScriptFreeze(foundation, publicDocument, internalDocument, manifest));
  assert.equal(runIsolatedCli().status, 0);
});

test('CS-MVP-CG-002: no changed operation may drift or revert to its v1.1/V1 predecessor', () => {
  for (const entry of mvpManifest.activation.changedPublicOperations) {
    const bad = clone(publicDocument);
    mvpOperation(bad, entry).description = 'unreviewed';
    assert.throws(() => validateControlScriptFreeze(foundation, bad, internalDocument, manifest), /drift/);
  }
  assert.throws(() => validateControlScriptFreeze(foundation, reviewedConsentWire(), internalDocument, manifest), /operation drift/);
});

test('CS-MVP-CG-003: missing, malformed, REVIEW, forged or drifted v1.2 registration fails closed', () => {
  for (const value of [null, '{broken', {...mvpManifest, status: 'REVIEW'}, {...mvpManifest, taskId: 'UNREGISTERED'},
    {...mvpManifest, authority: 'forged approval'}]) {
    assertCliRejected({mvpManifest: value}, /mvp|ENOENT|JSON/i);
  }
  assert.throws(() => validateControlScriptFreeze(foundation, publicDocument, internalDocument, manifest,
    read('contracts/frozen/auth-contract-v2.json'), undefined, undefined, null), /mvp/i);
});

test('CS-MVP-CG-004: v1.2 sources are byte-bound, including v1.1 and the fixture', () => {
  assertCliRejected({cancellationManifest: {...cancellationManifest, authority: 'edited'}}, /cancellation|mvp/i);
  assertCliRejected({fixtureContent: {...fixture, unreviewedMvp: true}}, /source.*drift|drift.*source/i);
});

test('CS-MVP-CG-005: confirmations accept only an empty body and no consent; consent components are deferred', () => {
  const validator = new Ajv2020({allErrors: true, strict: false}); addFormats(validator);
  const consent = {jobId: '00000000-0000-4000-8000-000000000001', expectedAttempt: 0, expectedContextDigest: 'a'.repeat(64)};
  for (const path of confirmPaths) {
    const op = publicDocument.paths[path].post;
    assert.equal(op.requestBody.required, false);
    assert.equal(op.parameters.some(p => p.name === 'Idempotency-Key'), false);
    assert.deepEqual(op.responses['409']['x-recut-additional-error-codes'], ['SCRIPT_GENERATION_ACTIVE']);
    assert.deepEqual(op.responses['422']['x-recut-additional-error-codes'], ['VALIDATION_ERROR']);
    const valid = validator.compile(op.requestBody.content['application/json'].schema);
    assert.equal(valid({}), true);
    for (const body of [{controlScriptCancellationConsent: consent}, {unknown: true}, [], null]) assert.equal(valid(body), false);
  }
  const referenced = JSON.stringify(publicDocument.paths);
  for (const name of mvpManifest.activation.deferredPublicComponents) {
    assert.ok(publicDocument.components.schemas[name], name + ' retained');
    assert.equal(referenced.includes('#/components/schemas/' + name), false, name + ' unreferenced');
  }
});

test('CS-MVP-CG-006: save drops Idempotency-Key/replay only; generation keeps its key and adds the Script gate', () => {
  const save = publicDocument.paths['/api/v1/control-scripts/{scriptId}'].put;
  assert.equal(save.parameters.some(p => p.name === 'Idempotency-Key'), false);
  assert.equal(save.responses['409']['x-recut-error-codes'].includes('IDEMPOTENCY_CONFLICT'), false);
  for (const code of ['SCRIPT_REVISION_CONFLICT', 'SCRIPT_NOT_EDITABLE', 'SCRIPT_GENERATION_ACTIVE'])
    assert.ok(save.responses['409']['x-recut-error-codes'].includes(code), code);
  assert.deepEqual(save['x-recut-delivery'], {taskId: 'CS-CONTRACT-01', schemaVersion: 'control-script-v1', status: 'contract-only'});
  const scriptGenerate = Object.values(publicDocument.paths).flatMap(item => Object.values(item))
    .find(op => op.operationId === 'generateControlScript');
  assert.equal(scriptGenerate.parameters.find(p => p.name === 'Idempotency-Key').required, true);
  const angle = publicDocument.paths['/api/v1/projects/{projectId}/creative-angles/generate'].post;
  assert.equal(angle.parameters.find(p => p.name === 'Idempotency-Key').required, true);
  assert.deepEqual(angle.responses['409']['x-recut-additional-error-codes'], ['SCRIPT_GENERATION_ACTIVE']);
});

test('CS-MVP-CG-007: contract-only inventory honors only the pinned v1.2 save digest', () => {
  assert.ok(publicOperationInventory(publicDocument, manifest).contractOnly.includes('PUT /api/v1/control-scripts/{scriptId}'));
  const bad = clone(publicDocument);
  bad.paths['/api/v1/control-scripts/{scriptId}'].put.summary = 'unreviewed';
  assert.throws(() => publicOperationInventory(bad, manifest), /Unreviewed contract-only/);
});

// ADMIN-CONTRACT-01: literal endpoint/DTO oracles come from ADMIN-PLAN-01 and the
// owner's 2026-10-27 clarification, not from the candidate manifest.
const adminExpectedOperations = [
  ['GET', '/api/v1/me', 'getMe', 'Me', 'ADMIN-BE-02'],
  ['GET', '/api/v1/admin/stats/overview', 'getAdminOverview', 'AdminOverview', 'ADMIN-BE-09'],
  ['GET', '/api/v1/admin/stats/timeseries', 'getAdminTimeseries', 'AdminTimeseries', 'ADMIN-BE-07'],
  ['GET', '/api/v1/admin/users', 'listAdminUsers', 'AdminUserPage', 'ADMIN-BE-04'],
  ['GET', '/api/v1/admin/users/{userId}', 'getAdminUser', 'AdminUserDetail', 'ADMIN-BE-04'],
  ['PATCH', '/api/v1/admin/users/{userId}/status', 'updateAdminUserStatus', 'AdminUserRow', 'ADMIN-BE-05'],
  ['PATCH', '/api/v1/admin/users/{userId}/role', 'updateAdminUserRole', 'AdminUserRow', 'ADMIN-BE-05'],
  ['GET', '/api/v1/admin/jobs', 'listAdminJobs', 'AdminJobPage', 'ADMIN-BE-10'],
  ['GET', '/api/v1/admin/ai-runs', 'listAdminAiRuns', 'AdminAiRunPage', 'ADMIN-BE-10'],
  ['GET', '/api/v1/admin/audit-log', 'listAdminAuditLog', 'AdminAuditLogPage', 'ADMIN-BE-03'],
];
function readAdmin(path) {
  const url = new URL('../../' + path, import.meta.url);
  // Missing deliverables are explicit behavioral REDs, not module-import/setup failures.
  let raw;
  try { raw = readFileSync(url, 'utf8'); } catch (e) {
    assert.fail('Missing approved admin deliverable: ' + path + ' (' + e.code + ')');
  }
  return JSON.parse(raw);
}
const adminSchema = () => readAdmin('contracts/schemas/admin.json');
const adminManifest = () => readAdmin('contracts/frozen/admin-contract-v1.json');
const adminOperation = (doc, method, path) => doc.paths[path]?.[method.toLowerCase()];

test('ADM-C01: ten admin operations have the approved identity, auth, errors, DTOs and query parameters', () => {
  for (const [method, path, id, dto] of adminExpectedOperations) {
    const op = adminOperation(publicDocument, method, path);
    assert.ok(op, 'Missing operation: ' + method + ' ' + path);
    assert.equal(op.operationId, id);
    assert.deepEqual(op.security, [{ bearerAuth: [] }]);
    assert.deepEqual(op.tags, [path === '/api/v1/me' ? 'Account' : 'Admin']);
    assert.equal(op['x-recut-delivery'], undefined);
    assert.deepEqual(op.responses['200'].content['application/json'].schema,
      { $ref: '../schemas/admin.json#/$defs/' + dto });
    const errors = ['401', '422', '500', ...(path === '/api/v1/me' ? [] : ['403']),
      ...(path.includes('{userId}') ? ['404'] : []), ...(method === 'PATCH' ? ['409'] : [])];
    assert.deepEqual(Object.keys(op.responses).sort(), ['200', ...errors].sort());
    for (const code of errors) assert.equal(op.responses[code].content['application/json'].schema.$ref,
      '../schemas/foundation.json#/$defs/Error');
  }
  const params = path => Object.fromEntries(publicDocument.paths[path].get.parameters.map(p => [p.name, p]));
  const users = params('/api/v1/admin/users');
  assert.deepEqual(Object.keys(users).sort(), ['q', 'role', 'status', 'sort', 'page', 'pageSize'].sort());
  assert.deepEqual(users.sort.schema.enum, ['createdAt_desc', 'createdAt_asc', 'email_asc', 'lastActivityAt_desc']);
  assert.equal(users.sort.schema.default, 'createdAt_desc');
  assert.match(users.sort.description, /id/);
  assert.match(users.sort.description, /NULL.*last/i);
  for (const path of ['/api/v1/admin/users', '/api/v1/admin/jobs', '/api/v1/admin/ai-runs', '/api/v1/admin/audit-log']) {
    const p = params(path);
    assert.equal(p.page.schema.minimum, 1);
    assert.equal(p.pageSize.schema.default, 20);
    assert.equal(p.pageSize.schema.maximum, 100);
  }
  const tsParams = params('/api/v1/admin/stats/timeseries');
  assert.deepEqual(tsParams.metric.schema.enum, ['users_created', 'projects_created', 'jobs_created', 'jobs_failed']);
  assert.deepEqual(tsParams.range.schema.enum, ['24h', '7d', '30d']);
  assert.equal(tsParams.metric.required, true);
  assert.equal(tsParams.range.required, true);
});

test('ADM-C02: all 26 pre-admin operations retain their exact audited semantic digests', () => {
  // Operations added after the admin freeze (project list, product media, GenerationContext export, asset content)
  // live next to the 26 baseline operations, so the audited set is the admin manifest baseline.
  const baselineKeys = new Set(adminManifest().baseline.publicOperations.map(o => o.method + ' ' + o.path));
  const old = Object.entries(publicDocument.paths).flatMap(([path, item]) => Object.entries(item)
    .filter(([method]) => ['get', 'post', 'put', 'patch', 'delete'].includes(method)
      && baselineKeys.has(method.toUpperCase() + ' ' + path))
    .map(([method, op]) => ({ method: method.toUpperCase(), path, operationId: op.operationId, digest: contractDigest(op) })));
  assert.equal(old.length, 26);
  assert.equal(contractDigest(old), '56b244588be9337b512773d20ad83d84462c42cd064333eefaf3326b41c65cc7');
});

test('ADM-C03: metadata DTOs are closed and cannot declare private payload/provider snapshot fields', () => {
  const defs = adminSchema().$defs;
  const expected = {
    AdminJobRow: ['id','projectId','ownerUserId','jobType','status','stage','attempt','maxAttempts','errorCode','createdAt','startedAt','completedAt'],
    AdminAiRunRow: ['id','projectId','jobId','capability','provider','model','promptVersion','status','provenance','latencyMs','errorCode','createdAt','completedAt'],
  };
  for (const [name, fields] of Object.entries(expected)) {
    assert.deepEqual(Object.keys(defs[name].properties).sort(), fields.sort());
    assert.equal(defs[name].additionalProperties, false);
    for (const key of ['payload','result','errorMessage','inputSnapshot','outputSnapshot','costMetadata',
      'error_message','input_snapshot','output_snapshot','cost_metadata']) assert.equal(defs[name].properties[key], undefined);
  }
});

test('ADM-C04: admin successor pins Auth v2 and every existing frozen manifest remains byte-preserved', () => {
  const m = adminManifest();
  assert.deepEqual(m.predecessor, {
    manifestPath: 'contracts/frozen/auth-contract-v2.json', taskId: 'AUTH-CONTRACT-REPAIR-04',
    schemaVersion: 'auth-contract-v2', sha256: '8d8a9a4963d0e9b9d86b3b7214d136c001e6fb37b227684a49512680bf716e09',
  });
  const pins = {
    'auth-contract-v1.json': '44092cb1beddae66644a2bcc6934a07be3bab0d31af8b1b7b358cedb54faaf33',
    'auth-contract-v2.json': '8d8a9a4963d0e9b9d86b3b7214d136c001e6fb37b227684a49512680bf716e09',
    'control-script-v1.json': '44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5',
    'control-script-cancellation-v1.1.json': '3a5d2d40e87e758c3a28734046f278beec5ddb775b51fe13885f4296c3db53a9',
    'control-script-mvp-v1.2.json': '59088ff05c2a0debe7ba5d9c35ad2313b6497a80dcf3024f6eb38c06dcc5e130',
  };
  for (const [name, sha] of Object.entries(pins)) contractTools.verifyPredecessorSha(
    readFileSync(new URL('../../contracts/frozen/' + name, import.meta.url), 'utf8'), sha);
});

test('ADM-C05: mutation enums/reason bounds and nullable measurement groups enforce the owner-approved wire', () => {
  const defs = adminSchema().$defs;
  assert.deepEqual(defs.StatusChange.properties.status.enum, ['active', 'disabled']);
  assert.deepEqual(defs.RoleChange.properties.role.enum, ['marketer', 'admin']);
  for (const name of ['StatusChange','RoleChange']) {
    assert.equal(defs[name].properties.reason.minLength, 10);
    assert.equal(defs[name].properties.reason.maxLength, 500);
  }
  const schemas = JSON.stringify(defs.AdminOverview);
  assert.match(schemas, /sampleCount/);
  const v = new Ajv2020({allErrors:true,strict:false}); addFormats(v);
  v.addSchema(foundation, 'https://recut.test/contracts/schemas/foundation.json');
  v.addSchema(adminSchema(), 'https://recut.test/contracts/schemas/admin.json');
  const group = defs.AdminOverview.properties.jobs.properties.byType.items.properties.waitMs;
  const valid = v.compile(group);
  for (const data of [null,{p50:0,p95:1,sampleCount:1}]) assert.equal(valid(data),true);
  for (const data of [{p50:null,p95:1,sampleCount:1},{p50:0,p95:-1,sampleCount:1},
    {p50:0,p95:1,sampleCount:null},{p50:0,p95:1,sampleCount:0},{p50:0,p95:1,sampleCount:1.5},
    {p50:0,p95:1},{p50:0,p95:1,sampleCount:1,extra:true}]) assert.equal(valid(data),false,JSON.stringify(data));
});

test('ADM-C06: inventory binds exactly ten adminPlanned operations and the BE route-delivery gate', () => {
  const m = adminManifest();
  const inv = publicOperationInventory(publicDocument, manifest, undefined, undefined, m);
  // Derived: contract-only = operations still marked contract-only (Control Script and project-list freezes plus any planned registry operation).
  const operationKeys = Object.entries(publicDocument.paths).flatMap(([path,item]) => Object.keys(item).filter(method => ['get','post','put','patch','delete'].includes(method)).map(method => method.toUpperCase()+' '+path));
  const marked = operationKeys.filter(key => { const [method,path] = key.split(' '); return publicDocument.paths[path][method.toLowerCase()]['x-recut-delivery']?.status === 'contract-only'; });
  assert.equal(inv.contractOnly.length, marked.length);
  assert.deepEqual(inv.adminPlanned, adminExpectedOperations.map(([method,path]) => method+' '+path).sort());
  assert.equal(inv.implemented.length+inv.contractOnly.length+inv.adminPlanned.length, operationKeys.length);
  assert.equal(inv.adminPlanned.length, 10);
  assert.deepEqual(m.routeEnforcement, {testFile:'tests/admin-route-delivery.test.ts',createdBy:'ADMIN-BE-01',completedBy:'ADMIN-BE-10'});
  for(const [method,path,id,,deliveredBy] of adminExpectedOperations) {
    const entry=m.publicOperations.find(e=>e.method===method&&e.path===path);
    assert.equal(entry.operationId,id);assert.equal(entry.deliveredBy,deliveredBy);
    assert.equal(entry.digest,contractDigest(adminOperation(publicDocument,method,path)));
  }
  assertRouteCoverage(inv.implemented,publicDocument,manifest,undefined,undefined,m);
});

test('ADM-C07: unpinned, drifted, annotated or missing admin operations fail closed; other routes stay required', () => {
  const m = adminManifest();
  const mutations = [
    d=>{d.paths['/api/v1/admin/unreviewed']={get:{operationId:'unreviewedAdmin',responses:{}}};},
    d=>{d.paths['/api/v1/me'].post={operationId:'unreviewedMe',responses:{}};},
    d=>{d.paths['/api/v1/me'].get.summary='drifted';},
    d=>{d.paths['/api/v1/me'].get.operationId='renamedMe';},
    d=>{d.paths['/api/v1/me'].get['x-recut-delivery']={status:'contract-only'};},
    d=>{delete d.paths['/api/v1/me'];},
  ];
  for(const mutate of mutations){const d=clone(publicDocument);mutate(d);
    assert.throws(()=>publicOperationInventory(d,manifest,undefined,undefined,m),/admin|reviewed|digest|operation/i);}
  for(const path of ['/api/v1/me','/api/v1/admin/users']) {
    const unpinned=clone(m);unpinned.publicOperations=unpinned.publicOperations.filter(e=>e.path!==path);
    assert.throws(()=>publicOperationInventory(publicDocument,manifest,undefined,undefined,unpinned),/admin|pin|digest|registration/i);
  }
  const extra=clone(publicDocument);extra.paths['/api/v1/new-standard']={get:{operationId:'newStandard',responses:{}}};
  const inv=publicOperationInventory(extra,manifest,undefined,undefined,m);
  assert.ok(inv.implemented.includes('GET /api/v1/new-standard'));
  assert.throws(()=>assertRouteCoverage(inv.implemented.filter(k=>k!=='GET /api/v1/new-standard'),extra,manifest,undefined,undefined,m),/Missing implemented route/);
});

test('ADM-C09: REVIEW has no approval; FROZEN requires matching explicit pin/approval and detects wire/schema tampering', () => {
  const m=adminManifest(),schema=adminSchema();
  assert.equal(typeof contractTools.validateAdminContract,'function','Missing admin lifecycle verifier');
  assert.equal(typeof contractTools.adminSemanticDigest,'function','Missing admin semantic digest');
  // Exact owner approval in chat, 2026-10-27. REVIEW is now a lifecycle fixture;
  // the canonical source and the independently recorded test pin must be FROZEN.
  const approvedPin={status:'FROZEN',revision:'admin-contract-v1-r1',
    semanticDigest:'1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d'};
  assert.deepEqual({status:m.status,revision:m.revision,semanticDigest:m.semanticDigest},approvedPin);
  assert.equal(m.approval.revision,approvedPin.revision);
  assert.equal(m.approval.semanticDigest,approvedPin.semanticDigest);
  assert.ok(Number.isFinite(Date.parse(m.approval.approvedAt)));
  assert.equal(m.semanticDigest,contractTools.adminSemanticDigest(m));
  contractTools.validateAdminContract(publicDocument,schema,m);
  const review={...clone(m),status:'REVIEW'};delete review.approval;
  const reviewPin={...approvedPin,status:'REVIEW'};
  contractTools.validateAdminContract(publicDocument,schema,review,undefined,reviewPin);
  const wrongReview={...clone(review),approval:m.approval};
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,wrongReview,undefined,reviewPin),/REVIEW|approval/i);
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,review),/pin|status/i);
  const frozen=clone(m);delete frozen.approval;
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,frozen,undefined,approvedPin),/approval/i);
  frozen.approval=clone(m.approval);
  contractTools.validateAdminContract(publicDocument,schema,frozen,undefined,approvedPin);
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,frozen,undefined,reviewPin),/pin|review|status/i);
  for(const delta of [{revision:'wrong'},{semanticDigest:'0'.repeat(64)},{approvedAt:'invalid'}]) {
    const bad=clone(frozen);Object.assign(bad.approval,delta);
    assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,bad,undefined,approvedPin),/approval/i);
  }
  const changedOp=clone(publicDocument);changedOp.paths['/api/v1/me'].get.description='after freeze';
  assert.throws(()=>contractTools.validateAdminContract(changedOp,schema,frozen,undefined,approvedPin),/operation|digest|drift/i);
  const changedSchema=clone(schema);changedSchema.$defs.Me.properties.id={type:'number'};
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,changedSchema,frozen,undefined,approvedPin),/definition|digest|drift/i);
  const changedRoot=clone(schema);changedRoot.$id='https://example.invalid/admin.json';
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,changedRoot,frozen,undefined,approvedPin),/schema.*drift/i);
  const forged=clone(frozen);forged.authorization.activeAdminPredicate='true';forged.semanticDigest=contractTools.adminSemanticDigest(forged);
  forged.approval.semanticDigest=forged.semanticDigest;
  assert.throws(()=>contractTools.validateAdminContract(publicDocument,schema,forged,undefined,approvedPin),/pin|digest/i);
});

test('ADM-C09 CLI: missing registration, unapproved metadata, downgrade and wire/definition tampering fail in real validate/check commands', () => {
  assertCliRejected({adminManifest:null},/ENOENT|admin/i);
  const m=adminManifest();
  const wrongApproval={...clone(m),approval:{...m.approval,revision:'unapproved'}};
  assertCliRejected({adminManifest:wrongApproval},/FROZEN approval/);
  assertCliRejected({adminManifest:{...m,approval:null}},/FROZEN approval/);
  const downgrade={...clone(m),status:'REVIEW'};delete downgrade.approval;
  assertCliRejected({adminManifest:downgrade},/Admin external.*pin/);
  const changedOp=clone(publicDocument);changedOp.paths['/api/v1/me'].get.description='wire tamper';
  assertCliRejected({publicOpenapi:changedOp},/admin operation|operation drift/i);
  const changedDef=adminSchema();changedDef.$defs.Me.properties.role.enum.push('superadmin');
  assertCliRejected({adminSchema:changedDef},/Admin definition.*drift/);
});
