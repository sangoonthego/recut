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

export interface MarketingContentInput {
  readonly inputDigest: string;
  readonly context: DesignCreativeContext;
  readonly plan: DesignCampaignPlan;
  readonly patternVersion: string;
  readonly brandVoice?: string;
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

export class DesignCapabilityError extends Error {
  constructor(
    readonly category: DesignCapabilityErrorCategory,
    readonly retryable: boolean,
    message: string,
    readonly retryAfterMs?: number,
    readonly throttleKind?: 'local_budget' | 'provider_rate_limit' | 'provider_quota' | 'provider_http_429',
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
