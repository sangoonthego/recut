import { freeze } from '../../generation-preparation/generation-spec';
import type { CampaignValidationResult } from '../planning/campaign-validator';
import type { ResolvedCreativeIntent } from '../planning/creative-intent';
import { normalizeCreativeText } from '../planning/diversity-evaluator';
import type { ThemeVisualDna } from '../theme-dna';
import { extractForbiddenEffectTags } from './planner';
import { validateAndNormalizeMaterialDescription } from './material-semantics';
import { getThemeEffectPolicy, ROLE_COMPATIBLE_TREATMENTS, VISUAL_TREATMENT_CATALOG } from './theme-policy';
import {
  CREATIVE_EFFECTS_LAYER_REVISION,
  type ArtDirectionValidationResult,
  type AssetArtDirectionPlan,
  type CreativeEffectSpec,
  type EffectRestrictionTag,
  type EffectValidationFinding,
  type ExtendedDiversityReport,
} from './types';

export interface ValidateCampaignArtDirectionInput {
  readonly plans: readonly AssetArtDirectionPlan[];
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly baseCampaignValidation?: CampaignValidationResult | null;
}

const WATER_TEXT = /\b(?:water|liquid|droplets?|splash(?:ing)?|wet|ripples?|fluid|aqua|moisture\s?drops?)\b/i;
const BOTANICAL_TEXT = /\b(?:botanical|foliage|leaf|leaves|floral|flowers?|petals?|plant\s?stems?|herbs?)\b/i;
const PARTICLE_TEXT = /\b(?:particles?|dust|sparkles?|glitter|shards?|confetti|motes?|mist|haze)\b/i;
const FABRIC_TEXT = /\b(?:fabric|silk|satin|cloth|velvet|linen\s?drape|ribbon\s?fabric)\b/i;
const GEOMETRY_OVERRIDE = /\b(?:reshape|bend|stretch|elongate|morph|deform|alter)\s+(?:the\s+)?(?:product|bottle|tube|jar|tin|compact|container|silhouette|proportions?|geometry)\b/i;
const COLOR_OVERRIDE = /\b(?:recolor|repaint|change\s+(?:product|bottle|tube|tin|label)\s+color|tint\s+(?:the\s+)?(?:product|label|container))\b/i;
const INGREDIENT_CLAIM = /\b(?:vitamin\s?c\s?slices?|hyaluronic\s?drops?|retinol\s?beads?|niacinamide\s?crystals?|aloe\s?vera\s?gel|collagen\s?strands?|citrus\s?slices?|botanical\s?extract\s?drops?|peptide\s?chains?)\b/i;
const EFFICACY_CLAIM = /\b(?:spf\s?\d+\+?\s?shield|uv\s?block(?:ing)?\s?\d+%|clinical\s+proof|anti[- ]aging\s+barrier|reduces\s+wrinkles|\d+%\s+(?:hydration|protection|efficacy))\b/i;
const TEXTURE_FABRICATION = /\b(?:cream\s?(?:smear|swatch|dollop|swirl)|serum\s?(?:drop|puddle|swipe)|gel\s?swatch|formula\s?(?:swatch|splash|smear|blob|texture\s?pile)|lotion\s?swirl)\b/i;
const PACKAGING_FABRICATION = /\b(?:retail\s?(?:box|carton)|outer\s?carton|packaging\s?box|unboxing\s?carton)\b/i;
const LABEL_OCCLUSION_TEXT = /\b(?:cover(?:ing)?\s+(?:the\s+)?(?:front\s+)?label|obscur(?:e|ing)\s+(?:the\s+)?(?:label|logo|text)|wrap(?:ping)?\s+across\s+(?:the\s+)?front\s+label|in\s+front\s+of\s+(?:the\s+)?label)\b/i;
const NO_EFFECTS_RESTRICTION = /\b(?:no (?:visual )?effects?|no cinematic effects?|effect[- ]free|pure clean studio only|minimalist only)\b/i;

function effectText(effect: CreativeEffectSpec): string {
  return [
    effect.label,
    effect.visualMechanism,
    effect.materialCharacteristics,
    effect.apparentMotion,
    effect.lightingInteraction,
  ].join(' ');
}

function violatesForbiddenTag(
  effect: CreativeEffectSpec,
  forbiddenTags: ReadonlySet<EffectRestrictionTag>,
): EffectRestrictionTag | null {
  for (const tag of effect.restrictionTags) {
    if (forbiddenTags.has(tag)) return tag;
  }
  const text = effectText(effect);
  if (forbiddenTags.has('water') && WATER_TEXT.test(text)) return 'water';
  if (forbiddenTags.has('botanical') && BOTANICAL_TEXT.test(text)) return 'botanical';
  if (forbiddenTags.has('particles') && PARTICLE_TEXT.test(text)) return 'particles';
  if (forbiddenTags.has('fabric') && FABRIC_TEXT.test(text)) return 'fabric';
  return null;
}

function validateSingleEffect(options: {
  readonly effect: CreativeEffectSpec;
  readonly isPrimary: boolean;
  readonly plan: AssetArtDirectionPlan;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly forbiddenTags: ReadonlySet<EffectRestrictionTag>;
  readonly findings: EffectValidationFinding[];
  readonly rejectedEffectIds: string[];
}): void {
  const { effect, isPrimary, plan, theme, intent, forbiddenTags, findings, rejectedEffectIds } = options;
  const text = effectText(effect);
  const fullContextText = `${text} ${plan.effectsPlan.spatialInteraction?.interactionDescription ?? ''} ${plan.effectsPlan.visualMetaphor ?? ''}`;

  const pushHard = (code: EffectValidationFinding['code'], message: string, repairEligible = false): void => {
    findings.push(freeze({
      code,
      severity: 'HARD_FAILURE',
      slotId: plan.slotId,
      effectId: effect.effectId,
      message,
      repairEligible,
    }));
    rejectedEffectIds.push(effect.effectId);
  };

  if (
    effect.occlusionRisk === 'HIGH'
    || (effect.depthPlane === 'MIDGROUND_PRODUCT_PLANE' && effect.occlusionRisk === 'MODERATE')
    || LABEL_OCCLUSION_TEXT.test(fullContextText)
  ) {
    pushHard(
      'EFFECT_LABEL_OCCLUSION_RISK',
      `Effect "${effect.label}" risks obscuring the product label or central silhouette.`,
      !isPrimary,
    );
  }
  if (GEOMETRY_OVERRIDE.test(fullContextText)) {
    pushHard(
      'EFFECT_PRODUCT_GEOMETRY_OVERRIDE',
      `Effect "${effect.label}" attempts to alter confirmed container geometry or proportions.`,
    );
  }
  if (COLOR_OVERRIDE.test(fullContextText)) {
    pushHard(
      'EFFECT_PRODUCT_COLOR_OVERRIDE',
      `Effect "${effect.label}" attempts to recolor or tint the confirmed product or label.`,
    );
  }
  if (INGREDIENT_CLAIM.test(fullContextText)) {
    pushHard(
      'EFFECT_UNSUPPORTED_INGREDIENT_CLAIM',
      `Effect "${effect.label}" introduces unsupported literal ingredient imagery.`,
    );
  }
  if (EFFICACY_CLAIM.test(fullContextText)) {
    pushHard(
      'EFFECT_UNSUPPORTED_EFFICACY_CLAIM',
      `Effect "${effect.label}" implies unverified SPF or scientific efficacy claims.`,
    );
  }
  if (!intent.evidenceConstraints.hasTextureEvidence && (effect.requiresTextureEvidence || TEXTURE_FABRICATION.test(fullContextText))) {
    pushHard(
      'EFFECT_FABRICATED_TEXTURE',
      `Effect "${effect.label}" depicts formula texture without verified texture evidence.`,
    );
  }
  if (!intent.evidenceConstraints.hasPackagingEvidence && (effect.requiresPackagingEvidence || PACKAGING_FABRICATION.test(fullContextText))) {
    pushHard(
      'EFFECT_FABRICATED_PACKAGING',
      `Effect "${effect.label}" depicts retail packaging without verified packaging evidence.`,
    );
  }

  const matTrace = validateAndNormalizeMaterialDescription({
    description: `${effect.materialCharacteristics}. ${effect.visualMechanism}`,
  });
  if (!matTrace.valid) {
    for (const mf of matTrace.compatibilityFindings) {
      if (mf.code === 'PRODUCT_FORMULATION_CONFUSION') {
        pushHard('EFFECT_FABRICATED_TEXTURE', mf.message);
      } else if (mf.code === 'PRODUCT_MATERIAL_OVERRIDE') {
        pushHard('EFFECT_PRODUCT_GEOMETRY_OVERRIDE', mf.message);
      }
    }
  }

  const blockedTag = violatesForbiddenTag(effect, forbiddenTags);
  if (blockedTag) {
    pushHard(
      'EFFECT_USER_RESTRICTION_VIOLATED',
      `Effect "${effect.label}" conflicts with explicit user restriction (${blockedTag}).`,
      !isPrimary,
    );
  }

  const themePolicy = getThemeEffectPolicy(theme.themeId);
  const allowedFamilies = new Set([...themePolicy.primaryFamilies, ...themePolicy.secondaryFamilies]);
  if (!allowedFamilies.has(effect.family)) {
    findings.push(freeze({
      code: 'EFFECT_THEME_INCOMPATIBLE',
      severity: isPrimary ? 'WARNING' : 'ADVISORY',
      slotId: plan.slotId,
      effectId: effect.effectId,
      message: `Effect family ${effect.family} ("${effect.label}") is outside the primary/secondary compatibility families for theme ${theme.themeId}.`,
      repairEligible: true,
    }));
  }
}

function jaccardTokenDistance(left: string, right: string): number {
  const nl = normalizeCreativeText(left);
  const nr = normalizeCreativeText(right);
  if (nl === nr) return 0;
  const tl = new Set(nl.split(' ').filter(t => t.length > 2));
  const tr = new Set(nr.split(' ').filter(t => t.length > 2));
  if (tl.size === 0 && tr.size === 0) return 0;
  let inter = 0;
  for (const t of tl) if (tr.has(t)) inter += 1;
  const union = tl.size + tr.size - inter;
  return union === 0 ? 0 : 1 - inter / union;
}

function primaryMechanismKey(plan: AssetArtDirectionPlan): string {
  if (plan.effectMode !== 'NONE' && plan.effectsPlan.primaryEffect) {
    return `effect:${plan.effectsPlan.primaryEffect.family}:${plan.effectsPlan.primaryEffect.effectId}`;
  }
  return `concept:${plan.creativeConcept.visualMechanism}`;
}

function spatialKey(plan: AssetArtDirectionPlan): string {
  return plan.effectsPlan.spatialInteraction?.primaryRelationship ?? 'NONE_DIRECT_COMPOSITION';
}

/**
 * Extended campaign-level diversity evaluation covering VisualTreatment, EffectMode,
 * primary creative mechanism, spatial interaction, environment, composition, lighting,
 * and shot scale. Explicitly groups correlated dimensions to avoid double-counting.
 */
export function evaluateExtendedCampaignDiversity(options: {
  readonly plans: readonly AssetArtDirectionPlan[];
  readonly theme: ThemeVisualDna;
  readonly intentionalConsistency?: boolean;
}): ExtendedDiversityReport {
  const { plans, theme } = options;
  const intentional = Boolean(options.intentionalConsistency);

  const uniqueVisualTreatments = new Set(plans.map(p => p.visualTreatment)).size;
  const uniqueEffectModes = new Set(plans.map(p => p.effectMode)).size;
  const uniquePrimaryMechanisms = new Set(plans.map(primaryMechanismKey)).size;
  const uniqueSpatialInteractions = new Set(plans.map(spatialKey)).size;
  const uniqueEnvironments = new Set(plans.map(p => normalizeCreativeText(p.creativeConcept.environment))).size;
  const uniqueCompositions = new Set(plans.map(p => normalizeCreativeText(p.creativeConcept.composition))).size;
  const uniqueLightingArrangements = new Set(plans.map(p => normalizeCreativeText(p.creativeConcept.lightingArrangement))).size;
  const uniqueShotScales = new Set(plans.map(p => normalizeCreativeText(p.creativeConcept.shotScale))).size;

  const effectFreeAssetCount = plans.filter(p => p.effectMode === 'NONE').length;
  const effectsEnabledAssetCount = plans.length - effectFreeAssetCount;
  const themeCohesionPreserved = plans.every(p => p.themeId === theme.themeId);

  // Pairwise anti-double-counting distance (correlated pairs merged into single bounded factors):
  // - Execution Approach (VisualTreatment + EffectMode): 0.20 (half weight each so correlated pair <= 0.20)
  // - Mechanism & Spatial Choreography (PrimaryMechanism + SpatialInteraction): 0.24
  // - Environment: 0.20
  // - Composition: 0.14
  // - Lighting: 0.12
  // - Shot Scale: 0.10
  // Sum of weights = 1.00
  let pairCount = 0;
  let totalDistance = 0;
  for (let i = 0; i < plans.length; i += 1) {
    for (let j = i + 1; j < plans.length; j += 1) {
      const a = plans[i];
      const b = plans[j];
      const treatmentDiff = a.visualTreatment === b.visualTreatment ? 0 : 1;
      const modeDiff = a.effectMode === b.effectMode ? 0 : 1;
      const executionApproachDist = 0.65 * treatmentDiff + 0.35 * modeDiff;

      const mechDiff = primaryMechanismKey(a) === primaryMechanismKey(b) ? 0 : 1;
      const spaceDiff = spatialKey(a) === spatialKey(b) ? 0 : 1;
      const mechanismAndSpaceDist = 0.65 * mechDiff + 0.35 * spaceDiff;

      const envDist = jaccardTokenDistance(a.creativeConcept.environment, b.creativeConcept.environment);
      const compDist = jaccardTokenDistance(a.creativeConcept.composition, b.creativeConcept.composition);
      const lightDist = jaccardTokenDistance(a.creativeConcept.lightingArrangement, b.creativeConcept.lightingArrangement);
      const scaleDist = jaccardTokenDistance(a.creativeConcept.shotScale, b.creativeConcept.shotScale);

      totalDistance +=
        executionApproachDist * 0.20
        + mechanismAndSpaceDist * 0.24
        + envDist * 0.20
        + compDist * 0.14
        + lightDist * 0.12
        + scaleDist * 0.10;
      pairCount += 1;
    }
  }

  const score = pairCount === 0 ? 1 : Number((totalDistance / pairCount).toFixed(4));
  const warnings: string[] = [];

  if (!intentional && plans.length >= 3) {
    const dominantCount = plans.filter(p => p.effectMode === 'DOMINANT').length;
    if (dominantCount === plans.length) {
      warnings.push('All campaign slots use DOMINANT visual effects; consider complementary effect-free or subtle treatments.');
    }
    if (uniqueVisualTreatments === 1) {
      warnings.push(`All ${plans.length} campaign slots share one visual treatment (${plans[0].visualTreatment}).`);
    }
  }

  return freeze({
    slotCount: plans.length,
    uniqueVisualTreatments,
    uniqueEffectModes,
    uniquePrimaryMechanisms,
    uniqueSpatialInteractions,
    uniqueEnvironments,
    uniqueCompositions,
    uniqueLightingArrangements,
    uniqueShotScales,
    effectFreeAssetCount,
    effectsEnabledAssetCount,
    hasMixedEffectModes: effectFreeAssetCount > 0 && effectsEnabledAssetCount > 0,
    themeCohesionPreserved,
    intentionalConsistencyApplied: intentional,
    extendedDiversityScore: score,
    warnings,
    heuristicDisclaimer:
      'Anti-double-counting planning heuristic in [0,1] across grouped artistic dimensions; does NOT measure rendered image diversity or visual quality.',
  });
}

/**
 * Shared provider-neutral validator for deterministic and external LLM art direction
 * and Creative Effects plans. Enforces product protection, evidence constraints,
 * explicit user restrictions, role/theme compatibility, and campaign-level diversity.
 */
export function validateCampaignArtDirection(
  input: ValidateCampaignArtDirectionInput,
): ArtDirectionValidationResult {
  const { plans, theme, intent, baseCampaignValidation = null } = input;
  const forbiddenTags = extractForbiddenEffectTags(intent);
  const restrictionsText = intent.hardUserRequirements.explicitRestrictions.join(' ; ');
  const noEffectsAllowed = NO_EFFECTS_RESTRICTION.test(restrictionsText);
  const findings: EffectValidationFinding[] = [];
  const rejectedEffectIds: string[] = [];

  for (const plan of plans) {
    const desc = VISUAL_TREATMENT_CATALOG[plan.visualTreatment];
    if (!ROLE_COMPATIBLE_TREATMENTS[plan.effectiveRole].includes(plan.visualTreatment)) {
      findings.push(freeze({
        code: 'EFFECT_ROLE_INCOMPATIBLE',
        severity: 'HARD_FAILURE',
        slotId: plan.slotId,
        effectId: null,
        message: `Visual treatment ${plan.visualTreatment} is incompatible with semantic role ${plan.effectiveRole}.`,
        repairEligible: false,
      }));
    }
    if (desc.requiresTextureEvidence && !intent.evidenceConstraints.hasTextureEvidence) {
      findings.push(freeze({
        code: 'TREATMENT_EVIDENCE_UNSUPPORTED',
        severity: 'HARD_FAILURE',
        slotId: plan.slotId,
        effectId: null,
        message: `Treatment ${plan.visualTreatment} requires verified formula texture evidence.`,
        repairEligible: false,
      }));
    }

    if (noEffectsAllowed && plan.effectMode !== 'NONE') {
      findings.push(freeze({
        code: 'EFFECT_USER_RESTRICTION_VIOLATED',
        severity: 'HARD_FAILURE',
        slotId: plan.slotId,
        effectId: plan.effectsPlan.primaryEffect?.effectId ?? null,
        message: `Slot "${plan.slotId}" activates ${plan.effectMode} effects despite explicit no-effects restriction.`,
        repairEligible: true,
      }));
    }

    if (plan.effectMode === 'NONE') {
      if (plan.effectsPlan.primaryEffect !== null || plan.effectsPlan.supportingEffects.length > 0) {
        findings.push(freeze({
          code: 'EFFECT_MODE_NONE_HAS_EFFECTS',
          severity: 'HARD_FAILURE',
          slotId: plan.slotId,
          effectId: plan.effectsPlan.primaryEffect?.effectId ?? null,
          message: `Slot "${plan.slotId}" declares effectMode NONE but still contains attached effects.`,
          repairEligible: true,
        }));
      }
      continue;
    }

    if (!plan.effectsPlan.primaryEffect) {
      findings.push(freeze({
        code: 'EFFECT_MODE_ACTIVE_MISSING_PRIMARY',
        severity: 'HARD_FAILURE',
        slotId: plan.slotId,
        effectId: null,
        message: `Slot "${plan.slotId}" declares effectMode ${plan.effectMode} without a primary visual effect.`,
        repairEligible: false,
      }));
      continue;
    }

    if (plan.effectsPlan.supportingEffects.length > 2) {
      findings.push(freeze({
        code: 'TOO_MANY_SUPPORTING_EFFECTS',
        severity: 'WARNING',
        slotId: plan.slotId,
        effectId: null,
        message: `Slot "${plan.slotId}" specifies ${plan.effectsPlan.supportingEffects.length} supporting effects; limit to at most 2 to avoid clutter.`,
        repairEligible: true,
      }));
    }

    validateSingleEffect({
      effect: plan.effectsPlan.primaryEffect,
      isPrimary: true,
      plan,
      theme,
      intent,
      forbiddenTags,
      findings,
      rejectedEffectIds,
    });

    for (const sup of plan.effectsPlan.supportingEffects) {
      validateSingleEffect({
        effect: sup,
        isPrimary: false,
        plan,
        theme,
        intent,
        forbiddenTags,
        findings,
        rejectedEffectIds,
      });
    }
  }

  const extendedDiversity = evaluateExtendedCampaignDiversity({
    plans,
    theme,
    intentionalConsistency: intent.hardUserRequirements.intentionalConsistency,
  });

  for (const warning of extendedDiversity.warnings) {
    findings.push(freeze({
      code: 'TREATMENT_CONCENTRATION_WARNING',
      severity: 'ADVISORY',
      slotId: null,
      effectId: null,
      message: warning,
      repairEligible: false,
    }));
  }

  const hardFailures = findings.filter(f => f.severity === 'HARD_FAILURE');
  const warnings = findings.filter(f => f.severity === 'WARNING');
  const advisories = findings.filter(f => f.severity === 'ADVISORY');

  return freeze({
    valid: hardFailures.length === 0,
    hardFailures,
    warnings,
    advisories,
    repairedSlotIds: [],
    rejectedEffectIds: [...new Set(rejectedEffectIds)],
    extendedDiversity,
    baseCampaignValidation,
  });
}

/**
 * Bounded deterministic repair for safe optional issues (e.g., stripping excess/blocked
 * supporting effects or clearing stray effects on NONE slots). Never silently relaxes
 * mandatory hard failures on primary product protection, geometry, or fabricated claims.
 */
export function repairArtDirectionPlans(options: {
  readonly plans: readonly AssetArtDirectionPlan[];
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly initialValidation: ArtDirectionValidationResult;
}): {
  readonly plans: readonly AssetArtDirectionPlan[];
  readonly validation: ArtDirectionValidationResult;
  readonly repairedSlotIds: readonly string[];
} {
  const { plans, theme, intent, initialValidation } = options;
  const forbiddenTags = extractForbiddenEffectTags(intent);
  const repairedSlotIds: string[] = [];

  const repairedPlans = plans.map(plan => {
    const slotFindings = [...initialValidation.hardFailures, ...initialValidation.warnings].filter(
      f => f.slotId === plan.slotId && f.repairEligible,
    );
    if (slotFindings.length === 0) return plan;

    // Repair 1: NONE mode had stray effects -> strip cleanly
    if (plan.effectMode === 'NONE') {
      repairedSlotIds.push(plan.slotId);
      return freeze({
        ...plan,
        effectsPlan: freeze({
          ...plan.effectsPlan,
          revision: CREATIVE_EFFECTS_LAYER_REVISION,
          visualMetaphor: null,
          primaryEffect: null,
          supportingEffects: [],
          spatialInteraction: null,
          cinematicLighting: null,
          depthComposition: null,
        }),
      });
    }

    // Repair 2: Drop blocked/occluding/excess supporting effects while keeping validated primary intact
    const safeSupporting = plan.effectsPlan.supportingEffects
      .filter(s => s.occlusionRisk !== 'HIGH' && !violatesForbiddenTag(s, forbiddenTags))
      .slice(0, 1);

    if (safeSupporting.length !== plan.effectsPlan.supportingEffects.length) {
      repairedSlotIds.push(plan.slotId);
      return freeze({
        ...plan,
        effectsPlan: freeze({
          ...plan.effectsPlan,
          supportingEffects: safeSupporting,
        }),
      });
    }
    return plan;
  });

  const revalidated = validateCampaignArtDirection({
    plans: repairedPlans,
    theme,
    intent,
    baseCampaignValidation: initialValidation.baseCampaignValidation,
  });

  const mergedValidation: ArtDirectionValidationResult = freeze({
    ...revalidated,
    repairedSlotIds: [...new Set(repairedSlotIds)],
    rejectedEffectIds: [...new Set([...initialValidation.rejectedEffectIds, ...revalidated.rejectedEffectIds])],
  });

  return freeze({
    plans: repairedPlans,
    validation: mergedValidation,
    repairedSlotIds: mergedValidation.repairedSlotIds,
  });
}
