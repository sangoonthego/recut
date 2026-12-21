/**
 * Pure domain rules for Adaptive Creative Studio (Step 2 — S2-P01)
 * and the trusted Product Intelligence consumption boundary for S2-P02.
 *
 * No framework, persistence, contract-generated, or provider imports allowed.
 */

import {
  DESIGN_HUMAN_PRESENCE_VALUES,
  DESIGN_THEMES,
  DesignDomainError,
  type DesignApprovedFactItem,
  type DesignApprovedProfile,
  type DesignAspectRatio,
  type DesignConfigurationVersion,
  type DesignFactCandidate,
  type DesignFactDecision,
  type DesignHumanPresence,
  type DesignSettings,
  type DesignThemeId,
  type PrivateReferenceMetadata,
} from './model';
import {
  evaluateDerivedIntelligenceConsistency,
  type DerivedItemConsistencyState,
  type FlexibleFidelityConstraint,
  type LockedFidelityConstraint,
  type PhotographyIntelligenceItem,
  type ProductIntelligenceV2,
  type VisualDnaObservation,
} from './product-intelligence';

export const ADAPTIVE_CONFIGURATION_VERSION: DesignConfigurationVersion = 'adaptive-studio.v1';
export const ADAPTIVE_MIN_IMAGE_COUNT = 1;
export const ADAPTIVE_MAX_IMAGE_COUNT = 5;
export const ADAPTIVE_DEFAULT_IMAGE_COUNT = 3;
export const ADAPTIVE_DEFAULT_HUMAN_PRESENCE: DesignHumanPresence = 'AUTO';
export const ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH = 500;

/**
 * Currently verified FLUX worker profile sizes (`1024x1024` and `512x512` in `design-worker.v1`).
 * Portrait ratios (`4:5`, `9:16`) remain explicitly pending worker capability upgrades.
 */
export const SUPPORTED_DESIGN_ASPECT_RATIOS: readonly DesignAspectRatio[] = ['1:1'] as const;
export const PENDING_DESIGN_ASPECT_RATIOS = ['4:5', '9:16'] as const;

export const ADAPTIVE_STUDIO_CONCEPTUAL_STATES = [
  'CONFIGURING',
  'CONFIGURATION_READY',
  'PLANNING',
  'PLAN_REVIEW',
  'PLAN_CONFIRMED',
  'STEP_3',
] as const;
export type AdaptiveStudioConceptualState = (typeof ADAPTIVE_STUDIO_CONCEPTUAL_STATES)[number];

function hasDisallowedControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) {
      return true;
    }
  }
  return false;
}

export function isAdaptiveSettings(settings: DesignSettings): boolean {
  return (
    settings.configurationVersion === ADAPTIVE_CONFIGURATION_VERSION
    || settings.imageCount !== undefined
    || settings.aspectRatio !== undefined
    || settings.humanPresence !== undefined
    || settings.creativeBrief !== undefined
    || settings.approvedProductProfileId !== undefined
  );
}

export interface ValidateAdaptiveSettingsContext {
  readonly campaignState: 'DRAFT' | 'READY';
  readonly approvedProfileId: string | null;
  readonly referenceCount: number;
}

/**
 * Validates and normalizes adaptive Step 2 campaign settings without imposing
 * legacy input-reference role requirements (e.g. mandatory packaging/texture/lifestyle refs).
 *
 * Preserves safety invariants:
 * - Approved Product Profile requirement & stale binding detection.
 * - Bounded imageCount [1..5] independent of uploaded reference count.
 * - Supported aspect ratio check (`1:1` only until FLUX worker exposes portrait sizes).
 * - Optional, sanitized creativeBrief (0..500 chars, no disallowed control bytes).
 */
export function validateAndNormalizeDesignSettings(
  settings: DesignSettings,
  context: ValidateAdaptiveSettingsContext,
): DesignSettings {
  if (!DESIGN_THEMES.includes(settings.themeId as DesignThemeId)) {
    throw new DesignDomainError('VALIDATION_ERROR', `Unsupported creative theme: ${String(settings.themeId)}.`);
  }

  if (!isAdaptiveSettings(settings)) {
    return settings;
  }

  if (
    settings.configurationVersion !== undefined
    && settings.configurationVersion !== ADAPTIVE_CONFIGURATION_VERSION
  ) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Unsupported adaptive configurationVersion: ${String(settings.configurationVersion)}.`,
    );
  }

  if (settings.imageCount !== undefined) {
    if (
      typeof settings.imageCount !== 'number'
      || !Number.isInteger(settings.imageCount)
      || settings.imageCount < ADAPTIVE_MIN_IMAGE_COUNT
      || settings.imageCount > ADAPTIVE_MAX_IMAGE_COUNT
    ) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `imageCount must be an integer between ${ADAPTIVE_MIN_IMAGE_COUNT} and ${ADAPTIVE_MAX_IMAGE_COUNT}.`,
      );
    }
  }

  if (settings.aspectRatio !== undefined) {
    if (!SUPPORTED_DESIGN_ASPECT_RATIOS.includes(settings.aspectRatio)) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Unsupported aspectRatio "${String(settings.aspectRatio)}". Currently supported: ${SUPPORTED_DESIGN_ASPECT_RATIOS.join(', ')}.`,
      );
    }
  }

  if (settings.humanPresence !== undefined) {
    if (!DESIGN_HUMAN_PRESENCE_VALUES.includes(settings.humanPresence)) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Unsupported humanPresence "${String(settings.humanPresence)}". Allowed: ${DESIGN_HUMAN_PRESENCE_VALUES.join(', ')}.`,
      );
    }
  }

  let normalizedBrief: string | undefined;
  if (settings.creativeBrief !== undefined) {
    if (typeof settings.creativeBrief !== 'string') {
      throw new DesignDomainError('VALIDATION_ERROR', 'creativeBrief must be a string.');
    }
    if (hasDisallowedControlChar(settings.creativeBrief)) {
      throw new DesignDomainError('VALIDATION_ERROR', 'creativeBrief contains invalid control characters.');
    }
    const trimmed = settings.creativeBrief.trim();
    if (trimmed.length > ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `creativeBrief must not exceed ${ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH} characters.`,
      );
    }
    normalizedBrief = trimmed;
  }

  if (settings.configurationVersion === ADAPTIVE_CONFIGURATION_VERSION) {
    if (context.campaignState !== 'READY' || !context.approvedProfileId) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Approve the Product Profile in Step 1 before saving an adaptive campaign configuration.',
      );
    }
    if (context.referenceCount < 1) {
      throw new DesignDomainError(
        'DESIGN_REFERENCE_REQUIRED',
        'At least one valid approved product reference is required to configure a campaign.',
      );
    }
    if (
      settings.approvedProductProfileId !== undefined
      && settings.approvedProductProfileId !== null
      && settings.approvedProductProfileId !== context.approvedProfileId
    ) {
      throw new DesignDomainError(
        'DESIGN_ANALYSIS_STALE',
        'Approved Product Profile binding is stale; reload the latest approved profile before saving.',
      );
    }
  } else if (
    settings.approvedProductProfileId !== undefined
    && settings.approvedProductProfileId !== null
    && context.approvedProfileId !== null
    && settings.approvedProductProfileId !== context.approvedProfileId
  ) {
    throw new DesignDomainError(
      'DESIGN_ANALYSIS_STALE',
      'Approved Product Profile binding is stale; reload the latest approved profile before saving.',
    );
  }

  return {
    ...settings,
    ...(settings.configurationVersion === ADAPTIVE_CONFIGURATION_VERSION
      ? {
          configurationVersion: ADAPTIVE_CONFIGURATION_VERSION,
          imageCount: settings.imageCount ?? ADAPTIVE_DEFAULT_IMAGE_COUNT,
          aspectRatio: settings.aspectRatio ?? '1:1',
          humanPresence: settings.humanPresence ?? ADAPTIVE_DEFAULT_HUMAN_PRESENCE,
          creativeBrief: normalizedBrief ?? '',
          approvedProductProfileId: context.approvedProfileId,
        }
      : {
          ...(normalizedBrief !== undefined ? { creativeBrief: normalizedBrief } : {}),
        }),
  };
}

export type PlanningDerivedValidityStatus = DerivedItemConsistencyState['status'] | 'UNKNOWN';

export interface ExcludedDerivedPlanningItem {
  readonly kind: 'locked_constraint' | 'flexible_constraint' | 'photography';
  readonly itemId: string;
  readonly status: Exclude<PlanningDerivedValidityStatus, 'VALID'>;
  readonly affectedFactIds: readonly string[];
  readonly note: string;
}

/**
 * Clean consumption boundary for S2-P02 Adaptive Campaign Planner.
 *
 * Guarantees:
 * - Approved identity & approved facts come ONLY from the confirmed ProductProfile & VisualProfile.
 * - Derived intelligence (Fidelity Constraints & Photography Intelligence) is strictly partitioned
 *   using `evaluateDerivedIntelligenceConsistency()`: only `VALID` items with resolvable source
 *   observations enter `trusted*` arrays; `STALE_DUE_TO_CORRECTION`, `INVALIDATED_BY_REJECTION`,
 *   and `UNKNOWN` items are excluded into `excludedDerivedItems` and NEVER promoted into trusted context.
 */
export interface ProductIntelligencePlanningBoundary {
  readonly boundaryVersion: 's2-planning-boundary.v1';
  readonly approvedProfileId: string;
  readonly approvedProfileVersion: number;
  readonly approvedVisualProfileId: string;
  readonly confirmedAt: string;
  readonly identity: {
    readonly brand: string;
    readonly name: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly summary: string;
    readonly productType?: string;
    readonly benefits: readonly string[];
    readonly ingredients: readonly string[];
    readonly claims: readonly string[];
  };
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly referenceMetadata: readonly PrivateReferenceMetadata[];
  readonly intelligenceSchemaVersion: 'product-intelligence.v1' | 'product-intelligence.v2';
  readonly visualObservations: readonly VisualDnaObservation[];
  readonly unknownVisualAttributes: readonly string[];
  readonly trustedFidelityLocked: readonly LockedFidelityConstraint[];
  readonly trustedFidelityFlexible: readonly FlexibleFidelityConstraint[];
  readonly trustedPhotographyGuidance: readonly PhotographyIntelligenceItem[];
  readonly excludedDerivedItems: readonly ExcludedDerivedPlanningItem[];
}

export function buildTrustedProductIntelligenceBoundary(input: {
  readonly approvedProfile: DesignApprovedProfile;
  readonly visualProfileId: string;
  readonly confirmedAt: string;
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly analysisFacts: readonly Pick<DesignFactCandidate, 'factId' | 'field'>[];
  readonly decisions: readonly DesignFactDecision[];
  readonly referenceMetadata: readonly PrivateReferenceMetadata[];
  readonly intelligence: ProductIntelligenceV2 | null;
}): ProductIntelligencePlanningBoundary {
  const { approvedProfile, intelligence } = input;
  const trustedFidelityLocked: LockedFidelityConstraint[] = [];
  const trustedFidelityFlexible: FlexibleFidelityConstraint[] = [];
  const trustedPhotographyGuidance: PhotographyIntelligenceItem[] = [];
  const excludedDerivedItems: ExcludedDerivedPlanningItem[] = [];

  if (intelligence) {
    const validObsIds = new Set(intelligence.visualDna.observations.map((obs) => obs.id));
    const report = evaluateDerivedIntelligenceConsistency(
      intelligence,
      input.analysisFacts,
      input.decisions,
    );

    const lockedStateById = new Map(report.locked.map((s) => [s.itemId, s]));
    for (const item of intelligence.fidelityConstraints.locked) {
      const state = lockedStateById.get(item.id);
      const hasResolvableSources =
        item.sourceObservationIds.length > 0
        && item.sourceObservationIds.every((obsId) => validObsIds.has(obsId));
      if (!hasResolvableSources) {
        excludedDerivedItems.push({
          kind: 'locked_constraint',
          itemId: item.id,
          status: 'UNKNOWN',
          affectedFactIds: [],
          note: 'Source visual observation is unresolved; excluded from trusted planning context.',
        });
      } else if (state && state.status === 'VALID') {
        trustedFidelityLocked.push(item);
      } else {
        excludedDerivedItems.push({
          kind: 'locked_constraint',
          itemId: item.id,
          status: state && state.status !== 'VALID' ? state.status : 'UNKNOWN',
          affectedFactIds: state?.affectedFactIds ?? [],
          note: state?.note ?? 'Derived constraint status is not VALID.',
        });
      }
    }

    const flexibleStateById = new Map(report.flexible.map((s) => [s.itemId, s]));
    for (const item of intelligence.fidelityConstraints.flexible) {
      const state = flexibleStateById.get(item.id);
      const hasResolvableSources =
        item.sourceObservationIds.length > 0
        && item.sourceObservationIds.every((obsId) => validObsIds.has(obsId));
      if (!hasResolvableSources) {
        excludedDerivedItems.push({
          kind: 'flexible_constraint',
          itemId: item.id,
          status: 'UNKNOWN',
          affectedFactIds: [],
          note: 'Source visual observation is unresolved; excluded from trusted planning context.',
        });
      } else if (state && state.status === 'VALID') {
        trustedFidelityFlexible.push(item);
      } else {
        excludedDerivedItems.push({
          kind: 'flexible_constraint',
          itemId: item.id,
          status: state && state.status !== 'VALID' ? state.status : 'UNKNOWN',
          affectedFactIds: state?.affectedFactIds ?? [],
          note: state?.note ?? 'Derived flexible constraint status is not VALID.',
        });
      }
    }

    const photoStateById = new Map(report.photography.map((s) => [s.itemId, s]));
    for (const item of intelligence.photographyIntelligence) {
      const state = photoStateById.get(item.id);
      const hasResolvableSources =
        item.sourceObservationIds.length > 0
        && item.sourceObservationIds.every((obsId) => validObsIds.has(obsId));
      if (!hasResolvableSources) {
        excludedDerivedItems.push({
          kind: 'photography',
          itemId: item.id,
          status: 'UNKNOWN',
          affectedFactIds: [],
          note: 'Source visual observation is unresolved; excluded from trusted planning context.',
        });
      } else if (state && state.status === 'VALID') {
        trustedPhotographyGuidance.push(item);
      } else {
        excludedDerivedItems.push({
          kind: 'photography',
          itemId: item.id,
          status: state && state.status !== 'VALID' ? state.status : 'UNKNOWN',
          affectedFactIds: state?.affectedFactIds ?? [],
          note: state?.note ?? 'Derived photography guidance status is not VALID.',
        });
      }
    }
  }

  return {
    boundaryVersion: 's2-planning-boundary.v1',
    approvedProfileId: approvedProfile.id,
    approvedProfileVersion: approvedProfile.version,
    approvedVisualProfileId: input.visualProfileId,
    confirmedAt: input.confirmedAt,
    identity: {
      brand: approvedProfile.facts.brand,
      name: approvedProfile.facts.name,
      category: approvedProfile.facts.category,
      summary: approvedProfile.facts.summary,
      ...(approvedProfile.facts.productType ? { productType: approvedProfile.facts.productType } : {}),
      benefits: [...approvedProfile.facts.benefits],
      ingredients: [...approvedProfile.facts.ingredients],
      claims: [...approvedProfile.facts.claims],
    },
    approvedFacts: [...input.approvedFacts],
    referenceMetadata: [...input.referenceMetadata],
    intelligenceSchemaVersion: intelligence ? 'product-intelligence.v2' : 'product-intelligence.v1',
    visualObservations: intelligence ? [...intelligence.visualDna.observations] : [],
    unknownVisualAttributes: intelligence ? [...intelligence.visualDna.unknownAttributes] : [],
    trustedFidelityLocked,
    trustedFidelityFlexible,
    trustedPhotographyGuidance,
    excludedDerivedItems,
  };
}
