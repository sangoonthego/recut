import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import {
  buildBaselineCampaignPlan,
  evaluateBaselineEligibility,
  type CampaignPlan,
  type CreativeContext,
  type DesignWireEligibility,
  type InvocationEvidence,
  type RequestedRole,
} from './baseline-planner';
import { type EffectiveRole } from './baseline-themes';
import { compileImagePrompt, compilerInputDigest } from './compiler';
import {
  designDigest,
  validateDesign,
  type Binding,
  type CompilerInput,
  type ImageSpec,
  type WorkerProfile,
} from './contract';
import { selectReferences, type AvailableReference } from './references';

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
  sampling?: BaselineSamplingSettings;
  size?: { width: number; height: number };
  baseSeed?: number;
  acknowledgedFallbackRoles?: readonly RequestedRole[];
  constraintsVersion?: string;
  maxPromptTokens?: number;
  countTokens?: (text: string) => number;
  executionId?: string;
  startedAt?: string;
}

export interface PreparedDesignSlot {
  readonly slotId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly spec: ImageSpec;
  readonly bindings: readonly Binding[];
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

  if (
    !Number.isSafeInteger(baseSeed)
    || baseSeed < 0
    || baseSeed + Math.max(assetCount - 1, 0) > MAX_UINT32_SEED
  ) {
    throw new GenerationError('DESIGN_INFERENCE_INVALID');
  }

  const targetSize = size ?? profile.sizes[0];
  if (
    !targetSize
    || !profile.sizes.some(
      supported => supported.width === targetSize.width && supported.height === targetSize.height,
    )
  ) {
    throw new GenerationError('DESIGN_INFERENCE_INVALID');
  }

  validateDesign('InferenceSettings', {
    ...sampling,
    width: targetSize.width,
    height: targetSize.height,
    seed: baseSeed,
  });

  return {
    sampling: {
      steps: sampling.steps,
      guidance: sampling.guidance,
      sampler: sampling.sampler,
      scheduler: sampling.scheduler,
    },
    size: {
      width: targetSize.width,
      height: targetSize.height,
    },
  };
}

/**
 * Pure runtime campaign preparation boundary.
 * Accepts dynamic Product/CreativeContext, optional upstream CampaignPlan (or invokes the
 * deterministic six-theme baseline planner), validated ReferenceMetadata, and WorkerProfile,
 * then reuses selectReferences() and compileImagePrompt() to emit validated ImageGenerationSpecs.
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

  const eligibilityResult = evaluateBaselineEligibility({
    requestedRoles: context.settings.requestedRoles,
    references: input.references,
    primaryMediaId: input.primaryMediaId,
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

  let plan: CampaignPlan;
  let planningProvenance: InvocationEvidence | null = null;

  if (input.plan !== undefined) {
    plan = validateDesign<CampaignPlan>('CampaignPlan', structuredClone(input.plan));
    if (eligibilityResult.hasIneligible) {
      const reasons = eligibilityResult.eligibility.assignments
        .filter(entry => entry.status === 'INELIGIBLE')
        .map(entry => `${entry.requestedRole}:${entry.reason}`);
      throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, reasons);
    }
    const planMatchesEligibility =
      plan.assets.length === eligibilityResult.eligibility.assignments.length
      && plan.assets.every((asset, index) => {
        const assigned = eligibilityResult.eligibility.assignments[index];
        return (
          asset.requestedRole === assigned.requestedRole
          && asset.effectiveRole === assigned.effectiveRole
        );
      });
    if (!planMatchesEligibility) {
      throw new GenerationError('DESIGN_PLAN_MISMATCH');
    }
  } else {
    const planned = buildBaselineCampaignPlan({
      context,
      eligibility: eligibilityResult,
      acknowledgedFallbackRoles,
      executionId: input.executionId,
      startedAt: input.startedAt,
    });
    plan = planned.plan;
    planningProvenance = planned.provenance;
  }

  const baseSeed = input.baseSeed ?? DEFAULT_BASE_SEED;
  const slots: PreparedDesignSlot[] = plan.assets.map((asset, index) => {
    const bindings = selectReferences({
      asset,
      references: input.references,
      primaryMediaId: input.primaryMediaId,
      profile,
      acknowledgedFallbackRoles,
    });

    const payload: Omit<CompilerInput, 'inputDigest'> = {
      context,
      plan,
      bindings,
      slotId: asset.slotId,
      modelProfileId: profile.id,
      workflowDigest: profile.workflowDigest,
      modelDigest: profile.modelDigest,
      limits: {
        maxPromptBytes: profile.maxPromptBytes,
        maxPromptTokens,
        constraintsVersion,
      },
      inference: {
        ...sampling,
        width: size.width,
        height: size.height,
        seed: baseSeed + index,
      },
    };

    const spec = compileImagePrompt(
      { ...payload, inputDigest: compilerInputDigest(payload) },
      input.countTokens,
    );

    return {
      slotId: asset.slotId,
      requestedRole: asset.requestedRole,
      effectiveRole: asset.effectiveRole,
      spec,
      bindings: spec.bindings,
    };
  });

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
  };

  return freeze(
    structuredClone({
      ...unsignedResult,
      preparationDigest: designDigest(unsignedResult),
    }),
  );
}
