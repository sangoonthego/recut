import { DesignCampaignError } from '../../domain/campaign/campaign-errors';
import type { PersistedCampaignJobState } from '../../domain/campaign/campaign-state';
import type {
  DesignAnalysisJobRecord,
  DesignCampaignDraftRecord,
  DraftPatchInput,
} from '../../domain/draft/draft-state';
import {
  CampaignDraftService,
  type CampaignReadView,
} from '../draft/campaign-draft-service';
import type { DesignWorker } from '../ports/design-worker';
import {
  BaselineProductService,
  type ConfirmProductInput,
  type ConfirmProductResult,
} from '../product/baseline-product-service';
import { cancelCampaignGeneration } from '../recovery/cancel-campaign';
import {
  submitCampaignGeneration,
  type SubmitGenerationDeps,
  type SubmitGenerationInput,
  type SubmitGenerationResult,
} from './submit-generation';

export type { SubmitGenerationInput, SubmitGenerationResult } from './submit-generation';

export interface DesignGenerationFacadeDeps extends SubmitGenerationDeps {
  readonly worker?: DesignWorker;
}

export type ReadDesignJobResult =
  | { readonly kind: 'ANALYSIS'; readonly job: DesignAnalysisJobRecord }
  | { readonly kind: 'CAMPAIGN'; readonly job: PersistedCampaignJobState; readonly simulated: boolean };

export interface CancelDesignJobResult {
  readonly campaignId: string;
  readonly jobId: string;
  readonly generationId: string;
  readonly statusUrl: string;
  readonly simulated: boolean;
  readonly immediate: boolean;
}

export interface ReadArtifactContentResult {
  readonly artifactId: string;
  readonly mime: 'image/png' | 'image/webp';
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly bytes: Buffer;
}

/**
 * Thin application facade exposing the Design Generation vertical-slice use cases to the HTTP
 * inbound adapter while keeping Fastify handlers free of business orchestration logic.
 */
export class DesignGenerationFacade {
  private readonly draftService: CampaignDraftService;
  private readonly productService: BaselineProductService;

  constructor(private readonly deps: DesignGenerationFacadeDeps) {
    this.draftService = new CampaignDraftService({
      draftRepository: deps.draftRepository,
      campaignRepository: deps.campaignRepository,
      projectProductReader: deps.projectProductReader,
      aiPreparation: deps.aiPreparation,
      profile: deps.profile,
      now: deps.now,
      newCampaignId: deps.newId,
    });
    this.productService = new BaselineProductService({
      draftRepository: deps.draftRepository,
      projectProductReader: deps.projectProductReader,
      now: deps.now,
      newId: deps.newId,
    });
  }

  ensureCampaign(ownerUserId: string, projectId: string): Promise<CampaignReadView> {
    return this.draftService.ensureCampaign(ownerUserId, projectId);
  }

  readCampaign(ownerUserId: string, projectId: string, generationId?: string): Promise<CampaignReadView> {
    return this.draftService.readCampaign(ownerUserId, projectId, generationId);
  }

  updateDraft(ownerUserId: string, campaignId: string, patch: DraftPatchInput): Promise<DesignCampaignDraftRecord> {
    return this.draftService.updateDraft(ownerUserId, campaignId, patch);
  }

  async analyzeProduct(input: {
    readonly ownerUserId: string;
    readonly campaignId: string;
    readonly idempotencyKey: string;
    readonly expectedRevision: number;
  }): Promise<{
    readonly campaignId: string;
    readonly jobId: string;
    readonly generationId: null;
    readonly statusUrl: string;
    readonly simulated: true;
  }> {
    const job = await this.productService.analyzeProduct(input);
    return {
      campaignId: job.campaignId,
      jobId: job.jobId,
      generationId: null,
      statusUrl: `/api/v1/design-jobs/${job.jobId}`,
      simulated: true,
    };
  }

  confirmProduct(input: ConfirmProductInput): Promise<ConfirmProductResult> {
    return this.productService.confirmProduct(input);
  }

  submitGeneration(input: SubmitGenerationInput): Promise<SubmitGenerationResult> {
    return submitCampaignGeneration(this.deps, input);
  }

  async readJob(ownerUserId: string, jobId: string): Promise<ReadDesignJobResult> {
    const analysisJob = await this.deps.draftRepository.findOwnedAnalysisJob(jobId, ownerUserId);
    if (analysisJob) {
      return { kind: 'ANALYSIS', job: analysisJob };
    }
    const campaignJob = await this.deps.campaignRepository.findOwnedJob(jobId, ownerUserId);
    if (!campaignJob) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Design job was not found.');
    }
    return { kind: 'CAMPAIGN', job: campaignJob, simulated: this.deps.simulated };
  }

  async cancelJob(ownerUserId: string, jobId: string): Promise<CancelDesignJobResult> {
    const analysisJob = await this.deps.draftRepository.findOwnedAnalysisJob(jobId, ownerUserId);
    if (analysisJob) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_CANCELLABLE', 'Completed baseline analysis job cannot be cancelled.');
    }
    const cancelled = await cancelCampaignGeneration(
      {
        repository: this.deps.campaignRepository,
        worker: this.deps.worker,
        now: this.deps.now,
      },
      { jobId, ownerUserId },
    );
    return {
      campaignId: cancelled.state.campaignId,
      jobId: cancelled.state.jobId,
      generationId: cancelled.state.generationId,
      statusUrl: `/api/v1/design-jobs/${cancelled.state.jobId}`,
      simulated: this.deps.simulated,
      immediate: cancelled.remoteCancelOutcome === 'CANCELLED_LOCALLY' || cancelled.remoteCancelOutcome === 'CANCELLED_REMOTELY',
    };
  }

  async readArtifactContent(ownerUserId: string, artifactId: string): Promise<ReadArtifactContentResult> {
    const artifact = await this.deps.artifactRepository.findOwnedArtifact(artifactId, ownerUserId);
    if (!artifact || artifact.status !== 'ready' || artifact.metadata.kind !== 'generated-asset') {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_NOT_FOUND', 'Generated design artifact was not found.');
    }
    if (!artifact.sha256 || (artifact.mime !== 'image/png' && artifact.mime !== 'image/webp')) {
      throw new DesignCampaignError('DESIGN_CAMPAIGN_STATE_CORRUPT', 'Stored artifact metadata is incomplete or unsupported.');
    }
    const bytes = await this.deps.artifactStore.get(artifact.storageKey, {
      expectedSha256: artifact.sha256,
      expectedSizeBytes: artifact.sizeBytes,
    });
    return {
      artifactId: artifact.id,
      mime: artifact.mime,
      sha256: artifact.sha256,
      sizeBytes: bytes.byteLength,
      bytes,
    };
  }
}
