import {
  evaluateBaselineEligibility,
  type CreativeContext,
  type RequestedRole,
} from '../../../../../../../ai/src/design-generation/baseline-planner';
import type { ImageSpec, ReferenceMetadata, WorkerProfile } from '../../../../../../../ai/src/design-generation/contract';
import { prepareDesignCampaign } from '../../../../../../../ai/src/design-generation/prepare-campaign';
import type { AvailableReference } from '../../../../../../../ai/src/design-generation/references';
import type {
  AiEligibilityAssignment,
  AiEligibilitySummary,
  AiPreparationPort,
  AiPrepareCampaignRequest,
  AiPreparedCampaign,
  BuildCanonicalRequestInput,
} from '../../../application/ports/ai-preparation';
import type { WorkerJobRequest, WorkerProfileCapabilities } from '../../../application/ports/design-worker';
import { DesignCampaignError } from '../../../domain/campaign/campaign-errors';
import type { AvailableReferenceHandoff } from '../../../domain/media';
import { buildCanonicalWorkerRequest } from '../worker/worker-request';

function toAiWorkerProfile(profile: WorkerProfileCapabilities): WorkerProfile {
  return {
    id: profile.id,
    workflowDigest: profile.workflowDigest,
    modelDigest: profile.modelDigest,
    runtimeRevision: profile.runtimeRevision,
    maxReferences: profile.maxReferences,
    maxConcurrency: profile.maxConcurrency,
    maxPromptBytes: profile.maxPromptBytes,
    maxReferenceBytes: profile.maxReferenceBytes,
    maxTotalReferenceBytes: profile.maxTotalReferenceBytes,
    maxOutputBytes: profile.maxOutputBytes,
    sizes: profile.sizes.map(size => ({ width: size.width, height: size.height })),
    cancellation: profile.cancellation,
  };
}

function toAvailableReferences(handoffs: readonly AvailableReferenceHandoff[]): AvailableReference[] {
  return handoffs.map(item => ({
    metadata: item.metadata as unknown as ReferenceMetadata,
    derivativeAssetId: item.derivativeAssetId,
    derivativeSha256: item.derivativeSha256,
    sizeBytes: item.sizeBytes,
  }));
}

function mapEligibilitySummary(
  result: ReturnType<typeof evaluateBaselineEligibility>,
): AiEligibilitySummary {
  const assignments: AiEligibilityAssignment[] = result.eligibility.assignments.map(item => ({
    requestedRole: item.requestedRole,
    effectiveRole: item.effectiveRole,
    status: item.status,
    ...('reason' in item && item.reason !== undefined ? { reason: item.reason } : {}),
  }));
  return Object.freeze({
    digest: result.eligibility.digest,
    assignments: Object.freeze(assignments),
    hasIneligible: result.hasIneligible,
    requiredFallbackRoles: Object.freeze([...result.requiredFallbackRoles]),
  });
}

/**
 * Outbound AI adapter connecting S7.4B orchestration to S7.2 dynamic preparation
 * (`evaluateBaselineEligibility`, `prepareDesignCampaign`) and S7.4A canonical
 * Worker request projection (`buildCanonicalWorkerRequest`).
 */
export class BaselineAiPreparationAdapter implements AiPreparationPort {
  evaluateEligibility(input: {
    readonly requestedRoles: readonly RequestedRole[];
    readonly references: readonly AvailableReferenceHandoff[];
    readonly primaryMediaId: string;
    readonly profile: WorkerProfileCapabilities;
  }): AiEligibilitySummary {
    const evaluated = evaluateBaselineEligibility({
      requestedRoles: input.requestedRoles,
      references: toAvailableReferences(input.references),
      primaryMediaId: input.primaryMediaId,
      profile: toAiWorkerProfile(input.profile),
    });
    return mapEligibilitySummary(evaluated);
  }

  prepareCampaign(input: AiPrepareCampaignRequest): AiPreparedCampaign {
    const profile = toAiWorkerProfile(input.profile);
    const availableReferences = toAvailableReferences(input.references);
    let prepared: ReturnType<typeof prepareDesignCampaign>;
    try {
      prepared = prepareDesignCampaign({
        context: input.context as unknown as CreativeContext,
        references: availableReferences,
        primaryMediaId: input.primaryMediaId,
        profile,
        acknowledgedFallbackRoles: [...input.acknowledgedFallbackRoles],
        ...(input.sampling !== undefined ? { sampling: input.sampling } : {}),
        ...(input.baseSeed !== undefined ? { baseSeed: input.baseSeed } : {}),
      });
    } catch (error) {
      const code = typeof (error as { code?: unknown })?.code === 'string'
        ? (error as { code: string }).code
        : 'DESIGN_CAMPAIGN_INVALID_INPUT';
      const message = error instanceof Error ? error.message : 'Dynamic campaign preparation failed.';
      throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', `${code}: ${message}`);
    }

    const eligibilitySummary = mapEligibilitySummary(
      evaluateBaselineEligibility({
        requestedRoles: prepared.eligibility.assignments.map(item => item.requestedRole),
        references: availableReferences,
        primaryMediaId: input.primaryMediaId,
        profile,
      }),
    );

    return Object.freeze({
      generationId: prepared.generationId,
      eligibility: eligibilitySummary,
      planDigest: prepared.planDigest,
      preparationDigest: prepared.preparationDigest,
      planningProvenance: prepared.planningProvenance
        ? (prepared.planningProvenance as unknown as Readonly<Record<string, unknown>>)
        : null,
      slots: Object.freeze(
        prepared.slots.map(slot =>
          Object.freeze({
            slotId: slot.slotId,
            requestedRole: slot.requestedRole,
            effectiveRole: slot.effectiveRole,
            spec: Object.freeze({
              specDigest: slot.spec.specDigest,
              promptTextDigest: slot.spec.prompt.textDigest,
              width: slot.spec.inference.width,
              height: slot.spec.inference.height,
              bindingMediaIds: Object.freeze(slot.bindings.map(binding => binding.mediaId)),
              specPayload: Object.freeze(slot.spec as unknown as Record<string, unknown>),
            }),
          }),
        ),
      ),
    });
  }

  buildWorkerRequest(input: BuildCanonicalRequestInput): WorkerJobRequest {
    const built = buildCanonicalWorkerRequest({
      spec: input.specPayload as unknown as ImageSpec,
      stagedReferences: input.stagedReferences,
      profile: input.profile,
      attemptId: input.attemptId,
      workerEpoch: input.workerEpoch,
      deadlineAt: input.deadlineAt,
    });
    return built.request;
  }
}
