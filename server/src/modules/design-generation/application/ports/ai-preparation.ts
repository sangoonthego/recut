import type {
  CampaignEffectiveRole,
  CampaignRequestedRole,
  PersistedSlotSpec,
} from '../../domain/campaign/asset-state';
import type { AvailableReferenceHandoff } from '../../domain/media';
import type {
  WorkerJobRequest,
  WorkerProfileCapabilities,
  WorkerStagedReference,
} from './design-worker';

export interface AiEligibilityAssignment {
  readonly requestedRole: CampaignRequestedRole;
  readonly effectiveRole: CampaignEffectiveRole | null;
  readonly status: 'ELIGIBLE' | 'FALLBACK' | 'INELIGIBLE';
  readonly reason?: string;
}

export interface AiEligibilitySummary {
  readonly digest: string;
  readonly assignments: readonly AiEligibilityAssignment[];
  readonly hasIneligible: boolean;
  readonly requiredFallbackRoles: readonly CampaignRequestedRole[];
}

export interface AiPrepareCampaignRequest {
  readonly context: Readonly<Record<string, unknown>>;
  readonly references: readonly AvailableReferenceHandoff[];
  readonly primaryMediaId: string;
  readonly profile: WorkerProfileCapabilities;
  readonly acknowledgedFallbackRoles: readonly CampaignRequestedRole[];
  readonly sampling?: {
    readonly steps: number;
    readonly guidance: number;
    readonly sampler: string;
    readonly scheduler: string;
  };
  readonly baseSeed?: number;
}

export interface AiPreparedSlot {
  readonly slotId: string;
  readonly requestedRole: CampaignRequestedRole;
  readonly effectiveRole: CampaignEffectiveRole;
  readonly spec: PersistedSlotSpec;
}

export interface AiPreparedCampaign {
  readonly generationId: string;
  readonly eligibility: AiEligibilitySummary;
  readonly planDigest: string;
  readonly preparationDigest: string;
  readonly planningProvenance: Readonly<Record<string, unknown>> | null;
  readonly slots: readonly AiPreparedSlot[];
}

export interface BuildCanonicalRequestInput {
  readonly specPayload: Readonly<Record<string, unknown>>;
  readonly stagedReferences: readonly WorkerStagedReference[];
  readonly profile: WorkerProfileCapabilities;
  readonly attemptId: string;
  readonly workerEpoch: string;
  readonly deadlineAt: string;
}

/**
 * Pure application port bridging the orchestrator to S7.2 AI preparation and S7.4A canonical
 * Worker request projection, replaceable upstream by future VLM/LLM adapters.
 */
export interface AiPreparationPort {
  evaluateEligibility(input: {
    readonly requestedRoles: readonly CampaignRequestedRole[];
    readonly references: readonly AvailableReferenceHandoff[];
    readonly primaryMediaId: string;
    readonly profile: WorkerProfileCapabilities;
  }): AiEligibilitySummary;

  prepareCampaign(input: AiPrepareCampaignRequest): AiPreparedCampaign;

  buildWorkerRequest(input: BuildCanonicalRequestInput): WorkerJobRequest;
}
