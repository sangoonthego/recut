import sharp, { type Metadata } from 'sharp';
import type { ImageValidationLimits, ValidatedImageInfo } from '../../../application/ports/reference-processor';
import { DesignMediaError } from '../../../domain/errors';
import {
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_INPUT_DIMENSION,
  DEFAULT_MAX_INPUT_PIXELS,
  hasPngAnimationChunk,
  hasWebpAnimationFlag,
  sha256Hex,
  sniffDesignImageMime,
  type DesignImageMime,
} from '../../../domain/media';

const SHARP_FORMAT_TO_MIME: Readonly<Record<string, DesignImageMime | undefined>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function resolvePositiveLimit(value: number | undefined, fallback: number): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved < 1) {
    throw new DesignMediaError('DESIGN_STORAGE_CONFIG_INVALID', 'Image validation limit must be a positive integer.');
  }
  return resolved;
}

function effectiveOrientedDimensions(
  width: number,
  height: number,
  orientation: number | undefined,
): { readonly width: number; readonly height: number } {
  // EXIF orientations 5..8 transpose width and height.
  if (orientation !== undefined && orientation >= 5 && orientation <= 8) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Validates raw image bytes using magic-byte sniffing, optional declared-MIME verification,
 * animation rejection (WebP pages & APNG acTL), pixel/dimension bounds, and full Sharp decode.
 */
export async function validateDesignImageBytes(
  bytes: Buffer,
  options?: { readonly declaredMime?: string; readonly limits?: ImageValidationLimits },
): Promise<ValidatedImageInfo> {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new DesignMediaError('DESIGN_MEDIA_EMPTY', 'Image payload is empty.');
  }

  const maxInputBytes = resolvePositiveLimit(options?.limits?.maxInputBytes, DEFAULT_MAX_INPUT_BYTES);
  const maxInputPixels = resolvePositiveLimit(options?.limits?.maxInputPixels, DEFAULT_MAX_INPUT_PIXELS);
  const maxDimension = resolvePositiveLimit(options?.limits?.maxDimension, DEFAULT_MAX_INPUT_DIMENSION);

  if (bytes.length > maxInputBytes) {
    throw new DesignMediaError('DESIGN_MEDIA_LIMIT_EXCEEDED', 'Image payload exceeds maximum input byte limit.');
  }

  const sniffedMime = sniffDesignImageMime(bytes);
  if (!sniffedMime) {
    throw new DesignMediaError('DESIGN_MEDIA_UNSUPPORTED_FORMAT', 'Image signature is not JPEG, PNG, or WebP.');
  }

  const declared = options?.declaredMime?.trim().toLowerCase();
  if (declared && declared !== sniffedMime) {
    throw new DesignMediaError('DESIGN_MEDIA_MIME_MISMATCH', 'Declared MIME type does not match actual image bytes.');
  }

  if (sniffedMime === 'image/png' && hasPngAnimationChunk(bytes)) {
    throw new DesignMediaError('DESIGN_MEDIA_ANIMATED', 'Animated PNG images are not supported.');
  }
  if (sniffedMime === 'image/webp' && hasWebpAnimationFlag(bytes)) {
    throw new DesignMediaError('DESIGN_MEDIA_ANIMATED', 'Animated WebP images are not supported.');
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(bytes, { failOn: 'error', limitInputPixels: maxInputPixels }).metadata();
  } catch {
    throw new DesignMediaError('DESIGN_MEDIA_CORRUPTED', 'Image header could not be decoded safely.');
  }

  const decodedMime = SHARP_FORMAT_TO_MIME[metadata.format ?? ''];
  if (!decodedMime || decodedMime !== sniffedMime) {
    throw new DesignMediaError('DESIGN_MEDIA_UNSUPPORTED_FORMAT', 'Decoded image format does not match supported signature.');
  }

  if ((metadata.pages ?? 1) > 1) {
    throw new DesignMediaError('DESIGN_MEDIA_ANIMATED', 'Animated multi-frame images are not supported.');
  }

  if (!metadata.width || !metadata.height) {
    throw new DesignMediaError('DESIGN_MEDIA_CORRUPTED', 'Image dimensions are missing or invalid.');
  }

  const oriented = effectiveOrientedDimensions(metadata.width, metadata.height, metadata.orientation);
  if (
    oriented.width < 1
    || oriented.height < 1
    || oriented.width > maxDimension
    || oriented.height > maxDimension
    || oriented.width * oriented.height > maxInputPixels
  ) {
    throw new DesignMediaError('DESIGN_MEDIA_DIMENSIONS_EXCEEDED', 'Image dimensions exceed safe bounds.');
  }

  // Force a full pixel decode so truncated or corrupted bodies fail closed.
  try {
    await sharp(bytes, { failOn: 'error', limitInputPixels: maxInputPixels }).stats();
  } catch {
    throw new DesignMediaError('DESIGN_MEDIA_CORRUPTED', 'Image pixel payload is corrupted or truncated.');
  }

  return {
    mime: decodedMime,
    width: oriented.width,
    height: oriented.height,
    sizeBytes: bytes.length,
    hasAlpha: Boolean(metadata.hasAlpha),
    sha256: sha256Hex(bytes),
  };
}
