import { freeze } from '../../generation-preparation/generation-spec';
import type { CreativeContext } from '../planning/adaptive-role-policy';
import type { CreativeConcept } from '../planning/creative-concept';
import type { ResolvedCreativeIntent } from '../planning/creative-intent';
import type { ThemeVisualDna } from '../theme-dna';
import {
  CREATIVE_EFFECT_TAXONOMY,
  getCreativeEffectById,
  instantiateEffectSpec,
} from './taxonomy';
import {
  getThemeEffectPolicy,
  inferProductCategoryHint,
  resolveArtisticIntensity,
  resolveEffectMode,
  ROLE_COMPATIBLE_TREATMENTS,
  VISUAL_TREATMENT_CATALOG,
} from './theme-policy';
import {
  CREATIVE_EFFECTS_LAYER_REVISION,
  type ArtisticIntensity,
  type AssetArtDirectionPlan,
  type CinematicLightingPlan,
  type CreativeEffectDefinition,
  type CreativeEffectsOptions,
  type CreativeEffectsPlan,
  type CreativeEffectSpec,
  type DepthCompositionPlan,
  type EffectRestrictionTag,
  type ExternalArtDirectionProposal,
  type ProductCategoryHint,
  type ProductProtectionConstraints,
  type SpatialInteractionPlan,
  type VisualTreatment,
} from './types';

export interface PlanCampaignArtDirectionInput {
  readonly context: CreativeContext;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly concepts: readonly CreativeConcept[];
  readonly options?: CreativeEffectsOptions;
}

const NO_WATER_OR_LIQUID = /\b(?:no water|no liquid|no droplets?|dry only|no splash|no fluid)\b/i;
const NO_BOTANICAL = /\b(?:no botanicals?|no foliage|no leaves|no plants?|no flowers?|no petals?)\b/i;
const NO_PARTICLES = /\b(?:no particles?|no dust|no sparkles?|no glitter|no shards?|no haze)\b/i;
const NO_FABRIC = /\b(?:no fabric|no silk|no satin|no cloth|no textile)\b/i;
const NO_EFFECTS = /\b(?:no (?:visual )?effects?|no cinematic effects?|effect[- ]free|pure clean studio only|minimalist only)\b/i;

export function extractForbiddenEffectTags(intent: ResolvedCreativeIntent): ReadonlySet<EffectRestrictionTag> {
  const tags = new Set<EffectRestrictionTag>();
  const text = intent.hardUserRequirements.explicitRestrictions.join(' ; ');
  if (!intent.creativeDegreesOfFreedom.allowWaterOrLiquidAccents || NO_WATER_OR_LIQUID.test(text)) {
    tags.add('water');
  }
  if (!intent.creativeDegreesOfFreedom.allowBotanicalAccents || NO_BOTANICAL.test(text)) {
    tags.add('botanical');
  }
  if (NO_PARTICLES.test(text)) {
    tags.add('particles');
  }
  if (NO_FABRIC.test(text)) {
    tags.add('fabric');
  }
  return tags;
}

function getConfirmedContainerDescription(context: CreativeContext): string {
  const containerFact = context.visualFacts.find(f => f.field === 'container');
  return containerFact?.value?.trim() || context.profile.facts.productType || context.profile.facts.category;
}

export function buildProductProtectionConstraints(
  context: CreativeContext,
  intent: ResolvedCreativeIntent,
): ProductProtectionConstraints {
  const containerDesc = getConfirmedContainerDescription(context);
  const singleRef = intent.evidenceConstraints.singleReferenceOnly;
  const statement = singleRef
    ? `Keep the front label unobstructed and preserve original ${containerDesc} geometry, proportions, and brand colors without inventing unseen sides.`
    : `Keep the front label unobstructed and preserve original ${containerDesc} geometry, proportions, material finish, and brand colors.`;

  return freeze({
    protectGeometry: true,
    protectProportions: true,
    protectColor: true,
    protectBrandIdentity: true,
    protectLabelReadability: true,
    protectPackagingStructure: true,
    protectConfirmedMaterials: true,
    maxAllowedOcclusionRisk: 'LOW',
    noFabricatedClaims: true,
    noFabricatedTexture: !intent.evidenceConstraints.hasTextureEvidence,
    explicitProtectionStatement: statement,
  });
}

function selectTreatmentForSlot(input: {
  readonly concept: CreativeConcept;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly usedTreatments: ReadonlySet<VisualTreatment>;
  readonly options?: CreativeEffectsOptions;
}): { readonly treatment: VisualTreatment; readonly reason: string } {
  const { concept, theme, intent, usedTreatments, options } = input;
  const role = concept.effectiveRole;
  const restrictionsText = intent.hardUserRequirements.explicitRestrictions.join(' ; ');
  const noEffects = options?.allowEffects === false || NO_EFFECTS.test(restrictionsText);

  const explicit = options?.preferredTreatmentBySlot?.[concept.slotId];
  if (explicit) {
    const desc = VISUAL_TREATMENT_CATALOG[explicit];
    if (desc.requiresTextureEvidence && !intent.evidenceConstraints.hasTextureEvidence) {
      return {
        treatment: 'CREATIVE_EDITORIAL',
        reason: `preferred ${explicit} requires verified texture evidence; downgraded to CREATIVE_EDITORIAL`,
      };
    }
    if (desc.compatibleRoles.includes(role)) {
      return { treatment: explicit, reason: 'explicit slot visual treatment preference' };
    }
  }

  if (intent.hardUserRequirements.intentionalConsistency) {
    if (role === 'texture' && intent.evidenceConstraints.hasTextureEvidence) {
      return { treatment: 'MACRO_SENSORY', reason: 'texture role preserves verified sensory detail under consistent campaign stage' };
    }
    const consistentTreatment: VisualTreatment = noEffects ? 'CLEAN_COMMERCIAL' : 'CREATIVE_EDITORIAL';
    return {
      treatment: consistentTreatment,
      reason: 'intentional campaign consistency aligns visual treatment across slots',
    };
  }

  if (role === 'texture') {
    if (intent.evidenceConstraints.hasTextureEvidence) {
      return { treatment: 'MACRO_SENSORY', reason: 'verified texture evidence supports tactile macro sensory treatment' };
    }
    return { treatment: 'CREATIVE_EDITORIAL', reason: 'texture evidence unavailable; avoiding fabricated macro sensory swatch' };
  }

  if (role === 'packaging') {
    return { treatment: 'CLEAN_COMMERCIAL', reason: 'packaging role prioritizes clean commercial clarity and carton legibility' };
  }

  if (role === 'lifestyle') {
    return { treatment: 'NATURAL_LIFESTYLE', reason: 'lifestyle role uses grounded natural daylight context without forced effects' };
  }

  if (role === 'hero') {
    return {
      treatment: usedTreatments.has('CREATIVE_EDITORIAL') ? 'CLEAN_COMMERCIAL' : 'CREATIVE_EDITORIAL',
      reason: 'hero role leads campaign with art-directed editorial poise while reserving dominant effects for expressive slots',
    };
  }

  if (role === 'alternate-hero') {
    const candidates: readonly VisualTreatment[] = noEffects
      ? ['CREATIVE_EDITORIAL', 'CLEAN_COMMERCIAL']
      : ['CONCEPTUAL_ART', 'CREATIVE_EDITORIAL', 'CLEAN_COMMERCIAL'];
    const chosen = candidates.find(t => !usedTreatments.has(t)) ?? candidates[0];
    return { treatment: chosen, reason: 'complementary treatment chosen jointly for alternate-hero slot' };
  }

  // role === 'artistic'
  if (noEffects) {
    return {
      treatment: 'CREATIVE_EDITORIAL',
      reason: 'artistic role executed as effect-free editorial art per user restriction',
    };
  }
  const themePolicy = getThemeEffectPolicy(theme.themeId);
  const artisticCandidates = themePolicy.preferredTreatmentsForArtistic.filter(
    t => ROLE_COMPATIBLE_TREATMENTS.artistic.includes(t),
  );
  const chosen = artisticCandidates.find(t => !usedTreatments.has(t)) ?? artisticCandidates[0] ?? 'CINEMATIC_EFFECTS';
  return {
    treatment: chosen,
    reason: `artistic role paired with theme-compatible ${chosen} treatment`,
  };
}

function isEffectAllowedByRestrictionsAndEvidence(
  def: CreativeEffectDefinition,
  forbiddenTags: ReadonlySet<EffectRestrictionTag>,
  intent: ResolvedCreativeIntent,
): boolean {
  if (def.restrictionTags.some(tag => forbiddenTags.has(tag))) return false;
  if (def.requiresTextureEvidence && !intent.evidenceConstraints.hasTextureEvidence) return false;
  if (def.requiresPackagingEvidence && !intent.evidenceConstraints.hasPackagingEvidence) return false;
  if (def.occlusionRisk === 'HIGH') return false;
  return true;
}

function rankEffectCandidates(input: {
  readonly themeId: ThemeVisualDna['themeId'];
  readonly treatment: VisualTreatment;
  readonly effectMode: 'SUBTLE' | 'DOMINANT';
  readonly productHint: ProductCategoryHint;
  readonly forbiddenTags: ReadonlySet<EffectRestrictionTag>;
  readonly intent: ResolvedCreativeIntent;
  readonly usedPrimaryEffectIds: ReadonlySet<string>;
  readonly usedFamilies: ReadonlySet<string>;
}): readonly CreativeEffectDefinition[] {
  const policy = getThemeEffectPolicy(input.themeId);
  const eligible = CREATIVE_EFFECT_TAXONOMY.filter(
    def =>
      def.compatibleThemes.includes(input.themeId)
      && def.allowedModes.includes(input.effectMode)
      && isEffectAllowedByRestrictionsAndEvidence(def, input.forbiddenTags, input.intent),
  );

  return [...eligible].sort((a, b) => {
    const score = (def: CreativeEffectDefinition): number => {
      let s = 0;
      const prefIdx = policy.preferredPrimaryEffectIds.indexOf(def.effectId);
      if (prefIdx >= 0) s += 45 - prefIdx * 5;
      if (policy.primaryFamilies.includes(def.family)) s += 20;
      else if (policy.secondaryFamilies.includes(def.family)) s += 10;
      if (def.compatibleTreatments.includes(input.treatment)) s += 18;
      if (def.compatibleProductHints.includes(input.productHint)) s += 16;
      if (!input.usedPrimaryEffectIds.has(def.effectId)) s += 25;
      if (!input.usedFamilies.has(def.family)) s += 10;
      if (def.occlusionRisk === 'NONE') s += 6;
      return s;
    };
    const diff = score(b) - score(a);
    return diff !== 0 ? diff : a.effectId.localeCompare(b.effectId);
  });
}

function selectSupportingEffect(input: {
  readonly primary: CreativeEffectDefinition;
  readonly themeId: ThemeVisualDna['themeId'];
  readonly effectMode: 'SUBTLE' | 'DOMINANT';
  readonly forbiddenTags: ReadonlySet<EffectRestrictionTag>;
  readonly intent: ResolvedCreativeIntent;
}): CreativeEffectSpec | null {
  if (input.effectMode !== 'DOMINANT') return null;
  const policy = getThemeEffectPolicy(input.themeId);
  for (const id of policy.preferredSupportingEffectIds) {
    if (id === input.primary.effectId) continue;
    const def = getCreativeEffectById(id);
    if (!def) continue;
    if (def.family === input.primary.family && def.defaultSpatialRelationship === input.primary.defaultSpatialRelationship) {
      continue;
    }
    if (!def.compatibleThemes.includes(input.themeId)) continue;
    if (!isEffectAllowedByRestrictionsAndEvidence(def, input.forbiddenTags, input.intent)) continue;
    return instantiateEffectSpec(def);
  }
  return null;
}

function buildSpatialInteraction(
  primary: CreativeEffectSpec,
  containerDesc: string,
): SpatialInteractionPlan {
  // Replace generic "behind the container" / "behind the product" / "around the product" with exact container noun to avoid double phrasing
  const localizedMechanism = primary.visualMechanism
    .replace(/\bbehind\s+the\s+(?:container|product)\b/i, `behind the ${containerDesc}`)
    .replace(/\baround\s+the\s+(?:container|product)\b/i, `around the ${containerDesc}`)
    .replace(/\bbehind\s+and\s+around\s+the\s+product\s+plane\b/i, `behind and around the ${containerDesc}`);

  const alreadyAnchored = localizedMechanism.toLowerCase().includes(containerDesc.toLowerCase());
  const relationPhrases: Readonly<Record<SpatialInteractionPlan['primaryRelationship'], string>> = {
    SURROUNDING: `surrounding the ${containerDesc} in an open halo while keeping the front silhouette unobstructed`,
    ORBITING: `orbiting cleanly around the ${containerDesc} in balanced depth without crossing the front label`,
    FRAMING: `framing the ${containerDesc} from behind to accentuate its authentic silhouette`,
    FLOWING_BEHIND: `sweeping cleanly behind the ${containerDesc} without obscuring the front label`,
    BACKGROUND_PASS_THROUGH: `stepping through layered background planes behind the ${containerDesc}`,
    SURFACE_REFLECTION: `projecting crisp reflections beneath and around the ${containerDesc}`,
    FOREGROUND_DEPTH: `framing only the extreme outer foreground corner well clear of the ${containerDesc}`,
    BACKGROUND_ATMOSPHERE: `receding softly into deep background air behind the sharp ${containerDesc}`,
  };
  const description = alreadyAnchored
    ? `${localizedMechanism}, leaving the front label unobstructed`
    : `${localizedMechanism}, ${relationPhrases[primary.spatialRelationship]}`;

  return freeze({
    primaryRelationship: primary.spatialRelationship,
    productDominanceRule: `The ${containerDesc} occupies the razor-sharp focal midground plane and remains the undisputed primary subject.`,
    interactionDescription: description,
  });
}

function buildDepthComposition(
  primary: CreativeEffectSpec,
  supporting: readonly CreativeEffectSpec[],
  containerDesc: string,
): DepthCompositionPlan {
  const fgSupport = supporting.find(s => s.depthPlane === 'FOREGROUND');
  const bgSupport = supporting.find(s => s.depthPlane === 'BACKGROUND');
  const foreground = fgSupport
    ? `Extreme outer edge subtle ${fgSupport.label.toLowerCase()} in soft bokeh, clear of label`
    : 'Clean unobstructed foreground leading directly to product plane';
  const midgroundProductPlane = `Razor-sharp focal midground anchored by one authentic ${containerDesc}`;
  const background = bgSupport
    ? `${primary.label} paired with subtle ${bgSupport.label.toLowerCase()} in graduated depth`
    : `${primary.label} recessed cleanly in controlled editorial depth`;

  return freeze({
    foreground,
    midgroundProductPlane,
    background,
    focalHierarchy: 'Product plane sharpest -> primary visual mechanism in structured depth -> clean tonal recession',
  });
}

function buildCinematicLighting(
  primary: CreativeEffectSpec,
  theme: ThemeVisualDna,
  artisticIntensity: ArtisticIntensity,
): CinematicLightingPlan {
  return freeze({
    keyLightCharacter: artisticIntensity === 'CINEMATIC'
      ? `Sculpted cinematic directional key honoring ${theme.lightingCharacter.toLowerCase()}`
      : `Controlled editorial key honoring ${theme.lightingCharacter.toLowerCase()}`,
    effectLightingInteraction: primary.lightingInteraction,
    productKeyNeutrality: 'Keep product face lighting color-neutral.',
  });
}

function buildNoEffectsPlan(input: {
  readonly artisticIntensity: ArtisticIntensity;
  readonly protection: ProductProtectionConstraints;
  readonly plannerSource: 'BASELINE_DETERMINISTIC' | 'EXTERNAL_LLM_PROPOSAL';
  readonly treatmentReason: string;
  readonly intensityReason: string;
  readonly effectModeReason: string;
  readonly evidenceBasis: readonly string[];
}): CreativeEffectsPlan {
  return freeze({
    revision: CREATIVE_EFFECTS_LAYER_REVISION,
    effectMode: 'NONE',
    artisticIntensity: input.artisticIntensity,
    visualMetaphor: null,
    primaryEffect: null,
    supportingEffects: [],
    spatialInteraction: null,
    cinematicLighting: null,
    depthComposition: null,
    productProtection: input.protection,
    provenance: {
      plannerSource: input.plannerSource,
      layerRevision: CREATIVE_EFFECTS_LAYER_REVISION,
      treatmentReason: input.treatmentReason,
      intensityReason: input.intensityReason,
      effectModeReason: input.effectModeReason,
      evidenceBasis: input.evidenceBasis,
    },
  });
}

function normalizeExternalProposal(input: {
  readonly proposal: ExternalArtDirectionProposal;
  readonly concept: CreativeConcept;
  readonly context: CreativeContext;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly protection: ProductProtectionConstraints;
  readonly evidenceBasis: readonly string[];
}): AssetArtDirectionPlan {
  const { proposal, concept, context, theme, protection, evidenceBasis } = input;
  const containerDesc = getConfirmedContainerDescription(context);

  const toSpec = (p: NonNullable<ExternalArtDirectionProposal['primaryEffect']>, idx: number): CreativeEffectSpec =>
    freeze({
      effectId: p.effectId ?? `ext_${proposal.slotId}_${idx}`,
      family: p.family,
      label: p.label,
      visualMechanism: p.visualMechanism,
      materialCharacteristics: p.materialCharacteristics,
      apparentMotion: p.apparentMotion,
      lightingInteraction: p.lightingInteraction,
      spatialRelationship: p.spatialRelationship,
      depthPlane: p.depthPlane,
      occlusionRisk: p.occlusionRisk,
      isDecorativeAbstraction: p.isDecorativeAbstraction ?? true,
      restrictionTags: [...(p.restrictionTags ?? [])],
      requiresTextureEvidence: Boolean(p.requiresTextureEvidence),
      requiresPackagingEvidence: Boolean(p.requiresPackagingEvidence),
    });

  const primarySpec = proposal.primaryEffect ? toSpec(proposal.primaryEffect, 0) : null;
  const supportingSpecs = (proposal.supportingEffects ?? []).map((s, idx) => toSpec(s, idx + 1));

  const customProtection: ProductProtectionConstraints = proposal.productProtectionStatement
    ? freeze({ ...protection, explicitProtectionStatement: proposal.productProtectionStatement })
    : protection;

  const effectsPlan: CreativeEffectsPlan = proposal.effectMode === 'NONE' && !primarySpec && supportingSpecs.length === 0
    ? buildNoEffectsPlan({
      artisticIntensity: proposal.artisticIntensity,
      protection: customProtection,
      plannerSource: 'EXTERNAL_LLM_PROPOSAL',
      treatmentReason: 'external art direction proposal',
      intensityReason: 'external art direction proposal',
      effectModeReason: 'external proposal explicitly selected effect-free mode',
      evidenceBasis,
    })
    : freeze({
      revision: CREATIVE_EFFECTS_LAYER_REVISION,
      effectMode: proposal.effectMode,
      artisticIntensity: proposal.artisticIntensity,
      visualMetaphor: proposal.visualMetaphor ?? (primarySpec ? `${primarySpec.label} in ${theme.englishName}` : null),
      primaryEffect: primarySpec,
      supportingEffects: supportingSpecs,
      spatialInteraction: primarySpec
        ? freeze({
          primaryRelationship: primarySpec.spatialRelationship,
          productDominanceRule: `The ${containerDesc} remains the sharp primary focal subject.`,
          interactionDescription: proposal.spatialInteractionDescription
            ?? buildSpatialInteraction(primarySpec, containerDesc).interactionDescription,
        })
        : null,
      cinematicLighting: primarySpec
        ? freeze({
          keyLightCharacter: `Art-directed key honoring ${theme.lightingCharacter.toLowerCase()}`,
          effectLightingInteraction: proposal.lightingInteractionDescription ?? primarySpec.lightingInteraction,
          productKeyNeutrality: 'Keep product face illumination neutral and color-accurate.',
        })
        : null,
      depthComposition: primarySpec
        ? freeze({
          foreground: proposal.depthComposition?.foreground ?? 'Unobstructed clean foreground framing',
          midgroundProductPlane: proposal.depthComposition?.midgroundProductPlane
            ?? `Sharp focal midground holding the authentic ${containerDesc}`,
          background: proposal.depthComposition?.background ?? `${primarySpec.materialCharacteristics} in controlled depth`,
          focalHierarchy: 'Product plane sharpest → visual mechanism in structured depth → clean backdrop',
        })
        : null,
      productProtection: customProtection,
      provenance: {
        plannerSource: 'EXTERNAL_LLM_PROPOSAL',
        layerRevision: CREATIVE_EFFECTS_LAYER_REVISION,
        treatmentReason: 'external art direction proposal',
        intensityReason: 'external art direction proposal',
        effectModeReason: `external proposal requested ${proposal.effectMode}`,
        evidenceBasis,
      },
    });

  return freeze({
    slotId: concept.slotId,
    requestedRole: concept.requestedRole,
    effectiveRole: concept.effectiveRole,
    themeId: theme.themeId,
    visualTreatment: proposal.visualTreatment,
    artisticIntensity: proposal.artisticIntensity,
    effectMode: proposal.effectMode,
    creativeConcept: concept,
    effectsPlan,
  });
}

/**
 * Jointly plans VisualTreatment, ArtisticIntensity, EffectMode, and optional CreativeEffectsPlan
 * across all slots in a campaign, or normalizes external LLM art-direction proposals onto the
 * identical internal model so both pass the exact same validator and compiler boundary.
 */
export function planCampaignArtDirection(
  input: PlanCampaignArtDirectionInput,
): readonly AssetArtDirectionPlan[] {
  const { context, theme, intent, concepts, options } = input;
  const containerDesc = getConfirmedContainerDescription(context);
  const productHint = inferProductCategoryHint({
    category: context.profile.facts.category,
    productType: context.profile.facts.productType,
    containerDescription: containerDesc,
  });
  const forbiddenTags = extractForbiddenEffectTags(intent);
  const protection = buildProductProtectionConstraints(context, intent);
  const evidenceBasis: readonly string[] = freeze([
    `categoryHint:${productHint}`,
    `singleRef:${intent.evidenceConstraints.singleReferenceOnly}`,
    `hasPackaging:${intent.evidenceConstraints.hasPackagingEvidence}`,
    `hasTexture:${intent.evidenceConstraints.hasTextureEvidence}`,
    `hasHumanScale:${intent.evidenceConstraints.hasHumanScaleEvidence}`,
  ]);

  const externalBySlot = new Map<string, ExternalArtDirectionProposal>(
    (options?.externalProposals ?? []).map(p => [p.slotId, p]),
  );

  const usedTreatments = new Set<VisualTreatment>();
  const usedPrimaryEffectIds = new Set<string>();
  const usedFamilies = new Set<string>();
  const allowEffects = options?.allowEffects ?? true;
  const plans: AssetArtDirectionPlan[] = [];

  for (const concept of concepts) {
    const ext = externalBySlot.get(concept.slotId);
    if (ext) {
      const normalized = normalizeExternalProposal({
        proposal: ext,
        concept,
        context,
        theme,
        intent,
        protection,
        evidenceBasis,
      });
      usedTreatments.add(normalized.visualTreatment);
      if (normalized.effectsPlan.primaryEffect) {
        usedPrimaryEffectIds.add(normalized.effectsPlan.primaryEffect.effectId);
        usedFamilies.add(normalized.effectsPlan.primaryEffect.family);
      }
      plans.push(normalized);
      continue;
    }

    const { treatment, reason: treatmentReason } = selectTreatmentForSlot({
      concept,
      theme,
      intent,
      usedTreatments,
      options,
    });
    const { intensity, reason: intensityReason } = resolveArtisticIntensity({
      effectiveRole: concept.effectiveRole,
      treatment,
      intent,
      preferredIntensity: options?.preferredIntensityBySlot?.[concept.slotId],
    });
    const { effectMode, reason: effectModeReason } = resolveEffectMode({
      treatment,
      artisticIntensity: intensity,
      intent,
      allowEffects,
      preferredEffectMode: options?.preferredEffectModeBySlot?.[concept.slotId],
    });

    usedTreatments.add(treatment);

    if (effectMode === 'NONE') {
      plans.push(freeze({
        slotId: concept.slotId,
        requestedRole: concept.requestedRole,
        effectiveRole: concept.effectiveRole,
        themeId: theme.themeId,
        visualTreatment: treatment,
        artisticIntensity: intensity,
        effectMode: 'NONE',
        creativeConcept: concept,
        effectsPlan: buildNoEffectsPlan({
          artisticIntensity: intensity,
          protection,
          plannerSource: 'BASELINE_DETERMINISTIC',
          treatmentReason,
          intensityReason,
          effectModeReason,
          evidenceBasis,
        }),
      }));
      continue;
    }

    const ranked = rankEffectCandidates({
      themeId: theme.themeId,
      treatment,
      effectMode,
      productHint,
      forbiddenTags,
      intent,
      usedPrimaryEffectIds,
      usedFamilies,
    });

    const chosenDef = ranked[0];
    if (!chosenDef) {
      // Honest fallback when strict restrictions eliminate all compatible effects: cleanly fall back to NONE
      plans.push(freeze({
        slotId: concept.slotId,
        requestedRole: concept.requestedRole,
        effectiveRole: concept.effectiveRole,
        themeId: theme.themeId,
        visualTreatment: treatment === 'CINEMATIC_EFFECTS' ? 'CREATIVE_EDITORIAL' : treatment,
        artisticIntensity: intensity,
        effectMode: 'NONE',
        creativeConcept: concept,
        effectsPlan: buildNoEffectsPlan({
          artisticIntensity: intensity,
          protection,
          plannerSource: 'BASELINE_DETERMINISTIC',
          treatmentReason,
          intensityReason,
          effectModeReason: 'no compatible effects remained after user restrictions and evidence filters; executing effect-free',
          evidenceBasis,
        }),
      }));
      continue;
    }

    const primarySpec = instantiateEffectSpec(chosenDef);
    const supporting = selectSupportingEffect({
      primary: chosenDef,
      themeId: theme.themeId,
      effectMode,
      forbiddenTags,
      intent,
    });
    const supportingEffects = supporting ? [supporting] : [];
    const policy = getThemeEffectPolicy(theme.themeId);
    const visualMetaphor = `${chosenDef.label} expressing ${policy.visualMetaphorStyle} around the ${containerDesc}`;

    usedPrimaryEffectIds.add(primarySpec.effectId);
    usedFamilies.add(primarySpec.family);

    plans.push(freeze({
      slotId: concept.slotId,
      requestedRole: concept.requestedRole,
      effectiveRole: concept.effectiveRole,
      themeId: theme.themeId,
      visualTreatment: treatment,
      artisticIntensity: intensity,
      effectMode,
      creativeConcept: concept,
      effectsPlan: freeze({
        revision: CREATIVE_EFFECTS_LAYER_REVISION,
        effectMode,
        artisticIntensity: intensity,
        visualMetaphor,
        primaryEffect: primarySpec,
        supportingEffects,
        spatialInteraction: buildSpatialInteraction(primarySpec, containerDesc),
        cinematicLighting: buildCinematicLighting(primarySpec, theme, intensity),
        depthComposition: buildDepthComposition(primarySpec, supportingEffects, containerDesc),
        productProtection: protection,
        provenance: {
          plannerSource: 'BASELINE_DETERMINISTIC',
          layerRevision: CREATIVE_EFFECTS_LAYER_REVISION,
          treatmentReason,
          intensityReason,
          effectModeReason,
          evidenceBasis,
        },
      }),
    }));
  }

  return freeze(plans);
}
