import type { components } from '../../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { EffectiveRole } from '../baseline-themes';
import type { AssetSpec } from '../contract';
import type { ThemeVisualDna } from '../theme-dna';
import {
  resolveAssetCreativeDirection,
  type AssetCreativeDirection,
} from './asset-creative-direction';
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
  readonly theme: ThemeVisualDna;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
  readonly evidence?: ReferenceEvidenceAssessment;
  readonly direction?: AssetCreativeDirection;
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
  const containerFact = context.visualFacts.find((fact) => fact.field === 'container');
  if (containerFact) {
    const confirmed = cleanDesignText(containerFact.value).slice(0, 60);
    if (confirmed.length > 0) {
      return { objectNoun: confirmed, displaySubject: confirmed };
    }
  }

  const sourceText = cleanDesignText(
    [context.profile.facts.productType ?? '', context.profile.facts.name].filter(Boolean).join(' '),
  );
  const containerMatch = CONTAINER_KEYWORDS.find((item) => item.pattern.test(sourceText));
  const formMatch = PRODUCT_FORM_KEYWORDS.find((item) => item.pattern.test(sourceText));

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

function resolveRoleReferences(
  effectiveRole: EffectiveRole,
  flags: EvidenceFlags,
): { readonly preferredReferences: ReferenceRole[]; readonly requiredReferences: ReferenceRole[] } {
  if (effectiveRole === 'packaging') {
    return {
      preferredReferences: ['PACKAGING', 'FRONT'],
      requiredReferences: flags.packagingNeedsSeparateFront ? ['FRONT', 'PACKAGING'] : ['PACKAGING'],
    };
  }
  if (effectiveRole === 'texture') {
    return {
      preferredReferences: ['TEXTURE', 'FRONT'],
      requiredReferences: flags.textureNeedsSeparateFront ? ['FRONT', 'TEXTURE'] : ['TEXTURE'],
    };
  }
  if (effectiveRole === 'lifestyle') {
    return {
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
  if (effectiveRole === 'artistic') {
    return {
      preferredReferences: flags.hasAlternateView ? ['ALTERNATE', 'FRONT'] : ['FRONT'],
      requiredReferences: flags.baseRequired,
    };
  }
  return {
    preferredReferences: flags.hasAlternateView ? ['FRONT', 'ALTERNATE'] : ['FRONT'],
    requiredReferences: flags.baseRequired,
  };
}

function resolveRequiredObjects(
  effectiveRole: EffectiveRole,
  subject: DerivedProductSubject,
  flags: EvidenceFlags,
): AssetSpec['requiredObjects'] {
  if (effectiveRole === 'packaging' && !flags.packagingInsidePrimaryOnly) {
    return [
      { name: subject.objectNoun, count: 1 },
      { name: 'product packaging', count: 1 },
    ];
  }
  if (effectiveRole === 'texture') {
    return [
      { name: subject.objectNoun, count: 1 },
      { name: 'formula texture swatch', count: 1 },
    ];
  }
  return [{ name: subject.objectNoun, count: 1 }];
}

/**
 * Composes an evidence-adaptive AssetSpec from ThemeVisualDna and independent
 * AssetCreativeDirection without forcing one shared scene across asset roles.
 */
export function buildAdaptiveAssetSpec(input: AdaptiveAssetSpecInput): AssetSpec {
  const { requestedRole, effectiveRole, subject, theme, availableRoles, evidence } = input;
  const flags = resolveEvidenceFlags(availableRoles, evidence);
  const direction =
    input.direction
    ?? resolveAssetCreativeDirection({
      effectiveRole,
      theme,
      singleReferenceOnly: flags.singleReferenceOnly,
      hasHumanScale: flags.hasHumanScale,
      packagingInsidePrimaryOnly: flags.packagingInsidePrimaryOnly,
    });
  const refs = resolveRoleReferences(effectiveRole, flags);

  return {
    slotId: requestedRole,
    requestedRole,
    effectiveRole,
    scene: `Photograph one ${subject.displaySubject} ${direction.productPresentation}, set in ${direction.environment}.`,
    framing: `${direction.shotScale}; ${direction.cameraAngle}; ${direction.composition}`,
    lighting: direction.lightingArrangement,
    requiredObjects: resolveRequiredObjects(effectiveRole, subject, flags),
    props: [...direction.props],
    preferredReferences: refs.preferredReferences,
    requiredReferences: refs.requiredReferences,
  };
}
