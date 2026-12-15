import type { CreativeTheme, CreativeThemeId } from './types';

/**
 * Static visual style reference registry for Design Generation Step 02.
 * Uses the verified static images placed in `public/theme/`.
 * Frontend mock configuration only — NOT a production AI prompt compiler.
 */
export const CREATIVE_THEME_REGISTRY: readonly CreativeTheme[] = [
  {
    id: 'botanical-editorial',
    displayName: 'Botanical Editorial',
    shortTagline: 'Natural daylight & organic forms',
    thumbnailUrl: '/theme/botanical-editorial.jpg',
    description:
      'Sunlit editorial still life pairing soft organic shadows, natural linen textures, and fresh botanical accents for calm, approachable skincare storytelling.',
    mood: 'Natural · Organic · Refined Daylight',
    materialKeywords: ['Natural linen', 'Clear apothecary glass', 'Pressed botanicals', 'Warm plaster'],
    lightingKeywords: ['Directional morning sun', 'Crisp botanical shadows', 'Soft diffused fill'],
    compositionKeywords: ['Editorial negative space', 'Asymmetric still life', 'Organic vertical flow'],
    illustrativePalette: [
      { name: 'Sunlit Plaster', hex: '#F4F0E6' },
      { name: 'Warm Linen', hex: '#E9DEC8' },
      { name: 'Wildflower Rose', hex: '#B84A78' },
      { name: 'Botanical Stem', hex: '#6E8149' },
      { name: 'Daylight Shadow', hex: '#8E8475' },
    ],
  },
  {
    id: 'sculptural-luxury',
    displayName: 'Sculptural Luxury',
    shortTagline: 'Champagne silk & dimensional poise',
    thumbnailUrl: '/theme/sculptural-luxury.jpg',
    description:
      'Elevated prestige photography anchored by flowing satin drapery, warm neutral backdrops, and sculpted shadow gradients that frame hero packaging.',
    mood: 'Elegant · Premium · Sculptural',
    materialKeywords: ['Champagne silk satin', 'Matte mineral taupe', 'Brushed champagne metal', 'Soft suede'],
    lightingKeywords: ['Controlled studio key', 'Specularity on folds', 'Velvet shadow falloff'],
    compositionKeywords: ['Centered monument framing', 'Sweeping fabric movement', 'Clean tonal backdrop'],
    illustrativePalette: [
      { name: 'Champagne Silk', hex: '#F1DFC0' },
      { name: 'Warm Satin Gold', hex: '#C9A47B' },
      { name: 'Studio Sand', hex: '#B69676' },
      { name: 'Sculpted Taupe', hex: '#9E7F61' },
      { name: 'Deep Bronze', hex: '#6E543D' },
    ],
  },
  {
    id: 'optical-art',
    displayName: 'Optical Art',
    shortTagline: 'Refractive glass & dark precision',
    thumbnailUrl: '/theme/optical-art.jpg',
    description:
      'Architectural glass lenses and crisp chromatic refractions set in high-contrast studio darkness, emphasizing formulation clarity and modern luxury.',
    mood: 'Clean · Geometric · Refractive',
    materialKeywords: ['Optical convex glass', 'Polished chrome rims', 'Obsidian acrylic', 'Prismatic edges'],
    lightingKeywords: ['Chromatic dispersion highlights', 'High-contrast rim lighting', 'Deep dark-field stage'],
    compositionKeywords: ['Layered lens geometry', 'Focal magnification center', 'Crisp diagonal tension'],
    illustrativePalette: [
      { name: 'Obsidian Void', hex: '#0A0B0E' },
      { name: 'Optical Chrome', hex: '#E6E8EC' },
      { name: 'Refracted Slate', hex: '#7C8A99' },
      { name: 'Prism Blue', hex: '#3C6E9C' },
      { name: 'Chromatic Amber', hex: '#C48A62' },
    ],
  },
  {
    id: 'abstract-liquid',
    displayName: 'Abstract Liquid',
    shortTagline: 'Glossy serum waves & luminous droplets',
    thumbnailUrl: '/theme/abstract-liquid.jpg',
    description:
      'Dynamic golden fluid ribbons and suspended micro-droplets bathed in luminous studio backlight to highlight serum viscosity and tactile absorption.',
    mood: 'Fluid · Dynamic · Glossy',
    materialKeywords: ['Translucent amber gel', 'Suspended serum spheres', 'Glossy liquid ribbons', 'Warm ivory glass'],
    lightingKeywords: ['Luminous golden backlight', 'High-gloss specular beads', 'Translucent liquid glow'],
    compositionKeywords: ['Sweeping horizontal current', 'Suspended macro depth', 'Weightless fluid energy'],
    illustrativePalette: [
      { name: 'Luminous Ivory', hex: '#FFF7DF' },
      { name: 'Liquid Highlight', hex: '#FBE6A4' },
      { name: 'Golden Honey', hex: '#F4C96B' },
      { name: 'Amber Serum', hex: '#C98212' },
      { name: 'Deep Specular', hex: '#734206' },
    ],
  },
  {
    id: 'clinical-science',
    displayName: 'Clinical Science',
    shortTagline: 'Borosilicate glass & lab precision',
    thumbnailUrl: '/theme/clinical-science.jpg',
    description:
      'Clean laboratory glassware, calibrated silhouettes, and mirror-like cobalt surfaces communicating ingredient transparency and dermatological rigor.',
    mood: 'Precise · Refined · Scientific',
    materialKeywords: ['Borosilicate lab glass', 'Reflective acrylic surface', 'Graduated markings', 'Pure water clarity'],
    lightingKeywords: ['Crisp clinical studio wash', 'Mirror-table reflection', 'Clean glass edge highlights'],
    compositionKeywords: ['Balanced symmetrical array', 'Measured horizon line', 'Uncluttered clinical focus'],
    illustrativePalette: [
      { name: 'Sterile Highlight', hex: '#E2F1FF' },
      { name: 'Refracted Glass', hex: '#A8D4FA' },
      { name: 'Lab Cerulean', hex: '#3D8CE5' },
      { name: 'Clinical Cobalt', hex: '#0E5EC9' },
      { name: 'Deep Reflection', hex: '#073A87' },
    ],
  },
  {
    id: 'modern-bold',
    displayName: 'Modern Bold',
    shortTagline: 'Color-blocked architecture & pop contrast',
    thumbnailUrl: '/theme/modern-bold.jpg',
    description:
      'Vibrant architectural arches and stepped geometric pedestals illuminated by bold dual-tone color gels for thumb-stopping social campaign energy.',
    mood: 'Vibrant · Expressive · Graphic',
    materialKeywords: ['Matte painted plaster', 'Stepped geometric arches', 'Saturated backdrop sweep', 'Hard shadow planes'],
    lightingKeywords: ['Split coral & magenta gels', 'Sharp graphic shadow lines', 'High-saturation edge glow'],
    compositionKeywords: ['Architectural framing arches', 'Bold stepped silhouette', 'High-contrast color blocking'],
    illustrativePalette: [
      { name: 'Coral Vermilion', hex: '#FF4C39' },
      { name: 'Tangerine Rim', hex: '#FF7A3D' },
      { name: 'Vibrant Magenta', hex: '#FF4E9B' },
      { name: 'Cool Gel Blue', hex: '#8A9CE6' },
      { name: 'Graphic Violet', hex: '#5C348F' },
    ],
  },
] as const;

export const DEFAULT_CREATIVE_THEME_ID: CreativeThemeId = 'botanical-editorial';

export function getCreativeThemeById(themeId: CreativeThemeId): CreativeTheme {
  return (
    CREATIVE_THEME_REGISTRY.find((theme) => theme.id === themeId) ??
    CREATIVE_THEME_REGISTRY[0]
  );
}
