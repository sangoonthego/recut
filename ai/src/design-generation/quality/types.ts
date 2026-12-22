/**
 * ReCut Design Generation — Multidimensional Image Quality Assessment & Defect Taxonomy Contracts
 * Task: RECUT-DG-S3-P03A
 *
 * Pure stateless evaluation types. Zero DB writes, zero lifecycle ownership, zero GPU dependencies.
 */

export const IMAGE_QUALITY_ASSESSMENT_VERSION = 'image-quality-assessment.v1' as const;
export const DEFECT_TAXONOMY_VERSION = 'design-defect-taxonomy.v1' as const;
export const RUBRIC_WEIGHTS_VERSION = 'engineering-rubric.v1' as const;

export const QUALITY_DIMENSIONS = [
  'PRODUCT_IDENTITY',
  'HUMAN_ANATOMY',
  'LABEL_TEXT_FIDELITY',
  'CREATIVE_ADHERENCE',
  'COMPOSITION_VISIBILITY',
  'VISUAL_INTEGRITY',
] as const;

export type QualityDimension = (typeof QUALITY_DIMENSIONS)[number];

/**
 * Initial engineering weights (not scientifically calibrated).
 * Always versioned and configurable; normalized dynamically over ASSESSED dimensions only.
 */
export const DEFAULT_DIMENSION_WEIGHTS: Readonly<Record<QualityDimension, number>> = {
  PRODUCT_IDENTITY: 0.30,
  HUMAN_ANATOMY: 0.20,
  LABEL_TEXT_FIDELITY: 0.15,
  CREATIVE_ADHERENCE: 0.15,
  COMPOSITION_VISIBILITY: 0.10,
  VISUAL_INTEGRITY: 0.10,
};

export type DimensionAssessmentStatus = 'ASSESSED' | 'NOT_APPLICABLE' | 'NOT_ASSESSED';

/**
 * Ordinal rubric:
 * 4 = No meaningful defect observed
 * 3 = Minor defect
 * 2 = Noticeable defect
 * 1 = Major defect
 * 0 = Critical failure
 */
export type OrdinalRubricScore = 0 | 1 | 2 | 3 | 4;

export type DefectSeverity = 'MINOR' | 'MODERATE' | 'MAJOR' | 'CRITICAL';

export type AssessmentMethod =
  | 'DETERMINISTIC_CPU'
  | 'PRETRAINED_CV'
  | 'OCR_ENGINE'
  | 'MANAGED_VLM'
  | 'VISUAL_REVIEW'
  | 'HYBRID';

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';

export type SubjectType = 'PRODUCT_ONLY' | 'HANDS' | 'HUMAN_MODEL';

export const DEFECT_CODES = [
  // Product identity & fidelity
  'PRODUCT_IDENTITY_MISMATCH',
  'PRODUCT_SILHOUETTE_DISTORTION',
  'PRODUCT_COLOR_DRIFT',
  'PACKAGING_STRUCTURE_DISTORTION',
  'THEME_MATERIAL_LEAKAGE',
  'PRODUCT_DUPLICATION',
  // Label & text fidelity
  'LABEL_TEXT_CORRUPTION',
  'BRAND_TEXT_MISMATCH',
  'UNSUPPORTED_LABEL_CONTENT',
  'UNREADABLE_PRIMARY_LABEL',
  // Human anatomy & physical interaction
  'EXTRA_HAND',
  'EXTRA_LIMB',
  'MALFORMED_HAND',
  'IMPLAUSIBLE_GRIP',
  'INVALID_HAND_OBJECT_CONTACT',
  'INVALID_DROPPER_INTERACTION',
  // Creative adherence & composition
  'CREATIVE_CONCEPT_MISMATCH',
  'HUMAN_PRESENCE_VIOLATION',
  'THEME_MISMATCH',
  'DISTRACTING_FOREGROUND_PROP',
  'INSUFFICIENT_PRODUCT_VISIBILITY',
  // Visual integrity
  'IMAGE_CORRUPTION',
  'UNINTENDED_WATERMARK',
  'UNINTENDED_VISUAL_ARTIFACT',
] as const;

export type DefectCode = (typeof DEFECT_CODES)[number];

export const ROOT_CAUSE_CATEGORIES = [
  'PROMPT_UNDERSPECIFICATION',
  'PROMPT_CONTRADICTION',
  'MODEL_ADHERENCE_FAILURE',
  'PHYSICAL_INTERACTION_FAILURE',
  'REFERENCE_CONFLICT',
  'AMBIGUOUS_VISUAL_EVIDENCE',
] as const;

export type RootCauseCategory = (typeof ROOT_CAUSE_CATEGORIES)[number];

export const INTERVENTION_TYPES = [
  'PROMPT_CONSTRAINT_REFINEMENT',
  'SEED_VARIATION',
  'REFERENCE_CONDITIONING_REFINEMENT',
  'PRODUCT_REGION_PRESERVATION',
  'LOCALIZED_INPAINTING',
  'SAMPLING_CONFIGURATION_EXPERIMENT',
  'LORA_ABLATION',
  'MANUAL_REVIEW',
] as const;

export type InterventionType = (typeof INTERVENTION_TYPES)[number];

export type QualityDecision =
  | 'QUALITY_PASS'
  | 'QUALITY_REVIEW_REQUIRED'
  | 'QUALITY_FAIL'
  | 'QUALITY_NOT_ASSESSED';

export interface RegionReference {
  readonly coordinateSystem: 'normalized_xyxy';
  /** Must be null unless derived from an actual detector or verified manual annotation. */
  readonly bbox: readonly [number, number, number, number] | null;
  readonly bboxSource: 'NONE' | 'DETECTOR' | 'VERIFIED_ANNOTATION';
  readonly qualitativeLocation: string;
}

export interface DefectEvidence {
  readonly outputAssetId: string;
  readonly region: RegionReference;
  readonly referenceMediaIds: readonly string[];
  readonly sourceConstraintIds: readonly string[];
}

export interface RootCauseHypothesis {
  readonly category: RootCauseCategory;
  readonly hypothesis: string;
  readonly promptEvidence?: string;
  readonly confidence: ConfidenceLevel;
}

export interface DefectFinding {
  readonly defectCode: DefectCode;
  readonly dimension: QualityDimension;
  readonly severity: DefectSeverity;
  readonly observation: string;
  readonly expectedBehavior: string;
  readonly evidence: DefectEvidence;
  readonly assessmentMethod: AssessmentMethod;
  readonly confidence: ConfidenceLevel;
  readonly rootCauseHypotheses: readonly RootCauseHypothesis[];
  readonly recommendedInterventions: readonly InterventionType[];
}

export interface DimensionAssessment {
  readonly dimension: QualityDimension;
  readonly status: DimensionAssessmentStatus;
  readonly score: OrdinalRubricScore | null;
  readonly maxDefectSeverity: DefectSeverity | null;
  readonly evidenceSummary: string;
  readonly applicableConstraints: readonly string[];
  readonly assessmentMethod: AssessmentMethod;
  readonly confidence: ConfidenceLevel;
  readonly uncertaintyNotes?: string;
  readonly explanation: string;
}

export interface OcrFieldMeasurement {
  readonly fieldName: string;
  readonly referenceTranscription: string | null;
  readonly rawObservedText: string | null;
  readonly normalizedObservedText: string | null;
  readonly normalizationRules: readonly string[];
  readonly cer: number | null;
  readonly visibility: 'READABLE' | 'PARTIALLY_READABLE' | 'UNREADABLE_SMALL_OR_ANGLED' | 'ABSENT';
  readonly method: AssessmentMethod;
  readonly confidence: ConfidenceLevel;
  readonly notes?: string;
}

export interface CpuImageDiagnostics {
  readonly validImage: boolean;
  readonly format: string | null;
  readonly width: number;
  readonly height: number;
  readonly expectedWidth: number;
  readonly expectedHeight: number;
  readonly dimensionsMatch: boolean;
  readonly byteLength: number;
  readonly sha256: string;
  readonly sha256MatchesExpected: boolean;
  readonly channelStdDevMean: number;
  readonly clippedHighlightRatio: number;
  readonly clippedShadowRatio: number;
  readonly edgeEnergyScore: number;
  readonly likelyBlankOrCorrupt: boolean;
  readonly elapsedMs: number;
}

export interface PromptAuditFinding {
  readonly category: RootCauseCategory;
  readonly code: string;
  readonly detail: string;
  readonly matchedExcerpt?: string;
}

export interface PromptQualityAudit {
  readonly promptSha256: string;
  readonly promptBytes: number;
  readonly withinWorkerByteLimit: boolean;
  readonly subjectType: SubjectType;
  readonly mentionsParticipantCount: boolean;
  readonly mentionsExplicitHandCount: boolean;
  readonly mentionsExplicitHandAssignments: boolean;
  readonly pluralHandsOccurrences: number;
  readonly mentionsMetallicStyling: boolean;
  readonly mentionsWhiteCapExplicitly: boolean;
  readonly hasEnvironmentalMaterialGuard: boolean;
  readonly findings: readonly PromptAuditFinding[];
}

export interface InterventionCandidate {
  readonly rank: number;
  readonly interventionType: InterventionType;
  readonly targetDefect: DefectCode;
  readonly supportingObservation: string;
  readonly rootCauseHypothesis: string;
  readonly expectedBenefit: string;
  readonly implementationCost: 'LOW' | 'MEDIUM' | 'HIGH';
  readonly gpuCost: 'ZERO' | 'LOW' | 'MEDIUM' | 'HIGH';
  readonly productFidelityRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  readonly creativeAdherenceRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  readonly validationRequirement: string;
}

export interface QualityScoreSummary {
  readonly weightsVersion: string;
  readonly normalizedWeightedScore: number | null;
  readonly applicableDimensionCount: number;
  readonly assessedDimensionCount: number;
  readonly notApplicableDimensions: readonly QualityDimension[];
  readonly notAssessedDimensions: readonly QualityDimension[];
  readonly coverageRatio: number;
  readonly calibrationDisclaimer: string;
}

export interface ImageQualityAssessment {
  readonly schemaVersion: typeof IMAGE_QUALITY_ASSESSMENT_VERSION;
  readonly taxonomyVersion: typeof DEFECT_TAXONOMY_VERSION;
  readonly baselineId: string;
  readonly campaignId: string;
  readonly generationId: string;
  readonly imagePlanId: string;
  readonly outputAssetId: string;
  readonly outputSha256: string;
  readonly compiledPromptSha256: string;
  readonly referenceMediaIds: readonly string[];
  readonly subjectType: SubjectType;
  /** Explicitly separate from qualityDecision: a SUCCEEDED generation may still fail quality. */
  readonly generationJobStatus: 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'REVIEW_REQUIRED';
  readonly qualityDecision: QualityDecision;
  readonly decisionReasons: readonly string[];
  readonly scoreSummary: QualityScoreSummary;
  readonly dimensions: Readonly<Record<QualityDimension, DimensionAssessment>>;
  readonly findings: readonly DefectFinding[];
  readonly ocrMeasurements: readonly OcrFieldMeasurement[];
  readonly cpuDiagnostics: CpuImageDiagnostics | null;
  readonly promptAudit: PromptQualityAudit | null;
  readonly interventionCandidates: readonly InterventionCandidate[];
  readonly assessedAt: string;
  readonly evaluatorNote: string;
}

export interface QualityValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}
