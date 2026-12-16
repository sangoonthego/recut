import type {
  GeneratedPngExpectation,
  ImageValidationLimits,
  NormalizedReferenceDerivative,
  NormalizeReferenceInput,
  ReferenceProcessor,
  ValidatedImageInfo,
  VerifiedGeneratedPng,
} from '../../../application/ports/reference-processor';
import { DesignMediaError } from '../../../domain/errors';
import {
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_INPUT_DIMENSION,
  DEFAULT_MAX_INPUT_PIXELS,
} from '../../../domain/media';
import { verifyGeneratedPngBytes } from './generated-png-verifier';
import { encodeNormalizedReference } from './image-encoder';
import { validateDesignImageBytes } from './image-validator';

/**
 * Sharp-backed implementation of ReferenceProcessor.
 * Preserves original uploaded bytes unchanged and never invents semantic reference roles.
 */
export class SharpReferenceProcessor implements ReferenceProcessor {
  async validateImage(
    bytes: Buffer,
    options?: { readonly declaredMime?: string; readonly limits?: ImageValidationLimits },
  ): Promise<ValidatedImageInfo> {
    return validateDesignImageBytes(bytes, options);
  }

  async normalizeReference(input: NormalizeReferenceInput): Promise<NormalizedReferenceDerivative> {
    const { limits } = input;
    if (
      !Number.isSafeInteger(limits.maxReferenceBytes)
      || limits.maxReferenceBytes < 1
      || !Number.isSafeInteger(limits.maxReferenceDimension)
      || limits.maxReferenceDimension < 1
    ) {
      throw new DesignMediaError('DESIGN_STORAGE_CONFIG_INVALID', 'Invalid reference normalization limits.');
    }

    const maxInputPixels = limits.maxInputPixels ?? DEFAULT_MAX_INPUT_PIXELS;
    const sourceInfo = await validateDesignImageBytes(input.bytes, {
      declaredMime: input.declaredMime,
      limits: {
        maxInputBytes: limits.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES,
        maxInputPixels,
        maxDimension: limits.maxInputDimension ?? DEFAULT_MAX_INPUT_DIMENSION,
      },
    });

    const encoded = await encodeNormalizedReference(input.bytes, sourceInfo, {
      maxReferenceBytes: limits.maxReferenceBytes,
      maxReferenceDimension: limits.maxReferenceDimension,
      maxInputPixels,
    });

    // Re-validate final normalized derivative bytes before returning.
    const verified = await validateDesignImageBytes(encoded.bytes, {
      declaredMime: encoded.mime,
      limits: {
        maxInputBytes: limits.maxReferenceBytes,
        maxInputPixels,
        maxDimension: limits.maxReferenceDimension,
      },
    });

    return {
      bytes: encoded.bytes,
      mime: verified.mime,
      width: verified.width,
      height: verified.height,
      sizeBytes: verified.sizeBytes,
      sha256: verified.sha256,
      sourceSha256: sourceInfo.sha256,
      sourceMime: sourceInfo.mime,
      sourceWidth: sourceInfo.width,
      sourceHeight: sourceInfo.height,
    };
  }

  async verifyGeneratedPng(
    bytes: Buffer,
    expectation: GeneratedPngExpectation,
  ): Promise<VerifiedGeneratedPng> {
    return verifyGeneratedPngBytes(bytes, expectation);
  }
}

