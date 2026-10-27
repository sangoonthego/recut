import { isDeepStrictEqual } from 'node:util';
import { sha256, validateGenerationContext } from '../local-foundation/context';
import type { Diagnostic, ProductAttribute } from '../local-foundation/types';
import { validateShotManifest } from './shot-planning';
import { PreparationError, type CanonicalShot, type IdentityLock, type ProductAnchor,
  type PromptCompilationInput, type PromptManifest, type ResearchProbe, type StructuredPrompt } from './types';

const attributes: ProductAttribute[] = ['productName', 'bottleColor', 'capColor', 'labelColor', 'branding', 'bottleShape'];
const negativeConstraints = [
  'Do not recolor the bottle or label.',
  'Do not replace packaging, branding or product proportions.',
  'Do not invent brand marks or label wording.',
  'Do not duplicate the bottle or introduce unrequested product objects.',
  'Do not deform the cap, dropper, bottle silhouette or label.',
  'Do not make existing label text unreadable or hallucinate replacement text.',
  'Do not add competing camera motion or product rotation.',
  'Do not depict clinical effects, before/after results or efficacy transformations.',
  'Do not add unapproved ingredient, benefit, offer or performance claims.',
  'Do not synthesize narration or captions; retain them for later composition.',
];
const formulaRestriction = 'Exact formulation correspondence is unresolved; do not infer concentrations, complete INCI or product-version equivalence.';
const configuration = { compilerVersion: 'product-grounded-prompt-v1', syntax: 'model-independent-semantic-text',
  narrativeHandling: 'later-composition-only', negativePromptSupport: 'workflow-must-decide' };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const digest = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const unique = (values: string[]): string[] => [...new Set(values)];
const normalized = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const identityValue = (value: string): string => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const modelSyntax = /<\s*(?:lora|lyco|hypernet):|\bembedding:|--(?:ar|v|style|seed|stylize|chaos)\b|\(\([^)]*\)\)|\[[^\]]+:\s*\d+(?:\.\d+)?\]/i;
const unsupportedAssertion = /\b(?:clinically|clinical|cure|cures|treat|treatment|guaranteed?|brighten|lighten|wrinkles?|anti-aging|before.after|helps?|improves?|reduces?|boosts?|repairs?|hydrates?|moisturi[sz]es?|prevents?|ROAS|CTR|CVR)\b|formulated with|powered by|\bcontains\b|\d+(?:\.\d+)?\s*%|chữa khỏi|điều trị|lâm sàng|làm sáng|giảm nếp nhăn|có thành phần|chứa/i;
const safePath = (value: unknown): value is string => typeof value === 'string'
  && /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(value)
  && !value.split('/').some(segment => segment.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment));
const error = (code: string, message: string): Diagnostic => ({ code, severity: 'error', message });
function requireInput(condition: unknown, code: string): asserts condition {
  if (!condition) throw new PreparationError(code);
}
const keys = (value: unknown, expected: string[]): boolean => object(value)
  && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort());

interface Target { id: string; parent: CanonicalShot; probe?: ResearchProbe }
function targets(input: PromptCompilationInput): Target[] {
  return [...input.shots.canonicalShots.map(parent => ({ id: parent.id, parent })),
    ...input.shots.researchProbes.map(probe => ({ id: probe.id, probe,
      parent: input.shots.canonicalShots.find(shot => shot.id === probe.parentShotId)! }))];
}

function inspectInput(input: PromptCompilationInput): void {
  try {
    requireInput(object(input) && object(input.input) && object(input.shots), 'PE_S05_INPUT_INVALID');
    const { validated, foundation } = input.input;
    const checked = validateGenerationContext(validated.context);
    requireInput(validated.contextJsonSha256 === checked.contextJsonSha256
      && isDeepStrictEqual({ ...validated.identity, contextSha256: checked.identity.contextSha256 }, checked.identity)
      && foundation.technicalStatus === 'PASS' && foundation.productionExportReady === false
      && isDeepStrictEqual(foundation.context, validated.identity)
      && isDeepStrictEqual(foundation.intake.context, validated.identity), 'PE_S05_CONTEXT_MISMATCH');
    const g = foundation.grounding, p = foundation.prepared;
    requireInput(g?.stage === 'S03' && g.executionReady === false && g.readiness !== 'BLOCKED'
      && foundation.creativeReadiness === g.readiness && isDeepStrictEqual(g.context, validated.identity)
      && isDeepStrictEqual(g.sourceFacts, validated.context.profile.facts), 'PE_S05_GROUNDING_INVALID');
    requireInput(Array.isArray(g.evidenceReferences) && g.evidenceReferences.length > 0 && g.evidenceReferences.every(text)
      && Array.isArray(g.comparisons) && g.comparisons.length > 0
      && Array.isArray(g.observations?.source) && Array.isArray(g.observations?.prepared),
    'PE_S05_GROUNDING_MISSING');
    const source = foundation.intake.assets.find(asset => asset.id === p.sourceAssetId && asset.role === 'hero');
    requireInput(source, 'PE_S05_ASSET_BINDING_INVALID');
    requireInput(digest(source.sha256) && sha256(source.bytes) === source.sha256
      && p.stage === 'S02' && p.status === 'PASS' && p.sourceSha256 === source.sha256
      && sha256(p.referencePng) === p.imageSha256 && sha256(p.maskPng) === p.maskSha256
      && g.sourceImageSha256 === source.sha256 && g.preparedImageSha256 === p.imageSha256
      && g.maskSha256 === p.maskSha256, 'PE_S05_ASSET_BINDING_INVALID');
    requireInput(g.observations.source.every(observation => observation.source.assetSha256 === source.sha256)
      && g.observations.prepared.every(observation => observation.source.assetSha256 === p.imageSha256),
    'PE_S05_OBSERVATION_BINDING_INVALID');
    for (const attribute of attributes) {
      const comparisons = g.comparisons.filter(comparison => comparison.attribute === attribute);
      requireInput(comparisons.length < 2, 'PE_S05_IDENTITY_CONTRADICTION');
      if (!comparisons.length) continue; // S04 represents a missing attribute as UNKNOWN/null.
      requireInput(comparisons[0].status !== 'CONTRADICTION'
        && ['MATCH', 'UNKNOWN'].includes(comparisons[0].status)
        && Array.isArray(comparisons[0].evidenceRefs) && comparisons[0].evidenceRefs.every(text),
      'PE_S05_IDENTITY_CONTRADICTION');
      const comparison = comparisons[0];
      if (comparison.status === 'MATCH') requireInput(text(comparison.expected) && text(comparison.sourceValue) && text(comparison.preparedValue)
        && identityValue(comparison.expected) === identityValue(comparison.sourceValue)
        && identityValue(comparison.expected) === identityValue(comparison.preparedValue)
        && comparison.evidenceRefs.length > 0, 'PE_S05_IDENTITY_CONTRADICTION');
    }
    requireInput(!g.contradictions.length && !g.unknowns.some(issue => issue.severity === 'error'), 'PE_S05_IDENTITY_CONTRADICTION');
    const shotIssues = validateShotManifest(input.shots, input.input);
    requireInput(!shotIssues.some(issue => issue.severity === 'error'), 'PE_S05_SHOT_MANIFEST_INVALID');
    requireInput(input.shots.readiness !== 'BLOCKED' && input.shots.executionReady === false
      && input.shots.assets.source.sha256 === source.sha256
      && input.shots.assets.reference.sha256 === p.imageSha256
      && input.shots.assets.mask.sha256 === p.maskSha256
      && [input.shots.assets.source.path, input.shots.assets.reference.path, input.shots.assets.mask.path].every(safePath),
    'PE_S05_ASSET_BINDING_INVALID');
  } catch (failure) {
    if (failure instanceof PreparationError) throw failure;
    throw new PreparationError('PE_S05_INPUT_INVALID');
  }
}

function anchorFor(input: PromptCompilationInput): ProductAnchor {
  const { validated, foundation } = input.input, g = foundation.grounding;
  const locks: IdentityLock[] = attributes.map(attribute => {
    const comparison = g.comparisons.find(item => item.attribute === attribute);
    return { attribute, value: comparison?.status === 'MATCH' ? comparison.expected : null,
      evidenceRefs: [...(comparison?.evidenceRefs ?? [])], status: comparison?.status === 'MATCH' ? 'MATCH' : 'UNKNOWN' };
  });
  const uncertainty = unique([...g.unknowns.map(issue => issue.message),
    'Source-bound observations are supplied annotations or reviews; this compiler performs no image recognition.',
    ...(g.formulaVersionStatus !== 'VERIFIED' ? [formulaRestriction] : [])]);
  return { id: 'product-anchor-' + sha256(JSON.stringify([validated.identity.productId, g.sourceImageSha256,
    g.preparedImageSha256, g.maskSha256, locks])).slice(0, 20),
  productId: validated.identity.productId, name: validated.context.profile.facts.name,
  sourceImageSha256: g.sourceImageSha256, preparedImageSha256: g.preparedImageSha256,
  locks, foreground: { referencePath: input.shots.assets.reference.path, maskPath: input.shots.assets.mask.path,
    meaning: input.shots.assets.mask.meaning },
  evidenceRefs: unique([...g.evidenceReferences, ...locks.flatMap(lock => lock.evidenceRefs)]),
  confidence: locks.every(lock => lock.status === 'MATCH' && lock.value !== null) ? 'source-bound-annotations' : 'incomplete',
  uncertainty, formulaVersionStatus: g.formulaVersionStatus,
  claimRestrictions: unique([...g.creativeUseRestrictions,
    'Do not add ingredient, benefit, formula-specific, clinical or performance assertions from unapproved source facts.',
    ...(g.formulaVersionStatus !== 'VERIFIED' ? [formulaRestriction] : [])]) };
}

function forbiddenClaims(input: PromptCompilationInput): string[] {
  const facts = input.input.foundation.grounding.sourceFacts;
  // S03 report does not carry an approval allowlist. Keep these model prompts product-only.
  return unique([...facts.ingredients, ...facts.benefits, ...facts.claims, ...facts.usps,
    ...(facts.targetAudience ? [facts.targetAudience] : []),
    ...input.input.foundation.grounding.unsupportedClaims.map(assertion => assertion.value)]).filter(text);
}

function motionText(target: Target): string {
  const motion = target.probe?.motion ?? target.parent.motion;
  const camera = { static: 'A static camera; no camera movement.',
    'gentle-push-in': 'One gentle camera push-in; no competing pull-out, orbit or lateral camera movement.',
    'limited-lateral': 'One limited lateral camera movement; no competing push-in, pull-out, orbit or camera rotation.' }[motion.camera];
  return camera + ' Keep the product static and rigid; no product spin, shape change or cap movement.';
}
function blocksFor(target: Target, anchor: ProductAnchor): StructuredPrompt['blocks'] {
  const visible = !!target.probe || target.parent.productVisible;
  return { subject: visible
    ? 'A single source-referenced Beauty/Skincare product: ' + JSON.stringify(anchor.name) + '. Preserve its identity.'
    : 'A canonical scene for ' + JSON.stringify(anchor.name) + '; the product is not visible. Do not introduce product objects.',
  visualIdentity: anchor.locks.map(lock => lock.attribute + ': ' + (lock.value ?? 'unknown; preserve the reference and do not infer a value')).join('; '),
  scene: target.probe ? 'Product-only research hero view. ' + target.parent.background
    + ' No people, application, efficacy transformation or promotional copy.'
    : target.parent.background + ' ' + target.parent.visualAction,
  composition: target.parent.shotType + '; ' + target.parent.framing + '; '
    + (visible ? 'Preserve complete product proportions, cap, label and foreground silhouette.' : 'Respect the approved product-hidden composition.'),
  motion: motionText(target), lighting: target.parent.lighting,
  // Preserve verbatim upstream restrictions in anchor metadata, never interpolate arbitrary
  // upstream prose into model instructions. These fixed prohibitions cover the full fact inventory.
  constraints: unique([...negativeConstraints,
    'Do not promote source-extracted ingredient, benefit, formula, clinical, targeting or performance assertions into creative truth.',
    ...(anchor.formulaVersionStatus !== 'VERIFIED' ? [formulaRestriction] : []),
    'Reference and mask are bound inputs; model-specific conditioning and a separate negative channel require S06 verification.']),
  evaluationExpectations: [target.probe ? 'Evaluate this product-only research probe independently; do not treat it as a changed approved Script.' : target.parent.expectedOutcome,
    'Compare product, cap, label/logo, silhouette and colours against the bound source/reference/mask.',
    'Check shot adherence, intended motion, temporal stability, artifacts and claim compliance after inference; no runtime outcome is asserted.'] };
}

function positiveText(blocks: StructuredPrompt['blocks']): string {
  return ['Subject: ' + blocks.subject, 'Visual identity: ' + blocks.visualIdentity, 'Scene: ' + blocks.scene,
    'Composition: ' + blocks.composition, 'Motion: ' + blocks.motion, 'Lighting: ' + blocks.lighting,
    'Constraints: ' + blocks.constraints.join(' '), 'Evaluation expectations: ' + blocks.evaluationExpectations.join(' ')].join('\n');
}
function promptFor(target: Target, anchor: ProductAnchor, input: PromptCompilationInput): StructuredPrompt {
  const original = input.input.validated.context.approvedScript.content.scenes.find(scene => scene.id === target.parent.parentSceneId)!;
  const blocks = blocksFor(target, anchor);
  return { id: 'prompt-' + target.id, shotId: target.parent.id, parentSceneId: original.id,
    ...(target.probe ? { probeId: target.probe.id } : {}), anchorId: anchor.id, blocks,
    positiveText: positiveText(blocks), negativeConstraints: [...negativeConstraints], negativePromptSupport: 'workflow-must-decide',
    reference: { path: input.shots.assets.reference.path, sha256: anchor.preparedImageSha256,
      maskPath: input.shots.assets.mask.path, maskSha256: input.shots.assets.mask.sha256 },
    narration: target.probe ? '' : original.voiceOver, captions: target.probe ? '' : original.onScreenText,
    narrativeHandling: 'later-composition-only' };
}

function claimed(textValue: string, anchor: ProductAnchor, forbidden: string[]): boolean {
  const withoutName = textValue.split(anchor.name).join('');
  const cleaned = normalized(withoutName);
  return unsupportedAssertion.test(withoutName) || forbidden.some(value => {
    const claim = normalized(value);
    return claim.length > 0 && (' ' + cleaned + ' ').includes(' ' + claim + ' ');
  });
}
function stageIssues(input: PromptCompilationInput, anchor: ProductAnchor): Diagnostic[] {
  const issues = structuredClone([...input.shots.issues, ...input.input.foundation.grounding.unknowns]);
  if (anchor.confidence === 'incomplete') issues.push({ code: 'PE_S05_IDENTITY_INCOMPLETE', severity: 'warning',
    message: 'Unknown identity attributes remain reference constraints; they are not invented by the compiler.' });
  return issues.filter((issue, index) => issues.findIndex(other => isDeepStrictEqual(other, issue)) === index);
}

/** Stateless semantic compiler. Narration/captions remain exact source data for later composition. */
export function compilePrompts(input: PromptCompilationInput): PromptManifest {
  inspectInput(input);
  const anchor = anchorFor(input), forbiddenSourceClaims = forbiddenClaims(input);
  const manifest: PromptManifest = { stage: 'S05', format: 'recut-prompt-manifest-v1', context: structuredClone(input.input.validated.identity),
    inputHashes: { context: input.input.validated.identity.contextSha256,
      grounding: sha256(JSON.stringify(input.input.foundation.grounding)), shots: sha256(JSON.stringify(input.shots)),
      sourceImage: anchor.sourceImageSha256, preparedImage: anchor.preparedImageSha256, mask: input.shots.assets.mask.sha256 },
    configuration: { ...configuration }, readiness: input.shots.readiness === 'READY'
      && input.input.foundation.grounding.readiness === 'READY' && anchor.confidence !== 'incomplete' ? 'READY' : 'NEEDS_REVIEW',
    issues: stageIssues(input, anchor), executionReady: false, anchor,
    prompts: targets(input).map(target => promptFor(target, anchor, input)), forbiddenSourceClaims,
    shotManifestSha256: sha256(JSON.stringify(input.shots)) };
  const issues = validatePromptManifest(manifest, input);
  if (issues.some(issue => issue.severity === 'error')) throw new PreparationError(issues[0].code);
  return manifest;
}

/** Independent source/lineage/identity/text checks; no provider, filesystem or workflow execution. */
export function validatePromptManifest(manifest: PromptManifest, input: PromptCompilationInput): Diagnostic[] {
  const issues: Diagnostic[] = [];
  const add = (code: string, message: string) => { if (!issues.some(issue => issue.code === code && issue.message === message)) issues.push(error(code, message)); };
  try { inspectInput(input); }
  catch { return [error('PE_S05_INPUT_INVALID', 'Prompt review requires valid bound S03/S04 inputs.')]; }
  try {
    const expectedAnchor = anchorFor(input), forbidden = forbiddenClaims(input), planned = targets(input);
    if (!keys(manifest, ['stage', 'format', 'context', 'inputHashes', 'configuration', 'readiness', 'issues', 'executionReady',
      'anchor', 'prompts', 'forbiddenSourceClaims', 'shotManifestSha256'])) add('PE_S05_MANIFEST_SHAPE', 'Prompt manifest has missing or unsupported fields.');
    if (!object(manifest)) return issues;
    if (manifest.stage !== 'S05' || manifest.format !== 'recut-prompt-manifest-v1' || manifest.executionReady !== false
      || !isDeepStrictEqual(manifest.context, input.input.validated.identity)
      || manifest.shotManifestSha256 !== sha256(JSON.stringify(input.shots))) add('PE_S05_MANIFEST_LINEAGE', 'Prompt manifest source/version/shot digest does not match.');
    const hashes = { context: input.input.validated.identity.contextSha256,
      grounding: sha256(JSON.stringify(input.input.foundation.grounding)), shots: sha256(JSON.stringify(input.shots)),
      sourceImage: expectedAnchor.sourceImageSha256, preparedImage: expectedAnchor.preparedImageSha256, mask: input.shots.assets.mask.sha256 };
    if (!isDeepStrictEqual(manifest.inputHashes, hashes)) add('PE_S05_MANIFEST_LINEAGE', 'Prompt input hashes are not the exact bound inputs.');
    if (!isDeepStrictEqual(manifest.configuration, configuration)) add('PE_S05_MODEL_SYNTAX', 'Compiler configuration must remain model-independent semantic text.');
    if (!object(manifest.anchor)) add('PE_S05_ANCHOR_MISSING', 'A reusable source-bound Product Anchor is required.');
    else {
      if (manifest.anchor.id !== expectedAnchor.id || manifest.anchor.productId !== expectedAnchor.productId
        || manifest.anchor.name !== expectedAnchor.name) add('PE_S05_ANCHOR_IDENTITY', 'Product identity differs from the bound source.');
      if (!isDeepStrictEqual(manifest.anchor.locks, expectedAnchor.locks)) add('PE_S05_ANCHOR_LOCKS', 'Product colours, cap, label, branding, shape or evidence locks differ.');
      if (manifest.anchor.sourceImageSha256 !== expectedAnchor.sourceImageSha256
        || manifest.anchor.preparedImageSha256 !== expectedAnchor.preparedImageSha256
        || !isDeepStrictEqual(manifest.anchor.foreground, expectedAnchor.foreground)
        || !isDeepStrictEqual(manifest.anchor.evidenceRefs, expectedAnchor.evidenceRefs)) add('PE_S05_ANCHOR_PROVENANCE', 'Anchor image/mask/evidence provenance differs.');
      if (!isDeepStrictEqual(manifest.anchor.uncertainty, expectedAnchor.uncertainty)
        || !isDeepStrictEqual(manifest.anchor.claimRestrictions, expectedAnchor.claimRestrictions)
        || manifest.anchor.formulaVersionStatus !== expectedAnchor.formulaVersionStatus
        || manifest.anchor.confidence !== expectedAnchor.confidence) add('PE_S05_ANCHOR_UNCERTAINTY', 'Formula, claim and evidence uncertainty must be preserved.');
      if (!isDeepStrictEqual(manifest.anchor, expectedAnchor) && !issues.some(issue => issue.code.startsWith('PE_S05_ANCHOR_')))
        add('PE_S05_ANCHOR_IDENTITY', 'Anchor contains unsupported fields.');
    }
    const expectedReadiness = input.shots.readiness === 'READY' && input.input.foundation.grounding.readiness === 'READY'
      && expectedAnchor.confidence !== 'incomplete' ? 'READY' : 'NEEDS_REVIEW';
    if (manifest.readiness !== expectedReadiness || !isDeepStrictEqual(manifest.issues, stageIssues(input, expectedAnchor)))
      add('PE_S05_ANCHOR_UNCERTAINTY', 'Prompt readiness/diagnostics cannot erase upstream uncertainty.');
    if (!isDeepStrictEqual(manifest.forbiddenSourceClaims, forbidden)) add('PE_S05_CLAIM_RESTRICTIONS', 'Forbidden source claims must retain the complete unapproved fact inventory.');
    if (!Array.isArray(manifest.prompts) || manifest.prompts.length !== planned.length) add('PE_S05_PROMPT_COUNT', 'Exactly one prompt per canonical shot and research probe is required.');
    const promptIds = new Set<string>();
    for (const [index, target] of planned.entries()) {
      const actual = manifest.prompts?.[index], expected = promptFor(target, expectedAnchor, input);
      if (!object(actual)) { add('PE_S05_PROMPT_SHAPE', 'Structured prompt row is absent or invalid.'); continue; }
      if (!keys(actual, ['id', 'shotId', 'parentSceneId', ...(target.probe ? ['probeId'] : []), 'anchorId', 'blocks',
        'positiveText', 'negativeConstraints', 'negativePromptSupport', 'reference', 'narration', 'captions', 'narrativeHandling']))
        add('PE_S05_MODEL_SYNTAX', 'Prompt contains unsupported or missing model-independent fields.');
      if (actual.id !== expected.id || promptIds.has(actual.id) || actual.shotId !== expected.shotId
        || actual.parentSceneId !== expected.parentSceneId || actual.probeId !== expected.probeId)
        add('PE_S05_SHOT_MISMATCH', 'Prompt ID, parent scene, shot or probe lineage differs.');
      promptIds.add(actual.id);
      if (actual.anchorId !== expectedAnchor.id) add('PE_S05_ANCHOR_IDENTITY', 'Every prompt must reuse the exact Product Anchor.');
      if (!isDeepStrictEqual(actual.reference, expected.reference) || !safePath(actual.reference?.path)
        || !safePath(actual.reference?.maskPath)) add('PE_S05_REFERENCE_INVALID', 'Source-derived prepared reference and mask must match exactly.');
      if (!keys(actual.blocks, ['subject', 'visualIdentity', 'scene', 'composition', 'motion', 'lighting', 'constraints', 'evaluationExpectations'])) {
        add('PE_S05_PROMPT_BLOCKS', 'All eight structured semantic blocks are required.'); continue;
      }
      const b = actual.blocks;
      if (b.subject !== expected.blocks.subject || b.visualIdentity !== expected.blocks.visualIdentity)
        add('PE_S05_ANCHOR_LOCKS', 'Prompt subject and visual identity must preserve the bound product.');
      if (b.scene !== expected.blocks.scene || b.composition !== expected.blocks.composition || b.lighting !== expected.blocks.lighting)
        add('PE_S05_SCENE_MISMATCH', 'Prompt scene, framing or lighting differs from the intended shot.');
      if (b.motion !== expected.blocks.motion) add('PE_S05_MOTION_INVALID', 'Prompt must state exactly the intended noncontradictory camera/static-product motion.');
      if (!isDeepStrictEqual(b.constraints, expected.blocks.constraints)
        || !isDeepStrictEqual(actual.negativeConstraints, negativeConstraints)
        || actual.negativePromptSupport !== 'workflow-must-decide') add('PE_S05_CONSTRAINTS_INVALID', 'Identity, claim and negative-channel restrictions cannot be dropped.');
      if (!isDeepStrictEqual(b.evaluationExpectations, expected.blocks.evaluationExpectations))
        add('PE_S05_EVALUATION_INVALID', 'Shot-aware evaluation expectations must remain explicit and unmeasured.');
      if (actual.narration !== expected.narration || actual.captions !== expected.captions
        || actual.narrativeHandling !== 'later-composition-only') add('PE_S05_NARRATIVE_ADDITION', 'Narration/captions must be exact approved-source data, or empty for a product-only probe.');
      const modelFields = [b.subject, b.visualIdentity, b.scene, b.composition, b.motion, b.lighting];
      if (modelFields.some(value => !text(value))) add('PE_S05_PROMPT_BLOCKS', 'Required semantic blocks must be nonblank strings.');
      else if (modelFields.some(value => claimed(value, expectedAnchor, forbidden))
        || [actual.narration, actual.captions].some(value => typeof value === 'string' && claimed(value, expectedAnchor, forbidden)))
        add('PE_S05_UNAPPROVED_CLAIM', 'Unapproved ingredient, benefit, targeting or efficacy assertions are blocked.');
      if (JSON.stringify(actual).match(modelSyntax)) add('PE_S05_MODEL_SYNTAX', 'Unverified model-specific prompt syntax is unsupported.');
      if (typeof actual.positiveText !== 'string' || actual.positiveText !== positiveText(b))
        add('PE_S05_PROMPT_TEXT_MISMATCH', 'Positive text must be the exact rendering of its reviewed structured blocks.');
    }
  } catch { add('PE_S05_MANIFEST_INVALID', 'Malformed prompt data cannot be accepted.'); }
  return issues;
}
