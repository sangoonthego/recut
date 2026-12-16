import { createHash } from 'node:crypto';
import { DesignMediaError } from './errors';

export type DesignImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type DesignArtifactKind = 'input' | 'derivative' | 'generated-asset' | 'receipt';

export const SUPPORTED_DESIGN_IMAGE_MIMES: readonly DesignImageMime[] = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const DEFAULT_MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_INPUT_PIXELS = 40_000_000;
export const DEFAULT_MAX_INPUT_DIMENSION = 16_384;
export const DEFAULT_MAX_REFERENCE_BYTES = 2 * 1024 * 1024;
export const DEFAULT_MAX_REFERENCE_DIMENSION = 4096;
export const DEFAULT_MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
export const DEFAULT_GENERATED_DIMENSION = 1024;

export const SAFE_DESIGN_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
export const SHA256_HEX_PATTERN = /^[a-f0-9]{64}$/;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

const MIME_TO_EXTENSION: Readonly<Record<DesignImageMime, string>> = Object.freeze({
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
});

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function sniffDesignImageMime(bytes: Uint8Array): DesignImageMime | undefined {
  if (bytes.length >= 8 && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12
    && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return undefined;
}

/** Detects APNG animation control chunk (acTL) prior to IDAT. */
export function hasPngAnimationChunk(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || sniffDesignImageMime(bytes) !== 'image/png') return false;
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length =
      ((bytes[offset]! << 24) >>> 0)
      | (bytes[offset + 1]! << 16)
      | (bytes[offset + 2]! << 8)
      | bytes[offset + 3]!;
    const chunkType = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    if (chunkType === 'acTL') return true;
    if (chunkType === 'IDAT' || chunkType === 'IEND') return false;
    const next = offset + 12 + length;
    if (next <= offset || next > bytes.length) return false;
    offset = next;
  }
  return false;
}

/** Detects WebP extended header (VP8X) animation flag bit (0x02). */
export function hasWebpAnimationFlag(bytes: Uint8Array): boolean {
  if (bytes.length < 21 || sniffDesignImageMime(bytes) !== 'image/webp') return false;
  const chunkFourCc = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  return chunkFourCc === 'VP8X' && (bytes[20]! & 0x02) !== 0;
}

export function assertSafeDesignId(value: string, label = 'identifier'): string {
  if (typeof value !== 'string' || !SAFE_DESIGN_ID_PATTERN.test(value) || value.toLowerCase() === '.recut-data') {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', `Invalid ${label}.`);
  }
  return value;
}

export function assertSha256Hex(value: string): string {
  if (typeof value !== 'string' || !SHA256_HEX_PATTERN.test(value)) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Expected a 64-character lowercase SHA-256 hex digest.');
  }
  return value;
}

export function extensionForDesignMime(mime: DesignImageMime): string {
  return MIME_TO_EXTENSION[mime];
}

export function buildInputStorageKey(campaignId: string, artifactId: string, mime: DesignImageMime): string {
  return `campaigns/${assertSafeDesignId(campaignId, 'campaignId')}/inputs/${assertSafeDesignId(artifactId, 'artifactId')}.${extensionForDesignMime(mime)}`;
}

export function buildDerivativeStorageKey(campaignId: string, derivativeId: string, mime: DesignImageMime): string {
  return `campaigns/${assertSafeDesignId(campaignId, 'campaignId')}/derivatives/${assertSafeDesignId(derivativeId, 'derivativeId')}.${extensionForDesignMime(mime)}`;
}

export function buildGeneratedAssetStorageKey(campaignId: string, generationId: string, artifactId: string): string {
  return `campaigns/${assertSafeDesignId(campaignId, 'campaignId')}/generations/${assertSafeDesignId(generationId, 'generationId')}/assets/${assertSafeDesignId(artifactId, 'artifactId')}.png`;
}

export function buildReceiptStorageKey(campaignId: string, generationId: string, attemptId: string): string {
  return `campaigns/${assertSafeDesignId(campaignId, 'campaignId')}/generations/${assertSafeDesignId(generationId, 'generationId')}/receipts/${assertSafeDesignId(attemptId, 'attemptId')}.json`;
}

export interface NormalizedDerivativeSummary {
  readonly sha256: string;
  readonly sizeBytes: number;
}

export interface DesignReferenceMetadataShape {
  readonly mediaId: string;
  readonly sha256: string;
  readonly roles: readonly string[];
  readonly identityMatch: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  readonly quality: 'USABLE' | 'LIMITED' | 'UNUSABLE';
  readonly evidence: readonly unknown[];
}

export interface AvailableReferenceHandoff<TMetadata extends DesignReferenceMetadataShape = DesignReferenceMetadataShape> {
  readonly metadata: TMetadata;
  readonly derivativeAssetId: string;
  readonly derivativeSha256: string;
  readonly sizeBytes: number;
}

/**
 * Pure handoff builder associating a verified derivative with caller-supplied ReferenceMetadata
 * for evaluateBaselineEligibility() / prepareDesignCampaign(), without fabricating semantic roles.
 */
export function buildAvailableReferenceHandoff<TMetadata extends DesignReferenceMetadataShape>(
  derivativeAssetId: string,
  derivative: NormalizedDerivativeSummary,
  metadata: TMetadata,
): AvailableReferenceHandoff<TMetadata> {
  assertSafeDesignId(derivativeAssetId, 'derivativeAssetId');
  assertSha256Hex(derivative.sha256);
  if (!Number.isSafeInteger(derivative.sizeBytes) || derivative.sizeBytes < 1) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Derivative byte size must be a positive integer.');
  }
  if (metadata.sha256 !== derivative.sha256) {
    throw new DesignMediaError(
      'DESIGN_HANDOFF_DIGEST_MISMATCH',
      'ReferenceMetadata sha256 does not match the normalized derivative digest.',
    );
  }
  return Object.freeze({
    metadata,
    derivativeAssetId,
    derivativeSha256: derivative.sha256,
    sizeBytes: derivative.sizeBytes,
  });
}
