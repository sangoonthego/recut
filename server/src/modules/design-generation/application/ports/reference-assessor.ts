import type {
  ReferenceAssessmentStatus,
  ReferenceImageQualityFeatures,
} from '../../domain/reference-selection';

export interface ReferenceAssessmentInput {
  readonly mediaId: string;
  readonly sourceSha256: string;
  readonly derivativeSha256: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

export interface ReferenceAssessmentOutput {
  readonly status: ReferenceAssessmentStatus;
  readonly features?: ReferenceImageQualityFeatures;
  readonly errorDetail?: string;
}

/**
 * Outbound port for lightweight CPU-based product reference image assessment.
 * Never modifies original user media and supports deterministic caching by content SHA-256.
 */
export interface DesignReferenceAssessorPort {
  assessReference(input: ReferenceAssessmentInput): Promise<ReferenceAssessmentOutput>;
}
