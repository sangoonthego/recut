import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import { validateDesign } from './contract';

export type DesignThemeId = components['schemas']['DesignWireThemeId'];
export type ThemeSpec = components['schemas']['ThemeSpec'];

export const CANONICAL_THEME_IDS: readonly DesignThemeId[] = Object.freeze([
  'sculptural-luxury',
  'optical-art',
  'botanical-editorial',
  'abstract-liquid',
  'clinical-science',
  'modern-bold',
]);

export interface ThemeColorHarmony {
  readonly palette: readonly string[];
  readonly guidance: string;
  readonly productPrecedence: string;
}

/**
 * Provider-neutral, storage-independent campaign aesthetic identity.
 * Defines campaign visual language, mood, color harmony, material preferences,
 * lighting character, and composition principles without prescribing one fixed
 * environment, camera angle, framing, or mandatory prop across asset roles.
 */
export interface ThemeVisualDna {
  readonly themeId: DesignThemeId;
  readonly themeRevision: number;
  readonly displayName: string;
  readonly englishName: string;
  readonly visualLanguage: string;
  readonly mood: string;
  readonly colorHarmony: ThemeColorHarmony;
  readonly aestheticCharacter: readonly string[];
  readonly materialPreferences: readonly string[];
  readonly lightingCharacter: string;
  readonly compositionPrinciples: string;
  readonly cohesionConstraints: readonly string[];
  readonly optionalCreativeCues: readonly string[];
}

const PRODUCT_PRECEDENCE_RULE =
  'Confirmed product identity, geometry, label, and colors always take precedence over theme palette and materials.';

const RAW_THEME_DNA: Readonly<Record<DesignThemeId, ThemeVisualDna>> = {
  'botanical-editorial': {
    themeId: 'botanical-editorial',
    themeRevision: 1,
    displayName: 'Cảm hứng thiên nhiên',
    englishName: 'Botanical Editorial',
    visualLanguage: 'Organic botanical-inspired editorial sensibility with natural warmth',
    mood: 'Natural, organic, unhurried daylight warmth',
    colorHarmony: {
      palette: ['#F4F0E6', '#E9DEC8', '#B84A78', '#6E8149', '#8E8475'],
      guidance: 'Warm plaster neutrals accented by restrained botanical greens and muted floral tones in surroundings',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['organic calm', 'tactile natural craft', 'quiet editorial restraint'],
    materialPreferences: ['woven natural linen', 'warm matte plaster', 'clear glass accents', 'unbleached ceramic'],
    lightingCharacter: 'Soft natural daylight warmth with gentle organic shadow texture',
    compositionPrinciples: 'Airy editorial negative space with relaxed organic visual rhythm',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Use botanical elements strictly as decorative atmosphere without implying unverified ingredients.',
    ],
    optionalCreativeCues: ['soft dappled foliage shadows', 'subtle natural linen texture'],
  },
  'sculptural-luxury': {
    themeId: 'sculptural-luxury',
    themeRevision: 1,
    displayName: 'Sang trọng nghệ thuật',
    englishName: 'Sculptural Luxury',
    visualLanguage: 'Refined sculptural elegance with tactile luxury poise',
    mood: 'Elegant, poised, quiet sculptural refinement',
    colorHarmony: {
      palette: ['#F1DFC0', '#C9A47B', '#B69676', '#9E7F61', '#6E543D'],
      guidance: 'Warm champagne, mineral taupe, and deep bronze tonal harmony in environment and accents',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['sculptural poise', 'tactile premium luxury', 'understated tonal depth'],
    materialPreferences: ['honed mineral stone', 'soft champagne satin', 'brushed champagne metal', 'matte suede accents'],
    lightingCharacter: 'Refined directional light with smooth tonal gradients and soft shadow falloff',
    compositionPrinciples: 'Sculptural balance with generous breathing room and calm tonal harmony',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Keep luxury accents understated so the confirmed product remains the focal anchor.',
    ],
    optionalCreativeCues: ['gentle draped satin movement', 'architectural travertine relief'],
  },
  'optical-art': {
    themeId: 'optical-art',
    themeRevision: 1,
    displayName: 'Nghệ thuật quang học',
    englishName: 'Optical Art',
    visualLanguage: 'Contemporary optical experimentation with crisp light interaction and visual geometry',
    mood: 'Clean, geometric, high-contrast refractive clarity',
    colorHarmony: {
      palette: ['#0A0B0E', '#E6E8EC', '#7C8A99', '#3C6E9C', '#C48A62'],
      guidance: 'High-contrast charcoal, cool silver, and restrained refractive accent tones in surroundings',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['optical precision', 'geometric light play', 'modern high contrast'],
    materialPreferences: ['clear optical glass', 'polished metallic accents', 'deep matte acrylic', 'prismatic glass edges'],
    lightingCharacter: 'Crisp high-contrast lighting with clean specular edges and subtle refractive accents',
    compositionPrinciples: 'Geometric visual rhythm with sharp focal hierarchy and crisp edge separation',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Keep optical refraction strictly decorative so product silhouette and label remain undistorted.',
    ],
    optionalCreativeCues: ['subtle prismatic edge caustics', 'layered geometric light planes'],
  },
  'abstract-liquid': {
    themeId: 'abstract-liquid',
    themeRevision: 1,
    displayName: 'Chất lỏng trừu tượng',
    englishName: 'Abstract Liquid',
    visualLanguage: 'Luminous fluid-inspired aesthetic emphasizing translucency and dynamic light',
    mood: 'Fluid, airy, luminous gloss',
    colorHarmony: {
      palette: ['#FFF7DF', '#FBE6A4', '#F4C96B', '#C98212', '#734206'],
      guidance: 'Luminous ivory and warm golden ambient light accents in backdrop and reflections',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['luminous translucency', 'dynamic light flow', 'airy glossy elegance'],
    materialPreferences: ['warm ivory glass', 'translucent glossy accents', 'clear optical surfaces', 'luminous crystal reflections'],
    lightingCharacter: 'Luminous warm backlit ambience with crisp glossy highlights and airy glow',
    compositionPrinciples: 'Weightless visual flow with open spatial depth and dynamic light balance',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Use fluid or glossy light cues strictly as decorative surroundings without fabricating unverified formula texture.',
    ],
    optionalCreativeCues: ['backlit translucent light ripples', 'weightless luminous specular reflections'],
  },
  'clinical-science': {
    themeId: 'clinical-science',
    themeRevision: 1,
    displayName: 'Khoa học hiện đại',
    englishName: 'Clinical Science',
    visualLanguage: 'Clean, precise contemporary scientific aesthetic conveying clarity and restraint',
    mood: 'Precise, refined, uncluttered modern clarity',
    colorHarmony: {
      palette: ['#E2F1FF', '#A8D4FA', '#3D8CE5', '#0E5EC9', '#073A87'],
      guidance: 'Crisp ice-white, cool glass neutrals, and measured cobalt accents applied to environment only',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['modern clinical precision', 'transparent cleanliness', 'disciplined minimalism'],
    materialPreferences: ['clear architectural glass', 'cool matte ceramic', 'brushed cool metal', 'clean translucent acrylic'],
    lightingCharacter: 'Clean neutral-cool illumination with crisp tonal clarity and accurate product color rendering',
    compositionPrinciples: 'Measured uncluttered visual hierarchy with crisp alignment and disciplined negative space',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Convey modern scientific clarity without forcing laboratory equipment or repeating one fixed tabletop across roles.',
    ],
    optionalCreativeCues: ['clean refractive glass shadow lines', 'subtle cool cobalt light accents'],
  },
  'modern-bold': {
    themeId: 'modern-bold',
    themeRevision: 1,
    displayName: 'Hiện đại phá cách',
    englishName: 'Modern Bold',
    visualLanguage: 'Contemporary expressive graphic aesthetic with confident color contrast',
    mood: 'Vibrant, confident, modern graphic energy',
    colorHarmony: {
      palette: ['#FF4C39', '#FF7A3D', '#FF4E9B', '#8A9CE6', '#5C348F'],
      guidance: 'Expressive coral, tangerine, magenta, and violet graphic backdrop accents keeping product colors accurate',
      productPrecedence: PRODUCT_PRECEDENCE_RULE,
    },
    aestheticCharacter: ['graphic boldness', 'expressive contemporary energy', 'confident color blocking'],
    materialPreferences: ['matte painted plaster', 'clean geometric blocks', 'bold tonal backdrops', 'crisp graphic shadow planes'],
    lightingCharacter: 'Confident high-clarity lighting with expressive color accents and crisp shadow definition',
    compositionPrinciples: 'Graphic visual contrast with assertive focal hierarchy and dynamic spatial balance',
    cohesionConstraints: [
      PRODUCT_PRECEDENCE_RULE,
      'Keep key light on the product neutral so expressive backdrop colors never tint confirmed product branding.',
    ],
    optionalCreativeCues: ['crisp diagonal graphic shadows', 'bold tonal color-blocked planes'],
  },
};

/**
 * Pure projection of provider-neutral ThemeVisualDna onto the canonical
 * Design Generation ThemeSpec contract without introducing scene-level mandates.
 */
export function toContractThemeSpec(dna: ThemeVisualDna): ThemeSpec {
  return validateDesign<ThemeSpec>('ThemeSpec', {
    themeId: dna.themeId,
    themeRevision: dna.themeRevision,
    mood: dna.mood,
    palette: [...dna.colorHarmony.palette],
    materials: [...dna.materialPreferences],
    lighting: dna.lightingCharacter,
    composition: dna.compositionPrinciples,
  });
}

const VALIDATED_THEME_DNA: Readonly<Record<DesignThemeId, ThemeVisualDna>> = Object.freeze(
  Object.fromEntries(
    CANONICAL_THEME_IDS.map((themeId) => {
      const dna = RAW_THEME_DNA[themeId];
      toContractThemeSpec(dna);
      return [themeId, freeze(structuredClone(dna))];
    }),
  ) as Record<DesignThemeId, ThemeVisualDna>,
);

export function isCanonicalThemeId(value: unknown): value is DesignThemeId {
  return typeof value === 'string' && (CANONICAL_THEME_IDS as readonly string[]).includes(value);
}

export function getThemeVisualDna(themeId: unknown): ThemeVisualDna {
  if (!isCanonicalThemeId(themeId)) {
    throw new GenerationError('DESIGN_THEME_UNKNOWN');
  }
  return VALIDATED_THEME_DNA[themeId];
}

export function listThemeVisualDna(): readonly ThemeVisualDna[] {
  return CANONICAL_THEME_IDS.map((themeId) => VALIDATED_THEME_DNA[themeId]);
}
