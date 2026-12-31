import type {
  DesignAnalysis,
  DesignArtifact,
  DesignAspectRatio,
  DesignConfigurationVersion,
  DesignContentStatus,
  DesignCopyFields,
  DesignEffectiveRole,
  DesignEligibility,
  DesignFactDecision,
  DesignHumanPresence,
  DesignJobOperation,
  DesignJobStage,
  DesignJobState,
  DesignOutcome,
  DesignProfileFieldChanges,
  DesignProfilePin,
  DesignProfileRevisionOutcome,
  DesignProgress,
  DesignRequestedRole,
  DesignReviewState,
  DesignSettings,
  DesignSlotState,
  DesignThemeId,
  ProfileRevisionClassification,
} from '../../domain/model';
import type {
  AdaptiveCampaignArtDirection,
  AdaptiveImagePlan,
  AdaptivePlanCompatibilityStatus,
  AdaptivePlanConfigurationSnapshot,
  AdaptivePlanStatus,
  AdaptivePlanTelemetry,
  AdaptivePlanValidationTrace,
  AdaptiveReferenceBinding,
  AdaptiveReferenceRankingResult,
  AdaptiveSubjectType,
  CompiledAdaptiveImagePrompt,
} from '../../domain/adaptive-planning';
import type { OwnedProductMediaRecord } from './media';

export interface DesignDraftView {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly revision: number;
  readonly state: 'DRAFT' | 'READY';
  readonly title: string;
  readonly referenceIds: readonly string[];
  readonly primaryMediaId: string | null;
  readonly settings: DesignSettings;
  readonly profile: DesignProfilePin | null;
}

export interface DesignAssetVersionView {
  readonly id: string;
  readonly version: number;
  readonly artifact: DesignArtifact;
  readonly thumbnail?: DesignArtifact;
  readonly reviewState: DesignReviewState;
  readonly exportEligible: boolean;
  readonly createdAt: string;
}

export interface DesignAssetSlotView {
  readonly id: string;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
  readonly revision: number;
  readonly jobState: DesignSlotState;
  readonly current: DesignAssetVersionView | null;
  readonly candidate: DesignAssetVersionView | null;
}

export interface DesignContentView {
  readonly id: string;
  readonly generationId: string;
  readonly version: number;
  readonly source: 'MODEL' | 'USER';
  readonly locale: 'vi-VN';
  readonly platform: 'instagram';
  readonly objective: 'awareness' | 'consideration';
  readonly headline: string;
  readonly caption: string;
  readonly cta: string;
  readonly hashtags: readonly string[];
  readonly factIds: readonly string[];
  readonly createdAt: string;
}

export interface DesignDeliveryView {
  readonly id: string;
  readonly jobId: string;
  readonly revision: number;
  readonly outcome: DesignOutcome | null;
  readonly title: string;
  readonly settings: DesignSettings;
  readonly assets: readonly DesignAssetSlotView[];
  readonly content: DesignContentView | null;
  readonly contentStatus: DesignContentStatus;
}

export interface DesignCampaignView {
  readonly draft: DesignDraftView;
  readonly references: readonly OwnedProductMediaRecord[];
  readonly analysis: DesignAnalysis | null;
  readonly analysisJobId: string | null;
  readonly eligibility: DesignEligibility;
  readonly activeJobIds: readonly string[];
  readonly generation: DesignDeliveryView | null;
}

export interface DesignAcceptedView {
  readonly campaignId: string;
  readonly jobId: string;
  readonly generationId: string | null;
  readonly statusUrl: string;
  readonly simulated: boolean;
}

export interface DesignConfirmedView {
  readonly profile: DesignProfilePin;
  readonly draftRevision: number;
}

export interface DesignAssetWorkView {
  readonly id: string;
  readonly slotId: string;
  readonly attempt: number;
  readonly state: DesignSlotState;
  readonly error?: {
    readonly code: string;
    readonly message: string;
    readonly details: Record<string, unknown>;
    readonly requestId: string;
    readonly retryable?: boolean;
  };
}

export interface DesignJobView {
  readonly id: string;
  readonly campaignId: string;
  readonly operation: DesignJobOperation;
  readonly generationId: string | null;
  readonly state: DesignJobState;
  readonly stage: DesignJobStage | null;
  readonly attempt: number;
  readonly revision: number;
  readonly simulated: boolean;
  readonly updatedAt: string;
  readonly progress?: DesignProgress;
  readonly assets?: readonly DesignAssetWorkView[];
  readonly contentStatus?: DesignContentStatus;
  readonly outcome?: DesignOutcome;
  readonly analysisId?: string;
  readonly resultVersionId?: string;
  readonly error?: {
    readonly code: string;
    readonly message: string;
    readonly details: Record<string, unknown>;
    readonly requestId: string;
    readonly retryable?: boolean;
  };
}

export interface DesignExportSelection {
  readonly assetVersionIds: readonly string[];
  readonly contentVersionId: string | null;
}

export interface DesignExportManifest {
  readonly version: 1;
  readonly campaignId: string;
  readonly generationId: string;
  readonly generatedAt: string;
  readonly assets: readonly {
    readonly assetVersionId: string;
    readonly artifactId: string;
    readonly requestedRole: DesignRequestedRole;
    readonly effectiveRole: DesignEffectiveRole;
    readonly filename: string;
    readonly sha256: string;
  }[];
  readonly copy: {
    readonly contentVersionId: string;
    readonly filename: string;
    readonly text: string;
  } | null;
}

export interface PatchDesignDraftInput {
  readonly expectedRevision: number;
  readonly title?: string;
  readonly referenceIds?: readonly string[];
  readonly primaryMediaId?: string | null;
  readonly settings?: DesignSettings;
}

export interface ConfirmDesignProductInput {
  readonly expectedRevision: number;
  readonly analysisId: string;
  readonly decisions: readonly DesignFactDecision[];
}

export interface ReviseDesignProductProfileInput {
  readonly expectedRevision: number;
  readonly baseProfileId: string;
  readonly baseProfileVersion: number;
  readonly confirm: true;
  readonly changes: DesignProfileFieldChanges;
}

export interface DesignProfileRevisionResultView {
  readonly outcome: DesignProfileRevisionOutcome;
  readonly classification: ProfileRevisionClassification;
  readonly reanalyzeRequired: boolean;
  readonly changedFields: readonly ('name' | 'brand' | 'category' | 'productType' | 'summary' | 'benefits')[];
  readonly reason: string | null;
  readonly profile: DesignProfilePin;
  readonly draftRevision: number;
  readonly approvedFacts: {
    readonly name: string;
    readonly brand: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly summary: string;
    readonly productType: string | null;
    readonly benefits: readonly string[];
  };
}

export interface GenerateDesignCampaignInput {
  readonly expectedRevision: number;
  readonly eligibilityDigest: string;
  readonly acceptedFallbackRoles: readonly DesignRequestedRole[];
}

export interface DesignArtifactBytesView {
  readonly mime: 'image/png' | 'image/webp';
  readonly sha256: string;
  readonly bytes: Uint8Array;
  readonly filename?: string;
}

export interface DesignProductIntelligenceView {
  readonly schemaVersion: 'product-intelligence.v1' | 'product-intelligence.v2';
  readonly campaignId: string;
  readonly analysisId: string;
  readonly productIdentity: {
    readonly consistency: 'MATCH' | 'CONFLICT' | 'INSUFFICIENT_EVIDENCE';
    readonly consistencyNote: string;
    readonly visibleLabelText?: string;
    readonly visibleVolume?: string;
    readonly mismatchDetails?: string;
    readonly unknownFields: readonly string[];
  } | null;
  readonly visualDna: {
    readonly observations: readonly {
      readonly id: string;
      readonly group:
        | 'geometry_silhouette'
        | 'packaging_anatomy'
        | 'label_anatomy'
        | 'color_identity'
        | 'material_appearance'
        | 'product_texture'
        | 'distinctive_features';
      readonly attribute: string;
      readonly value: string;
      readonly status: 'OBSERVED' | 'INFERRED' | 'UNKNOWN';
      readonly evidence: readonly {
        readonly mediaId: string;
        readonly observation: string;
        readonly region?: string;
      }[];
      readonly linkedFactId?: string;
    }[];
    readonly unknownAttributes: readonly string[];
  } | null;
  readonly fidelityConstraints: {
    readonly locked: readonly {
      readonly id: string;
      readonly attribute: string;
      readonly requirement: string;
      readonly avoid: string;
      readonly reason: string;
      readonly status: 'PROPOSED';
      readonly sourceObservationIds: readonly string[];
      readonly sourceFactIds: readonly string[];
    }[];
    readonly flexible: readonly {
      readonly id: string;
      readonly attribute: string;
      readonly guidance: string;
      readonly condition: string;
      readonly reason: string;
      readonly status: 'PROPOSED';
      readonly sourceObservationIds: readonly string[];
      readonly sourceFactIds: readonly string[];
    }[];
  } | null;
  readonly photographyIntelligence: readonly {
    readonly id: string;
    readonly aspect:
      | 'lighting'
      | 'reflection_management'
      | 'camera_angle'
      | 'contrast_readability'
      | 'composition';
    readonly relevantObservation: string;
    readonly recommendation: string;
    readonly reason: string;
    readonly status: 'PROPOSED';
    readonly sourceObservationIds: readonly string[];
    readonly sourceFactIds: readonly string[];
  }[] | null;
}

export interface DesignAdaptiveConfigurationInput {
  readonly expectedRevision: number;
  readonly configurationVersion: DesignConfigurationVersion;
  readonly themeId: DesignThemeId;
  readonly imageCount: number;
  readonly aspectRatio: DesignAspectRatio;
  readonly humanPresence?: DesignHumanPresence;
  readonly creativeBrief?: string;
  readonly includeContent?: boolean;
  readonly approvedProductProfileId?: string | null;
}

export interface DesignAdaptiveConfigurationView {
  readonly campaignId: string;
  readonly draftRevision: number;
  readonly state: 'CONFIGURING' | 'CONFIGURATION_READY';
  readonly configurationVersion: DesignConfigurationVersion;
  readonly themeId: DesignThemeId;
  readonly imageCount: number;
  readonly aspectRatio: DesignAspectRatio;
  readonly supportedAspectRatios: readonly DesignAspectRatio[];
  readonly pendingAspectRatios: readonly ('4:5' | '9:16')[];
  readonly humanPresence: DesignHumanPresence;
  readonly creativeBrief: string;
  readonly includeContent: boolean;
  readonly approvedProductProfileId: string | null;
  readonly profileBindingStatus: 'CURRENT' | 'STALE' | 'MISSING';
  readonly planningStatus: 'PENDING_S2_P02_PLANNER';
  readonly persisted: boolean;
  readonly configuredAt: string | null;
}

export interface CreateDesignAdaptivePlanInput {
  readonly expectedRevision: number;
}

export interface ConfirmDesignAdaptivePlanInput {
  readonly expectedRevision: number;
  readonly planId: string;
  readonly expectedPlanDigest: string;
}

export interface GenerateDesignAdaptiveCampaignInput {
  readonly expectedRevision: number;
  readonly planId: string;
  readonly expectedPlanRevision: number;
  readonly expectedPlanDigest: string;
}

export interface DesignAdaptiveAssetRefineInput {
  readonly expectedSlotRevision: number;
  readonly refinementIntent:
    | 'ANATOMY_REFINEMENT'
    | 'PRODUCT_FIDELITY_REFINEMENT'
    | 'FEEDBACK_GUIDED_CORRECTION'
    | 'SAME_CONCEPT_VARIATION';
  readonly sourceOutputAssetVersionId?: string | null;
  readonly userReportedIssue?: string | null;
}

export interface DesignAdaptiveAssetRefinePreviewInput {
  readonly sourceOutputAssetVersionId?: string | null;
  readonly userReportedIssue: string;
}

export interface DesignAdaptiveAssetRefinePreviewView {
  readonly supported: boolean;
  readonly rejectionCode:
    | 'EMPTY_OR_TOO_VAGUE'
    | 'MULTIPLE_INTERVENTIONS_REQUESTED'
    | 'CONFLICTS_WITH_LOCKED_IDENTITY'
    | 'CONFLICTS_WITH_CONCEPT'
    | 'INSUFFICIENT_EVIDENCE'
    | 'UNSUPPORTED_FEEDBACK'
    | 'PROMPT_BYTE_BUDGET_EXCEEDED'
    | null;
  readonly rejectionReason: string | null;
  readonly defectCategory:
    | 'EXTRA_OR_DUPLICATE_PART'
    | 'WRONG_OBJECT_COUNT'
    | 'COLOR_OR_MATERIAL_DRIFT'
    | 'UNNATURAL_HAND_POSE'
    | 'LABEL_OCCLUSION_OR_DISTORTION'
    | 'UNWANTED_BACKGROUND_PROP'
    | null;
  readonly defectCategoryLabelVi: string | null;
  readonly interpretedSummaryVi: string | null;
  readonly packagingStatePreserved: 'OPEN_DISPENSING' | 'CLOSED_INTACT' | 'UNSPECIFIED' | null;
  readonly seedPolicy: 'LOCKED_TO_SOURCE_VERSION' | 'NEW_VARIATION_SEED';
  readonly effectiveSeed: number;
  readonly originalPromptHash: string;
  readonly compiledPromptHash: string | null;
  readonly promptBytes: number | null;
  readonly maxPromptBytes: number;
  readonly executionDisclosure: string;
}

export interface DesignAdaptiveAssetSelectVersionInput {
  readonly expectedSlotRevision: number;
  readonly assetVersionId: string;
  readonly decision: 'KEEP_CURRENT' | 'USE_VERSION';
}

export type DesignContentRewriteIntentView =
  | 'REGENERATE'
  | 'SHORTER'
  | 'MORE_ENGAGING'
  | 'MORE_PREMIUM'
  | 'MORE_NATURAL';

export interface DesignAdaptiveContentGenerateInput {
  readonly expectedContentVersion: number;
  readonly rewriteIntent?: DesignContentRewriteIntentView;
  readonly instruction?: string | null;
}

export interface DesignAdaptiveContentSelectVersionInput {
  readonly expectedContentVersion: number;
  readonly contentVersionId: string;
}

export interface DesignContentVersionItemView {
  readonly id: string;
  readonly version: number;
  readonly source: 'MODEL' | 'USER';
  readonly locale: 'vi-VN';
  readonly platform: 'instagram';
  readonly objective: 'awareness' | 'consideration';
  readonly fields: DesignCopyFields;
  readonly factIds: readonly string[];
  readonly rewriteIntent: DesignContentRewriteIntentView | null;
  readonly restoredFromVersion: number | null;
  readonly provider: string | null;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly simulated: boolean;
  readonly usage: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
  } | null;
  readonly latencyMs: number | null;
  readonly createdAt: string;
}

export interface DesignContentHistoryView {
  readonly generationId: string;
  readonly contentStatus: DesignContentStatus;
  readonly latestVersion: number;
  readonly activeJobId: string | null;
  readonly versions: readonly DesignContentVersionItemView[];
}

export interface DesignAdaptiveAssetVersionView {
  readonly versionId: string;
  readonly version: number;
  readonly kind: 'ORIGINAL' | 'REFINED' | 'VARIATION';
  readonly refinementIntent:
    | 'ANATOMY_REFINEMENT'
    | 'PRODUCT_FIDELITY_REFINEMENT'
    | 'FEEDBACK_GUIDED_CORRECTION'
    | 'SAME_CONCEPT_VARIATION'
    | null;
  readonly interventionMode:
    | 'BASELINE_V3_1'
    | 'STRUCTURED_INTERACTION_ONLY'
    | 'EARLY_ATTRIBUTE_ANCHORING_ONLY'
    | 'COMBINED_EVIDENCE_CONDITIONED'
    | 'FEEDBACK_GUIDED_ONLY'
    | null;
  readonly compilerVersion: string;
  readonly promptHash: string;
  readonly originalPromptHash: string;
  readonly seed: number;
  readonly originalSeed: number;
  readonly seedPolicy?: 'LOCKED_TO_SOURCE_VERSION' | 'NEW_VARIATION_SEED' | null;
  readonly sourceVersionId: string | null;
  readonly userReportedIssue: string | null;
  readonly feedbackCategory?:
    | 'EXTRA_OR_DUPLICATE_PART'
    | 'WRONG_OBJECT_COUNT'
    | 'COLOR_OR_MATERIAL_DRIFT'
    | 'UNNATURAL_HAND_POSE'
    | 'LABEL_OCCLUSION_OR_DISTORTION'
    | 'UNWANTED_BACKGROUND_PROP'
    | null;
  readonly appliedFeedbackSummary?: string | null;
  readonly reviewState: DesignReviewState;
  readonly isSelected: boolean;
  readonly isCandidate: boolean;
  readonly createdAt: string;
  readonly artifact: {
    readonly id: string;
    readonly mime: 'image/png' | 'image/webp';
    readonly sizeBytes: number;
    readonly sha256: string;
    readonly width: number;
    readonly height: number;
  };
}

export interface DesignAdaptiveRefinementOptionView {
  readonly intent:
    | 'ANATOMY_REFINEMENT'
    | 'PRODUCT_FIDELITY_REFINEMENT'
    | 'FEEDBACK_GUIDED_CORRECTION'
    | 'SAME_CONCEPT_VARIATION';
  readonly supported: boolean;
  readonly applicabilityStatus:
    | 'APPLICABLE'
    | 'NOT_APPLICABLE'
    | 'INSUFFICIENT_EVIDENCE'
    | 'CONFLICTING_CONCEPT';
  readonly label: string;
  readonly proposedChangeSummary: string;
  readonly reason: string;
}

export interface DesignAdaptiveGenerationExecutionItemView {
  readonly imagePlanId: string;
  readonly slotId: string;
  readonly slotRevision: number;
  readonly ordinal: number;
  readonly subjectType: AdaptiveSubjectType;
  readonly concept: string;
  readonly title: string;
  readonly description: string;
  readonly compiledPromptHash: string;
  readonly compiledPromptBytes: number;
  readonly referenceBindings: readonly AdaptiveReferenceBinding[];
  readonly jobState: DesignSlotState;
  readonly attemptCount: number;
  readonly latestAttemptId: string | null;
  readonly workerRemoteId: string | null;
  readonly activeRetryJobId: string | null;
  readonly outputAssetVersionId: string | null;
  readonly reviewState: DesignReviewState | null;
  readonly artifact: {
    readonly id: string;
    readonly mime: 'image/png' | 'image/webp';
    readonly sizeBytes: number;
    readonly sha256: string;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
  } | null;
  readonly canRetry: boolean;
  readonly canRefine?: boolean;
  readonly selectedVersionId?: string | null;
  readonly candidateVersionId?: string | null;
  readonly lastRegenerationError?: {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
  } | null;
  readonly versions?: readonly DesignAdaptiveAssetVersionView[];
  readonly refinementOptions?: readonly DesignAdaptiveRefinementOptionView[];
}

export interface DesignAdaptiveGenerationExecutionView {
  readonly schemaVersion: 'adaptive-execution-view.v1';
  readonly campaignId: string;
  readonly generationId: string;
  readonly jobId: string;
  readonly jobState: DesignJobState;
  readonly planId: string;
  readonly planRevision: number;
  readonly planDigest: string;
  readonly productProfileVersionId: string;
  readonly compilerVersion: string;
  readonly themeId: DesignThemeId;
  readonly aspectRatio: DesignAspectRatio;
  readonly width: number;
  readonly height: number;
  readonly workerProfileId: string | null;
  readonly simulated: boolean;
  readonly outcome: DesignOutcome | null;
  readonly admittedAt: string;
  readonly progress: {
    readonly total: number;
    readonly completed: number;
    readonly failed: number;
    readonly cancelled: number;
    readonly pending: number;
  };
  readonly items: readonly DesignAdaptiveGenerationExecutionItemView[];
}

export interface DesignAdaptiveCampaignPlanView {
  readonly campaignId: string;
  readonly draftRevision: number;
  readonly status: AdaptivePlanStatus;
  readonly compatibilityStatus: AdaptivePlanCompatibilityStatus | 'NOT_APPLICABLE';
  readonly staleReasons: readonly string[];
  readonly planId: string | null;
  readonly planRevision: number | null;
  readonly planDigest: string | null;
  readonly trustedContextVersion: string | null;
  readonly plannerPromptVersion: string | null;
  readonly compilerVersion: string | null;
  readonly configurationSnapshot: AdaptivePlanConfigurationSnapshot | null;
  readonly artDirection: AdaptiveCampaignArtDirection | null;
  readonly imagePlans: readonly AdaptiveImagePlan[];
  readonly compiledPrompts: readonly CompiledAdaptiveImagePrompt[];
  readonly referenceRankings: readonly AdaptiveReferenceRankingResult[];
  readonly validationTrace: AdaptivePlanValidationTrace | null;
  readonly telemetry: AdaptivePlanTelemetry | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly createdAt: string | null;
  readonly updatedAt: string | null;
  readonly confirmedAt: string | null;
  readonly historyCount: number;
}

/**
 * Inbound HTTP service port covering Design Generation public operations.
 */
export interface DesignGenerationService {
  ensureDesignCampaign(
    ownerUserId: string,
    projectId: string,
  ): Promise<{ readonly created: boolean; readonly campaign: DesignCampaignView }>;
  readDesignCampaign(
    ownerUserId: string,
    projectId: string,
    generationId?: string,
  ): Promise<DesignCampaignView>;
  readDesignAdaptiveConfiguration(
    ownerUserId: string,
    campaignId: string,
  ): Promise<DesignAdaptiveConfigurationView>;
  saveDesignAdaptiveConfiguration(
    ownerUserId: string,
    campaignId: string,
    input: DesignAdaptiveConfigurationInput,
  ): Promise<DesignAdaptiveConfigurationView>;
  readDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
  ): Promise<DesignAdaptiveCampaignPlanView>;
  createDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: CreateDesignAdaptivePlanInput,
  ): Promise<DesignAdaptiveCampaignPlanView>;
  confirmDesignAdaptivePlan(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ConfirmDesignAdaptivePlanInput,
  ): Promise<DesignAdaptiveCampaignPlanView>;
  generateDesignAdaptiveCampaign(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: GenerateDesignAdaptiveCampaignInput,
  ): Promise<DesignAcceptedView>;
  readDesignAdaptiveGenerationExecution(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<DesignAdaptiveGenerationExecutionView>;
  previewDesignAdaptiveAssetRefinement(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    input: DesignAdaptiveAssetRefinePreviewInput,
  ): Promise<DesignAdaptiveAssetRefinePreviewView>;
  refineDesignAdaptiveAsset(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: DesignAdaptiveAssetRefineInput,
  ): Promise<DesignAcceptedView>;
  selectDesignAdaptiveAssetVersion(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: DesignAdaptiveAssetSelectVersionInput,
  ): Promise<DesignAdaptiveGenerationExecutionView>;
  readDesignProductIntelligence(
    ownerUserId: string,
    campaignId: string,
    analysisId: string,
  ): Promise<DesignProductIntelligenceView>;
  readDesignConfirmedProductIntelligence(
    ownerUserId: string,
    campaignId: string,
    visualProfileId: string,
  ): Promise<DesignProductIntelligenceView>;
  updateDesignDraft(
    ownerUserId: string,
    campaignId: string,
    input: PatchDesignDraftInput,
  ): Promise<DesignDraftView>;
  analyzeDesignProduct(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: { readonly expectedRevision: number },
  ): Promise<DesignAcceptedView>;
  confirmDesignProduct(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ConfirmDesignProductInput,
  ): Promise<DesignConfirmedView>;
  reviseDesignProductProfile(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: ReviseDesignProductProfileInput,
  ): Promise<DesignProfileRevisionResultView>;
  generateDesignCampaign(
    ownerUserId: string,
    campaignId: string,
    idempotencyKey: string,
    input: GenerateDesignCampaignInput,
  ): Promise<DesignAcceptedView>;
  readDesignJob(ownerUserId: string, jobId: string): Promise<DesignJobView>;
  retryDesignJob(
    ownerUserId: string,
    jobId: string,
    idempotencyKey: string,
  ): Promise<DesignAcceptedView>;
  cancelDesignJob(
    ownerUserId: string,
    jobId: string,
    idempotencyKey: string,
  ): Promise<{ readonly alreadyCancelled: boolean; readonly accepted: DesignAcceptedView }>;
  regenerateDesignAsset(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    slotId: string,
    idempotencyKey: string,
    input: { readonly expectedSlotRevision: number },
  ): Promise<DesignAcceptedView>;
  reviewDesignAsset(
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
  ): Promise<DesignAssetSlotView>;
  updateDesignContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: { readonly expectedContentVersion: number; readonly fields: DesignCopyFields },
  ): Promise<DesignContentView>;
  regenerateDesignContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: { readonly expectedContentVersion: number },
  ): Promise<DesignAcceptedView>;
  listDesignContentVersions(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
  ): Promise<DesignContentHistoryView>;
  generateDesignAdaptiveContent(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: DesignAdaptiveContentGenerateInput,
  ): Promise<DesignAcceptedView>;
  selectDesignContentVersion(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    idempotencyKey: string,
    input: DesignAdaptiveContentSelectVersionInput,
  ): Promise<DesignContentHistoryView>;
  readDesignArtifact(ownerUserId: string, artifactId: string): Promise<DesignArtifactBytesView>;
  prepareDesignExport(
    ownerUserId: string,
    campaignId: string,
    generationId: string,
    input: DesignExportSelection,
  ): Promise<DesignExportManifest>;
}

/**
 * Background orchestrator & recovery port for Design Generation jobs.
 */
export interface DesignJobOrchestratorPort {
  processNext(): Promise<boolean>;
  recoverInterruptedJobs(now?: Date): Promise<number>;
}
