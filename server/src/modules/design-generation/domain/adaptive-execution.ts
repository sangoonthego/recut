/**
 * Pure domain implementation for RECUT-DG-S3-P01:
 * Confirmed Adaptive Plan Consumption, Immutable Generation Execution Snapshot,
 * Prompt & Reference Integrity Guards, and Worker Capability Compatibility Checks.
 *
 * No framework, persistence, provider, or generated transport imports allowed.
 */

import { sha256Hex, specDigest } from './digests';
import {
  compileEvidenceConditionedPrompt,
  type EvidenceAttributeInput,
  type EvidenceCompilerInterventionMode,
  type EvidenceConditionedCompileResult,
  type RefinementApplicabilityStatus,
} from './evidence-conditioned-compiler';
import {
  FEEDBACK_CATEGORY_LABELS_VI,
  FEEDBACK_EXECUTION_DISCLOSURE_VI,
  interpretUserFeedbackForRegeneration,
  type FeedbackDefectCategory,
  type FeedbackPackagingState,
  type FeedbackRejectionCode,
  type StructuredFeedbackCorrection,
} from './feedback-correction';
import {
  ADAPTIVE_MAX_IMAGE_COUNT,
  ADAPTIVE_MIN_IMAGE_COUNT,
} from './adaptive-configuration';
import {
  ADAPTIVE_PLAN_RECORD_VERSION,
  VERIFIED_FLUX_WORKER_LIMITS,
  type AdaptiveReferenceBinding,
  type AdaptiveSubjectType,
  type PersistedAdaptiveCampaignPlanRecord,
} from './adaptive-planning';
import {
  DesignDomainError,
  type DesignAspectRatio,
  type DesignCampaignPlan,
  type DesignReferenceBinding,
  type DesignRequestedRole,
  type DesignThemeId,
  type ImageGenerationSpec,
} from './model';

export const ADAPTIVE_EXECUTION_SNAPSHOT_VERSION = 'adaptive-execution-snapshot.v1' as const;
export const ADAPTIVE_EXECUTION_PROVENANCE_VERSION = 'adaptive-execution-provenance.v1' as const;
export const TARGETED_REGENERATION_PROVENANCE_VERSION = 'targeted-regeneration-provenance.v1' as const;

export type TargetedRegenerationIntent =
  | 'ANATOMY_REFINEMENT'
  | 'PRODUCT_FIDELITY_REFINEMENT'
  | 'FEEDBACK_GUIDED_CORRECTION'
  | 'SAME_CONCEPT_VARIATION';

export type TargetedRegenerationSeedPolicy =
  | 'LOCKED_TO_SOURCE_VERSION'
  | 'NEW_VARIATION_SEED';

export interface EffectiveRegenerationConfig {
  readonly aspectRatio: DesignAspectRatio;
  readonly width: number;
  readonly height: number;
  readonly seed: number;
  readonly referenceBindingCount: number;
  readonly workerProfileId: string | null;
}

export interface TargetedRegenerationPlan {
  readonly schemaVersion: typeof TARGETED_REGENERATION_PROVENANCE_VERSION;
  readonly refinementIntent: TargetedRegenerationIntent;
  readonly interventionMode: EvidenceCompilerInterventionMode;
  readonly compilerVersion: string;
  readonly applicabilityStatus: RefinementApplicabilityStatus;
  readonly sourceVersionId: string;
  readonly originalPromptHash: string;
  readonly compiledPrompt: string;
  readonly compiledPromptHash: string;
  readonly compiledPromptBytes: number;
  readonly originalSeed: number;
  readonly seed: number;
  readonly seedPolicy: TargetedRegenerationSeedPolicy;
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
  readonly userReportedIssue: string | null;
  readonly feedbackCategory: FeedbackDefectCategory | null;
  readonly appliedFeedbackCorrection: StructuredFeedbackCorrection | null;
  readonly effectiveGenerationConfig?: EffectiveRegenerationConfig;
  readonly proposedChangeSummary: string;
}

export interface FeedbackGuidedRegenerationPreview {
  readonly supported: boolean;
  readonly rejectionCode: FeedbackRejectionCode | 'PROMPT_BYTE_BUDGET_EXCEEDED' | null;
  readonly rejectionReason: string | null;
  readonly defectCategory: FeedbackDefectCategory | null;
  readonly defectCategoryLabelVi: string | null;
  readonly interpretedSummaryVi: string | null;
  readonly packagingStatePreserved: FeedbackPackagingState | null;
  readonly seedPolicy: TargetedRegenerationSeedPolicy;
  readonly effectiveSeed: number;
  readonly originalPromptHash: string;
  readonly compiledPromptHash: string | null;
  readonly promptBytes: number | null;
  readonly maxPromptBytes: number;
  readonly executionDisclosure: string;
}

export interface AdaptiveRefinementOption {
  readonly intent: TargetedRegenerationIntent;
  readonly supported: boolean;
  readonly applicabilityStatus: RefinementApplicabilityStatus;
  readonly label: string;
  readonly proposedChangeSummary: string;
  readonly reason: string;
}

export function evaluateAdaptiveRefinementOptions(input: {
  readonly imageSnap: AdaptiveExecutionImageSnapshot;
  readonly approvedProfileVersion: number;
  readonly evidenceAttributes: readonly EvidenceAttributeInput[];
  readonly maxPromptBytes?: number;
}): readonly AdaptiveRefinementOption[] {
  const sir = compileEvidenceConditionedPrompt({
    interventionMode: 'STRUCTURED_INTERACTION_ONLY',
    basePrompt: input.imageSnap.compiledPrompt,
    imagePlanId: input.imageSnap.imagePlanId,
    subjectType: input.imageSnap.subjectType,
    concept: input.imageSnap.concept,
    creativeIntent: input.imageSnap.creativeIntent,
    approvedProfileVersion: input.approvedProfileVersion,
    evidenceAttributes: input.evidenceAttributes,
    maxPromptBytes: input.maxPromptBytes,
  });

  const epaa = compileEvidenceConditionedPrompt({
    interventionMode: 'EARLY_ATTRIBUTE_ANCHORING_ONLY',
    basePrompt: input.imageSnap.compiledPrompt,
    imagePlanId: input.imageSnap.imagePlanId,
    subjectType: input.imageSnap.subjectType,
    concept: input.imageSnap.concept,
    creativeIntent: input.imageSnap.creativeIntent,
    approvedProfileVersion: input.approvedProfileVersion,
    evidenceAttributes: input.evidenceAttributes,
    maxPromptBytes: input.maxPromptBytes,
  });

  const sirSupported = sir.ok && sir.appliedInterventions.includes('SIR');
  const epaaSupported = epaa.ok && epaa.appliedInterventions.includes('EPAA');

  return [
    {
      intent: 'FEEDBACK_GUIDED_CORRECTION',
      supported: true,
      applicabilityStatus: 'APPLICABLE',
      label: 'Khắc phục vấn đề cụ thể',
      proposedChangeSummary:
        'Phân tích mô tả lỗi cụ thể của bạn thành điều chỉnh prompt có kiểm soát, giữ nguyên seed, bối cảnh và ảnh sản phẩm gốc.',
      reason:
        'Hỗ trợ các nhóm lỗi đã kiểm chứng: dư nắp/ống dropper, sai số lượng sản phẩm, sai màu/chất liệu, tư thế tay, nhãn bị che/méo, hoặc vật thể thừa ở nền.',
    },
    {
      intent: 'ANATOMY_REFINEMENT',
      supported: sirSupported,
      applicabilityStatus: sir.sirApplicability.status,
      label: 'Bàn tay hoặc tương tác chưa tự nhiên',
      proposedChangeSummary: sirSupported
        ? 'Giữ nguyên ý tưởng, bối cảnh và seed gốc; chỉ chuẩn hóa mô tả tương tác hai tay (tay trái giữ chai, tay phải giữ ống nhỏ giọt phía trên miệng chai).'
        : 'Không áp dụng cho ý tưởng này — có thể dùng "Thử phiên bản khác của cùng ý tưởng".',
      reason: sirSupported
        ? sir.sirApplicability.reason
        : (sir.fallbackReason ?? sir.sirApplicability.reason),
    },
    {
      intent: 'PRODUCT_FIDELITY_REFINEMENT',
      supported: epaaSupported,
      applicabilityStatus: epaa.epaaApplicability.status,
      label: 'Hình dáng hoặc màu sắc sản phẩm bị sai',
      proposedChangeSummary: epaaSupported
        ? 'Giữ nguyên ý tưởng, bối cảnh và seed gốc; neo sớm các đặc điểm sản phẩm đã xác minh vào phần mở đầu prompt để tránh nhiễm vật liệu nền.'
        : 'Chưa có thuộc tính hình ảnh sản phẩm đã xác minh đủ điều kiện để neo sớm.',
      reason: epaaSupported
        ? epaa.epaaApplicability.reason
        : (epaa.fallbackReason ?? epaa.epaaApplicability.reason),
    },
    {
      intent: 'SAME_CONCEPT_VARIATION',
      supported: true,
      applicabilityStatus: 'APPLICABLE',
      label: 'Thử phiên bản khác của cùng ý tưởng',
      proposedChangeSummary:
        'Giữ nguyên 100% prompt đã xác nhận và tạo một phiên bản mới với seed khác để bạn so sánh với ảnh gốc.',
      reason: 'Luôn khả dụng cho mọi ảnh đã hoàn thành mà không thay đổi prompt đã xác nhận.',
    },
  ];
}

export function previewFeedbackGuidedRegeneration(input: {
  readonly imageSnap: AdaptiveExecutionImageSnapshot;
  readonly approvedProfileVersion: number;
  readonly evidenceAttributes: readonly EvidenceAttributeInput[];
  readonly userReportedIssue: string | null | undefined;
  readonly sourceBasePrompt?: string;
  readonly sourceBasePromptHash?: string;
  readonly sourceCompilerVersion?: string;
  readonly sourceEffectiveSeed?: number;
  readonly maxPromptBytes?: number;
}): FeedbackGuidedRegenerationPreview {
  const maxPromptBytes = input.maxPromptBytes ?? VERIFIED_FLUX_WORKER_LIMITS.maxPromptBytes;
  const basePrompt = input.sourceBasePrompt ?? input.imageSnap.compiledPrompt;
  const originalPromptHash = input.sourceBasePromptHash ?? sha256Hex(basePrompt);
  const effectiveSeed = input.sourceEffectiveSeed ?? input.imageSnap.generationSettings.seed;

  const interpreted = interpretUserFeedbackForRegeneration({
    userReportedIssue: input.userReportedIssue,
    basePrompt,
    subjectType: input.imageSnap.subjectType,
    concept: input.imageSnap.concept,
    creativeIntent: input.imageSnap.creativeIntent,
    evidenceAttributes: input.evidenceAttributes,
  });

  if (!interpreted.ok) {
    return {
      supported: false,
      rejectionCode: interpreted.code,
      rejectionReason: interpreted.messageVi,
      defectCategory: interpreted.matchedCategories.length === 1 ? interpreted.matchedCategories[0]! : null,
      defectCategoryLabelVi:
        interpreted.matchedCategories.length === 1
          ? FEEDBACK_CATEGORY_LABELS_VI[interpreted.matchedCategories[0]!]
          : null,
      interpretedSummaryVi: null,
      packagingStatePreserved: null,
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      effectiveSeed,
      originalPromptHash,
      compiledPromptHash: null,
      promptBytes: null,
      maxPromptBytes,
      executionDisclosure: FEEDBACK_EXECUTION_DISCLOSURE_VI,
    };
  }

  const compiled = compileEvidenceConditionedPrompt({
    interventionMode: 'FEEDBACK_GUIDED_ONLY',
    basePrompt,
    baseCompilerVersion: input.sourceCompilerVersion,
    imagePlanId: input.imageSnap.imagePlanId,
    subjectType: input.imageSnap.subjectType,
    concept: input.imageSnap.concept,
    creativeIntent: input.imageSnap.creativeIntent,
    approvedProfileVersion: input.approvedProfileVersion,
    evidenceAttributes: input.evidenceAttributes,
    feedbackCorrection: interpreted.correction,
    maxPromptBytes,
  });

  if (!compiled.ok || !compiled.appliedInterventions.includes('FEEDBACK')) {
    return {
      supported: false,
      rejectionCode:
        compiled.errorCode === 'PROMPT_BYTE_BUDGET_EXCEEDED'
          ? 'PROMPT_BYTE_BUDGET_EXCEEDED'
          : 'CONFLICTS_WITH_CONCEPT',
      rejectionReason:
        compiled.errorCode === 'PROMPT_BYTE_BUDGET_EXCEEDED'
          ? `Hướng dẫn hiệu chỉnh vượt quá giới hạn dung lượng prompt (${compiled.promptBytes}/${maxPromptBytes} byte UTF-8); hệ thống không thể tự ý cắt bỏ ràng buộc bảo toàn sản phẩm.`
          : (compiled.fallbackReason ?? 'Không thể biên dịch hướng dẫn hiệu chỉnh phù hợp với ràng buộc sản phẩm.'),
      defectCategory: interpreted.correction.category,
      defectCategoryLabelVi: FEEDBACK_CATEGORY_LABELS_VI[interpreted.correction.category],
      interpretedSummaryVi: null,
      packagingStatePreserved: interpreted.correction.packagingStatePreserved,
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      effectiveSeed,
      originalPromptHash,
      compiledPromptHash: null,
      promptBytes: compiled.promptBytes,
      maxPromptBytes,
      executionDisclosure: FEEDBACK_EXECUTION_DISCLOSURE_VI,
    };
  }

  return {
    supported: true,
    rejectionCode: null,
    rejectionReason: null,
    defectCategory: interpreted.correction.category,
    defectCategoryLabelVi: FEEDBACK_CATEGORY_LABELS_VI[interpreted.correction.category],
    interpretedSummaryVi: interpreted.correction.summaryVi,
    packagingStatePreserved: interpreted.correction.packagingStatePreserved,
    seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
    effectiveSeed,
    originalPromptHash: compiled.originalPromptHash,
    compiledPromptHash: compiled.refinedPromptHash,
    promptBytes: compiled.promptBytes,
    maxPromptBytes,
    executionDisclosure: FEEDBACK_EXECUTION_DISCLOSURE_VI,
  };
}

export function buildTargetedRegenerationPlan(input: {
  readonly imageSnap: AdaptiveExecutionImageSnapshot;
  readonly refinementIntent: TargetedRegenerationIntent;
  readonly sourceVersionId: string;
  readonly approvedProfileVersion: number;
  readonly evidenceAttributes: readonly EvidenceAttributeInput[];
  readonly existingAttemptSeeds: readonly number[];
  readonly userReportedIssue?: string | null;
  readonly sourceBasePrompt?: string;
  readonly sourceBasePromptHash?: string;
  readonly sourceCompilerVersion?: string;
  readonly sourceEffectiveSeed?: number;
  readonly workerProfileId?: string | null;
  readonly maxPromptBytes?: number;
}): { readonly plan: TargetedRegenerationPlan; readonly compileResult: EvidenceConditionedCompileResult | null } {
  const basePrompt = input.sourceBasePrompt ?? input.imageSnap.compiledPrompt;
  const basePromptHash = input.sourceBasePromptHash ?? sha256Hex(basePrompt);
  const basePromptBytes = Buffer.byteLength(basePrompt, 'utf8');
  const baseCompilerVersion = input.sourceCompilerVersion ?? 'design-image-compiler.v3.1-bilingual';
  const originalSeed = input.sourceEffectiveSeed ?? input.imageSnap.generationSettings.seed;
  const trimmedIssue = input.userReportedIssue?.trim() || null;
  const buildEffectiveConfig = (seed: number): EffectiveRegenerationConfig => ({
    aspectRatio: input.imageSnap.generationSettings.aspectRatio,
    width: input.imageSnap.generationSettings.width,
    height: input.imageSnap.generationSettings.height,
    seed,
    referenceBindingCount: input.imageSnap.referenceBindings.length,
    workerProfileId: input.workerProfileId ?? null,
  });

  if (input.refinementIntent === 'SAME_CONCEPT_VARIATION') {
    const usedSeeds = new Set<number>([originalSeed, ...input.existingAttemptSeeds]);
    let candidateSeed = originalSeed + 100;
    while (usedSeeds.has(candidateSeed)) {
      candidateSeed += 100;
    }
    return {
      compileResult: null,
      plan: {
        schemaVersion: TARGETED_REGENERATION_PROVENANCE_VERSION,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
        interventionMode: 'BASELINE_V3_1',
        compilerVersion: baseCompilerVersion,
        applicabilityStatus: 'APPLICABLE',
        sourceVersionId: input.sourceVersionId,
        originalPromptHash: basePromptHash,
        compiledPrompt: basePrompt,
        compiledPromptHash: basePromptHash,
        compiledPromptBytes: basePromptBytes,
        originalSeed,
        seed: candidateSeed,
        seedPolicy: 'NEW_VARIATION_SEED',
        sourceObservationIds: [],
        sourceFactIds: [],
        userReportedIssue: trimmedIssue,
        feedbackCategory: null,
        appliedFeedbackCorrection: null,
        effectiveGenerationConfig: buildEffectiveConfig(candidateSeed),
        proposedChangeSummary: 'Giữ nguyên prompt đã xác nhận; chỉ thay đổi seed để tạo biến thể cùng ý tưởng.',
      },
    };
  }

  if (input.refinementIntent === 'FEEDBACK_GUIDED_CORRECTION') {
    const interpreted = interpretUserFeedbackForRegeneration({
      userReportedIssue: trimmedIssue,
      basePrompt,
      subjectType: input.imageSnap.subjectType,
      concept: input.imageSnap.concept,
      creativeIntent: input.imageSnap.creativeIntent,
      evidenceAttributes: input.evidenceAttributes,
    });
    if (!interpreted.ok) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        interpreted.messageVi,
        false,
        {
          refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
          feedbackRejectionCode: interpreted.code,
          matchedCategories: interpreted.matchedCategories,
          suggestedAlternative: 'SAME_CONCEPT_VARIATION',
        },
      );
    }

    const compiled = compileEvidenceConditionedPrompt({
      interventionMode: 'FEEDBACK_GUIDED_ONLY',
      basePrompt,
      baseCompilerVersion,
      imagePlanId: input.imageSnap.imagePlanId,
      subjectType: input.imageSnap.subjectType,
      concept: input.imageSnap.concept,
      creativeIntent: input.imageSnap.creativeIntent,
      approvedProfileVersion: input.approvedProfileVersion,
      evidenceAttributes: input.evidenceAttributes,
      feedbackCorrection: interpreted.correction,
      maxPromptBytes: input.maxPromptBytes,
    });

    if (!compiled.ok || !compiled.appliedInterventions.includes('FEEDBACK')) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        compiled.errorCode === 'PROMPT_BYTE_BUDGET_EXCEEDED'
          ? `Hướng dẫn hiệu chỉnh vượt quá giới hạn dung lượng prompt (${compiled.promptBytes}/${compiled.maxPromptBytes} byte UTF-8); hệ thống không tự ý cắt bỏ ràng buộc bảo toàn sản phẩm.`
          : (compiled.fallbackReason ?? 'Không thể biên dịch hướng dẫn hiệu chỉnh phù hợp với ràng buộc sản phẩm.'),
        false,
        {
          refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
          errorCode: compiled.errorCode,
          promptBytes: compiled.promptBytes,
          maxPromptBytes: compiled.maxPromptBytes,
          suggestedAlternative: 'SAME_CONCEPT_VARIATION',
        },
      );
    }

    return {
      compileResult: compiled,
      plan: {
        schemaVersion: TARGETED_REGENERATION_PROVENANCE_VERSION,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        interventionMode: 'FEEDBACK_GUIDED_ONLY',
        compilerVersion: compiled.compilerVersion,
        applicabilityStatus: 'APPLICABLE',
        sourceVersionId: input.sourceVersionId,
        originalPromptHash: compiled.originalPromptHash,
        compiledPrompt: compiled.refinedPrompt,
        compiledPromptHash: compiled.refinedPromptHash,
        compiledPromptBytes: compiled.promptBytes,
        originalSeed,
        seed: originalSeed,
        seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
        sourceObservationIds: compiled.sourceObservationIds,
        sourceFactIds: compiled.sourceFactIds,
        userReportedIssue: trimmedIssue,
        feedbackCategory: interpreted.correction.category,
        appliedFeedbackCorrection: interpreted.correction,
        effectiveGenerationConfig: buildEffectiveConfig(originalSeed),
        proposedChangeSummary: interpreted.correction.summaryVi,
      },
    };
  }

  const mode: EvidenceCompilerInterventionMode =
    input.refinementIntent === 'ANATOMY_REFINEMENT'
      ? 'STRUCTURED_INTERACTION_ONLY'
      : 'EARLY_ATTRIBUTE_ANCHORING_ONLY';

  const compiled = compileEvidenceConditionedPrompt({
    interventionMode: mode,
    basePrompt,
    baseCompilerVersion,
    imagePlanId: input.imageSnap.imagePlanId,
    subjectType: input.imageSnap.subjectType,
    concept: input.imageSnap.concept,
    creativeIntent: input.imageSnap.creativeIntent,
    approvedProfileVersion: input.approvedProfileVersion,
    evidenceAttributes: input.evidenceAttributes,
    maxPromptBytes: input.maxPromptBytes,
  });

  const requiredIntervention = input.refinementIntent === 'ANATOMY_REFINEMENT' ? 'SIR' : 'EPAA';
  const applicability =
    input.refinementIntent === 'ANATOMY_REFINEMENT'
      ? compiled.sirApplicability
      : compiled.epaaApplicability;

  if (!compiled.ok || !compiled.appliedInterventions.includes(requiredIntervention)) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      compiled.fallbackReason ?? applicability.reason,
      false,
      {
        refinementIntent: input.refinementIntent,
        applicabilityStatus: applicability.status,
        errorCode: compiled.errorCode,
        suggestedAlternative: 'SAME_CONCEPT_VARIATION',
      },
    );
  }

  return {
    compileResult: compiled,
    plan: {
      schemaVersion: TARGETED_REGENERATION_PROVENANCE_VERSION,
      refinementIntent: input.refinementIntent,
      interventionMode: mode,
      compilerVersion: compiled.compilerVersion,
      applicabilityStatus: applicability.status,
      sourceVersionId: input.sourceVersionId,
      originalPromptHash: compiled.originalPromptHash,
      compiledPrompt: compiled.refinedPrompt,
      compiledPromptHash: compiled.refinedPromptHash,
      compiledPromptBytes: compiled.promptBytes,
      originalSeed,
      seed: originalSeed,
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      sourceObservationIds: compiled.sourceObservationIds,
      sourceFactIds: compiled.sourceFactIds,
      userReportedIssue: trimmedIssue,
      feedbackCategory: null,
      appliedFeedbackCorrection: null,
      effectiveGenerationConfig: buildEffectiveConfig(originalSeed),
      proposedChangeSummary:
        input.refinementIntent === 'ANATOMY_REFINEMENT'
          ? 'Chuẩn hóa mô tả tương tác hai tay có cấu trúc và giữ nguyên seed gốc.'
          : 'Neo sớm các đặc điểm sản phẩm đã xác minh vào phần mở đầu prompt và giữ nguyên seed gốc.',
    },
  };
}

/**
 * Legacy persistence shim for the immutable `0011_design_generation_runtime.sql`
 * `design_asset_slots` table (`UNIQUE(generation_id, requested_role)` and
 * `CHECK (requested_role IN ('hero','packaging','lifestyle','artistic','texture'))`).
 *
 * Strictly a DB storage key indexed by `ordinal - 1`. NEVER used as a semantic role,
 * eligibility gate, subject type, prompt selector, or UI label for adaptive executions.
 */
export const ADAPTIVE_SLOT_STORAGE_KEYS: readonly DesignRequestedRole[] = [
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
] as const;

export interface AdaptiveExecutionImageSnapshot {
  readonly imagePlanId: string;
  readonly slotId: string;
  readonly ordinal: number;
  readonly storageSlotRole: DesignRequestedRole;
  readonly concept: string;
  readonly creativeIntent: string;
  readonly subjectType: AdaptiveSubjectType;
  readonly presentation?: {
    readonly locale: 'vi-VN';
    readonly title: string;
    readonly description: string;
  };
  /** Exact UTF-8 persisted compiled prompt from Step 2. NEVER trimmed or normalized. */
  readonly compiledPrompt: string;
  /** Exact SHA-256 hex digest of `compiledPrompt`. */
  readonly compiledPromptHash: string;
  readonly compiledPromptBytes: number;
  /** Exact ordered reference bindings from the confirmed Step 2 plan. */
  readonly referenceBindings: readonly AdaptiveReferenceBinding[];
  readonly generationSettings: {
    readonly aspectRatio: DesignAspectRatio;
    readonly width: number;
    readonly height: number;
    readonly seed: number;
  };
}

export interface AdaptiveExecutionSnapshot {
  readonly schemaVersion: typeof ADAPTIVE_EXECUTION_SNAPSHOT_VERSION;
  readonly campaignId: string;
  readonly generationId: string;
  readonly planId: string;
  readonly planRevision: number;
  readonly planDigest: string;
  readonly trustedContextDigest: string;
  readonly productProfileVersionId: string;
  readonly approvedProfileVersion: number;
  readonly approvedVisualProfileId: string;
  readonly themeId: DesignThemeId;
  readonly compilerVersion: string;
  readonly plannerPromptVersion: string;
  readonly workerProfileId: string | null;
  readonly workerSimulated: boolean;
  readonly aspectRatio: DesignAspectRatio;
  readonly width: number;
  readonly height: number;
  readonly admittedAt: string;
  readonly images: readonly AdaptiveExecutionImageSnapshot[];
}

export interface AdaptiveWorkerCapabilityLimits {
  readonly id: string;
  readonly workflowDigest: string;
  readonly modelDigest: string;
  readonly runtimeRevision: string;
  readonly maxReferences: number;
  readonly maxConcurrency: number;
  readonly maxPromptBytes: number;
  readonly maxReferenceBytes: number;
  readonly maxTotalReferenceBytes: number;
  readonly maxOutputBytes: number;
  readonly sizes: readonly { readonly width: number; readonly height: number }[];
}

export interface AdaptiveExecutionOwnedReference {
  readonly mediaId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
}

export interface AdaptiveExecutionPinnedReference {
  readonly mediaId: string;
  readonly assetId: string;
  readonly sourceSha256: string;
  readonly derivativeSha256: string;
  readonly mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly sizeBytes: number;
  readonly storageKey: string;
}

export function resolveAdaptiveAspectRatioDimensions(
  aspectRatio: string,
): { readonly width: number; readonly height: number } {
  if (aspectRatio === '1:1') {
    return {
      width: VERIFIED_FLUX_WORKER_LIMITS.width,
      height: VERIFIED_FLUX_WORKER_LIMITS.height,
    };
  }
  throw new DesignDomainError(
    'VALIDATION_ERROR',
    `Unsupported generation aspect ratio "${aspectRatio}". Supported worker aspect ratio is 1:1 (1024x1024).`,
    false,
    { aspectRatio, supportedAspectRatios: ['1:1'] },
  );
}

export function assertWorkerSupportsAdaptivePlan(input: {
  readonly plan: PersistedAdaptiveCampaignPlanRecord;
  readonly workerProfile: AdaptiveWorkerCapabilityLimits;
}): { readonly width: number; readonly height: number } {
  const dims = resolveAdaptiveAspectRatioDimensions(input.plan.configurationSnapshot.aspectRatio);
  const supportsSize = input.workerProfile.sizes.some(
    (s) => s.width === dims.width && s.height === dims.height,
  );
  if (!supportsSize) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Configured worker profile "${input.workerProfile.id}" does not support requested ${dims.width}x${dims.height} (${input.plan.configurationSnapshot.aspectRatio}) resolution.`,
      false,
      {
        workerProfileId: input.workerProfile.id,
        requestedWidth: dims.width,
        requestedHeight: dims.height,
        supportedSizes: input.workerProfile.sizes,
      },
    );
  }

  for (const compiled of input.plan.compiledPrompts) {
    const actualBytes = Buffer.byteLength(compiled.prompt, 'utf8');
    if (actualBytes > input.workerProfile.maxPromptBytes) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Compiled prompt for "${compiled.imageId}" (${actualBytes} bytes) exceeds worker maxPromptBytes (${input.workerProfile.maxPromptBytes}).`,
        false,
        {
          imagePlanId: compiled.imageId,
          promptBytes: actualBytes,
          maxPromptBytes: input.workerProfile.maxPromptBytes,
        },
      );
    }
    if (
      compiled.referenceBindings.length < 1
      || compiled.referenceBindings.length > input.workerProfile.maxReferences
    ) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Reference binding count (${compiled.referenceBindings.length}) for "${compiled.imageId}" is outside worker limit 1..${input.workerProfile.maxReferences}.`,
        false,
        {
          imagePlanId: compiled.imageId,
          referenceCount: compiled.referenceBindings.length,
          maxReferences: input.workerProfile.maxReferences,
        },
      );
    }
  }

  return dims;
}

export function storageSlotRoleForOrdinal(ordinal: number): DesignRequestedRole {
  const key = ADAPTIVE_SLOT_STORAGE_KEYS[ordinal - 1];
  if (!key) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Adaptive image ordinal ${ordinal} is outside supported range ${ADAPTIVE_MIN_IMAGE_COUNT}..${ADAPTIVE_MAX_IMAGE_COUNT}.`,
    );
  }
  return key;
}

/**
 * Validates the confirmed adaptive plan and constructs an immutable execution snapshot
 * preserving exact UTF-8 compiled prompts, SHA-256 prompt hashes, and exact ordered
 * reference bindings without invoking Planner, VLM, or Prompt Compiler.
 */
export function buildAdaptiveExecutionSnapshot(input: {
  readonly campaignId: string;
  readonly generationId: string;
  readonly plan: PersistedAdaptiveCampaignPlanRecord;
  readonly ownedReferencesById: ReadonlyMap<string, AdaptiveExecutionOwnedReference>;
  readonly slotIdsByOrdinal: ReadonlyMap<number, string>;
  readonly workerProfile: AdaptiveWorkerCapabilityLimits;
  readonly workerSimulated: boolean;
  readonly admittedAt: string;
}): {
  readonly snapshot: AdaptiveExecutionSnapshot;
  readonly planEnvelope: DesignCampaignPlan;
  readonly requiredMediaIds: readonly string[];
} {
  const { plan } = input;
  if (plan.recordVersion !== ADAPTIVE_PLAN_RECORD_VERSION || plan.status !== 'PLAN_CONFIRMED') {
    throw new DesignDomainError(
      'DESIGN_CONFIRMATION_INCOMPLETE',
      'A confirmed adaptive campaign plan is required before generating images.',
    );
  }
  if (!plan.planDigest || !/^[a-f0-9]{64}$/.test(plan.planDigest)) {
    throw new DesignDomainError(
      'DESIGN_INTEGRITY_FAILED',
      'Confirmed adaptive campaign plan is missing a valid plan digest.',
      false,
    );
  }
  if (
    plan.imagePlans.length < ADAPTIVE_MIN_IMAGE_COUNT
    || plan.imagePlans.length > ADAPTIVE_MAX_IMAGE_COUNT
  ) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Confirmed plan image count (${plan.imagePlans.length}) is outside allowed range ${ADAPTIVE_MIN_IMAGE_COUNT}..${ADAPTIVE_MAX_IMAGE_COUNT}.`,
    );
  }

  const dims = assertWorkerSupportsAdaptivePlan({
    plan,
    workerProfile: input.workerProfile,
  });

  const compiledByImageId = new Map(plan.compiledPrompts.map((item) => [item.imageId, item]));
  const images: AdaptiveExecutionImageSnapshot[] = [];
  const requiredMediaIdSet = new Set<string>();
  const requiredMediaIds: string[] = [];

  for (let index = 0; index < plan.imagePlans.length; index += 1) {
    const ordinal = index + 1;
    const imagePlan = plan.imagePlans[index]!;
    const compiled = compiledByImageId.get(imagePlan.id);
    if (!compiled || typeof compiled.prompt !== 'string' || compiled.prompt.length === 0) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        `Persisted compiled prompt is missing for image plan "${imagePlan.id}".`,
        false,
      );
    }

    // Exact byte-for-byte UTF-8 integrity verification (NO trimming or Unicode normalization).
    const exactHash = sha256Hex(compiled.prompt);
    if (compiled.textDigest && exactHash !== compiled.textDigest) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        `Persisted compiled prompt digest mismatch for image plan "${imagePlan.id}".`,
        false,
        { imagePlanId: imagePlan.id },
      );
    }
    const exactBytes = Buffer.byteLength(compiled.prompt, 'utf8');
    if (exactBytes > input.workerProfile.maxPromptBytes) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Compiled prompt for "${imagePlan.id}" exceeds worker maxPromptBytes (${input.workerProfile.maxPromptBytes}).`,
      );
    }

    const orderedBindings = [...compiled.referenceBindings].sort((a, b) => a.slot - b.slot);
    if (orderedBindings.length < 1 || orderedBindings.length > input.workerProfile.maxReferences) {
      throw new DesignDomainError(
        'DESIGN_REFERENCE_REQUIRED',
        `Confirmed plan image "${imagePlan.id}" has invalid reference binding count (${orderedBindings.length}).`,
      );
    }

    let totalRefBytes = 0;
    const seenSlots = new Set<number>();
    for (let bIdx = 0; bIdx < orderedBindings.length; bIdx += 1) {
      const binding = orderedBindings[bIdx]!;
      const expectedSlot = bIdx + 1;
      if (binding.slot !== expectedSlot || seenSlots.has(binding.slot)) {
        throw new DesignDomainError(
          'DESIGN_INTEGRITY_FAILED',
          `Confirmed reference binding slot order is invalid for image "${imagePlan.id}".`,
          false,
        );
      }
      seenSlots.add(binding.slot);

      const owned = input.ownedReferencesById.get(binding.mediaId);
      if (!owned) {
        throw new DesignDomainError(
          'DESIGN_REFERENCE_REQUIRED',
          `Required product reference "${binding.mediaId}" for image "${imagePlan.id}" is unavailable.`,
          false,
          { imagePlanId: imagePlan.id, mediaId: binding.mediaId },
        );
      }
      if (owned.sha256 !== binding.sha256) {
        throw new DesignDomainError(
          'DESIGN_ANALYSIS_STALE',
          `Product reference "${binding.mediaId}" changed after plan confirmation.`,
          false,
          { imagePlanId: imagePlan.id, mediaId: binding.mediaId },
        );
      }
      if (owned.sizeBytes > input.workerProfile.maxReferenceBytes) {
        throw new DesignDomainError(
          'VALIDATION_ERROR',
          `Reference "${binding.mediaId}" exceeds worker maxReferenceBytes.`,
        );
      }
      totalRefBytes += owned.sizeBytes;
      if (!requiredMediaIdSet.has(binding.mediaId)) {
        requiredMediaIdSet.add(binding.mediaId);
        requiredMediaIds.push(binding.mediaId);
      }
    }
    if (totalRefBytes > input.workerProfile.maxTotalReferenceBytes) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Total bound reference size for "${imagePlan.id}" exceeds worker maxTotalReferenceBytes.`,
      );
    }

    const slotId = input.slotIdsByOrdinal.get(ordinal);
    if (!slotId) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        `Missing slot identifier for adaptive image ordinal ${ordinal}.`,
        false,
      );
    }

    const storageSlotRole = storageSlotRoleForOrdinal(ordinal);
    images.push({
      imagePlanId: imagePlan.id,
      slotId,
      ordinal,
      storageSlotRole,
      concept: imagePlan.concept,
      creativeIntent: imagePlan.creativeIntent,
      subjectType: imagePlan.subjectType,
      ...(compiled.presentation
        ? {
            presentation: {
              locale: 'vi-VN',
              title: compiled.presentation.title,
              description: compiled.presentation.description,
            },
          }
        : {}),
      compiledPrompt: compiled.prompt,
      compiledPromptHash: exactHash,
      compiledPromptBytes: exactBytes,
      referenceBindings: orderedBindings.map((b) => ({ ...b })),
      generationSettings: {
        aspectRatio: plan.configurationSnapshot.aspectRatio,
        width: dims.width,
        height: dims.height,
        seed: 100 + ordinal,
      },
    });
  }

  const snapshot: AdaptiveExecutionSnapshot = {
    schemaVersion: ADAPTIVE_EXECUTION_SNAPSHOT_VERSION,
    campaignId: input.campaignId,
    generationId: input.generationId,
    planId: plan.planId,
    planRevision: plan.planRevision,
    planDigest: plan.planDigest,
    trustedContextDigest: plan.trustedContextDigest,
    productProfileVersionId: plan.configurationSnapshot.approvedProductProfileId,
    approvedProfileVersion: plan.configurationSnapshot.approvedProfileVersion,
    approvedVisualProfileId: plan.configurationSnapshot.approvedVisualProfileId,
    themeId: plan.configurationSnapshot.themeId,
    compilerVersion: plan.compilerVersion,
    plannerPromptVersion: plan.plannerPromptVersion,
    workerProfileId: input.workerProfile.id,
    workerSimulated: input.workerSimulated,
    aspectRatio: plan.configurationSnapshot.aspectRatio,
    width: dims.width,
    height: dims.height,
    admittedAt: input.admittedAt,
    images,
  };

  // Embed immutable snapshot inside the existing `design_generations.plan_json` column
  // so zero DB schema migrations are required while preserving `DesignCampaignPlan` compatibility.
  const planEnvelope: DesignCampaignPlan & { readonly adaptiveExecutionSnapshot: AdaptiveExecutionSnapshot } = {
    generationId: input.generationId,
    concept: plan.artDirection?.concept ?? `Adaptive Campaign Plan ${plan.planId}`,
    theme: {
      themeId: plan.configurationSnapshot.themeId,
      themeRevision: 1,
      mood: plan.artDirection?.atmosphere ?? '',
      palette: [],
      materials: [],
      lighting: plan.artDirection?.atmosphere ?? '',
      composition: plan.artDirection?.visualStrategy ?? '',
    },
    assets: images.map((img) => ({
      slotId: img.slotId,
      requestedRole: img.storageSlotRole,
      effectiveRole: img.storageSlotRole,
      objective: img.creativeIntent,
      scene: img.concept,
      composition: img.imagePlanId,
      framing: img.subjectType,
      lighting: plan.artDirection?.atmosphere ?? '',
      props: [],
      requiredObjects: [{ name: img.imagePlanId, count: 1 }],
      preferredReferences: [],
      requiredReferences: [],
      constraints: [],
    })),
    adaptiveExecutionSnapshot: snapshot,
  };

  return { snapshot, planEnvelope, requiredMediaIds };
}

/**
 * Extracts the immutable `AdaptiveExecutionSnapshot` from a persisted generation's `plan_json`,
 * returning `null` for legacy role-based generations.
 */
export function readAdaptiveExecutionSnapshot(
  plan: DesignCampaignPlan | null | undefined,
): AdaptiveExecutionSnapshot | null {
  if (!plan || typeof plan !== 'object') return null;
  const raw = (plan as unknown as Record<string, unknown>).adaptiveExecutionSnapshot;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if ((raw as Record<string, unknown>).schemaVersion !== ADAPTIVE_EXECUTION_SNAPSHOT_VERSION) {
    return null;
  }
  return raw as AdaptiveExecutionSnapshot;
}

/**
 * Deterministically builds a worker-ready `ImageGenerationSpec` directly from an immutable
 * `AdaptiveExecutionImageSnapshot` without invoking the Prompt Compiler or re-ranking references.
 * Preserves the exact UTF-8 `compiledPrompt` byte-for-byte and exact ordered `referenceBindings`.
 */
export function buildAdaptiveImageSpecFromSnapshot(input: {
  readonly generationId: string;
  readonly snapshot: AdaptiveExecutionSnapshot;
  readonly imageSnap: AdaptiveExecutionImageSnapshot;
  readonly slot: {
    readonly id: string;
    readonly requestedRole: DesignRequestedRole;
    readonly effectiveRole: DesignRequestedRole | 'alternate-hero';
  };
  readonly pinnedRefsByMediaId: ReadonlyMap<string, AdaptiveExecutionPinnedReference>;
  readonly workerProfile: AdaptiveWorkerCapabilityLimits;
  readonly seed: number;
  readonly inferenceDefaults: {
    readonly steps: number;
    readonly sampler: string;
    readonly scheduler: string;
    readonly guidance: number;
  };
}): {
  readonly spec: ImageGenerationSpec;
  readonly orderedPinnedRefs: readonly AdaptiveExecutionPinnedReference[];
} {
  const { imageSnap, workerProfile } = input;

  // Verify exact prompt integrity before worker submission (byte-for-byte UTF-8 match).
  const livePromptHash = sha256Hex(imageSnap.compiledPrompt);
  if (livePromptHash !== imageSnap.compiledPromptHash) {
    throw new DesignDomainError(
      'DESIGN_INTEGRITY_FAILED',
      `Adaptive snapshot prompt hash mismatch for "${imageSnap.imagePlanId}".`,
      false,
      { imagePlanId: imageSnap.imagePlanId },
    );
  }
  const livePromptBytes = Buffer.byteLength(imageSnap.compiledPrompt, 'utf8');
  if (livePromptBytes > workerProfile.maxPromptBytes) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Persisted prompt for "${imageSnap.imagePlanId}" (${livePromptBytes} bytes) exceeds worker limit (${workerProfile.maxPromptBytes}).`,
      false,
    );
  }

  const supportsSize = workerProfile.sizes.some(
    (s) => s.width === imageSnap.generationSettings.width && s.height === imageSnap.generationSettings.height,
  );
  if (!supportsSize) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Worker profile "${workerProfile.id}" does not support ${imageSnap.generationSettings.width}x${imageSnap.generationSettings.height} for "${imageSnap.imagePlanId}".`,
      false,
    );
  }

  const orderedBindings = [...imageSnap.referenceBindings].sort((a, b) => a.slot - b.slot);
  if (orderedBindings.length < 1 || orderedBindings.length > workerProfile.maxReferences) {
    throw new DesignDomainError(
      'DESIGN_REFERENCE_REQUIRED',
      `Bound reference count (${orderedBindings.length}) for "${imageSnap.imagePlanId}" exceeds worker limit (${workerProfile.maxReferences}).`,
      false,
    );
  }

  const orderedPinnedRefs: AdaptiveExecutionPinnedReference[] = [];
  const wireBindings: DesignReferenceBinding[] = [];
  let totalPinnedBytes = 0;

  for (const binding of orderedBindings) {
    const pinned = input.pinnedRefsByMediaId.get(binding.mediaId);
    if (!pinned) {
      throw new DesignDomainError(
        'DESIGN_REFERENCE_REQUIRED',
        `Pinned product reference "${binding.mediaId}" is missing for adaptive image "${imageSnap.imagePlanId}".`,
        false,
        { imagePlanId: imageSnap.imagePlanId, mediaId: binding.mediaId },
      );
    }
    if (pinned.sourceSha256 !== binding.sha256) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        `Pinned reference source SHA-256 mismatch for "${binding.mediaId}" on "${imageSnap.imagePlanId}".`,
        false,
        { imagePlanId: imageSnap.imagePlanId, mediaId: binding.mediaId },
      );
    }
    if (pinned.sizeBytes > workerProfile.maxReferenceBytes) {
      throw new DesignDomainError(
        'VALIDATION_ERROR',
        `Pinned reference "${binding.mediaId}" exceeds worker maxReferenceBytes.`,
        false,
      );
    }
    totalPinnedBytes += pinned.sizeBytes;
    orderedPinnedRefs.push(pinned);
    wireBindings.push({
      slot: binding.slot,
      mediaId: pinned.mediaId,
      derivativeAssetId: pinned.assetId,
      sha256: pinned.derivativeSha256,
      role: binding.role,
    });
  }

  if (totalPinnedBytes > workerProfile.maxTotalReferenceBytes) {
    throw new DesignDomainError(
      'VALIDATION_ERROR',
      `Total pinned reference bytes (${totalPinnedBytes}) exceed worker limit (${workerProfile.maxTotalReferenceBytes}).`,
      false,
    );
  }

  const baseSpec: Omit<ImageGenerationSpec, 'specDigest'> = {
    generationId: input.generationId,
    slotId: input.slot.id,
    requestedRole: input.slot.requestedRole,
    effectiveRole: input.slot.effectiveRole,
    modelProfileId: workerProfile.id,
    prompt: {
      compilerVersion: input.snapshot.compilerVersion,
      templateVersion: input.snapshot.compilerVersion,
      text: imageSnap.compiledPrompt,
      textDigest: imageSnap.compiledPromptHash,
      inputDigest: imageSnap.compiledPromptHash,
      constraintsVersion: input.snapshot.compilerVersion,
    },
    bindings: wireBindings,
    inference: {
      width: imageSnap.generationSettings.width,
      height: imageSnap.generationSettings.height,
      seed: input.seed,
      steps: input.inferenceDefaults.steps,
      sampler: input.inferenceDefaults.sampler,
      scheduler: input.inferenceDefaults.scheduler,
      guidance: input.inferenceDefaults.guidance,
    },
    workflowDigest: workerProfile.workflowDigest,
    modelDigest: workerProfile.modelDigest,
  };

  return {
    spec: {
      ...baseSpec,
      specDigest: specDigest(baseSpec),
    },
    orderedPinnedRefs,
  };
}
