import {
  buildBaselineCampaignPlan,
  type CreativeContext,
  type DesignWireRoleAssignment,
} from '../../../../../../../ai/src/design-generation/baseline-planner';
import { compileImagePrompt } from '../../../../../../../ai/src/design-generation/compiler';
import {
  DesignCapabilityError,
  type AdaptiveCampaignPlannerInput,
  type AdaptiveCampaignPlannerResult,
  type CampaignPlannerInput,
  type CampaignPlannerResult,
  type CompilerInput,
  type DesignAiAttachmentBinary,
  type DesignAiCallOptions,
  type DesignAiCapabilitiesPort,
  type MarketingContentInput,
  type MarketingContentResult,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
  type QualityAssessmentInput,
  type QualityAssessmentResult,
} from '../../../application/ports/ai';
import {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_COMPILER_VERSION,
  generateDeterministicBaselineAdaptivePlan,
} from '../../../domain/adaptive-planning';
import { canonicalDigest } from '../../../domain/digests';
import type {
  DesignAssetPlanSpec,
  DesignCampaignPlan,
  DesignInvocationEvidence,
  ImageGenerationSpec,
} from '../../../domain/model';
import { MockDesignAiCapabilities } from './mock-design-ai';

export interface DesignAiBaselineAdapterOptions {
  readonly fallbackAi?: DesignAiCapabilitiesPort;
  readonly clock?: () => Date;
}

/**
 * Outbound AI adapter bridging the canonical DesignAiCapabilitiesPort to
 * the real deterministic six-theme baseline planner and image prompt compiler
 * in `ai/src/design-generation/`.
 *
 * Product understanding, Vietnamese marketing copy, and advisory quality
 * assessment delegate to `fallbackAi` until live VLM/LLM adapters (`DG-AI-01`)
 * are connected.
 */
export class DesignAiBaselineAdapter implements DesignAiCapabilitiesPort {
  private readonly fallbackAi: DesignAiCapabilitiesPort;
  private readonly now: () => Date;

  constructor(options: DesignAiBaselineAdapterOptions = {}) {
    this.now = options.clock ?? (() => new Date());
    this.fallbackAi = options.fallbackAi ?? new MockDesignAiCapabilities({ clock: this.now });
  }

  understandProduct(
    input: ProductUnderstandingInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<ProductUnderstandingResult> {
    return this.fallbackAi.understandProduct(input, attachments, options);
  }

  async planCampaign(
    input: CampaignPlannerInput,
  ): Promise<CampaignPlannerResult> {
    try {
      const assignments: DesignWireRoleAssignment[] = input.slots.map((slot) => {
        if (slot.requestedRole === slot.effectiveRole) {
          return {
            requestedRole: slot.requestedRole,
            status: 'ELIGIBLE',
            effectiveRole: slot.requestedRole,
          };
        }
        if (slot.requestedRole === 'packaging' && slot.effectiveRole === 'alternate-hero') {
          return {
            requestedRole: 'packaging',
            status: 'FALLBACK',
            effectiveRole: 'alternate-hero',
            reason: 'MISSING_PACKAGING',
          };
        }
        throw new DesignCapabilityError(
          'BAD_OUTPUT',
          false,
          `Unsupported role assignment: ${slot.requestedRole} -> ${slot.effectiveRole}.`,
        );
      });
      const eligibility = {
        digest: canonicalDigest(assignments),
        assignments,
      };
      const acknowledgedFallbackRoles: Array<'packaging'> = assignments
        .filter((item): item is Extract<DesignWireRoleAssignment, { status: 'FALLBACK' }> => item.status === 'FALLBACK')
        .map((item) => item.requestedRole);

      const availableRoles =
        input.referenceCoverage.length > 0 ? [...input.referenceCoverage] : (['FRONT'] as const);

      const planned = buildBaselineCampaignPlan({
        context: input.context as unknown as CreativeContext,
        eligibility,
        acknowledgedFallbackRoles,
        availableRoles,
        startedAt: this.now().toISOString(),
      });

      const remappedAssets: DesignAssetPlanSpec[] = planned.plan.assets.map((asset, index) => {
        const slot = input.slots[index];
        if (!slot) {
          throw new DesignCapabilityError(
            'BAD_OUTPUT',
            false,
            'Baseline planner asset count does not match admitted slots.',
          );
        }
        return {
          ...(asset as unknown as DesignAssetPlanSpec),
          slotId: slot.slotId,
          requestedRole: slot.requestedRole,
          effectiveRole: slot.effectiveRole,
        };
      });

      const remappedPlan: DesignCampaignPlan = {
        ...(planned.plan as unknown as DesignCampaignPlan),
        assets: remappedAssets,
      };

      const provenance: DesignInvocationEvidence = {
        ...(planned.provenance as unknown as DesignInvocationEvidence),
        inputDigest: input.inputDigest,
        outputDigest: canonicalDigest(remappedPlan),
      };

      return {
        plan: remappedPlan,
        provenance,
      };
    } catch (error) {
      if (error instanceof DesignCapabilityError) throw error;
      const message = error instanceof Error ? error.message : 'Baseline campaign planner failed.';
      throw new DesignCapabilityError('BAD_OUTPUT', false, message);
    }
  }

  async planAdaptiveCampaign(
    input: AdaptiveCampaignPlannerInput,
  ): Promise<AdaptiveCampaignPlannerResult> {
    const start = Date.now();
    const rawOutput = generateDeterministicBaselineAdaptivePlan(input.context);
    return {
      rawOutput,
      telemetry: {
        provider: 'baseline',
        model: 'deterministic-adaptive-planner-v1',
        promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
        promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
        outputSchemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
        compilerVersion: ADAPTIVE_COMPILER_VERSION,
        providerRequestId: null,
        httpStatus: 200,
        finishReason: 'stop',
        maxOutputTokens: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.maxOutputTokens,
        usage: null,
        inferenceLatencyMs: Math.max(0, Date.now() - start),
        failureClassification: null,
        simulated: true,
      },
    };
  }

  writeMarketingContent(
    input: MarketingContentInput,
    options?: DesignAiCallOptions,
  ): Promise<MarketingContentResult> {
    return this.fallbackAi.writeMarketingContent(input, options);
  }

  assessQuality(
    input: QualityAssessmentInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<QualityAssessmentResult> {
    return this.fallbackAi.assessQuality(input, attachments, options);
  }

  async compileImagePrompt(
    input: CompilerInput,
  ): Promise<ImageGenerationSpec> {
    try {
      const compiled = compileImagePrompt(input);
      return compiled as unknown as ImageGenerationSpec;
    } catch (error) {
      if (error instanceof DesignCapabilityError) throw error;
      const message = error instanceof Error ? error.message : 'Baseline image prompt compiler failed.';
      throw new DesignCapabilityError('BAD_OUTPUT', false, message);
    }
  }
}
