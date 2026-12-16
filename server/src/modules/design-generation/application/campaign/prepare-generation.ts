import type {
  CampaignRequestedRole,
  CampaignThemeId,
  SlotExecutionRecord,
} from '../../domain/campaign/asset-state';
import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import type {
  GenerationSnapshot,
  SnapshotDerivativeRef,
} from '../../domain/campaign/campaign-state';
import { assertSafeDesignId } from '../../domain/media';
import type { AiEligibilitySummary, AiPreparationPort, AiPreparedCampaign } from '../ports/ai-preparation';
import type { WorkerProfileCapabilities } from '../ports/design-worker';
import {
  normalizeAndPersistReferences,
  type AuthorizedMediaReferenceInput,
  type PrepareReferencesDeps,
} from './prepare-references';

export type { AuthorizedMediaReferenceInput } from './prepare-references';

export interface PrepareGenerationInput {
  readonly ownerUserId: string;
  readonly projectId: string;
  readonly campaignId: string;
  readonly draftRevision?: number;
  readonly themeId: CampaignThemeId;
  readonly requestedRoles: readonly CampaignRequestedRole[];
  readonly primaryMediaId: string;
  readonly context: Readonly<Record<string, unknown>>;
  readonly mediaReferences: readonly AuthorizedMediaReferenceInput[];
  readonly acknowledgedFallbackRoles?: readonly CampaignRequestedRole[];
  readonly expectedEligibilityDigest?: string;
  readonly profile: WorkerProfileCapabilities;
  readonly sampling?: {
    readonly steps: number;
    readonly guidance: number;
    readonly sampler: string;
    readonly scheduler: string;
  };
  readonly baseSeed?: number;
}

export interface PrepareGenerationDeps extends PrepareReferencesDeps {
  readonly aiPreparation: AiPreparationPort;
  readonly now?: () => Date;
}

export interface PreparedGenerationOutcome {
  readonly snapshot: GenerationSnapshot;
  readonly slots: readonly SlotExecutionRecord[];
  readonly eligibility: AiEligibilitySummary;
}

function assertEligibilitySatisfied(
  eligibility: AiEligibilitySummary,
  acknowledgedFallbackRoles: readonly CampaignRequestedRole[],
  expectedEligibilityDigest?: string,
): void {
  if (expectedEligibilityDigest && eligibility.digest !== expectedEligibilityDigest) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_ELIGIBILITY_MISMATCH',
      'Eligibility digest no longer matches the current product references and Worker profile.',
    );
  }
  if (eligibility.hasIneligible) {
    const reasons = eligibility.assignments
      .filter(item => item.status === 'INELIGIBLE')
      .map(item => `${item.requestedRole}:${item.reason ?? 'INELIGIBLE'}`)
      .join(', ');
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_ROLE_INELIGIBLE',
      `Requested roles include ineligible assets (${reasons}).`,
    );
  }
  const unacknowledged = eligibility.requiredFallbackRoles.filter(
    role => !acknowledgedFallbackRoles.includes(role),
  );
  if (unacknowledged.length > 0) {
    throw new DesignCampaignError(
      'DESIGN_CAMPAIGN_FALLBACK_REQUIRED',
      `Explicit fallback acknowledgment required for roles: ${unacknowledged.join(', ')}.`,
    );
  }
}

function freezeGenerationSnapshot(
  input: PrepareGenerationInput,
  prepared: AiPreparedCampaign,
  eligibility: AiEligibilitySummary,
  acknowledgedFallbackRoles: readonly CampaignRequestedRole[],
  derivatives: readonly SnapshotDerivativeRef[],
  nowIso: string,
): { readonly snapshot: GenerationSnapshot; readonly slots: readonly SlotExecutionRecord[] } {
  const snapshot: GenerationSnapshot = Object.freeze({
    generationId: prepared.generationId,
    campaignId: input.campaignId,
    projectId: input.projectId,
    ownerUserId: input.ownerUserId,
    draftRevision: input.draftRevision,
    themeId: input.themeId,
    requestedRoles: Object.freeze([...input.requestedRoles]),
    acknowledgedFallbackRoles,
    eligibilityDigest: eligibility.digest,
    planDigest: prepared.planDigest,
    preparationDigest: prepared.preparationDigest,
    modelProfileId: input.profile.id,
    modelDigest: input.profile.modelDigest,
    workflowDigest: input.profile.workflowDigest,
    runtimeRevision: input.profile.runtimeRevision,
    maxOutputBytes: input.profile.maxOutputBytes,
    maxReferenceBytes: input.profile.maxReferenceBytes,
    maxReferences: input.profile.maxReferences,
    cancellationMode: input.profile.cancellation,
    derivatives,
    planningProvenance: prepared.planningProvenance ? Object.freeze({ ...prepared.planningProvenance }) : null,
    createdAt: nowIso,
  });

  const slots: readonly SlotExecutionRecord[] = Object.freeze(
    prepared.slots.map(slot =>
      Object.freeze({
        slotId: slot.slotId,
        requestedRole: slot.requestedRole,
        effectiveRole: slot.effectiveRole,
        phase: 'PENDING' as const,
        spec: Object.freeze({
          ...slot.spec,
          bindingMediaIds: Object.freeze([...slot.spec.bindingMediaIds]),
          specPayload: Object.freeze({ ...slot.spec.specPayload }),
        }),
        updatedAt: nowIso,
      }),
    ),
  );

  return { snapshot, slots };
}

/**
 * Normalizes authorized product media, evaluates baseline eligibility without fabricating
 * VLM classifications, runs S7.2 dynamic campaign preparation, and freezes an immutable
 * GenerationSnapshot + initial PENDING slots.
 */
export async function prepareCampaignGeneration(
  deps: PrepareGenerationDeps,
  input: PrepareGenerationInput,
): Promise<PreparedGenerationOutcome> {
  assertSafeDesignId(input.campaignId, 'campaignId');
  if (input.requestedRoles.length === 0) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', 'At least one requested role is required.');
  }
  if (input.mediaReferences.length === 0) {
    throw new DesignCampaignError('DESIGN_CAMPAIGN_INVALID_INPUT', 'At least one authorized media reference is required.');
  }

  const now = (deps.now ?? (() => new Date()))();
  const acknowledgedFallbackRoles = Object.freeze([...(input.acknowledgedFallbackRoles ?? [])]);
  const { derivatives, handoffs } = await normalizeAndPersistReferences(deps, {
    ownerUserId: input.ownerUserId,
    projectId: input.projectId,
    campaignId: input.campaignId,
    mediaReferences: input.mediaReferences,
    profile: input.profile,
    now,
  });

  const eligibility = deps.aiPreparation.evaluateEligibility({
    requestedRoles: input.requestedRoles,
    references: handoffs,
    primaryMediaId: input.primaryMediaId,
    profile: input.profile,
  });
  assertEligibilitySatisfied(eligibility, acknowledgedFallbackRoles, input.expectedEligibilityDigest);

  const prepared = deps.aiPreparation.prepareCampaign({
    context: input.context,
    references: handoffs,
    primaryMediaId: input.primaryMediaId,
    profile: input.profile,
    acknowledgedFallbackRoles,
    sampling: input.sampling,
    baseSeed: input.baseSeed,
  });

  const { snapshot, slots } = freezeGenerationSnapshot(
    input,
    prepared,
    eligibility,
    acknowledgedFallbackRoles,
    derivatives,
    now.toISOString(),
  );
  return { snapshot, slots, eligibility };
}
