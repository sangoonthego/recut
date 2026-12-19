import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import {
  evaluateBaselineEligibility,
  type CampaignPlan,
} from '../baseline-planner';
import { compilerInputDigest } from '../compiler';
import {
  designDigest,
  validateDesign,
  type AssetSpec,
  type CompilerInput,
  type WorkerProfile,
} from '../contract';
import { evaluatePoolEligibility } from '../evidence/evidence-pool';
import {
  attachBindingsToCoverageLedger,
  buildTextualInputCoverage,
  summarizeCoverageFromAvailableReferences,
  type FactProvenance,
} from '../evidence/input-coverage';
import { resolveAndValidateCampaignPlan } from '../planning/plan-pipeline';
import {
  DEFAULT_BASE_SEED,
  DEFAULT_CONSTRAINTS_VERSION,
  DEFAULT_FLUX_SAMPLING,
  prepareDesignCampaign,
  type PrepareDesignCampaignInput,
  type PreparedDesignCampaign,
  type PreparedDesignSlot,
} from '../prepare-campaign';
import { selectReferencesWithTrace } from '../references';
import { getThemeVisualDna, type DesignThemeId } from '../theme-dna';
import {
  compileImagePromptV22WithEffects,
  type CreativeEffectsCompilationTrace,
} from './compiler-v2-2';
import {
  resolveMechanismConsistentFraming,
  resolveMechanismConsistentScene,
} from './mechanism-resolution';
import { planCampaignArtDirection } from './planner';
import type {
  ArtDirectionValidationResult,
  AssetArtDirectionPlan,
  CreativeEffectsOptions,
} from './types';
import { repairArtDirectionPlans, validateCampaignArtDirection } from './validator';

export interface PrepareDesignCampaignWithEffectsInput extends PrepareDesignCampaignInput {
  /** Explicitly disabled by default. Only activates v2.2 effects layer when enabled === true. */
  readonly creativeEffects?: CreativeEffectsOptions;
}

export interface PreparedDesignSlotWithEffects extends PreparedDesignSlot {
  readonly artDirection: AssetArtDirectionPlan | null;
  readonly effectsCompilationTrace: CreativeEffectsCompilationTrace | null;
}

export interface PreparedDesignCampaignWithEffects extends Omit<PreparedDesignCampaign, 'slots'> {
  readonly slots: readonly PreparedDesignSlotWithEffects[];
  readonly effectsLayerActive: boolean;
  readonly artDirectionPlans: readonly AssetArtDirectionPlan[];
  readonly artDirectionValidation: ArtDirectionValidationResult | null;
}

function trimToWordLimit(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/gu, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > maxLength * 0.5 ? cut.slice(0, lastSpace) : cut).replace(/[;,:\s]+$/u, '');
  return trimmed;
}

function projectArtDirectionOntoAssetSpec(
  asset: AssetSpec,
  artDirection: AssetArtDirectionPlan,
  containerDesc: string,
): AssetSpec {
  if (artDirection.effectMode === 'NONE' || !artDirection.effectsPlan.primaryEffect) {
    return asset;
  }
  const lighting = artDirection.effectsPlan.cinematicLighting
    ? trimToWordLimit(
      `${artDirection.effectsPlan.cinematicLighting.effectLightingInteraction}. ${artDirection.effectsPlan.cinematicLighting.productKeyNeutrality}`,
      195,
    )
    : asset.lighting;
  const scene = resolveMechanismConsistentScene({
    baseScene: asset.scene,
    artDirection,
    containerDesc,
  });
  const framing = trimToWordLimit(resolveMechanismConsistentFraming(artDirection) || asset.framing, 215);
  return {
    ...asset,
    scene: scene.endsWith('.') ? scene : `${scene}.`,
    framing,
    lighting,
  };
}

/**
 * Feature-gated experimental campaign preparation boundary integrating the Creative Effects
 * and Selective Visual Treatment Layer without modifying frozen P01–P04 / v2.1 behavior.
 *
 * - When `creativeEffects?.enabled !== true` (default): delegates directly to untouched
 *   `prepareDesignCampaign` so existing generation behavior is 100% preserved.
 * - When `creativeEffects?.enabled === true`: preserves existing P02 evidence & reference
 *   selection verbatim, plans joint campaign VisualTreatment / ArtisticIntensity / EffectMode,
 *   runs shared provider-neutral art-direction validation + bounded repair, and compiles through
 *   `design-image-compiler.v2.2-effects-experimental` (with zero cinematic blocks on NONE slots).
 */
export function prepareDesignCampaignWithCreativeEffects(
  input: PrepareDesignCampaignWithEffectsInput,
): PreparedDesignCampaignWithEffects {
  if (input.creativeEffects?.enabled !== true) {
    const base = prepareDesignCampaign(input);
    return freeze({
      ...base,
      slots: base.slots.map(slot => freeze({
        ...slot,
        artDirection: null,
        effectsCompilationTrace: null,
      })),
      effectsLayerActive: false,
      artDirectionPlans: [],
      artDirectionValidation: null,
    });
  }

  const context = validateDesign<PrepareDesignCampaignInput['context']>('CreativeContext', input.context);
  const profile = validateDesign<WorkerProfile>('Profile', input.profile, 'worker');
  const acknowledgedFallbackRoles = input.acknowledgedFallbackRoles ?? [];
  const constraintsVersion = input.constraintsVersion ?? DEFAULT_CONSTRAINTS_VERSION;
  const maxPromptTokens = input.maxPromptTokens ?? profile.maxPromptBytes;

  const effectiveReferences = input.evidencePool?.availableReferences ?? input.references;
  const effectivePrimaryMediaId = input.evidencePool?.primaryMediaId ?? input.primaryMediaId;
  const eligibilityResult = input.evidencePool
    ? evaluatePoolEligibility({
      pool: input.evidencePool,
      requestedRoles: context.settings.requestedRoles,
      profile,
      requestedSize: input.size,
    })
    : evaluateBaselineEligibility({
      requestedRoles: context.settings.requestedRoles,
      references: effectiveReferences,
      primaryMediaId: effectivePrimaryMediaId,
      profile,
      requestedSize: input.size,
    });

  const resolvedPlanBundle = resolveAndValidateCampaignPlan({
    context,
    plan: input.plan,
    profile,
    eligibilityResult,
    acknowledgedFallbackRoles,
    evidencePool: input.evidencePool,
    userIntent: input.userIntent,
    enableBoundedRepair: input.enableBoundedRepair,
    executionId: input.executionId,
    startedAt: input.startedAt,
  });

  const themeDna = getThemeVisualDna(context.settings.themeId);
  const initialArtDirection = planCampaignArtDirection({
    context,
    theme: themeDna,
    intent: resolvedPlanBundle.creativeIntent,
    concepts: resolvedPlanBundle.selectedConcepts,
    options: input.creativeEffects,
  });

  const initialArtValidation = validateCampaignArtDirection({
    plans: initialArtDirection,
    theme: themeDna,
    intent: resolvedPlanBundle.creativeIntent,
    baseCampaignValidation: resolvedPlanBundle.campaignValidation,
  });

  const repairedArt = (input.enableBoundedRepair ?? true) && (
    initialArtValidation.hardFailures.some(f => f.repairEligible)
    || initialArtValidation.warnings.some(f => f.repairEligible)
  )
    ? repairArtDirectionPlans({
      plans: initialArtDirection,
      theme: themeDna,
      intent: resolvedPlanBundle.creativeIntent,
      initialValidation: initialArtValidation,
    })
    : {
      plans: initialArtDirection,
      validation: initialArtValidation,
      repairedSlotIds: [],
    };

  if (!repairedArt.validation.valid) {
    throw new GenerationError(
      'DESIGN_CREATIVE_EFFECTS_VALIDATION_FAILED',
      false,
      repairedArt.validation.hardFailures.map(f => `${f.slotId ?? 'campaign'}:${f.code}`),
    );
  }

  const containerDesc =
    context.visualFacts.find(f => f.field === 'container')?.value?.trim()
    || context.profile.facts.productType
    || context.profile.facts.category;

  // Only update AssetSpec scene/framing/lighting on baseline plans for effects-enabled slots so external plans remain verbatim
  const effectivePlan: CampaignPlan = input.plan === undefined
    ? validateDesign<CampaignPlan>('CampaignPlan', {
      ...resolvedPlanBundle.plan,
      assets: resolvedPlanBundle.plan.assets.map((asset, idx) =>
        projectArtDirectionOntoAssetSpec(asset, repairedArt.plans[idx], containerDesc),
      ),
    })
    : resolvedPlanBundle.plan;

  const sampling = input.sampling ?? DEFAULT_FLUX_SAMPLING;
  const targetSize = input.size ?? profile.sizes[0];
  const baseSeed = input.baseSeed ?? DEFAULT_BASE_SEED;
  const provenanceByMediaId = input.evidencePool
    ? new Map<string, FactProvenance>(
      input.evidencePool.coverageLedger.entries.map(e => [e.mediaId, e.evidenceProvenance]),
    )
    : undefined;

  const slots: PreparedDesignSlotWithEffects[] = effectivePlan.assets.map((asset, index) => {
    const { bindings, trace: selectionTrace } = selectReferencesWithTrace({
      asset,
      references: effectiveReferences,
      primaryMediaId: effectivePrimaryMediaId,
      profile,
      acknowledgedFallbackRoles,
      preferredMediaIds: input.preferredMediaIds,
      provenanceByMediaId,
    });

    const payload: Omit<CompilerInput, 'inputDigest'> = {
      context,
      plan: effectivePlan,
      bindings: [...bindings],
      slotId: asset.slotId,
      modelProfileId: profile.id,
      workflowDigest: profile.workflowDigest,
      modelDigest: profile.modelDigest,
      limits: { maxPromptBytes: profile.maxPromptBytes, maxPromptTokens, constraintsVersion },
      inference: { ...sampling, width: targetSize.width, height: targetSize.height, seed: baseSeed + index },
    };

    const artDirection = repairedArt.plans[index];
    const { spec, trace: compilationTrace, effectsTrace } = compileImagePromptV22WithEffects(
      { ...payload, inputDigest: compilerInputDigest(payload) },
      input.countTokens,
      {
        themeVisualDna: themeDna,
        evidencePool: input.evidencePool,
        resolvedCreativeIntent: resolvedPlanBundle.creativeIntent,
        validatedConcept: resolvedPlanBundle.selectedConcepts[index],
        selectionTrace,
        campaignValidation: resolvedPlanBundle.campaignValidation,
        workerProfile: profile,
        requireFullContext: true,
        referenceWordingMode: input.referenceWordingMode,
        effectsEnabled: true,
        artDirection,
        artDirectionValidation: repairedArt.validation,
      },
    );

    return freeze({
      slotId: asset.slotId,
      requestedRole: asset.requestedRole,
      effectiveRole: asset.effectiveRole,
      spec,
      bindings: spec.bindings,
      selectionTrace,
      compilationTrace,
      artDirection,
      effectsCompilationTrace: effectsTrace,
    });
  });

  const baseLedger = input.evidencePool
    ? input.evidencePool.coverageLedger
    : summarizeCoverageFromAvailableReferences(
      effectiveReferences,
      effectivePrimaryMediaId,
      buildTextualInputCoverage({
        brand: context.profile.facts.brand,
        name: context.profile.facts.name,
        category: context.profile.facts.category,
        productType: context.profile.facts.productType,
        description: context.profile.facts.summary,
        confirmedVisualFactFields: context.visualFacts.map(item => item.field),
        themeId: context.settings.themeId as DesignThemeId,
        requestedRoles: context.settings.requestedRoles,
        acknowledgedFallbackRoles,
        includeContent: context.settings.includeContent,
        locale: context.settings.locale,
        platform: context.settings.platform,
        objective: context.settings.objective,
      }),
      profile.maxReferenceBytes,
    );

  const inputCoverage = attachBindingsToCoverageLedger(
    baseLedger,
    slots.map(slot => ({ slotId: slot.slotId, effectiveRole: slot.effectiveRole, bindings: slot.bindings })),
  );

  const planDigest = designDigest(effectivePlan);
  const unsigned = {
    generationId: context.generationId,
    planDigest,
    eligibility: eligibilityResult.eligibility,
    plan: effectivePlan,
    planningProvenance: resolvedPlanBundle.planningProvenance,
    modelProfileId: profile.id,
    modelDigest: profile.modelDigest,
    workflowDigest: profile.workflowDigest,
    slots,
    inputCoverage,
    advisories: eligibilityResult.advisories,
    creativeIntent: resolvedPlanBundle.creativeIntent,
    selectedConcepts: resolvedPlanBundle.selectedConcepts,
    diversityReport: resolvedPlanBundle.diversityReport,
    campaignValidation: resolvedPlanBundle.campaignValidation,
    repairReport: resolvedPlanBundle.repairReport,
    effectsLayerActive: true,
    artDirectionPlans: repairedArt.plans,
    artDirectionValidation: repairedArt.validation,
  };

  return freeze(structuredClone({ ...unsigned, preparationDigest: designDigest(unsigned) }));
}
