import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import {
  evaluateBaselineEligibility,
  type CampaignDiversityReport,
  type CampaignPlan,
  type CreativeConcept,
  type CreativeContext,
  type DesignWireEligibility,
  type InvocationEvidence,
  type RequestedRole,
  type ResolvedCreativeIntent,
  type UserCreativePreferences,
} from './baseline-planner';
import { type DesignThemeId, type EffectiveRole } from './baseline-themes';
import {
  compileImagePromptWithTrace,
  compilerInputDigest,
  type PromptCompilationTrace,
  type ReferenceWordingMode,
} from './compiler';
import {
  designDigest,
  validateDesign,
  type Binding,
  type CompilerInput,
  type ImageSpec,
  type WorkerProfile,
} from './contract';
import {
  evaluatePoolEligibility,
  type ValidatedProductEvidencePool,
} from './evidence/evidence-pool';
import {
  attachBindingsToCoverageLedger,
  buildTextualInputCoverage,
  summarizeCoverageFromAvailableReferences,
  type FactProvenance,
  type InputCoverageLedger,
} from './evidence/input-coverage';
import type { CampaignValidationResult } from './planning/campaign-validator';
import { resolveAndValidateCampaignPlan } from './planning/plan-pipeline';
import type { PlanRepairResult } from './planning/plan-repair';
import type { ReferenceQualityAdvisory } from './planning/reference-evidence';
import {
  selectReferencesWithTrace,
  type AvailableReference,
  type ReferenceSelectionTrace,
} from './references';
import { getThemeVisualDna } from './theme-dna';

export type BaselineSamplingSettings = Pick<
  CompilerInput['inference'],
  'steps' | 'guidance' | 'sampler' | 'scheduler'
>;

export const DEFAULT_FLUX_SAMPLING: Readonly<BaselineSamplingSettings> = Object.freeze({
  steps: 16,
  guidance: 1,
  sampler: 'euler',
  scheduler: 'simple',
});

export const DEFAULT_BASE_SEED = 42;
export const DEFAULT_CONSTRAINTS_VERSION = 'design-image-baseline.v1';

const MAX_UINT32_SEED = 4294967295;

export interface PrepareDesignCampaignInput {
  context: CreativeContext;
  plan?: CampaignPlan;
  references: readonly AvailableReference[];
  primaryMediaId: string;
  profile: WorkerProfile;
  evidencePool?: ValidatedProductEvidencePool;
  userIntent?: UserCreativePreferences;
  enableBoundedRepair?: boolean;
  preferredMediaIds?: readonly string[];
  sampling?: BaselineSamplingSettings;
  size?: { width: number; height: number };
  baseSeed?: number;
  acknowledgedFallbackRoles?: readonly RequestedRole[];
  constraintsVersion?: string;
  maxPromptTokens?: number;
  countTokens?: (text: string) => number;
  referenceWordingMode?: ReferenceWordingMode;
  executionId?: string;
  startedAt?: string;
}

export interface PreparedDesignSlot {
  readonly slotId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly spec: ImageSpec;
  readonly bindings: readonly Binding[];
  readonly selectionTrace: ReferenceSelectionTrace;
  readonly compilationTrace: PromptCompilationTrace;
}

export interface PreparedDesignCampaign {
  readonly generationId: string;
  readonly planDigest: string;
  readonly eligibility: DesignWireEligibility;
  readonly plan: CampaignPlan;
  readonly planningProvenance: InvocationEvidence | null;
  readonly modelProfileId: string;
  readonly modelDigest: string;
  readonly workflowDigest: string;
  readonly slots: readonly PreparedDesignSlot[];
  readonly inputCoverage: InputCoverageLedger;
  readonly advisories: readonly ReferenceQualityAdvisory[];
  readonly creativeIntent: ResolvedCreativeIntent;
  readonly selectedConcepts: readonly CreativeConcept[];
  readonly diversityReport: CampaignDiversityReport;
  readonly campaignValidation: CampaignValidationResult;
  readonly repairReport: PlanRepairResult;
  readonly preparationDigest: string;
}

function validateSamplingAndSize(options: {
  profile: WorkerProfile;
  sampling: BaselineSamplingSettings;
  size: { width: number; height: number } | undefined;
  baseSeed: number;
  assetCount: number;
}): { readonly sampling: BaselineSamplingSettings; readonly size: { width: number; height: number } } {
  const { profile, sampling, size, baseSeed, assetCount } = options;

  if (
    !sampling
    || typeof sampling !== 'object'
    || !Number.isSafeInteger(sampling.steps)
    || sampling.steps < 1
    || sampling.steps > 200
    || typeof sampling.guidance !== 'number'
    || !Number.isFinite(sampling.guidance)
    || sampling.guidance < 0
    || sampling.guidance > 30
    || typeof sampling.sampler !== 'string'
    || sampling.sampler.trim().length === 0
    || sampling.sampler.length > 64
    || typeof sampling.scheduler !== 'string'
    || sampling.scheduler.trim().length === 0
    || sampling.scheduler.length > 64
  ) {
    throw new GenerationError('DESIGN_INFERENCE_INVALID');
  }

  if (!Number.isSafeInteger(baseSeed) || baseSeed < 0 || baseSeed + Math.max(assetCount - 1, 0) > MAX_UINT32_SEED) {
    throw new GenerationError('DESIGN_INFERENCE_INVALID');
  }

  const targetSize = size ?? profile.sizes[0];
  if (!targetSize || !profile.sizes.some(s => s.width === targetSize.width && s.height === targetSize.height)) {
    throw new GenerationError('DESIGN_INFERENCE_INVALID');
  }

  validateDesign('InferenceSettings', {
    ...sampling,
    width: targetSize.width,
    height: targetSize.height,
    seed: baseSeed,
  });

  return {
    sampling: { steps: sampling.steps, guidance: sampling.guidance, sampler: sampling.sampler, scheduler: sampling.scheduler },
    size: { width: targetSize.width, height: targetSize.height },
  };
}

function buildBaseCoverageLedger(
  context: CreativeContext,
  references: readonly AvailableReference[],
  primaryMediaId: string,
  profile: WorkerProfile,
  acknowledgedFallbackRoles: readonly RequestedRole[],
  evidencePool?: ValidatedProductEvidencePool,
): InputCoverageLedger {
  if (evidencePool) return evidencePool.coverageLedger;
  const facts = context.profile.facts;
  const textual = buildTextualInputCoverage({
    brand: facts.brand,
    name: facts.name,
    category: facts.category,
    productType: facts.productType,
    description: facts.summary,
    confirmedVisualFactFields: context.visualFacts.map(item => item.field),
    themeId: context.settings.themeId as DesignThemeId,
    requestedRoles: context.settings.requestedRoles,
    acknowledgedFallbackRoles,
    includeContent: context.settings.includeContent,
    locale: context.settings.locale,
    platform: context.settings.platform,
    objective: context.settings.objective,
  });
  return summarizeCoverageFromAvailableReferences(references, primaryMediaId, textual, profile.maxReferenceBytes);
}

/**
 * Pure runtime campaign preparation boundary unifying P01 Theme DNA, P02 Evidence & Reference Ranking,
 * P03 Diversity-Aware Planning & Shared Validation/Repair, and P04 Provider-Neutral Prompt Compiler v2.
 */
export function prepareDesignCampaign(input: PrepareDesignCampaignInput): PreparedDesignCampaign {
  const context = validateDesign<CreativeContext>('CreativeContext', input.context);
  const profile = validateDesign<WorkerProfile>('Profile', input.profile, 'worker');
  const acknowledgedFallbackRoles = input.acknowledgedFallbackRoles ?? [];
  const constraintsVersion = input.constraintsVersion ?? DEFAULT_CONSTRAINTS_VERSION;
  const maxPromptTokens = input.maxPromptTokens ?? profile.maxPromptBytes;

  if (
    typeof constraintsVersion !== 'string'
    || constraintsVersion.trim().length === 0
    || constraintsVersion.length > 120
    || !Number.isSafeInteger(maxPromptTokens)
    || maxPromptTokens < 1
  ) {
    throw new GenerationError('DESIGN_LIMITS_INVALID');
  }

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

  const { sampling, size } = validateSamplingAndSize({
    profile,
    sampling: input.sampling ?? DEFAULT_FLUX_SAMPLING,
    size: input.size,
    baseSeed: input.baseSeed ?? DEFAULT_BASE_SEED,
    assetCount: context.settings.requestedRoles.length,
  });

  const {
    plan,
    planningProvenance,
    creativeIntent,
    selectedConcepts,
    diversityReport,
    campaignValidation,
    repairReport,
  } = resolveAndValidateCampaignPlan({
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

  const themeVisualDna = getThemeVisualDna(context.settings.themeId);
  const provenanceByMediaId = input.evidencePool
    ? new Map<string, FactProvenance>(
      input.evidencePool.coverageLedger.entries.map(entry => [entry.mediaId, entry.evidenceProvenance]),
    )
    : undefined;

  const baseSeed = input.baseSeed ?? DEFAULT_BASE_SEED;
  const slots: PreparedDesignSlot[] = plan.assets.map((asset, index) => {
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
      plan,
      bindings: [...bindings],
      slotId: asset.slotId,
      modelProfileId: profile.id,
      workflowDigest: profile.workflowDigest,
      modelDigest: profile.modelDigest,
      limits: { maxPromptBytes: profile.maxPromptBytes, maxPromptTokens, constraintsVersion },
      inference: { ...sampling, width: size.width, height: size.height, seed: baseSeed + index },
    };

    const { spec, trace: compilationTrace } = compileImagePromptWithTrace(
      { ...payload, inputDigest: compilerInputDigest(payload) },
      input.countTokens,
      {
        themeVisualDna,
        evidencePool: input.evidencePool,
        resolvedCreativeIntent: creativeIntent,
        validatedConcept: selectedConcepts[index],
        selectionTrace,
        campaignValidation,
        workerProfile: profile,
        requireFullContext: true,
        referenceWordingMode: input.referenceWordingMode,
      },
    );

    return {
      slotId: asset.slotId,
      requestedRole: asset.requestedRole,
      effectiveRole: asset.effectiveRole,
      spec,
      bindings: spec.bindings,
      selectionTrace,
      compilationTrace,
    };
  });

  const baseLedger = buildBaseCoverageLedger(
    context,
    effectiveReferences,
    effectivePrimaryMediaId,
    profile,
    acknowledgedFallbackRoles,
    input.evidencePool,
  );
  const inputCoverage = attachBindingsToCoverageLedger(
    baseLedger,
    slots.map(slot => ({ slotId: slot.slotId, effectiveRole: slot.effectiveRole, bindings: slot.bindings })),
  );

  const planDigest = designDigest(plan);
  const unsignedResult = {
    generationId: context.generationId,
    planDigest,
    eligibility: eligibilityResult.eligibility,
    plan,
    planningProvenance,
    modelProfileId: profile.id,
    modelDigest: profile.modelDigest,
    workflowDigest: profile.workflowDigest,
    slots,
    inputCoverage,
    advisories: eligibilityResult.advisories,
    creativeIntent,
    selectedConcepts,
    diversityReport,
    campaignValidation,
    repairReport,
  };

  return freeze(structuredClone({ ...unsignedResult, preparationDigest: designDigest(unsignedResult) }));
}
