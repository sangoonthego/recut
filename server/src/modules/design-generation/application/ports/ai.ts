import type {
  DesignAnalysis,
  DesignApprovedFactItem,
  DesignApprovedProfile,
  DesignArtifact,
  DesignAssetPlanSpec,
  DesignBaseProduct,
  DesignCampaignPlan,
  DesignCopyFields,
  DesignCreativeContext,
  DesignFactCandidate,
  DesignFactField,
  DesignInvocationEvidence,
  DesignReferenceBinding,
  DesignThemeSpec,
  ImageGenerationSpec,
  PrivateReferenceMetadata,
  ReferenceClassification,
} from '../../domain/model';
import type { ProductIntelligenceV2 } from '../../domain/product-intelligence';
import type {
  AdaptivePlanningContext,
  AdaptivePlanTelemetry,
} from '../../domain/adaptive-planning';
import type { AdaptiveExecutionSnapshot } from '../../domain/adaptive-execution';
import type { MarketingCopyRewriteIntent } from '../../domain/marketing-copy';

export interface DesignAiAttachment {
  readonly mediaId: string;
  readonly attachmentId: string;
  readonly sha256: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
}

export interface DesignAiAttachmentBinary {
  readonly attachmentId: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly sha256: string;
  readonly bytes: Uint8Array;
}

export interface ProductUnderstandingInput {
  readonly analysisId: string;
  readonly inputDigest: string;
  readonly locale: 'vi-VN';
  readonly product: DesignBaseProduct;
  readonly primaryMediaId: string;
  readonly references: readonly DesignAiAttachment[];
}

export interface ProductUnderstandingResult {
  readonly analysisId: string;
  readonly facts: readonly DesignFactCandidate[];
  readonly references: readonly PrivateReferenceMetadata[];
  readonly missingFields: readonly DesignFactField[];
  readonly provenance: DesignInvocationEvidence;
  readonly intelligence?: ProductIntelligenceV2;
}

export interface CampaignPlannerSlotInput {
  readonly slotId: string;
  readonly requestedRole: DesignAssetPlanSpec['requestedRole'];
  readonly effectiveRole: DesignAssetPlanSpec['effectiveRole'];
}

export interface CampaignPlannerInput {
  readonly inputDigest: string;
  readonly context: DesignCreativeContext;
  readonly theme: DesignThemeSpec;
  readonly slots: readonly CampaignPlannerSlotInput[];
  readonly referenceCoverage: readonly ReferenceClassification[];
}

export interface CampaignPlannerResult {
  readonly plan: DesignCampaignPlan;
  readonly provenance: DesignInvocationEvidence;
}

export interface AdaptiveCampaignPlannerInput {
  readonly projectId: string;
  readonly campaignId: string;
  readonly context: AdaptivePlanningContext;
}

export interface AdaptiveCampaignPlannerResult {
  readonly rawOutput: unknown;
  readonly telemetry: Omit<AdaptivePlanTelemetry, 'validationLatencyMs' | 'compilationLatencyMs'>;
}

export interface MarketingContentInput {
  readonly inputDigest: string;
  readonly context: DesignCreativeContext;
  readonly plan: DesignCampaignPlan;
  readonly patternVersion: string;
  readonly brandVoice?: string;
  readonly creativeBrief?: string | null;
  readonly preferredCta?: string | null;
  readonly validationFeedback?: readonly string[] | null;
  readonly adaptiveSnapshot?: AdaptiveExecutionSnapshot | null;
  readonly rewriteIntent?: MarketingCopyRewriteIntent;
  readonly instruction?: string | null;
  readonly previousCopy?: DesignCopyFields | null;
}

export interface MarketingContentResult {
  readonly fields: DesignCopyFields;
  readonly factIds: readonly string[];
  readonly provenance: DesignInvocationEvidence;
}

export interface QualityAssessmentInput {
  readonly inputDigest: string;
  readonly generationId: string;
  readonly assetVersionId: string;
  readonly artifact: DesignArtifact;
  readonly outputAttachmentId: string;
  readonly asset: DesignAssetPlanSpec;
  readonly product: DesignApprovedProfile;
  readonly references: readonly DesignAiAttachment[];
  readonly bindings: readonly DesignReferenceBinding[];
}

export type DesignQualityFlag =
  | 'IDENTITY'
  | 'COUNT'
  | 'ROLE'
  | 'PACKAGING'
  | 'THEME'
  | 'UNWANTED_TEXT'
  | 'ANATOMY'
  | 'ARTIFACT';

export interface QualityAssessmentObservation {
  readonly flag: DesignQualityFlag;
  readonly observation: string;
  readonly referenceSlots: readonly number[];
}

export interface QualityAssessmentResult {
  readonly assetVersionId: string;
  readonly recommendation: 'PASS' | 'REVIEW_REQUIRED' | 'FAIL';
  readonly observations: readonly QualityAssessmentObservation[];
  readonly provenance: DesignInvocationEvidence;
}

export interface CompilerLimits {
  readonly maxPromptBytes: number;
  readonly maxPromptTokens: number;
  readonly constraintsVersion: string;
}

export interface CompilerInput {
  readonly inputDigest: string;
  readonly context: DesignCreativeContext;
  readonly plan: DesignCampaignPlan;
  readonly slotId: string;
  readonly bindings: readonly DesignReferenceBinding[];
  readonly limits: CompilerLimits;
  readonly modelProfileId: string;
  readonly inference: ImageGenerationSpec['inference'];
  readonly workflowDigest: string;
  readonly modelDigest: string;
}

export type DesignCapabilityErrorCategory =
  | 'CONFIG'
  | 'AUTH'
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'BAD_OUTPUT'
  | 'SAFETY'
  | 'CAPABILITY'
  | 'INTEGRITY'
  | 'CANCELLED';

export interface DesignCapabilityErrorPayload {
  readonly category: DesignCapabilityErrorCategory;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
}

export type DesignFailureClassification =
  | 'provider_rate_limit'
  | 'provider_quota'
  | 'provider_http_429'
  | 'local_budget'
  | 'output_truncation'
  | 'malformed_json'
  | 'invalid_structured_contract'
  | 'invalid_evidence_dependency'
  | 'semantic_validation_failed'
  | 'compilation_failed'
  | 'upstream_unavailable'
  | 'auth_rejected'
  | 'protocol_unsupported'
  | 'persistence_failure';

export interface DesignProviderFailureMeta {
  readonly provider?: string;
  readonly model?: string;
  readonly promptVersion?: string;
  readonly promptSha256?: string;
  readonly schemaVersion?: string;
  readonly httpStatus?: number;
  readonly finishReason?: string | null;
  readonly usage?: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly reasoningTokens?: number;
    readonly totalTokens?: number;
  };
  readonly maxOutputTokens?: number;
  readonly providerRequestId?: string;
  readonly failureClassification?: DesignFailureClassification;
  readonly omittedDerivedCount?: number;
}

export class DesignCapabilityError extends Error {
  constructor(
    readonly category: DesignCapabilityErrorCategory,
    readonly retryable: boolean,
    message: string,
    readonly retryAfterMs?: number,
    readonly throttleKind?: 'local_budget' | 'provider_rate_limit' | 'provider_quota' | 'provider_http_429',
    readonly providerMeta?: DesignProviderFailureMeta,
  ) {
    super(message);
    this.name = 'DesignCapabilityError';
  }
}

export interface DesignAiCallOptions {
  readonly jobId?: string;
  readonly ownerScope?: string;
  readonly bypassCache?: boolean;
  readonly signal?: AbortSignal;
}

/**
 * Five isolated stateless capability operations matching
 * contracts/openapi/design-generation-ai-v1.json.
 */
export interface DesignAiCapabilitiesPort {
  understandProduct(
    input: ProductUnderstandingInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<ProductUnderstandingResult>;
  planCampaign(
    input: CampaignPlannerInput,
    options?: DesignAiCallOptions,
  ): Promise<CampaignPlannerResult>;
  planAdaptiveCampaign?(
    input: AdaptiveCampaignPlannerInput,
    options?: DesignAiCallOptions,
  ): Promise<AdaptiveCampaignPlannerResult>;
  writeMarketingContent(
    input: MarketingContentInput,
    options?: DesignAiCallOptions,
  ): Promise<MarketingContentResult>;
  assessQuality(
    input: QualityAssessmentInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<QualityAssessmentResult>;
  compileImagePrompt(
    input: CompilerInput,
    options?: DesignAiCallOptions,
  ): Promise<ImageGenerationSpec>;
}

export type { DesignAnalysis, DesignApprovedFactItem };
