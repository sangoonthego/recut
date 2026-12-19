import { freeze } from '../../generation-preparation/generation-spec';
import type { EffectiveRole } from '../planning/asset-creative-direction';
import type { ResolvedCreativeIntent } from '../planning/creative-intent';
import type { DesignThemeId } from '../theme-dna';
import type {
  ArtisticIntensity,
  EffectFamily,
  EffectMode,
  ProductCategoryHint,
  VisualTreatment,
} from './types';

export interface ThemeEffectPolicy {
  readonly themeId: DesignThemeId;
  readonly primaryFamilies: readonly EffectFamily[];
  readonly secondaryFamilies: readonly EffectFamily[];
  readonly preferredPrimaryEffectIds: readonly string[];
  readonly preferredSupportingEffectIds: readonly string[];
  readonly preferredTreatmentsForArtistic: readonly VisualTreatment[];
  readonly visualMetaphorStyle: string;
}

export interface TreatmentPolicyDescriptor {
  readonly treatment: VisualTreatment;
  readonly description: string;
  readonly defaultEffectMode: EffectMode;
  readonly allowedEffectModes: readonly EffectMode[];
  readonly compatibleRoles: readonly EffectiveRole[];
  readonly requiresTextureEvidence: boolean;
}

/**
 * Six-theme compatibility matrix guiding candidate effect & treatment selection
 * without duplicating ThemeVisualDna or forcing one fixed scene per theme.
 */
export const THEME_EFFECT_POLICIES: Readonly<Record<DesignThemeId, ThemeEffectPolicy>> = freeze({
  'sculptural-luxury': {
    themeId: 'sculptural-luxury',
    primaryFamilies: ['MATERIAL_DYNAMICS'],
    secondaryFamilies: ['OPTICAL', 'PARTICLE_ATMOSPHERIC', 'BOTANICAL_ORGANIC'],
    preferredPrimaryEffectIds: [
      'mat_flowing_fabric',
      'mat_metallic_fold',
      'mat_organic_material_wave',
      'opt_refractive_halo',
    ],
    preferredSupportingEffectIds: ['part_layered_atmospheric_depth', 'part_luminous_dust', 'gfx_foreground_depth_framing'],
    preferredTreatmentsForArtistic: ['CINEMATIC_EFFECTS', 'CONCEPTUAL_ART', 'CREATIVE_EDITORIAL'],
    visualMetaphorStyle: 'tactile sculptural poise and draped luxury movement',
  },
  'optical-art': {
    themeId: 'optical-art',
    primaryFamilies: ['OPTICAL'],
    secondaryFamilies: ['GRAPHIC_SPATIAL', 'PARTICLE_ATMOSPHERIC', 'MATERIAL_DYNAMICS'],
    preferredPrimaryEffectIds: [
      'opt_sculptural_light_ribbon',
      'opt_prismatic_refraction',
      'opt_refractive_halo',
      'opt_iridescent_dispersion',
      'opt_caustics',
    ],
    preferredSupportingEffectIds: ['opt_caustics', 'part_crystalline_fragments', 'gfx_foreground_depth_framing'],
    preferredTreatmentsForArtistic: ['CINEMATIC_EFFECTS', 'CONCEPTUAL_ART'],
    visualMetaphorStyle: 'precision optical refraction and luminous spectral geometry',
  },
  'botanical-editorial': {
    themeId: 'botanical-editorial',
    primaryFamilies: ['BOTANICAL_ORGANIC', 'MATERIAL_DYNAMICS'],
    secondaryFamilies: ['PARTICLE_ATMOSPHERIC', 'OPTICAL'],
    preferredPrimaryEffectIds: [
      'bot_leaf_shadow_pattern',
      'bot_organic_sculptural_form',
      'bot_suspended_silhouettes',
      'mat_organic_material_wave',
      'mat_flowing_fabric',
    ],
    preferredSupportingEffectIds: ['part_layered_atmospheric_depth', 'part_luminous_dust', 'opt_caustics'],
    preferredTreatmentsForArtistic: ['CREATIVE_EDITORIAL', 'CINEMATIC_EFFECTS', 'CONCEPTUAL_ART'],
    visualMetaphorStyle: 'organic sunlit botanical rhythm and tactile natural craft',
  },
  'abstract-liquid': {
    themeId: 'abstract-liquid',
    primaryFamilies: ['MATERIAL_DYNAMICS', 'OPTICAL'],
    secondaryFamilies: ['PARTICLE_ATMOSPHERIC', 'SCIENTIFIC_ABSTRACTION'],
    preferredPrimaryEffectIds: [
      'mat_suspended_translucent_ribbon',
      'mat_sculptural_fluid_form',
      'opt_sculptural_light_ribbon',
      'opt_prismatic_refraction',
      'opt_refractive_halo',
    ],
    preferredSupportingEffectIds: ['opt_caustics', 'part_luminous_dust', 'part_layered_atmospheric_depth'],
    preferredTreatmentsForArtistic: ['CINEMATIC_EFFECTS', 'CONCEPTUAL_ART'],
    visualMetaphorStyle: 'luminous fluid translucency and weightless backlit motion',
  },
  'clinical-science': {
    themeId: 'clinical-science',
    primaryFamilies: ['SCIENTIFIC_ABSTRACTION', 'OPTICAL'],
    secondaryFamilies: ['MATERIAL_DYNAMICS', 'PARTICLE_ATMOSPHERIC'],
    preferredPrimaryEffectIds: [
      'sci_translucent_structure',
      'sci_controlled_light_field',
      'sci_molecular_geometry',
      'mat_floating_geometric_structure',
      'opt_prismatic_refraction',
    ],
    preferredSupportingEffectIds: ['opt_caustics', 'part_layered_atmospheric_depth', 'gfx_foreground_depth_framing'],
    preferredTreatmentsForArtistic: ['CINEMATIC_EFFECTS', 'CONCEPTUAL_ART', 'CREATIVE_EDITORIAL'],
    visualMetaphorStyle: 'architectural scientific clarity and structured light precision',
  },
  'modern-bold': {
    themeId: 'modern-bold',
    primaryFamilies: ['GRAPHIC_SPATIAL'],
    secondaryFamilies: ['OPTICAL', 'MATERIAL_DYNAMICS'],
    preferredPrimaryEffectIds: [
      'gfx_kinetic_geometric_forms',
      'gfx_layered_color_field',
      'mat_floating_geometric_structure',
      'opt_iridescent_dispersion',
      'mat_metallic_fold',
    ],
    preferredSupportingEffectIds: ['gfx_foreground_depth_framing', 'opt_sculptural_light_ribbon'],
    preferredTreatmentsForArtistic: ['CONCEPTUAL_ART', 'CINEMATIC_EFFECTS', 'CREATIVE_EDITORIAL'],
    visualMetaphorStyle: 'kinetic graphic spatial geometry and assertive tonal contrast',
  },
});

export const VISUAL_TREATMENT_CATALOG: Readonly<Record<VisualTreatment, TreatmentPolicyDescriptor>> = freeze({
  CLEAN_COMMERCIAL: {
    treatment: 'CLEAN_COMMERCIAL',
    description: 'High-clarity commercial studio presentation prioritizing immediate product & label legibility without visual effects.',
    defaultEffectMode: 'NONE',
    allowedEffectModes: ['NONE', 'SUBTLE'],
    compatibleRoles: ['hero', 'alternate-hero', 'packaging'],
    requiresTextureEvidence: false,
  },
  CREATIVE_EDITORIAL: {
    treatment: 'CREATIVE_EDITORIAL',
    description: 'Sophisticated art-directed editorial composition using deliberate lighting, proportion, and materials; valid effect-free or with subtle accents.',
    defaultEffectMode: 'NONE',
    allowedEffectModes: ['NONE', 'SUBTLE'],
    compatibleRoles: ['hero', 'alternate-hero', 'packaging', 'artistic', 'lifestyle'],
    requiresTextureEvidence: false,
  },
  NATURAL_LIFESTYLE: {
    treatment: 'NATURAL_LIFESTYLE',
    description: 'Authentic real-world personal-care setting with natural daylight and grounded proportions; effect-free by default.',
    defaultEffectMode: 'NONE',
    allowedEffectModes: ['NONE', 'SUBTLE'],
    compatibleRoles: ['lifestyle'],
    requiresTextureEvidence: false,
  },
  CINEMATIC_EFFECTS: {
    treatment: 'CINEMATIC_EFFECTS',
    description: 'Cinematic advertising key visual anchored by one dominant, product-relevant visual effect mechanism and layered spatial depth.',
    defaultEffectMode: 'DOMINANT',
    allowedEffectModes: ['SUBTLE', 'DOMINANT'],
    compatibleRoles: ['artistic', 'hero', 'alternate-hero'],
    requiresTextureEvidence: false,
  },
  CONCEPTUAL_ART: {
    treatment: 'CONCEPTUAL_ART',
    description: 'Expressive sculptural or graphic visual metaphor elevating campaign art direction through deliberate spatial forms.',
    defaultEffectMode: 'DOMINANT',
    allowedEffectModes: ['NONE', 'SUBTLE', 'DOMINANT'],
    compatibleRoles: ['artistic', 'alternate-hero', 'hero'],
    requiresTextureEvidence: false,
  },
  MACRO_SENSORY: {
    treatment: 'MACRO_SENSORY',
    description: 'Evidence-grounded tactile macro detail highlighting verified formula texture without fabricating unavailable sensory swatches.',
    defaultEffectMode: 'NONE',
    allowedEffectModes: ['NONE', 'SUBTLE'],
    compatibleRoles: ['texture'],
    requiresTextureEvidence: true,
  },
});

export const ROLE_COMPATIBLE_TREATMENTS: Readonly<Record<EffectiveRole, readonly VisualTreatment[]>> = freeze({
  hero: ['CREATIVE_EDITORIAL', 'CLEAN_COMMERCIAL', 'CINEMATIC_EFFECTS', 'CONCEPTUAL_ART'],
  'alternate-hero': ['CONCEPTUAL_ART', 'CREATIVE_EDITORIAL', 'CLEAN_COMMERCIAL', 'CINEMATIC_EFFECTS'],
  packaging: ['CLEAN_COMMERCIAL', 'CREATIVE_EDITORIAL'],
  lifestyle: ['NATURAL_LIFESTYLE', 'CREATIVE_EDITORIAL'],
  artistic: ['CINEMATIC_EFFECTS', 'CONCEPTUAL_ART', 'CREATIVE_EDITORIAL'],
  texture: ['MACRO_SENSORY'],
});

export function getThemeEffectPolicy(themeId: DesignThemeId): ThemeEffectPolicy {
  return THEME_EFFECT_POLICIES[themeId];
}

/**
 * Generic, product-name-agnostic category classification derived only from
 * category, productType, and confirmed container text. Never matches brand names.
 */
export function inferProductCategoryHint(input: {
  readonly category: string;
  readonly productType?: string;
  readonly containerDescription?: string;
}): ProductCategoryHint {
  const combined = `${input.category} ${input.productType ?? ''} ${input.containerDescription ?? ''}`.toLowerCase();
  if (/\b(?:sunscreen|spf|sunblock|uv\s?milk|sun\s?fluid|sun\s?cream)\b/.test(combined)) return 'SUNSCREEN';
  if (/\b(?:serum|ampoule|essence|dropper|concentrate|elixir)\b/.test(combined)) return 'SERUM';
  if (/\b(?:compact|palette|blush|highlighter|eyeshadow|cushion|lipstick)\b/.test(combined)) return 'COSMETIC_COMPACT';
  if (/\b(?:cleanser|wash|micellar|foaming|gel\s?cleanser|toner)\b/.test(combined)) return 'CLEANSER';
  if (/\b(?:moisturizer|cream|creme|balm|lotion|emulsion|tin|jar)\b/.test(combined)) return 'MOISTURIZER';
  return 'GENERAL_BEAUTY';
}

const NO_EFFECTS_RESTRICTION = /\b(?:no (?:visual )?effects?|no cinematic effects?|effect[- ]free|pure clean studio only|minimalist only)\b/i;
const SUBTLE_EFFECTS_PREF = /\b(?:subtle effects?|restrained effects?|minimal effects?|understated editorial)\b/i;
const CINEMATIC_PREF = /\b(?:cinematic|dramatic|high[- ]impact|hero key visual|editorial drama)\b/i;

export function resolveArtisticIntensity(input: {
  readonly effectiveRole: EffectiveRole;
  readonly treatment: VisualTreatment;
  readonly intent: ResolvedCreativeIntent;
  readonly preferredIntensity?: ArtisticIntensity;
}): { readonly intensity: ArtisticIntensity; readonly reason: string } {
  if (input.preferredIntensity) {
    return { intensity: input.preferredIntensity, reason: 'explicit slot artistic intensity preference' };
  }
  const restrictionsText = input.intent.hardUserRequirements.explicitRestrictions.join(' ; ');
  const requirementsText = input.intent.userPreferences.creativeRequirements.join(' ; ');

  if (NO_EFFECTS_RESTRICTION.test(restrictionsText)) {
    return { intensity: 'CLEAN', reason: 'explicit user restriction requests minimal/effect-free presentation' };
  }
  if (input.effectiveRole === 'packaging') {
    return {
      intensity: input.treatment === 'CREATIVE_EDITORIAL' ? 'EDITORIAL' : 'CLEAN',
      reason: 'packaging role prioritizes verified label and carton legibility',
    };
  }
  if (input.effectiveRole === 'lifestyle') {
    return {
      intensity: input.treatment === 'CREATIVE_EDITORIAL' ? 'EDITORIAL' : 'CLEAN',
      reason: 'lifestyle role prioritizes believable daily proportions and natural daylight',
    };
  }
  if (input.effectiveRole === 'texture') {
    return { intensity: 'EDITORIAL', reason: 'texture role balances macro clarity with editorial craft' };
  }
  if (input.effectiveRole === 'artistic') {
    if (SUBTLE_EFFECTS_PREF.test(requirementsText)) {
      return { intensity: 'EDITORIAL', reason: 'user creative notes prefer understated editorial restraint' };
    }
    return { intensity: 'CINEMATIC', reason: 'artistic role supports flagship cinematic artistic expression' };
  }
  if (input.treatment === 'CLEAN_COMMERCIAL') {
    return { intensity: 'CLEAN', reason: 'clean commercial treatment prioritizes restrained clarity' };
  }
  if (input.treatment === 'CINEMATIC_EFFECTS' || CINEMATIC_PREF.test(requirementsText)) {
    return { intensity: 'CINEMATIC', reason: 'cinematic treatment or explicit creative direction selected' };
  }
  return { intensity: 'EDITORIAL', reason: 'default editorial artistic intensity for hero/flagship asset' };
}

export function resolveEffectMode(input: {
  readonly treatment: VisualTreatment;
  readonly artisticIntensity: ArtisticIntensity;
  readonly intent: ResolvedCreativeIntent;
  readonly allowEffects: boolean;
  readonly preferredEffectMode?: EffectMode;
}): { readonly effectMode: EffectMode; readonly reason: string } {
  const restrictionsText = input.intent.hardUserRequirements.explicitRestrictions.join(' ; ');
  if (!input.allowEffects || NO_EFFECTS_RESTRICTION.test(restrictionsText)) {
    return {
      effectMode: 'NONE',
      reason: !input.allowEffects
        ? 'creative effects disabled by option'
        : 'explicit user restriction forbids visual effects',
    };
  }

  const descriptor = VISUAL_TREATMENT_CATALOG[input.treatment];
  if (input.preferredEffectMode) {
    if (descriptor.allowedEffectModes.includes(input.preferredEffectMode)) {
      return { effectMode: input.preferredEffectMode, reason: 'explicit slot effect mode preference' };
    }
    return {
      effectMode: descriptor.defaultEffectMode,
      reason: `requested effect mode "${input.preferredEffectMode}" incompatible with ${input.treatment}; using ${descriptor.defaultEffectMode}`,
    };
  }

  const requirementsText = input.intent.userPreferences.creativeRequirements.join(' ; ');
  if (SUBTLE_EFFECTS_PREF.test(requirementsText) && descriptor.allowedEffectModes.includes('SUBTLE')) {
    return { effectMode: 'SUBTLE', reason: 'user preference requests subtle restrained effects' };
  }

  // Explicitly keep artisticIntensity decoupled from effectMode:
  // CREATIVE_EDITORIAL, CLEAN_COMMERCIAL, NATURAL_LIFESTYLE, MACRO_SENSORY default to NONE!
  if (input.treatment === 'CINEMATIC_EFFECTS') {
    return {
      effectMode: input.artisticIntensity === 'CLEAN' ? 'SUBTLE' : 'DOMINANT',
      reason: 'cinematic effects treatment activates structured primary visual mechanism',
    };
  }
  if (input.treatment === 'CONCEPTUAL_ART') {
    return {
      effectMode: input.artisticIntensity === 'CINEMATIC' ? 'DOMINANT' : 'SUBTLE',
      reason: 'conceptual art treatment activates sculptural/spatial visual metaphor',
    };
  }
  return {
    effectMode: 'NONE',
    reason: `${input.treatment} treatment executes through lighting, composition, and materials without visual effects`,
  };
}
