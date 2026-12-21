/**
 * Pure domain types, constants and error classes for Design Generation.
 * No framework, persistence, contract-generated or provider imports allowed.
 */

export const DESIGN_THEMES = [
  'sculptural-luxury',
  'optical-art',
  'botanical-editorial',
  'abstract-liquid',
  'clinical-science',
  'modern-bold',
] as const;
export type DesignThemeId = (typeof DESIGN_THEMES)[number];

export const REQUESTED_ROLES = [
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
] as const;
export type DesignRequestedRole = (typeof REQUESTED_ROLES)[number];

export const EFFECTIVE_ROLES = [
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
  'alternate-hero',
] as const;
export type DesignEffectiveRole = (typeof EFFECTIVE_ROLES)[number];

export const DESIGN_FACT_FIELDS = [
  'name',
  'brand',
  'category',
  'summary',
  'productType',
  'benefits',
  'ingredients',
  'claims',
  'usps',
  'useCases',
  'targetAudience',
  'container',
  'label',
  'packaging',
  'cap',
  'materials',
  'colors',
] as const;
export type DesignFactField = (typeof DESIGN_FACT_FIELDS)[number];

export const EDITABLE_CORRECTION_FIELDS = [
  'name',
  'brand',
  'category',
  'summary',
  'container',
  'label',
  'packaging',
  'cap',
  'materials',
  'colors',
] as const;
export type EditableCorrectionField = (typeof EDITABLE_CORRECTION_FIELDS)[number];

export const VISUAL_FACT_FIELDS = [
  'container',
  'label',
  'packaging',
  'cap',
  'materials',
  'colors',
] as const;
export type VisualFactField = (typeof VISUAL_FACT_FIELDS)[number];

export const REFERENCE_CLASSIFICATIONS = [
  'FRONT',
  'ALTERNATE',
  'PACKAGING',
  'HUMAN_SCALE',
  'APPLICATOR',
  'TEXTURE',
  'UNCLASSIFIED',
] as const;
export type ReferenceClassification = (typeof REFERENCE_CLASSIFICATIONS)[number];

export const ELIGIBILITY_REASONS = [
  'PREVIEW_PENDING',
  'NO_IDENTITY_REFERENCE',
  'MISSING_PACKAGING',
  'MISSING_TEXTURE',
  'MISSING_SCALE',
  'WORKER_CAPABILITY',
] as const;
export type DesignEligibilityReason = (typeof ELIGIBILITY_REASONS)[number];

export const CAMPAIGN_STATES = ['DRAFT', 'READY'] as const;
export type DesignCampaignState = (typeof CAMPAIGN_STATES)[number];

export const DESIGN_JOB_OPERATIONS = [
  'ANALYSIS',
  'CAMPAIGN',
  'ASSET_REGEN',
  'CONTENT_REGEN',
] as const;
export type DesignJobOperation = (typeof DESIGN_JOB_OPERATIONS)[number];

export const DESIGN_JOB_STATES = [
  'QUEUED',
  'RUNNING',
  'SUCCEEDED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCEL_PENDING',
  'CANCELLED',
] as const;
export type DesignJobState = (typeof DESIGN_JOB_STATES)[number];

export const DESIGN_JOB_STAGES = [
  'ANALYZING',
  'PLANNING',
  'COMPILING',
  'GENERATING',
  'VERIFYING',
  'WRITING',
] as const;
export type DesignJobStage = (typeof DESIGN_JOB_STAGES)[number];

export const DESIGN_SLOT_STATES = [
  'QUEUED',
  'RUNNING',
  'VERIFYING',
  'READY',
  'REVIEW_REQUIRED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
] as const;
export type DesignSlotState = (typeof DESIGN_SLOT_STATES)[number];

export const DESIGN_CONTENT_STATUSES = [
  'DISABLED',
  'QUEUED',
  'RUNNING',
  'READY',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
] as const;
export type DesignContentStatus = (typeof DESIGN_CONTENT_STATUSES)[number];

export const DESIGN_OUTCOMES = [
  'COMPLETED',
  'PARTIALLY_COMPLETED',
  'REVIEW_REQUIRED',
  'FAILED',
  'CANCELLED',
] as const;
export function defaultDesignSettings(): DesignSettings {
  return {
    themeId: 'botanical-editorial',
    requestedRoles: [...REQUESTED_ROLES],
    includeContent: true,
    locale: 'vi-VN',
    platform: 'instagram',
    objective: 'awareness',
  };
}

export type DesignOutcome = (typeof DESIGN_OUTCOMES)[number];

export const DESIGN_REVIEW_STATES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type DesignReviewState = (typeof DESIGN_REVIEW_STATES)[number];

export const DESIGN_ATTEMPT_STATES = [
  'QUEUED',
  'STAGING',
  'SUBMITTING',
  'RUNNING',
  'VERIFYING',
  'SUCCEEDED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
  'OUTCOME_UNKNOWN',
] as const;
export type DesignAttemptState = (typeof DESIGN_ATTEMPT_STATES)[number];

export const DESIGN_WIRE_ERROR_CODES = [
  'DESIGN_REVISION_CONFLICT',
  'DESIGN_ANALYSIS_STALE',
  'DESIGN_CONFIRMATION_INCOMPLETE',
  'DESIGN_FACT_NOT_PERMITTED',
  'DESIGN_ELIGIBILITY_CHANGED',
  'DESIGN_REFERENCE_REQUIRED',
  'DESIGN_FALLBACK_NOT_ACKNOWLEDGED',
  'DESIGN_JOB_ACTIVE',
  'DESIGN_JOB_NOT_RETRYABLE',
  'DESIGN_JOB_NOT_CANCELLABLE',
  'DESIGN_ARTIFACT_NOT_ELIGIBLE',
  'DESIGN_INTEGRITY_FAILED',
  'DESIGN_WORKER_UNAVAILABLE',
  'DESIGN_WORKER_OUTCOME_UNKNOWN',
  'DESIGN_BUDGET_EXHAUSTED',
  'DESIGN_CAPABILITY_INVALID_OUTPUT',
] as const;
export type DesignWireErrorCode = (typeof DESIGN_WIRE_ERROR_CODES)[number];

export type DesignErrorCode =
  | DesignWireErrorCode
  | 'NOT_FOUND'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'VALIDATION_ERROR'
  | 'DESIGN_NOT_IMPLEMENTED';

export class DesignDomainError extends Error {
  constructor(
    readonly code: DesignErrorCode,
    message: string,
    readonly retryable = code === 'DESIGN_BUDGET_EXHAUSTED' || code === 'DESIGN_WORKER_UNAVAILABLE',
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'DesignDomainError';
  }
}

export type DesignLocale = 'vi-VN';
export type DesignPlatform = 'instagram';
export type DesignObjective = 'awareness' | 'consideration';
export type DesignAspectRatio = '1:1';
export type DesignConfigurationVersion = 'adaptive-studio.v1';

export const DESIGN_HUMAN_PRESENCE_VALUES = [
  'AUTO',
  'PRODUCT_ONLY',
  'INCLUDE_HANDS',
  'INCLUDE_MODEL',
] as const;
export type DesignHumanPresence = (typeof DESIGN_HUMAN_PRESENCE_VALUES)[number];

export interface DesignSettings {
  readonly configurationVersion?: DesignConfigurationVersion;
  readonly themeId: DesignThemeId;
  readonly imageCount?: number;
  readonly aspectRatio?: DesignAspectRatio;
  readonly humanPresence?: DesignHumanPresence;
  readonly creativeBrief?: string;
  readonly approvedProductProfileId?: string | null;
  readonly configuredAt?: string | null;
  /** S2-P02 persisted adaptive campaign plan stored in JSONB (omitted from frozen wire DesignDraft). */
  readonly adaptivePlan?: Record<string, unknown> | null;
  /** Bounded historical S2-P02 adaptive plans preserved for auditability. */
  readonly adaptivePlanHistory?: readonly Record<string, unknown>[];
  readonly requestedRoles: readonly DesignRequestedRole[];
  readonly includeContent: boolean;
  readonly locale: DesignLocale;
  readonly platform: DesignPlatform;
  readonly objective: DesignObjective;
}

export interface DesignProfilePin {
  readonly id: string;
  readonly version: number;
  readonly visualProfileId: string;
  readonly confirmedAt: string;
}

export interface DesignFactEvidence {
  readonly mediaId: string;
  readonly observation: string;
  readonly region?: string;
}

export interface DesignFactCandidate {
  readonly factId: string;
  readonly field: DesignFactField;
  readonly value: string;
  readonly origin: 'OBSERVED' | 'INFERRED';
  readonly evidence: readonly DesignFactEvidence[];
}

export interface PrivateReferenceMetadata {
  readonly mediaId: string;
  readonly sha256: string;
  readonly roles: readonly ReferenceClassification[];
  readonly identityMatch: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  readonly quality: 'USABLE' | 'LIMITED' | 'UNUSABLE';
  readonly evidence: readonly DesignFactEvidence[];
}

export interface DesignAnalysis {
  readonly id: string;
  readonly sourceDraftRevision: number;
  readonly identityDigest: string;
  readonly facts: readonly DesignFactCandidate[];
  readonly missingFields: readonly DesignFactField[];
}

export type DesignFactDecision =
  | { readonly factId: string; readonly action: 'ACCEPT' | 'REJECT' }
  | { readonly factId: string; readonly action: 'CORRECT'; readonly value: string };

export type DesignRoleAssignment =
  | {
    readonly requestedRole: DesignRequestedRole;
    readonly effectiveRole: DesignEffectiveRole;
    readonly status: 'ELIGIBLE';
  }
  | {
    readonly requestedRole: 'packaging';
    readonly effectiveRole: 'alternate-hero';
    readonly status: 'FALLBACK';
    readonly reason: 'MISSING_PACKAGING';
  }
  | {
    readonly requestedRole: DesignRequestedRole;
    readonly effectiveRole: null;
    readonly status: 'INELIGIBLE';
    readonly reason: DesignEligibilityReason;
  };

export interface DesignEligibility {
  readonly digest: string;
  readonly assignments: readonly DesignRoleAssignment[];
}

export interface DesignProgress {
  readonly total: number;
  readonly ready: number;
  readonly reviewRequired: number;
  readonly failed: number;
  readonly cancelled: number;
  readonly pending: number;
}

export interface DesignApprovedFactItem {
  readonly factId: string;
  readonly field: DesignFactField;
  readonly value: string;
}

export interface DesignBaseProduct {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly brand: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly description: string;
  readonly sourceUrl?: string;
  readonly productType?: string;
  readonly benefits: readonly string[];
  readonly ingredients: readonly string[];
  readonly claims: readonly string[];
  readonly targetAudience?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DesignProfileFieldChanges {
  readonly name?: string;
  readonly brand?: string;
  readonly category?: 'Skincare' | 'Cosmetics';
  readonly productType?: string | null;
  readonly summary?: string;
  readonly benefits?: readonly string[];
}

export type ProfileRevisionClassification =
  | 'TEXTUAL_CORRECTION'
  | 'USER_ADDITION'
  | 'NO_CHANGE'
  | 'MATERIAL_IDENTITY_CHANGE';

export type DesignProfileRevisionOutcome = 'REVISED' | 'NO_CHANGE' | 'REANALYSIS_REQUIRED';

export interface DesignProductEvidence {
  readonly field: string;
  readonly value: string;
  readonly source: 'product-input' | 'user-claim' | 'source-url';
}

export interface DesignProductFacts {
  readonly name: string;
  readonly brand: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly summary: string;
  readonly productType?: string;
  readonly benefits: readonly string[];
  readonly usps: readonly string[];
  readonly ingredients: readonly string[];
  readonly claims: readonly string[];
  readonly targetAudience?: string;
  readonly useCases: readonly string[];
  readonly evidence: readonly DesignProductEvidence[];
  readonly missingFields: readonly string[];
}

export interface DesignProvenanceStamp {
  readonly provider: string;
  readonly modelVersion: string;
  readonly promptVersion: string;
  readonly configurationVersion: string;
  readonly inputDigest: string;
  readonly simulated: boolean;
  readonly createdAt: string;
}

export interface DesignApprovedProfile {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly version: number;
  readonly facts: DesignProductFacts;
  readonly provenance: DesignProvenanceStamp;
  readonly status: 'approved';
  readonly confirmedAt: string;
}

export interface DesignCreativeContext {
  readonly generationId: string;
  readonly snapshotDigest: string;
  readonly profile: DesignApprovedProfile;
  readonly visualProfileId: string;
  readonly visualFacts: readonly DesignApprovedFactItem[];
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly settings: DesignSettings;
}

export interface DesignThemeSpec {
  readonly themeId: DesignThemeId;
  readonly themeRevision: number;
  readonly mood: string;
  readonly palette: readonly string[];
  readonly materials: readonly string[];
  readonly lighting: string;
  readonly composition: string;
}

export interface DesignAssetPlanSpec {
  readonly slotId: string;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
  readonly scene: string;
  readonly framing: string;
  readonly lighting: string;
  readonly requiredObjects: readonly { readonly name: string; readonly count: number }[];
  readonly props: readonly string[];
  readonly preferredReferences: readonly ReferenceClassification[];
  readonly requiredReferences: readonly ReferenceClassification[];
}

export interface DesignCampaignPlan {
  readonly generationId: string;
  readonly concept: string;
  readonly theme: DesignThemeSpec;
  readonly assets: readonly DesignAssetPlanSpec[];
}

export interface DesignReferenceBinding {
  readonly slot: number;
  readonly mediaId: string;
  readonly derivativeAssetId: string;
  readonly sha256: string;
  readonly role: ReferenceClassification;
}

export interface DesignInferenceSettings {
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly steps: number;
  readonly sampler: string;
  readonly scheduler: string;
  readonly guidance: number;
}

export interface DesignCompiledPrompt {
  readonly text: string;
  readonly compilerVersion: string;
  readonly templateVersion: string;
  readonly constraintsVersion: string;
  readonly inputDigest: string;
  readonly textDigest: string;
}

export interface ImageGenerationSpec {
  readonly generationId: string;
  readonly slotId: string;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
  readonly modelProfileId: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly bindings: readonly DesignReferenceBinding[];
  readonly prompt: DesignCompiledPrompt;
  readonly inference: DesignInferenceSettings;
  readonly specDigest: string;
}

export interface DesignWorkerRequestReference {
  readonly slot: number;
  readonly stageId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface DesignWorkerRequest {
  readonly protocol: 'design-worker.v1';
  readonly attemptId: string;
  readonly generationId: string;
  readonly slotId: string;
  readonly effectiveRole: DesignEffectiveRole;
  readonly specDigest: string;
  readonly requestDigest: string;
  readonly expectedWorkerEpoch: string;
  readonly profileId: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly prompt: string;
  readonly inference: DesignInferenceSettings;
  readonly references: readonly DesignWorkerRequestReference[];
  readonly deadlineAt: string;
}

export interface DesignCopyFields {
  readonly headline: string;
  readonly caption: string;
  readonly cta: string;
  readonly hashtags: readonly string[];
}

export interface DesignArtifact {
  readonly id: string;
  readonly kind: 'IMAGE' | 'THUMBNAIL';
  readonly mime: 'image/png' | 'image/webp';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
}

export interface DesignInvocationEvidence {
  readonly executionId: string;
  readonly provider: string;
  readonly model: string;
  readonly modelRevision: string;
  readonly adapterVersion: string;
  readonly templateVersion: string;
  readonly inputDigest: string;
  readonly outputDigest: string;
  readonly startedAt: string;
  readonly latencyMs: number;
  readonly simulated: boolean;
  readonly usage?: { readonly inputTokens?: number; readonly outputTokens?: number };
  readonly configurationVersion: string;
}
