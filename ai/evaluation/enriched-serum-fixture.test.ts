import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { validateContract } from '../../contracts/runtime';
import { inspectGenerationContext } from '../../contracts/generation-context';
import type { GenerationContextView, ProductResearchEvidence } from '../src/local-foundation/types';
import { assertOriginalFixturePreserved, buildEnrichedSerumFixture, creativeSafeFacts,
  ENRICHED_FIXTURE_ROOT, ENRICHED_FIXTURE_TIME, ENRICHED_PRODUCT_INPUT, EnrichedFixtureError,
  LISTED_INGREDIENTS, LISTED_MARKETING_BENEFITS, LISTED_SKIN_TYPE, LISTING_SOURCE_ID,
  ORIGINAL_FILE_HASHES, ORIGINAL_FIXTURE_ROOT, PHOTO_SOURCE_ID, validateEnrichedEvidence,
  verifyEnrichedSerumPackage } from './build-enriched-serum-fixture';

const hash = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const read = (root: string, path: string) => readFileSync(join(root, path));
const loadContext = (root = ENRICHED_FIXTURE_ROOT) => JSON.parse(read(root, 'generation-context.json').toString('utf8')) as GenerationContextView;
const loadEvidence = () => JSON.parse(read(ENRICHED_FIXTURE_ROOT, 'evidence.json').toString('utf8')) as ProductResearchEvidence;
const original = () => loadContext(ORIGINAL_FIXTURE_ROOT);
const inspectEvidence = (evidence: ProductResearchEvidence) => validateEnrichedEvidence(evidence, loadContext(), hash(read(ENRICHED_FIXTURE_ROOT, 'generation-context.json')));

function fails(action: () => unknown, code: string) {
  assert.throws(action, (error: unknown) => error instanceof EnrichedFixtureError && error.code === code);
}
function temporaryPackage(t: TestContext) {
  const parent = realpathSync(tmpdir()), root = mkdtempSync(join(parent, 'recut-enriched-serum-'));
  cpSync(ENRICHED_FIXTURE_ROOT, root, { recursive: true });
  t.after(() => {
    assert.equal(dirname(root), parent); assert.ok(basename(root).startsWith('recut-enriched-serum-'));
    assert.equal(realpathSync(root), root); rmSync(root, { recursive: true, force: true });
  });
  return root;
}
function repinContext(root: string, mutate: (context: GenerationContextView) => void) {
  const context = loadContext(root); mutate(context);
  const contextBytes = Buffer.from(JSON.stringify(context));
  writeFileSync(join(root, 'generation-context.json'), contextBytes);
  const evidence = JSON.parse(read(root, 'evidence.json').toString('utf8')) as ProductResearchEvidence;
  evidence.contextSha256 = hash(contextBytes);
  const evidenceBytes = Buffer.from(JSON.stringify(evidence));
  writeFileSync(join(root, 'evidence.json'), evidenceBytes);
  const manifest = JSON.parse(read(root, 'package-manifest.json').toString('utf8'));
  manifest.context.sha256 = hash(contextBytes); manifest.context.bytes = contextBytes.length;
  manifest.evidence.sha256 = hash(evidenceBytes); manifest.evidence.bytes = evidenceBytes.length;
  writeFileSync(join(root, 'package-manifest.json'), JSON.stringify(manifest));
}

test('EV-P01: V2 uses the same frozen schema and semantic readiness, with explicit execution deferrals', () => {
  const context = loadContext();
  assert.doesNotThrow(() => validateContract('GenerationContextV1', context));
  const inspected = inspectGenerationContext(context);
  assert.equal(inspected.schemaValid, true); assert.equal(inspected.semanticValid, true);
  assert.equal(inspected.contractReady, true); assert.equal(inspected.executionReady, false);
  assert.equal(verifyEnrichedSerumPackage().executionReady, false);
  assert.deepEqual(context.source, { kind: 'research-fixture', approvalBasis: 'fixture-simulation', fixtureId: 'serum-enriched-v2', fixtureVersion: 2 });
});

test('EV-P02: exactly the six listed ingredients, two marketing statements and skin-type assertion are retained', () => {
  const facts = loadContext().profile.facts;
  assert.deepEqual(facts.ingredients, [...LISTED_INGREDIENTS]);
  assert.deepEqual(facts.benefits, [...LISTED_MARKETING_BENEFITS]);
  assert.deepEqual(facts.usps, [...LISTED_MARKETING_BENEFITS]);
  assert.equal(facts.targetAudience, LISTED_SKIN_TYPE); assert.deepEqual(facts.claims, []);
  const evidence = loadEvidence();
  assert.equal(evidence.assertions.length, 10);
  assert.equal(evidence.assertions.filter(item => item.classification === 'seller-listed-ingredient').length, 6);
  for (const assertion of evidence.assertions) {
    assert.equal(assertion.sourceId, LISTING_SOURCE_ID); assert.equal(assertion.verification, 'SOURCE_EXTRACTED');
    assert.equal(assertion.creativeUseApproved, false); assert.ok(assertion.sourceStatement.length > 0);
  }
});

test('EV-P03: transcription never masquerades as screenshot ingestion, OCR or independent verification', () => {
  const evidence = loadEvidence(), listing = evidence.sources.find(source => source.id === LISTING_SOURCE_ID)!;
  assert.equal(listing.kind, 'user-transcribed-seller-listing');
  assert.equal(listing.originalBinaryAvailable, false); assert.equal(listing.independentlyVerified, false);
  assert.ok(listing.limitations.some(value => /no screenshot ingestion or OCR/.test(value)));
  assert.ok(evidence.sources.every(source => source.url === undefined && source.independentlyVerified === false));
  assert.equal(evidence.sources.find(source => source.id === PHOTO_SOURCE_ID)?.originalBinaryAvailable, true);
});

test('EV-P04: ellipsis means partial seller summary, and formula equivalence remains unresolved', () => {
  const evidence = loadEvidence();
  assert.equal(evidence.ingredientList.completeness, 'PARTIAL');
  assert.match(evidence.ingredientList.note, /ellipsis/); assert.match(evidence.ingredientList.note, /not a complete/);
  assert.equal(evidence.formulaVersion.status, 'UNRESOLVED'); assert.match(evidence.formulaVersion.note, /TODO VERIFY/);
  assert.ok(evidence.formulaVersion.sourceIds.every(id => evidence.sources.some(source => source.id === id)));
});

test('EV-P05: a declared creative-safe projection removes unapproved values without mutating source facts', () => {
  const context = loadContext(), before = JSON.stringify(context.profile.facts), safe = creativeSafeFacts(context.profile.facts);
  for (const key of ['benefits', 'usps', 'ingredients', 'claims'] as const) assert.deepEqual(safe[key], []);
  assert.equal(safe.targetAudience, undefined);
  assert.ok(safe.evidence.every(item => !['benefit', 'ingredient', 'claim'].includes(item.field)));
  assert.equal(JSON.stringify(context.profile.facts), before);
  assert.deepEqual(context.selectedAngle.candidate, original().selectedAngle.candidate);
  assert.equal(context.selectedAngle.candidate.grounding.some(item => ['benefits', 'ingredients', 'targetAudience'].includes(item.field)), false);
});

test('EV-P06: actual source and projected-input digests are rebuilt, independently of package hashes', () => {
  const c = loadContext(), evidence = loadEvidence(), angle = c.selectedAngle, script = c.approvedScript;
  assert.equal(c.profile.provenance.inputDigest, hash(JSON.stringify(ENRICHED_PRODUCT_INPUT)));
  const angleInput = { taskId: angle.generationId, projectId: c.projectId,
    profile: { id: c.profile.id, version: c.profile.version, facts: creativeSafeFacts(c.profile.facts) }, setup: c.setup };
  assert.equal(angle.provenance.inputDigest, hash(JSON.stringify(angleInput)));
  assert.equal(evidence.creativeProjection?.angleInputDigest, angle.provenance.inputDigest);
  assert.equal(script.provenance.inputDigest, hash(JSON.stringify({ schemaVersion: 'control-script-v1', taskId: script.jobId,
    projectId: c.projectId, profile: c.profile, setup: c.setup, angle })));
  assert.equal(script.context.contextDigest, hash(JSON.stringify(['control-script-v1', c.projectId,
    c.profile.id, c.profile.version, c.setup.id, c.setup.version, angle.id, angle.batch, angle.generationId])));
  assert.notEqual(script.provenance.inputDigest, original().approvedScript.provenance.inputDigest);
});

test('EV-P07: V2 source links change while Setup and all six 2.5-second scenes remain exactly V1', () => {
  const c = loadContext(), v1 = original();
  assert.equal(c.profile.version, 2); assert.equal(c.selectedAngle.batch, 2); assert.equal(c.approvedScript.version, 2);
  assert.equal(c.selectedAngle.profileId, c.profile.id); assert.equal(c.approvedScript.parentScriptId, v1.approvedScript.id);
  assert.deepEqual(c.setup, v1.setup); assert.deepEqual(c.approvedScript.content, v1.approvedScript.content);
  assert.equal(c.approvedScript.content.scenes.length, 6);
  c.approvedScript.content.scenes.forEach((scene, index) => {
    assert.equal(scene.startSeconds, index * 2.5); assert.equal(scene.endSeconds, (index + 1) * 2.5);
  });
  assert.equal(c.approvedScript.content.cta, 'Tìm hiểu sản phẩm');
  for (const benefit of LISTED_MARKETING_BENEFITS) assert.equal(JSON.stringify(c.approvedScript.content).includes(benefit), false);
});

test('EV-P08: hero copy is byte-identical and packaging observations reference a declared source', () => {
  const hero = read(ENRICHED_FIXTURE_ROOT, 'assets/product-hero.png'), evidence = loadEvidence(), c = loadContext();
  assert.deepEqual(hero, read(ORIGINAL_FIXTURE_ROOT, 'assets/product-hero.png'));
  assert.equal(hash(hero), ORIGINAL_FILE_HASHES['assets/product-hero.png']);
  assert.equal(c.assets[0].sha256, hash(hero));
  assert.deepEqual(c.assets[0].reference, { kind: 'package-relative', path: 'assets/product-hero.png' });
  assert.equal(evidence.packagingReference.assetSha256, hash(hero));
  assert.ok(evidence.sources.some(source => source.id === evidence.packagingReference.observationSource));
});

test('EV-P09: all artifact execution timestamps and approvals remain explicitly simulated', () => {
  const c = loadContext(); assert.equal(c.pinnedAt, ENRICHED_FIXTURE_TIME);
  for (const artifact of [c.profile, c.selectedAngle, c.approvedScript]) {
    assert.equal(artifact.provenance.simulated, true); assert.equal(artifact.provenance.provider, 'deterministic-local');
    assert.equal(artifact.provenance.createdAt, ENRICHED_FIXTURE_TIME); assert.equal(artifact.confirmedAt, ENRICHED_FIXTURE_TIME);
  }
});

test('EV-P10: exact compact context/evidence bytes are independently hashed without cycles', () => {
  const verified = verifyEnrichedSerumPackage();
  assert.equal(verified.evidence.contextSha256, verified.contextSha256);
  assert.equal(verified.manifest.evidence.sha256, verified.evidenceSha256);
  for (const path of ['generation-context.json', 'evidence.json', 'package-manifest.json']) {
    const bytes = read(ENRICHED_FIXTURE_ROOT, path); assert.equal(bytes.includes(10), false); assert.equal(bytes.includes(13), false);
  }
  assert.equal('evidenceSha256' in verified.context, false);
});

test('EV-P11: repeated capability rebuilds reproduce both complete documents and manifest', async () => {
  const first = await buildEnrichedSerumFixture(), second = await buildEnrichedSerumFixture();
  assert.deepEqual(first, second); assert.deepEqual(first.context, loadContext()); assert.deepEqual(first.evidence, loadEvidence());
  assert.deepEqual(first.manifest, verifyEnrichedSerumPackage().manifest);
});

test('EV-P12: original P0-C package bytes stay unchanged after build and verification', async () => {
  const before = Object.fromEntries(Object.keys(ORIGINAL_FILE_HASHES).map(path => [path, hash(read(ORIGINAL_FIXTURE_ROOT, path))]));
  await buildEnrichedSerumFixture(); verifyEnrichedSerumPackage(); assertOriginalFixturePreserved();
  const after = Object.fromEntries(Object.keys(ORIGINAL_FILE_HASHES).map(path => [path, hash(read(ORIGINAL_FIXTURE_ROOT, path))]));
  assert.deepEqual(after, before); assert.deepEqual(after, ORIGINAL_FILE_HASHES);
});

test('EV-N01: unknown source and unsupported independent verification are rejected', () => {
  for (const mutate of [(e: ProductResearchEvidence) => { e.sources[0].id = 'invented-source'; },
    (e: ProductResearchEvidence) => { e.sources[0].independentlyVerified = true; },
    (e: ProductResearchEvidence) => { e.sources[0].originalBinaryAvailable = true; },
    (e: ProductResearchEvidence) => { e.sources[0].url = 'https://invented.example.invalid/product'; }]) {
    const evidence = loadEvidence(); mutate(evidence); fails(() => inspectEvidence(evidence), 'EV_SOURCE_PROVENANCE');
  }
});
test('EV-N02: seller marketing statements cannot gain creative approval', () => {
  const evidence = loadEvidence(); evidence.assertions.find(item => item.classification === 'seller-marketing-benefit')!.creativeUseApproved = true;
  fails(() => inspectEvidence(evidence), 'EV_CLAIM_PROMOTION');
});
test('EV-N03: altered ingredient, concentration or source statement loses traceability', () => {
  for (const value of ['20% Vitamin C', 'Invented ingredient', 'Clinically verified']) {
    const evidence = loadEvidence(); evidence.assertions[1].value = value;
    fails(() => inspectEvidence(evidence), 'EV_ASSERTION_TRACE');
  }
});
test('EV-N04: a partial ellipsis list cannot be promoted to COMPLETE', () => {
  const evidence = loadEvidence(); evidence.ingredientList.completeness = 'COMPLETE';
  fails(() => inspectEvidence(evidence), 'EV_INGREDIENT_COMPLETENESS');
});
test('EV-N05: formulation correspondence cannot be marked VERIFIED without a new source revision', () => {
  const evidence = loadEvidence(); evidence.formulaVersion.status = 'VERIFIED';
  fails(() => inspectEvidence(evidence), 'EV_FORMULA_UNRESOLVED');
});
test('EV-N06: wrong context and packaging hashes cannot identify this evidence', () => {
  const evidence = loadEvidence(); evidence.contextSha256 = '0'.repeat(64);
  fails(() => inspectEvidence(evidence), 'EV_EVIDENCE_BINDING');
  const packaging = loadEvidence(); packaging.packagingReference.assetSha256 = '0'.repeat(64);
  fails(() => inspectEvidence(packaging), 'EV_PACKAGING_REFERENCE');
});
test('EV-N07: missing or stale creative projection cannot masquerade as full-Profile Angle generation', () => {
  const evidence = loadEvidence(); delete evidence.creativeProjection;
  fails(() => inspectEvidence(evidence), 'EV_CREATIVE_PROJECTION');
  const stale = loadEvidence(); stale.creativeProjection!.angleInputDigest = '0'.repeat(64);
  fails(() => inspectEvidence(stale), 'EV_CREATIVE_PROJECTION');
});
test('EV-N08: changed exact context/evidence bytes and hero bytes are rejected', t => {
  for (const [path, code] of [['generation-context.json', 'EV_CONTEXT_HASH'], ['evidence.json', 'EV_EVIDENCE_HASH'],
    ['assets/product-hero.png', 'EV_HERO_HASH']] as const) {
    const root = temporaryPackage(t); writeFileSync(join(root, path), Buffer.concat([read(root, path), Buffer.from(' ')]));
    fails(() => verifyEnrichedSerumPackage(root), code);
  }
});
test('EV-N09: obsolete package contract versions and production markers are rejected', t => {
  for (const mutate of [(m: Record<string, unknown>) => { m.schemaVersion = 'generation-context-v2'; },
    (m: Record<string, unknown>) => { m.researchOnly = false; }]) {
    const root = temporaryPackage(t), manifest = JSON.parse(read(root, 'package-manifest.json').toString('utf8'));
    mutate(manifest); writeFileSync(join(root, 'package-manifest.json'), JSON.stringify(manifest));
    fails(() => verifyEnrichedSerumPackage(root), 'EV_MANIFEST_INVALID');
  }
});
test('EV-N10: stale upstream provenance remains detectable even in structurally valid context', () => {
  const c = loadContext(); c.approvedScript.provenance.inputDigest = '0'.repeat(64);
  assert.equal(inspectGenerationContext(c).contractReady, true);
  fails(() => validateEnrichedEvidence(loadEvidence(), c, hash(read(ENRICHED_FIXTURE_ROOT, 'generation-context.json'))), 'EV_PROVENANCE');
});
test('EV-N11: package format, asset declarations and upstream hashes cannot silently drift', t => {
  for (const mutate of [
    (m: Record<string, unknown>) => { m.format = 'invented-format'; },
    (m: Record<string, unknown>) => { (m.assets as Record<string, unknown>[])[0].path = '../outside.png'; },
    (m: Record<string, unknown>) => { (m.assets as Record<string, unknown>[])[0].id = 'unrelated-asset'; },
    (m: Record<string, unknown>) => { (m.upstream as Record<string, unknown>).fixtureVersion = 99; },
  ]) {
    const root = temporaryPackage(t), manifest = JSON.parse(read(root, 'package-manifest.json').toString('utf8'));
    mutate(manifest); writeFileSync(join(root, 'package-manifest.json'), JSON.stringify(manifest));
    fails(() => verifyEnrichedSerumPackage(root), 'EV_MANIFEST_INVALID');
  }
});
test('EV-N12: repinned context assets must correspond exactly to the packaged manifest hero', t => {
  for (const mutate of [
    (c: GenerationContextView) => { c.assets[0].reference = { kind: 'package-relative', path: 'assets/other-hero.png' }; },
    (c: GenerationContextView) => { c.assets[0].id = 'different-context-hero'; },
    (c: GenerationContextView) => { c.assets[0].mediaType = 'image/jpeg'; },
    (c: GenerationContextView) => { c.assets[0].reference = { kind: 'backend-asset', assetId: c.assets[0].id }; },
    (c: GenerationContextView) => { c.assets.push({ ...c.assets[0], id: 'extra-gallery', role: 'gallery', required: false }); },
  ]) {
    const root = temporaryPackage(t); repinContext(root, mutate);
    assert.equal(inspectGenerationContext(loadContext(root)).contractReady, true);
    fails(() => verifyEnrichedSerumPackage(root), 'EV_ASSET_DECLARATION');
  }
});
