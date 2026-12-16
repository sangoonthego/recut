import type { DesignImageMime } from '../../domain/media';

export interface ImageValidationLimits {
  readonly maxInputBytes?: number;
  readonly maxInputPixels?: number;
  readonly maxDimension?: number;
}

export interface ValidatedImageInfo {
  readonly mime: DesignImageMime;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly hasAlpha: boolean;
  readonly sha256: string;
}

export interface ReferenceNormalizationLimits {
  readonly maxInputBytes?: number;
  readonly maxInputPixels?: number;
  readonly maxInputDimension?: number;
  readonly maxReferenceBytes: number;
  readonly maxReferenceDimension: number;
}

export interface NormalizeReferenceInput {
  readonly bytes: Buffer;
  readonly declaredMime?: string;
  readonly limits: ReferenceNormalizationLimits;
}

export interface NormalizedReferenceDerivative {
  readonly bytes: Buffer;
  readonly mime: DesignImageMime;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly sourceSha256: string;
  readonly sourceMime: DesignImageMime;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
}

export interface GeneratedPngExpectation {
  readonly expectedSha256: string;
  readonly expectedWidth: number;
  readonly expectedHeight: number;
  readonly maxOutputBytes: number;
}

export interface VerifiedGeneratedPng {
  readonly bytes: Buffer;
  readonly mime: 'image/png';
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/** Port for validating and normalizing server-owned reference images into Worker-compatible derivatives. */
export interface ReferenceProcessor {
  validateImage(
    bytes: Buffer,
    options?: { readonly declaredMime?: string; readonly limits?: ImageValidationLimits },
  ): Promise<ValidatedImageInfo>;
  normalizeReference(input: NormalizeReferenceInput): Promise<NormalizedReferenceDerivative>;
  verifyGeneratedPng(bytes: Buffer, expectation: GeneratedPngExpectation): Promise<VerifiedGeneratedPng>;
}

