import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { extractProductFacts } from '../capabilities/product-intelligence';
import { generateCreativeAngles } from '../capabilities/creative-angle-generation';
import { DeterministicControlScriptProvider, generateControlScript, type ControlScriptInput } from '../capabilities/control-script-generation';
import { inspectGenerationContext } from '../../contracts/generation-context';
import { validateContract } from '../../contracts/runtime';
import type { GenerationContextView, ProductResearchEvidence, SourceAssertion } from '../src/local-foundation/types';

export const ENRICHED_FIXTURE_ROOT = fileURLToPath(new URL('./fixtures/generation-context-v1/serum-enriched-v2/', import.meta.url));
export const ORIGINAL_FIXTURE_ROOT = fileURLToPath(new URL('./fixtures/generation-context-v1/serum-minimal/', import.meta.url));
export const ENRICHED_FIXTURE_TIME = '2026-10-27T00:00:00.000Z';
export const ENRICHED_FIXTURE_ID = 'serum-enriched-v2';
export const FROZEN_SCHEMA_DIGEST = '3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72';
export const ORIGINAL_FILE_HASHES = {
  'generation-context.json': 'c9cc75fe6676785b7d287321675b121190dedeaee74951879c6e1e57b26d8a67',
  'package-manifest.json': 'a50c28f6daed448f889ba0165277f154fb1d87dd21ca7a047c783e11a2dcb245',
  'assets/product-hero.png': '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc',
} as const;
export const LISTING_SOURCE_ID = 'user-transcribed-seller-listing-v2';
export const PHOTO_SOURCE_ID = 'user-supplied-image-md-photo-v1';
export const LISTED_INGREDIENTS = ['Tetrahexyldecyl Ascorbate', 'Acetyl Zingerone', 'Ferulic Acid',
  'Hyaluronic Acid complex', 'Vitamin E', 'Phytic Acid'] as const;
export const LISTED_MARKETING_BENEFITS = ['Helps brighten/lighten the appearance of skin.',
  'Supports improvement in the appearance of wrinkles.'] as const;
export const LISTED_SKIN_TYPE = 'All skin types.';
export const ENRICHED_PRODUCT_INPUT: Parameters<typeof extractProductFacts>[0] = {
  taskId: 'golden-serum-profile-job-v2', input: {
    name: 'IMAGE MD restoring power-C serum', brand: 'IMAGE MD', category: 'Skincare', productType: 'Serum',
    description: 'Ảnh serum do người dùng cung cấp cho nghiên cứu offline: chai màu hổ phách, nắp ống nhỏ giọt đen, nhãn xanh tím ghi IMAGE MD và restoring power-C serum. Tên trên nhãn không xác minh thành phần hoặc hiệu quả.',
    benefits: [...LISTED_MARKETING_BENEFITS], ingredients: [...LISTED_INGREDIENTS], claims: [],
    targetAudience: LISTED_SKIN_TYPE,
  },
};

const hash = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const bytesOf = (value: unknown): Buffer => Buffer.from(JSON.stringify(value), 'utf8');
const EXCLUDED_CREATIVE_FIELDS = ['profile.facts.benefits', 'profile.facts.usps', 'profile.facts.ingredients',
  'profile.facts.claims', 'profile.facts.targetAudience', 'profile.facts.evidence[benefit|ingredient|claim]'];
const PROJECTION_POLICY = 'creative-safe-source-projection-v1: retain supplied source facts in the full Profile, but exclude unapproved seller benefits, USPs, ingredients, claims, skin-type targeting and their evidence from Angle generation; no clinical or formula equivalence is inferred.';

export class EnrichedFixtureError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'EnrichedFixtureError'; }
}
function requireFixture(condition: unknown, code: string): asserts condition {
  if (!condition) throw new EnrichedFixtureError(code);
}

export function assertOriginalFixturePreserved(): void {
  for (const [path, expected] of Object.entries(ORIGINAL_FILE_HASHES))
    requireFixture(hash(readFileSync(resolve(ORIGINAL_FIXTURE_ROOT, path))) === expected, 'EV_ORIGINAL_FIXTURE_CHANGED');
}

/** Research view only; it does not mutate or approve the complete source Profile. */
export function creativeSafeFacts(facts: ControlScriptInput['profile']['facts']) {
  const safe = structuredClone(facts);
  safe.benefits = []; safe.usps = []; safe.ingredients = []; safe.claims = [];
  delete safe.targetAudience;
  safe.evidence = safe.evidence.filter(item => !['benefit', 'ingredient', 'claim'].includes(item.field));
  safe.missingFields = [...new Set([...safe.missingFields, 'benefits', 'ingredients', 'claims', 'targetAudience'])];
  return safe;
}

function sourceAssertions(): SourceAssertion[] {
  return [
    { id: 'listing-product-name', field: 'name', value: ENRICHED_PRODUCT_INPUT.input.name,
      sourceStatement: 'IMAGE MD Restoring Power-C Serum.', sourceId: LISTING_SOURCE_ID,
      classification: 'identity', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false },
    ...LISTED_INGREDIENTS.map((value, index): SourceAssertion => ({ id: 'listing-ingredient-' + (index + 1),
      field: 'ingredients', value, sourceStatement: value + '.', sourceId: LISTING_SOURCE_ID,
      classification: 'seller-listed-ingredient', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false })),
    ...LISTED_MARKETING_BENEFITS.map((value, index): SourceAssertion => ({ id: 'listing-benefit-' + (index + 1),
      field: 'benefits', value, sourceStatement: value, sourceId: LISTING_SOURCE_ID,
      classification: 'seller-marketing-benefit', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false })),
    { id: 'listing-skin-types', field: 'targetAudience', value: LISTED_SKIN_TYPE,
      sourceStatement: LISTED_SKIN_TYPE, sourceId: LISTING_SOURCE_ID,
      classification: 'seller-skin-type', verification: 'SOURCE_EXTRACTED', creativeUseApproved: false },
  ];
}

/** Author this new revision only; original P0-C files and contracts remain immutable. */
export async function buildEnrichedSerumFixture() {
  assertOriginalFixturePreserved();
  const original = JSON.parse(readFileSync(resolve(ORIGINAL_FIXTURE_ROOT, 'generation-context.json'), 'utf8')) as GenerationContextView;
  const product = await extractProductFacts(structuredClone(ENRICHED_PRODUCT_INPUT));
  const profile: ControlScriptInput['profile'] = { ...structuredClone(original.profile),
    id: 'golden-serum-profile-v2', version: 2, facts: product.facts,
    provenance: { ...product.provenance, createdAt: ENRICHED_FIXTURE_TIME },
    status: 'approved', confirmedAt: ENRICHED_FIXTURE_TIME };
  const setup = structuredClone(original.setup) as ControlScriptInput['setup'];
  const angleInput = { taskId: 'golden-serum-angle-job-v2', projectId: original.projectId,
    profile: { id: profile.id, version: profile.version, facts: creativeSafeFacts(profile.facts) }, setup };
  const generatedAngles = await generateCreativeAngles(angleInput);
  const index = generatedAngles.candidates.findIndex(candidate => candidate.angleType === 'demo');
  requireFixture(index >= 0, 'EV_DEMO_ANGLE_MISSING');
  const angle: ControlScriptInput['angle'] = { ...structuredClone(original.selectedAngle),
    id: 'golden-serum-angle-v2', profileId: profile.id, generationId: angleInput.taskId,
    batch: 2, position: index + 1, status: 'selected', confirmedAt: ENRICHED_FIXTURE_TIME,
    candidate: generatedAngles.candidates[index],
    provenance: { ...generatedAngles.provenance, createdAt: ENRICHED_FIXTURE_TIME } };
  const scriptInput: ControlScriptInput = { schemaVersion: 'control-script-v1', taskId: 'golden-serum-script-job-v2',
    projectId: original.projectId, profile, setup, angle };
  const script = await generateControlScript(scriptInput,
    new DeterministicControlScriptProvider(() => new Date(ENRICHED_FIXTURE_TIME)));
  requireFixture(isDeepStrictEqual(script.content, original.approvedScript.content), 'EV_STORYBOARD_CHANGED');
  const context: GenerationContextView = { ...structuredClone(original), pinnedAt: ENRICHED_FIXTURE_TIME,
    source: { kind: 'research-fixture', approvalBasis: 'fixture-simulation', fixtureId: ENRICHED_FIXTURE_ID, fixtureVersion: 2 },
    profile, setup, selectedAngle: angle,
    approvedScript: { ...structuredClone(original.approvedScript), id: 'golden-serum-script-v2', version: 2,
      revision: 1, parentScriptId: original.approvedScript.id, status: 'approved',
      context: { profileId: profile.id, profileVersion: profile.version, setupId: setup.id, setupVersion: setup.version,
        angleId: angle.id, angleBatch: angle.batch, angleGenerationId: angle.generationId,
        contextDigest: hash(JSON.stringify(['control-script-v1', original.projectId, profile.id, profile.version,
          setup.id, setup.version, angle.id, angle.batch, angle.generationId])) },
      content: script.content, jobId: scriptInput.taskId, provenance: script.provenance, userEdited: false,
      createdAt: ENRICHED_FIXTURE_TIME, updatedAt: ENRICHED_FIXTURE_TIME, confirmedAt: ENRICHED_FIXTURE_TIME } };
  validateContract('GenerationContextV1', context);
  requireFixture(inspectGenerationContext(context).contractReady, 'EV_CONTEXT_NOT_READY');
  const contextBytes = bytesOf(context), hero = readFileSync(resolve(ORIGINAL_FIXTURE_ROOT, 'assets/product-hero.png'));
  const evidence: ProductResearchEvidence = {
    format: 'recut-product-research-evidence-v1', fixtureId: ENRICHED_FIXTURE_ID, fixtureVersion: 2,
    contextSha256: hash(contextBytes), heroSha256: hash(hero),
    sources: [
      { id: LISTING_SOURCE_ID, kind: 'user-transcribed-seller-listing',
        description: 'User-provided product-listing screenshot transcription in the orchestration prompt, attachment 86139054-043f-4a27-9f70-4cd318cd526b, 2026-10-27.',
        originalBinaryAvailable: false, independentlyVerified: false,
        limitations: ['Original screenshot binary is unavailable locally; no screenshot ingestion or OCR was performed.',
          'Seller-listed statements are supplied assertions, not independent clinical or manufacturer evidence.'] },
      { id: PHOTO_SOURCE_ID, kind: 'user-supplied-photo',
        description: 'Original IMAGE MD hero retained from the user-authorized P0-C package with identical SHA-256.',
        originalBinaryAvailable: true, independentlyVerified: false,
        limitations: ['Visible packaging supports identity/appearance only, not exact formula or efficacy.',
          'User authorized offline research; external ownership, licence, training and production export rights remain unverified.'] },
    ],
    assertions: sourceAssertions(),
    ingredientList: { completeness: 'PARTIAL', sourceId: LISTING_SOURCE_ID,
      note: 'The user reports an ellipsis after the seller-listed ingredient summary. This is not a complete or independently verified INCI list.' },
    formulaVersion: { status: 'UNRESOLVED', sourceIds: [LISTING_SOURCE_ID, PHOTO_SOURCE_ID],
      note: 'TODO VERIFY: product-family similarity does not establish equivalence to this amber-bottle/blue-purple-label formulation. No official manufacturer/version source was supplied or fetched; concentrations and any reformulation relationship remain unknown.' },
    packagingReference: { assetSha256: hash(hero), observationSource: PHOTO_SOURCE_ID,
      attributes: { productName: profile.facts.name, bottleColor: 'amber', capColor: 'black',
        labelColor: 'blue-purple', branding: 'IMAGE MD', bottleShape: 'cylindrical' } },
    creativeProjection: { policy: PROJECTION_POLICY, angleInputDigest: generatedAngles.provenance.inputDigest,
      excludedFields: [...EXCLUDED_CREATIVE_FIELDS] },
    limitations: ['All Profile/Setup/Angle/Script approvals are research fixture simulations, not backend authorization.',
      'Marketing benefits and all-skin-types targeting are not approved for creative use; the preserved Script uses neither.',
      'The original screenshot binary is unavailable; transcription is traceable only to the supplied prompt context.',
      'No rating, review count, retail price, causal performance, clinical proof, concentration or complete INCI is inferred.'],
  };
  validateEnrichedEvidence(evidence, context, hash(contextBytes));
  const evidenceBytes = bytesOf(evidence);
  const manifest = { format: 'recut-golden-fixture-v1', fixtureId: ENRICHED_FIXTURE_ID, fixtureVersion: 2,
    researchOnly: true, approvalBasis: 'fixture-simulation', schemaVersion: 'generation-context-v1',
    schemaReference: 'contracts/schemas/generation-context-v1.json', schemaSemanticSha256: FROZEN_SCHEMA_DIGEST,
    encoding: 'UTF-8 compact JSON without BOM or terminating newline',
    context: { path: 'generation-context.json', mediaType: 'application/json', bytes: contextBytes.length, sha256: hash(contextBytes) },
    evidence: { path: 'evidence.json', format: evidence.format, bytes: evidenceBytes.length, sha256: hash(evidenceBytes) },
    assets: [{ id: context.assets[0].id, role: 'hero', path: 'assets/product-hero.png', mediaType: 'image/png',
      bytes: hero.length, width: 2000, height: 2000, sha256: hash(hero) }],
    upstream: { fixtureId: 'serum-minimal', fixtureVersion: 1, exactFileSha256: ORIGINAL_FILE_HASHES },
    provenance: { sourceKind: 'user-transcribed-listing-and-user-photo', assetSynthetic: false,
      fixtureTimestamp: ENRICHED_FIXTURE_TIME, approvalsSimulated: true, externalRightsVerified: false,
      contextBuilder: 'ai/evaluation/build-enriched-serum-fixture.ts',
      assetCopyReason: 'Canonical package-relative containment prohibits sibling traversal; this package carries an identical byte copy of the original hero.',
      limitations: evidence.limitations },
  };
  return { context, evidence, manifest };
}

/** This fixture-specific assertion check is research metadata validation, not another wire schema. */
export function validateEnrichedEvidence(evidence: ProductResearchEvidence, context: GenerationContextView, contextSha256: string): void {
  requireFixture(evidence?.format === 'recut-product-research-evidence-v1' && evidence.fixtureId === ENRICHED_FIXTURE_ID
    && evidence.fixtureVersion === 2 && evidence.contextSha256 === contextSha256
    && evidence.heroSha256 === ORIGINAL_FILE_HASHES['assets/product-hero.png'], 'EV_EVIDENCE_BINDING');
  requireFixture(Array.isArray(evidence.sources) && evidence.sources.length === 2
    && evidence.sources.some(source => source && source.id === LISTING_SOURCE_ID && source.kind === 'user-transcribed-seller-listing' && !source.originalBinaryAvailable)
    && evidence.sources.some(source => source && source.id === PHOTO_SOURCE_ID && source.kind === 'user-supplied-photo' && source.originalBinaryAvailable)
    && evidence.sources.every(source => source && source.independentlyVerified === false && source.url === undefined
      && Array.isArray(source.limitations) && source.limitations.length > 0), 'EV_SOURCE_PROVENANCE');
  requireFixture(Array.isArray(evidence.assertions) && evidence.assertions.every(assertion => assertion && assertion.creativeUseApproved === false), 'EV_CLAIM_PROMOTION');
  requireFixture(isDeepStrictEqual(evidence.assertions, sourceAssertions()), 'EV_ASSERTION_TRACE');
  requireFixture(evidence.ingredientList?.completeness === 'PARTIAL' && evidence.ingredientList.sourceId === LISTING_SOURCE_ID
    && /ellipsis/.test(evidence.ingredientList.note), 'EV_INGREDIENT_COMPLETENESS');
  requireFixture(evidence.formulaVersion?.status === 'UNRESOLVED'
    && isDeepStrictEqual(evidence.formulaVersion.sourceIds, [LISTING_SOURCE_ID, PHOTO_SOURCE_ID]), 'EV_FORMULA_UNRESOLVED');
  requireFixture(evidence.packagingReference?.assetSha256 === evidence.heroSha256
    && evidence.packagingReference.observationSource === PHOTO_SOURCE_ID, 'EV_PACKAGING_REFERENCE');
  const angleInput = { taskId: context.selectedAngle.generationId, projectId: context.projectId,
    profile: { id: context.profile.id, version: context.profile.version, facts: creativeSafeFacts(context.profile.facts) }, setup: context.setup };
  requireFixture(evidence.creativeProjection?.policy === PROJECTION_POLICY
    && isDeepStrictEqual(evidence.creativeProjection.excludedFields, EXCLUDED_CREATIVE_FIELDS)
    && evidence.creativeProjection.angleInputDigest === hash(bytesOf(angleInput))
    && context.selectedAngle.provenance.inputDigest === evidence.creativeProjection.angleInputDigest, 'EV_CREATIVE_PROJECTION');
  const scriptInput = { schemaVersion: 'control-script-v1', taskId: context.approvedScript.jobId,
    projectId: context.projectId, profile: context.profile, setup: context.setup, angle: context.selectedAngle };
  requireFixture(context.profile.provenance.inputDigest === hash(bytesOf(ENRICHED_PRODUCT_INPUT))
    && context.approvedScript.provenance.inputDigest === hash(bytesOf(scriptInput))
    && [context.profile, context.selectedAngle, context.approvedScript].every(artifact => artifact.provenance.simulated
      && artifact.provenance.provider === 'deterministic-local' && artifact.provenance.createdAt === ENRICHED_FIXTURE_TIME), 'EV_PROVENANCE');
  requireFixture(isDeepStrictEqual(context.profile.facts.ingredients, [...LISTED_INGREDIENTS])
    && isDeepStrictEqual(context.profile.facts.benefits, [...LISTED_MARKETING_BENEFITS])
    && context.profile.facts.targetAudience === LISTED_SKIN_TYPE && context.profile.facts.claims.length === 0, 'EV_ASSERTION_TRACE');
}

export function verifyEnrichedSerumPackage(packageRoot = ENRICHED_FIXTURE_ROOT) {
  assertOriginalFixturePreserved();
  const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package-manifest.json'), 'utf8')) as Awaited<ReturnType<typeof buildEnrichedSerumFixture>>['manifest'];
  const contextBytes = readFileSync(resolve(packageRoot, 'generation-context.json'));
  const evidenceBytes = readFileSync(resolve(packageRoot, 'evidence.json'));
  const hero = readFileSync(resolve(packageRoot, 'assets/product-hero.png'));
  requireFixture(manifest.format === 'recut-golden-fixture-v1'
    && manifest.schemaSemanticSha256 === FROZEN_SCHEMA_DIGEST && manifest.schemaVersion === 'generation-context-v1'
    && manifest.schemaReference === 'contracts/schemas/generation-context-v1.json' && manifest.fixtureVersion === 2
    && manifest.fixtureId === ENRICHED_FIXTURE_ID && manifest.researchOnly && manifest.approvalBasis === 'fixture-simulation', 'EV_MANIFEST_INVALID');
  requireFixture(Array.isArray(manifest.assets) && manifest.assets.length === 1 && manifest.assets[0]
    && manifest.assets[0].id === 'golden-serum-hero-v1' && manifest.assets[0].path === 'assets/product-hero.png'
    && manifest.assets[0].role === 'hero' && manifest.assets[0].mediaType === 'image/png'
    && manifest.assets[0].width === 2000 && manifest.assets[0].height === 2000
    && manifest.upstream?.fixtureId === 'serum-minimal' && manifest.upstream.fixtureVersion === 1
    && isDeepStrictEqual(manifest.upstream.exactFileSha256, ORIGINAL_FILE_HASHES), 'EV_MANIFEST_INVALID');
  requireFixture(manifest.context.path === 'generation-context.json' && manifest.context.bytes === contextBytes.length
    && manifest.context.sha256 === hash(contextBytes), 'EV_CONTEXT_HASH');
  requireFixture(manifest.evidence.path === 'evidence.json' && manifest.evidence.bytes === evidenceBytes.length
    && manifest.evidence.sha256 === hash(evidenceBytes), 'EV_EVIDENCE_HASH');
  requireFixture(hero.length === manifest.assets[0].bytes && hash(hero) === ORIGINAL_FILE_HASHES['assets/product-hero.png']
    && manifest.assets[0].sha256 === hash(hero), 'EV_HERO_HASH');
  const context = JSON.parse(contextBytes.toString('utf8')) as GenerationContextView;
  const evidence = JSON.parse(evidenceBytes.toString('utf8')) as ProductResearchEvidence;
  validateContract('GenerationContextV1', context);
  const readiness = inspectGenerationContext(context);
  requireFixture(readiness.contractReady && context.source.kind === 'research-fixture'
    && context.source.fixtureId === ENRICHED_FIXTURE_ID && context.source.fixtureVersion === 2, 'EV_CONTEXT_NOT_READY');
  const declared = context.assets[0], packaged = manifest.assets[0];
  requireFixture(context.assets.length === 1 && declared.id === packaged.id && declared.role === packaged.role
    && declared.mediaType === packaged.mediaType && declared.required === true
    && declared.reference.kind === 'package-relative' && declared.reference.path === packaged.path
    && declared.sha256 === packaged.sha256, 'EV_ASSET_DECLARATION');
  requireFixture(context.assets[0].sha256 === hash(hero), 'EV_HERO_HASH');
  const original = JSON.parse(readFileSync(resolve(ORIGINAL_FIXTURE_ROOT, 'generation-context.json'), 'utf8')) as GenerationContextView;
  requireFixture(isDeepStrictEqual(context.approvedScript.content, original.approvedScript.content)
    && isDeepStrictEqual(context.setup, original.setup), 'EV_STORYBOARD_CHANGED');
  validateEnrichedEvidence(evidence, context, hash(contextBytes));
  return { context, evidence, manifest, contextSha256: hash(contextBytes), evidenceSha256: hash(evidenceBytes),
    heroSha256: hash(hero), contractReady: true as const, executionReady: false as const };
}

export async function writeEnrichedSerumPackage(): Promise<void> {
  const built = await buildEnrichedSerumFixture();
  mkdirSync(resolve(ENRICHED_FIXTURE_ROOT, 'assets'), { recursive: true });
  writeFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'assets/product-hero.png'), readFileSync(resolve(ORIGINAL_FIXTURE_ROOT, 'assets/product-hero.png')));
  writeFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'generation-context.json'), bytesOf(built.context));
  writeFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'evidence.json'), bytesOf(built.evidence));
  writeFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'package-manifest.json'), bytesOf(built.manifest));
  const verified = verifyEnrichedSerumPackage();
  console.log(JSON.stringify({ fixtureId: ENRICHED_FIXTURE_ID, contextSha256: verified.contextSha256,
    evidenceSha256: verified.evidenceSha256, heroSha256: verified.heroSha256 }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await writeEnrichedSerumPackage();
