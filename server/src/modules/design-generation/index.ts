export {
  MARKETING_COPY_GROUNDING_REVISION,
  MARKETING_COPY_MAX_OUTPUT_TOKENS,
  MARKETING_COPY_REWRITE_INTENTS,
  MARKETING_COPY_REWRITE_INTENT_LABELS_VI,
  MARKETING_COPY_V2_PROMPT_SHA256,
  MARKETING_COPY_V2_PROMPT_VERSION,
  MARKETING_COPY_V2_SYSTEM_PROMPT,
  buildMarketingCopyProviderInput,
  countMarketingCopyWords,
  countVietnameseWords,
  decodeContentRegenRequestId,
  encodeContentRegenRequestId,
  extractStructuredBriefHints,
  isMarketingCopyRewriteIntent,
  normalizeMarketingCopyFields,
  normalizeMarketingCopyHashtags,
  resolveFullProductName,
  resolveMarketingBriefContext,
  sanitizeProviderMarketingCopyPayload,
} from './domain/marketing-copy';
export type {
  AdaptiveMarketingCopyProviderPayload,
  MarketingCopyRewriteIntent,
  ResolvedMarketingBriefContext,
  StructuredBriefHints,
} from './domain/marketing-copy';
export {
  EVIDENCE_CONDITIONED_COMPILER_VERSION,
  INTERACTION_SPEC_VERSION,
  PRODUCT_ATTRIBUTE_ANCHOR_VERSION,
  PROMPT_REFINEMENT_SPEC_VERSION,
  buildProductAttributeAnchorSpec,
  buildStructuredInteractionSpec,
  compileEvidenceConditionedPrompt,
  evaluateStructuredInteractionApplicability,
} from './domain/evidence-conditioned-compiler';
export type {
  AnchoredProductAttribute,
  ApplicabilityDecision,
  EvidenceAttributeInput,
  EvidenceCompilerInterventionMode,
  EvidenceConditionedCompileInput,
  EvidenceConditionedCompileResult,
  ProductAttributeAnchorSpec,
  RefinementApplicabilityStatus,
  StructuredInteractionHandSpec,
  StructuredInteractionSpec,
} from './domain/evidence-conditioned-compiler';
export {
  FEEDBACK_CATEGORY_LABELS_VI,
  FEEDBACK_CORRECTION_SPEC_VERSION,
  FEEDBACK_EXECUTION_DISCLOSURE_VI,
  SUPPORTED_FEEDBACK_DEFECT_CATEGORIES,
  interpretUserFeedbackForRegeneration,
  normalizeFeedbackText,
} from './domain/feedback-correction';
export type {
  FeedbackDefectCategory,
  FeedbackInterpretationFailure,
  FeedbackInterpretationResult,
  FeedbackInterpretationSuccess,
  FeedbackPackagingState,
  FeedbackRejectionCode,
  StructuredFeedbackCorrection,
} from './domain/feedback-correction';
export {
  ADAPTIVE_EXECUTION_PROVENANCE_VERSION,
  ADAPTIVE_EXECUTION_SNAPSHOT_VERSION,
  ADAPTIVE_SLOT_STORAGE_KEYS,
  TARGETED_REGENERATION_PROVENANCE_VERSION,
  assertWorkerSupportsAdaptivePlan,
  buildAdaptiveExecutionSnapshot,
  buildAdaptiveImageSpecFromSnapshot,
  buildTargetedRegenerationPlan,
  evaluateAdaptiveRefinementOptions,
  previewFeedbackGuidedRegeneration,
  readAdaptiveExecutionSnapshot,
  resolveAdaptiveAspectRatioDimensions,
  storageSlotRoleForOrdinal,
} from './domain/adaptive-execution';
export type {
  AdaptiveExecutionImageSnapshot,
  AdaptiveExecutionOwnedReference,
  AdaptiveExecutionPinnedReference,
  AdaptiveExecutionSnapshot,
  AdaptiveRefinementOption,
  AdaptiveWorkerCapabilityLimits,
  EffectiveRegenerationConfig,
  FeedbackGuidedRegenerationPreview,
  TargetedRegenerationIntent,
  TargetedRegenerationPlan,
  TargetedRegenerationSeedPolicy,
} from './domain/adaptive-execution';
export {
  ADAPTIVE_CONFIGURATION_VERSION,
  ADAPTIVE_DEFAULT_HUMAN_PRESENCE,
  ADAPTIVE_DEFAULT_IMAGE_COUNT,
  ADAPTIVE_MAX_CREATIVE_BRIEF_LENGTH,
  ADAPTIVE_MAX_IMAGE_COUNT,
  ADAPTIVE_MIN_IMAGE_COUNT,
  ADAPTIVE_STUDIO_CONCEPTUAL_STATES,
  PENDING_DESIGN_ASPECT_RATIOS,
  SUPPORTED_DESIGN_ASPECT_RATIOS,
  buildTrustedProductIntelligenceBoundary,
  isAdaptiveSettings,
  validateAndNormalizeDesignSettings,
} from './domain/adaptive-configuration';
export {
  ADAPTIVE_THEME_CATALOG,
  getAdaptiveThemeMetadata,
} from './domain/adaptive-theme-catalog';
export type {
  AdaptiveThemeMetadata,
  AdaptiveThemePaletteSwatch,
} from './domain/adaptive-theme-catalog';
export {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_CAMPAIGN_PLANNER_PROMPT_VERSION,
  ADAPTIVE_CAMPAIGN_PLANNER_SYSTEM_PROMPT,
  ADAPTIVE_COMPILER_FINGERPRINT,
  ADAPTIVE_COMPILER_TEMPLATE_VERSION,
  ADAPTIVE_COMPILER_VERSION,
  ADAPTIVE_COMPOSITION_STRATEGIES,
  ADAPTIVE_CREATIVE_INTENTIONS,
  ADAPTIVE_PLAN_OUTPUT_SCHEMA_VERSION,
  ADAPTIVE_PLAN_RECORD_VERSION,
  ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
  ADAPTIVE_PLANNING_CONTEXT_VERSION,
  ADAPTIVE_PRODUCT_INTERACTIONS,
  ADAPTIVE_SUBJECT_TYPES,
  ADAPTIVE_VISUAL_TECHNIQUES,
  VERIFIED_FLUX_WORKER_LIMITS,
  buildAdaptivePlanConfigurationSnapshot,
  buildAdaptivePlanningContext,
  buildCompactPlannerProviderInput,
  compileAdaptiveImagePrompt,
  computeAdaptivePlanCompatibilityDigest,
  detectCreativeBriefConflicts,
  evaluateAdaptivePlanCompatibility,
  evaluateAdaptivePlanDiversity,
  generateDeterministicBaselineAdaptivePlan,
  normalizeAndValidateAdaptivePlanOutput,
  rankAdaptivePlanReferences,
  utf8Bytes,
} from './domain/adaptive-planning';
export type {
  AdaptiveCampaignArtDirection,
  AdaptiveCompositionStrategy,
  AdaptiveCreativeIntention,
  AdaptiveCreativeProfile,
  AdaptivePlanDiversityWarning,
  AdaptiveImagePlan,
  AdaptivePlanCompatibilityStatus,
  AdaptivePlanConfigurationSnapshot,
  AdaptivePlanConflictNotice,
  AdaptivePlanDiversityReport,
  AdaptivePlannerOutput,
  AdaptivePlanningContext,
  AdaptivePlanStatus,
  AdaptivePlanTelemetry,
  AdaptivePlanValidationTrace,
  AdaptiveProductInteraction,
  AdaptivePromptCompilationTrace,
  AdaptivePromptSection,
  AdaptiveRankableReferenceInput,
  AdaptiveReferenceBinding,
  AdaptiveReferenceRankingResult,
  AdaptiveSubjectType,
  AdaptiveVisualTechnique,
  CompiledAdaptiveImagePrompt,
  PersistedAdaptiveCampaignPlanRecord,
} from './domain/adaptive-planning';
export type {
  AdaptiveCampaignPlannerInput,
  AdaptiveCampaignPlannerResult,
} from './application/ports/ai';
export { DESIGN_HUMAN_PRESENCE_VALUES } from './domain/model';
export type { DesignHumanPresence } from './domain/model';
export type {
  AdaptiveStudioConceptualState,
  ExcludedDerivedPlanningItem,
  PlanningDerivedValidityStatus,
  ProductIntelligencePlanningBoundary,
  ValidateAdaptiveSettingsContext,
} from './domain/adaptive-configuration';
export { CampaignWorkspaceService } from './application/use-cases/campaign-workspace';
export { PostgresCampaignWorkspaceRepository } from './adapters/outbound/persistence/postgres-campaign-workspace';
export { registerDesignGenerationRoutes } from './adapters/inbound/http/routes';
export {
  DesignRuntimeConfig,
  loadDesignRuntimeConfig,
  readDesignWorkerToken,
} from './adapters/outbound/ai/design-runtime-config';
export type {
  DesignAiMode,
  DesignAiServiceConfig,
  DesignAiServiceId,
  DesignAiServicesConfig,
  DesignHttpWorkerConfig,
  DesignRuntimeConfigInit,
  DesignWorkerMode,
} from './adapters/outbound/ai/design-runtime-config';
export {
  DesignAiDigestCache,
  GuardedDesignAiCapabilities,
  resolveProviderExecutionContext,
} from './adapters/outbound/ai/guarded-design-ai-adapter';
export type {
  DesignAiDigestCacheKeyInput,
  DesignAiDigestCacheOptions,
  GuardedDesignAiCapabilitiesOptions,
  ResolvedProviderExecutionContext,
} from './adapters/outbound/ai/guarded-design-ai-adapter';
export { MockDesignAiCapabilities } from './adapters/outbound/ai/mock-design-ai';
export type {
  MockDesignAiCallCounters,
  MockDesignAiOptions,
} from './adapters/outbound/ai/mock-design-ai';
export { DesignAiBaselineAdapter } from './adapters/outbound/ai/design-ai-baseline-adapter';
export type { DesignAiBaselineAdapterOptions } from './adapters/outbound/ai/design-ai-baseline-adapter';
export { SharpReferenceProcessor } from './adapters/outbound/image/reference-normalizer';
export { verifyGeneratedPngBytes } from './adapters/outbound/image/generated-png-verifier';
export { SharpDesignReferenceAssessor } from './adapters/outbound/media/sharp-reference-assessor';
export type { SharpDesignReferenceAssessorOptions } from './adapters/outbound/media/sharp-reference-assessor';
export { createStructuredDesignAiCapabilities } from './adapters/outbound/ai/structured-provider-bridge';
export type {
  CreateStructuredDesignAiCapabilitiesOptions,
  StructuredProvider,
  StructuredProviderExecutionDeps,
  StructuredProviderImage,
  StructuredProviderRequest,
  StructuredProviderResponse,
  StructuredProviderUsage,
} from './adapters/outbound/ai/structured-provider-bridge';
export { PostgresDesignGenerationStore } from './adapters/outbound/persistence/postgres-design-generation-store';
export { DesignMediaAdapter } from './adapters/outbound/storage/design-media-adapter';
export type { DesignMediaAdapterOptions } from './adapters/outbound/storage/design-media-adapter';
export {
  HttpDesignWorkerAdapter,
} from './adapters/outbound/worker/http-design-worker';
export type { HttpDesignWorkerAdapterOptions } from './adapters/outbound/worker/http-design-worker';
export { MockDesignWorker } from './adapters/outbound/worker/mock-design-worker';
export type { MockDesignWorkerOptions } from './adapters/outbound/worker/mock-design-worker';
export { DesignCapabilityError } from './application/ports/ai';
export { DesignWorkerError } from './application/ports/worker';
export { DesignCampaignService } from './application/use-cases/design-campaign-service';
export type { DesignCampaignServiceOptions } from './application/use-cases/design-campaign-service';
export { DesignJobOrchestrator } from './application/use-cases/design-job-orchestrator';
export type {
  DesignAnalysisDiagnosticEvent,
  DesignJobOrchestratorOptions,
} from './application/use-cases/design-job-orchestrator';
export type {
  DesignReferenceAssessorPort,
  ReferenceAssessmentInput,
  ReferenceAssessmentOutput,
} from './application/ports/reference-assessor';
export { NotImplementedDesignGenerationService } from './application/use-cases/not-implemented-service';

export type {
  CampaignPlannerInput,
  CampaignPlannerResult,
  CampaignPlannerSlotInput,
  CompilerInput,
  CompilerLimits,
  DesignAiAttachment,
  DesignAiAttachmentBinary,
  DesignAiCallOptions,
  DesignAiCapabilitiesPort,
  DesignCapabilityErrorCategory,
  DesignCapabilityErrorPayload,
  DesignFailureClassification,
  DesignProviderFailureMeta,
  DesignQualityFlag,
  MarketingContentInput,
  MarketingContentResult,
  ProductUnderstandingInput,
  ProductUnderstandingResult,
  QualityAssessmentInput,
  QualityAssessmentObservation,
  QualityAssessmentResult,
} from './application/ports/ai';
export type {
  DesignMediaPort,
  NormalizedDerivative,
  OwnedProductMediaRecord,
  ReadPrivateDesignBlobInput,
  StoredPrivateDesignBlob,
  StorePrivateDesignBlobInput,
  SupportedDesignArtifactMime,
  SupportedReferenceMime,
  VerifiedGeneratedImage,
} from './application/ports/media';
export type {
  ConfirmDesignAdaptivePlanInput,
  ConfirmDesignProductInput,
  CreateDesignAdaptivePlanInput,
  DesignAcceptedView,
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
  DesignContentRewriteIntentView,
  DesignContentVersionItemView,
  DesignContentView,
  DesignDeliveryView,
  DesignDraftView,
  DesignExportManifest,
  DesignExportSelection,
  DesignGenerationService,
  DesignJobOrchestratorPort,
  DesignJobView,
  GenerateDesignAdaptiveCampaignInput,
  DesignProductIntelligenceView,
  DesignProfileRevisionResultView,
  GenerateDesignCampaignInput,
  PatchDesignDraftInput,
  ReviseDesignProductProfileInput,
} from './application/ports/service';
export { evaluateProductProfileRevision } from './domain/profile-revision';
export type {
  AssetVersionExportContext,
  ContentVersionExportContext,
  DesignGenerationStore,
  DesignGenerationTransaction,
  DesignStoredAssetMeta,
  OwnedDesignArtifactRecord,
  StoredAnalysisRecord,
  StoredAssetVersionRecord,
  StoredAttemptRecord,
  StoredCampaignRecord,
  StoredContentVersionRecord,
  StoredGenerationRecord,
  StoredIdempotencyRecord,
  StoredJobRecord,
  StoredPinnedReferenceRecord,
  StoredSlotRecord,
  StoredVisualProfileRecord,
} from './application/ports/store';
export type {
  CancelDesignWorkerJobInput,
  DesignWorkerCapabilities,
  DesignWorkerErrorCode,
  DesignWorkerErrorPayload,
  DesignWorkerHealth,
  DesignWorkerOutputBytes,
  DesignWorkerOutputMeta,
  DesignWorkerPort,
  DesignWorkerProfile,
  DesignWorkerReceipt,
  DesignWorkerStageReceipt,
  DesignWorkerStatus,
  ReadDesignWorkerJobInput,
  ReadDesignWorkerOutputInput,
  StageDesignWorkerReferenceInput,
  SubmitDesignWorkerJobInput,
} from './application/ports/worker';

export {
  CAMPAIGN_STATES,
  DESIGN_ATTEMPT_STATES,
  DESIGN_CONTENT_STATUSES,
  DESIGN_FACT_FIELDS,
  DESIGN_JOB_OPERATIONS,
  DESIGN_JOB_STAGES,
  DESIGN_JOB_STATES,
  DESIGN_OUTCOMES,
  DESIGN_REVIEW_STATES,
  DESIGN_SLOT_STATES,
  DESIGN_THEMES,
  DESIGN_WIRE_ERROR_CODES,
  DesignDomainError,
  EDITABLE_CORRECTION_FIELDS,
  EFFECTIVE_ROLES,
  ELIGIBILITY_REASONS,
  REFERENCE_CLASSIFICATIONS,
  REQUESTED_ROLES,
  VISUAL_FACT_FIELDS,
} from './domain/model';
export type {
  DesignAnalysis,
  DesignApprovedFactItem,
  DesignApprovedProfile,
  DesignArtifact,
  DesignAssetPlanSpec,
  DesignAttemptState,
  DesignBaseProduct,
  DesignCampaignPlan,
  DesignCampaignState,
  DesignCompiledPrompt,
  DesignContentStatus,
  DesignCopyFields,
  DesignCreativeContext,
  DesignEffectiveRole,
  DesignEligibility,
  DesignEligibilityReason,
  DesignErrorCode,
  DesignFactCandidate,
  DesignFactDecision,
  DesignFactEvidence,
  DesignFactField,
  DesignInferenceSettings,
  DesignInvocationEvidence,
  DesignJobOperation,
  DesignJobStage,
  DesignJobState,
  DesignLocale,
  DesignObjective,
  DesignOutcome,
  DesignPlatform,
  DesignProductEvidence,
  DesignProductFacts,
  DesignProfilePin,
  DesignProgress,
  DesignProvenanceStamp,
  DesignReferenceBinding,
  DesignRequestedRole,
  DesignReviewState,
  DesignRoleAssignment,
  DesignSettings,
  DesignSlotState,
  DesignThemeId,
  DesignThemeSpec,
  DesignWireErrorCode,
  DesignWorkerRequest,
  DesignWorkerRequestReference,
  EditableCorrectionField,
  ImageGenerationSpec,
  PrivateReferenceMetadata,
  ReferenceClassification,
  VisualFactField,
} from './domain/model';
export {
  canonicalDigest,
  canonicalJson,
  eligibilityDigest,
  identityDigest,
  planDigest,
  sha256Hex,
  snapshotDigest,
  specDigest,
  textDigest,
  workerRequestDigest,
} from './domain/digests';
export { computeDesignEligibility, validateGenerationAdmission } from './domain/eligibility';
export type {
  AdmittedSlotAssignment,
  AdmitGenerationRequest,
  ComputeEligibilityInput,
  WorkerEligibilityPolicy,
} from './domain/eligibility';
export { validateAndResolveConfirmation } from './domain/confirmation';
export {
  aggregateCampaignOutcome,
  ALLOWED_COPY_TRANSITIONS,
  ALLOWED_PARENT_JOB_TRANSITIONS,
  ALLOWED_SLOT_TRANSITIONS,
  assertCopyTransition,
  assertParentJobTransition,
  assertSlotTransition,
  canTransitionCopy,
  canTransitionParentJob,
  canTransitionSlot,
  computeProgress,
  deriveParentStage,
  isActiveParentJobState,
  isTerminalParentJobState,
} from './domain/state-machine';
export {
  MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
  assertMarketingCopyGrounded,
  hasForbiddenMedicalOrAbsoluteClaim,
  validateMarketingCopyGrounding,
} from './domain/grounding';
export type {
  CopyGroundingInput,
  CopyGroundingIssue,
  CopyGroundingReasonCode,
} from './domain/grounding';
export {
  BENEFIT_CONCEPT_DEFINITIONS,
  KNOWN_ACTIVE_INGREDIENTS,
  SOFT_BENEFIT_CLAIM_GUARDS,
  buildApprovedClaimRegistry,
  foldVietnameseText,
  normalizeUnicodePunctuation,
} from './domain/claim-registry';
export type {
  ActiveIngredientDefinition,
  ApprovedBenefitClaim,
  ApprovedClaimRegistry,
  ApprovedIngredientClaim,
  ApprovedQuantitativeFact,
  ApprovedTextClaim,
  BenefitConceptDefinition,
  ClaimProvenanceField,
  SoftBenefitClaimGuard,
} from './domain/claim-registry';
export {
  computeReferenceQualityScores,
  computeVisualDiversityScore,
  DEFAULT_COMPLEMENTARY_WEIGHTS,
  DEFAULT_MIN_COMPLEMENTARY_QUALITY,
  DEFAULT_NEAR_DUPLICATE_HAMMING_THRESHOLD,
  DEFAULT_QUALITY_WEIGHTS,
  hammingDistance64,
  MAX_SELECTED_ANALYSIS_REFERENCES,
  REFERENCE_SELECTION_ALGORITHM_VERSION,
  selectProductUnderstandingReferences,
} from './domain/reference-selection';
export type {
  ReferenceAssessmentStatus,
  ReferenceCandidateAssessment,
  ReferenceCandidateInput,
  ReferenceExclusionReason,
  ReferenceImageQualityFeatures,
  ReferenceQualityScores,
  ReferenceSelectionOptions,
  ReferenceSelectionReason,
  ReferenceSelectionResult,
} from './domain/reference-selection';
export {
  checkPairedVolumeConsistency,
  detectContainerVsContentsContradictions,
  detectProductIntelligenceLanguageDrift,
  EPISTEMIC_STATUSES,
  evaluateDerivedIntelligenceConsistency,
  evaluateUserIdentityConsistency,
  FORBIDDEN_PRODUCT_INTELLIGENCE_KEYS,
  IDENTITY_CONSISTENCY_STATES,
  normalizeAndValidateProductIntelligenceV2,
  PHOTOGRAPHY_ASPECTS,
  PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
  VISUAL_DNA_GROUPS,
} from './domain/product-intelligence';
export type {
  DerivedItemConsistencyState,
  DerivedItemValidityStatus,
  EpistemicStatus,
  FidelityConstraintsIntelligence,
  FidelityNormalizationMode,
  FidelityOmissionBreakdown,
  FlexibleFidelityConstraint,
  IdentityConsistencyState,
  LockedFidelityConstraint,
  NormalizeProductIntelligenceV2Input,
  PhotographyAspect,
  PhotographyIntelligenceItem,
  ProductIdentityIntelligence,
  ProductIntelligenceConsistencyReport,
  ProductIntelligenceDiagnostics,
  ProductIntelligenceSchemaVersion,
  ProductIntelligenceV2,
  SemanticGroundingWarning,
  SemanticGroundingWarningCode,
  VisualDnaGroup,
  VisualDnaIntelligence,
  VisualDnaObservation,
} from './domain/product-intelligence';
export {
  buildV1ProductUnderstandingUserPayload,
  PRODUCT_UNDERSTANDING_V1_BASELINE,
  PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT,
} from './domain/product-understanding-v1-baseline';
export type {
  V1HistoricalBenchmarkSample,
  V1ProductUnderstandingUserPayload,
} from './domain/product-understanding-v1-baseline';
export {
  PRODUCT_INTELLIGENCE_V2_0_BASELINE,
  PRODUCT_INTELLIGENCE_V2_0_PROMPT_VERSION,
  PRODUCT_INTELLIGENCE_V2_0_SYSTEM_PROMPT,
} from './domain/product-intelligence-v2-baseline';
export {
  assembleProductIntelligenceFromCelr,
  CELR_OBSERVATION_ATTRIBUTES,
  isCelrCompactPayload,
  PRODUCT_INTELLIGENCE_V2_1_METADATA,
  PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
  PRODUCT_INTELLIGENCE_V2_1_REPRESENTATION_VERSION,
  PRODUCT_INTELLIGENCE_V2_1_SYSTEM_PROMPT,
} from './domain/product-intelligence-celr';
export type {
  AssembleCelrInput,
  AssembledCelrResult,
  CelrObservationAttribute,
  CelrReferenceInput,
} from './domain/product-intelligence-celr';
