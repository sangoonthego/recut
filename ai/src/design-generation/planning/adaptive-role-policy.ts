import type { components } from '../../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { BaselineThemeProfile, EffectiveRole } from '../baseline-themes';
import type { AssetSpec } from '../contract';
import type { ReferenceEvidenceAssessment, ReferenceRole } from './reference-evidence';

export type CreativeContext = components['schemas']['CreativeContext'];
export type RequestedRole = components['schemas']['DesignWireRequestedRole'];

export interface DerivedProductSubject {
  readonly objectNoun: string;
  readonly displaySubject: string;
}

export interface AdaptiveAssetSpecInput {
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly subject: DerivedProductSubject;
  readonly theme: BaselineThemeProfile;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
  readonly evidence?: ReferenceEvidenceAssessment;
}

const CONTAINER_KEYWORDS: readonly { readonly pattern: RegExp; readonly noun: string }[] = [
  { pattern: /\bcompact\b/i, noun: 'cosmetic compact' },
  { pattern: /\bpalette\b/i, noun: 'cosmetic palette' },
  { pattern: /\bjar\b/i, noun: 'jar' },
  { pattern: /\btube\b/i, noun: 'tube' },
  { pattern: /\bbottle\b/i, noun: 'bottle' },
  { pattern: /\bstick\b/i, noun: 'stick' },
  { pattern: /\bpump\b/i, noun: 'pump container' },
  { pattern: /\b(?:spray|mist)\b/i, noun: 'spray bottle' },
  { pattern: /\b(?:pouch|sachet)\b/i, noun: 'pouch' },
  { pattern: /\b(?:tin|pot)\b/i, noun: 'pot' },
  { pattern: /\b(?:vial|ampoule)\b/i, noun: 'ampoule' },
  { pattern: /\bcontainer\b/i, noun: 'container' },
];

const PRODUCT_FORM_KEYWORDS: readonly { readonly pattern: RegExp; readonly noun: string }[] = [
  { pattern: /\bserum\b/i, noun: 'serum' },
  { pattern: /\bmoisturizer\b/i, noun: 'moisturizer' },
  { pattern: /\bcleanser\b/i, noun: 'cleanser' },
  { pattern: /\bsunscreen\b/i, noun: 'sunscreen' },
  { pattern: /\bcream\b/i, noun: 'cream' },
  { pattern: /\blotion\b/i, noun: 'lotion' },
  { pattern: /\btoner\b/i, noun: 'toner' },
  { pattern: /\bessence\b/i, noun: 'essence' },
  { pattern: /\bbalm\b/i, noun: 'balm' },
  { pattern: /\bmask\b/i, noun: 'mask' },
  { pattern: /\boil\b/i, noun: 'oil' },
  { pattern: /\bgel\b/i, noun: 'gel' },
  { pattern: /\bfoundation\b/i, noun: 'foundation' },
  { pattern: /\bconcealer\b/i, noun: 'concealer' },
  { pattern: /\bpowder\b/i, noun: 'powder' },
  { pattern: /\bblush\b/i, noun: 'blush' },
  { pattern: /\blipstick\b/i, noun: 'lipstick' },
];

export function cleanDesignText(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();
}

export function deriveProductSubject(context: CreativeContext): DerivedProductSubject {
  const containerFact = context.visualFacts.find(fact => fact.field === 'container');
  if (containerFact) {
    const confirmed = cleanDesignText(containerFact.value).slice(0, 60);
    if (confirmed.length > 0) {
      return { objectNoun: confirmed, displaySubject: confirmed };
    }
  }

  const sourceText = cleanDesignText(
    [context.profile.facts.productType ?? '', context.profile.facts.name].filter(Boolean).join(' '),
  );
  const containerMatch = CONTAINER_KEYWORDS.find(item => item.pattern.test(sourceText));
  const formMatch = PRODUCT_FORM_KEYWORDS.find(item => item.pattern.test(sourceText));

  if (containerMatch) {
    if (
      formMatch
      && !containerMatch.noun.toLowerCase().includes(formMatch.noun.toLowerCase())
      && !containerMatch.noun.includes(' ')
    ) {
      const combined = `${formMatch.noun} ${containerMatch.noun}`;
      return { objectNoun: combined, displaySubject: combined };
    }
    return { objectNoun: containerMatch.noun, displaySubject: containerMatch.noun };
  }

  const generic = context.profile.facts.category === 'Cosmetics' ? 'cosmetic product' : 'skincare product';
  return { objectNoun: generic, displaySubject: generic };
}

function resolveEvidenceFlags(
  availableRoles: ReadonlySet<ReferenceRole>,
  evidence?: ReferenceEvidenceAssessment,
) {
  const hasFront = availableRoles.has('FRONT');
  const hasAlternateView = evidence ? evidence.viewCoverage.hasAlternateView : availableRoles.has('ALTERNATE');
  const hasHumanScale = evidence ? evidence.humanScaleEvidence.available : availableRoles.has('HUMAN_SCALE');
  const packagingNeedsSeparateFront = evidence
    ? evidence.packagingEvidence.hasSeparateFrontReference
    : hasFront;
  const packagingInsidePrimaryOnly = Boolean(
    evidence?.packagingEvidence.insidePrimary && !evidence.packagingEvidence.hasSeparateFrontReference,
  );
  const textureNeedsSeparateFront = evidence
    ? evidence.textureEvidence.hasSeparateFrontReference
    : hasFront;
  const singleReferenceOnly = evidence ? evidence.viewCoverage.bindableReferenceCount <= 1 : !hasAlternateView;

  return {
    baseRequired: hasFront ? (['FRONT'] as ReferenceRole[]) : ([] as ReferenceRole[]),
    hasAlternateView,
    hasHumanScale,
    packagingNeedsSeparateFront,
    packagingInsidePrimaryOnly,
    textureNeedsSeparateFront,
    singleReferenceOnly,
  };
}

type EvidenceFlags = ReturnType<typeof resolveEvidenceFlags>;

function buildHeroAndAlternateSpec(
  input: AdaptiveAssetSpecInput,
  flags: EvidenceFlags,
): AssetSpec {
  const { requestedRole, effectiveRole, subject, theme } = input;
  if (effectiveRole === 'hero') {
    return {
      slotId: requestedRole,
      requestedRole,
      effectiveRole,
      scene: flags.singleReferenceOnly
        ? `Place one ${subject.displaySubject} upright as the primary hero on a ${theme.surface}, preserving visible front features without revealing unseen sides.`
        : `Place one ${subject.displaySubject} upright as the primary hero on a ${theme.surface}.`,
      framing: 'Centered eye-level studio framing with clean editorial breathing room',
      lighting: theme.roleLighting.hero,
      requiredObjects: [{ name: subject.objectNoun, count: 1 }],
      props: [...theme.defaultProps],
      preferredReferences: flags.hasAlternateView ? ['FRONT', 'ALTERNATE'] : ['FRONT'],
      requiredReferences: flags.baseRequired,
    };
  }
  return {
    slotId: requestedRole,
    requestedRole,
    effectiveRole: 'alternate-hero',
    scene: flags.singleReferenceOnly
      ? `Present one ${subject.displaySubject} in a fresh editorial composition on a ${theme.surface} without added retail packaging or unseen back labels.`
      : `Present one ${subject.displaySubject} from an alternate editorial angle on a ${theme.surface} without added retail packaging.`,
    framing: 'Three-quarter angled hero framing with generous negative space and crisp silhouette',
    lighting: theme.roleLighting['alternate-hero'],
    requiredObjects: [{ name: subject.objectNoun, count: 1 }],
    props: [...theme.defaultProps],
    preferredReferences: flags.hasAlternateView ? ['FRONT', 'ALTERNATE'] : ['FRONT'],
    requiredReferences: flags.baseRequired,
  };
}

function buildPackagingAndTextureSpec(
  input: AdaptiveAssetSpecInput,
  flags: EvidenceFlags,
): AssetSpec {
  const { requestedRole, effectiveRole, subject, theme } = input;
  if (effectiveRole === 'packaging') {
    return {
      slotId: requestedRole,
      requestedRole,
      effectiveRole,
      scene: flags.packagingInsidePrimaryOnly
        ? `Stage one ${subject.displaySubject} highlighting its verified visible packaging on a ${theme.surface}.`
        : `Stage one ${subject.displaySubject} beside its verified packaging on a ${theme.surface}.`,
      framing: 'Balanced three-quarter studio composition keeping both product and packaging fully legible',
      lighting: theme.roleLighting.packaging,
      requiredObjects: flags.packagingInsidePrimaryOnly
        ? [{ name: subject.objectNoun, count: 1 }]
        : [
            { name: subject.objectNoun, count: 1 },
            { name: 'product packaging', count: 1 },
          ],
      props: [],
      preferredReferences: ['PACKAGING', 'FRONT'],
      requiredReferences: flags.packagingNeedsSeparateFront ? ['FRONT', 'PACKAGING'] : ['PACKAGING'],
    };
  }
  return {
    slotId: requestedRole,
    requestedRole,
    effectiveRole: 'texture',
    scene: `Photograph one ${subject.displaySubject} beside one verified formula texture swatch on a ${theme.textureSurface}.`,
    framing: 'Oblique macro close-up showing both product identity and authentic swatch texture',
    lighting: theme.roleLighting.texture,
    requiredObjects: [
      { name: subject.objectNoun, count: 1 },
      { name: 'formula texture swatch', count: 1 },
    ],
    props: [],
    preferredReferences: ['TEXTURE', 'FRONT'],
    requiredReferences: flags.textureNeedsSeparateFront ? ['FRONT', 'TEXTURE'] : ['TEXTURE'],
  };
}

function buildLifestyleAndArtisticSpec(
  input: AdaptiveAssetSpecInput,
  flags: EvidenceFlags,
): AssetSpec {
  const { requestedRole, effectiveRole, subject, theme } = input;
  if (effectiveRole === 'lifestyle') {
    return {
      slotId: requestedRole,
      requestedRole,
      effectiveRole,
      scene: flags.hasHumanScale
        ? `Photograph one ${subject.displaySubject} in a realistic scale-accurate daily routine setting on a ${theme.surface}.`
        : `Photograph one ${subject.displaySubject} in a calm, hand-free daily vanity setting on a ${theme.surface} with no hands or people.`,
      framing: flags.hasHumanScale
        ? 'Natural lifestyle close-up preserving true product proportions and label clarity'
        : 'Medium hand-free lifestyle tabletop view with calm environmental depth',
      lighting: theme.roleLighting.lifestyle,
      requiredObjects: [{ name: subject.objectNoun, count: 1 }],
      props: [...theme.defaultProps],
      preferredReferences: flags.hasHumanScale
        ? flags.hasAlternateView
          ? ['HUMAN_SCALE', 'ALTERNATE']
          : ['HUMAN_SCALE', 'FRONT']
        : flags.hasAlternateView
          ? ['ALTERNATE']
          : ['FRONT'],
      requiredReferences: flags.baseRequired,
    };
  }
  return {
    slotId: requestedRole,
    requestedRole,
    effectiveRole: 'artistic',
    scene: flags.singleReferenceOnly
      ? `Compose one ${subject.displaySubject} framed by ${theme.artisticBackdrop} on a ${theme.surface}, transforming light and environment while preserving visible product identity.`
      : `Compose one ${subject.displaySubject} framed by ${theme.artisticBackdrop} on a ${theme.surface}.`,
    framing: 'Off-center artistic editorial composition emphasizing form, shadow, and material contrast',
    lighting: theme.roleLighting.artistic,
    requiredObjects: [{ name: subject.objectNoun, count: 1 }],
    props: [],
    preferredReferences: flags.hasAlternateView ? ['ALTERNATE', 'FRONT'] : ['FRONT'],
    requiredReferences: flags.baseRequired,
  };
}

/**
 * Builds an evidence-adaptive AssetSpec for any contract-supported effective role.
 * Preserves product identity and adapts scene framing and reference requirements
 * to single-reference vs multi-reference evidence without inventing unseen attributes.
 */
export function buildAdaptiveAssetSpec(input: AdaptiveAssetSpecInput): AssetSpec {
  const flags = resolveEvidenceFlags(input.availableRoles, input.evidence);
  if (input.effectiveRole === 'hero' || input.effectiveRole === 'alternate-hero') {
    return buildHeroAndAlternateSpec(input, flags);
  }
  if (input.effectiveRole === 'packaging' || input.effectiveRole === 'texture') {
    return buildPackagingAndTextureSpec(input, flags);
  }
  return buildLifestyleAndArtisticSpec(input, flags);
}
