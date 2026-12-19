import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import type { CreativeConcept } from '../planning/creative-concept';
import type { ResolvedCreativeIntent, VisualMechanismId } from '../planning/creative-intent';
import type { AssetArtDirectionPlan, EffectFamily } from './types';

export type MechanismResolutionOutcome = 'PRESERVE' | 'COMPLEMENT' | 'REPLACE' | 'REJECT';

export interface MechanismResolutionTrace {
  readonly originalLegacyMechanism: VisualMechanismId;
  readonly proposedPrimaryMechanism: string | null;
  readonly outcome: MechanismResolutionOutcome;
  readonly reason: string;
  readonly resolvedDominantMechanism: string;
  readonly retainedSupportingMechanisms: readonly string[];
  readonly removedOrReplacedInstructions: readonly string[];
  readonly affectedDependentInstructions: readonly string[];
  readonly evidenceAndIntentConstraints: readonly string[];
  readonly keepLegacyMechanismInstruction: boolean;
  readonly staleLegacyTokensToClean: readonly string[];
}

const COMPLEMENTARY_FAMILIES_BY_LEGACY: Readonly<Record<VisualMechanismId, readonly EffectFamily[]>> = {
  'optical-refraction': ['OPTICAL'],
  'controlled-reflection': ['OPTICAL'],
  'botanical-context': ['BOTANICAL_ORGANIC'],
  'geometric-layering': ['GRAPHIC_SPATIAL', 'SCIENTIFIC_ABSTRACTION', 'MATERIAL_DYNAMICS'],
  'abstract-decorative-materials': ['MATERIAL_DYNAMICS', 'SCIENTIFIC_ABSTRACTION', 'BOTANICAL_ORGANIC', 'GRAPHIC_SPATIAL'],
  'material-contrast': ['MATERIAL_DYNAMICS', 'GRAPHIC_SPATIAL'],
  'architectural-presentation': ['SCIENTIFIC_ABSTRACTION', 'GRAPHIC_SPATIAL'],
  'negative-space-composition': ['PARTICLE_ATMOSPHERIC', 'OPTICAL'],
  'daily-use-environment': ['BOTANICAL_ORGANIC', 'OPTICAL', 'PARTICLE_ATMOSPHERIC'],
  'macro-detail': ['OPTICAL', 'PARTICLE_ATMOSPHERIC'],
};

const MECHANISM_KEYWORDS_IN_USER_REQ: Readonly<Record<VisualMechanismId, RegExp>> = {
  'optical-refraction': /\b(?:optical\s+refraction|prismatic\s+refraction|refractive\s+glass)\b/i,
  'controlled-reflection': /\b(?:mirror\s+reflection|controlled\s+reflection)\b/i,
  'botanical-context': /\b(?:botanical\s+context|foliage\s+context)\b/i,
  'geometric-layering': /\b(?:geometric\s+layering|stepped\s+tiers?)\b/i,
  'abstract-decorative-materials': /\b(?:abstract\s+decorative\s+materials?)\b/i,
  'material-contrast': /\b(?:material\s+contrast)\b/i,
  'architectural-presentation': /\b(?:architectural\s+plinth|architectural\s+presentation)\b/i,
  'negative-space-composition': /\b(?:pure\s+negative\s+space|monochrome\s+negative\s+space|minimal\s+negative\s+space)\b/i,
  'daily-use-environment': /\b(?:daily\s+vanity|daily\s+use\s+environment)\b/i,
  'macro-detail': /\b(?:macro\s+detail|macro\s+swatch)\b/i,
};

function isUserMandatedLegacyMechanism(
  legacyMechanism: VisualMechanismId,
  intent: ResolvedCreativeIntent,
): boolean {
  if (intent.userPreferences.preferredMechanisms.includes(legacyMechanism)) {
    return true;
  }
  const reqText = intent.userPreferences.creativeRequirements.join(' ; ');
  const pattern = MECHANISM_KEYWORDS_IN_USER_REQ[legacyMechanism];
  return Boolean(reqText && pattern?.test(reqText));
}

function deriveStaleTokensForReplacedMechanism(
  legacyMechanism: VisualMechanismId,
  proposedFamily: EffectFamily,
): readonly string[] {
  if (legacyMechanism === 'optical-refraction' && proposedFamily !== 'OPTICAL') {
    return ['optical refraction', 'refractive light', 'prismatic edge caustics'];
  }
  if (legacyMechanism === 'abstract-decorative-materials') {
    return ['abstract decorative materials'];
  }
  if (legacyMechanism === 'botanical-context' && proposedFamily !== 'BOTANICAL_ORGANIC') {
    return ['botanical foliage', 'botanical shadow play'];
  }
  return [legacyMechanism.replace(/-/g, ' ')];
}

/**
 * Resolves the single coherent dominant creative mechanism for an experimental asset,
 * enforcing strict precedence:
 *   Worker/Contract -> Product Identity & Evidence -> Explicit User Intent -> Role
 *   -> Validated Creative Direction -> Theme Cohesion -> Optional Details.
 *
 * Logical outcomes:
 * - PRESERVE: Effect-free (NONE) assets preserve the legacy CreativeConcept mechanism untouched.
 * - REJECT: Explicit user-mandated legacy mechanism conflicts with an incompatible proposed effect.
 * - COMPLEMENT: Same/compatible visual family unifies under the structured primary effect with
 *   compatible supporting mechanisms retained and duplicate legacy mechanism wording removed.
 * - REPLACE: Incompatible legacy fallback (e.g. optical-refraction on sculptural-luxury fabric)
 *   is cleanly replaced by the validated primary effect along with stale dependent framing/scene wording.
 */
export function resolveCreativeMechanism(options: {
  readonly legacyConcept: CreativeConcept;
  readonly artDirection: AssetArtDirectionPlan;
  readonly intent: ResolvedCreativeIntent;
}): MechanismResolutionTrace {
  const { legacyConcept, artDirection, intent } = options;
  const legacyMech = legacyConcept.visualMechanism;
  const primary = artDirection.effectsPlan.primaryEffect;
  const supportingLabels = artDirection.effectsPlan.supportingEffects.map(s => s.label);
  const constraints: string[] = [
    `theme:${artDirection.themeId}`,
    `role:${artDirection.effectiveRole}`,
    `treatment:${artDirection.visualTreatment}`,
    `effectMode:${artDirection.effectMode}`,
    ...intent.hardUserRequirements.explicitRestrictions.map(r => `restriction:${r}`),
  ];

  // 1. PRESERVE — Effect-free assets retain legacy creative mechanism verbatim
  if (artDirection.effectMode === 'NONE' || !primary) {
    return freeze({
      originalLegacyMechanism: legacyMech,
      proposedPrimaryMechanism: null,
      outcome: 'PRESERVE',
      reason: 'Effect mode is NONE; preserving validated effect-free legacy creative mechanism with zero cinematic effect injection.',
      resolvedDominantMechanism: legacyMech,
      retainedSupportingMechanisms: [],
      removedOrReplacedInstructions: [],
      affectedDependentInstructions: [],
      evidenceAndIntentConstraints: constraints,
      keepLegacyMechanismInstruction: true,
      staleLegacyTokensToClean: [],
    });
  }

  const complementaryFamilies = COMPLEMENTARY_FAMILIES_BY_LEGACY[legacyMech] ?? [];
  const isFamilyCompatible = complementaryFamilies.includes(primary.family);
  const userMandatedLegacy = isUserMandatedLegacyMechanism(legacyMech, intent);

  // 2. REJECT — Newly proposed effect cannot silently override an explicit user-mandated incompatible mechanism
  if (userMandatedLegacy && !isFamilyCompatible) {
    throw new GenerationError('DESIGN_MECHANISM_CONFLICT', false, [
      `user_mandated:${legacyMech}`,
      `incompatible_proposed:${primary.effectId}:${primary.family}`,
    ]);
  }

  // 3. COMPLEMENT — Compatible family unifies cleanly without duplicate mechanism statements
  if (isFamilyCompatible && legacyMech !== 'abstract-decorative-materials') {
    return freeze({
      originalLegacyMechanism: legacyMech,
      proposedPrimaryMechanism: primary.label,
      outcome: 'COMPLEMENT',
      reason: `Proposed primary effect "${primary.label}" (${primary.family}) refines and complements legacy "${legacyMech}"; unified into one dominant structured instruction without duplicate mechanism wording.`,
      resolvedDominantMechanism: primary.label,
      retainedSupportingMechanisms: supportingLabels,
      removedOrReplacedInstructions: ['dir_mechanism'],
      affectedDependentInstructions: ['dir_scene', 'dir_framing', 'dir_lighting'],
      evidenceAndIntentConstraints: constraints,
      keepLegacyMechanismInstruction: false,
      staleLegacyTokensToClean: [],
    });
  }

  // 4. REPLACE — Legacy theme-blind/generic fallback replaced cleanly by validated primary effect
  return freeze({
    originalLegacyMechanism: legacyMech,
    proposedPrimaryMechanism: primary.label,
    outcome: 'REPLACE',
    reason: `Replaced theme-blind/generic legacy mechanism "${legacyMech}" with validated ${artDirection.themeId} primary mechanism "${primary.label}" (${primary.family}) and harmonized dependent framing/scene/lighting instructions.`,
    resolvedDominantMechanism: primary.label,
    retainedSupportingMechanisms: supportingLabels,
    removedOrReplacedInstructions: ['dir_mechanism'],
    affectedDependentInstructions: ['dir_scene', 'dir_framing', 'dir_lighting'],
    evidenceAndIntentConstraints: constraints,
    keepLegacyMechanismInstruction: false,
    staleLegacyTokensToClean: deriveStaleTokensForReplacedMechanism(legacyMech, primary.family),
  });
}

/**
 * Harmonizes AssetSpec framing when an experimental primary effect replaces an incompatible
 * legacy artistic draft (preventing stale "against refractive light" or "macro-artistic" leakage).
 */
export function resolveMechanismConsistentFraming(artDirection: AssetArtDirectionPlan): string {
  const primary = artDirection.effectsPlan.primaryEffect;
  if (!primary) return '';
  switch (primary.family) {
    case 'MATERIAL_DYNAMICS':
      return 'Dynamic medium-close sculptural hero frame; Expressive slightly low editorial perspective; Balanced focal hierarchy framing crisp container silhouette against flowing background materials';
    case 'OPTICAL':
      return 'Dynamic close-to-medium editorial artistic frame; Expressive low-angle upward perspective; Bold diagonal composition contrasting crisp product silhouette against sculpted optical light';
    case 'SCIENTIFIC_ABSTRACTION':
      return 'Crisp medium-close architectural editorial frame; Measured eye-to-slight-low perspective; Disciplined geometric focal balance anchoring the container cleanly in front of layered depth planes';
    case 'BOTANICAL_ORGANIC':
      return 'Airy medium-close editorial art frame; Gentle natural eye-level perspective; Organic off-center rhythm balancing the sharp product against soft sunlit shadow patterns';
    case 'GRAPHIC_SPATIAL':
      return 'Bold medium-close graphic editorial frame; Confident slightly low dynamic perspective; Assertive diagonal focal hierarchy anchoring the sharp product against layered geometric planes';
    case 'PARTICLE_ATMOSPHERIC':
      return 'Atmospheric medium-close cinematic frame; Subtle low editorial perspective; Layered foreground-to-background depth centering the razor-sharp product silhouette';
  }
}

/**
 * Produces a concise, non-repetitive AssetSpec scene description aligned with the resolved
 * dominant mechanism (no stale "contrasted against abstract decorative materials" or repeated
 * material blobs).
 */
export function resolveMechanismConsistentScene(options: {
  readonly baseScene: string;
  readonly artDirection: AssetArtDirectionPlan;
  readonly containerDesc: string;
}): string {
  const { artDirection, containerDesc } = options;
  const primary = artDirection.effectsPlan.primaryEffect;
  if (!primary) return options.baseScene;
  const themeLabel = artDirection.themeId.replace(/-/g, ' ');
  const article = /^[aeiou]/i.test(themeLabel) ? 'an' : 'a';
  return `Photograph one ${containerDesc} positioned upright as the sharp primary subject in ${article} ${themeLabel} editorial studio environment.`.slice(0, 395);
}
