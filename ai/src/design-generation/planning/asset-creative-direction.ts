import type { components } from '../../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { ThemeVisualDna } from '../theme-dna';

export type EffectiveRole = components['schemas']['DesignWireEffectiveRole'];

/**
 * Asset-specific photographic and creative direction owned independently of
 * campaign-level ThemeVisualDna so each semantic role chooses its own
 * environment, shot scale, camera angle, composition, lighting, and props.
 */
export interface AssetCreativeDirection {
  readonly semanticRole: EffectiveRole;
  readonly creativeObjective: string;
  readonly environment: string;
  readonly shotScale: string;
  readonly cameraAngle: string;
  readonly composition: string;
  readonly lightingArrangement: string;
  readonly props: readonly string[];
  readonly productPresentation: string;
}

export interface ResolveAssetDirectionInput {
  readonly effectiveRole: EffectiveRole;
  readonly theme: ThemeVisualDna;
  readonly singleReferenceOnly: boolean;
  readonly hasHumanScale: boolean;
  readonly packagingInsidePrimaryOnly: boolean;
}

function primaryMaterial(theme: ThemeVisualDna): string {
  return theme.materialPreferences[0] ?? 'clean studio surface';
}

function secondaryMaterial(theme: ThemeVisualDna): string {
  return theme.materialPreferences[1] ?? primaryMaterial(theme);
}

function artisticCue(theme: ThemeVisualDna): string {
  return theme.optionalCreativeCues[0] ?? theme.visualLanguage.toLowerCase();
}

function buildHeroDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme, singleReferenceOnly } = input;
  return {
    semanticRole: 'hero',
    creativeObjective: 'Anchor campaign recognition with a crisp product-led flagship visual',
    environment: `a minimalist studio surface finished in ${primaryMaterial(theme)} against an uncluttered tonal backdrop`,
    shotScale: 'Medium-close product-led hero scale',
    cameraAngle: 'Eye-level frontal studio angle',
    composition: 'Centered upright focal anchor with generous editorial breathing room',
    lightingArrangement: `Balanced front-dominant studio key honoring ${theme.lightingCharacter.toLowerCase()}`,
    props: [],
    productPresentation: singleReferenceOnly
      ? 'upright as the primary hero, preserving visible front features without revealing unseen sides'
      : 'upright as the primary hero with crisp silhouette and legible front label',
  };
}

function buildAlternateHeroDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme, singleReferenceOnly } = input;
  return {
    semanticRole: 'alternate-hero',
    creativeObjective: 'Provide a distinct secondary flagship composition without inventing retail packaging',
    environment: `an elevated architectural surface accented by ${secondaryMaterial(theme)} with clean spatial depth`,
    shotScale: 'Medium-wide editorial hero scale with open copy-safe margin',
    cameraAngle: 'Slightly elevated three-quarter editorial angle',
    composition: 'Asymmetric off-center hero placement with sculpted shadow recession',
    lightingArrangement: `Directional three-quarter editorial key aligned with ${theme.lightingCharacter.toLowerCase()}`,
    props: [],
    productPresentation: singleReferenceOnly
      ? 'in a distinct secondary editorial arrangement without added retail packaging or unseen back labels'
      : 'from an alternate three-quarter editorial perspective without added retail packaging',
  };
}

function buildLifestyleDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme, hasHumanScale } = input;
  if (hasHumanScale) {
    return {
      semanticRole: 'lifestyle',
      creativeObjective: 'Show realistic scale-accurate daily routine context',
      environment: `a real-world daily skincare vanity counter subtly styled to harmonize with ${theme.mood.toLowerCase()}`,
      shotScale: 'Medium lifestyle close-up preserving true proportions',
      cameraAngle: 'Natural candid slight-high angle',
      composition: 'Contextual routine layout with soft foreground and background depth',
      lightingArrangement: 'Natural ambient window daylight with true-to-life skin and label color fidelity',
      props: ['clean daily vanity mirror edge'],
      productPresentation: 'in a realistic scale-accurate daily routine setting',
    };
  }
  return {
    semanticRole: 'lifestyle',
    creativeObjective: 'Place the product in an authentic hand-free daily personal-care setting',
    environment: `a calm residential bathroom vanity shelf styled with subtle ${primaryMaterial(theme)} accents`,
    shotScale: 'Medium environmental tabletop shot with natural depth of field',
    cameraAngle: 'Gentle eye-to-slight-high editorial vanity angle',
    composition: 'Relaxed off-center daily routine grouping with quiet background bokeh',
    lightingArrangement: 'Soft natural morning window light keeping product colors accurate',
    props: [],
    productPresentation: 'hand-free with no hands or people',
  };
}

function buildArtisticDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme, singleReferenceOnly } = input;
  return {
    semanticRole: 'artistic',
    creativeObjective: 'Deliver an expressive visual interpretation led by the campaign aesthetic',
    environment: `an abstract sculptural backdrop featuring ${artisticCue(theme)} and ${secondaryMaterial(theme)} contrast`,
    shotScale: 'Dynamic close-to-medium editorial frame',
    cameraAngle: 'Expressive low-to-diagonal artistic camera angle',
    composition: 'Bold off-center graphic balance emphasizing shadow geometry and material contrast',
    lightingArrangement: `Sculpted directional accent illumination expressing ${theme.lightingCharacter.toLowerCase()}`,
    props: [],
    productPresentation: singleReferenceOnly
      ? 'transformed by dramatic light and environment while preserving visible product identity'
      : 'integrated into an expressive aesthetic study while preserving confirmed product identity',
  };
}

function buildPackagingDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme, packagingInsidePrimaryOnly } = input;
  return {
    semanticRole: 'packaging',
    creativeObjective: 'Communicate verified retail presentation and packaging legibility accurately',
    environment: `a clean neutral-toned studio tabletop harmonized with ${primaryMaterial(theme)}`,
    shotScale: 'Medium studio packaging shot keeping full silhouette uncropped',
    cameraAngle: 'Measured three-quarter studio angle',
    composition: 'Balanced dual-plane arrangement keeping product and verified packaging clearly legible',
    lightingArrangement: 'Precision neutral even studio lighting ensuring exact typography and color fidelity',
    props: [],
    productPresentation: packagingInsidePrimaryOnly
      ? 'highlighting its verified visible packaging clearly'
      : 'beside its verified packaging with both fully legible',
  };
}

function buildTextureDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  const { theme } = input;
  return {
    semanticRole: 'texture',
    creativeObjective: 'Highlight verified formula texture detail alongside confirmed product identity',
    environment: `a clean matte detail surface harmonized with ${secondaryMaterial(theme)}`,
    shotScale: 'Tight oblique macro close-up',
    cameraAngle: 'Low oblique macro angle revealing tactile surface relief',
    composition: 'Foreground swatch paired cleanly with product silhouette in shallow depth of field',
    lightingArrangement: 'Directional raking macro illumination revealing authentic formula sheen and relief',
    props: [],
    productPresentation: 'beside one verified formula texture swatch',
  };
}

/**
 * Resolves asset-level creative direction independently of fixed theme scenes.
 * Keeps P01 minimal and deterministic while preparing a clean extension point
 * for P03 diversity-aware planning and external LLM Campaign Planners.
 */
export function resolveAssetCreativeDirection(input: ResolveAssetDirectionInput): AssetCreativeDirection {
  switch (input.effectiveRole) {
    case 'hero':
      return buildHeroDirection(input);
    case 'alternate-hero':
      return buildAlternateHeroDirection(input);
    case 'lifestyle':
      return buildLifestyleDirection(input);
    case 'artistic':
      return buildArtisticDirection(input);
    case 'packaging':
      return buildPackagingDirection(input);
    case 'texture':
      return buildTextureDirection(input);
  }
}
