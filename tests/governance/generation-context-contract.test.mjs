import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tsImport } from 'tsx/esm/api';
import { validateJsonSchemas } from '../../scripts/contracts.mjs';

const { inspectGenerationContext } = await tsImport('../../contracts/generation-context.ts', import.meta.url);
const { validateContract } = await tsImport('../../contracts/runtime.ts', import.meta.url);
const { validateScriptContent } = await tsImport('../../server/src/modules/control-script/domain/content-validation.ts', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'));
const schema = read('contracts/schemas/generation-context-v1.json');
const foundation = read('contracts/schemas/foundation.json');
const fixture = read('contracts/fixtures/control-script-v1.json');
const url = new URL('../../contracts/schemas/generation-context-v1.json', import.meta.url).href;

// Small in-memory contract examples only. No hero file, bytes, export or Golden Fixture package.
function context(kind = 'research-fixture') {
  return structuredClone({ schemaVersion: 'generation-context-v1',
    source: kind === 'research-fixture'
      ? { kind, approvalBasis: 'fixture-simulation', fixtureId: 'contract-unit', fixtureVersion: 1 }
      : { kind, approvalBasis: 'backend-confirmation' },
    pinnedAt: '2026-10-26T00:00:00.000Z', projectId: fixture.input.projectId,
    productId: fixture.input.profile.productId, profile: fixture.input.profile,
    setup: fixture.input.setup, selectedAngle: fixture.input.angle, approvedScript: fixture.approved,
    assets: [{ id: 'unit-hero', role: 'hero', required: true, mediaType: 'image/png',
      reference: { kind: 'package-relative', path: 'assets/unit.png' }, sha256: 'a'.repeat(64) }] });
}
function rejected(value, code) {
  const actual = inspectGenerationContext(value);
  assert.equal(actual.contractReady, false);
  assert.equal(actual.executionReady, false);
  assert.ok(actual.issues.some(issue => issue.code === code), JSON.stringify(actual));
  return actual;
}

test('GC-001: canonical research context reuses existing artifacts and defers all byte/grounding verification', () => {
  const value = context();
  assert.doesNotThrow(() => validateContract('GenerationContextV1', value));
  const actual = inspectGenerationContext(value);
  assert.equal(actual.schemaValid, true);
  assert.equal(actual.semanticValid, true);
  assert.equal(actual.contractReady, true);
  assert.equal(actual.executionReady, false);
  assert.deepEqual(actual.issues, []);
  assert.deepEqual(actual.deferredChecks, ['asset-bytes-and-resolution', 'claim-and-visual-grounding']);
});

test('GC-002: backend declaration accepts genuine approval shape, including deterministic generation, without claiming authorization/freshness', () => {
  const value = context('backend-approved');
  assert.equal(value.profile.provenance.simulated, true);
  const actual = inspectGenerationContext(value);
  assert.equal(actual.contractReady, true);
  assert.equal(actual.executionReady, false);
  assert.ok(actual.deferredChecks.includes('backend-authorization-and-freshness'));
});

test('GC-003: refs preserve canonical fields instead of maintaining resource schema copies', () => {
  for (const [field, name] of Object.entries({ profile: 'ProductProfile', setup: 'CreativeSetup',
    selectedAngle: 'CreativeAngle', approvedScript: 'ControlScript' }))
    assert.equal(schema.properties[field].$ref, 'foundation.json#/$defs/' + name);
  const value = context();
  value.setup.notes = 'Supplied note';
  value.setup.voiceConfig = { enabled: false, futureOption: { locale: 'vi', values: [true, null, 2] } };
  value.setup.creativeConstraints = ['Retain label'];
  value.setup.claimSafetyConstraints = ['No clinical claim'];
  value.profile.facts.productType = 'Cream';
  value.approvedScript.parentScriptId = 'earlier-script';
  value.approvedScript.content.scenes[0].cameraDirection = 'Approved static shot';
  value.assets[0].attribution = { source: 'Synthetic unit declaration', rightsStatement: 'Unverified test assertion' };
  value.assets.push({ id: 'optional-reference', role: 'gallery', required: false,
    mediaType: 'image/jpeg', reference: { kind: 'package-relative', path: 'assets/optional.jpg' } });
  assert.equal(inspectGenerationContext(value).contractReady, true);
  value.approvedScript.content.scenes[0].cameraDirection = '';
  rejected(value, 'GC_SCHEMA_INVALID');
});

test('GC-004: preserves approved user-edited revision and never reconstructs provider content', () => {
  const value = context();
  value.approvedScript.userEdited = true;
  value.approvedScript.revision = 2;
  value.approvedScript.content.title = 'Approved edited title';
  value.approvedScript.content.scenes[0].visualDirection = 'Approved revised product composition';
  const before = JSON.stringify(value);
  assert.equal(inspectGenerationContext(value).contractReady, true);
  assert.equal(JSON.stringify(value), before);
});

test('GC-005: validation is non-mutating for deeply frozen snapshots', () => {
  const value = context();
  const freeze = object => { Object.values(object).filter(v => v && typeof v === 'object').forEach(freeze); return Object.freeze(object); };
  const before = JSON.stringify(value);
  freeze(value);
  assert.equal(inspectGenerationContext(value).contractReady, true);
  assert.equal(JSON.stringify(value), before);
});

test('GC-006: unsupported version and missing source use stable failure categories', () => {
  rejected({ ...context(), schemaVersion: 'generation-context-v2' }, 'GC_UNSUPPORTED_VERSION');
  for (const field of schema.required) {
    const value = context(); delete value[field];
    rejected(value, 'GC_SOURCE_MISSING');
  }
  rejected(null, 'GC_SCHEMA_INVALID');
});

test('GC-007: wrong types and closed-envelope unknowns are rejected without coercion/stripping', () => {
  const value = context(); value.profile.version = '1';
  const before = JSON.stringify(value);
  rejected(value, 'GC_SCHEMA_INVALID');
  assert.equal(JSON.stringify(value), before);
  rejected({ ...context(), providerResponse: {} }, 'GC_SCHEMA_INVALID');
  const extra = context(); extra.source.unknown = true;
  rejected(extra, 'GC_SCHEMA_INVALID');
});

for (const [field, status] of [['profile', 'draft'], ['setup', 'draft'], ['selectedAngle', 'candidate'], ['approvedScript', 'draft']]) {
  test('GC-008: ' + field + ' must be confirmed in both source modes', () => {
    for (const kind of ['backend-approved', 'research-fixture']) {
      const value = context(kind); value[field].status = status; delete value[field].confirmedAt;
      rejected(value, 'GC_NOT_APPROVED');
    }
  });
}

test('GC-009: production source rejects fixture approval markers and fixture provenance fields', () => {
  const value = context(); value.source.kind = 'backend-approved';
  rejected(value, 'GC_NOT_APPROVED');
  const extra = context('backend-approved'); extra.source.fixtureId = 'unit';
  assert.equal(inspectGenerationContext(extra).contractReady, false);
  const missing = context(); delete missing.source.fixtureVersion;
  rejected(missing, 'GC_SOURCE_MISSING');
});

test('GC-010: exactly one selected object; candidate lists and selectedAt aliases cannot bypass canonical confirmation', () => {
  const array = context(); array.selectedAngle = [array.selectedAngle, array.selectedAngle];
  rejected(array, 'GC_SCHEMA_INVALID');
  const list = context(); list.selectedAngles = [list.selectedAngle];
  rejected(list, 'GC_SCHEMA_INVALID');
  const alias = context(); alias.selectedAngle.selectedAt = alias.selectedAngle.confirmedAt;
  delete alias.selectedAngle.confirmedAt;
  rejected(alias, 'GC_SCHEMA_INVALID');
});

for (const field of ['profile', 'setup', 'selectedAngle', 'approvedScript']) {
  test('GC-011: rejects project mismatch at ' + field, () => {
    const value = context(); value[field].projectId = 'another-project';
    rejected(value, 'GC_RELATIONSHIP_MISMATCH');
  });
}
for (const [field, key] of [['profile', 'version'], ['setup', 'version'], ['selectedAngle', 'batch'], ['selectedAngle', 'generationId']]) {
  test('GC-012: source version/batch/generation must match Script context: ' + field + '/' + key, () => {
    const value = context(); value[field][key] = typeof value[field][key] === 'number' ? 2 : 'another-generation';
    rejected(value, 'GC_RELATIONSHIP_MISMATCH');
  });
}

test('GC-013: checks product, Angle parent links, pin time and exact frozen identity digest', () => {
  for (const mutate of [v => v.productId = 'other-product', v => v.selectedAngle.profileId = 'other-profile',
    v => v.selectedAngle.setupId = 'other-setup', v => v.pinnedAt = '2020-01-01T00:00:00Z',
    v => v.approvedScript.context.contextDigest = '0'.repeat(64)]) {
    const value = context(); mutate(value); rejected(value, 'GC_RELATIONSHIP_MISMATCH');
  }
  const value = context();
  assert.equal(value.approvedScript.context.contextDigest, createHash('sha256').update(JSON.stringify([
    'control-script-v1', value.projectId, value.profile.id, value.profile.version,
    value.setup.id, value.setup.version, value.selectedAngle.id, value.selectedAngle.batch, value.selectedAngle.generationId,
  ])).digest('hex'));
});

test('GC-024: schema-valid but unorderable leap-second timestamps cannot bypass pin/confirmation ordering', () => {
  const pin = context(); pin.pinnedAt = '2016-12-31T23:59:60Z';
  assert.doesNotThrow(() => validateContract('GenerationContextV1', pin));
  rejected(pin, 'GC_RELATIONSHIP_MISMATCH');
  for (const field of ['profile', 'setup', 'selectedAngle', 'approvedScript']) {
    const value = context(); value[field].confirmedAt = '2016-12-31T23:59:60Z';
    assert.doesNotThrow(() => validateContract('GenerationContextV1', value));
    rejected(value, 'GC_NOT_APPROVED');
  }
});

const timelineCases = [
  ['gap', c => c.scenes[1].startSeconds += 0.1],
  ['overlap', c => c.scenes[1].startSeconds -= 0.1],
  ['nonzero start', c => c.scenes[0].startSeconds = 0.001],
  ['wrong final boundary', c => c.scenes.at(-1).endSeconds -= 1],
  ['beyond target duration', c => c.scenes.at(-1).endSeconds += 1],
  ['zero-length interval', c => c.scenes[0].endSeconds = 0],
  ['reverse interval', c => c.scenes[1].endSeconds = 1],
  ['sub-millisecond precision', c => c.scenes[0].endSeconds += 0.0001],
  ['wrong order', c => c.scenes[0].order = 1],
  ['duplicate ID', c => c.scenes[1].id = c.scenes[0].id],
  ['duration mismatch', c => c.durationSeconds += 1],
];
for (const [name, mutate] of timelineCases) {
  test('GC-014: canonical timeline rejection agrees with backend: ' + name, () => {
    const value = context(); mutate(value.approvedScript.content);
    const actual = inspectGenerationContext(value);
    assert.equal(actual.contractReady, false);
    assert.throws(() => validateScriptContent(value.approvedScript.content, value.setup,
      { profile: value.profile, setup: value.setup, angle: value.selectedAngle }));
  });
}

test('GC-015: exact millisecond timeline accepts 1.001 and 27.333 seconds without retiming', () => {
  const value = context(); value.setup.durationSeconds = 30; value.approvedScript.content.durationSeconds = 30;
  for (const [index, scene] of value.approvedScript.content.scenes.entries()) {
    scene.startSeconds = [0, 1.001, 27.333][index]; scene.endSeconds = [1.001, 27.333, 30][index];
  }
  const before = JSON.stringify(value);
  assert.doesNotThrow(() => validateScriptContent(value.approvedScript.content, value.setup,
    { profile: value.profile, setup: value.setup, angle: value.selectedAngle }));
  assert.equal(inspectGenerationContext(value).contractReady, true);
  assert.equal(JSON.stringify(value), before);
});

test('GC-016: evidence, language, CTA and product visibility remain consistent', () => {
  for (const mutate of [v => v.approvedScript.content.language = 'en',
    v => v.approvedScript.content.cta = 'Invented CTA',
    v => v.approvedScript.content.scenes.forEach(s => s.productDirection.visible = false),
    v => v.approvedScript.content.scenes[0].evidence[0].value = 'Invented evidence',
    v => v.approvedScript.content.scenes[0].evidence[0].field = '/not~2valid']) {
    const value = context(); mutate(value); rejected(value, 'GC_SCRIPT_CONTENT_INVALID');
  }
});

test('GC-023: known canonical unsafe copy is rejected across text/directions; broad claim verification remains deferred', () => {
  for (const field of ['voiceOver', 'onScreenText', 'visualDirection', 'cameraDirection', 'action']) {
    const value = context();
    const scene = value.approvedScript.content.scenes[0];
    if (field === 'action') scene.productDirection.action = '100%'; else scene[field] = '100%';
    rejected(value, 'GC_SCRIPT_CONTENT_INVALID');
    assert.throws(() => validateScriptContent(value.approvedScript.content, value.setup,
      { profile: value.profile, setup: value.setup, angle: value.selectedAngle }));
  }
});

test('GC-017: exactly one required image hero and every required asset hash are mandatory for semantic readiness', () => {
  for (const mutate of [v => v.assets = [], v => v.assets[0].role = 'gallery',
    v => v.assets[0].required = false, v => v.assets[0].mediaType = 'video/mp4',
    v => delete v.assets[0].sha256, v => v.assets.push({ ...v.assets[0], id: 'second-hero' })]) {
    const value = context(); mutate(value); rejected(value, 'GC_ASSET_NOT_READY');
  }
  const duplicate = context(); duplicate.assets.push({ ...duplicate.assets[0], role: 'gallery' });
  rejected(duplicate, 'GC_ASSET_REFERENCE_INVALID');
});

for (const path of ['../secret.png', 'assets/../secret.png', '/tmp/image.png', 'C:/image.png',
  'C:\\image.png', '\\\\host\\image.png', 'https://example.com/image.png', 'assets/%2e%2e/image.png',
  'assets//image.png', 'assets/./image.png', 'assets/image.png?key=x', 'assets/image.png#part',
  'assets/CON.png', 'assets/image.']) {
  test('GC-018: unsafe/nonportable package reference rejected: ' + path, () => {
    const value = context(); value.assets[0].reference.path = path;
    rejected(value, 'GC_ASSET_REFERENCE_INVALID');
  });
}

test('GC-019: backend asset references are controlled IDs and defer the resolver', () => {
  const value = context('backend-approved'); value.assets[0].reference = { kind: 'backend-asset', assetId: 'unit-hero' };
  const actual = inspectGenerationContext(value);
  assert.equal(actual.contractReady, true);
  assert.equal(actual.executionReady, false);
  assert.ok(actual.deferredChecks.includes('backend-asset-resolver'));
  value.assets[0].reference.assetId = 'other-asset';
  rejected(value, 'GC_ASSET_REFERENCE_INVALID');
});

test('GC-020: SHA-256 and closed asset shapes are schema-enforced, not claimed byte verification', () => {
  for (const hash of ['fixture', 'A'.repeat(64), 'a'.repeat(63), 123]) {
    const value = context(); value.assets[0].sha256 = hash;
    rejected(value, 'GC_ASSET_REFERENCE_INVALID');
  }
  const value = context(); value.assets[0].localAbsolutePath = 'C:/secret';
  rejected(value, 'GC_ASSET_REFERENCE_INVALID');
});

test('GC-021: canonical schema and all standalone definitions compile eagerly', () => {
  validateJsonSchemas(foundation, [], [{ url, document: schema }]);
  const invalid = structuredClone(schema); invalid.$defs.UnusedInvalid = { type: 'not-a-type' };
  assert.throws(() => validateJsonSchemas(foundation, [], [{ url, document: invalid }]), /schema is invalid/);
  const unresolved = structuredClone(schema); unresolved.properties.profile.$ref = 'missing.json';
  assert.throws(() => validateJsonSchemas(foundation, [], [{ url, document: unresolved }]), /resolve reference/);
});

test('GC-022: boundary refuses cyclic/non-JSON/accessor values without executing caller hooks', () => {
  for (const invalid of [undefined, NaN, new Date(), () => {}]) {
    const value = context(); value.setup.voiceConfig = { invalid };
    rejected(value, 'GC_SCHEMA_INVALID');
  }
  const cyclic = context(); cyclic.setup.voiceConfig = { cyclic }; rejected(cyclic, 'GC_SCHEMA_INVALID');
  const sparse = context(); const sparseArray = new Array(1); sparseArray.extra = true;
  sparse.setup.voiceConfig = { sparseArray }; rejected(sparse, 'GC_SCHEMA_INVALID');
  let calls = 0;
  const value = context(); Object.defineProperty(value, 'schemaVersion', { enumerable: true, get() { calls++; return 'generation-context-v1'; } });
  rejected(value, 'GC_SCHEMA_INVALID'); assert.equal(calls, 0);
});
