import assert from 'node:assert/strict';
import { test } from 'node:test';
import goldenContext from './fixtures/generation-context-v1/serum-minimal/generation-context.json';
import { sha256, validateGenerationContext } from '../src/local-foundation/context';
import { groundProduct } from '../src/local-foundation/product-grounding';
import { LocalFoundationError, type GenerationContextView, type ProductAttribute, type ProductGroundingInput,
  type SourceAssertion } from '../src/local-foundation/types';

const ingredientNames = ['Tetrahexyldecyl Ascorbate', 'Acetyl Zingerone', 'Ferulic Acid',
  'Hyaluronic Acid complex', 'Vitamin E', 'Phytic Acid'];

/** Isolated typed upstream doubles, not evidence of PNG decoding, image recognition or S01/S02 acceptance. */
function scenario(): ProductGroundingInput {
  const context = structuredClone(goldenContext) as GenerationContextView;
  const sourceBytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1]);
  const referencePng = Uint8Array.from([...sourceBytes, 2]), maskPng = Uint8Array.from([...sourceBytes, 3]);
  context.assets[0].sha256 = sha256(sourceBytes);
  context.profile.facts.ingredients = [...ingredientNames];
  context.profile.facts.benefits = ['Supports brighter-looking skin'];
  context.profile.facts.targetAudience = 'All skin types';
  context.profile.facts.missingFields = ['claims'];
  // Existing canonical extraction emits singular evidence labels, and no targetAudience row.
  for (const [field, values] of [['ingredient', ingredientNames], ['benefit', context.profile.facts.benefits]] as const) {
    for (const value of values) context.profile.facts.evidence.push({ field, value, source: 'product-input' });
  }
  // Mutable detached doubles let negative cases corrupt stage metadata intentionally.
  // The real factory freezes its own context, identity and wrapper.
  const validated = structuredClone(validateGenerationContext(context));
  const attributes: Record<ProductAttribute, string> = { productName: context.profile.facts.name,
    branding: 'IMAGE MD', bottleColor: 'amber', capColor: 'black', labelColor: 'blue-purple', bottleShape: 'cylindrical glass bottle' };
  const assertions: SourceAssertion[] = [
    { id: 'name', field: 'name', value: context.profile.facts.name, sourceStatement: context.profile.facts.name,
      sourceId: 'seller', classification: 'identity', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false },
    ...ingredientNames.map((value, i): SourceAssertion => ({ id: 'ingredient-' + i, field: 'ingredients', value,
      sourceStatement: value, sourceId: 'seller', classification: 'seller-listed-ingredient', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false })),
    { id: 'benefit', field: 'benefits', value: context.profile.facts.benefits[0], sourceStatement: 'Helps brighten the appearance of skin',
      sourceId: 'seller', classification: 'seller-marketing-benefit', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false },
    { id: 'audience', field: 'targetAudience', value: context.profile.facts.targetAudience, sourceStatement: 'All skin types',
      sourceId: 'seller', classification: 'seller-skin-type', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false },
  ];
  const alpha = { min: 0, max: 255, transparentPixels: 1, opaquePixels: 3, partialPixels: 0 };
  return { validated,
    intake: { stage: 'S01', status: 'PASS', context: structuredClone(validated.identity), diagnostics: [], assets: [{
      id: context.assets[0].id, role: 'hero', sourceReference: 'injected-source', sha256: sha256(sourceBytes),
      byteLength: sourceBytes.byteLength, mediaType: 'image/png', metadata: { width: 2, height: 2, channels: 4, hasAlpha: true, format: 'png' },
      alpha, bytes: sourceBytes,
    }] },
    prepared: { stage: 'S02', status: 'PASS', sourceAssetId: context.assets[0].id, sourceSha256: sha256(sourceBytes),
      width: 720, height: 1280, referencePng, maskPng, imageSha256: sha256(referencePng), maskSha256: sha256(maskPng),
      alpha: { min: 0, max: 255, transparentPixels: 512000, opaquePixels: 409600, partialPixels: 0 }, diagnostics: [],
      transform: { sourceWidth: 2, sourceHeight: 2, orientedWidth: 2, orientedHeight: 2, foreground: { left: 0, top: 0, width: 2, height: 2 },
        scale: 320, resizedWidth: 640, resizedHeight: 640, offsetX: 40, offsetY: 320, outputWidth: 720, outputHeight: 1280,
        padding: 40, alphaThreshold: 0, orientationApplied: false }, tool: { name: 'typed-test-double', version: '1' } },
    evidence: { format: 'recut-product-research-evidence-v1', fixtureId: validated.identity.fixtureId!, fixtureVersion: validated.identity.fixtureVersion!,
      contextSha256: validated.identity.contextSha256, heroSha256: sha256(sourceBytes), sources: [
        { id: 'seller', kind: 'user-transcribed-seller-listing', description: 'User screenshot transcription', originalBinaryAvailable: false,
          independentlyVerified: false, limitations: ['Original screenshot binary unavailable; summary ends in an ellipsis.'] },
        { id: 'photo', kind: 'user-supplied-photo', description: 'Fixture product appearance reference', originalBinaryAvailable: true,
          independentlyVerified: false, limitations: ['Visual annotations only; external usage rights unverified.'] },
      ], assertions, ingredientList: { completeness: 'PARTIAL', sourceId: 'seller', note: 'Seller summary ends in ellipsis; not complete INCI.' },
      formulaVersion: { status: 'UNRESOLVED', sourceIds: ['seller'], note: 'Packaging family does not establish exact formulation equivalence.' },
      packagingReference: { assetSha256: sha256(sourceBytes), attributes, observationSource: 'photo' },
      limitations: ['No clinical verification or creative approval.'] },
    observations: { source: Object.entries(attributes).map(([attribute, value]) => ({ attribute: attribute as ProductAttribute, value,
      source: { kind: 'fixture-annotation', id: 'photo', assetSha256: sha256(sourceBytes) } })),
    prepared: Object.entries(attributes).map(([attribute, value]) => ({ attribute: attribute as ProductAttribute, value,
      source: { kind: 'fixture-annotation', id: 'photo', assetSha256: sha256(referencePng) } })) },
  };
}

function rebind(input: ProductGroundingInput) {
  input.validated = structuredClone(validateGenerationContext(input.validated.context));
  input.intake.context = structuredClone(input.validated.identity);
  input.evidence!.contextSha256 = input.validated.identity.contextSha256;
}
const rejects = (input: ProductGroundingInput, code: string) => assert.throws(() => groundProduct(input),
  error => error instanceof LocalFoundationError && error.code === code);

test('S03-P01 matching identity and annotated packaging preserves independent creative uncertainty', () => {
  const result = groundProduct(scenario());
  assert.ok(result.comparisons.every(item => item.status === 'MATCH'));
  assert.equal(result.comparisons.find(item => item.attribute === 'productName')?.sourceValue, goldenContext.profile.facts.name);
  assert.equal(result.readiness, 'NEEDS_REVIEW'); assert.equal(result.executionReady, false);
  assert.equal(result.formulaVersionStatus, 'UNRESOLVED'); assert.equal(result.sourceFacts.ingredients.length, 6);
  assert.equal(result.unsupportedClaims[0].verification, 'SOURCE_EXTRACTED');
  assert.equal(result.observations.source[0].source.kind, 'fixture-annotation');
  assert.ok(result.creativeUseRestrictions.some(value => value.includes('not automatic image recognition')));
});

for (const [attribute, wrong] of [['bottleColor', 'green'], ['capColor', 'white'], ['labelColor', 'red'],
  ['productName', 'Another serum'], ['branding', 'OTHER'], ['bottleShape', 'square jar']] as const) {
  test(`S03-N01 ${attribute} contradiction blocks before and after preparation`, () => {
    for (const stage of ['source', 'prepared'] as const) {
      const input = scenario(); input.observations[stage].find(item => item.attribute === attribute)!.value = wrong;
      const result = groundProduct(input); assert.equal(result.readiness, 'BLOCKED');
      assert.equal(result.comparisons.find(item => item.attribute === attribute)!.status, 'CONTRADICTION');
      assert.ok(result.contradictions.some(item => item.code === 'LF_ATTRIBUTE_CONTRADICTION'));
    }
  });
}

test('S03-N02 missing observations are UNKNOWN, not contradictions or a fabricated match', () => {
  const input = scenario(); input.observations = { source: [], prepared: [] };
  const result = groundProduct(input); assert.equal(result.readiness, 'NEEDS_REVIEW');
  assert.ok(result.comparisons.every(item => item.status === 'UNKNOWN' && item.sourceValue === null));
  assert.deepEqual(result.contradictions, []);
});
test('S03-N03 absent source evidence cannot yield READY', () => {
  const input = scenario(); delete input.evidence;
  const result = groundProduct(input); assert.equal(result.readiness, 'NEEDS_REVIEW');
  assert.ok(result.unknowns.some(item => item.code === 'LF_SOURCE_EVIDENCE_MISSING'));
});
test('S03-N04 source-extracted benefits and claims are not automatically approved', () => {
  const input = scenario(), value = 'Clinically verified 99% improvement';
  input.validated.context.profile.facts.claims.push(value);
  input.validated.context.profile.facts.evidence.push({ field: 'claim', value, source: 'user-claim' });
  input.evidence!.assertions.push({ id: 'unverified-clinical', field: 'claims', value, sourceStatement: value,
    sourceId: 'seller', classification: 'seller-marketing-benefit', verification: 'SOURCE_EXTRACTED', creativeUseApproved: true });
  rebind(input);
  const result = groundProduct(input); assert.equal(result.readiness, 'NEEDS_REVIEW');
  assert.deepEqual(result.unsupportedClaims.map(item => item.id), ['benefit', 'unverified-clinical']);
  assert.ok(result.creativeUseRestrictions.some(item => item.includes('unverified-clinical')));
});
test('S03-N05 formulation ambiguity remains unresolved; explicit mismatch blocks', () => {
  const input = scenario(); assert.ok(groundProduct(input).unknowns.some(item => item.code === 'LF_FORMULA_VERSION_UNRESOLVED'));
  input.evidence!.formulaVersion.status = 'MISMATCH';
  const result = groundProduct(input); assert.equal(result.readiness, 'BLOCKED'); assert.equal(result.formulaVersionStatus, 'MISMATCH');
});
test('S03-N06 contradictory source assertions cannot be attached to a different declared fact', () => {
  const input = scenario(); input.evidence!.assertions[0].value = 'Different product';
  rejects(input, 'LF_GROUNDING_ASSERTION_FACT_MISMATCH');
});
test('S03-N07 null UNKNOWN is distinct from an observed literal false value', () => {
  const input = scenario(), observation = input.observations.prepared.find(item => item.attribute === 'bottleColor')!;
  observation.value = null;
  assert.equal(groundProduct(input).comparisons.find(item => item.attribute === 'bottleColor')!.status, 'UNKNOWN');
  observation.value = 'false';
  assert.equal(groundProduct(input).comparisons.find(item => item.attribute === 'bottleColor')!.status, 'CONTRADICTION');
  (observation as unknown as { value: boolean }).value = false;
  rejects(input, 'LF_GROUNDING_OBSERVATION_SOURCE_INVALID');
});
test('S03-P02 empty ingredients and claims stay empty and never imply absence or approval', () => {
  const input = scenario(); input.validated.context.profile.facts.ingredients = [];
  input.evidence!.assertions = input.evidence!.assertions.filter(item => item.field !== 'ingredients'); rebind(input);
  const result = groundProduct(input); assert.deepEqual(result.sourceFacts.ingredients, []); assert.deepEqual(result.sourceFacts.claims, []);
  assert.equal(result.readiness, 'NEEDS_REVIEW'); assert.ok(result.unknowns.some(item => item.code === 'LF_INGREDIENTS_UNKNOWN'));
});
test('S03-N08 validated context and intake identity mismatch is a stable error', () => {
  const input = scenario(); input.intake.context.productId = 'other'; rejects(input, 'LF_GROUNDING_INTAKE_MISMATCH');
  const forged = scenario(); forged.validated.identity.profileVersion++; rejects(forged, 'LF_GROUNDING_CONTEXT_IDENTITY_MISMATCH');
});
test('S03-N09 sidecar exact context, hero and research fixture identities are mandatory', () => {
  for (const change of [(input: ProductGroundingInput) => { input.evidence!.contextSha256 = 'a'.repeat(64); },
    (input: ProductGroundingInput) => { input.evidence!.heroSha256 = 'b'.repeat(64); },
    (input: ProductGroundingInput) => { input.evidence!.fixtureId = 'other'; },
    (input: ProductGroundingInput) => { input.evidence!.fixtureVersion++; }]) {
    const input = scenario(); change(input); rejects(input, 'LF_GROUNDING_EVIDENCE_IDENTITY_MISMATCH');
  }
});
test('S03-N10 observation source IDs and exact source/prepared hashes cannot be substituted', () => {
  for (const stage of ['source', 'prepared'] as const) {
    const input = scenario(); input.observations[stage][0].source.id = 'undeclared';
    rejects(input, 'LF_GROUNDING_OBSERVATION_SOURCE_INVALID');
    const swapped = scenario(); swapped.observations[stage][0].source.assetSha256 = 'a'.repeat(64);
    rejects(swapped, 'LF_GROUNDING_OBSERVATION_SOURCE_INVALID');
  }
});
test('S03-N11 intake bytes, media metadata and prepared/mask byte hashes remain bound', () => {
  const source = scenario(); source.intake.assets[0].bytes[0]++; rejects(source, 'LF_GROUNDING_SOURCE_MISMATCH');
  const media = scenario(); media.intake.assets[0].metadata.format = 'jpeg'; rejects(media, 'LF_GROUNDING_MEDIA_METADATA_INVALID');
  for (const key of ['referencePng', 'maskPng'] as const) {
    const input = scenario(); input.prepared[key][0]++; rejects(input, 'LF_GROUNDING_PREPARED_MISMATCH');
  }
  const dimensions = scenario(); dimensions.prepared.transform.outputWidth++;
  rejects(dimensions, 'LF_GROUNDING_MEDIA_METADATA_INVALID');
});
test('S03-N12 packaging reference and assertion source coherence are enforced', () => {
  const packaging = scenario(); packaging.evidence!.packagingReference.observationSource = 'missing';
  rejects(packaging, 'LF_GROUNDING_PACKAGING_REFERENCE_INVALID');
  const assertion = scenario(); assertion.evidence!.assertions[0].sourceId = 'missing'; rejects(assertion, 'LF_GROUNDING_ASSERTION_INVALID');
  const canonical = scenario(); canonical.validated.context.profile.facts.evidence = []; rebind(canonical);
  rejects(canonical, 'LF_GROUNDING_ASSERTION_FACT_MISMATCH');
});
test('S03-N13 duplicate observations and false independent-verification declarations fail closed', () => {
  const input = scenario(); input.observations.source.push(structuredClone(input.observations.source[0]));
  rejects(input, 'LF_GROUNDING_OBSERVATION_DUPLICATE');
  const verification = scenario(); verification.evidence!.assertions[0].verification = 'INDEPENDENTLY_VERIFIED';
  rejects(verification, 'LF_GROUNDING_ASSERTION_VERIFICATION_INVALID');
  const formula = scenario(); formula.evidence!.formulaVersion.status = 'VERIFIED'; rejects(formula, 'LF_GROUNDING_FORMULA_VERIFICATION_INVALID');
});
test('S03-N14 unknown runtime evidence metadata never returns READY', () => {
  const input = scenario(); (input.evidence!.formulaVersion as unknown as { status: string }).status = 'MAGIC';
  rejects(input, 'LF_GROUNDING_EVIDENCE_INVALID');
  assert.throws(() => groundProduct(null as unknown as ProductGroundingInput), LocalFoundationError);
});
test('S03-N15 skin-type source assertion uses canonical value without an invented capability evidence row', () => {
  const input = scenario();
  assert.ok(!input.validated.context.profile.facts.evidence.some(item => item.field === 'targetAudience'));
  const result = groundProduct(input); assert.equal(result.readiness, 'NEEDS_REVIEW');
  assert.ok(result.creativeUseRestrictions.some(value => value.includes('targetAudience')));
  input.evidence!.assertions.find(item => item.field === 'targetAudience')!.value = 'Sensitive skin only';
  rejects(input, 'LF_GROUNDING_ASSERTION_FACT_MISMATCH');
});
test('S03-N16 malformed technical PASS metadata cannot be promoted to READY', () => {
  for (const change of [(input: ProductGroundingInput) => { input.prepared.transform.scale = Number.NaN; },
    (input: ProductGroundingInput) => { input.prepared.alpha.partialPixels = -1; },
    (input: ProductGroundingInput) => { input.prepared.transform.foreground.width = 100; },
    (input: ProductGroundingInput) => { input.prepared.transform.padding = -1; },
    (input: ProductGroundingInput) => { input.prepared.diagnostics.push({ code: 'ERROR', severity: 'error', message: 'upstream failure' }); }]) {
    const input = scenario(); change(input); rejects(input, 'LF_GROUNDING_MEDIA_METADATA_INVALID');
  }
});
test('S03-N17 novel USPs cannot bypass source and claim review through a derived facts field', () => {
  const input = scenario(); input.validated.context.profile.facts.usps.push('Clinically proven 99% improvement'); rebind(input);
  const result = groundProduct(input); assert.equal(result.readiness, 'NEEDS_REVIEW');
  assert.ok(result.unknowns.some(item => item.code === 'LF_USP_EVIDENCE_MISSING'));
  assert.ok(result.creativeUseRestrictions.some(value => value.includes('untraced USPs')));
  input.validated.context.profile.facts.usps = [input.validated.context.profile.facts.benefits[0]]; rebind(input);
  const traced = groundProduct(input);
  assert.ok(!traced.unknowns.some(item => item.code === 'LF_USP_EVIDENCE_MISSING'));
  assert.ok(traced.unsupportedClaims.some(item => item.id === 'benefit'));
});
test('S03-N18 a mutated supplied-byte snapshot cannot retain its old context identity and evidence', () => {
  const input = scenario(); input.validated.digestBasis = 'supplied-bytes';
  input.validated.context.profile.facts.usps.push('A newly inserted unsupported USP');
  rejects(input, 'LF_GROUNDING_CONTEXT_SNAPSHOT_MISMATCH');
  const malformed = scenario(); malformed.validated.contextJsonSha256 = 'not-a-sha256';
  rejects(malformed, 'LF_GROUNDING_CONTEXT_SNAPSHOT_MISMATCH');
});
test('S03-P03 supplied-byte identity binding does not pretend to reconstruct original formatting', () => {
  const input = scenario(); input.validated.digestBasis = 'supplied-bytes'; input.validated.identity.contextSha256 = 'a'.repeat(64);
  input.intake.context = structuredClone(input.validated.identity); input.evidence!.contextSha256 = 'a'.repeat(64);
  assert.equal(groundProduct(input).context.contextSha256, 'a'.repeat(64));
  input.validated.digestBasis = 'json-serialization'; rejects(input, 'LF_GROUNDING_CONTEXT_HASH_MISMATCH');
});
test('S03-P04 input immutability, detached output and deterministic repeated results', () => {
  const input = scenario(), before = structuredClone(input), first = groundProduct(input);
  assert.deepEqual(input, before); assert.deepEqual(groundProduct(input), first);
  first.sourceFacts.ingredients.push('not an input mutation'); first.observations.source[0].value = 'mutated output';
  assert.deepEqual(input, before); assert.notDeepEqual(groundProduct(input), first);
});
test('S03-P05 explicit independently verified inputs may be technically READY without business authorization', () => {
  const input = scenario(); input.evidence!.sources.forEach(source => {
    source.kind = 'official-manufacturer'; source.independentlyVerified = true; source.originalBinaryAvailable = true; source.limitations = [];
  });
  input.evidence!.assertions.forEach(assertion => { assertion.verification = 'INDEPENDENTLY_VERIFIED'; assertion.creativeUseApproved = true; });
  input.evidence!.ingredientList.completeness = 'COMPLETE'; input.evidence!.formulaVersion.status = 'VERIFIED'; input.evidence!.limitations = [];
  const result = groundProduct(input); assert.equal(result.readiness, 'READY'); assert.equal(result.executionReady, false);
  assert.ok(result.creativeUseRestrictions.some(value => value.includes('not automatic image recognition or backend approval')));
});
