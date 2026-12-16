import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import { validateDesign } from './contract';

export type DesignThemeId = components['schemas']['DesignWireThemeId'];
export type ThemeSpec = components['schemas']['ThemeSpec'];
export type EffectiveRole = components['schemas']['DesignWireEffectiveRole'];

export const CANONICAL_THEME_IDS: readonly DesignThemeId[] = Object.freeze([
  'sculptural-luxury',
  'optical-art',
  'botanical-editorial',
  'abstract-liquid',
  'clinical-science',
  'modern-bold',
]);

export interface BaselineThemeProfile {
  readonly spec: ThemeSpec;
  readonly conceptLead: string;
  readonly surface: string;
  readonly artisticBackdrop: string;
  readonly textureSurface: string;
  readonly roleLighting: Readonly<Record<EffectiveRole, string>>;
  readonly defaultProps: readonly string[];
}

const RAW_THEME_PROFILES: Readonly<Record<DesignThemeId, BaselineThemeProfile>> = {
  'botanical-editorial': {
    spec: {
      themeId: 'botanical-editorial',
      themeRevision: 1,
      mood: 'Natural, organic, refined daylight',
      palette: ['#F4F0E6', '#E9DEC8', '#B84A78', '#6E8149', '#8E8475'],
      materials: ['natural linen', 'warm lime plaster', 'clear glass accents', 'dried botanicals'],
      lighting: 'Directional morning sun with crisp botanical leaf shadows and soft diffused fill',
      composition: 'Editorial negative space with asymmetric still-life balance and organic vertical flow',
    },
    conceptLead: 'Sunlit botanical editorial still life in warm organic daylight',
    surface: 'warm natural linen and textured plaster surface',
    artisticBackdrop: 'sculptural botanical leaf shadows across warm plaster',
    textureSurface: 'matte warm ceramic tile under sunlit linen ambience',
    roleLighting: {
      hero: 'Directional morning sunlight with soft natural fill',
      packaging: 'Even warm daylight preserving label and carton legibility',
      'alternate-hero': 'Angled morning sunlight with refined organic shadow depth',
      lifestyle: 'Soft window daylight casting subtle botanical shadows',
      artistic: 'Defined crisp botanical leaf shadows across sunlit plaster',
      texture: 'Low-angle raking morning light highlighting tactile texture',
    },
    defaultProps: ['folded natural linen edge'],
  },
  'sculptural-luxury': {
    spec: {
      themeId: 'sculptural-luxury',
      themeRevision: 1,
      mood: 'Elegant, premium, sculptural poise',
      palette: ['#F1DFC0', '#C9A47B', '#B69676', '#9E7F61', '#6E543D'],
      materials: ['champagne silk satin', 'matte mineral taupe', 'brushed champagne metal', 'soft suede'],
      lighting: 'Controlled directional studio key light with specular highlights on silk folds and velvet shadow falloff',
      composition: 'Centered monumental framing with sweeping fabric movement and clean tonal backdrop',
    },
    conceptLead: 'Sculptural luxury studio composition with draped champagne satin and warm mineral stone',
    surface: 'matte mineral taupe plinth draped with champagne silk satin',
    artisticBackdrop: 'sweeping sculpted champagne silk folds against warm tonal stone',
    textureSurface: 'honed warm travertine stone slab beside draped champagne satin',
    roleLighting: {
      hero: 'Controlled studio key light with smooth velvet shadow falloff',
      packaging: 'Balanced sculpted studio illumination keeping typography crisp',
      'alternate-hero': 'Sculpted three-quarter studio key with luminous satin rim highlights',
      lifestyle: 'Warm controlled studio light over refined vanity stone and silk',
      artistic: 'Dramatic grazing studio key carving specular highlights across silk folds',
      texture: 'Focused directional macro key revealing glossy texture relief',
    },
    defaultProps: ['draped champagne silk fold'],
  },
  'optical-art': {
    spec: {
      themeId: 'optical-art',
      themeRevision: 1,
      mood: 'Clean, geometric, high-contrast refractive precision',
      palette: ['#0A0B0E', '#E6E8EC', '#7C8A99', '#3C6E9C', '#C48A62'],
      materials: ['optical convex glass', 'polished chrome accents', 'obsidian acrylic', 'prismatic crystal edges'],
      lighting: 'High-contrast rim lighting with subtle prismatic dispersion highlights on a deep dark-field stage',
      composition: 'Layered geometric lens planes with crisp diagonal tension and sharp focal clarity',
    },
    conceptLead: 'High-contrast optical art stage with architectural refractive glass and crisp geometry',
    surface: 'deep obsidian acrylic stage with clean optical glass geometry',
    artisticBackdrop: 'layered convex optical glass planes casting subtle prismatic refractions',
    textureSurface: 'dark polished obsidian glass plate with subtle specular edge reflection',
    roleLighting: {
      hero: 'High-contrast studio rim light with crisp dark-field separation',
      packaging: 'Controlled dark-field key and clean edge fill preserving packaging details',
      'alternate-hero': 'Angled optical rim lighting with restrained prismatic edge highlights',
      lifestyle: 'Modern architectural dark-stone counter lit by crisp directional edge light',
      artistic: 'Refractive side lighting through convex optical glass creating clean light caustics',
      texture: 'Sharp directional specular macro lighting across dark reflective glass',
    },
    defaultProps: ['beveled optical glass block'],
  },
  'abstract-liquid': {
    spec: {
      themeId: 'abstract-liquid',
      themeRevision: 1,
      mood: 'Fluid, dynamic, luminous gloss',
      palette: ['#FFF7DF', '#FBE6A4', '#F4C96B', '#C98212', '#734206'],
      materials: ['translucent golden fluid', 'glossy liquid ribbons', 'warm ivory glass', 'luminous crystal'],
      lighting: 'Luminous golden backlight with crisp specular beads and translucent liquid glow',
      composition: 'Sweeping horizontal fluid movement with airy macro depth and weightless balance',
    },
    conceptLead: 'Luminous abstract liquid photography with backlit golden fluid motion and airy gloss',
    surface: 'warm ivory reflective glass surface with luminous golden backlight',
    artisticBackdrop: 'sweeping translucent golden fluid ribbons and suspended luminous droplets',
    textureSurface: 'glossy warm ivory glass plate illuminated by soft golden backlight',
    roleLighting: {
      hero: 'Luminous warm backlight paired with clean front fill for label clarity',
      packaging: 'Even warm studio fill over a softly backlit ivory reflective stage',
      'alternate-hero': 'Dynamic three-quarter golden backlight with crisp glossy specular edges',
      lifestyle: 'Airy sunlit reflective vanity surface with warm golden rim glow',
      artistic: 'Radiant translucent backlight accentuating flowing glossy liquid ribbons',
      texture: 'Macro translucent rim and raking light showing luminous surface sheen',
    },
    defaultProps: ['translucent glass wave accent'],
  },
  'clinical-science': {
    spec: {
      themeId: 'clinical-science',
      themeRevision: 1,
      mood: 'Precise, refined, transparent clinical clarity',
      palette: ['#E2F1FF', '#A8D4FA', '#3D8CE5', '#0E5EC9', '#073A87'],
      materials: ['borosilicate lab glass', 'reflective acrylic surface', 'clear optical water', 'brushed cool aluminum'],
      lighting: 'Crisp clinical studio wash with mirror-table reflection and clean glass edge highlights',
      composition: 'Balanced symmetrical layout with measured horizon line and uncluttered clinical focus',
    },
    conceptLead: 'Clean clinical science composition with borosilicate glass precision and cool reflective clarity',
    surface: 'reflective cool acrylic laboratory tabletop with crisp mirror reflection',
    artisticBackdrop: 'minimalist borosilicate glass cylinders and cool cobalt light refraction',
    textureSurface: 'clean white-blue laboratory glass slide with subtle mirror reflection',
    roleLighting: {
      hero: 'Crisp even clinical studio illumination with clean glass edge highlights',
      packaging: 'Precision neutral clinical lighting ensuring exact color and typography fidelity',
      'alternate-hero': 'Measured three-quarter clinical lighting with crisp surface reflection',
      lifestyle: 'Minimalist bright bathroom glass shelf with crisp sterile daylight',
      artistic: 'Cool directional laboratory light passing through clear borosilicate glass',
      texture: 'High-clarity neutral macro light exposing fine formula texture',
    },
    defaultProps: ['clear borosilicate glass dish'],
  },
  'modern-bold': {
    spec: {
      themeId: 'modern-bold',
      themeRevision: 1,
      mood: 'Vibrant, expressive, bold graphic energy',
      palette: ['#FF4C39', '#FF7A3D', '#FF4E9B', '#8A9CE6', '#5C348F'],
      materials: ['matte painted plaster', 'stepped geometric arches', 'saturated color backdrop', 'clean architectural blocks'],
      lighting: 'Vibrant split coral and magenta accent lighting with sharp graphic shadow lines and neutral product key',
      composition: 'Architectural framing arches with bold stepped silhouettes and high-contrast color blocking',
    },
    conceptLead: 'Modern bold graphic photography with architectural color-blocked arches and sharp shadows',
    surface: 'stepped matte architectural plinth set against saturated color-blocked plaster',
    artisticBackdrop: 'bold geometric painted arches with crisp diagonal color-blocked shadow planes',
    textureSurface: 'matte coral-tinted architectural ceramic tile with sharp graphic edge shadows',
    roleLighting: {
      hero: 'Clean neutral product key light with vibrant color-blocked backdrop accents and crisp shadows',
      packaging: 'Balanced neutral front key preserving true product colors against bold graphic planes',
      'alternate-hero': 'High-contrast diagonal key casting sharp architectural shadow lines',
      lifestyle: 'Bright graphic studio vanity with clean color-blocked architectural geometry',
      artistic: 'Expressive split coral and magenta accent light carving sharp graphic shadows',
      texture: 'Directional hard-edge studio macro light creating crisp shadow relief',
    },
    defaultProps: ['stepped matte geometric block'],
  },
};

const VALIDATED_THEMES: Readonly<Record<DesignThemeId, BaselineThemeProfile>> = Object.freeze(
  Object.fromEntries(
    CANONICAL_THEME_IDS.map(themeId => {
      const entry = RAW_THEME_PROFILES[themeId];
      const spec = validateDesign<ThemeSpec>('ThemeSpec', structuredClone(entry.spec));
      return [themeId, freeze({ ...entry, spec })];
    }),
  ) as Record<DesignThemeId, BaselineThemeProfile>,
);

export function isCanonicalThemeId(value: unknown): value is DesignThemeId {
  return typeof value === 'string' && (CANONICAL_THEME_IDS as readonly string[]).includes(value);
}

export function getBaselineThemeProfile(themeId: unknown): BaselineThemeProfile {
  if (!isCanonicalThemeId(themeId)) {
    throw new GenerationError('DESIGN_THEME_UNKNOWN');
  }
  return VALIDATED_THEMES[themeId];
}

export function getBaselineThemeSpec(themeId: unknown): ThemeSpec {
  return structuredClone(getBaselineThemeProfile(themeId).spec);
}
