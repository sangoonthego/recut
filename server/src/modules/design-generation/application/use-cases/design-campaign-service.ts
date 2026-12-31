import { randomUUID } from 'node:crypto';
import { validateAndResolveConfirmation } from '../../domain/confirmation';
import {
  evaluateDerivedIntelligenceConsistency,
  PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
} from '../../domain/product-intelligence';
import { evaluateProductProfileRevision } from '../../domain/profile-revision';
import {
  canonicalDigest,
  identityDigest,
  snapshotDigest,
} from '../../domain/digests';
import {
  computeDesignEligibility,
  validateGenerationAdmission,
  type WorkerEligibilityPolicy,
} from '../../domain/eligibility';
import { assertMarketingCopyGrounded } from '../../domain/grounding';
import {
  encodeContentRegenRequestId,
  isMarketingCopyRewriteIntent,
  normalizeMarketingCopyFields,
  type MarketingCopyRewriteIntent,
} from '../../domain/marketing-copy';
import {
  ADAPTIVE_CONFIGURATION_VERSION,
  ADAPTIVE_DEFAULT_HUMAN_PRESENCE,
  ADAPTIVE_DEFAULT_IMAGE_COUNT,
  PENDING_DESIGN_ASPECT_RATIOS,
  SUPPORTED_DESIGN_ASPECT_RATIOS,
  buildTrustedProductIntelligenceBoundary,
  validateAndNormalizeDesignSettings,
} from '../../domain/adaptive-configuration';
import {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_CAMPAIGN_PLANNER_PROMPT_VERSION,
  ADAPTIVE_COMPILER_VERSION,
  ADAPTIVE_PLAN_RECORD_VERSION,
  ADAPTIVE_PLANNING_CONTEXT_VERSION,
  VERIFIED_FLUX_WORKER_LIMITS,
  buildAdaptivePlanConfigurationSnapshot,
  buildAdaptivePlanningContext,
  compileAdaptiveImagePrompt,
  computeAdaptivePlanCompatibilityDigest,
  evaluateAdaptivePlanCompatibility,
  generateDeterministicBaselineAdaptivePlan,
  normalizeAndValidateAdaptivePlanOutput,
  rankAdaptivePlanReferences,
  type AdaptivePlanTelemetry,
  type CompiledAdaptiveImagePrompt,
  type PersistedAdaptiveCampaignPlanRecord,
} from '../../domain/adaptive-planning';
import {
  assertWorkerSupportsAdaptivePlan,
  buildAdaptiveExecutionSnapshot,
  buildTargetedRegenerationPlan,
  evaluateAdaptiveRefinementOptions,
  previewFeedbackGuidedRegeneration,
  readAdaptiveExecutionSnapshot,
  TARGETED_REGENERATION_PROVENANCE_VERSION,
  type AdaptiveExecutionImageSnapshot,
  type AdaptiveExecutionSnapshot,
  type AdaptiveWorkerCapabilityLimits,
  type TargetedRegenerationPlan,
} from '../../domain/adaptive-execution';
import type { EvidenceAttributeInput } from '../../domain/evidence-conditioned-compiler';
import type { DesignWorkerPort } from '../ports/worker';
import {
  DesignCapabilityError,
  type DesignAiCapabilitiesPort,
} from '../ports/ai';
import {
  DesignDomainError,
  defaultDesignSettings,
  type DesignApprovedProfile,
  type DesignBaseProduct,
  type DesignCopyFields,
  type DesignCreativeContext,
  type DesignReviewState,
  type DesignSettings,
} from '../../domain/model';
import {
  aggregateCampaignOutcome,
  computeProgress,
  deriveParentStage,
  REGENERABLE_COPY_STATUSES,
  REGENERABLE_SLOT_STATES,
} from '../../domain/state-machine';
import type { DesignMediaPort, NormalizedDerivative, OwnedProductMediaRecord } from '../ports/media';
import type {
  ConfirmDesignAdaptivePlanInput,
  ConfirmDesignProductInput,
  CreateDesignAdaptivePlanInput,
  DesignAcceptedView,
  DesignAdaptiveAssetRefineInput,
  DesignAdaptiveAssetRefinePreviewInput,
  DesignAdaptiveAssetRefinePreviewView,
  DesignAdaptiveAssetSelectVersionInput,
  DesignAdaptiveAssetVersionView,
  DesignAdaptiveCampaignPlanView,
  DesignAdaptiveConfigurationInput,
  DesignAdaptiveConfigurationView,
  DesignAdaptiveContentGenerateInput,
  DesignAdaptiveContentSelectVersionInput,
  DesignAdaptiveGenerationExecutionItemView,
  DesignAdaptiveGenerationExecutionView,
  DesignArtifactBytesView,
  DesignAssetSlotView,
  DesignAssetVersionView,
  DesignAssetWorkView,
  DesignCampaignView,
  DesignConfirmedView,
  DesignContentHistoryView,
  DesignContentVersionItemView,
  DesignContentView,
  DesignDeliveryView,
  DesignDraftView,
  DesignExportManifest,
  DesignExportSelection,
  DesignGenerationService,
  DesignJobView,
  DesignProductIntelligenceView,
  DesignProfileRevisionResultView,
  GenerateDesignAdaptiveCampaignInput,
  GenerateDesignCampaignInput,
  PatchDesignDraftInput,
  ReviseDesignProductProfileInput,
} from '../ports/service';
import type {
  DesignGenerationStore,
  DesignGenerationTransaction,
  DesignStoredAssetMeta,
  StoredAnalysisRecord,
  StoredAssetVersionRecord,
  StoredAttemptRecord,
  StoredCampaignRecord,
  StoredContentVersionRecord,
  StoredGenerationRecord,
  StoredJobRecord,
  StoredPinnedReferenceRecord,
  StoredSlotRecord,
  StoredVisualProfileRecord,
} from '../ports/store';

import {
  createPendingDesignAssetIntent,
  reconcileAndCleanupPendingAsset,
  type DesignAssetLifecycleLogger,
  type DurableDesignAssetIntent,
} from './asset-intent-reconciler';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_DERIVATIVE_BYTES = 2_097_152;
const MAX_AGGREGATE_DERIVATIVE_BYTES = 12_582_912;
const MAX_DESIGN_ARTIFACT_BYTES = 16_777_216;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
/**
 * Bounded lease window for synchronous standalone adaptive planning (strictly > 60s client
 * and 45s provider timeout) so a process crash or network interruption can never leave a
 * campaign permanently stuck in PLANNING.
 */
export const ADAPTIVE_PLANNING_LEASE_MS = 90_000;

export interface DesignCampaignServiceOptions {
  readonly clock?: () => Date;
  readonly workerPolicy?: WorkerEligibilityPolicy;
  readonly simulated?: boolean;
  readonly workerSimulated?: boolean;
  readonly aiSimulated?: boolean;
  readonly logger?: DesignAssetLifecycleLogger;
  readonly ai?: Pick<DesignAiCapabilitiesPort, 'planAdaptiveCampaign'>;
  readonly worker?: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities'>
    & Partial<Pick<DesignWorkerPort, 'readJob'>>;
}

interface PreparedDerivative {
  readonly media: OwnedProductMediaRecord;
  readonly ordinal: number;
  readonly isPrimary: boolean;
  readonly derivative: NormalizedDerivative;
  readonly intent: DurableDesignAssetIntent;
}

function findLatestEffectiveAttempt(
  attempts: readonly StoredAttemptRecord[],
): StoredAttemptRecord | null {
  for (let i = attempts.length - 1; i >= 0; i -= 1) {
    const candidate = attempts[i];
    if (
      candidate
      && !(candidate.state === 'CANCELLED' && typeof candidate.provenance?.reconcileAttemptId === 'string')
    ) {
      return candidate;
    }
  }
  return attempts[attempts.length - 1] ?? null;
}

function acceptedUrl(jobId: string): string {
  return `/api/v1/design-jobs/${jobId}`;
}

function assertValidIdempotencyKey(key: string): void {
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new DesignDomainError('IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
  }
}

function computeLiveIdentity(
  campaign: Pick<StoredCampaignRecord, 'referenceIds' | 'primaryMediaId' | 'settings'>,
  product: DesignBaseProduct,
  readyMedia: readonly OwnedProductMediaRecord[],
): {
  readonly allReady: boolean;
  readonly resolvedMedia: readonly OwnedProductMediaRecord[];
  readonly digest: string;
} {
  const byId = new Map(readyMedia.map((item) => [item.id, item]));
  const resolvedMedia: OwnedProductMediaRecord[] = [];
  let allReady = true;

  for (const mediaId of campaign.referenceIds) {
    const found = byId.get(mediaId);
    if (!found) {
      allReady = false;
      continue;
    }
    resolvedMedia.push(found);
  }

  if (campaign.primaryMediaId !== null && !byId.has(campaign.primaryMediaId)) {
    allReady = false;
  }

  const digest = allReady
    ? identityDigest({
      product,
      primaryMediaId: campaign.primaryMediaId,
      references: resolvedMedia.map((item) => ({ mediaId: item.id, sha256: item.sha256 })),
      locale: campaign.settings.locale,
    })
    : canonicalDigest({ stale: true, referenceIds: campaign.referenceIds, missingCount: campaign.referenceIds.length - resolvedMedia.length });

  return { allReady, resolvedMedia, digest };
}

function toWireSettings(settings: DesignSettings): DesignSettings {
  return {
    themeId: settings.themeId,
    requestedRoles: [...settings.requestedRoles],
    includeContent: settings.includeContent,
    locale: settings.locale,
    platform: settings.platform,
    objective: settings.objective,
  };
}

function toAdaptiveConfigurationView(
  campaign: StoredCampaignRecord,
): DesignAdaptiveConfigurationView {
  const settings = campaign.settings;
  const persisted = settings.configurationVersion === ADAPTIVE_CONFIGURATION_VERSION;
  const currentApprovedProfileId =
    campaign.state === 'READY' ? campaign.approvedProfileId : null;
  const boundProfileId = persisted
    ? (settings.approvedProductProfileId ?? null)
    : currentApprovedProfileId;

  let profileBindingStatus: 'CURRENT' | 'STALE' | 'MISSING';
  if (!currentApprovedProfileId) {
    profileBindingStatus = 'MISSING';
  } else if (persisted && boundProfileId !== null && boundProfileId !== currentApprovedProfileId) {
    profileBindingStatus = 'STALE';
  } else {
    profileBindingStatus = 'CURRENT';
  }

  const state: 'CONFIGURING' | 'CONFIGURATION_READY' =
    persisted && profileBindingStatus === 'CURRENT' && campaign.referenceIds.length >= 1
      ? 'CONFIGURATION_READY'
      : 'CONFIGURING';

  const fallbackCount = Math.min(
    5,
    Math.max(1, settings.requestedRoles.length || ADAPTIVE_DEFAULT_IMAGE_COUNT),
  );

  return {
    campaignId: campaign.id,
    draftRevision: campaign.revision,
    state,
    configurationVersion: ADAPTIVE_CONFIGURATION_VERSION,
    themeId: settings.themeId,
    imageCount: settings.imageCount ?? fallbackCount,
    aspectRatio: settings.aspectRatio ?? '1:1',
    supportedAspectRatios: [...SUPPORTED_DESIGN_ASPECT_RATIOS],
    pendingAspectRatios: [...PENDING_DESIGN_ASPECT_RATIOS],
    humanPresence: settings.humanPresence ?? ADAPTIVE_DEFAULT_HUMAN_PRESENCE,
    creativeBrief: settings.creativeBrief ?? '',
    includeContent: settings.includeContent,
    approvedProductProfileId: boundProfileId,
    profileBindingStatus,
    planningStatus: 'PENDING_S2_P02_PLANNER',
    persisted,
    configuredAt: persisted ? (settings.configuredAt ?? campaign.updatedAt.toISOString()) : null,
  };
}

function toDraftView(
  campaign: StoredCampaignRecord,
  visualProfile: StoredVisualProfileRecord | undefined,
): DesignDraftView {
  return {
    id: campaign.id,
    projectId: campaign.projectId,
    productId: campaign.productId,
    revision: campaign.revision,
    state: campaign.state,
    title: campaign.title,
    referenceIds: [...campaign.referenceIds],
    primaryMediaId: campaign.primaryMediaId,
    settings: toWireSettings(campaign.settings),
    profile:
      campaign.approvedProfileId && campaign.approvedVisualProfileId && visualProfile
        ? {
          id: campaign.approvedProfileId,
          version: visualProfile.profileVersionNo,
          visualProfileId: visualProfile.id,
          confirmedAt: visualProfile.confirmedAt.toISOString(),
        }
        : null,
  };
}

function toAnalysisView(analysis: StoredAnalysisRecord) {
  return {
    id: analysis.id,
    sourceDraftRevision: analysis.sourceDraftRevision,
    identityDigest: analysis.identityDigest,
    facts: analysis.facts,
    missingFields: analysis.missingFields,
  };
}

function toAssetVersionView(
  version: StoredAssetVersionRecord,
  assetById: ReadonlyMap<string, DesignStoredAssetMeta>,
): DesignAssetVersionView {
  const mainAsset = assetById.get(version.artifactAssetId);
  if (!mainAsset) {
    throw new DesignDomainError('DESIGN_INTEGRITY_FAILED', 'Artifact metadata missing.', false);
  }
  const thumbAsset = version.thumbnailAssetId ? assetById.get(version.thumbnailAssetId) : undefined;
  return {
    id: version.id,
    version: version.version,
    artifact: {
      id: mainAsset.id,
      kind: version.outputKind,
      mime: mainAsset.mimeType,
      sizeBytes: mainAsset.sizeBytes,
      sha256: mainAsset.sha256,
      width: mainAsset.width,
      height: mainAsset.height,
    },
    ...(thumbAsset
      ? {
        thumbnail: {
          id: thumbAsset.id,
          kind: 'THUMBNAIL' as const,
          mime: thumbAsset.mimeType,
          sizeBytes: thumbAsset.sizeBytes,
          sha256: thumbAsset.sha256,
          width: thumbAsset.width,
          height: thumbAsset.height,
        },
      }
      : {}),
    reviewState: version.reviewState,
    exportEligible: version.exportEligible,
    createdAt: version.createdAt.toISOString(),
  };
}

function toContentView(content: StoredContentVersionRecord): DesignContentView {
  return {
    id: content.id,
    generationId: content.generationId,
    version: content.version,
    source: content.source,
    locale: content.locale,
    platform: content.platform,
    objective: content.objective,
    headline: content.fields.headline,
    caption: content.fields.caption,
    cta: content.fields.cta,
    hashtags: [...content.fields.hashtags],
    factIds: [...content.factIds],
    createdAt: content.createdAt.toISOString(),
  };
}

function toContentVersionItemView(content: StoredContentVersionRecord): DesignContentVersionItemView {
  const ev = content.invocationEvidence as unknown as Record<string, unknown> | null;
  const rawIntent = ev?.rewriteIntent;
  const rewriteIntent = isMarketingCopyRewriteIntent(rawIntent) ? rawIntent : null;
  const restoredFromVersion =
    typeof ev?.restoredFromVersion === 'number' && Number.isInteger(ev.restoredFromVersion) && ev.restoredFromVersion >= 1
      ? ev.restoredFromVersion
      : null;
  const provider = typeof ev?.provider === 'string' && ev.provider.trim().length > 0 ? ev.provider.trim() : null;
  const model = typeof ev?.model === 'string' && ev.model.trim().length > 0 ? ev.model.trim() : null;
  const promptVersion =
    typeof ev?.templateVersion === 'string' && ev.templateVersion.trim().length > 0
      ? ev.templateVersion.trim()
      : null;
  const simulated = typeof ev?.simulated === 'boolean' ? ev.simulated : false;
  const rawUsage =
    ev?.usage && typeof ev.usage === 'object' && !Array.isArray(ev.usage)
      ? (ev.usage as Record<string, unknown>)
      : null;
  const usage =
    rawUsage && (typeof rawUsage.inputTokens === 'number' || typeof rawUsage.outputTokens === 'number')
      ? {
          ...(typeof rawUsage.inputTokens === 'number' && Number.isInteger(rawUsage.inputTokens) && rawUsage.inputTokens >= 0
            ? { inputTokens: rawUsage.inputTokens }
            : {}),
          ...(typeof rawUsage.outputTokens === 'number' && Number.isInteger(rawUsage.outputTokens) && rawUsage.outputTokens >= 0
            ? { outputTokens: rawUsage.outputTokens }
            : {}),
        }
      : null;
  const latencyMs =
    typeof ev?.latencyMs === 'number' && Number.isInteger(ev.latencyMs) && ev.latencyMs >= 0
      ? ev.latencyMs
      : null;

  return {
    id: content.id,
    version: content.version,
    source: content.source,
    locale: content.locale,
    platform: content.platform,
    objective: content.objective,
    fields: {
      headline: content.fields.headline,
      caption: content.fields.caption,
      cta: content.fields.cta,
      hashtags: [...content.fields.hashtags],
    },
    factIds: [...content.factIds],
    rewriteIntent,
    restoredFromVersion,
    provider,
    model,
    promptVersion,
    simulated,
    usage: usage && Object.keys(usage).length > 0 ? usage : null,
    latencyMs,
    createdAt: content.createdAt.toISOString(),
  };
}

function toContentHistoryView(
  generation: Pick<StoredGenerationRecord, 'id' | 'contentStatus'>,
  versions: readonly StoredContentVersionRecord[],
  activeJobId: string | null,
): DesignContentHistoryView {
  const ordered = [...versions].sort((a, b) => a.version - b.version);
  const latestVersion = ordered.length > 0 ? ordered[ordered.length - 1]!.version : 0;
  return {
    generationId: generation.id,
    contentStatus: generation.contentStatus,
    latestVersion,
    activeJobId,
    versions: ordered.map(toContentVersionItemView),
  };
}

function toSlotView(
  slot: StoredSlotRecord,
  versionById: ReadonlyMap<string, StoredAssetVersionRecord>,
  assetById: ReadonlyMap<string, DesignStoredAssetMeta>,
): DesignAssetSlotView {
  const currentVersion = slot.currentVersionId ? versionById.get(slot.currentVersionId) : undefined;
  const candidateVersion = slot.candidateVersionId ? versionById.get(slot.candidateVersionId) : undefined;
  return {
    id: slot.id,
    requestedRole: slot.requestedRole,
    effectiveRole: slot.effectiveRole,
    revision: slot.revision,
    jobState: slot.jobState,
    current: currentVersion ? toAssetVersionView(currentVersion, assetById) : null,
    candidate: candidateVersion ? toAssetVersionView(candidateVersion, assetById) : null,
  };
}

function slugifyFilenameBase(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return normalized || 'design-campaign';
}

function formatExportCopyText(content: StoredContentVersionRecord): string {
  const lines = [
    content.fields.headline,
    '',
    content.fields.caption,
    '',
    content.fields.cta,
    ...(content.fields.hashtags.length > 0 ? ['', content.fields.hashtags.join(' ')] : []),
  ];
  return lines.join('\n').slice(0, 4096);
}

/**
 * Application service for Design Generation lifecycle, idempotency,
 * canonical ProductProfile confirmation, campaign admission, review, regen, copy, and export.
 */
export class DesignCampaignService implements DesignGenerationService {
  private readonly now: () => Date;
  private readonly workerPolicy: WorkerEligibilityPolicy;
  private readonly workerSimulated: boolean;
  private readonly aiSimulated: boolean;
  private readonly logger?: DesignAssetLifecycleLogger;
  private readonly ai?: Pick<DesignAiCapabilitiesPort, 'planAdaptiveCampaign'>;
  private readonly worker?: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities'>
    & Partial<Pick<DesignWorkerPort, 'readJob'>>;

  constructor(
    private readonly store: DesignGenerationStore,
    private readonly media: DesignMediaPort,
    options: DesignCampaignServiceOptions = {},
  ) {
    this.now = options.clock ?? (() => new Date());
    this.workerPolicy = options.workerPolicy ?? { available: true };
    const defaultSimulated = options.simulated ?? true;
    this.workerSimulated = options.workerSimulated ?? defaultSimulated;
    this.aiSimulated = options.aiSimulated ?? defaultSimulated;
    this.logger = options.logger;
    this.ai = options.ai;
    this.worker = options.worker;
  }

  async ensureDesignCampaign(
    ownerUserId: string,
    projectId: string,
  ): Promise<{ readonly created: boolean; readonly campaign: DesignCampaignView }> {
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, projectId);
    const { created, campaign } = await this.store.transaction(async (tx) => {
      const ownedProject = await tx.lockOwnedProject(ownerUserId, projectId);
      if (!ownedProject) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const product = await tx.findOwnedProduct(ownerUserId, projectId);
      if (!product) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const existing = await tx.findCampaignByProject(ownerUserId, projectId);
      if (existing) {
        return { created: false, campaign: existing };
      }

      const settings = defaultDesignSettings();
      const timestamp = this.now();
      const initialTitle = product.name.trim().slice(0, 120) || 'Design Campaign';
      const initialIdentityDigest = identityDigest({
        product,
        primaryMediaId: null,
        references: [],
        locale: settings.locale,
      });

      const createdRecord: StoredCampaignRecord = {
        id: randomUUID(),
        projectId,
        productId: product.id,
        ownerUserId,
        revision: 1,
        state: 'DRAFT',
        title: initialTitle,
        referenceIds: [],
        primaryMediaId: null,
        settings,
        approvedProfileId: null,
        approvedVisualProfileId: null,
        identityDigest: initialIdentityDigest,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      await tx.insertCampaign(createdRecord);
      return { created: true, campaign: createdRecord };
    });

    const view = await this.buildCampaignView(ownerUserId, campaign, readyMedia, undefined);
    return { created, campaign: view };
  }

  async readDesignCampaign(
    ownerUserId: string,
    projectId: string,
    generationId?: string,
  ): Promise<DesignCampaignView> {
    const campaign = await this.store.findCampaignByProject(ownerUserId, projectId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, projectId);
    return this.buildCampaignView(ownerUserId, campaign, readyMedia, generationId);
  }

  async readDesignAdaptiveConfiguration(
    ownerUserId: string,
    campaignId: string,
  ): Promise<DesignAdaptiveConfigurationView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    return toAdaptiveConfigurationView(campaign);
  }

  async saveDesignAdaptiveConfiguration(
    ownerUserId: string,
    campaignId: string,
    input: DesignAdaptiveConfigurationInput,
  ): Promise<DesignAdaptiveConfigurationView> {
    const existing = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existing) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existing.projectId);
    const mediaById = new Map(readyMedia.map((item) => [item.id, item]));

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }
      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'Cannot update adaptive campaign configuration while analysis or generation is active.',
        );
      }

      const resolvedRefCount = campaign.referenceIds.filter((id) => mediaById.has(id)).length;
      if (resolvedRefCount < campaign.referenceIds.length) {
        throw new DesignDomainError(
          'DESIGN_REFERENCE_REQUIRED',
          'One or more selected product references are unavailable.',
        );
      }

      const updatedAt = this.now();
      const candidateSettings: DesignSettings = {
        ...campaign.settings,
        configurationVersion: input.configurationVersion,
        themeId: input.themeId,
        imageCount: input.imageCount,
        aspectRatio: input.aspectRatio,
        humanPresence: input.humanPresence ?? ADAPTIVE_DEFAULT_HUMAN_PRESENCE,
        creativeBrief: input.creativeBrief ?? '',
        includeContent: input.includeContent ?? campaign.settings.includeContent,
        approvedProductProfileId:
          input.approvedProductProfileId !== undefined
            ? input.approvedProductProfileId
            : campaign.approvedProfileId,
        configuredAt: updatedAt.toISOString(),
      };

      const validatedSettings = validateAndNormalizeDesignSettings(candidateSettings, {
        campaignState: campaign.state,
        approvedProfileId: campaign.approvedProfileId,
        referenceCount: resolvedRefCount,
      });
      const persistedSettings: DesignSettings = {
        ...validatedSettings,
        ...(campaign.settings.adaptivePlan !== undefined
          ? { adaptivePlan: campaign.settings.adaptivePlan }
          : {}),
        ...(campaign.settings.adaptivePlanHistory !== undefined
          ? { adaptivePlanHistory: campaign.settings.adaptivePlanHistory }
          : {}),
        configuredAt: updatedAt.toISOString(),
      };

      const nextRevision = campaign.revision + 1;
      const updated = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision,
        state: campaign.state,
        title: campaign.title,
        referenceIds: campaign.referenceIds,
        primaryMediaId: campaign.primaryMediaId,
        settings: persistedSettings,
        approvedProfileId: campaign.approvedProfileId,
        approvedVisualProfileId: campaign.approvedVisualProfileId,
        identityDigest: campaign.identityDigest,
        updatedAt,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision changed concurrently.',
        );
      }

      return toAdaptiveConfigurationView({
        ...campaign,
        revision: nextRevision,
        settings: persistedSettings,
        updatedAt,
      });
    });
  }

  private readPersistedAdaptivePlan(
    settings: DesignSettings,
  ): PersistedAdaptiveCampaignPlanRecord | null {
    const raw = settings.adaptivePlan;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if ((raw as Record<string, unknown>).recordVersion !== ADAPTIVE_PLAN_RECORD_VERSION) return null;
    return raw as unknown as PersistedAdaptiveCampaignPlanRecord;
  }

  private readAdaptivePlanHistory(
    settings: DesignSettings,
  ): readonly PersistedAdaptiveCampaignPlanRecord[] {
    const raw = settings.adaptivePlanHistory;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item)),
    ) as unknown as readonly PersistedAdaptiveCampaignPlanRecord[];
  }

  private isPlanningLeaseActive(record: PersistedAdaptiveCampaignPlanRecord): boolean {
    if (record.status !== 'PLANNING') return false;
    const updatedMs = Date.parse(record.updatedAt);
    if (!Number.isFinite(updatedMs)) return false;
    return this.now().getTime() - updatedMs < ADAPTIVE_PLANNING_LEASE_MS;
  }

  private toAdaptivePlanView(
    campaign: StoredCampaignRecord,
    ownedReferences: readonly { readonly mediaId: string; readonly sha256: string }[],
  ): DesignAdaptiveCampaignPlanView {
    const record = this.readPersistedAdaptivePlan(campaign.settings);
    const history = this.readAdaptivePlanHistory(campaign.settings);
    if (!record) {
      return {
        campaignId: campaign.id,
        draftRevision: campaign.revision,
        status: 'NOT_PLANNED',
        compatibilityStatus: 'NOT_APPLICABLE',
        staleReasons: [],
        planId: null,
        planRevision: null,
        planDigest: null,
        trustedContextVersion: null,
        plannerPromptVersion: null,
        compilerVersion: null,
        configurationSnapshot: null,
        artDirection: null,
        imagePlans: [],
        compiledPrompts: [],
        referenceRankings: [],
        validationTrace: null,
        telemetry: null,
        errorCode: null,
        errorMessage: null,
        createdAt: null,
        updatedAt: null,
        confirmedAt: null,
        historyCount: history.length,
      };
    }

    const leaseExpired = record.status === 'PLANNING' && !this.isPlanningLeaseActive(record);
    const effectiveStatus = leaseExpired ? 'PLAN_FAILED' : record.status;

    const compat = evaluateAdaptivePlanCompatibility(record, {
      approvedProfileId: campaign.approvedProfileId,
      approvedVisualProfileId: campaign.approvedVisualProfileId,
      ownedReferences,
      settings: campaign.settings,
    });

    return {
      campaignId: campaign.id,
      draftRevision: campaign.revision,
      status: effectiveStatus,
      compatibilityStatus: compat.status,
      staleReasons: compat.staleReasons,
      planId: record.planId,
      planRevision: record.planRevision,
      planDigest: record.planDigest,
      trustedContextVersion: record.trustedContextVersion,
      plannerPromptVersion: record.plannerPromptVersion,
      compilerVersion: record.compilerVersion,
      configurationSnapshot: record.configurationSnapshot,
      artDirection: record.artDirection,
      imagePlans: record.imagePlans,
      compiledPrompts: record.compiledPrompts,
      referenceRankings: record.referenceRankings,
      validationTrace: record.validationTrace,
      telemetry: leaseExpired
        ? { ...record.telemetry, failureClassification: 'interrupted_planning_lease_expired' }
        : record.telemetry,
      errorCode: leaseExpired ? 'DESIGN_WORKER_UNAVAILABLE' : record.errorCode,
      errorMessage: leaseExpired
        ? 'Phiên lập kế hoạch trước đã bị gián đoạn trước khi hoàn tất — bạn có thể bấm lập kế hoạch lại.'
        : record.errorMessage,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      confirmedAt: record.confirmedAt,
      historyCount: history.length,
    };
  }

  async readDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
  ): Promise<DesignAdaptiveCampaignPlanView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, campaign.projectId);
    const mediaById = new Map(readyMedia.map((m) => [m.id, m]));
    const ownedRefs = campaign.referenceIds
      .map((id) => mediaById.get(id))
      .filter((m): m is OwnedProductMediaRecord => Boolean(m))
      .map((m) => ({ mediaId: m.id, sha256: m.sha256 }));
    return this.toAdaptivePlanView(campaign, ownedRefs);
  }

  async createDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: CreateDesignAdaptivePlanInput,
  ): Promise<DesignAdaptiveCampaignPlanView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ expectedRevision: input.expectedRevision });

    const preflightCampaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!preflightCampaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, preflightCampaign.projectId);
    const mediaById = new Map(readyMedia.map((m) => [m.id, m]));

    // Phase 1: Atomic admission, idempotency check, trusted context assembly & PLANNING lock
    const admitted = await this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAdaptiveCampaignPlanView>(
        tx,
        ownerUserId,
        'ADAPTIVE_PLAN',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return { kind: 'replay' as const, view: replay };

      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }

      if (
        campaign.state !== 'READY'
        || !campaign.approvedProfileId
        || !campaign.approvedVisualProfileId
      ) {
        throw new DesignDomainError(
          'DESIGN_CONFIRMATION_INCOMPLETE',
          'Approve the Product Profile in Step 1 before planning the campaign.',
        );
      }

      if (campaign.settings.configurationVersion !== ADAPTIVE_CONFIGURATION_VERSION) {
        throw new DesignDomainError(
          'VALIDATION_ERROR',
          'Save an adaptive Step 2 campaign configuration before creating a campaign plan.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'Cannot run adaptive campaign planning while an analysis or generation job is active.',
        );
      }

      const existingPlan = this.readPersistedAdaptivePlan(campaign.settings);
      if (existingPlan && this.isPlanningLeaseActive(existingPlan)) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An adaptive campaign planning operation is already in progress.',
        );
      }

      const resolvedRefs = campaign.referenceIds.map((id) => mediaById.get(id));
      if (resolvedRefs.length < 1 || resolvedRefs.some((m) => !m)) {
        throw new DesignDomainError(
          'DESIGN_REFERENCE_REQUIRED',
          'At least one valid owned product reference is required for planning.',
        );
      }
      const ownedMedia = resolvedRefs as OwnedProductMediaRecord[];

      const approvedProfile = await tx.findApprovedProfileById(campaign.approvedProfileId);
      const visualProfile = await tx.findVisualProfileById(campaign.approvedVisualProfileId);
      if (!approvedProfile || !visualProfile) {
        throw new DesignDomainError('NOT_FOUND', 'Approved product profile not found.');
      }
      const analysis = await tx.findAnalysisById(campaign.id, visualProfile.analysisId);

      const boundary = buildTrustedProductIntelligenceBoundary({
        approvedProfile,
        visualProfileId: visualProfile.id,
        confirmedAt: visualProfile.confirmedAt.toISOString(),
        approvedFacts: visualProfile.approvedFacts,
        analysisFacts: analysis?.facts ?? [],
        decisions: visualProfile.decisions as unknown as Parameters<
          typeof buildTrustedProductIntelligenceBoundary
        >[0]['decisions'],
        referenceMetadata: analysis?.privateReferences ?? [],
        intelligence: analysis?.intelligence ?? null,
      });

      const ownedRankableRefs = ownedMedia.map((m) => ({
        mediaId: m.id,
        sha256: m.sha256,
        sizeBytes: m.sizeBytes,
        width: m.width,
        height: m.height,
        mimeType: m.mediaType,
        isPrimary: m.id === campaign.primaryMediaId,
        ...(m.originalFilename ? { originalFilename: m.originalFilename } : {}),
      }));

      const context = buildAdaptivePlanningContext({
        campaignId: campaign.id,
        draftRevision: campaign.revision,
        boundary,
        settings: campaign.settings,
        ownedReferences: ownedRankableRefs,
      });

      const configSnapshot = buildAdaptivePlanConfigurationSnapshot({
        approvedProductProfileId: approvedProfile.id,
        approvedProfileVersion: visualProfile.profileVersionNo,
        approvedVisualProfileId: visualProfile.id,
        ownedReferences: ownedMedia.map((m) => ({ mediaId: m.id, sha256: m.sha256 })),
        settings: campaign.settings,
      });
      const compatibilityDigest = computeAdaptivePlanCompatibilityDigest(configSnapshot);

      const previousHistory = this.readAdaptivePlanHistory(campaign.settings);
      const nextHistory: PersistedAdaptiveCampaignPlanRecord[] = existingPlan
        ? [...previousHistory, existingPlan].slice(-5)
        : [...previousHistory];
      const nextPlanRevision = (existingPlan?.planRevision ?? 0) + 1;
      const now = this.now();
      const planId = randomUUID();

      const planningRecord: PersistedAdaptiveCampaignPlanRecord = {
        recordVersion: ADAPTIVE_PLAN_RECORD_VERSION,
        planId,
        planRevision: nextPlanRevision,
        status: 'PLANNING',
        planDigest: null,
        compatibilityDigest,
        trustedContextVersion: ADAPTIVE_PLANNING_CONTEXT_VERSION,
        trustedContextDigest: context.contextDigest,
        plannerPromptVersion: ADAPTIVE_CAMPAIGN_PLANNER_PROMPT_VERSION,
        compilerVersion: ADAPTIVE_COMPILER_VERSION,
        configurationSnapshot: configSnapshot,
        artDirection: null,
        imagePlans: [],
        referenceRankings: [],
        compiledPrompts: [],
        validationTrace: null,
        telemetry: {
          provider: null,
          model: null,
          promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
          promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
          outputSchemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
          compilerVersion: ADAPTIVE_COMPILER_VERSION,
          providerRequestId: null,
          httpStatus: null,
          finishReason: null,
          maxOutputTokens: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.maxOutputTokens,
          usage: null,
          inferenceLatencyMs: null,
          validationLatencyMs: null,
          compilationLatencyMs: null,
          failureClassification: null,
          simulated: this.aiSimulated,
        },
        errorCode: null,
        errorMessage: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        confirmedAt: null,
        confirmedBy: null,
      };

      const planningSettings: DesignSettings = {
        ...campaign.settings,
        adaptivePlan: planningRecord as unknown as Record<string, unknown>,
        adaptivePlanHistory: nextHistory as unknown as readonly Record<string, unknown>[],
      };

      const locked = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision: campaign.revision + 1,
        state: campaign.state,
        title: campaign.title,
        referenceIds: campaign.referenceIds,
        primaryMediaId: campaign.primaryMediaId,
        settings: planningSettings,
        approvedProfileId: campaign.approvedProfileId,
        approvedVisualProfileId: campaign.approvedVisualProfileId,
        identityDigest: campaign.identityDigest,
        updatedAt: now,
      });
      if (!locked) {
        throw new DesignDomainError('DESIGN_REVISION_CONFLICT', 'Draft revision changed concurrently.');
      }

      return {
        kind: 'proceed' as const,
        campaign: {
          ...campaign,
          revision: campaign.revision + 1,
          settings: planningSettings,
        },
        context,
        planningRecord,
        nextHistory,
        ownedRefs: ownedMedia.map((m) => ({ mediaId: m.id, sha256: m.sha256 })),
      };
    });

    if (admitted.kind === 'replay') {
      return admitted.view;
    }

    const persistOutcome = async (
      finalRecord: PersistedAdaptiveCampaignPlanRecord,
      recordIdempotency: boolean,
    ): Promise<DesignAdaptiveCampaignPlanView> =>
      this.store.transaction(async (tx) => {
        const current = await tx.lockOwnedCampaign(ownerUserId, campaignId);
        if (!current) {
          throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        }
        // Guard against stale planning responses overwriting newer concurrent configuration or superseded plans
        const currentPlan = this.readPersistedAdaptivePlan(current.settings);
        if (
          current.revision !== admitted.campaign.revision
          || currentPlan?.planId !== admitted.planningRecord.planId
        ) {
          throw new DesignDomainError(
            'DESIGN_REVISION_CONFLICT',
            'Campaign configuration changed while planning was in progress; reload and run planning again.',
          );
        }
        const updatedAt = this.now();
        const nextSettings: DesignSettings = {
          ...current.settings,
          adaptivePlan: finalRecord as unknown as Record<string, unknown>,
          adaptivePlanHistory: admitted.nextHistory as unknown as readonly Record<string, unknown>[],
        };
        const updated = await tx.updateCampaignDraft({
          campaignId: current.id,
          expectedRevision: current.revision,
          nextRevision: current.revision + 1,
          state: current.state,
          title: current.title,
          referenceIds: current.referenceIds,
          primaryMediaId: current.primaryMediaId,
          settings: nextSettings,
          approvedProfileId: current.approvedProfileId,
          approvedVisualProfileId: current.approvedVisualProfileId,
          identityDigest: current.identityDigest,
          updatedAt,
        });
        if (!updated) {
          throw new DesignDomainError('DESIGN_REVISION_CONFLICT', 'Draft revision changed concurrently.');
        }
        const view = this.toAdaptivePlanView(
          {
            ...current,
            revision: current.revision + 1,
            settings: nextSettings,
            updatedAt,
          },
          admitted.ownedRefs,
        );
        if (recordIdempotency) {
          await tx.recordIdempotencyKey({
            id: randomUUID(),
            ownerUserId,
            operation: 'ADAPTIVE_PLAN',
            targetId: campaignId,
            idempotencyKey,
            requestDigest,
            responseStatus: 200,
            responseBody: view,
            locationHeader: null,
            createdAt: updatedAt,
          });
        }
        return view;
      });

    // Phase 2: Invoke managed Campaign Planner (1 call, ZERO GPU/worker submission)
    let rawProviderOutput: unknown;
    let baseTelemetry: Omit<AdaptivePlanTelemetry, 'validationLatencyMs' | 'compilationLatencyMs'>;
    try {
      if (this.ai?.planAdaptiveCampaign) {
        const res = await this.ai.planAdaptiveCampaign({
          projectId: admitted.campaign.projectId,
          campaignId: admitted.campaign.id,
          context: admitted.context,
        });
        rawProviderOutput = res.rawOutput;
        baseTelemetry = res.telemetry;
      } else {
        const start = Date.now();
        rawProviderOutput = generateDeterministicBaselineAdaptivePlan(admitted.context);
        baseTelemetry = {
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
        };
      }
    } catch (error) {
      const capErr = error instanceof DesignCapabilityError ? error : null;
      const meta = capErr?.providerMeta;
      const failureClassification =
        meta?.failureClassification
        ?? (capErr?.throttleKind === 'local_budget'
          ? 'local_budget'
          : capErr?.category === 'RATE_LIMIT'
            ? 'provider_http_429'
            : capErr?.category === 'UNAVAILABLE' || capErr?.category === 'TIMEOUT'
              ? 'upstream_unavailable'
              : 'invalid_structured_contract');
      const errorCode =
        capErr?.throttleKind === 'local_budget'
          ? 'DESIGN_BUDGET_EXHAUSTED'
          : capErr?.category === 'RATE_LIMIT' || capErr?.category === 'UNAVAILABLE' || capErr?.category === 'TIMEOUT'
            ? 'DESIGN_WORKER_UNAVAILABLE'
            : 'DESIGN_CAPABILITY_INVALID_OUTPUT';
      const errorMessage =
        error instanceof Error ? error.message.slice(0, 480) : 'Adaptive campaign planner provider failure.';
      const failedRecord: PersistedAdaptiveCampaignPlanRecord = {
        ...admitted.planningRecord,
        status: 'PLAN_FAILED',
        telemetry: {
          ...admitted.planningRecord.telemetry,
          provider: meta?.provider ?? admitted.planningRecord.telemetry.provider,
          model: meta?.model ?? admitted.planningRecord.telemetry.model,
          providerRequestId: meta?.providerRequestId ?? null,
          httpStatus: meta?.httpStatus ?? null,
          finishReason: meta?.finishReason ?? null,
          maxOutputTokens: meta?.maxOutputTokens ?? ADAPTIVE_CAMPAIGN_PLANNER_METADATA.maxOutputTokens,
          usage: meta?.usage ?? null,
          failureClassification,
          simulated: false,
        },
        errorCode,
        errorMessage,
        updatedAt: this.now().toISOString(),
      };
      await persistOutcome(failedRecord, false);
      throw new DesignDomainError(errorCode, errorMessage, capErr?.retryable ?? false, {
        planId: failedRecord.planId,
        status: 'PLAN_FAILED',
        failureClassification,
      });
    }

    // Phase 3: Deterministic Schema + Semantic Validation
    const valStart = Date.now();
    const validated = normalizeAndValidateAdaptivePlanOutput(rawProviderOutput, admitted.context);
    const validationLatencyMs = Math.max(0, Date.now() - valStart);

    if (!validated.output || !validated.trace.valid) {
      const failureClassification =
        validated.trace.schemaErrors.length > 0
          ? 'invalid_structured_contract'
          : 'semantic_validation_failed';
      const combinedErrors = [
        ...validated.trace.schemaErrors,
        ...validated.trace.semanticErrors,
      ].join('; ');
      const failedRecord: PersistedAdaptiveCampaignPlanRecord = {
        ...admitted.planningRecord,
        status: 'PLAN_FAILED',
        rawProviderOutput,
        validationTrace: validated.trace,
        telemetry: {
          ...baseTelemetry,
          validationLatencyMs,
          compilationLatencyMs: null,
          failureClassification,
        },
        errorCode: 'DESIGN_CAPABILITY_INVALID_OUTPUT',
        errorMessage: combinedErrors.slice(0, 480) || 'Adaptive plan failed semantic validation.',
        updatedAt: this.now().toISOString(),
      };
      await persistOutcome(failedRecord, false);
      throw new DesignDomainError(
        'DESIGN_CAPABILITY_INVALID_OUTPUT',
        failedRecord.errorMessage ?? 'Adaptive plan failed semantic validation.',
        false,
        {
          planId: failedRecord.planId,
          status: 'PLAN_FAILED',
          failureClassification,
        },
      );
    }

    // Phase 4: Evidence-Aware Reference Ranking & Deterministic Per-Image Prompt Compilation
    const compStart = Date.now();
    const referenceRankings = [];
    const compiledPrompts: CompiledAdaptiveImagePrompt[] = [];
    try {
      for (const imagePlan of validated.output.images) {
        const ranking = rankAdaptivePlanReferences({
          imagePlan,
          context: admitted.context,
        });
        referenceRankings.push(ranking);
        const compiled = compileAdaptiveImagePrompt({
          context: admitted.context,
          artDirection: validated.output.artDirection,
          imagePlan,
          referenceBindings: ranking.bindings,
          presentation: validated.output.presentationsByImageId?.[imagePlan.id],
          productIntelligenceEn: validated.output.productIntelligenceEn,
        });
        compiledPrompts.push(compiled);
      }
    } catch (error) {
      const compilationLatencyMs = Math.max(0, Date.now() - compStart);
      const errMessage =
        error instanceof Error ? error.message.slice(0, 480) : 'Adaptive prompt compilation failed.';
      const failedRecord: PersistedAdaptiveCampaignPlanRecord = {
        ...admitted.planningRecord,
        status: 'PLAN_FAILED',
        artDirection: validated.output.artDirection,
        imagePlans: validated.output.images,
        validationTrace: validated.trace,
        telemetry: {
          ...baseTelemetry,
          validationLatencyMs,
          compilationLatencyMs,
          failureClassification: 'compilation_failed',
        },
        errorCode: 'VALIDATION_ERROR',
        errorMessage: errMessage,
        updatedAt: this.now().toISOString(),
      };
      await persistOutcome(failedRecord, false);
      throw new DesignDomainError('VALIDATION_ERROR', errMessage, false, {
        planId: failedRecord.planId,
        status: 'PLAN_FAILED',
        failureClassification: 'compilation_failed',
      });
    }
    const compilationLatencyMs = Math.max(0, Date.now() - compStart);

    // Phase 5: Persist Validated & Compiled Plan in PLAN_REVIEW (Zero GPU execution!)
    const compiledPlanDigest = canonicalDigest({
      trustedContextDigest: admitted.context.contextDigest,
      compatibilityDigest: admitted.planningRecord.compatibilityDigest,
      artDirection: validated.output.artDirection,
      imagePlans: validated.output.images,
      compiledPrompts: compiledPrompts.map((p) => ({
        imageId: p.imageId,
        textDigest: p.textDigest,
        bindings: p.referenceBindings.map((b) => ({
          slot: b.slot,
          mediaId: b.mediaId,
          sha256: b.sha256,
        })),
      })),
    });

    const readyRecord: PersistedAdaptiveCampaignPlanRecord = {
      ...admitted.planningRecord,
      status: 'PLAN_REVIEW',
      planDigest: compiledPlanDigest,
      rawProviderOutput,
      artDirection: validated.output.artDirection,
      imagePlans: validated.output.images,
      referenceRankings,
      compiledPrompts,
      validationTrace: validated.trace,
      telemetry: {
        ...baseTelemetry,
        validationLatencyMs,
        compilationLatencyMs,
        failureClassification: null,
      },
      errorCode: null,
      errorMessage: null,
      updatedAt: this.now().toISOString(),
    };

    return persistOutcome(readyRecord, true);
  }

  async confirmDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ConfirmDesignAdaptivePlanInput,
  ): Promise<DesignAdaptiveCampaignPlanView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest(input);
    const existing = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existing) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existing.projectId);
    const mediaById = new Map(readyMedia.map((m) => [m.id, m]));

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAdaptiveCampaignPlanView>(
        tx,
        ownerUserId,
        'ADAPTIVE_PLAN_CONFIRM',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'Cannot confirm campaign plan while an analysis or generation job is active.',
        );
      }

      const record = this.readPersistedAdaptivePlan(campaign.settings);
      if (!record || record.planId !== input.planId) {
        throw new DesignDomainError('NOT_FOUND', 'Adaptive campaign plan not found.');
      }
      if (record.status !== 'PLAN_REVIEW' && record.status !== 'PLAN_CONFIRMED') {
        throw new DesignDomainError(
          'VALIDATION_ERROR',
          `Cannot confirm an adaptive campaign plan in status "${record.status}".`,
        );
      }
      if (!record.planDigest || record.planDigest !== input.expectedPlanDigest) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Campaign plan digest changed; reload and review the latest plan before confirming.',
        );
      }

      const ownedRefs = campaign.referenceIds
        .map((id) => mediaById.get(id))
        .filter((m): m is OwnedProductMediaRecord => Boolean(m))
        .map((m) => ({ mediaId: m.id, sha256: m.sha256 }));

      const compat = evaluateAdaptivePlanCompatibility(record, {
        approvedProfileId: campaign.approvedProfileId,
        approvedVisualProfileId: campaign.approvedVisualProfileId,
        ownedReferences: ownedRefs,
        settings: campaign.settings,
      });
      if (compat.status !== 'CURRENT') {
        throw new DesignDomainError(
          'DESIGN_ANALYSIS_STALE',
          'Campaign plan is stale because product profile, references, or Step 2 settings changed. Re-run planning before confirming.',
          false,
          { staleReasons: compat.staleReasons },
        );
      }

      const now = this.now();
      const confirmedRecord: PersistedAdaptiveCampaignPlanRecord = {
        ...record,
        status: 'PLAN_CONFIRMED',
        confirmedAt: record.confirmedAt ?? now.toISOString(),
        confirmedBy: record.confirmedBy ?? ownerUserId,
        updatedAt: now.toISOString(),
      };
      const nextSettings: DesignSettings = {
        ...campaign.settings,
        adaptivePlan: confirmedRecord as unknown as Record<string, unknown>,
      };

      const nextRevision = campaign.revision + 1;
      const updated = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision,
        state: campaign.state,
        title: campaign.title,
        referenceIds: campaign.referenceIds,
        primaryMediaId: campaign.primaryMediaId,
        settings: nextSettings,
        approvedProfileId: campaign.approvedProfileId,
        approvedVisualProfileId: campaign.approvedVisualProfileId,
        identityDigest: campaign.identityDigest,
        updatedAt: now,
      });
      if (!updated) {
        throw new DesignDomainError('DESIGN_REVISION_CONFLICT', 'Draft revision changed concurrently.');
      }

      const view = this.toAdaptivePlanView(
        {
          ...campaign,
          revision: nextRevision,
          settings: nextSettings,
          updatedAt: now,
        },
        ownedRefs,
      );

      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'ADAPTIVE_PLAN_CONFIRM',
        targetId: campaignId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: view,
        locationHeader: null,
        createdAt: now,
      });

      return view;
    });
  }

  async readDesignProductIntelligence(
    ownerUserId: string,
    campaignId: string,
    analysisId: string,
  ): Promise<DesignProductIntelligenceView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const analysis = await this.store.findAnalysisById(campaign.id, analysisId);
    if (!analysis) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const v2 = analysis.intelligence;
    if (!v2 || v2.schemaVersion !== PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION) {
      return {
        schemaVersion: PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
        campaignId: campaign.id,
        analysisId: analysis.id,
        productIdentity: null,
        visualDna: null,
        fidelityConstraints: null,
        photographyIntelligence: null,
      };
    }
    return {
      schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
      campaignId: campaign.id,
      analysisId: analysis.id,
      productIdentity: v2.productIdentity,
      visualDna: v2.visualDna,
      fidelityConstraints: v2.fidelityConstraints,
      photographyIntelligence: v2.photographyIntelligence,
    };
  }

  async readDesignConfirmedProductIntelligence(
    ownerUserId: string,
    campaignId: string,
    visualProfileId: string,
  ): Promise<DesignProductIntelligenceView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const visualProfile = await this.store.findVisualProfileById(visualProfileId);
    if (!visualProfile || visualProfile.campaignId !== campaign.id) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const analysis = await this.store.findAnalysisById(campaign.id, visualProfile.analysisId);
    if (!analysis) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const v2 = analysis.intelligence;
    if (!v2 || v2.schemaVersion !== PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION) {
      return {
        schemaVersion: PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
        campaignId: campaign.id,
        analysisId: analysis.id,
        productIdentity: null,
        visualDna: null,
        fidelityConstraints: null,
        photographyIntelligence: null,
      };
    }
    return {
      schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
      campaignId: campaign.id,
      analysisId: analysis.id,
      productIdentity: v2.productIdentity,
      visualDna: v2.visualDna,
      fidelityConstraints: v2.fidelityConstraints,
      photographyIntelligence: v2.photographyIntelligence,
    };
  }

  async updateDesignDraft(
    ownerUserId: string,
    campaignId: string,
    input: PatchDesignDraftInput,
  ): Promise<DesignDraftView> {
    if (input.title !== undefined && input.title.trim().length === 0) {
      throw new DesignDomainError('VALIDATION_ERROR', 'Campaign title must not be blank.');
    }

    const existing = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existing) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existing.projectId);
    const mediaById = new Map(readyMedia.map((item) => [item.id, item]));

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }

      const product = await tx.findOwnedProduct(ownerUserId, campaign.projectId);
      if (!product) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const nextTitle = input.title !== undefined ? input.title.trim() : campaign.title;
      const nextReferenceIds =
        input.referenceIds !== undefined ? [...input.referenceIds] : [...campaign.referenceIds];
      const nextPrimaryMediaId =
        input.referenceIds !== undefined ? (input.primaryMediaId ?? null) : campaign.primaryMediaId;

      if (input.referenceIds !== undefined) {
        if (nextReferenceIds.length === 0 && nextPrimaryMediaId !== null) {
          throw new DesignDomainError(
            'VALIDATION_ERROR',
            'primaryMediaId must be null when referenceIds is empty.',
          );
        }
        if (nextReferenceIds.length > 0 && (!nextPrimaryMediaId || !nextReferenceIds.includes(nextPrimaryMediaId))) {
          throw new DesignDomainError(
            'VALIDATION_ERROR',
            'primaryMediaId must be one of the selected referenceIds.',
          );
        }
        for (const mediaId of nextReferenceIds) {
          if (!mediaById.has(mediaId)) {
            throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
          }
        }
      }

      const resolvedRefs: { readonly mediaId: string; readonly sha256: string }[] = [];
      for (const mediaId of nextReferenceIds) {
        const found = mediaById.get(mediaId);
        if (!found) {
          throw new DesignDomainError('DESIGN_REFERENCE_REQUIRED', 'Selected reference is unavailable.');
        }
        resolvedRefs.push({ mediaId: found.id, sha256: found.sha256 });
      }

      const rawNextSettings = input.settings ?? campaign.settings;
      const nextIdentityDigest = identityDigest({
        product,
        primaryMediaId: nextPrimaryMediaId,
        references: resolvedRefs,
        locale: rawNextSettings.locale,
      });

      const identityChanged =
        input.referenceIds !== undefined
        && (nextPrimaryMediaId !== campaign.primaryMediaId
          || nextReferenceIds.length !== campaign.referenceIds.length
          || nextReferenceIds.some((id, index) => id !== campaign.referenceIds[index])
          || nextIdentityDigest !== campaign.identityDigest);

      const nextState = identityChanged ? 'DRAFT' : campaign.state;
      const nextApprovedProfileId = identityChanged ? null : campaign.approvedProfileId;
      const nextApprovedVisualProfileId = identityChanged ? null : campaign.approvedVisualProfileId;

      const mergedIncomingSettings: DesignSettings | undefined = input.settings
        ? {
            ...(campaign.settings.configurationVersion
              ? {
                  configurationVersion: campaign.settings.configurationVersion,
                  imageCount: campaign.settings.imageCount,
                  aspectRatio: campaign.settings.aspectRatio,
                  humanPresence: campaign.settings.humanPresence,
                  creativeBrief: campaign.settings.creativeBrief,
                  approvedProductProfileId: campaign.settings.approvedProductProfileId,
                  configuredAt: campaign.settings.configuredAt,
                  ...(campaign.settings.adaptivePlan !== undefined
                    ? { adaptivePlan: campaign.settings.adaptivePlan }
                    : {}),
                  ...(campaign.settings.adaptivePlanHistory !== undefined
                    ? { adaptivePlanHistory: campaign.settings.adaptivePlanHistory }
                    : {}),
                }
              : {}),
            ...input.settings,
          }
        : undefined;

      const nextSettings = mergedIncomingSettings
        ? validateAndNormalizeDesignSettings(mergedIncomingSettings, {
            campaignState: nextState,
            approvedProfileId: nextApprovedProfileId,
            referenceCount: resolvedRefs.length,
          })
        : campaign.settings;

      if (input.settings?.configurationVersion === 'adaptive-studio.v1') {
        const activeJobs = await tx.findActiveJobs(campaign.id);
        if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
          throw new DesignDomainError(
            'DESIGN_JOB_ACTIVE',
            'Cannot update adaptive campaign configuration while analysis or generation is active.',
          );
        }
      }
      const nextRevision = campaign.revision + 1;
      const updatedAt = this.now();

      const updated = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision,
        state: nextState,
        title: nextTitle,
        referenceIds: nextReferenceIds,
        primaryMediaId: nextPrimaryMediaId,
        settings: nextSettings,
        approvedProfileId: nextApprovedProfileId,
        approvedVisualProfileId: nextApprovedVisualProfileId,
        identityDigest: nextIdentityDigest,
        updatedAt,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision changed concurrently.',
        );
      }

      const visualProfile = nextApprovedVisualProfileId
        ? await tx.findVisualProfileById(nextApprovedVisualProfileId)
        : undefined;

      return toDraftView(
        {
          ...campaign,
          revision: nextRevision,
          state: nextState,
          title: nextTitle,
          referenceIds: nextReferenceIds,
          primaryMediaId: nextPrimaryMediaId,
          settings: nextSettings,
          approvedProfileId: nextApprovedProfileId,
          approvedVisualProfileId: nextApprovedVisualProfileId,
          identityDigest: nextIdentityDigest,
          updatedAt,
        },
        visualProfile,
      );
    });
  }

  async analyzeDesignProduct(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: { readonly expectedRevision: number },
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ expectedRevision: input.expectedRevision });

    const preflight = await this.store.transaction(async (tx) => {
      const campaign = await tx.findOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'ANALYZE',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return { kind: 'replay' as const, accepted: replay };

      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }
      if (campaign.referenceIds.length < 1) {
        throw new DesignDomainError(
          'DESIGN_REFERENCE_REQUIRED',
          'Select at least one product reference before analyzing.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'ANALYSIS')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active analysis job already exists for this campaign.',
        );
      }

      return { kind: 'proceed' as const, campaign };
    });

    if (preflight.kind === 'replay') {
      return preflight.accepted;
    }

    const prepared = await this.prepareReferenceDerivatives(
      ownerUserId,
      preflight.campaign.projectId,
      preflight.campaign.referenceIds,
      preflight.campaign.primaryMediaId,
    );

    try {
      return await this.store.transaction(async (tx) => {
        const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
        if (!campaign) {
          throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        }

        const replay = await checkIdempotencyReplay<DesignAcceptedView>(
          tx,
          ownerUserId,
          'ANALYZE',
          campaignId,
          idempotencyKey,
          requestDigest,
        );
        if (replay) {
          await this.cleanupPreparedBlobs(prepared);
          return replay;
        }

        if (input.expectedRevision !== campaign.revision) {
          throw new DesignDomainError(
            'DESIGN_REVISION_CONFLICT',
            'Draft revision does not match the current revision.',
          );
        }
        if (campaign.referenceIds.length < 1) {
          throw new DesignDomainError(
            'DESIGN_REFERENCE_REQUIRED',
            'Select at least one product reference before analyzing.',
          );
        }
        if (
          prepared.length !== campaign.referenceIds.length
          || prepared.some((item, idx) => item.media.id !== campaign.referenceIds[idx])
        ) {
          throw new DesignDomainError(
            'DESIGN_REVISION_CONFLICT',
            'Selected references changed during analysis admission.',
          );
        }

        const activeJobs = await tx.findActiveJobs(campaign.id);
        if (activeJobs.some((job) => job.operation === 'ANALYSIS')) {
          throw new DesignDomainError(
            'DESIGN_JOB_ACTIVE',
            'An active analysis job already exists for this campaign.',
          );
        }

        const now = this.now();
        const jobId = randomUUID();
        const job: StoredJobRecord = {
          id: jobId,
          campaignId: campaign.id,
          generationId: null,
          slotId: null,
          operation: 'ANALYSIS',
          state: 'QUEUED',
          stage: null,
          attempt: 0,
          maxAttempts: 3,
          revision: 1,
          simulated: this.aiSimulated,
          leaseToken: null,
          leaseExpiresAt: null,
          nextRunAt: null,
          resultAnalysisId: null,
          resultVersionId: null,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          requestId: null,
          createdAt: now,
          updatedAt: now,
          startedAt: null,
          completedAt: null,
        };
        const inserted = await tx.insertJob(job);

        await this.persistPinnedDerivatives(
          tx,
          'ANALYSIS',
          jobId,
          campaign.projectId,
          ownerUserId,
          prepared,
          now,
        );

        const accepted: DesignAcceptedView = {
          campaignId: campaign.id,
          jobId,
          generationId: null,
          statusUrl: acceptedUrl(jobId),
          simulated: inserted?.simulated ?? job.simulated,
        };
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'ANALYZE',
          targetId: campaignId,
          idempotencyKey,
          requestDigest,
          responseStatus: 202,
          responseBody: accepted,
          locationHeader: accepted.statusUrl,
          createdAt: now,
        });
        return accepted;
      });
    } catch (error) {
      await this.cleanupPreparedBlobs(prepared);
      throw error;
    }
  }

  async confirmDesignProduct(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ConfirmDesignProductInput,
  ): Promise<DesignConfirmedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest(input);
    const existing = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existing) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existing.projectId);

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignConfirmedView>(
        tx,
        ownerUserId,
        'CONFIRM',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      const analysis = await tx.findAnalysisById(campaign.id, input.analysisId);
      if (!analysis) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const baseProduct = await tx.findOwnedProduct(ownerUserId, campaign.projectId);
      if (!baseProduct) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const liveIdentity = computeLiveIdentity(campaign, baseProduct, readyMedia);
      const resolved = validateAndResolveConfirmation({
        expectedRevision: input.expectedRevision,
        currentDraftRevision: campaign.revision,
        currentIdentityDigest: liveIdentity.digest,
        analysis,
        analysisId: input.analysisId,
        baseProduct,
        decisions: input.decisions,
      });

      const confirmedAt = this.now();
      const profileId = randomUUID();
      const visualProfileId = randomUUID();
      const intelligenceConsistency = analysis.intelligence
        ? evaluateDerivedIntelligenceConsistency(analysis.intelligence, analysis.facts, input.decisions)
        : null;

      const { profileVersionNo } = await tx.createApprovedProfileAndVisualProfile({
        productId: campaign.productId,
        profileId,
        canonicalFacts: resolved.canonicalFacts,
        provenance: {
          provider: analysis.invocationEvidence.provider,
          modelVersion: analysis.invocationEvidence.modelRevision,
          promptVersion: analysis.invocationEvidence.templateVersion,
          configurationVersion: analysis.invocationEvidence.configurationVersion,
          inputDigest: analysis.invocationEvidence.inputDigest,
          simulated: analysis.invocationEvidence.simulated,
          createdAt: confirmedAt.toISOString(),
        },
        productIntelligenceTrace: {
          schemaVersion: analysis.intelligence
            ? PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION
            : PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
          analysisId: analysis.id,
          intelligence: analysis.intelligence ?? null,
          consistency: intelligenceConsistency,
        },
        visualProfileId,
        campaignId: campaign.id,
        analysisId: analysis.id,
        decisions: resolved.resolvedDecisions,
        visualFacts: resolved.visualFacts,
        approvedFacts: resolved.approvedFacts,
        confirmedBy: ownerUserId,
        confirmedAt,
      });

      const nextRevision = campaign.revision + 1;
      const updated = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision,
        state: 'READY',
        title: campaign.title,
        referenceIds: campaign.referenceIds,
        primaryMediaId: campaign.primaryMediaId,
        settings: campaign.settings,
        approvedProfileId: profileId,
        approvedVisualProfileId: visualProfileId,
        identityDigest: liveIdentity.digest,
        updatedAt: confirmedAt,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision changed concurrently.',
        );
      }

      const confirmedView: DesignConfirmedView = {
        profile: {
          id: profileId,
          version: profileVersionNo,
          visualProfileId,
          confirmedAt: confirmedAt.toISOString(),
        },
        draftRevision: nextRevision,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CONFIRM',
        targetId: campaignId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: confirmedView,
        locationHeader: null,
        createdAt: confirmedAt,
      });

      return confirmedView;
    });
  }

  async reviseDesignProductProfile(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ReviseDesignProductProfileInput,
  ): Promise<DesignProfileRevisionResultView> {
    assertValidIdempotencyKey(idempotencyKey);
    if (input.confirm !== true) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        'Explicit user confirmation (confirm: true) is required to revise an approved ProductProfile.',
      );
    }

    const requestDigest = canonicalDigest(input);
    const existing = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existing) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignProfileRevisionResultView>(
        tx,
        ownerUserId,
        'PROFILE_REVISION',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (input.expectedRevision !== campaign.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision does not match the current revision.',
        );
      }

      if (
        campaign.state !== 'READY'
        || !campaign.approvedProfileId
        || !campaign.approvedVisualProfileId
      ) {
        throw new DesignDomainError(
          'DESIGN_CONFIRMATION_INCOMPLETE',
          'Confirm product analysis before revising the approved product profile.',
        );
      }

      if (input.baseProfileId !== campaign.approvedProfileId) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Approved ProductProfile changed concurrently; reload before editing.',
        );
      }

      const approvedProfile = await tx.findApprovedProfileById(campaign.approvedProfileId);
      const visualProfile = await tx.findVisualProfileById(campaign.approvedVisualProfileId);
      if (!approvedProfile || !visualProfile) {
        throw new DesignDomainError('NOT_FOUND', 'Approved product profile not found.');
      }

      if (input.baseProfileVersion !== visualProfile.profileVersionNo) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Approved ProductProfile version changed concurrently; reload before editing.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'Cannot revise the approved ProductProfile while analysis or campaign generation is active.',
        );
      }

      const evaluation = evaluateProductProfileRevision({
        baseFacts: approvedProfile.facts,
        changes: input.changes,
      });

      const currentProfileRef = {
        id: campaign.approvedProfileId,
        version: visualProfile.profileVersionNo,
        visualProfileId: visualProfile.id,
        confirmedAt: visualProfile.confirmedAt.toISOString(),
      };
      const now = this.now();

      const toApprovedFactsView = (
        facts: Pick<
          DesignApprovedProfile['facts'],
          'name' | 'brand' | 'category' | 'summary' | 'productType' | 'benefits'
        >,
      ) => ({
        name: facts.name,
        brand: facts.brand,
        category: facts.category,
        summary: facts.summary,
        productType: facts.productType ?? null,
        benefits: [...facts.benefits],
      });

      if (evaluation.classification === 'NO_CHANGE') {
        const result: DesignProfileRevisionResultView = {
          outcome: 'NO_CHANGE',
          classification: 'NO_CHANGE',
          reanalyzeRequired: false,
          changedFields: [],
          reason: null,
          profile: currentProfileRef,
          draftRevision: campaign.revision,
          approvedFacts: toApprovedFactsView(approvedProfile.facts),
        };
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'PROFILE_REVISION',
          targetId: campaignId,
          idempotencyKey,
          requestDigest,
          responseStatus: 200,
          responseBody: result,
          locationHeader: null,
          createdAt: now,
        });
        return result;
      }

      if (evaluation.reanalyzeRequired) {
        const result: DesignProfileRevisionResultView = {
          outcome: 'REANALYSIS_REQUIRED',
          classification: 'MATERIAL_IDENTITY_CHANGE',
          reanalyzeRequired: true,
          changedFields: [...evaluation.changedFields],
          reason: evaluation.reason,
          profile: currentProfileRef,
          draftRevision: campaign.revision,
          approvedFacts: toApprovedFactsView(approvedProfile.facts),
        };
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'PROFILE_REVISION',
          targetId: campaignId,
          idempotencyKey,
          requestDigest,
          responseStatus: 200,
          responseBody: result,
          locationHeader: null,
          createdAt: now,
        });
        return result;
      }

      const changedSet = new Set<string>(evaluation.changedFields);
      const nextVisualApprovedFacts = visualProfile.approvedFacts.filter((item) => {
        if (item.field === 'benefits' && changedSet.has('benefits')) {
          return evaluation.nextFacts.benefits.includes(item.value);
        }
        return !changedSet.has(item.field);
      });
      if (changedSet.has('name')) {
        nextVisualApprovedFacts.push({ factId: `rev_name_${now.getTime()}`, field: 'name', value: evaluation.nextFacts.name });
      }
      if (changedSet.has('brand')) {
        nextVisualApprovedFacts.push({ factId: `rev_brand_${now.getTime()}`, field: 'brand', value: evaluation.nextFacts.brand });
      }
      if (changedSet.has('summary')) {
        nextVisualApprovedFacts.push({ factId: `rev_summary_${now.getTime()}`, field: 'summary', value: evaluation.nextFacts.summary });
      }
      if (changedSet.has('productType') && evaluation.nextFacts.productType) {
        nextVisualApprovedFacts.push({
          factId: `rev_productType_${now.getTime()}`,
          field: 'productType',
          value: evaluation.nextFacts.productType,
        });
      }
      if (changedSet.has('benefits')) {
        const existingBenefitVals = new Set(
          nextVisualApprovedFacts.filter((item) => item.field === 'benefits').map((item) => item.value),
        );
        evaluation.nextFacts.benefits.forEach((benefit, idx) => {
          if (!existingBenefitVals.has(benefit)) {
            nextVisualApprovedFacts.push({
              factId: `rev_benefit_${now.getTime()}_${idx}`,
              field: 'benefits',
              value: benefit,
            });
          }
        });
      }

      const analysis = await tx.findAnalysisById(campaign.id, visualProfile.analysisId);
      const nextProfileId = randomUUID();
      const nextVisualProfileId = randomUUID();
      const { profileVersionNo } = await tx.createApprovedProfileAndVisualProfile({
        productId: campaign.productId,
        profileId: nextProfileId,
        canonicalFacts: evaluation.nextFacts,
        provenance: {
          provider: analysis?.invocationEvidence.provider ?? 'user-revision',
          modelVersion: analysis?.invocationEvidence.modelRevision ?? 'user-revision-v1',
          promptVersion: analysis?.invocationEvidence.templateVersion ?? 'user-revision-v1',
          configurationVersion: analysis?.invocationEvidence.configurationVersion ?? 'user-revision-v1',
          inputDigest: analysis?.invocationEvidence.inputDigest ?? canonicalDigest({
            baseProfileId: approvedProfile.id,
            changes: input.changes,
          }),
          simulated: analysis?.invocationEvidence.simulated ?? false,
          createdAt: now.toISOString(),
        },
        visualProfileId: nextVisualProfileId,
        campaignId: campaign.id,
        analysisId: visualProfile.analysisId,
        decisions: visualProfile.decisions,
        visualFacts: visualProfile.visualFacts,
        approvedFacts: nextVisualApprovedFacts,
        confirmedBy: ownerUserId,
        confirmedAt: now,
      });

      const nextRevision = campaign.revision + 1;
      const shouldSyncTitle =
        campaign.title === 'Design Campaign'
        || campaign.title === approvedProfile.facts.name.trim().slice(0, 120);
      const nextTitle = shouldSyncTitle && evaluation.nextFacts.name.trim().length > 0
        ? evaluation.nextFacts.name.trim().slice(0, 120)
        : campaign.title;

      const updated = await tx.updateCampaignDraft({
        campaignId: campaign.id,
        expectedRevision: campaign.revision,
        nextRevision,
        state: 'READY',
        title: nextTitle,
        referenceIds: campaign.referenceIds,
        primaryMediaId: campaign.primaryMediaId,
        settings: campaign.settings,
        approvedProfileId: nextProfileId,
        approvedVisualProfileId: nextVisualProfileId,
        identityDigest: campaign.identityDigest,
        updatedAt: now,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Draft revision changed concurrently.',
        );
      }

      const result: DesignProfileRevisionResultView = {
        outcome: 'REVISED',
        classification: evaluation.classification,
        reanalyzeRequired: false,
        changedFields: [...evaluation.changedFields],
        reason: null,
        profile: {
          id: nextProfileId,
          version: profileVersionNo,
          visualProfileId: nextVisualProfileId,
          confirmedAt: now.toISOString(),
        },
        draftRevision: nextRevision,
        approvedFacts: toApprovedFactsView(evaluation.nextFacts),
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'PROFILE_REVISION',
        targetId: campaignId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: result,
        locationHeader: null,
        createdAt: now,
      });
      return result;
    });
  }

  private async resolveAdmissionWorkerProfile(): Promise<AdaptiveWorkerCapabilityLimits> {
    if (!this.workerPolicy.available) {
      throw new DesignDomainError(
        'DESIGN_WORKER_UNAVAILABLE',
        'Image generation worker is currently unavailable.',
        true,
      );
    }
    if (!this.worker) {
      return {
        id: this.workerSimulated ? 'mock_flux_profile_1' : 'flux3-klein-int8-convrot-s2-4',
        workflowDigest: '0'.repeat(64),
        modelDigest: '0'.repeat(64),
        runtimeRevision: this.workerSimulated ? 'mock_flux_runtime_1' : 'comfy-runtime',
        maxReferences: VERIFIED_FLUX_WORKER_LIMITS.maxReferences,
        maxConcurrency: 1,
        maxPromptBytes: VERIFIED_FLUX_WORKER_LIMITS.maxPromptBytes,
        maxReferenceBytes: VERIFIED_FLUX_WORKER_LIMITS.maxReferenceBytes,
        maxTotalReferenceBytes: VERIFIED_FLUX_WORKER_LIMITS.maxTotalReferenceBytes,
        maxOutputBytes: MAX_DESIGN_ARTIFACT_BYTES,
        sizes: [{ width: VERIFIED_FLUX_WORKER_LIMITS.width, height: VERIFIED_FLUX_WORKER_LIMITS.height }],
      };
    }
    let health: Awaited<ReturnType<DesignWorkerPort['getHealth']>>;
    let capabilities: Awaited<ReturnType<DesignWorkerPort['getCapabilities']>>;
    try {
      [health, capabilities] = await Promise.all([
        this.worker.getHealth(),
        this.worker.getCapabilities(),
      ]);
    } catch {
      throw new DesignDomainError(
        'DESIGN_WORKER_UNAVAILABLE',
        'Image generation worker is currently unavailable.',
        true,
      );
    }
    if (!health.ready || !capabilities.ready || capabilities.profiles.length === 0) {
      throw new DesignDomainError(
        'DESIGN_WORKER_UNAVAILABLE',
        'Image generation worker is not ready.',
        true,
      );
    }
    return (
      capabilities.profiles.find((p) =>
        p.sizes.some(
          (s) => s.width === VERIFIED_FLUX_WORKER_LIMITS.width && s.height === VERIFIED_FLUX_WORKER_LIMITS.height,
        ),
      ) ?? capabilities.profiles[0]!
    );
  }

  private async validateAdaptiveGenerationPreconditions(
    tx: DesignGenerationTransaction,
    ownerUserId: string,
    campaign: StoredCampaignRecord,
    input: GenerateDesignAdaptiveCampaignInput,
    readyMedia: readonly OwnedProductMediaRecord[],
    workerProfile: AdaptiveWorkerCapabilityLimits,
  ): Promise<{
    readonly confirmedPlan: PersistedAdaptiveCampaignPlanRecord;
    readonly approvedProfile: DesignApprovedProfile;
    readonly visualProfile: StoredVisualProfileRecord;
    readonly ownedReferencesById: Map<string, { readonly mediaId: string; readonly sha256: string; readonly sizeBytes: number }>;
    readonly requiredMediaIds: readonly string[];
    readonly eligibilityDigest: string;
  }> {
    if (input.expectedRevision !== campaign.revision) {
      throw new DesignDomainError(
        'DESIGN_REVISION_CONFLICT',
        'Draft revision does not match the current revision.',
      );
    }
    if (
      campaign.state !== 'READY'
      || !campaign.approvedProfileId
      || !campaign.approvedVisualProfileId
    ) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Approve the Product Profile in Step 1 before generating images.',
      );
    }
    if (campaign.settings.configurationVersion !== ADAPTIVE_CONFIGURATION_VERSION) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        'Campaign does not have an active adaptive Step 2 configuration.',
      );
    }

    const plan = this.readPersistedAdaptivePlan(campaign.settings);
    if (!plan || plan.status !== 'PLAN_CONFIRMED' || !plan.planDigest) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Confirm the adaptive campaign plan in Step 2 before generating images.',
      );
    }

    if (
      input.planId !== plan.planId
      || input.expectedPlanRevision !== plan.planRevision
      || input.expectedPlanDigest !== plan.planDigest
    ) {
      throw new DesignDomainError(
        'DESIGN_REVISION_CONFLICT',
        'Requested campaign plan identity, revision, or digest does not match the confirmed plan.',
        false,
        {
          expectedPlanId: plan.planId,
          expectedPlanRevision: plan.planRevision,
        },
      );
    }

    const mediaById = new Map(readyMedia.map((m) => [m.id, m]));
    const ownedRefsForCompat = campaign.referenceIds
      .map((id) => mediaById.get(id))
      .filter((m): m is OwnedProductMediaRecord => Boolean(m))
      .map((m) => ({ mediaId: m.id, sha256: m.sha256 }));

    const compat = evaluateAdaptivePlanCompatibility(plan, {
      approvedProfileId: campaign.approvedProfileId,
      approvedVisualProfileId: campaign.approvedVisualProfileId,
      ownedReferences: ownedRefsForCompat,
      settings: campaign.settings,
    });
    if (compat.status !== 'CURRENT') {
      throw new DesignDomainError(
        'DESIGN_ANALYSIS_STALE',
        'Confirmed campaign plan is stale because product profile, references, or settings changed.',
        false,
        { staleReasons: [...compat.staleReasons] },
      );
    }

    const visualProfile = await tx.findVisualProfileById(campaign.approvedVisualProfileId);
    const approvedProfile = await tx.findApprovedProfileById(campaign.approvedProfileId);
    const baseProduct = await tx.findOwnedProduct(ownerUserId, campaign.projectId);
    if (!visualProfile || !approvedProfile || !baseProduct) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Confirmed Product Profile binding is incomplete or unavailable.',
      );
    }
    if (
      plan.configurationSnapshot.approvedProductProfileId !== approvedProfile.id
      || plan.configurationSnapshot.approvedVisualProfileId !== visualProfile.id
    ) {
      throw new DesignDomainError(
        'DESIGN_ANALYSIS_STALE',
        'Confirmed campaign plan is pinned to an older Product Profile version.',
        false,
        { staleReasons: ['APPROVED_PRODUCT_PROFILE_CHANGED'] },
      );
    }

    assertWorkerSupportsAdaptivePlan({ plan, workerProfile });

    const ownedReferencesById = new Map<string, { readonly mediaId: string; readonly sha256: string; readonly sizeBytes: number }>();
    for (const item of readyMedia) {
      if (campaign.referenceIds.includes(item.id)) {
        ownedReferencesById.set(item.id, {
          mediaId: item.id,
          sha256: item.sha256,
          sizeBytes: item.sizeBytes,
        });
      }
    }

    // Dry-run snapshot validation to verify every compiled prompt hash & bound reference BEFORE blob work
    const drySlotIds = new Map(plan.imagePlans.map((_, idx) => [idx + 1, `dry_slot_${idx + 1}`]));
    const { requiredMediaIds } = buildAdaptiveExecutionSnapshot({
      campaignId: campaign.id,
      generationId: 'dry_generation',
      plan,
      ownedReferencesById,
      slotIdsByOrdinal: drySlotIds,
      workerProfile,
      workerSimulated: this.workerSimulated,
      admittedAt: this.now().toISOString(),
    });

    const activeJobs = await tx.findActiveJobs(campaign.id);
    if (activeJobs.some((job) => job.operation === 'ANALYSIS' || job.operation === 'CAMPAIGN')) {
      throw new DesignDomainError(
        'DESIGN_JOB_ACTIVE',
        'An active analysis or campaign generation job already exists.',
      );
    }

    return {
      confirmedPlan: plan,
      approvedProfile,
      visualProfile,
      ownedReferencesById,
      requiredMediaIds,
      eligibilityDigest: plan.compatibilityDigest,
    };
  }

  async generateDesignAdaptiveCampaign(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: GenerateDesignAdaptiveCampaignInput,
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest(input);
    const existingCampaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existingCampaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existingCampaign.projectId);

    // Check idempotency replay BEFORE touching worker or blobs so replays succeed fast & cleanly
    const replayCheck = await this.store.transaction(async (tx) => {
      const campaign = await tx.findOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      return checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'ADAPTIVE_GENERATE',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
    });
    if (replayCheck) {
      return replayCheck;
    }

    const workerProfile = await this.resolveAdmissionWorkerProfile();

    const preflight = await this.store.transaction(async (tx) => {
      const campaign = await tx.findOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'ADAPTIVE_GENERATE',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return { kind: 'replay' as const, accepted: replay };

      const checked = await this.validateAdaptiveGenerationPreconditions(
        tx,
        ownerUserId,
        campaign,
        input,
        readyMedia,
        workerProfile,
      );
      return {
        kind: 'proceed' as const,
        campaign,
        requiredMediaIds: checked.requiredMediaIds,
      };
    });

    if (preflight.kind === 'replay') {
      return preflight.accepted;
    }

    // Prepare ONLY the verified product references actually bound by the confirmed plan
    const prepared = await this.prepareReferenceDerivatives(
      ownerUserId,
      preflight.campaign.projectId,
      preflight.requiredMediaIds,
      preflight.campaign.primaryMediaId,
    );

    try {
      return await this.store.transaction(async (tx) => {
        const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
        if (!campaign) {
          throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        }

        const replay = await checkIdempotencyReplay<DesignAcceptedView>(
          tx,
          ownerUserId,
          'ADAPTIVE_GENERATE',
          campaignId,
          idempotencyKey,
          requestDigest,
        );
        if (replay) {
          await this.cleanupPreparedBlobs(prepared);
          return replay;
        }

        const {
          confirmedPlan,
          approvedProfile,
          visualProfile,
          ownedReferencesById,
          requiredMediaIds,
          eligibilityDigest: compatDigest,
        } = await this.validateAdaptiveGenerationPreconditions(
          tx,
          ownerUserId,
          campaign,
          input,
          readyMedia,
          workerProfile,
        );

        if (
          prepared.length !== requiredMediaIds.length
          || prepared.some((item, idx) => item.media.id !== requiredMediaIds[idx])
        ) {
          throw new DesignDomainError(
            'DESIGN_ANALYSIS_STALE',
            'Confirmed plan references changed during generation admission.',
          );
        }

        const now = this.now();
        const generationId = randomUUID();
        const jobId = randomUUID();
        const generationNo = await tx.nextGenerationNo(campaign.id);

        const slotIdsByOrdinal = new Map<number, string>();
        confirmedPlan.imagePlans.forEach((_, idx) => {
          slotIdsByOrdinal.set(idx + 1, randomUUID());
        });

        const { snapshot, planEnvelope } = buildAdaptiveExecutionSnapshot({
          campaignId: campaign.id,
          generationId,
          plan: confirmedPlan,
          ownedReferencesById,
          slotIdsByOrdinal,
          workerProfile,
          workerSimulated: this.workerSimulated,
          admittedAt: now.toISOString(),
        });

        const contextWithoutDigest: Omit<DesignCreativeContext, 'snapshotDigest'> = {
          generationId,
          profile: approvedProfile,
          visualProfileId: visualProfile.id,
          visualFacts: visualProfile.visualFacts,
          approvedFacts: visualProfile.approvedFacts,
          settings: toWireSettings({
            ...campaign.settings,
            requestedRoles: snapshot.images.map((img) => img.storageSlotRole),
            includeContent: false,
          }),
        };
        const snapDigest = snapshotDigest(contextWithoutDigest);
        const frozenContext: DesignCreativeContext = {
          ...contextWithoutDigest,
          snapshotDigest: snapDigest,
        };

        const frozenSettings: DesignSettings = {
          ...campaign.settings,
          requestedRoles: snapshot.images.map((img) => img.storageSlotRole),
          includeContent: false,
          adaptivePlan: undefined,
          adaptivePlanHistory: undefined,
        };

        const generationRecord: StoredGenerationRecord = {
          id: generationId,
          campaignId: campaign.id,
          generationNo,
          revision: 1,
          title: campaign.title,
          settings: frozenSettings,
          frozenContext,
          snapshotDigest: snapDigest,
          plan: planEnvelope,
          planDigest: confirmedPlan.planDigest!,
          eligibilityDigest: compatDigest,
          acceptedFallbacks: [],
          initialOutcome: null,
          // S3-P01: Adaptive image generation executes confirmed visual plans only (zero marketing copy LLM calls)
          contentStatus: 'DISABLED',
          createdAt: now,
          updatedAt: now,
        };
        await tx.insertGeneration(generationRecord);

        const slots: StoredSlotRecord[] = snapshot.images.map((img) => ({
          id: img.slotId,
          generationId,
          ordinal: img.ordinal,
          requestedRole: img.storageSlotRole,
          effectiveRole: img.storageSlotRole,
          revision: 1,
          jobState: 'QUEUED',
          currentVersionId: null,
          candidateVersionId: null,
          createdAt: now,
          updatedAt: now,
        }));
        await tx.insertSlots(slots);

        await this.persistPinnedDerivatives(
          tx,
          'GENERATION',
          generationId,
          campaign.projectId,
          ownerUserId,
          prepared,
          now,
        );

        const job: StoredJobRecord = {
          id: jobId,
          campaignId: campaign.id,
          generationId,
          slotId: null,
          operation: 'CAMPAIGN',
          state: 'QUEUED',
          stage: null,
          attempt: 0,
          maxAttempts: 3,
          revision: 1,
          simulated: this.workerSimulated,
          leaseToken: null,
          leaseExpiresAt: null,
          nextRunAt: null,
          resultAnalysisId: null,
          resultVersionId: null,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          requestId: null,
          createdAt: now,
          updatedAt: now,
          startedAt: null,
          completedAt: null,
        };
        const inserted = await tx.insertJob(job);

        const accepted: DesignAcceptedView = {
          campaignId: campaign.id,
          jobId,
          generationId,
          statusUrl: acceptedUrl(jobId),
          simulated: inserted?.simulated ?? job.simulated,
        };
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'ADAPTIVE_GENERATE',
          targetId: campaignId,
          idempotencyKey,
          requestDigest,
          responseStatus: 202,
          responseBody: accepted,
          locationHeader: accepted.statusUrl,
          createdAt: now,
        });
        return accepted;
      });
    } catch (error) {
      await this.cleanupPreparedBlobs(prepared);
      throw error;
    }
  }

  private async extractEvidenceAttributesForGeneration(
    reader: Pick<DesignGenerationStore, 'findVisualProfileById' | 'findAnalysisById'>,
    campaignId: string,
    generation: StoredGenerationRecord,
  ): Promise<readonly EvidenceAttributeInput[]> {
    const attributes: EvidenceAttributeInput[] = [];
    const visualProfile = await reader.findVisualProfileById(generation.frozenContext.visualProfileId);
    const analysis = visualProfile
      ? await reader.findAnalysisById(campaignId, visualProfile.analysisId)
      : undefined;

    const decisionByField = new Map<string, 'CONFIRM' | 'EDIT' | 'REJECT'>();
    for (const raw of visualProfile?.decisions ?? []) {
      const field = typeof raw.field === 'string' ? raw.field : null;
      const action = typeof raw.action === 'string' ? raw.action : null;
      if (field && (action === 'CONFIRM' || action === 'EDIT' || action === 'REJECT')) {
        decisionByField.set(field, action);
      }
    }

    if (analysis?.intelligence?.visualDna?.observations) {
      for (const obs of analysis.intelligence.visualDna.observations) {
        const linkedDecision = obs.linkedFactId ? decisionByField.get(obs.linkedFactId) : undefined;
        attributes.push({
          id: obs.id,
          ...(obs.linkedFactId ? { factId: obs.linkedFactId } : {}),
          group: obs.group,
          attribute: obs.attribute,
          value: obs.value,
          status: obs.status,
          ...(linkedDecision ? { decision: linkedDecision } : {}),
          evidenceCount: obs.evidence?.length ?? 0,
        });
      }
    }

    // Fallback to confirmed visual facts when Product Intelligence V2.1 observations are absent (V1 baseline campaigns).
    if (attributes.length === 0) {
      for (const [idx, fact] of generation.frozenContext.visualFacts.entries()) {
        if (!fact.value || !fact.value.trim()) continue;
        const group: EvidenceAttributeInput['group'] =
          fact.field === 'colors'
            ? 'color_identity'
            : fact.field === 'label'
              ? 'label_anatomy'
              : fact.field === 'materials'
                ? 'material_appearance'
                : 'packaging_anatomy';
        const fallbackId = `vfact-${fact.field}-${idx + 1}`;
        attributes.push({
          id: fallbackId,
          factId: fallbackId,
          group,
          attribute: fact.field.replace(/_/g, ' '),
          value: fact.value,
          status: 'OBSERVED',
          decision: 'CONFIRM',
          evidenceCount: 1,
        });
      }
    }

    return attributes;
  }

  async readDesignAdaptiveGenerationExecution(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<DesignAdaptiveGenerationExecutionView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const generation = await this.store.findGenerationById(campaign.id, generationId);
    if (!generation) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const snapshot = readAdaptiveExecutionSnapshot(generation.plan);
    if (!snapshot) {
      throw new DesignDomainError('NOT_FOUND', 'Adaptive generation execution snapshot not found.');
    }

    const [primaryJob, slots, activeJobs, evidenceAttributes] = await Promise.all([
      this.store.findPrimaryJobForGeneration(generation.id),
      this.store.listSlotsByGeneration(generation.id),
      this.store.findActiveJobs(campaign.id),
      this.extractEvidenceAttributesForGeneration(this.store, campaign.id, generation),
    ]);
    if (!primaryJob) {
      throw new DesignDomainError('NOT_FOUND', 'Primary generation job not found.');
    }

    const slotById = new Map(slots.map((s) => [s.id, s]));
    const activeRetryJobBySlotId = new Map<string, StoredJobRecord>();
    for (const activeJob of activeJobs) {
      if (activeJob.operation === 'ASSET_REGEN' && activeJob.slotId && activeJob.generationId === generation.id) {
        activeRetryJobBySlotId.set(activeJob.slotId, activeJob);
      }
    }

    const attemptsBySlotId = new Map<string, readonly StoredAttemptRecord[]>();
    const versionsBySlotId = new Map<string, readonly StoredAssetVersionRecord[]>();
    await Promise.all(
      slots.map(async (slot) => {
        const [attemptList, versionList] = await Promise.all([
          this.store.listAttemptsBySlot(slot.id),
          this.store.listAssetVersionsBySlot(slot.id),
        ]);
        attemptsBySlotId.set(slot.id, attemptList);
        versionsBySlotId.set(slot.id, versionList);
      }),
    );

    const versionById = new Map<string, StoredAssetVersionRecord>();
    const assetIds: string[] = [];
    for (const list of versionsBySlotId.values()) {
      for (const version of list) {
        versionById.set(version.id, version);
        assetIds.push(version.artifactAssetId);
      }
    }
    const assetById = await this.store.findAssetsByIds([...new Set(assetIds)]);

    const campaignJobActive = activeJobs.some((j) => j.operation === 'CAMPAIGN');
    const items: DesignAdaptiveGenerationExecutionItemView[] = snapshot.images.map((img) => {
      const slot = slotById.get(img.slotId);
      const jobState = slot?.jobState ?? 'QUEUED';
      const attempts = attemptsBySlotId.get(img.slotId) ?? [];
      const slotVersions = [...(versionsBySlotId.get(img.slotId) ?? [])].sort(
        (a, b) => a.version - b.version,
      );
      const latestAttempt = findLatestEffectiveAttempt(attempts);
      const activeRetryJob = activeRetryJobBySlotId.get(img.slotId) ?? null;

      const selectedVersionId = slot?.currentVersionId ?? slot?.candidateVersionId ?? null;
      const candidateVersionId =
        slot?.currentVersionId && slot?.candidateVersionId && slot.candidateVersionId !== slot.currentVersionId
          ? slot.candidateVersionId
          : null;
      const selectedVersion = selectedVersionId ? versionById.get(selectedVersionId) : undefined;
      const assetMeta = selectedVersion ? assetById.get(selectedVersion.artifactAssetId) : undefined;

      const versionViews: DesignAdaptiveAssetVersionView[] = [];
      for (const ver of slotVersions) {
        const verAsset = assetById.get(ver.artifactAssetId);
        if (!verAsset) continue;
        const prov = (ver.provenance ?? {}) as Record<string, unknown>;
        const targeted = prov.targetedRegeneration as TargetedRegenerationPlan | undefined;
        const isTargeted =
          targeted !== undefined
          && targeted.schemaVersion === TARGETED_REGENERATION_PROVENANCE_VERSION;
        const kind: DesignAdaptiveAssetVersionView['kind'] = !isTargeted
          ? 'ORIGINAL'
          : targeted.refinementIntent === 'SAME_CONCEPT_VARIATION'
            ? 'VARIATION'
            : 'REFINED';

        versionViews.push({
          versionId: ver.id,
          version: ver.version,
          kind,
          refinementIntent: isTargeted ? targeted.refinementIntent : null,
          interventionMode: isTargeted ? targeted.interventionMode : null,
          compilerVersion: isTargeted ? targeted.compilerVersion : snapshot.compilerVersion,
          promptHash: isTargeted ? targeted.compiledPromptHash : img.compiledPromptHash,
          originalPromptHash: isTargeted ? targeted.originalPromptHash : img.compiledPromptHash,
          seed: isTargeted ? targeted.seed : img.generationSettings.seed,
          originalSeed: isTargeted ? targeted.originalSeed : img.generationSettings.seed,
          seedPolicy: isTargeted
            ? (targeted.seedPolicy ?? (targeted.refinementIntent === 'SAME_CONCEPT_VARIATION' ? 'NEW_VARIATION_SEED' : 'LOCKED_TO_SOURCE_VERSION'))
            : null,
          sourceVersionId: isTargeted ? targeted.sourceVersionId : null,
          userReportedIssue: isTargeted ? targeted.userReportedIssue : null,
          feedbackCategory: isTargeted ? (targeted.feedbackCategory ?? null) : null,
          appliedFeedbackSummary: isTargeted
            ? (targeted.appliedFeedbackCorrection?.summaryVi ?? null)
            : null,
          reviewState: ver.reviewState,
          isSelected: ver.id === selectedVersionId,
          isCandidate: ver.id === candidateVersionId,
          createdAt: ver.createdAt.toISOString(),
          artifact: {
            id: verAsset.id,
            mime: verAsset.mimeType,
            sizeBytes: verAsset.sizeBytes,
            sha256: verAsset.sha256,
            width: verAsset.width,
            height: verAsset.height,
          },
        });
      }

      const isFailed = jobState === 'FAILED_RETRYABLE' || jobState === 'FAILED_FINAL';
      const isSlotBusy = jobState === 'QUEUED' || jobState === 'RUNNING' || jobState === 'VERIFYING';
      const isOutcomeUnknown = latestAttempt?.state === 'OUTCOME_UNKNOWN';

      const latestVersion = slotVersions[slotVersions.length - 1] ?? null;
      const latestAttemptFailedAfterVersion = Boolean(
        selectedVersion
        && latestAttempt
        && !isSlotBusy
        && !activeRetryJob
        && (latestAttempt.state === 'FAILED_RETRYABLE'
          || latestAttempt.state === 'FAILED_FINAL'
          || latestAttempt.state === 'OUTCOME_UNKNOWN')
        && (!latestVersion || latestAttempt.attemptNo > slotVersions.length),
      );

      const canRetry = Boolean(
        slot
        && !isSlotBusy
        && !campaignJobActive
        && !activeRetryJob
        && (isFailed || latestAttemptFailedAfterVersion || isOutcomeUnknown),
      );
      const canRefine = Boolean(
        slot
        && versionViews.length > 0
        && !isSlotBusy
        && !isOutcomeUnknown
        && !campaignJobActive
        && !activeRetryJob,
      );

      const lastRegenerationError =
        latestAttemptFailedAfterVersion && latestAttempt?.errorCode
          ? {
              code: latestAttempt.errorCode,
              message:
                latestAttempt.errorCode === 'DESIGN_WORKER_OUTCOME_UNKNOWN'
                  ? 'Chưa xác minh được kết quả phiên bản mới từ worker. Ảnh gốc vẫn được giữ nguyên — bạn có thể kiểm tra và thử lại.'
                  : 'Không thể tạo phiên bản mới. Ảnh gốc vẫn được giữ nguyên và bạn có thể thử lại.',
              retryable: latestAttempt.errorRetryable ?? (latestAttempt.state === 'FAILED_RETRYABLE'),
            }
          : null;

      const refinementOptions = evaluateAdaptiveRefinementOptions({
        imageSnap: img,
        approvedProfileVersion: snapshot.approvedProfileVersion,
        evidenceAttributes,
      });

      return {
        imagePlanId: img.imagePlanId,
        slotId: img.slotId,
        slotRevision: slot?.revision ?? 1,
        ordinal: img.ordinal,
        subjectType: img.subjectType,
        concept: img.concept,
        title: img.presentation?.title ?? img.concept,
        description: img.presentation?.description ?? img.creativeIntent,
        compiledPromptHash: img.compiledPromptHash,
        compiledPromptBytes: img.compiledPromptBytes,
        referenceBindings: img.referenceBindings,
        jobState,
        attemptCount: attempts.length,
        latestAttemptId: latestAttempt?.id ?? null,
        workerRemoteId: latestAttempt?.workerRemoteId ?? null,
        activeRetryJobId: activeRetryJob?.id ?? null,
        outputAssetVersionId: selectedVersion?.id ?? null,
        reviewState: selectedVersion?.reviewState ?? null,
        artifact: assetMeta
          ? {
              id: assetMeta.id,
              mime: assetMeta.mimeType,
              sizeBytes: assetMeta.sizeBytes,
              sha256: assetMeta.sha256,
              width: assetMeta.width,
              height: assetMeta.height,
            }
          : null,
        error:
          isFailed && latestAttempt?.errorCode
            ? {
                code: latestAttempt.errorCode,
                message:
                  latestAttempt.errorCode === 'DESIGN_WORKER_OUTCOME_UNKNOWN'
                    ? 'Chưa xác minh được kết quả từ worker.'
                    : 'Không thể tạo ảnh này. Bạn có thể thử lại riêng ảnh này.',
                retryable: latestAttempt.errorRetryable ?? (jobState === 'FAILED_RETRYABLE'),
              }
            : null,
        canRetry,
        canRefine,
        selectedVersionId,
        candidateVersionId,
        lastRegenerationError,
        versions: versionViews,
        refinementOptions,
      };
    });

    const completedCount = items.filter(
      (item) =>
        item.jobState === 'READY'
        || item.jobState === 'REVIEW_REQUIRED'
        || Boolean(item.selectedVersionId),
    ).length;
    const failedCount = items.filter(
      (item) => (item.jobState === 'FAILED_RETRYABLE' || item.jobState === 'FAILED_FINAL') && !item.selectedVersionId,
    ).length;
    const cancelledCount = items.filter((item) => item.jobState === 'CANCELLED').length;
    const pendingCount = items.filter(
      (item) => item.jobState === 'QUEUED' || item.jobState === 'RUNNING' || item.jobState === 'VERIFYING',
    ).length;
    const effectiveJobState =
      activeRetryJobBySlotId.size > 0
        ? 'RUNNING'
        : completedCount === items.length && failedCount === 0 && primaryJob.state === 'FAILED_RETRYABLE'
          ? 'SUCCEEDED'
          : primaryJob.state;
    const liveOutcome = aggregateCampaignOutcome({
      cancelledRun: primaryJob.state === 'CANCELLED',
      slots: slots.map((slot) => ({
        jobState: slot.jobState,
        hasApprovedVersion: slot.currentVersionId !== null,
      })),
      contentStatus: generation.contentStatus,
    });

    return {
      schemaVersion: 'adaptive-execution-view.v1',
      campaignId: campaign.id,
      generationId: generation.id,
      jobId: primaryJob.id,
      jobState: effectiveJobState,
      planId: snapshot.planId,
      planRevision: snapshot.planRevision,
      planDigest: snapshot.planDigest,
      productProfileVersionId: snapshot.productProfileVersionId,
      compilerVersion: snapshot.compilerVersion,
      themeId: snapshot.themeId,
      aspectRatio: snapshot.aspectRatio,
      width: snapshot.width,
      height: snapshot.height,
      workerProfileId: snapshot.workerProfileId,
      simulated: primaryJob.simulated,
      outcome: liveOutcome,
      admittedAt: snapshot.admittedAt,
      progress: {
        total: items.length,
        completed: completedCount,
        failed: failedCount,
        cancelled: cancelledCount,
        pending: pendingCount,
      },
      items,
    };
  }

  private resolveSourceVersionLineage(
    sourceVersion: StoredAssetVersionRecord | undefined,
    existingAttempts: readonly StoredAttemptRecord[],
    imageSnap: AdaptiveExecutionImageSnapshot,
    snapshot: AdaptiveExecutionSnapshot,
  ): {
    readonly prompt: string;
    readonly promptHash: string;
    readonly compilerVersion: string;
    readonly seed: number;
  } {
    const versionTargeted = sourceVersion?.provenance?.targetedRegeneration as
      | TargetedRegenerationPlan
      | undefined;
    if (
      versionTargeted?.schemaVersion === TARGETED_REGENERATION_PROVENANCE_VERSION
      && typeof versionTargeted.compiledPrompt === 'string'
      && versionTargeted.compiledPrompt.length > 0
      && typeof versionTargeted.seed === 'number'
    ) {
      return {
        prompt: versionTargeted.compiledPrompt,
        promptHash: versionTargeted.compiledPromptHash,
        compilerVersion: versionTargeted.compilerVersion,
        seed: versionTargeted.seed,
      };
    }

    const linkedAttempt = sourceVersion
      ? existingAttempts.find((a) => a.id === sourceVersion.attemptId)
      : undefined;
    if (
      linkedAttempt?.compiledSpec?.prompt?.text
      && typeof linkedAttempt.compiledSpec.inference?.seed === 'number'
    ) {
      return {
        prompt: linkedAttempt.compiledSpec.prompt.text,
        promptHash: linkedAttempt.compiledSpec.prompt.textDigest,
        compilerVersion: linkedAttempt.compiledSpec.prompt.compilerVersion,
        seed: linkedAttempt.compiledSpec.inference.seed,
      };
    }

    const attemptTargeted = linkedAttempt?.provenance?.targetedRegeneration as
      | TargetedRegenerationPlan
      | undefined;
    if (
      attemptTargeted?.schemaVersion === TARGETED_REGENERATION_PROVENANCE_VERSION
      && typeof attemptTargeted.compiledPrompt === 'string'
      && attemptTargeted.compiledPrompt.length > 0
      && typeof attemptTargeted.seed === 'number'
    ) {
      return {
        prompt: attemptTargeted.compiledPrompt,
        promptHash: attemptTargeted.compiledPromptHash,
        compilerVersion: attemptTargeted.compilerVersion,
        seed: attemptTargeted.seed,
      };
    }

    return {
      prompt: imageSnap.compiledPrompt,
      promptHash: imageSnap.compiledPromptHash,
      compilerVersion: snapshot.compilerVersion,
      seed: imageSnap.generationSettings.seed,
    };
  }

  async previewDesignAdaptiveAssetRefinement(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    input: DesignAdaptiveAssetRefinePreviewInput,
  ): Promise<DesignAdaptiveAssetRefinePreviewView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const generation = await this.store.findGenerationById(campaignId, generationId);
    const snapshot = generation ? readAdaptiveExecutionSnapshot(generation.plan) : null;
    const slot = generation ? await this.store.findSlotById(slotId) : undefined;
    const imageSnap = snapshot?.images.find((img) => img.slotId === slotId) ?? null;
    if (!generation || !snapshot || !slot || slot.generationId !== generation.id || !imageSnap) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    const [existingVersions, existingAttempts, evidenceAttributes] = await Promise.all([
      this.store.listAssetVersionsBySlot(slot.id),
      this.store.listAttemptsBySlot(slot.id),
      this.extractEvidenceAttributesForGeneration(this.store, campaignId, generation),
    ]);

    const sourceVersionId =
      input.sourceOutputAssetVersionId
      ?? slot.currentVersionId
      ?? slot.candidateVersionId;
    const sourceVersion = sourceVersionId
      ? existingVersions.find((v) => v.id === sourceVersionId)
      : undefined;
    if (input.sourceOutputAssetVersionId && !sourceVersion) {
      throw new DesignDomainError('NOT_FOUND', 'Source output asset version was not found on this slot.');
    }

    const lineage = this.resolveSourceVersionLineage(sourceVersion, existingAttempts, imageSnap, snapshot);
    return previewFeedbackGuidedRegeneration({
      imageSnap,
      approvedProfileVersion: snapshot.approvedProfileVersion,
      evidenceAttributes,
      userReportedIssue: input.userReportedIssue,
      sourceBasePrompt: lineage.prompt,
      sourceBasePromptHash: lineage.promptHash,
      sourceCompilerVersion: lineage.compilerVersion,
      sourceEffectiveSeed: lineage.seed,
    });
  }

  async refineDesignAdaptiveAsset(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: DesignAdaptiveAssetRefineInput,
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({
      expectedSlotRevision: input.expectedSlotRevision,
      refinementIntent: input.refinementIntent,
      sourceOutputAssetVersionId: input.sourceOutputAssetVersionId ?? null,
      userReportedIssue: input.userReportedIssue ?? null,
    });

    return this.store.transaction(async (tx) => {
      const slot = await tx.lockOwnedSlot(ownerUserId, campaignId, generationId, slotId);
      if (!slot) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'ADAPTIVE_ASSET_REFINE',
        slotId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (input.expectedSlotRevision !== slot.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision does not match the current revision.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaignId);
      if (
        !REGENERABLE_SLOT_STATES.includes(slot.jobState)
        || activeJobs.some(
          (job) => job.operation === 'CAMPAIGN' || (job.operation === 'ASSET_REGEN' && job.slotId === slot.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is already modifying this image or campaign.',
        );
      }

      const generation = await tx.findGenerationById(campaignId, generationId);
      const snapshot = generation ? readAdaptiveExecutionSnapshot(generation.plan) : null;
      const imageSnap = snapshot?.images.find((img) => img.slotId === slot.id) ?? null;
      if (!generation || !snapshot || !imageSnap) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Adaptive execution snapshot is unavailable for targeted regeneration.',
        );
      }

      const [existingVersions, existingAttempts, evidenceAttributes] = await Promise.all([
        tx.listAssetVersionsBySlot(slot.id),
        tx.listAttemptsBySlot(slot.id),
        this.extractEvidenceAttributesForGeneration(tx, campaignId, generation),
      ]);

      const sourceVersionId =
        input.sourceOutputAssetVersionId
        ?? slot.currentVersionId
        ?? slot.candidateVersionId;
      const sourceVersion = sourceVersionId
        ? existingVersions.find((v) => v.id === sourceVersionId)
        : undefined;
      if (!sourceVersionId || !sourceVersion) {
        throw new DesignDomainError(
          'NOT_FOUND',
          'Source output asset version was not found on this slot.',
        );
      }

      const sourceLineage = this.resolveSourceVersionLineage(
        sourceVersion,
        existingAttempts,
        imageSnap,
        snapshot,
      );

      const existingAttemptSeeds: number[] = [];
      for (const att of existingAttempts) {
        const seedFromSpec = att.compiledSpec?.inference?.seed;
        if (typeof seedFromSpec === 'number') existingAttemptSeeds.push(seedFromSpec);
        const provSeed = (att.provenance?.targetedRegeneration as TargetedRegenerationPlan | undefined)?.seed;
        if (typeof provSeed === 'number') existingAttemptSeeds.push(provSeed);
      }

      // Enforces ONE intervention, applicability guard, source-version lineage, and 2800-byte budget before mutating any state.
      const { plan: targetedPlan } = buildTargetedRegenerationPlan({
        imageSnap,
        refinementIntent: input.refinementIntent,
        sourceVersionId,
        approvedProfileVersion: snapshot.approvedProfileVersion,
        evidenceAttributes,
        existingAttemptSeeds,
        userReportedIssue: input.userReportedIssue,
        sourceBasePrompt: sourceLineage.prompt,
        sourceBasePromptHash: sourceLineage.promptHash,
        sourceCompilerVersion: sourceLineage.compilerVersion,
        sourceEffectiveSeed: sourceLineage.seed,
        workerProfileId: snapshot.workerProfileId,
      });

      const now = this.now();
      // Preserve existing visible version in currentVersionId so the original image stays visible
      // during regeneration AND remains intact if the regeneration fails.
      const preservedCurrentVersionId = slot.currentVersionId ?? slot.candidateVersionId ?? sourceVersionId;
      const updated = await tx.updateSlotState({
        slotId: slot.id,
        expectedRevision: slot.revision,
        jobState: 'QUEUED',
        currentVersionId: preservedCurrentVersionId,
        candidateVersionId: null,
        updatedAt: now,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision changed concurrently.',
        );
      }

      const jobId = randomUUID();
      const job: StoredJobRecord = {
        id: jobId,
        campaignId,
        generationId,
        slotId: slot.id,
        operation: 'ASSET_REGEN',
        state: 'QUEUED',
        stage: null,
        attempt: 0,
        maxAttempts: 2,
        revision: 1,
        simulated: this.workerSimulated,
        leaseToken: null,
        leaseExpiresAt: null,
        nextRunAt: null,
        resultAnalysisId: null,
        resultVersionId: null,
        errorCode: null,
        errorMessage: null,
        errorRetryable: null,
        requestId: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
      };
      const inserted = await tx.insertJob(job);

      // Persist the immutable targeted regeneration plan in a QUEUED attempt row (zero DB migrations).
      await tx.insertAttempt({
        id: randomUUID(),
        slotId: slot.id,
        jobId,
        attemptNo: existingAttempts.length + 1,
        state: 'QUEUED',
        specDigest: null,
        requestDigest: null,
        compiledSpec: null,
        workerEpoch: null,
        workerRemoteId: null,
        stagedRefs: null,
        receiptExpiresAt: null,
        downloadExpiresAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        provenance: {
          targetedRegeneration: targetedPlan,
        },
        errorCode: null,
        errorRetryable: null,
        createdAt: now,
        updatedAt: now,
      });

      const accepted: DesignAcceptedView = {
        campaignId,
        jobId,
        generationId,
        statusUrl: acceptedUrl(jobId),
        simulated: inserted?.simulated ?? job.simulated,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'ADAPTIVE_ASSET_REFINE',
        targetId: slotId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return accepted;
    });
  }

  async selectDesignAdaptiveAssetVersion(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: DesignAdaptiveAssetSelectVersionInput,
  ): Promise<DesignAdaptiveGenerationExecutionView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({
      expectedSlotRevision: input.expectedSlotRevision,
      assetVersionId: input.assetVersionId,
      decision: input.decision,
    });

    const replay = await this.store.transaction(async (tx) => {
      const slot = await tx.lockOwnedSlot(ownerUserId, campaignId, generationId, slotId);
      if (!slot) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const existingReplay = await checkIdempotencyReplay<DesignAdaptiveGenerationExecutionView>(
        tx,
        ownerUserId,
        'ADAPTIVE_ASSET_SELECT_VERSION',
        slotId,
        idempotencyKey,
        requestDigest,
      );
      if (existingReplay) return existingReplay;

      if (input.expectedSlotRevision !== slot.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision does not match the current revision.',
        );
      }

      if (slot.jobState === 'QUEUED' || slot.jobState === 'RUNNING' || slot.jobState === 'VERIFYING') {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is modifying this asset slot.',
        );
      }

      const targetVersion = await tx.findAssetVersionForSlot(slot.id, input.assetVersionId);
      if (!targetVersion) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const now = this.now();
      const nextCurrentVersionId =
        input.decision === 'USE_VERSION'
          ? targetVersion.id
          : (slot.currentVersionId ?? targetVersion.id);

      if (input.decision === 'USE_VERSION') {
        await tx.updateAssetVersionReview({
          assetVersionId: targetVersion.id,
          reviewState: 'APPROVED',
          exportEligible: true,
        });
      }

      const nextRevision = slot.revision + 1;
      const slotUpdated = await tx.updateSlotState({
        slotId: slot.id,
        expectedRevision: slot.revision,
        jobState: 'READY',
        currentVersionId: nextCurrentVersionId,
        candidateVersionId: null,
        updatedAt: now,
      });
      if (!slotUpdated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision changed concurrently.',
        );
      }

      await tx.insertReviewEvent({
        id: randomUUID(),
        slotId: slot.id,
        assetVersionId: targetVersion.id,
        actorUserId: ownerUserId,
        decision: input.decision === 'USE_VERSION' ? 'APPROVE' : 'REJECT',
        slotRevisionBefore: slot.revision,
        slotRevisionAfter: nextRevision,
        createdAt: now,
      });

      return null;
    });

    if (replay) return replay;

    const execution = await this.readDesignAdaptiveGenerationExecution(
      ownerUserId,
      campaignId,
      generationId,
    );

    await this.store.transaction(async (tx) => {
      const existing = await tx.findIdempotencyKey(
        ownerUserId,
        'ADAPTIVE_ASSET_SELECT_VERSION',
        slotId,
        idempotencyKey,
      );
      if (!existing) {
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'ADAPTIVE_ASSET_SELECT_VERSION',
          targetId: slotId,
          idempotencyKey,
          requestDigest,
          responseStatus: 200,
          responseBody: execution,
          locationHeader: null,
          createdAt: this.now(),
        });
      }
    });

    return execution;
  }

  async generateDesignCampaign(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: GenerateDesignCampaignInput,
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest(input);
    const existingCampaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!existingCampaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    // S3-P01: Adaptive campaigns must NEVER silently fall back to legacy role-based generation.
    // Route confirmed non-stale adaptive campaigns through the confirmed adaptive plan path;
    // reject unconfirmed or stale adaptive campaigns explicitly.
    if (existingCampaign.settings.configurationVersion === ADAPTIVE_CONFIGURATION_VERSION) {
      const persistedPlan = this.readPersistedAdaptivePlan(existingCampaign.settings);
      if (!persistedPlan || persistedPlan.status !== 'PLAN_CONFIRMED' || !persistedPlan.planDigest) {
        throw new DesignDomainError(
          'DESIGN_CONFIRMATION_INCOMPLETE',
          'Confirm the adaptive campaign plan in Step 2 before generating images.',
        );
      }
      return this.generateDesignAdaptiveCampaign(ownerUserId, campaignId, idempotencyKey, {
        expectedRevision: input.expectedRevision,
        planId: persistedPlan.planId,
        expectedPlanRevision: persistedPlan.planRevision,
        expectedPlanDigest: persistedPlan.planDigest,
      });
    }

    const readyMedia = await this.media.listOwnedProductMedia(ownerUserId, existingCampaign.projectId);

    const preflight = await this.store.transaction(async (tx) => {
      const campaign = await tx.findOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'GENERATE',
        campaignId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return { kind: 'replay' as const, accepted: replay };

      await this.validateGenerationPreconditions(tx, ownerUserId, campaign, input, readyMedia);

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (activeJobs.some((job) => job.operation === 'CAMPAIGN')) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active campaign generation job already exists.',
        );
      }

      return { kind: 'proceed' as const, campaign };
    });

    if (preflight.kind === 'replay') {
      return preflight.accepted;
    }

    const prepared = await this.prepareReferenceDerivatives(
      ownerUserId,
      preflight.campaign.projectId,
      preflight.campaign.referenceIds,
      preflight.campaign.primaryMediaId,
    );

    try {
      return await this.store.transaction(async (tx) => {
        const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
        if (!campaign) {
          throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        }

        const replay = await checkIdempotencyReplay<DesignAcceptedView>(
          tx,
          ownerUserId,
          'GENERATE',
          campaignId,
          idempotencyKey,
          requestDigest,
        );
        if (replay) {
          await this.cleanupPreparedBlobs(prepared);
          return replay;
        }

        const {
          admittedSlots,
          approvedProfile,
          visualProfile,
          eligibilityDigest: currentEligDigest,
        } = await this.validateGenerationPreconditions(tx, ownerUserId, campaign, input, readyMedia);

        if (
          prepared.length !== campaign.referenceIds.length
          || prepared.some((item, idx) => item.media.id !== campaign.referenceIds[idx])
        ) {
          throw new DesignDomainError(
            'DESIGN_ANALYSIS_STALE',
            'Selected references changed during generation admission.',
          );
        }

        const activeJobs = await tx.findActiveJobs(campaign.id);
        if (activeJobs.some((job) => job.operation === 'CAMPAIGN')) {
          throw new DesignDomainError(
            'DESIGN_JOB_ACTIVE',
            'An active campaign generation job already exists.',
          );
        }

        const now = this.now();
        const generationId = randomUUID();
        const jobId = randomUUID();
        const generationNo = await tx.nextGenerationNo(campaign.id);

        const contextWithoutDigest: Omit<DesignCreativeContext, 'snapshotDigest'> = {
          generationId,
          profile: approvedProfile,
          visualProfileId: visualProfile.id,
          visualFacts: visualProfile.visualFacts,
          approvedFacts: visualProfile.approvedFacts,
          settings: toWireSettings(campaign.settings),
        };
        const snapDigest = snapshotDigest(contextWithoutDigest);
        const frozenContext: DesignCreativeContext = {
          ...contextWithoutDigest,
          snapshotDigest: snapDigest,
        };

        const generationRecord: StoredGenerationRecord = {
          id: generationId,
          campaignId: campaign.id,
          generationNo,
          revision: 1,
          title: campaign.title,
          settings: campaign.settings,
          frozenContext,
          snapshotDigest: snapDigest,
          plan: null,
          planDigest: null,
          eligibilityDigest: currentEligDigest,
          acceptedFallbacks: [...input.acceptedFallbackRoles],
          initialOutcome: null,
          contentStatus: campaign.settings.includeContent ? 'QUEUED' : 'DISABLED',
          createdAt: now,
          updatedAt: now,
        };
        await tx.insertGeneration(generationRecord);

        const slots: StoredSlotRecord[] = admittedSlots.map((slot) => ({
          id: randomUUID(),
          generationId,
          ordinal: slot.ordinal,
          requestedRole: slot.requestedRole,
          effectiveRole: slot.effectiveRole,
          revision: 1,
          jobState: 'QUEUED',
          currentVersionId: null,
          candidateVersionId: null,
          createdAt: now,
          updatedAt: now,
        }));
        await tx.insertSlots(slots);

        await this.persistPinnedDerivatives(
          tx,
          'GENERATION',
          generationId,
          campaign.projectId,
          ownerUserId,
          prepared,
          now,
        );

        const job: StoredJobRecord = {
          id: jobId,
          campaignId: campaign.id,
          generationId,
          slotId: null,
          operation: 'CAMPAIGN',
          state: 'QUEUED',
          stage: null,
          attempt: 0,
          maxAttempts: 3,
          revision: 1,
          simulated: this.workerSimulated,
          leaseToken: null,
          leaseExpiresAt: null,
          nextRunAt: null,
          resultAnalysisId: null,
          resultVersionId: null,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          requestId: null,
          createdAt: now,
          updatedAt: now,
          startedAt: null,
          completedAt: null,
        };
        const inserted = await tx.insertJob(job);

        const accepted: DesignAcceptedView = {
          campaignId: campaign.id,
          jobId,
          generationId,
          statusUrl: acceptedUrl(jobId),
          simulated: inserted?.simulated ?? job.simulated,
        };
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'GENERATE',
          targetId: campaignId,
          idempotencyKey,
          requestDigest,
          responseStatus: 202,
          responseBody: accepted,
          locationHeader: accepted.statusUrl,
          createdAt: now,
        });
        return accepted;
      });
    } catch (error) {
      await this.cleanupPreparedBlobs(prepared);
      throw error;
    }
  }

  async readDesignJob(ownerUserId: string, jobId: string): Promise<DesignJobView> {
    const job = await this.store.findOwnedJob(ownerUserId, jobId);
    if (!job) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    const stage =
      job.state === 'RUNNING' || job.state === 'CANCEL_PENDING'
        ? (job.stage ?? deriveParentStage({ operation: job.operation, state: job.state }))
        : null;

    let generation: StoredGenerationRecord | undefined;
    let slots: readonly StoredSlotRecord[] = [];
    let attempts: readonly StoredAttemptRecord[] = [];

    if (job.operation === 'CAMPAIGN' && job.generationId) {
      generation = await this.store.findGenerationById(job.campaignId, job.generationId);
      slots = await this.store.listSlotsByGeneration(job.generationId);
      attempts = await this.store.listAttemptsByJob(job.id);
    }

    const attemptsBySlot = new Map<string, StoredAttemptRecord>();
    for (const attempt of attempts) {
      attemptsBySlot.set(attempt.slotId, attempt);
    }

    const assetsWork: DesignAssetWorkView[] = slots.map((slot) => {
      const latestAttempt = attemptsBySlot.get(slot.id);
      const showSlotError =
        (slot.jobState === 'FAILED_RETRYABLE' || slot.jobState === 'FAILED_FINAL')
        && Boolean(latestAttempt?.errorCode);
      return {
        id: latestAttempt?.id ?? slot.id,
        slotId: slot.id,
        attempt: latestAttempt?.attemptNo ?? 0,
        state: slot.jobState,
        ...(showSlotError && latestAttempt?.errorCode
          ? {
            error: {
              code: latestAttempt.errorCode,
              message: 'Asset generation failed.',
              details: {},
              requestId: `attempt_${latestAttempt.id}`,
              retryable: latestAttempt.errorRetryable ?? (slot.jobState === 'FAILED_RETRYABLE'),
            },
          }
          : {}),
      };
    });

    const isSettledCampaign =
      job.operation === 'CAMPAIGN'
      && (job.state === 'SUCCEEDED' || job.state === 'FAILED_FINAL' || job.state === 'CANCELLED');

    const settledOutcome = isSettledCampaign && generation
      ? (generation.initialOutcome
        ?? aggregateCampaignOutcome({
          cancelledRun: job.state === 'CANCELLED',
          slots,
          contentStatus: generation.contentStatus,
        })
        ?? (job.state === 'CANCELLED' ? 'CANCELLED' : 'FAILED'))
      : undefined;

    const showJobError = job.state === 'FAILED_RETRYABLE' || job.state === 'FAILED_FINAL';
    const safeErrorRequestId =
      job.requestId && /^[a-zA-Z0-9_-]{1,100}$/.test(job.requestId)
        ? job.requestId
        : `job_${job.id}`;

    return {
      id: job.id,
      campaignId: job.campaignId,
      operation: job.operation,
      generationId: job.generationId,
      state: job.state,
      stage,
      attempt: job.attempt,
      revision: job.revision,
      simulated: job.simulated,
      updatedAt: job.updatedAt.toISOString(),
      ...(job.operation === 'CAMPAIGN' && generation
        ? {
          progress: computeProgress(slots.map((slot) => slot.jobState)),
          assets: assetsWork,
          contentStatus: generation.contentStatus,
          ...(settledOutcome ? { outcome: settledOutcome } : {}),
        }
        : {}),
      ...(job.operation === 'ANALYSIS' && job.state === 'SUCCEEDED' && job.resultAnalysisId
        ? { analysisId: job.resultAnalysisId }
        : {}),
      ...((job.operation === 'ASSET_REGEN' || job.operation === 'CONTENT_REGEN')
      && job.state === 'SUCCEEDED'
      && job.resultVersionId
        ? { resultVersionId: job.resultVersionId }
        : {}),
      ...(showJobError
        ? {
          error: {
            code: job.errorCode ?? 'DESIGN_WORKER_UNAVAILABLE',
            message: job.errorMessage ?? 'Design job failed.',
            details: {},
            requestId: safeErrorRequestId,
            retryable: job.errorRetryable ?? (job.state === 'FAILED_RETRYABLE'),
          },
        }
        : {}),
    };
  }

  async retryDesignJob(
    ownerUserId: string,
    jobId: string,
    idempotencyKey: string,
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ jobId });

    return this.store.transaction(async (tx) => {
      const job = await tx.lockOwnedJob(ownerUserId, jobId);
      if (!job) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'RETRY',
        jobId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (job.state !== 'FAILED_RETRYABLE' || job.attempt >= job.maxAttempts) {
        throw new DesignDomainError(
          'DESIGN_JOB_NOT_RETRYABLE',
          `Job in state ${job.state} cannot be retried.`,
        );
      }

      const attempts = await tx.listAttemptsByJob(job.id);
      if (attempts.some((attempt) => attempt.state === 'OUTCOME_UNKNOWN')) {
        throw new DesignDomainError(
          'DESIGN_WORKER_OUTCOME_UNKNOWN',
          'Worker outcome is unknown; automatic retry is blocked pending reconciliation.',
          false,
        );
      }

      const now = this.now();
      const transitioned = await tx.transitionJobState({
        jobId: job.id,
        expectedRevision: job.revision,
        state: 'QUEUED',
        stage: null,
        leaseToken: null,
        leaseExpiresAt: null,
        nextRunAt: null,
        errorCode: null,
        errorMessage: null,
        errorRetryable: null,
        completedAt: null,
        updatedAt: now,
      });
      if (!transitioned) {
        throw new DesignDomainError('DESIGN_JOB_NOT_RETRYABLE', 'Job state changed concurrently.');
      }

      if (job.operation === 'CAMPAIGN' && job.generationId) {
        const generation = await tx.lockGeneration(job.generationId);
        const slots = await tx.listSlotsByGeneration(job.generationId);
        for (const slot of slots) {
          if (slot.jobState === 'FAILED_RETRYABLE') {
            await tx.updateSlotState({
              slotId: slot.id,
              expectedRevision: slot.revision,
              jobState: 'QUEUED',
              updatedAt: now,
            });
          }
        }
        if (generation && generation.contentStatus === 'FAILED_RETRYABLE') {
          await tx.updateGenerationOutcome({
            generationId: generation.id,
            initialOutcome: generation.initialOutcome,
            contentStatus: 'QUEUED',
            updatedAt: now,
          });
        }
      } else if (job.operation === 'ASSET_REGEN' && job.slotId) {
        const slot = await tx.findSlotById(job.slotId);
        if (slot && slot.jobState === 'FAILED_RETRYABLE') {
          await tx.updateSlotState({
            slotId: slot.id,
            expectedRevision: slot.revision,
            jobState: 'QUEUED',
            updatedAt: now,
          });
        }
      } else if (job.operation === 'CONTENT_REGEN' && job.generationId) {
        const generation = await tx.lockGeneration(job.generationId);
        if (generation && generation.contentStatus === 'FAILED_RETRYABLE') {
          await tx.updateGenerationOutcome({
            generationId: generation.id,
            initialOutcome: generation.initialOutcome,
            contentStatus: 'QUEUED',
            updatedAt: now,
          });
        }
      }

      const accepted: DesignAcceptedView = {
        campaignId: job.campaignId,
        jobId: job.id,
        generationId: job.generationId,
        statusUrl: acceptedUrl(job.id),
        simulated: job.simulated,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'RETRY',
        targetId: jobId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return accepted;
    });
  }

  async cancelDesignJob(
    ownerUserId: string,
    jobId: string,
    idempotencyKey: string,
  ): Promise<{ readonly alreadyCancelled: boolean; readonly accepted: DesignAcceptedView }> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ jobId });

    return this.store.transaction(async (tx) => {
      const job = await tx.lockOwnedJob(ownerUserId, jobId);
      if (!job) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const existingIdem = await tx.findIdempotencyKey(ownerUserId, 'CANCEL', jobId, idempotencyKey);
      if (existingIdem) {
        if (existingIdem.requestDigest !== requestDigest) {
          throw new DesignDomainError(
            'IDEMPOTENCY_CONFLICT',
            'Idempotency-Key was already used with a different request payload.',
          );
        }
        return {
          alreadyCancelled: existingIdem.responseStatus === 200,
          accepted: existingIdem.responseBody as DesignAcceptedView,
        };
      }

      const now = this.now();
      const accepted: DesignAcceptedView = {
        campaignId: job.campaignId,
        jobId: job.id,
        generationId: job.generationId,
        statusUrl: acceptedUrl(job.id),
        simulated: job.simulated,
      };

      if (job.state === 'CANCELLED') {
        await tx.recordIdempotencyKey({
          id: randomUUID(),
          ownerUserId,
          operation: 'CANCEL',
          targetId: jobId,
          idempotencyKey,
          requestDigest,
          responseStatus: 200,
          responseBody: accepted,
          locationHeader: null,
          createdAt: now,
        });
        return { alreadyCancelled: true, accepted };
      }

      if (job.state === 'SUCCEEDED' || job.state === 'FAILED_FINAL') {
        throw new DesignDomainError(
          'DESIGN_JOB_NOT_CANCELLABLE',
          `Job in terminal state ${job.state} cannot be cancelled.`,
        );
      }

      if (job.state === 'QUEUED' || job.state === 'FAILED_RETRYABLE') {
        await tx.transitionJobState({
          jobId: job.id,
          expectedRevision: job.revision,
          state: 'CANCELLED',
          stage: null,
          leaseToken: null,
          leaseExpiresAt: null,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          completedAt: now,
          updatedAt: now,
        });

        if (job.operation === 'CAMPAIGN' && job.generationId) {
          const generation = await tx.lockGeneration(job.generationId);
          const slots = await tx.listSlotsByGeneration(job.generationId);
          const updatedSlots: { jobState: StoredSlotRecord['jobState'] }[] = [];
          for (const slot of slots) {
            if (
              slot.jobState === 'QUEUED'
              || slot.jobState === 'RUNNING'
              || slot.jobState === 'VERIFYING'
              || slot.jobState === 'FAILED_RETRYABLE'
            ) {
              await tx.updateSlotState({
                slotId: slot.id,
                expectedRevision: slot.revision,
                jobState: 'CANCELLED',
                updatedAt: now,
              });
              updatedSlots.push({ jobState: 'CANCELLED' });
            } else {
              updatedSlots.push({ jobState: slot.jobState });
            }
          }
          if (generation) {
            const nextContentStatus =
              generation.contentStatus === 'QUEUED'
              || generation.contentStatus === 'RUNNING'
              || generation.contentStatus === 'FAILED_RETRYABLE'
                ? 'CANCELLED'
                : generation.contentStatus;
            const outcome =
              aggregateCampaignOutcome({
                cancelledRun: true,
                slots: updatedSlots,
                contentStatus: nextContentStatus,
              }) ?? 'CANCELLED';
            await tx.updateGenerationOutcome({
              generationId: generation.id,
              initialOutcome: outcome,
              contentStatus: nextContentStatus,
              updatedAt: now,
            });
          }
        } else if (job.operation === 'ASSET_REGEN' && job.slotId) {
          const slot = await tx.findSlotById(job.slotId);
          if (
            slot
            && (slot.jobState === 'QUEUED'
              || slot.jobState === 'RUNNING'
              || slot.jobState === 'VERIFYING'
              || slot.jobState === 'FAILED_RETRYABLE')
          ) {
            await tx.updateSlotState({
              slotId: slot.id,
              expectedRevision: slot.revision,
              jobState: slot.currentVersionId ? 'READY' : 'CANCELLED',
              updatedAt: now,
            });
          }
        } else if (job.operation === 'CONTENT_REGEN' && job.generationId) {
          const generation = await tx.lockGeneration(job.generationId);
          if (
            generation
            && (generation.contentStatus === 'QUEUED'
              || generation.contentStatus === 'RUNNING'
              || generation.contentStatus === 'FAILED_RETRYABLE')
          ) {
            const latestContent = await tx.findLatestContentVersion(generation.id);
            await tx.updateGenerationOutcome({
              generationId: generation.id,
              initialOutcome: generation.initialOutcome,
              contentStatus: latestContent ? 'READY' : 'CANCELLED',
              updatedAt: now,
            });
          }
        }
      } else if (job.state === 'RUNNING') {
        await tx.transitionJobState({
          jobId: job.id,
          expectedRevision: job.revision,
          state: 'CANCEL_PENDING',
          stage: job.stage ?? deriveParentStage({ operation: job.operation, state: 'CANCEL_PENDING' }),
          updatedAt: now,
        });
      }

      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CANCEL',
        targetId: jobId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return { alreadyCancelled: false, accepted };
    });
  }

  async regenerateDesignAsset(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: { readonly expectedSlotRevision: number },
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ expectedSlotRevision: input.expectedSlotRevision });

    // Reconcile any unverified/timed-out worker attempt BEFORE opening the write transaction
    // so we never submit a duplicate GPU job while the prior worker attempt is still active or completed.
    type WorkerReconcileDecision =
      | { readonly kind: 'resume'; readonly attemptId: string; readonly workerRemoteId: string; readonly receiptExpiresAt: Date }
      | { readonly kind: 'confirmed_dead'; readonly attemptId: string }
      | null;
    let reconciliation: WorkerReconcileDecision = null;

    const preCampaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    const preGeneration = preCampaign ? await this.store.findGenerationById(campaignId, generationId) : undefined;
    const preSlot = preGeneration ? await this.store.findSlotById(slotId) : undefined;
    if (preSlot && preSlot.generationId === generationId) {
      const preAttempts = await this.store.listAttemptsBySlot(slotId);
      const preLatest = findLatestEffectiveAttempt(preAttempts);
      const needsReconcile = Boolean(
        preLatest
        && (preLatest.state === 'OUTCOME_UNKNOWN' || preLatest.errorCode === 'DESIGN_WORKER_OUTCOME_UNKNOWN'),
      );
      if (needsReconcile && preLatest) {
        if (preLatest.workerEpoch && this.worker?.readJob) {
          try {
            const status = await this.worker.readJob({
              attemptId: preLatest.id,
              workerEpoch: preLatest.workerEpoch,
            });
            const receiptValid =
              status.receipt.attemptId === preLatest.id
              && status.receipt.workerEpoch === preLatest.workerEpoch
              && (!preLatest.requestDigest || status.receipt.requestDigest === preLatest.requestDigest)
              && (!preLatest.specDigest || status.receipt.specDigest === preLatest.specDigest);

            if (
              receiptValid
              && (status.state === 'QUEUED' || status.state === 'RUNNING' || status.state === 'SUCCEEDED')
            ) {
              reconciliation = {
                kind: 'resume',
                attemptId: preLatest.id,
                workerRemoteId: status.receipt.remoteId,
                receiptExpiresAt: new Date(status.receipt.receiptExpiresAt),
              };
            } else {
              reconciliation = { kind: 'confirmed_dead', attemptId: preLatest.id };
            }
          } catch (error) {
            const code = error && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
            const unreconcilable =
              code === 'WORKER_NOT_FOUND'
              || code === 'WORKER_EPOCH_MISMATCH'
              || code === 'WORKER_OUTCOME_UNKNOWN'
              || code === 'WORKER_INTEGRITY_FAILED';
            if (unreconcilable) {
              reconciliation = { kind: 'confirmed_dead', attemptId: preLatest.id };
            } else {
              throw new DesignDomainError(
                'DESIGN_WORKER_UNAVAILABLE',
                'Không thể liên hệ worker để xác minh kết quả trước đó. Vui lòng thử lại sau.',
                true,
              );
            }
          }
        } else {
          reconciliation = { kind: 'confirmed_dead', attemptId: preLatest.id };
        }
      }
    }

    return this.store.transaction(async (tx) => {
      const slot = await tx.lockOwnedSlot(ownerUserId, campaignId, generationId, slotId);
      if (!slot) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'ASSET_REGEN',
        slotId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (input.expectedSlotRevision !== slot.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision does not match the current revision.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaignId);
      if (
        !REGENERABLE_SLOT_STATES.includes(slot.jobState)
        || activeJobs.some(
          (job) => job.operation === 'CAMPAIGN' || (job.operation === 'ASSET_REGEN' && job.slotId === slot.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is already modifying this slot or campaign.',
        );
      }

      const generation = await tx.findGenerationById(campaignId, generationId);
      if (!generation || !generation.plan || !generation.planDigest) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Generation plan is unavailable for slot regeneration.',
        );
      }

      const [existingVersions, existingAttempts] = await Promise.all([
        tx.listAssetVersionsBySlot(slot.id),
        tx.listAttemptsBySlot(slot.id),
      ]);
      const latestAttempt = findLatestEffectiveAttempt(existingAttempts);

      const now = this.now();
      if (
        reconciliation?.kind === 'confirmed_dead'
        && latestAttempt?.id === reconciliation.attemptId
        && latestAttempt.state === 'OUTCOME_UNKNOWN'
      ) {
        await tx.updateAttemptState({
          attemptId: latestAttempt.id,
          state: 'FAILED_FINAL',
          errorCode: latestAttempt.errorCode ?? 'DESIGN_WORKER_OUTCOME_UNKNOWN',
          errorRetryable: false,
          updatedAt: now,
        });
      }

      const preservedCurrentVersionId = slot.currentVersionId ?? slot.candidateVersionId ?? null;
      const updated = await tx.updateSlotState({
        slotId: slot.id,
        expectedRevision: slot.revision,
        jobState: 'QUEUED',
        ...(preservedCurrentVersionId
          ? { currentVersionId: preservedCurrentVersionId, candidateVersionId: null }
          : {}),
        updatedAt: now,
      });
      if (!updated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision changed concurrently.',
        );
      }

      const jobId = randomUUID();
      const job: StoredJobRecord = {
        id: jobId,
        campaignId,
        generationId,
        slotId: slot.id,
        operation: 'ASSET_REGEN',
        state: 'QUEUED',
        stage: null,
        attempt: 0,
        maxAttempts: 2,
        revision: 1,
        simulated: this.workerSimulated,
        leaseToken: null,
        leaseExpiresAt: null,
        nextRunAt: null,
        resultAnalysisId: null,
        resultVersionId: null,
        errorCode: null,
        errorMessage: null,
        errorRetryable: null,
        requestId: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
      };
      const inserted = await tx.insertJob(job);

      if (reconciliation?.kind === 'resume' && latestAttempt?.id === reconciliation.attemptId) {
        await tx.updateAttemptState({
          attemptId: latestAttempt.id,
          state: 'RUNNING',
          workerRemoteId: reconciliation.workerRemoteId,
          receiptExpiresAt: reconciliation.receiptExpiresAt,
          errorCode: null,
          errorRetryable: null,
          updatedAt: now,
        });
        await tx.insertAttempt({
          id: randomUUID(),
          slotId: slot.id,
          jobId,
          attemptNo: existingAttempts.length + 1,
          state: 'QUEUED',
          specDigest: null,
          requestDigest: null,
          compiledSpec: null,
          workerEpoch: null,
          workerRemoteId: null,
          stagedRefs: null,
          receiptExpiresAt: null,
          downloadExpiresAt: null,
          leaseToken: null,
          leaseExpiresAt: null,
          provenance: {
            ...(latestAttempt.provenance ?? {}),
            reconcileAttemptId: latestAttempt.id,
          },
          errorCode: null,
          errorRetryable: null,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        const prevTargeted = latestAttempt?.provenance?.targetedRegeneration as
          | TargetedRegenerationPlan
          | undefined;
        const snapshot = readAdaptiveExecutionSnapshot(generation.plan);
        const imageSnap = snapshot?.images.find((img) => img.slotId === slot.id) ?? null;
        if (
          prevTargeted?.schemaVersion === TARGETED_REGENERATION_PROVENANCE_VERSION
          && snapshot
          && imageSnap
          && existingVersions.some((v) => v.id === prevTargeted.sourceVersionId)
        ) {
          const evidenceAttributes = await this.extractEvidenceAttributesForGeneration(tx, campaignId, generation);
          const existingAttemptSeeds: number[] = [];
          for (const att of existingAttempts) {
            const seedFromSpec = att.compiledSpec?.inference?.seed;
            if (typeof seedFromSpec === 'number') existingAttemptSeeds.push(seedFromSpec);
            const provSeed = (att.provenance?.targetedRegeneration as TargetedRegenerationPlan | undefined)?.seed;
            if (typeof provSeed === 'number') existingAttemptSeeds.push(provSeed);
          }
          const retrySourceVersion = existingVersions.find((v) => v.id === prevTargeted.sourceVersionId);
          const retryLineage = this.resolveSourceVersionLineage(
            retrySourceVersion,
            existingAttempts,
            imageSnap,
            snapshot,
          );
          const { plan: targetedPlan } = buildTargetedRegenerationPlan({
            imageSnap,
            refinementIntent: prevTargeted.refinementIntent,
            sourceVersionId: prevTargeted.sourceVersionId,
            approvedProfileVersion: snapshot.approvedProfileVersion,
            evidenceAttributes,
            existingAttemptSeeds,
            userReportedIssue: prevTargeted.userReportedIssue,
            sourceBasePrompt: retryLineage.prompt,
            sourceBasePromptHash: retryLineage.promptHash,
            sourceCompilerVersion: retryLineage.compilerVersion,
            sourceEffectiveSeed: retryLineage.seed,
            workerProfileId: snapshot.workerProfileId,
          });
          await tx.insertAttempt({
            id: randomUUID(),
            slotId: slot.id,
            jobId,
            attemptNo: existingAttempts.length + 1,
            state: 'QUEUED',
            specDigest: null,
            requestDigest: null,
            compiledSpec: null,
            workerEpoch: null,
            workerRemoteId: null,
            stagedRefs: null,
            receiptExpiresAt: null,
            downloadExpiresAt: null,
            leaseToken: null,
            leaseExpiresAt: null,
            provenance: {
              targetedRegeneration: targetedPlan,
            },
            errorCode: null,
            errorRetryable: null,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      const accepted: DesignAcceptedView = {
        campaignId,
        jobId,
        generationId,
        statusUrl: acceptedUrl(jobId),
        simulated: inserted?.simulated ?? job.simulated,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'ASSET_REGEN',
        targetId: slotId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return accepted;
    });
  }

  async reviewDesignAsset(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: {
      readonly expectedSlotRevision: number;
      readonly assetVersionId: string;
      readonly decision: 'APPROVE' | 'REJECT';
    },
  ): Promise<DesignAssetSlotView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({
      expectedSlotRevision: input.expectedSlotRevision,
      assetVersionId: input.assetVersionId,
      decision: input.decision,
    });

    return this.store.transaction(async (tx) => {
      const slot = await tx.lockOwnedSlot(ownerUserId, campaignId, generationId, slotId);
      if (!slot) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAssetSlotView>(
        tx,
        ownerUserId,
        'REVIEW',
        slotId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      if (input.expectedSlotRevision !== slot.revision) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision does not match the current revision.',
        );
      }

      const version = await tx.findAssetVersionForSlot(slot.id, input.assetVersionId);
      if (!version) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      if (slot.jobState === 'QUEUED' || slot.jobState === 'RUNNING' || slot.jobState === 'VERIFYING') {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is modifying this asset slot.',
        );
      }

      const isPendingCandidate = version.id === slot.candidateVersionId;
      const isPendingSelected = slot.candidateVersionId === null && version.id === slot.currentVersionId;
      if ((!isPendingCandidate && !isPendingSelected) || version.reviewState !== 'PENDING') {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Only the pending candidate asset version can be reviewed.',
        );
      }

      const now = this.now();
      const approved = input.decision === 'APPROVE';
      const nextReviewState: DesignReviewState = approved ? 'APPROVED' : 'REJECTED';
      const nextCurrentVersionId = approved ? version.id : slot.currentVersionId;
      const nextJobState = approved ? 'READY' : (slot.currentVersionId ? 'READY' : 'FAILED_FINAL');
      const nextRevision = slot.revision + 1;

      await tx.updateAssetVersionReview({
        assetVersionId: version.id,
        reviewState: nextReviewState,
        exportEligible: approved,
      });

      const slotUpdated = await tx.updateSlotState({
        slotId: slot.id,
        expectedRevision: slot.revision,
        jobState: nextJobState,
        currentVersionId: nextCurrentVersionId,
        candidateVersionId: null,
        updatedAt: now,
      });
      if (!slotUpdated) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Slot revision changed concurrently.',
        );
      }

      await tx.insertReviewEvent({
        id: randomUUID(),
        slotId: slot.id,
        assetVersionId: version.id,
        actorUserId: ownerUserId,
        decision: input.decision,
        slotRevisionBefore: slot.revision,
        slotRevisionAfter: nextRevision,
        createdAt: now,
      });

      const versionById = new Map<string, StoredAssetVersionRecord>();
      const assetIds: string[] = [];
      if (nextCurrentVersionId) {
        const currentVersionRecord: StoredAssetVersionRecord | undefined = approved
          ? { ...version, reviewState: 'APPROVED', exportEligible: true }
          : await tx.findAssetVersionForSlot(slot.id, nextCurrentVersionId);
        if (currentVersionRecord) {
          versionById.set(currentVersionRecord.id, currentVersionRecord);
          assetIds.push(currentVersionRecord.artifactAssetId);
          if (currentVersionRecord.thumbnailAssetId) {
            assetIds.push(currentVersionRecord.thumbnailAssetId);
          }
        }
      }
      const assetById = await tx.findAssetsByIds(assetIds);
      const updatedSlotRecord: StoredSlotRecord = {
        ...slot,
        revision: nextRevision,
        jobState: nextJobState,
        currentVersionId: nextCurrentVersionId,
        candidateVersionId: null,
        updatedAt: now,
      };
      const view = toSlotView(updatedSlotRecord, versionById, assetById);

      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'REVIEW',
        targetId: slotId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: view,
        locationHeader: null,
        createdAt: now,
      });

      return view;
    });
  }

  async updateDesignContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: { readonly expectedContentVersion: number; readonly fields: DesignCopyFields },
  ): Promise<DesignContentView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({
      expectedContentVersion: input.expectedContentVersion,
      fields: input.fields,
    });

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const ownedGeneration = await tx.findOwnedGeneration(ownerUserId, campaignId, generationId);
      if (!ownedGeneration) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const generation = await tx.lockGeneration(ownedGeneration.id);
      if (!generation) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignContentView>(
        tx,
        ownerUserId,
        'CONTENT_WRITE',
        generationId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      const isAdaptive = readAdaptiveExecutionSnapshot(generation.plan) !== null;
      if (!isAdaptive && (!generation.settings.includeContent || generation.contentStatus === 'DISABLED')) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Marketing content is disabled for this generation.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (
        generation.contentStatus === 'QUEUED'
        || generation.contentStatus === 'RUNNING'
        || activeJobs.some(
          (job) =>
            job.operation === 'CAMPAIGN'
            || (job.operation === 'CONTENT_REGEN' && job.generationId === generation.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is modifying marketing content.',
        );
      }

      const latest = await tx.findLatestContentVersion(generation.id);
      const currentVersion = latest?.version ?? 0;
      if (input.expectedContentVersion !== currentVersion) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Content version does not match the current version.',
        );
      }

      const normalizedFields = normalizeMarketingCopyFields(input.fields);
      const factIds = latest ? [...latest.factIds] : [];
      assertMarketingCopyGrounded({
        fields: normalizedFields,
        factIds,
        approvedFacts: generation.frozenContext.approvedFacts,
        approvedProfile: generation.frozenContext.profile.facts,
        creativeBrief: generation.settings.creativeBrief ?? generation.frozenContext.settings.creativeBrief ?? null,
        mode: 'USER',
      });

      const now = this.now();
      const nextVersion = await tx.nextContentVersionNo(generation.id);
      const contentRecord: StoredContentVersionRecord = {
        id: randomUUID(),
        generationId: generation.id,
        version: nextVersion,
        source: 'USER',
        locale: generation.settings.locale,
        platform: generation.settings.platform,
        objective: generation.settings.objective,
        fields: {
          headline: normalizedFields.headline,
          caption: normalizedFields.caption,
          cta: normalizedFields.cta,
          hashtags: [...normalizedFields.hashtags],
        },
        factIds,
        promptDigest: null,
        invocationEvidence: null,
        createdBy: ownerUserId,
        createdAt: now,
      };
      await tx.insertContentVersion(contentRecord);
      await tx.updateGenerationOutcome({
        generationId: generation.id,
        initialOutcome: generation.initialOutcome,
        contentStatus: 'READY',
        updatedAt: now,
      });

      const view = toContentView(contentRecord);
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CONTENT_WRITE',
        targetId: generationId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: view,
        locationHeader: null,
        createdAt: now,
      });

      return view;
    });
  }

  async regenerateDesignContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: { readonly expectedContentVersion: number },
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({ expectedContentVersion: input.expectedContentVersion });

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const ownedGeneration = await tx.findOwnedGeneration(ownerUserId, campaignId, generationId);
      if (!ownedGeneration) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const generation = await tx.lockGeneration(ownedGeneration.id);
      if (!generation) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'CONTENT_REGEN',
        generationId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      const isAdaptive = readAdaptiveExecutionSnapshot(generation.plan) !== null;
      if (!isAdaptive && (!generation.settings.includeContent || generation.contentStatus === 'DISABLED')) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Marketing content is disabled for this generation.',
        );
      }
      if (!generation.plan || !generation.planDigest) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Generation plan is unavailable for content regeneration.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      const canStartAdaptiveFromDisabled = isAdaptive && generation.contentStatus === 'DISABLED';
      if (
        (!canStartAdaptiveFromDisabled && !REGENERABLE_COPY_STATUSES.includes(generation.contentStatus))
        || activeJobs.some(
          (job) =>
            job.operation === 'CAMPAIGN'
            || (job.operation === 'CONTENT_REGEN' && job.generationId === generation.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is already modifying marketing content.',
        );
      }

      const latest = await tx.findLatestContentVersion(generation.id);
      const currentVersion = latest?.version ?? 0;
      if (input.expectedContentVersion !== currentVersion) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Content version does not match the current version.',
        );
      }

      const now = this.now();
      await tx.updateGenerationOutcome({
        generationId: generation.id,
        initialOutcome: generation.initialOutcome,
        contentStatus: 'QUEUED',
        updatedAt: now,
      });

      const jobId = randomUUID();
      const job: StoredJobRecord = {
        id: jobId,
        campaignId: campaign.id,
        generationId: generation.id,
        slotId: null,
        operation: 'CONTENT_REGEN',
        state: 'QUEUED',
        stage: null,
        attempt: 0,
        maxAttempts: 2,
        revision: 1,
        simulated: this.aiSimulated,
        leaseToken: null,
        leaseExpiresAt: null,
        nextRunAt: null,
        resultAnalysisId: null,
        resultVersionId: null,
        errorCode: null,
        errorMessage: null,
        errorRetryable: null,
        requestId: null,
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
      };
      const inserted = await tx.insertJob(job);

      const accepted: DesignAcceptedView = {
        campaignId: campaign.id,
        jobId,
        generationId: generation.id,
        statusUrl: acceptedUrl(jobId),
        simulated: inserted?.simulated ?? job.simulated,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CONTENT_REGEN',
        targetId: generationId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return accepted;
    });
  }

  async listDesignContentVersions(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<DesignContentHistoryView> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const generation = await this.store.findGenerationById(campaign.id, generationId);
    if (!generation) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const [versions, activeJobs] = await Promise.all([
      this.store.listContentVersions(generation.id),
      this.store.findActiveJobs(campaign.id),
    ]);
    const activeCopyJob = activeJobs.find(
      (job) =>
        (job.operation === 'CONTENT_REGEN' || job.operation === 'CAMPAIGN')
        && job.generationId === generation.id,
    );
    return toContentHistoryView(generation, versions, activeCopyJob?.id ?? null);
  }

  async generateDesignAdaptiveContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: DesignAdaptiveContentGenerateInput,
  ): Promise<DesignAcceptedView> {
    assertValidIdempotencyKey(idempotencyKey);
    const rewriteIntent: MarketingCopyRewriteIntent =
      input.rewriteIntent && isMarketingCopyRewriteIntent(input.rewriteIntent)
        ? input.rewriteIntent
        : 'REGENERATE';
    const instruction = typeof input.instruction === 'string' && input.instruction.trim().length > 0
      ? input.instruction.trim()
      : null;
    const requestDigest = canonicalDigest({
      expectedContentVersion: input.expectedContentVersion,
      rewriteIntent,
      instruction,
    });

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const ownedGeneration = await tx.findOwnedGeneration(ownerUserId, campaignId, generationId);
      if (!ownedGeneration) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const generation = await tx.lockGeneration(ownedGeneration.id);
      if (!generation) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignAcceptedView>(
        tx,
        ownerUserId,
        'CONTENT_ADAPTIVE_GENERATE',
        generationId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      const isAdaptive = readAdaptiveExecutionSnapshot(generation.plan) !== null;
      if (!isAdaptive && (!generation.settings.includeContent || generation.contentStatus === 'DISABLED')) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Marketing content is disabled for this generation.',
        );
      }
      if (!generation.plan || !generation.planDigest) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Generation plan is unavailable for marketing content generation.',
        );
      }

      const activeJobs = await tx.findActiveJobs(campaign.id);
      const canStartAdaptiveFromDisabled = isAdaptive && generation.contentStatus === 'DISABLED';
      if (
        (!canStartAdaptiveFromDisabled && !REGENERABLE_COPY_STATUSES.includes(generation.contentStatus))
        || activeJobs.some(
          (job) =>
            job.operation === 'CAMPAIGN'
            || (job.operation === 'CONTENT_REGEN' && job.generationId === generation.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is already modifying marketing content.',
        );
      }

      const latest = await tx.findLatestContentVersion(generation.id);
      const currentVersion = latest?.version ?? 0;
      if (input.expectedContentVersion !== currentVersion) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Content version does not match the current version.',
        );
      }

      const now = this.now();
      await tx.updateGenerationOutcome({
        generationId: generation.id,
        initialOutcome: generation.initialOutcome,
        contentStatus: 'QUEUED',
        updatedAt: now,
      });

      const jobId = randomUUID();
      const job: StoredJobRecord = {
        id: jobId,
        campaignId: campaign.id,
        generationId: generation.id,
        slotId: null,
        operation: 'CONTENT_REGEN',
        state: 'QUEUED',
        stage: null,
        attempt: 0,
        maxAttempts: 2,
        revision: 1,
        simulated: this.aiSimulated,
        leaseToken: null,
        leaseExpiresAt: null,
        nextRunAt: null,
        resultAnalysisId: null,
        resultVersionId: null,
        errorCode: null,
        errorMessage: null,
        errorRetryable: null,
        requestId: encodeContentRegenRequestId(rewriteIntent, instruction),
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null,
      };
      const inserted = await tx.insertJob(job);

      const accepted: DesignAcceptedView = {
        campaignId: campaign.id,
        jobId,
        generationId: generation.id,
        statusUrl: acceptedUrl(jobId),
        simulated: inserted?.simulated ?? job.simulated,
      };
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CONTENT_ADAPTIVE_GENERATE',
        targetId: generationId,
        idempotencyKey,
        requestDigest,
        responseStatus: 202,
        responseBody: accepted,
        locationHeader: accepted.statusUrl,
        createdAt: now,
      });
      return accepted;
    });
  }

  async selectDesignContentVersion(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: DesignAdaptiveContentSelectVersionInput,
  ): Promise<DesignContentHistoryView> {
    assertValidIdempotencyKey(idempotencyKey);
    const requestDigest = canonicalDigest({
      expectedContentVersion: input.expectedContentVersion,
      contentVersionId: input.contentVersionId,
    });

    return this.store.transaction(async (tx) => {
      const campaign = await tx.lockOwnedCampaign(ownerUserId, campaignId);
      if (!campaign) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const ownedGeneration = await tx.findOwnedGeneration(ownerUserId, campaignId, generationId);
      if (!ownedGeneration) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      const generation = await tx.lockGeneration(ownedGeneration.id);
      if (!generation) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }

      const replay = await checkIdempotencyReplay<DesignContentHistoryView>(
        tx,
        ownerUserId,
        'CONTENT_SELECT_VERSION',
        generationId,
        idempotencyKey,
        requestDigest,
      );
      if (replay) return replay;

      const activeJobs = await tx.findActiveJobs(campaign.id);
      if (
        generation.contentStatus === 'QUEUED'
        || generation.contentStatus === 'RUNNING'
        || activeJobs.some(
          (job) =>
            job.operation === 'CAMPAIGN'
            || (job.operation === 'CONTENT_REGEN' && job.generationId === generation.id),
        )
      ) {
        throw new DesignDomainError(
          'DESIGN_JOB_ACTIVE',
          'An active job is modifying marketing content.',
        );
      }

      const latest = await tx.findLatestContentVersion(generation.id);
      const currentVersion = latest?.version ?? 0;
      if (input.expectedContentVersion !== currentVersion) {
        throw new DesignDomainError(
          'DESIGN_REVISION_CONFLICT',
          'Content version does not match the current version.',
        );
      }

      const target = await tx.findContentVersionById(generation.id, input.contentVersionId);
      if (!target) {
        throw new DesignDomainError('NOT_FOUND', 'Content version not found.');
      }

      const now = this.now();
      if (latest && target.id !== latest.id) {
        const nextVersion = await tx.nextContentVersionNo(generation.id);
        const restoredEvidence = {
          restoredFromVersionId: target.id,
          restoredFromVersion: target.version,
        } as unknown as StoredContentVersionRecord['invocationEvidence'];
        await tx.insertContentVersion({
          id: randomUUID(),
          generationId: generation.id,
          version: nextVersion,
          source: 'USER',
          locale: target.locale,
          platform: target.platform,
          objective: target.objective,
          fields: {
            headline: target.fields.headline,
            caption: target.fields.caption,
            cta: target.fields.cta,
            hashtags: [...target.fields.hashtags],
          },
          factIds: [...target.factIds],
          promptDigest: null,
          invocationEvidence: restoredEvidence,
          createdBy: ownerUserId,
          createdAt: now,
        });
        await tx.updateGenerationOutcome({
          generationId: generation.id,
          initialOutcome: generation.initialOutcome,
          contentStatus: 'READY',
          updatedAt: now,
        });
      }

      const versions = await tx.listContentVersions(generation.id);
      const history = toContentHistoryView(
        { ...generation, contentStatus: 'READY' },
        versions,
        null,
      );
      await tx.recordIdempotencyKey({
        id: randomUUID(),
        ownerUserId,
        operation: 'CONTENT_SELECT_VERSION',
        targetId: generationId,
        idempotencyKey,
        requestDigest,
        responseStatus: 200,
        responseBody: history,
        locationHeader: null,
        createdAt: now,
      });
      return history;
    });
  }

  async readDesignArtifact(ownerUserId: string, artifactId: string): Promise<DesignArtifactBytesView> {
    const record = await this.store.findOwnedDesignArtifact(ownerUserId, artifactId);
    if (!record) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    if (record.reviewState === 'REJECTED' || record.assetStatus !== 'ready') {
      throw new DesignDomainError(
        'DESIGN_ARTIFACT_NOT_ELIGIBLE',
        'Rejected or unavailable artifact cannot be streamed.',
      );
    }

    if (
      !SHA256_PATTERN.test(record.sha256)
      || record.sizeBytes < 1
      || record.sizeBytes > MAX_DESIGN_ARTIFACT_BYTES
    ) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Design artifact metadata failed integrity validation.',
        false,
      );
    }

    const bytes = await this.media.readAndVerifyPrivateBlob({
      storageKey: record.storageKey,
      mimeType: record.mimeType,
      expectedSha256: record.sha256,
    });
    if (bytes.byteLength !== record.sizeBytes) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Design artifact byte length does not match recorded size.',
        false,
      );
    }

    const ext = record.mimeType === 'image/webp' ? 'webp' : 'png';
    return {
      mime: record.mimeType,
      sha256: record.sha256,
      bytes,
      filename: `design-${record.effectiveRole}-v${record.version}.${ext}`,
    };
  }

  async prepareDesignExport(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    input: DesignExportSelection,
  ): Promise<DesignExportManifest> {
    const campaign = await this.store.findOwnedCampaign(ownerUserId, campaignId);
    if (!campaign) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }
    const generation = await this.store.findGenerationById(campaign.id, generationId);
    if (!generation) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    const slug = slugifyFilenameBase(generation.title);
    const exportedAssets: {
      readonly assetVersionId: string;
      readonly artifactId: string;
      readonly requestedRole: StoredSlotRecord['requestedRole'];
      readonly effectiveRole: StoredSlotRecord['effectiveRole'];
      readonly filename: string;
      readonly sha256: string;
    }[] = [];

    for (const assetVersionId of input.assetVersionIds) {
      const ctx = await this.store.findAssetVersionWithContext(assetVersionId);
      if (!ctx || ctx.ownerUserId !== ownerUserId) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      if (ctx.campaignId !== campaign.id || ctx.generationId !== generation.id) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Selected asset version does not belong to this generation.',
        );
      }
      if (
        ctx.version.reviewState !== 'APPROVED'
        || !ctx.version.exportEligible
        || ctx.assetStatus !== 'ready'
      ) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Only explicitly approved export-eligible assets can be exported.',
        );
      }

      const ext = ctx.assetMeta.mimeType === 'image/webp' ? 'webp' : 'png';
      exportedAssets.push({
        assetVersionId: ctx.version.id,
        artifactId: ctx.assetMeta.id,
        requestedRole: ctx.requestedRole,
        effectiveRole: ctx.effectiveRole,
        filename: `${slug}-${ctx.effectiveRole}-v${ctx.version.version}.${ext}`,
        sha256: ctx.assetMeta.sha256,
      });
    }

    let exportedCopy: DesignExportManifest['copy'] = null;
    if (input.contentVersionId !== null) {
      const contentCtx = await this.store.findContentVersionWithContext(input.contentVersionId);
      if (!contentCtx || contentCtx.ownerUserId !== ownerUserId) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
      if (contentCtx.campaignId !== campaign.id || contentCtx.content.generationId !== generation.id) {
        throw new DesignDomainError(
          'DESIGN_ARTIFACT_NOT_ELIGIBLE',
          'Selected content version does not belong to this generation.',
        );
      }
      exportedCopy = {
        contentVersionId: contentCtx.content.id,
        filename: `${slug}-copy-v${contentCtx.content.version}.txt`,
        text: formatExportCopyText(contentCtx.content),
      };
    }

    return {
      version: 1,
      campaignId: campaign.id,
      generationId: generation.id,
      generatedAt: this.now().toISOString(),
      assets: exportedAssets,
      copy: exportedCopy,
    };
  }

  private async buildCampaignView(
    ownerUserId: string,
    campaign: StoredCampaignRecord,
    readyMedia: readonly OwnedProductMediaRecord[],
    requestedGenerationId: string | undefined,
  ): Promise<DesignCampaignView> {
    const product = await this.store.findOwnedProduct(ownerUserId, campaign.projectId);
    if (!product) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    const latestAnalysis = await this.store.findLatestAnalysisForCampaign(campaign.id);
    const visualProfile = campaign.approvedVisualProfileId
      ? await this.store.findVisualProfileById(campaign.approvedVisualProfileId)
      : undefined;
    const confirmedAnalysis = visualProfile
      ? await this.store.findAnalysisById(campaign.id, visualProfile.analysisId)
      : undefined;

    const liveIdentity = computeLiveIdentity(campaign, product, readyMedia);
    const isCurrentConfirmation =
      campaign.state === 'READY'
      && visualProfile !== undefined
      && confirmedAnalysis !== undefined
      && liveIdentity.allReady
      && liveIdentity.digest === campaign.identityDigest
      && liveIdentity.digest === confirmedAnalysis.identityDigest;

    const eligibility = computeDesignEligibility({
      draftRevision: campaign.revision,
      identityDigest: liveIdentity.digest,
      confirmed: isCurrentConfirmation,
      analysisId: confirmedAnalysis?.id ?? latestAnalysis?.id ?? null,
      visualProfileId: isCurrentConfirmation ? visualProfile.id : null,
      settings: campaign.settings,
      selectedReferenceCount: liveIdentity.resolvedMedia.length,
      analyzedReferences: isCurrentConfirmation ? confirmedAnalysis.privateReferences : null,
      workerPolicy: this.workerPolicy,
    });

    const activeJobs = await this.store.findActiveJobs(campaign.id);
    let analysisJob = activeJobs.find((job) => job.operation === 'ANALYSIS');
    if (!analysisJob && campaign.state === 'DRAFT' && liveIdentity.allReady
        && liveIdentity.digest === campaign.identityDigest && liveIdentity.resolvedMedia.length > 0) {
      const latestJob = await this.store.findLatestAnalysisJob(campaign.id);
      if (latestJob && (latestJob.state === 'FAILED_RETRYABLE' || latestJob.state === 'FAILED_FINAL')) {
        const pinned = await this.store.listPinnedReferences('ANALYSIS', latestJob.id);
        const primaryId = campaign.primaryMediaId ?? liveIdentity.resolvedMedia[0].id;
        const sameReferences = pinned.length === liveIdentity.resolvedMedia.length
          && pinned.every((ref, index) => {
            const current = liveIdentity.resolvedMedia[index];
            return ref.mediaId === current.id && ref.sourceSha256 === current.sha256
              && ref.isPrimary === (current.id === primaryId);
          });
        if (sameReferences) analysisJob = latestJob;
      }
    }

    let generation: StoredGenerationRecord | undefined;
    if (requestedGenerationId !== undefined) {
      generation = await this.store.findGenerationById(campaign.id, requestedGenerationId);
      if (!generation) {
        throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      }
    } else {
      generation = await this.store.findLatestGenerationForCampaign(campaign.id);
    }

    let deliveryView: DesignDeliveryView | null = null;
    if (generation) {
      deliveryView = await this.buildDeliveryView(generation);
    }

    return {
      draft: toDraftView(campaign, visualProfile),
      references: readyMedia,
      analysis: latestAnalysis ? toAnalysisView(latestAnalysis) : null,
      analysisJobId: analysisJob?.id ?? null,
      eligibility,
      activeJobIds: activeJobs.map((job) => job.id),
      generation: deliveryView,
    };
  }

  private async buildDeliveryView(generation: StoredGenerationRecord): Promise<DesignDeliveryView> {
    const [primaryJob, slots, latestContent] = await Promise.all([
      this.store.findPrimaryJobForGeneration(generation.id),
      this.store.listSlotsByGeneration(generation.id),
      this.store.findLatestContentVersion(generation.id),
    ]);
    if (!primaryJob) {
      throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    }

    const versionIds: string[] = [];
    for (const slot of slots) {
      if (slot.currentVersionId) versionIds.push(slot.currentVersionId);
      if (slot.candidateVersionId) versionIds.push(slot.candidateVersionId);
    }
    const versions = await Promise.all(
      [...new Set(versionIds)].map((versionId) => this.store.findAssetVersionById(versionId)),
    );
    const versionById = new Map<string, StoredAssetVersionRecord>();
    const assetIds: string[] = [];
    for (const version of versions) {
      if (!version) continue;
      versionById.set(version.id, version);
      assetIds.push(version.artifactAssetId);
      if (version.thumbnailAssetId) assetIds.push(version.thumbnailAssetId);
    }
    const assetById = await this.store.findAssetsByIds(assetIds);

    const slotViews: DesignAssetSlotView[] = slots.map((slot) =>
      toSlotView(slot, versionById, assetById),
    );

    const liveOutcome = aggregateCampaignOutcome({
      cancelledRun: primaryJob.state === 'CANCELLED',
      slots: slots.map((slot) => ({
        jobState: slot.jobState,
        hasApprovedVersion: slot.currentVersionId !== null,
      })),
      contentStatus: generation.contentStatus,
    });

    return {
      id: generation.id,
      jobId: primaryJob.id,
      revision: generation.revision,
      outcome: liveOutcome,
      title: generation.title,
      settings: toWireSettings(generation.settings),
      assets: slotViews,
      content: latestContent ? toContentView(latestContent) : null,
      contentStatus: generation.contentStatus,
    };
  }

  private async validateGenerationPreconditions(
    tx: DesignGenerationTransaction,
    ownerUserId: string,
    campaign: StoredCampaignRecord,
    input: GenerateDesignCampaignInput,
    readyMedia: readonly OwnedProductMediaRecord[],
  ): Promise<{
    readonly admittedSlots: ReturnType<typeof validateGenerationAdmission>;
    readonly approvedProfile: DesignApprovedProfile;
    readonly visualProfile: StoredVisualProfileRecord;
    readonly eligibilityDigest: string;
  }> {
    if (input.expectedRevision !== campaign.revision) {
      throw new DesignDomainError(
        'DESIGN_REVISION_CONFLICT',
        'Draft revision does not match the current revision.',
      );
    }
    if (
      campaign.state !== 'READY'
      || !campaign.approvedProfileId
      || !campaign.approvedVisualProfileId
    ) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Confirm product information and analysis before generating.',
      );
    }

    const visualProfile = await tx.findVisualProfileById(campaign.approvedVisualProfileId);
    const approvedProfile = await tx.findApprovedProfileById(campaign.approvedProfileId);
    const baseProduct = await tx.findOwnedProduct(ownerUserId, campaign.projectId);
    if (!visualProfile || !approvedProfile || !baseProduct) {
      throw new DesignDomainError(
        'DESIGN_CONFIRMATION_INCOMPLETE',
        'Confirmed profile is incomplete or unavailable.',
      );
    }

    const confirmedAnalysis = await tx.findAnalysisById(campaign.id, visualProfile.analysisId);
    if (!confirmedAnalysis) {
      throw new DesignDomainError(
        'DESIGN_ANALYSIS_STALE',
        'Confirmed analysis is unavailable.',
      );
    }

    if (campaign.referenceIds.length < 1) {
      throw new DesignDomainError(
        'DESIGN_REFERENCE_REQUIRED',
        'Select at least one product reference before generating.',
      );
    }

    const liveIdentity = computeLiveIdentity(campaign, baseProduct, readyMedia);
    if (
      !liveIdentity.allReady
      || liveIdentity.digest !== campaign.identityDigest
      || liveIdentity.digest !== confirmedAnalysis.identityDigest
    ) {
      throw new DesignDomainError(
        'DESIGN_ANALYSIS_STALE',
        'Product information or selected references changed after analysis.',
      );
    }

    const eligibility = computeDesignEligibility({
      draftRevision: campaign.revision,
      identityDigest: liveIdentity.digest,
      confirmed: true,
      analysisId: confirmedAnalysis.id,
      visualProfileId: visualProfile.id,
      settings: campaign.settings,
      selectedReferenceCount: liveIdentity.resolvedMedia.length,
      analyzedReferences: confirmedAnalysis.privateReferences,
      workerPolicy: this.workerPolicy,
    });

    const admittedSlots = validateGenerationAdmission({
      draftRevision: campaign.revision,
      draftState: campaign.state,
      eligibility,
      request: input,
    });

    return {
      admittedSlots,
      approvedProfile,
      visualProfile,
      eligibilityDigest: eligibility.digest,
    };
  }

  private async prepareReferenceDerivatives(
    ownerUserId: string,
    projectId: string,
    referenceIds: readonly string[],
    primaryMediaId: string | null,
  ): Promise<readonly PreparedDerivative[]> {
    const slots = new Array<PreparedDerivative | undefined>(referenceIds.length);
    const createdForCleanup: PreparedDerivative[] = [];
    const concurrency = Math.max(1, Math.min(4, referenceIds.length));
    let nextIndex = 0;
    let firstError: unknown;

    try {
      await Promise.all(
        Array.from({ length: concurrency }, async () => {
          while (firstError === undefined) {
            const index = nextIndex;
            nextIndex += 1;
            if (index >= referenceIds.length) return;
            const mediaId = referenceIds[index]!;
            try {
              const loaded = await this.media.readOwnedMediaBytes(ownerUserId, mediaId);
              if (!loaded) {
                throw new DesignDomainError(
                  'DESIGN_REFERENCE_REQUIRED',
                  `Reference media ${mediaId} is missing or not ready.`,
                );
              }
              const derivative = await this.media.normalizeAnalysisDerivative(
                loaded.bytes,
                loaded.media.mediaType,
              );
              if (derivative.sizeBytes > MAX_DERIVATIVE_BYTES) {
                throw new DesignDomainError(
                  'VALIDATION_ERROR',
                  'Normalized reference exceeds 2 MiB limit.',
                );
              }
              const intent = await createPendingDesignAssetIntent({
                store: this.store,
                media: this.media,
                projectId,
                uploadedBy: ownerUserId,
                blobKind: 'DERIVATIVE',
                assetKind: 'design-derivative',
                mimeType: derivative.mime,
                sizeBytes: derivative.sizeBytes,
                width: derivative.width,
                height: derivative.height,
                sha256: derivative.derivativeSha256,
                createdAt: this.now(),
              });
              const item: PreparedDerivative = {
                media: loaded.media,
                ordinal: index + 1,
                isPrimary: mediaId === primaryMediaId,
                derivative,
                intent,
              };
              createdForCleanup.push(item);
              await this.media.storePrivateBlob({
                projectId,
                kind: 'DERIVATIVE',
                mime: derivative.mime,
                bytes: derivative.bytes,
                expectedSha256: derivative.derivativeSha256,
                storageKey: intent.storageKey,
              });
              slots[index] = item;
            } catch (error) {
              if (firstError === undefined) firstError = error;
              return;
            }
          }
        }),
      );
      if (firstError !== undefined) throw firstError;

      const prepared = slots.filter((item): item is PreparedDerivative => item !== undefined);
      const aggregateBytes = prepared.reduce((sum, item) => sum + item.derivative.sizeBytes, 0);
      if (aggregateBytes > MAX_AGGREGATE_DERIVATIVE_BYTES) {
        throw new DesignDomainError(
          'VALIDATION_ERROR',
          'Aggregate normalized references exceed 12 MiB limit.',
        );
      }
      return prepared;
    } catch (error) {
      await this.cleanupPreparedBlobs(createdForCleanup, 'prepare_derivative_failed');
      throw error;
    }
  }

  private async persistPinnedDerivatives(
    tx: DesignGenerationTransaction,
    scopeKind: 'ANALYSIS' | 'GENERATION',
    scopeId: string,
    projectId: string,
    uploadedBy: string,
    prepared: readonly PreparedDerivative[],
    createdAt: Date,
  ): Promise<void> {
    const records: StoredPinnedReferenceRecord[] = [];
    for (const item of prepared) {
      await tx.insertDesignAsset({
        assetId: item.intent.assetId,
        projectId,
        uploadedBy,
        storageKey: item.intent.storageKey,
        mimeType: item.derivative.mime,
        sizeBytes: item.derivative.sizeBytes,
        width: item.derivative.width,
        height: item.derivative.height,
        sha256: item.derivative.derivativeSha256,
        kind: 'design-derivative',
        provider: item.intent.provider,
        expectPending: item.intent.durable,
        createdAt,
      });
      records.push({
        id: randomUUID(),
        scopeKind,
        scopeId,
        ordinal: item.ordinal,
        mediaId: item.media.id,
        assetId: item.intent.assetId,
        sourceSha256: item.derivative.sourceSha256,
        derivativeSha256: item.derivative.derivativeSha256,
        mimeType: item.derivative.mime,
        width: item.derivative.width,
        height: item.derivative.height,
        sizeBytes: item.derivative.sizeBytes,
        isPrimary: item.isPrimary,
        storageKey: item.intent.storageKey,
        createdAt,
      });
    }
    await tx.insertPinnedReferences(records);
  }

  private async cleanupPreparedBlobs(
    prepared: readonly PreparedDerivative[],
    reason = 'derivative_admission_aborted',
  ): Promise<void> {
    for (const item of prepared) {
      await reconcileAndCleanupPendingAsset({
        store: this.store,
        media: this.media,
        intent: item.intent,
        reason,
        logger: this.logger,
      });
    }
  }
}

async function checkIdempotencyReplay<T>(
  tx: DesignGenerationTransaction,
  ownerUserId: string,
  operation: string,
  targetId: string,
  idempotencyKey: string,
  requestDigest: string,
): Promise<T | undefined> {
  const existing = await tx.findIdempotencyKey(ownerUserId, operation, targetId, idempotencyKey);
  if (!existing) return undefined;
  if (existing.requestDigest !== requestDigest) {
    throw new DesignDomainError(
      'IDEMPOTENCY_CONFLICT',
      'Idempotency-Key was already used with a different request payload.',
    );
  }
  return existing.responseBody as T;
}
