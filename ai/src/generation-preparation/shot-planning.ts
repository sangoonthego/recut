import { isDeepStrictEqual } from 'node:util';
import { sha256, validateGenerationContext } from '../local-foundation/context';
import type { Diagnostic, ProductAttribute } from '../local-foundation/types';
import { PreparationError, type CanonicalScene, type IdentityLock, type MotionPlan,
  type ShotManifest, type ShotPlanningInput } from './types';

const ATTRIBUTES: ProductAttribute[] = ['productName', 'bottleColor', 'capColor', 'labelColor', 'branding', 'bottleShape'];
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const digest = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const jsonHash = (value: unknown) => sha256(JSON.stringify(value));
const normalize = (value: string) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const mediaTypes: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
function requireInput(condition: unknown, code: string): asserts condition {
  if (!condition) throw new PreparationError(code);
}
const diagnostic = (code: string, severity: Diagnostic['severity'], message: string): Diagnostic => ({ code, severity, message });

/** Metadata smoke only, not a new decoder: S01/S02 own decoding and pixel validation. */
function pngHeader(bytes: Uint8Array, width: number, height: number, channels: 3 | 4): boolean {
  const data = Buffer.from(bytes);
  return data.length >= 33 && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    && data.readUInt32BE(8) === 13 && data.toString('ascii', 12, 16) === 'IHDR'
    && data.readUInt32BE(16) === width && data.readUInt32BE(20) === height
    && data[24] === 8 && data[25] === (channels === 4 ? 6 : 2);
}
function mediaSignature(bytes: Uint8Array, mediaType: string): boolean {
  const data = Buffer.from(bytes);
  if (mediaType === 'image/png') return data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mediaType === 'image/jpeg') return data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255;
  return mediaType === 'image/webp' && data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF'
    && data.toString('ascii', 8, 12) === 'WEBP';
}

function checkInput(raw: ShotPlanningInput) {
  try {
    requireInput(object(raw) && object(raw.validated) && object(raw.foundation), 'S04_INPUT_INVALID');
    const { validated, foundation } = raw;
    let checked;
    try { checked = validateGenerationContext(validated.context); }
    catch { throw new PreparationError('S04_CONTEXT_INVALID'); }
    requireInput(digest(validated.contextJsonSha256) && validated.contextJsonSha256 === checked.contextJsonSha256,
      'S04_CONTEXT_SNAPSHOT_MISMATCH');
    requireInput(object(validated.identity) && digest(validated.identity.contextSha256) && validated.executionReady === false
      && ['supplied-bytes', 'json-serialization'].includes(validated.digestBasis)
      && isDeepStrictEqual({ ...validated.identity, contextSha256: checked.identity.contextSha256 }, checked.identity)
      && (validated.digestBasis !== 'json-serialization' || validated.identity.contextSha256 === checked.identity.contextSha256),
    'S04_CONTEXT_IDENTITY_MISMATCH');
    requireInput(foundation.technicalStatus === 'PASS' && foundation.productionExportReady === false
      && isDeepStrictEqual(foundation.context, validated.identity)
      && foundation.intake?.stage === 'S01' && foundation.intake.status === 'PASS'
      && isDeepStrictEqual(foundation.intake.context, validated.identity) && Array.isArray(foundation.intake.assets),
    'S04_FOUNDATION_IDENTITY_MISMATCH');
    const declaration = validated.context.assets.find(asset => asset.role === 'hero' && asset.required);
    const heroes = foundation.intake.assets.filter(asset => asset.id === declaration?.id);
    requireInput(declaration && heroes.length === 1, 'S04_SOURCE_ASSET_MISMATCH');
    const hero = heroes[0], prepared = foundation.prepared, grounding = foundation.grounding;
    requireInput(hero.bytes instanceof Uint8Array && hero.bytes.byteLength === hero.byteLength
      && digest(hero.sha256) && hero.sha256 === declaration.sha256 && sha256(hero.bytes) === hero.sha256
      && hero.role === 'hero' && hero.mediaType === declaration.mediaType
      && hero.metadata && mediaTypes[hero.metadata.format] === hero.mediaType && mediaSignature(hero.bytes, hero.mediaType)
      && Number.isSafeInteger(hero.metadata.width) && Number.isSafeInteger(hero.metadata.height)
      && hero.metadata.width > 0 && hero.metadata.height > 0,
    'S04_SOURCE_ASSET_MISMATCH');
    requireInput(object(prepared) && prepared.stage === 'S02' && prepared.status === 'PASS'
      && prepared.sourceAssetId === hero.id && prepared.sourceSha256 === hero.sha256
      && prepared.referencePng instanceof Uint8Array && prepared.maskPng instanceof Uint8Array
      && digest(prepared.imageSha256) && digest(prepared.maskSha256)
      && sha256(prepared.referencePng) === prepared.imageSha256 && sha256(prepared.maskPng) === prepared.maskSha256
      && Number.isSafeInteger(prepared.width) && Number.isSafeInteger(prepared.height)
      && prepared.width > 0 && prepared.height > 0 && prepared.width * 16 === prepared.height * 9
      && pngHeader(prepared.referencePng, prepared.width, prepared.height, 4)
      && pngHeader(prepared.maskPng, prepared.width, prepared.height, 3)
      && prepared.transform?.outputWidth === prepared.width && prepared.transform.outputHeight === prepared.height,
    'S04_PREPARED_ASSET_MISMATCH');
    requireInput(object(grounding) && grounding.stage === 'S03' && grounding.executionReady === false
      && ['READY', 'NEEDS_REVIEW', 'BLOCKED'].includes(grounding.readiness)
      && foundation.creativeReadiness === grounding.readiness
      && isDeepStrictEqual(grounding.context, validated.identity)
      && isDeepStrictEqual(grounding.sourceFacts, validated.context.profile.facts)
      && grounding.sourceImageSha256 === hero.sha256 && grounding.preparedImageSha256 === prepared.imageSha256
      && grounding.maskSha256 === prepared.maskSha256 && Array.isArray(grounding.comparisons)
      && Array.isArray(grounding.contradictions) && Array.isArray(grounding.unknowns)
      && Array.isArray(grounding.unsupportedClaims) && Array.isArray(grounding.creativeUseRestrictions)
      && grounding.creativeUseRestrictions.every(text) && Array.isArray(grounding.evidenceReferences)
      && grounding.evidenceReferences.every(text)
      && ['VERIFIED', 'UNRESOLVED', 'MISMATCH'].includes(grounding.formulaVersionStatus), 'S04_GROUNDING_LINEAGE_MISMATCH');
    requireInput(grounding.readiness !== 'BLOCKED' && grounding.contradictions.length === 0
      && !grounding.comparisons.some(row => row.status === 'CONTRADICTION'), 'S04_GROUNDING_BLOCKED');
    requireInput(grounding.unknowns.every(item => object(item) && text(item.code) && text(item.message)
      && ['info', 'warning'].includes(item.severity)), 'S04_GROUNDING_LINEAGE_MISMATCH');
    if (grounding.readiness === 'READY') requireInput(grounding.unknowns.length === 0
      && grounding.unsupportedClaims.length === 0 && grounding.formulaVersionStatus === 'VERIFIED', 'S04_GROUNDING_LINEAGE_MISMATCH');
    requireInput(object(grounding.observations) && Array.isArray(grounding.observations.source)
      && Array.isArray(grounding.observations.prepared), 'S04_GROUNDING_OBSERVATION_MISMATCH');
    for (const stage of ['source', 'prepared'] as const) {
      const observationIds = new Set<ProductAttribute>();
      for (const observation of grounding.observations[stage]) {
        requireInput(object(observation) && ATTRIBUTES.includes(observation.attribute)
          && !observationIds.has(observation.attribute) && (observation.value === null || text(observation.value))
          && object(observation.source) && text(observation.source.id)
          && ['fixture-annotation', 'manual-review', 'model-observation'].includes(observation.source.kind)
          && observation.source.assetSha256 === (stage === 'source' ? hero.sha256 : prepared.imageSha256),
        'S04_GROUNDING_OBSERVATION_MISMATCH');
        observationIds.add(observation.attribute);
      }
    }
    const comparisonIds = new Set<ProductAttribute>();
    for (const row of grounding.comparisons) {
      requireInput(object(row) && ATTRIBUTES.includes(row.attribute) && !comparisonIds.has(row.attribute)
        && ['MATCH', 'UNKNOWN'].includes(row.status) && Array.isArray(row.evidenceRefs)
        && row.evidenceRefs.every(ref => text(ref) && grounding.evidenceReferences.includes(ref)), 'S04_GROUNDING_COMPARISON_INVALID');
      if (row.status === 'MATCH') requireInput(text(row.expected) && text(row.sourceValue) && text(row.preparedValue)
        && normalize(row.expected) === normalize(row.sourceValue) && normalize(row.expected) === normalize(row.preparedValue),
      'S04_GROUNDING_COMPARISON_INVALID');
      if (row.status === 'MATCH' && (row.attribute === 'productName' || row.attribute === 'branding'))
        requireInput(normalize(row.expected!) === normalize(row.attribute === 'productName'
          ? validated.context.profile.facts.name : validated.context.profile.facts.brand), 'S04_GROUNDING_COMPARISON_INVALID');
      if (row.status === 'MATCH') {
        const sourceObs = grounding.observations.source.find(obs => obs.attribute === row.attribute);
        const preparedObs = grounding.observations.prepared.find(obs => obs.attribute === row.attribute);
        requireInput(sourceObs && preparedObs && row.evidenceRefs.includes(sourceObs.source.id)
          && row.evidenceRefs.includes(preparedObs.source.id)
          && normalize(sourceObs.value ?? '') === normalize(row.sourceValue ?? '')
          && normalize(preparedObs.value ?? '') === normalize(row.preparedValue ?? ''),
        'S04_GROUNDING_OBSERVATION_MISMATCH');
      }
      comparisonIds.add(row.attribute);
    }
    const scriptText = JSON.stringify(validated.context.approvedScript.content).normalize('NFKC').toLowerCase();
    for (const claim of grounding.unsupportedClaims) {
      requireInput(object(claim) && text(claim.value) && (claim.field === 'benefits' || claim.field === 'claims')
        && validated.context.profile.facts[claim.field].includes(claim.value), 'S04_GROUNDING_LINEAGE_MISMATCH');
      requireInput(!scriptText.includes(claim.value.normalize('NFKC').toLowerCase()), 'S04_UNAPPROVED_SCRIPT_CLAIM');
    }
    return { hero, prepared, grounding };
  } catch (error) {
    if (error instanceof PreparationError) throw error;
    throw new PreparationError('S04_INPUT_INVALID');
  }
}

function motionFor(scene: CanonicalScene): MotionPlan {
  let camera: MotionPlan['camera'] = scene.functionalRole === 'PRODUCT_REVEAL' && scene.productDirection.visible ? 'gentle-push-in' : 'static';
  if (scene.cameraDirection) {
    const source = scene.cameraDirection;
    // Strip only explicit prohibitions of individual movements, never the remainder
    // of a clause: "no orbit, then spin" must still expose the spin instruction.
    const movement = '(?:(?:camera|product|bottle)\\s+)?(?:orbit(?:ing)?|spin(?:s|ning)?|rotat(?:e|es|ing|ion)|zoom(?:ing)?(?:\\s+(?:in|out))?|pull[- ]?out|pan(?:ning)?|tilt(?:ing)?|shake|shaking|handheld|crane|dolly|truck(?:ing)?|roll(?:ing)?|arc|revolv(?:e|ing)|circl(?:e|es|ing))';
    const affirmative = source.replace(new RegExp('\\b(?:no|without|avoid|never|do not)\\s+' + movement
      + '(?:\\s*(?:,|or|and)\\s*' + movement + ')*', 'gi'), '');
    if (new RegExp('\\b' + movement + '\\b|\\b(?:fast|rapid|quick|nhanh)\\b|xoay|lắc', 'i').test(affirmative))
      throw new PreparationError('S04_CAMERA_REVIEW_REQUIRED');
    const stationary = /\bstatic\b|locked[- ]?off|stationary camera|cố định|tĩnh/i.test(source);
    const push = /push[- ]?in|tiến (?:nhẹ|vào|gần)/i.test(source);
    const lateral = /lateral|sideways|ngang/i.test(source);
    const gentle = /gentle|slow|small|limited|subtle|nhẹ|chậm/i.test(source);
    if (Number(stationary) + Number(push) + Number(lateral) > 1) throw new PreparationError('S04_CAMERA_CONTRADICTION');
    if (stationary) camera = 'static';
    else if (push && gentle && !/fast|rapid|nhanh/i.test(source)) camera = 'gentle-push-in';
    else if (lateral && gentle && !/fast|rapid|nhanh/i.test(source)) camera = 'limited-lateral';
    else throw new PreparationError('S04_CAMERA_REVIEW_REQUIRED');
  }
  return { camera, product: 'static',
    description: camera === 'gentle-push-in'
      ? 'One gentle frontal camera push-in; the product stays stationary, upright and fully framed. No orbit, spin or product rotation.'
      : camera === 'limited-lateral'
        ? 'One small, slow lateral camera move; the product stays stationary and fully framed. No orbit or product rotation.'
        : 'Camera and product stay stationary. No camera orbit, zoom, lateral travel or product rotation.',
    evaluation: 'After inference, inspect silhouette, label legibility and temporal stability throughout the shot; camera feasibility is unmeasured until workflow execution.' };
}

function createManifest(input: ShotPlanningInput): ShotManifest {
  const { hero, prepared, grounding } = checkInput(input);
  const { validated } = input, script = validated.context.approvedScript;
  const issues: Diagnostic[] = grounding.unknowns.map(item => structuredClone(item));
  if (grounding.readiness === 'NEEDS_REVIEW') issues.push(diagnostic('S04_UPSTREAM_REVIEW_REQUIRED', 'warning',
    'S03 requires review; research planning does not approve claims, formulation correspondence, rights or GPU execution.'));
  const locks: IdentityLock[] = ATTRIBUTES.map(attribute => {
    const row = grounding.comparisons.find(item => item.attribute === attribute);
    const known = row?.status === 'MATCH' && row.evidenceRefs.length > 0;
    if (!known) issues.push(diagnostic('S04_IDENTITY_ATTRIBUTE_UNKNOWN', 'warning', `${attribute}: no complete S03 match; preserve uncertainty and require independent review.`));
    return { attribute, value: known ? row.expected : null, status: known ? 'MATCH' : 'UNKNOWN', evidenceRefs: row ? [...row.evidenceRefs] : [] };
  });
  const readiness = grounding.readiness === 'NEEDS_REVIEW' || issues.some(item => item.severity === 'warning') ? 'NEEDS_REVIEW' : 'READY';
  const canonicalShots = script.content.scenes.map(scene => ({
    id: 'shot-' + scene.id, parentSceneId: scene.id, role: scene.functionalRole, order: scene.order,
    startSeconds: scene.startSeconds, endSeconds: scene.endSeconds, originalScene: structuredClone(scene),
    visualAction: scene.visualDirection, productVisible: scene.productDirection.visible,
    shotType: scene.productDirection.visible ? 'product-focused' : 'approved-scene-context',
    framing: scene.productDirection.visible
      ? 'Retain the complete grounded product silhouette, cap and label inside the frame; follow the approved visual direction.'
      : 'Follow the approved visual direction without introducing a product that the source scene does not require.',
    motion: motionFor(scene),
    background: 'Preserve any background stated by the approved visual direction; when unspecified, use an uncluttered neutral research set without adding narrative claims.',
    lighting: 'Soft even illumination that preserves grounded colours, label contrast and product shape; do not relight into a different identity.',
    identityLocks: structuredClone(locks),
    expectedOutcome: 'Preserve the source scene intent and every known identity lock; evaluate actual product fidelity and motion after inference without predicting advertising performance.',
    audio: { voiceOver: scene.voiceOver, onScreenText: scene.onScreenText, handling: 'later-composition' as const },
    reviewFlags: [...new Set([...issues.map(item => item.code), ...grounding.creativeUseRestrictions])],
    provenance: { scriptId: script.id, version: script.version, revision: script.revision,
      scenePointer: '/content/scenes/' + scene.order },
  }));
  const parent = canonicalShots.find(shot => shot.productVisible && shot.role === 'PRODUCT_REVEAL')
    ?? canonicalShots.find(shot => shot.productVisible);
  requireInput(parent, 'S04_PRODUCT_PROBE_UNAVAILABLE');
  const originalDuration = parent.endSeconds - parent.startSeconds;
  if (originalDuration > 5) issues.push(diagnostic('S04_PROBE_EXCERPT_ONLY', 'warning',
    'The five-second research excerpt cannot replace the longer approved scene without a separately reviewed composition plan.'));
  return {
    stage: 'S04', format: 'recut-shot-manifest-v1', context: structuredClone(validated.identity),
    inputHashes: { context: validated.identity.contextSha256, contextJson: validated.contextJsonSha256,
      scriptContent: jsonHash(script.content), grounding: jsonHash(grounding),
      source: hero.sha256, reference: prepared.imageSha256, mask: prepared.maskSha256 },
    configuration: { plannerVersion: 's04-deterministic-v1', contextDigestBasis: validated.digestBasis,
      shotIdScope: 'manifest-local; approved Script identity is retained in header and per-shot provenance',
      researchGenerationDurationSeconds: 5, timing: 'canonical seconds with integer-millisecond precision',
      modelCompatibility: 'unmeasured; S06 audit required', identityEvidence: 'S03 source-bound comparisons; no new image recognition' },
    readiness: originalDuration > 5 ? 'NEEDS_REVIEW' : readiness, issues,
    executionReady: false, scriptContentSha256: jsonHash(script.content), durationSeconds: script.content.durationSeconds,
    canonicalShots,
    researchProbes: [{ id: 'research-hero-01', parentShotId: parent.id, parentSceneId: parent.parentSceneId,
      originalDurationSeconds: originalDuration, generationDurationSeconds: 5, productOnly: true,
      rationale: 'A product-visible scene provides one constrained technical probe. Five seconds is a research setting pending workflow audit, not a model-compatibility result or an approved Script revision.',
      compositionInstructions: originalDuration <= 5
        ? `Generate 5 seconds separately; trim the research clip to [0, ${originalDuration}] seconds for the original scene slot [${parent.startSeconds}, ${parent.endSeconds}]. Retain the original approved timeline and apply narration/captions only in later composition.`
        : `Keep this 5-second research excerpt separate from the original ${originalDuration}-second scene. Do not stretch, loop or replace its approved timeline without a separately reviewed composition plan.`,
      motion: structuredClone(parent.motion), approvedScriptRevision: false }],
    assets: { source: { path: 'assets/product-source.' + ({ png: 'png', jpeg: 'jpg', webp: 'webp' } as Record<string, string>)[hero.metadata.format],
      sha256: hero.sha256, mediaType: hero.mediaType },
      reference: { path: 'assets/prepared-reference.png', sha256: prepared.imageSha256,
        width: prepared.width, height: prepared.height, mediaType: 'image/png', channels: 4 },
      mask: { path: 'assets/product-mask.png', sha256: prepared.maskSha256, width: prepared.width,
        height: prepared.height, mediaType: 'image/png', channels: 3, meaning: 'equal-rgb-alpha-intensity' } },
  };
}

/** Pure deterministic research planning. Invalid upstream data throws; no business state changes. */
export function planShots(input: ShotPlanningInput): ShotManifest { return createManifest(input); }

/** Invalid derived manifests return issues. Only an invalid upstream input throws. */
export function validateShotManifest(manifest: ShotManifest, input: ShotPlanningInput): Diagnostic[] {
  const expected = createManifest(input), issues: Diagnostic[] = [];
  const add = (code: string, message: string) => { if (!issues.some(item => item.code === code && item.message === message)) issues.push(diagnostic(code, 'error', message)); };
  if (!object(manifest)) return [diagnostic('S04_MANIFEST_INVALID', 'error', 'Expected a structured S04 manifest.')];
  if (manifest.stage !== expected.stage || manifest.format !== expected.format || manifest.executionReady !== false)
    add('S04_MANIFEST_INVALID', 'S04 format/stage/execution metadata is invalid.');
  if (!isDeepStrictEqual(manifest.context, expected.context) || !isDeepStrictEqual(manifest.inputHashes, expected.inputHashes)
    || !isDeepStrictEqual(manifest.configuration, expected.configuration)) add('S04_LINEAGE_MISMATCH', 'Input identity, hashes or configuration differ from accepted upstream artifacts.');
  if (manifest.scriptContentSha256 !== expected.scriptContentSha256) add('S04_SCRIPT_CONTENT_CHANGED', 'Approved Script content hash differs.');
  if (manifest.durationSeconds !== expected.durationSeconds) add('S04_TIMELINE_CHANGED', 'Approved total duration differs.');
  if (!isDeepStrictEqual(manifest.assets, expected.assets)) add('S04_ASSET_REFERENCE_INVALID', 'Portable asset references must match accepted source/reference/mask hashes and formats.');
  if (manifest.readiness !== expected.readiness || !isDeepStrictEqual(manifest.issues, expected.issues))
    add('S04_REVIEW_FLAGS_CHANGED', 'Upstream review restrictions or readiness were altered.');
  if (!Array.isArray(manifest.canonicalShots) || manifest.canonicalShots.length !== expected.canonicalShots.length)
    add('S04_SCENE_COUNT_CHANGED', 'Every approved source scene must have exactly one canonical shot.');
  for (const [index, shot] of (Array.isArray(manifest.canonicalShots) ? manifest.canonicalShots : []).entries()) {
    const source = expected.canonicalShots[index];
    if (!object(shot) || !source) { add('S04_MANIFEST_INVALID', `Shot ${index} is invalid.`); continue; }
    if (shot.id !== source.id) add('S04_SHOT_ID_CHANGED', `Shot ${index} has an unstable or duplicate ID.`);
    if (shot.parentSceneId !== source.parentSceneId || shot.role !== source.role || shot.order !== source.order)
      add('S04_PARENT_MAPPING_CHANGED', `Shot ${index} no longer maps to its approved parent/order/role.`);
    if (shot.startSeconds !== source.startSeconds || shot.endSeconds !== source.endSeconds)
      add('S04_TIMELINE_CHANGED', `Shot ${index} changed approved timing.`);
    if (!isDeepStrictEqual(shot.originalScene, source.originalScene)) add('S04_SCRIPT_CONTENT_CHANGED', `Shot ${index} changed original approved scene content.`);
    if (shot.productVisible !== source.productVisible || shot.shotType !== source.shotType || shot.framing !== source.framing)
      add('S04_PRODUCT_REQUIREMENT_CHANGED', `Shot ${index} changed source product visibility or framing.`);
    if (!isDeepStrictEqual(shot.identityLocks, source.identityLocks)) add('S04_IDENTITY_LOCK_CHANGED', `Shot ${index} dropped or changed an S03 identity lock.`);
    if (!isDeepStrictEqual(shot.motion, source.motion)) add('S04_MOTION_CONTRADICTION', `Shot ${index} has contradictory or unsupported camera/product movement.`);
    if (shot.visualAction !== source.visualAction || shot.background !== source.background || shot.lighting !== source.lighting
      || shot.expectedOutcome !== source.expectedOutcome || !isDeepStrictEqual(shot.audio, source.audio))
      add('S04_CREATIVE_CONTENT_CHANGED', `Shot ${index} introduced copy or altered source creative meaning.`);
    if (!isDeepStrictEqual(shot.provenance, source.provenance)) add('S04_LINEAGE_MISMATCH', `Shot ${index} changed Script lineage.`);
    if (!isDeepStrictEqual(shot.reviewFlags, source.reviewFlags)) add('S04_REVIEW_FLAGS_CHANGED', `Shot ${index} lost source restrictions.`);
  }
  if (!isDeepStrictEqual(manifest.researchProbes, expected.researchProbes))
    add('S04_RESEARCH_PROBE_CHANGED', 'Research probe parent, duration, composition or unapproved-revision marker differs.');
  if (issues.length === 0 && !isDeepStrictEqual(manifest, expected))
    add('S04_MANIFEST_CONTENT_CHANGED', 'Unrecognized metadata or shot fields differ from the deterministic research artifact.');
  return issues;
}
