import type { components } from '../../../../../../../contracts/generated/public';
import type {
  CancelDesignJobResult,
  SubmitGenerationResult,
} from '../../../application/campaign/design-generation-facade';
import type { CampaignReadView } from '../../../application/draft/campaign-draft-service';
import type { AiEligibilitySummary } from '../../../application/ports/ai-preparation';
import type { ConfirmProductResult } from '../../../application/product/baseline-product-service';
import type { SlotExecutionRecord } from '../../../domain/campaign/asset-state';
import type { PersistedCampaignJobState } from '../../../domain/campaign/campaign-state';
import type { DesignCampaignDraftRecord } from '../../../domain/draft/draft-state';
import { mapSlotToWireState, resolveWireOutcome } from './job-response-mapper';

export { toWireJob } from './job-response-mapper';

type WireCampaign = components['schemas']['DesignCampaign'];
type WireDraft = components['schemas']['DesignDraft'];
type WireConfirmed = components['schemas']['DesignConfirmed'];
type WireAccepted = components['schemas']['DesignAccepted'];
type WireAsset = components['schemas']['DesignAsset'];
type WireDelivery = NonNullable<WireCampaign['generation']>;

function mapEligibility(summary: AiEligibilitySummary): WireCampaign['eligibility'] {
  return {
    digest: summary.digest,
    assignments: summary.assignments.map((item) => {
      if (item.status === 'ELIGIBLE') {
        return {
          requestedRole: item.requestedRole,
          effectiveRole: item.effectiveRole!,
          status: 'ELIGIBLE' as const,
        };
      }
      if (item.status === 'FALLBACK') {
        return {
          requestedRole: 'packaging' as const,
          effectiveRole: 'alternate-hero' as const,
          status: 'FALLBACK' as const,
          reason: 'MISSING_PACKAGING' as const,
        };
      }
      return {
        requestedRole: item.requestedRole,
        effectiveRole: null,
        status: 'INELIGIBLE' as const,
        reason: (item.reason ?? 'PREVIEW_PENDING') as Extract<
          WireCampaign['eligibility']['assignments'][number],
          { status: 'INELIGIBLE' }
        >['reason'],
      };
    }) as WireCampaign['eligibility']['assignments'],
  };
}

export function toWireDraft(draft: DesignCampaignDraftRecord): WireDraft {
  return {
    id: draft.id,
    projectId: draft.projectId,
    productId: draft.productId,
    revision: draft.revision,
    state: draft.state,
    title: draft.title,
    referenceIds: [...draft.referenceIds],
    primaryMediaId: draft.primaryMediaId,
    settings: {
      themeId: draft.settings.themeId,
      requestedRoles: [...draft.settings.requestedRoles],
      includeContent: draft.settings.includeContent,
      locale: draft.settings.locale,
      platform: draft.settings.platform,
      objective: draft.settings.objective,
    },
    profile: draft.confirmedProfile
      ? {
          id: draft.confirmedProfile.id,
          version: draft.confirmedProfile.version,
          visualProfileId: draft.confirmedProfile.visualProfileId,
          confirmedAt: draft.confirmedProfile.confirmedAt,
        }
      : null,
  };
}

function toWireAsset(slot: SlotExecutionRecord): WireAsset {
  const hasArtifact =
    slot.phase === 'COMPLETED'
    && slot.artifactId !== undefined
    && slot.artifactSha256 !== undefined
    && slot.artifactSizeBytes !== undefined;

  const candidate = hasArtifact
    ? {
        id: `ver_${slot.artifactId!.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60)}`,
        version: 1,
        artifact: {
          id: slot.artifactId!,
          kind: 'IMAGE' as const,
          mime: 'image/png' as const,
          sizeBytes: slot.artifactSizeBytes!,
          sha256: slot.artifactSha256!,
          width: slot.spec.width,
          height: slot.spec.height,
        },
        reviewState: 'PENDING' as const,
        exportEligible: false,
        createdAt: slot.updatedAt,
      }
    : null;

  return {
    id: slot.slotId,
    requestedRole: slot.requestedRole,
    effectiveRole: slot.effectiveRole,
    revision: 1,
    jobState: mapSlotToWireState(slot),
    current: null,
    candidate,
  };
}

function toWireDelivery(job: PersistedCampaignJobState, draft: DesignCampaignDraftRecord): WireDelivery {
  return {
    id: job.generationId,
    jobId: job.jobId,
    revision: job.stateVersion,
    outcome: resolveWireOutcome(job) ?? null,
    title: draft.title,
    settings: {
      themeId: job.snapshot.themeId,
      requestedRoles: [...job.snapshot.requestedRoles],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: draft.settings.objective,
    },
    assets: job.slots.map(toWireAsset),
    content: null,
    contentStatus: 'DISABLED',
  };
}

export function toWireCampaign(view: CampaignReadView): WireCampaign {
  return {
    draft: toWireDraft(view.draft),
    references: view.references.map(item => ({
      id: item.id,
      projectId: item.projectId,
      productId: item.productId,
      role: item.role,
      mediaType: item.mediaType,
      sizeBytes: item.sizeBytes,
      sha256: item.sha256,
      width: item.width,
      height: item.height,
      ...(item.originalFilename !== null ? { originalFilename: item.originalFilename } : {}),
      createdAt: item.createdAt.toISOString(),
    })),
    analysis: view.draft.latestAnalysis
      ? {
          id: view.draft.latestAnalysis.id,
          sourceDraftRevision: view.draft.latestAnalysis.sourceDraftRevision,
          identityDigest: view.draft.latestAnalysis.identityDigest,
          facts: [],
          missingFields: [...view.draft.latestAnalysis.missingFields] as NonNullable<WireCampaign['analysis']>['missingFields'],
        }
      : null,
    analysisJobId: view.draft.latestAnalysisJobId,
    eligibility: mapEligibility(view.eligibility),
    activeJobIds: [...view.activeJobIds],
    generation: view.latestGenerationJob ? toWireDelivery(view.latestGenerationJob, view.draft) : null,
  };
}

export function toWireConfirmed(result: ConfirmProductResult): WireConfirmed {
  return {
    profile: {
      id: result.profile.id,
      version: result.profile.version,
      visualProfileId: result.profile.visualProfileId,
      confirmedAt: result.profile.confirmedAt,
    },
    draftRevision: result.draftRevision,
  };
}

export function toWireAccepted(
  result: SubmitGenerationResult | CancelDesignJobResult | {
    readonly campaignId: string;
    readonly jobId: string;
    readonly generationId: string | null;
    readonly statusUrl: string;
    readonly simulated: boolean;
  },
): WireAccepted {
  return {
    campaignId: result.campaignId,
    jobId: result.jobId,
    generationId: result.generationId,
    statusUrl: result.statusUrl,
    simulated: result.simulated,
  };
}
