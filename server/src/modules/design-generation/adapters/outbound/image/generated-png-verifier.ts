import sharp, { type Metadata } from 'sharp';
import type { GeneratedPngExpectation, VerifiedGeneratedPng } from '../../../application/ports/reference-processor';
import { DesignMediaError } from '../../../domain/errors';
import {
  DEFAULT_MAX_INPUT_PIXELS,
  assertSha256Hex,
  hasPngAnimationChunk,
  sha256Hex,
  sniffDesignImageMime,
} from '../../../domain/media';

/**
 * Strictly verifies Worker-returned PNG output bytes (exact signature, non-APNG, byte limit,
 * SHA-256 match, exact dimensions, full pixel decode) and returns the original bytes unmodified.
 */
export async function verifyGeneratedPngBytes(
  bytes: Buffer,
  expectation: GeneratedPngExpectation,
): Promise<VerifiedGeneratedPng> {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated PNG output is empty.');
  }
  if (
    !Number.isSafeInteger(expectation.maxOutputBytes)
    || expectation.maxOutputBytes < 1
    || !Number.isSafeInteger(expectation.expectedWidth)
    || expectation.expectedWidth < 1
    || !Number.isSafeInteger(expectation.expectedHeight)
    || expectation.expectedHeight < 1
  ) {
    throw new DesignMediaError('DESIGN_STORAGE_CONFIG_INVALID', 'Invalid generated PNG verification limits.');
  }

  const expectedSha = assertSha256Hex(expectation.expectedSha256);

  if (bytes.length > expectation.maxOutputBytes) {
    throw new DesignMediaError('DESIGN_MEDIA_LIMIT_EXCEEDED', 'Generated PNG exceeds maximum output byte limit.');
  }

  if (sniffDesignImageMime(bytes) !== 'image/png') {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated output does not have a valid PNG signature.');
  }

  if (hasPngAnimationChunk(bytes)) {
    throw new DesignMediaError('DESIGN_MEDIA_ANIMATED', 'Generated PNG must not be animated.');
  }

  const actualSha = sha256Hex(bytes);
  if (actualSha !== expectedSha) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated PNG SHA-256 does not match expected digest.');
  }

  const maxPixels = Math.max(
    DEFAULT_MAX_INPUT_PIXELS,
    expectation.expectedWidth * expectation.expectedHeight,
  );

  let metadata: Metadata;
  try {
    metadata = await sharp(bytes, { failOn: 'error', limitInputPixels: maxPixels }).metadata();
  } catch {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated PNG header is unreadable.');
  }

  if (metadata.format !== 'png' || (metadata.pages ?? 1) > 1) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated output is not a single-frame PNG.');
  }

  if (metadata.width !== expectation.expectedWidth || metadata.height !== expectation.expectedHeight) {
    throw new DesignMediaError(
      'DESIGN_ARTIFACT_DIMENSIONS_MISMATCH',
      'Generated PNG dimensions do not match expected output resolution.',
    );
  }

  try {
    await sharp(bytes, { failOn: 'error', limitInputPixels: maxPixels }).stats();
  } catch {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Generated PNG pixel data is corrupted.');
  }

  // Return exact original bytes without re-encoding or metadata mutation.
  return {
    bytes,
    mime: 'image/png',
    width: metadata.width,
    height: metadata.height,
    sizeBytes: bytes.length,
    sha256: actualSha,
  };
}
