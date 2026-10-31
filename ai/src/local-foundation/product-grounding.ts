import { isDeepStrictEqual } from 'node:util';
import { sha256, validateGenerationContext } from './context';
import { LocalFoundationError, type Diagnostic, type GroundingComparison, type ProductAttribute,
  type ProductGroundingInput, type ProductGroundingReport, type ProductResearchEvidence,
  type SourceAssertion, type VisualObservation } from './types';

const attributes: ProductAttribute[] = ['productName', 'bottleColor', 'capColor', 'labelColor', 'branding', 'bottleShape'];
const assertionFields = ['name', 'ingredients', 'benefits', 'claims', 'targetAudience'] as const;
const expectedClassification = { name: 'identity', ingredients: 'seller-listed-ingredient',
  benefits: 'seller-marketing-benefit', claims: 'seller-marketing-benefit', targetAudience: 'seller-skin-type' };
const canonicalEvidenceField = { name: 'name', ingredients: 'ingredient', benefits: 'benefit', claims: 'claim', targetAudience: 'targetAudience' };
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const hash = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const same = (left: string, right: string) => normalize(left) === normalize(right);
function requireInput(condition: unknown, code: string): asserts condition {
  if (!condition) throw new LocalFoundationError(code);
}
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);
const positiveInteger = (value: unknown) => Number.isSafeInteger(value) && Number(value) > 0;
const nonnegativeInteger = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
function validAlpha(value: unknown, pixels: number): boolean {
  if (!object(value)) return false;
  const { min, max, transparentPixels, opaquePixels, partialPixels } = value;
  return Number.isSafeInteger(pixels) && [min, max, transparentPixels, opaquePixels, partialPixels].every(nonnegativeInteger)
    && Number(min) <= Number(max) && Number(max) <= 255
    && Number(transparentPixels) + Number(opaquePixels) + Number(partialPixels) === pixels
    && (Number(transparentPixels) === 0 || min === 0) && (Number(opaquePixels) === 0 || max === 255);
}
function validDiagnostics(value: unknown): boolean {
  return Array.isArray(value) && value.every(item => object(item) && text(item.code) && text(item.message)
    && ['info', 'warning'].includes(String(item.severity)) && (item.assetId === undefined || text(item.assetId)));
}
function bytesMatch(bytes: unknown, expected: unknown): boolean {
  return bytes instanceof Uint8Array && bytes.byteLength > 0 && hash(expected) && sha256(bytes) === expected;
}

/** Bind upstream technical results again; a caller cannot promote mismatched stage metadata. */
function validateInputs(input: ProductGroundingInput) {
  requireInput(object(input) && object(input.validated), 'LF_GROUNDING_INPUT_INVALID');
  const { validated, intake, prepared } = input;
  const checked = validateGenerationContext(validated.context);
  requireInput(hash(validated.contextJsonSha256)
    && validated.contextJsonSha256 === sha256(JSON.stringify(validated.context)),
  'LF_GROUNDING_CONTEXT_SNAPSHOT_MISMATCH');
  requireInput(object(validated.identity) && hash(validated.identity.contextSha256)
    && validated.executionReady === false
    && ['supplied-bytes', 'json-serialization'].includes(validated.digestBasis), 'LF_GROUNDING_CONTEXT_IDENTITY_INVALID');
  requireInput(isDeepStrictEqual({ ...validated.identity, contextSha256: checked.identity.contextSha256 }, checked.identity),
    'LF_GROUNDING_CONTEXT_IDENTITY_MISMATCH');
  if (validated.digestBasis === 'json-serialization') requireInput(validated.identity.contextSha256 === checked.identity.contextSha256,
    'LF_GROUNDING_CONTEXT_HASH_MISMATCH');
  requireInput(object(intake) && intake.stage === 'S01' && intake.status === 'PASS'
    && isDeepStrictEqual(intake.context, validated.identity) && Array.isArray(intake.assets)
    && validDiagnostics(intake.diagnostics), 'LF_GROUNDING_INTAKE_MISMATCH');
  const hero = validated.context.assets.find(asset => asset.role === 'hero' && asset.required);
  requireInput(hero && hash(hero.sha256), 'LF_GROUNDING_HERO_MISSING');
  const ids = new Set<string>();
  for (const asset of intake.assets) {
    const declared = validated.context.assets.find(item => item.id === asset?.id);
    requireInput(object(asset) && declared && !ids.has(asset.id)
      && asset.role === declared.role && asset.mediaType === declared.mediaType
      && (declared.sha256 === undefined || asset.sha256 === declared.sha256) && text(asset.sourceReference)
      && bytesMatch(asset.bytes, asset.sha256) && asset.byteLength === asset.bytes.byteLength,
    'LF_GROUNDING_SOURCE_MISMATCH');
    requireInput(object(asset.metadata) && positiveInteger(asset.metadata.width) && positiveInteger(asset.metadata.height)
      && positiveInteger(asset.metadata.channels) && typeof asset.metadata.hasAlpha === 'boolean'
      && ({ png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as Record<string, string>)[asset.metadata.format] === asset.mediaType
      && (asset.metadata.orientation === undefined || positiveInteger(asset.metadata.orientation) && asset.metadata.orientation <= 8)
      && validAlpha(asset.alpha, asset.metadata.width * asset.metadata.height), 'LF_GROUNDING_MEDIA_METADATA_INVALID');
    ids.add(asset.id);
  }
  requireInput(validated.context.assets.filter(asset => asset.required).every(asset => ids.has(asset.id)), 'LF_GROUNDING_SOURCE_MISSING');
  const source = intake.assets.find(asset => asset.id === hero.id);
  requireInput(source && object(prepared) && prepared.stage === 'S02' && prepared.status === 'PASS'
    && prepared.sourceAssetId === hero.id && prepared.sourceSha256 === source.sha256
    && bytesMatch(prepared.referencePng, prepared.imageSha256) && bytesMatch(prepared.maskPng, prepared.maskSha256),
  'LF_GROUNDING_PREPARED_MISMATCH');
  requireInput(positiveInteger(prepared.width) && positiveInteger(prepared.height) && object(prepared.transform)
    && prepared.transform.sourceWidth === source.metadata.width && prepared.transform.sourceHeight === source.metadata.height
    && prepared.transform.outputWidth === prepared.width && prepared.transform.outputHeight === prepared.height
    && validAlpha(prepared.alpha, prepared.width * prepared.height) && validDiagnostics(prepared.diagnostics)
    && object(prepared.tool) && text(prepared.tool.name) && text(prepared.tool.version)
    && source.metadata.hasAlpha && source.alpha.min < 255 && source.alpha.max > 0,
  'LF_GROUNDING_MEDIA_METADATA_INVALID');
  const transform = prepared.transform, bounds = transform.foreground;
  requireInput(object(bounds) && [transform.orientedWidth, transform.orientedHeight, transform.resizedWidth, transform.resizedHeight,
    bounds.width, bounds.height].every(positiveInteger)
    && [bounds.left, bounds.top, transform.offsetX, transform.offsetY, transform.padding, transform.alphaThreshold].every(nonnegativeInteger)
    && Number.isFinite(transform.scale) && transform.scale > 0 && transform.alphaThreshold <= 254
    && typeof transform.orientationApplied === 'boolean'
    && bounds.left + bounds.width <= transform.orientedWidth && bounds.top + bounds.height <= transform.orientedHeight
    && transform.offsetX + transform.resizedWidth <= prepared.width && transform.offsetY + transform.resizedHeight <= prepared.height
    && transform.padding * 2 < Math.min(prepared.width, prepared.height), 'LF_GROUNDING_MEDIA_METADATA_INVALID');
  requireInput(object(input.observations) && Array.isArray(input.observations.source)
    && Array.isArray(input.observations.prepared), 'LF_GROUNDING_OBSERVATIONS_INVALID');
  return source;
}

function validateEvidence(evidence: ProductResearchEvidence, input: ProductGroundingInput, heroSha: string) {
  requireInput(object(evidence) && evidence.format === 'recut-product-research-evidence-v1'
    && evidence.fixtureId === input.validated.identity.fixtureId && evidence.fixtureVersion === input.validated.identity.fixtureVersion
    && evidence.contextSha256 === input.validated.identity.contextSha256 && evidence.heroSha256 === heroSha,
  'LF_GROUNDING_EVIDENCE_IDENTITY_MISMATCH');
  requireInput(Array.isArray(evidence.sources) && Array.isArray(evidence.assertions) && strings(evidence.limitations),
    'LF_GROUNDING_EVIDENCE_INVALID');
  const sources = new Map<string, ProductResearchEvidence['sources'][number]>();
  for (const source of evidence.sources) {
    requireInput(object(source) && text(source.id) && !sources.has(source.id) && text(source.description)
      && ['user-transcribed-seller-listing', 'official-manufacturer', 'user-supplied-photo'].includes(source.kind)
      && typeof source.originalBinaryAvailable === 'boolean' && typeof source.independentlyVerified === 'boolean'
      && strings(source.limitations) && (source.url === undefined || text(source.url)), 'LF_GROUNDING_EVIDENCE_SOURCE_INVALID');
    sources.set(source.id, source);
  }
  requireInput(object(evidence.ingredientList) && ['PARTIAL', 'COMPLETE', 'UNKNOWN'].includes(evidence.ingredientList.completeness)
    && sources.has(evidence.ingredientList.sourceId) && text(evidence.ingredientList.note)
    && object(evidence.formulaVersion) && ['UNRESOLVED', 'VERIFIED', 'MISMATCH'].includes(evidence.formulaVersion.status)
    && strings(evidence.formulaVersion.sourceIds) && evidence.formulaVersion.sourceIds.every(id => sources.has(id))
    && text(evidence.formulaVersion.note), 'LF_GROUNDING_EVIDENCE_INVALID');
  if (evidence.formulaVersion.status === 'VERIFIED') requireInput(evidence.formulaVersion.sourceIds.some(id => {
    const source = sources.get(id)!; return source.kind === 'official-manufacturer' && source.independentlyVerified;
  }), 'LF_GROUNDING_FORMULA_VERIFICATION_INVALID');
  requireInput(object(evidence.packagingReference) && evidence.packagingReference.assetSha256 === heroSha
    && sources.has(evidence.packagingReference.observationSource) && object(evidence.packagingReference.attributes)
    && Object.entries(evidence.packagingReference.attributes).every(([key, value]) => attributes.includes(key as ProductAttribute) && text(value)),
  'LF_GROUNDING_PACKAGING_REFERENCE_INVALID');
  const facts = input.validated.context.profile.facts;
  const assertionIds = new Set<string>();
  for (const assertion of evidence.assertions) {
    requireInput(object(assertion) && text(assertion.id) && !assertionIds.has(assertion.id)
      && assertionFields.includes(assertion.field) && text(assertion.value) && text(assertion.sourceStatement)
      && sources.has(assertion.sourceId) && assertion.classification === expectedClassification[assertion.field]
      && ['SOURCE_EXTRACTED', 'INDEPENDENTLY_VERIFIED', 'UNVERIFIED'].includes(assertion.verification)
      && typeof assertion.creativeUseApproved === 'boolean', 'LF_GROUNDING_ASSERTION_INVALID');
    const value = facts[assertion.field];
    const declared = Array.isArray(value) ? value.some(item => same(item, assertion.value)) : text(value) && same(value, assertion.value);
    // The canonical extractor omits a targetAudience evidence row. Its exact declared value
    // is bound by this source-aware sidecar rather than fabricating a capability evidence row.
    requireInput(declared && (assertion.field === 'targetAudience'
      || facts.evidence.some(item => item.field === canonicalEvidenceField[assertion.field] && same(item.value, assertion.value))),
      'LF_GROUNDING_ASSERTION_FACT_MISMATCH');
    requireInput(assertion.verification !== 'INDEPENDENTLY_VERIFIED' || sources.get(assertion.sourceId)!.independentlyVerified,
      'LF_GROUNDING_ASSERTION_VERIFICATION_INVALID');
    assertionIds.add(assertion.id);
  }
  return sources;
}

function observationsByAttribute(observations: VisualObservation[], imageSha: string, sourceIds?: Set<string>) {
  const result = new Map<ProductAttribute, VisualObservation>();
  for (const observation of observations) {
    requireInput(object(observation) && attributes.includes(observation.attribute)
      && (observation.value === null || text(observation.value)) && object(observation.source)
      && ['fixture-annotation', 'manual-review', 'model-observation'].includes(observation.source.kind)
      && text(observation.source.id) && observation.source.assetSha256 === imageSha
      && (!sourceIds || sourceIds.has(observation.source.id)), 'LF_GROUNDING_OBSERVATION_SOURCE_INVALID');
    requireInput(!result.has(observation.attribute), 'LF_GROUNDING_OBSERVATION_DUPLICATE');
    result.set(observation.attribute, observation);
  }
  return result;
}

function ground(input: ProductGroundingInput): ProductGroundingReport {
  const source = validateInputs(input);
  const { validated, prepared, evidence } = input;
  const facts = validated.context.profile.facts;
  const sources = evidence ? validateEvidence(evidence, input, source.sha256) : undefined;
  const sourceIds = sources && new Set(sources.keys());
  const before = observationsByAttribute(input.observations.source, source.sha256, sourceIds);
  const after = observationsByAttribute(input.observations.prepared, prepared.imageSha256, sourceIds);
  const contradictions: Diagnostic[] = [], unknowns: Diagnostic[] = [], unsupportedClaims: SourceAssertion[] = [];
  const restrictions = new Set<string>([
    'Grounding is a deterministic comparison of injected observations, not automatic image recognition or backend approval.',
    'No clinical efficacy, advertising performance or creative-use permission is established by visual agreement.',
  ]);
  const addUnknown = (code: string, message: string) => unknowns.push({ code, severity: 'warning', message });
  const addContradiction = (code: string, message: string) => contradictions.push({ code, severity: 'error', message });
  if (!evidence) addUnknown('LF_SOURCE_EVIDENCE_MISSING', 'Source assertions and packaging evidence are unavailable.');

  const comparisons: GroundingComparison[] = attributes.map(attribute => {
    const reference = evidence?.packagingReference.attributes[attribute];
    const canonical = attribute === 'productName' ? facts.name : attribute === 'branding' ? facts.brand : undefined;
    const expected = canonical ?? reference ?? null;
    const sourceValue = before.get(attribute)?.value ?? null, preparedValue = after.get(attribute)?.value ?? null;
    const values = [expected, reference, sourceValue, preparedValue].filter((value): value is string => typeof value === 'string');
    const conflicts = values.some(value => !same(value, values[0]));
    const status = conflicts ? 'CONTRADICTION' : !evidence || expected === null || sourceValue === null || preparedValue === null ? 'UNKNOWN' : 'MATCH';
    if (status === 'CONTRADICTION') addContradiction('LF_ATTRIBUTE_CONTRADICTION', `${attribute}: supplied product/reference/source/prepared values disagree.`);
    if (status === 'UNKNOWN') addUnknown('LF_ATTRIBUTE_UNKNOWN', `${attribute}: explicit reference and source/prepared observations are required.`);
    return { attribute, expected, sourceValue, preparedValue, status,
      evidenceRefs: [...new Set([reference && evidence?.packagingReference.observationSource,
        before.get(attribute)?.source.id, after.get(attribute)?.source.id].filter((value): value is string => !!value))] };
  });

  if (evidence) {
    // Canonical Product Intelligence derives USPs from supplied benefits. The sidecar
    // has no separate USP field, so a new USP cannot silently bypass claim traceability.
    for (const value of facts.usps) if (!evidence.assertions.some(assertion =>
      (assertion.field === 'benefits' || assertion.field === 'claims') && same(assertion.value, value))) {
      addUnknown('LF_USP_EVIDENCE_MISSING', 'A supplied USP lacks a traceable benefit or claim source assertion.');
      restrictions.add('Do not use untraced USPs as approved product, clinical or advertising statements.');
    }
    for (const field of assertionFields) {
      const raw = facts[field], values = Array.isArray(raw) ? raw : text(raw) ? [raw] : [];
      for (const value of values) if (!evidence.assertions.some(assertion => assertion.field === field && same(assertion.value, value))) {
        addUnknown('LF_FACT_EVIDENCE_MISSING', `${field}: a declared product fact lacks a traceable source assertion.`);
        restrictions.add(`Do not infer approval for unsupported ${field} facts.`);
      }
    }
    for (const assertion of evidence.assertions) {
      if ((assertion.field === 'ingredients' || assertion.field === 'targetAudience') && !assertion.creativeUseApproved) {
        addUnknown('LF_SOURCE_ASSERTION_REVIEW_REQUIRED', `${assertion.id}: source-extracted information has no creative-use approval.`);
        restrictions.add(`Do not promote ${assertion.id} (${assertion.field}) into approved advertising copy or targeting.`);
      }
      if ((assertion.field === 'benefits' || assertion.field === 'claims')
        && !(assertion.creativeUseApproved && assertion.verification === 'INDEPENDENTLY_VERIFIED'
          && sources!.get(assertion.sourceId)!.independentlyVerified)) {
        unsupportedClaims.push(assertion);
        addUnknown('LF_CLAIM_APPROVAL_REQUIRED', `${assertion.id}: source-extracted marketing statements require evidence and explicit creative review.`);
        restrictions.add(`Do not use ${assertion.id} as approved clinical or advertising copy.`);
      }
    }
    if (evidence.ingredientList.completeness !== 'COMPLETE') {
      addUnknown('LF_INGREDIENT_LIST_INCOMPLETE', 'The ingredient summary is partial or unknown, not a verified complete INCI list.');
      restrictions.add('Do not infer a complete formula or ingredient concentrations from the supplied summary.');
    }
    if (evidence.formulaVersion.status === 'MISMATCH') addContradiction('LF_FORMULA_VERSION_MISMATCH', evidence.formulaVersion.note);
    if (evidence.formulaVersion.status === 'UNRESOLVED') {
      addUnknown('LF_FORMULA_VERSION_UNRESOLVED', evidence.formulaVersion.note);
      restrictions.add('Do not assume equivalence between product-family packaging or formulation revisions.');
    }
    if (evidence.limitations.length || [...sources!.values()].some(item => item.limitations.length || !item.originalBinaryAvailable))
      addUnknown('LF_SOURCE_LIMITATIONS', 'Supplied evidence limitations and unavailable original sources require review.');
  }
  if (facts.ingredients.length === 0) addUnknown('LF_INGREDIENTS_UNKNOWN', 'Empty ingredients mean unavailable information, not absence from the formula.');
  if (facts.claims.length === 0) restrictions.add('Empty claims mean no claims were supplied; do not invent efficacy or approval.');
  const readiness = contradictions.length ? 'BLOCKED' : unknowns.length || unsupportedClaims.length ? 'NEEDS_REVIEW' : 'READY';
  return structuredClone({ stage: 'S03', context: validated.identity, sourceImageSha256: source.sha256,
    preparedImageSha256: prepared.imageSha256, maskSha256: prepared.maskSha256, sourceFacts: facts,
    observations: input.observations, comparisons, contradictions, unknowns, unsupportedClaims,
    evidenceReferences: [...new Set([...(sources?.keys() ?? []), ...(evidence?.assertions.map(item => item.id) ?? [])])],
    creativeUseRestrictions: [...restrictions], formulaVersionStatus: evidence?.formulaVersion.status ?? 'UNRESOLVED',
    readiness, executionReady: false });
}

/** Pure S03. Provenance describes caller-supplied assertions/observations, never inferred recognition. */
export function groundProduct(input: ProductGroundingInput): ProductGroundingReport {
  try { return ground(input); }
  catch (error) {
    if (error instanceof LocalFoundationError) throw error;
    throw new LocalFoundationError('LF_GROUNDING_INPUT_INVALID');
  }
}
