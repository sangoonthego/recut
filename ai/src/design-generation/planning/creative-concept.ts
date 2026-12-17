import { freeze } from '../../generation-preparation/generation-spec';
import type { AssetSpec } from '../contract';
import type { DesignThemeId, ThemeVisualDna } from '../theme-dna';
import type { DerivedProductSubject, RequestedRole } from './adaptive-role-policy';
import type { EffectiveRole } from './asset-creative-direction';
import { buildRoleDrafts } from './concept-candidates';
import type { ResolvedCreativeIntent, VisualMechanismId } from './creative-intent';
import type { ReferenceRole } from './reference-evidence';

export interface CreativeConcept {
  readonly conceptId: string;
  readonly slotId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly creativeObjective: string;
  readonly visualConcept: string;
  readonly environment: string;
  readonly shotScale: string;
  readonly cameraPerspective: string;
  readonly composition: string;
  readonly lightingArrangement: string;
  readonly productInteraction: string;
  readonly visualMechanism: VisualMechanismId;
  readonly supportingMaterials: readonly string[];
  readonly props: readonly string[];
  readonly evidenceRequirements: {
    readonly requiredReferences: readonly ReferenceRole[];
    readonly preferredReferences: readonly ReferenceRole[];
    readonly requiresPackaging: boolean;
    readonly requiresTexture: boolean;
    readonly requiresHumanScale: boolean;
    readonly singleReferenceSafe: boolean;
  };
  readonly identityConstraints: readonly string[];
  readonly themeCompatibility: {
    readonly themeId: DesignThemeId;
    readonly cohesionSummary: string;
  };
  readonly userIntentCompatibility: {
    readonly honorsRestrictions: boolean;
    readonly incorporatesRequirements: readonly string[];
    readonly intentionalConsistencyApplied: boolean;
  };
}

export interface BuildConceptCandidatesInput {
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly subject: DerivedProductSubject;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
}

const LIQUID_WORDS = /\b(?:water|liquid|droplet|splash|ripple|fluid)\b/i;
const BOTANICAL_WORDS = /\b(?:botanical|foliage|leaf|leaves|floral|plant|petal)\b/i;

function safeMaterials(theme: ThemeVisualDna, intent: ResolvedCreativeIntent): readonly string[] {
  const filtered = theme.materialPreferences.filter(mat => {
    if (!intent.creativeDegreesOfFreedom.allowWaterOrLiquidAccents && LIQUID_WORDS.test(mat)) return false;
    if (!intent.creativeDegreesOfFreedom.allowBotanicalAccents && BOTANICAL_WORDS.test(mat)) return false;
    return true;
  });
  return filtered.length > 0 ? filtered : ['clean matte studio stone', 'neutral frosted architectural surface'];
}

function safeCues(theme: ThemeVisualDna, intent: ResolvedCreativeIntent): readonly [string, string] {
  const candidates = theme.optionalCreativeCues.filter(cue => {
    if (!intent.creativeDegreesOfFreedom.allowWaterOrLiquidAccents && LIQUID_WORDS.test(cue)) return false;
    if (!intent.creativeDegreesOfFreedom.allowBotanicalAccents && BOTANICAL_WORDS.test(cue)) return false;
    return true;
  });
  const first = candidates[0] ?? 'restrained architectural shadow relief';
  const second = candidates[1] ?? first;
  return [first, second];
}

function containerPlacementHint(subject: DerivedProductSubject): string {
  const noun = subject.objectNoun.toLowerCase();
  if (noun.includes('compact') || noun.includes('palette')) return 'resting flat or gently angled to keep lid geometry crisp';
  if (noun.includes('jar') || noun.includes('pot')) return 'grounded squarely on its base to preserve balanced jar proportions';
  if (noun.includes('tube')) return 'standing upright or cleanly poised without bending or concealing front typography';
  return 'standing upright with unobstructed silhouette and legible front face';
}

function resolveRequirementTags(intent: ResolvedCreativeIntent): readonly string[] {
  return intent.userPreferences.creativeRequirements
    .filter(req => !/\b(?:held in hand|retail box|texture swatch)\b/i.test(req))
    .slice(0, 2);
}

function applyUserContextPhrase(baseEnv: string, intent: ResolvedCreativeIntent): string {
  if (intent.hardUserRequirements.intentionalConsistency && intent.hardUserRequirements.consistentEnvironmentCue) {
    return `${intent.hardUserRequirements.consistentEnvironmentCue} harmonized with ${intent.themeCohesion.mood.toLowerCase()}`;
  }
  const reqs = resolveRequirementTags(intent);
  return reqs.length === 0 ? baseEnv : `${baseEnv} honoring ${reqs[0].toLowerCase()}`;
}

function resolveRefRequirements(
  effectiveRole: EffectiveRole,
  availableRoles: ReadonlySet<ReferenceRole>,
  intent: ResolvedCreativeIntent,
): CreativeConcept['evidenceRequirements'] {
  const hasFront = availableRoles.has('FRONT');
  const hasAlt = intent.evidenceConstraints.hasAlternateView;
  const hasScale = intent.evidenceConstraints.hasHumanScaleEvidence;
  const hasApp = intent.evidenceConstraints.hasApplicatorDetail;
  const baseRequired: ReferenceRole[] = hasFront ? ['FRONT'] : [];

  if (effectiveRole === 'packaging') {
    const needSeparateFront = hasFront && !intent.evidenceConstraints.packagingInsidePrimaryOnly;
    return freeze({
      requiredReferences: needSeparateFront ? ['FRONT', 'PACKAGING'] : ['PACKAGING'],
      preferredReferences: ['PACKAGING', 'FRONT'],
      requiresPackaging: true,
      requiresTexture: false,
      requiresHumanScale: false,
      singleReferenceSafe: intent.evidenceConstraints.packagingInsidePrimaryOnly,
    });
  }
  if (effectiveRole === 'texture') {
    const needSeparateFront = hasFront && !intent.evidenceConstraints.textureInsidePrimaryOnly;
    return freeze({
      requiredReferences: needSeparateFront ? ['FRONT', 'TEXTURE'] : ['TEXTURE'],
      preferredReferences: hasApp ? ['TEXTURE', 'APPLICATOR', 'FRONT'] : ['TEXTURE', 'FRONT'],
      requiresPackaging: false,
      requiresTexture: true,
      requiresHumanScale: false,
      singleReferenceSafe: intent.evidenceConstraints.textureInsidePrimaryOnly,
    });
  }
  if (effectiveRole === 'lifestyle') {
    const preferred: ReferenceRole[] = intent.creativeDegreesOfFreedom.allowHumanInteraction && hasScale
      ? (hasAlt ? ['HUMAN_SCALE', 'ALTERNATE'] : ['HUMAN_SCALE', 'FRONT'])
      : (hasAlt ? ['ALTERNATE', 'FRONT'] : ['FRONT']);
    return freeze({
      requiredReferences: baseRequired,
      preferredReferences: preferred,
      requiresPackaging: false,
      requiresTexture: false,
      requiresHumanScale: intent.creativeDegreesOfFreedom.allowHumanInteraction,
      singleReferenceSafe: true,
    });
  }
  const preferred: ReferenceRole[] = effectiveRole === 'artistic' && hasApp
    ? ['APPLICATOR', 'ALTERNATE', 'FRONT']
    : hasAlt ? ['ALTERNATE', 'FRONT'] : ['FRONT'];
  return freeze({
    requiredReferences: baseRequired,
    preferredReferences: preferred,
    requiresPackaging: false,
    requiresTexture: false,
    requiresHumanScale: false,
    singleReferenceSafe: true,
  });
}

/** Constructs 1–2 genuinely distinct, evidence-compatible CreativeConcept candidates for a role. */
export function buildConceptCandidatesForRole(input: BuildConceptCandidatesInput): readonly CreativeConcept[] {
  const materials = safeMaterials(input.theme, input.intent);
  const cues = safeCues(input.theme, input.intent);
  const refReqs = resolveRefRequirements(input.effectiveRole, input.availableRoles, input.intent);
  const drafts = buildRoleDrafts(input.effectiveRole, {
    subject: input.subject,
    theme: input.theme,
    intent: input.intent,
    materials,
    cues,
    placementHint: containerPlacementHint(input.subject),
  });
  const reqTags = resolveRequirementTags(input.intent);

  return drafts.map(draft => freeze({
    conceptId: `${input.theme.themeId}:${input.effectiveRole}:${draft.suffix}`,
    slotId: input.requestedRole,
    requestedRole: input.requestedRole,
    effectiveRole: input.effectiveRole,
    creativeObjective: draft.objective,
    visualConcept: draft.visualConcept,
    environment: applyUserContextPhrase(draft.environment, input.intent),
    shotScale: draft.shotScale,
    cameraPerspective: draft.cameraPerspective,
    composition: input.intent.hardUserRequirements.intentionalConsistency
      ? 'Consistent centered editorial anchor aligned across campaign shots per user request'
      : draft.composition,
    lightingArrangement: draft.lightingArrangement,
    productInteraction: draft.productInteraction,
    visualMechanism: input.intent.hardUserRequirements.intentionalConsistency
      ? 'architectural-presentation'
      : draft.visualMechanism,
    supportingMaterials: draft.materials,
    props: draft.props,
    evidenceRequirements: refReqs,
    identityConstraints: [
      input.theme.colorHarmony.productPrecedence,
      'Preserve authentic container geometry, typography, and confirmed colors without duplicating product instances.',
    ],
    themeCompatibility: { themeId: input.theme.themeId, cohesionSummary: `${input.theme.englishName}: ${input.theme.mood}` },
    userIntentCompatibility: {
      honorsRestrictions: true,
      incorporatesRequirements: reqTags,
      intentionalConsistencyApplied: input.intent.hardUserRequirements.intentionalConsistency,
    },
  }));
}

/** Projects a structured CreativeConcept into the canonical delivered AssetSpec schema. */
export function projectConceptToAssetSpec(
  concept: CreativeConcept,
  subject: DerivedProductSubject,
  packagingInsidePrimaryOnly: boolean,
): AssetSpec {
  const requiredObjects: AssetSpec['requiredObjects'] =
    concept.effectiveRole === 'packaging' && !packagingInsidePrimaryOnly
      ? [{ name: subject.objectNoun, count: 1 }, { name: 'product packaging', count: 1 }]
      : concept.effectiveRole === 'texture'
        ? [{ name: subject.objectNoun, count: 1 }, { name: 'formula texture swatch', count: 1 }]
        : [{ name: subject.objectNoun, count: 1 }];

  return {
    slotId: concept.slotId,
    requestedRole: concept.requestedRole,
    effectiveRole: concept.effectiveRole,
    scene: `Photograph one ${subject.displaySubject} ${concept.productInteraction}, set in ${concept.environment}.`.slice(0, 400),
    framing: `${concept.shotScale}; ${concept.cameraPerspective}; ${concept.composition}`.slice(0, 220),
    lighting: concept.lightingArrangement.slice(0, 200),
    requiredObjects,
    props: [...concept.props].slice(0, 4),
    preferredReferences: [...concept.evidenceRequirements.preferredReferences],
    requiredReferences: [...concept.evidenceRequirements.requiredReferences],
  };
}

function inferMechanismFromText(text: string, effectiveRole: EffectiveRole): VisualMechanismId {
  if (/\b(?:abstract sculptural|tactile abstract)\b/i.test(text)) return 'abstract-decorative-materials';
  if (/\b(?:refract|prism|caustic|optical|beam)\b/i.test(text)) return 'optical-refraction';
  if (/\b(?:reflect|mirror)\b/i.test(text)) return 'controlled-reflection';
  if (/\b(?:swatch|texture|tight oblique macro)\b/i.test(text)) return 'macro-detail';
  if (/\b(?:vanity|bathroom|routine|daily|counter)\b/i.test(text)) return 'daily-use-environment';
  if (/\b(?:botanical|foliage|leaf|garden|linen)\b/i.test(text)) return 'botanical-context';
  if (/\b(?:stepped|tier|geometric gallery|diagonal)\b/i.test(text)) return 'geometric-layering';
  if (/\b(?:studio plinth|display ledge)\b/i.test(text)) return 'architectural-presentation';
  if (/\b(?:abstract|sculptural|alcove)\b/i.test(text)) return 'abstract-decorative-materials';
  if (/\b(?:monochrome editorial|open tonal negative space|minimal)\b/i.test(text)) return 'negative-space-composition';
  return effectiveRole === 'packaging' ? 'material-contrast' : 'architectural-presentation';
}

/** Normalizes any baseline or external LLM AssetSpec into a CreativeConcept for shared diversity/validation. */
export function extractConceptFromAssetSpec(asset: AssetSpec, themeId: DesignThemeId): CreativeConcept {
  const framingParts = asset.framing.split(';').map(p => p.trim()).filter(Boolean);
  const setInMatch = /\bset in\s+(.+?)\.?$/i.exec(asset.scene);
  return freeze({
    conceptId: `extracted:${asset.slotId}:${asset.effectiveRole}`,
    slotId: asset.slotId,
    requestedRole: asset.requestedRole,
    effectiveRole: asset.effectiveRole,
    creativeObjective: `Role ${asset.effectiveRole} presentation`,
    visualConcept: asset.scene,
    environment: setInMatch ? setInMatch[1].trim() : asset.scene,
    shotScale: framingParts[0] ?? asset.framing,
    cameraPerspective: framingParts[1] ?? asset.framing,
    composition: framingParts[2] ?? asset.framing,
    lightingArrangement: asset.lighting,
    productInteraction: asset.scene,
    visualMechanism: inferMechanismFromText(`${asset.scene} ${asset.framing} ${asset.lighting}`, asset.effectiveRole),
    supportingMaterials: [...asset.props],
    props: [...asset.props],
    evidenceRequirements: {
      requiredReferences: [...asset.requiredReferences],
      preferredReferences: [...asset.preferredReferences],
      requiresPackaging: asset.effectiveRole === 'packaging' || asset.requiredReferences.includes('PACKAGING'),
      requiresTexture: asset.effectiveRole === 'texture' || asset.requiredReferences.includes('TEXTURE'),
      requiresHumanScale: asset.requiredReferences.includes('HUMAN_SCALE') || /\b(?:held in hand|hand holding|model holding)\b/i.test(asset.scene),
      singleReferenceSafe: asset.effectiveRole !== 'texture' && asset.effectiveRole !== 'packaging',
    },
    identityConstraints: [],
    themeCompatibility: { themeId, cohesionSummary: themeId },
    userIntentCompatibility: { honorsRestrictions: true, incorporatesRequirements: [], intentionalConsistencyApplied: false },
  });
}
