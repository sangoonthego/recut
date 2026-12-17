import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {
  CloudinaryMediaBlobStore,
  MediaBlobNotFoundError,
  type MediaBlobStore,
  type MediaRecord,
  type ProductMediaStore,
} from '../../../../product-media';
import type {
  DesignMediaPort,
  NormalizedDerivative,
  OwnedProductMediaRecord,
  ReadPrivateDesignBlobInput,
  StoredPrivateDesignBlob,
  StorePrivateDesignBlobInput,
  SupportedDesignArtifactMime,
  SupportedReferenceMime,
  VerifiedGeneratedImage,
} from '../../../application/ports/media';
import { sha256Hex } from '../../../domain/digests';
import { DesignMediaError } from '../../../domain/errors';
import { DesignDomainError } from '../../../domain/model';
import { verifyGeneratedPngBytes } from '../image/generated-png-verifier';

const MAX_DERIVATIVE_EDGE = 1536;
const MAX_DERIVATIVE_BYTES = 2_097_152;
const MAX_INPUT_PIXELS = 40_000_000;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export interface DesignMediaAdapterOptions {
  readonly storageEnvironment?: string;
  readonly blobProvider?: string;
}

function sniffArtifactMime(bytes: Uint8Array): SupportedDesignArtifactMime | undefined {
  if (bytes.length >= 8 && PNG_SIGNATURE.every((byte, idx) => bytes[idx] === byte)) {
    return 'image/png';
  }
  if (
    bytes.length >= 12
    && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.subarray(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return undefined;
}

function toOwnedRecord(record: MediaRecord): OwnedProductMediaRecord {
  return {
    id: record.id,
    projectId: record.projectId,
    productId: record.productId,
    role: record.role,
    mediaType: record.mediaType,
    sizeBytes: record.sizeBytes,
    sha256: record.sha256,
    width: record.width,
    height: record.height,
    ...(record.originalFilename ? { originalFilename: record.originalFilename } : {}),
    createdAt: record.createdAt.toISOString(),
  };
}

/**
 * Outbound storage & image normalization adapter reusing ProductMediaStore, MediaBlobStore, and sharp.
 */
export class DesignMediaAdapter implements DesignMediaPort {
  private readonly storageEnvironment: string;
  private readonly blobProvider: string;

  constructor(
    private readonly productMediaStore: ProductMediaStore,
    private readonly blobStore: MediaBlobStore,
    options: DesignMediaAdapterOptions = {},
  ) {
    const trimmed = options.storageEnvironment?.trim();
    this.storageEnvironment = trimmed && trimmed.length > 0 ? trimmed : 'test';
    const trimmedProvider = options.blobProvider?.trim();
    this.blobProvider =
      trimmedProvider && trimmedProvider.length > 0
        ? trimmedProvider
        : (blobStore instanceof CloudinaryMediaBlobStore ? 'cloudinary' : 'memory');
  }

  getBlobProvider(): string {
    return this.blobProvider;
  }

  buildPrivateStorageKey(
    projectId: string,
    kind: 'DERIVATIVE' | 'IMAGE' | 'THUMBNAIL',
    assetId: string,
  ): string {
    return `recut/${this.storageEnvironment}/${projectId}/design/${kind.toLowerCase()}/${assetId}`;
  }

  async listOwnedProductMedia(
    ownerUserId: string,
    projectId: string,
  ): Promise<readonly OwnedProductMediaRecord[]> {
    const product = await this.productMediaStore.findOwnedProduct(ownerUserId, projectId);
    if (!product) return [];
    const records = await this.productMediaStore.listMedia(product.id);
    return records
      .filter((record) => record.assetStatus === 'ready')
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder
          || left.createdAt.getTime() - right.createdAt.getTime()
          || left.id.localeCompare(right.id),
      )
      .map(toOwnedRecord);
  }

  async readOwnedMediaBytes(
    ownerUserId: string,
    mediaId: string,
  ): Promise<{ readonly media: OwnedProductMediaRecord; readonly bytes: Uint8Array } | undefined> {
    const record = await this.productMediaStore.findOwnedMedia(ownerUserId, mediaId);
    if (!record || record.assetStatus !== 'ready') return undefined;

    let buffer: Buffer;
    try {
      buffer = await this.blobStore.get(record.storageKey, record.mediaType);
    } catch (error) {
      if (error instanceof MediaBlobNotFoundError) {
        throw new DesignDomainError(
          'DESIGN_INTEGRITY_FAILED',
          'Stored reference media blob could not be located.',
          false,
        );
      }
      throw error;
    }

    const bytes = new Uint8Array(buffer);
    if (sha256Hex(bytes) !== record.sha256) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Stored reference media checksum verification failed.',
        false,
      );
    }
    return { media: toOwnedRecord(record), bytes };
  }

  async normalizeAnalysisDerivative(
    bytes: Uint8Array,
    mimeType: SupportedReferenceMime,
  ): Promise<NormalizedDerivative> {
    const sourceSha256 = sha256Hex(bytes);
    const input = Buffer.from(bytes);

    let pipeline = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
      .rotate()
      .resize({
        width: MAX_DERIVATIVE_EDGE,
        height: MAX_DERIVATIVE_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      });

    if (mimeType === 'image/png') {
      const pngResult = await pipeline.clone().png().toBuffer({ resolveWithObject: true });
      if (pngResult.data.byteLength <= MAX_DERIVATIVE_BYTES && pngResult.info.width > 0 && pngResult.info.height > 0) {
        const outBytes = new Uint8Array(pngResult.data);
        return {
          bytes: outBytes,
          mime: 'image/png',
          width: pngResult.info.width,
          height: pngResult.info.height,
          sizeBytes: outBytes.byteLength,
          sourceSha256,
          derivativeSha256: sha256Hex(outBytes),
        };
      }
      pipeline = sharp(input, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize({
          width: MAX_DERIVATIVE_EDGE,
          height: MAX_DERIVATIVE_EDGE,
          fit: 'inside',
          withoutEnlargement: true,
        });
    }

    for (const quality of [90, 80, 70, 60, 45]) {
      const jpegResult = await pipeline
        .clone()
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (jpegResult.data.byteLength <= MAX_DERIVATIVE_BYTES && jpegResult.info.width > 0 && jpegResult.info.height > 0) {
        const outBytes = new Uint8Array(jpegResult.data);
        return {
          bytes: outBytes,
          mime: 'image/jpeg',
          width: jpegResult.info.width,
          height: jpegResult.info.height,
          sizeBytes: outBytes.byteLength,
          sourceSha256,
          derivativeSha256: sha256Hex(outBytes),
        };
      }
    }

    throw new DesignDomainError(
      'VALIDATION_ERROR',
      'Normalized reference image exceeds maximum 2 MiB derivative limit.',
    );
  }

  async verifyGeneratedImage(
    bytes: Uint8Array,
    expected: {
      readonly width: number;
      readonly height: number;
      readonly maxBytes: number;
      readonly expectedSha256: string;
    },
  ): Promise<VerifiedGeneratedImage> {
    if (bytes.byteLength < 1 || bytes.byteLength > expected.maxBytes) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Generated output size is outside allowed bounds.',
        false,
      );
    }
    const actualSha256 = sha256Hex(bytes);
    if (actualSha256 !== expected.expectedSha256) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Generated output checksum mismatch.',
        false,
      );
    }
    const sniffed = sniffArtifactMime(bytes);
    if (!sniffed) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Generated output is not a valid PNG or WebP image.',
        false,
      );
    }

    const buffer = Buffer.from(bytes);
    if (sniffed === 'image/png') {
      try {
        const verifiedPng = await verifyGeneratedPngBytes(buffer, {
          expectedWidth: expected.width,
          expectedHeight: expected.height,
          maxOutputBytes: expected.maxBytes,
          expectedSha256: expected.expectedSha256,
        });
        return {
          mime: verifiedPng.mime,
          width: verifiedPng.width,
          height: verifiedPng.height,
          sizeBytes: verifiedPng.sizeBytes,
          sha256: verifiedPng.sha256,
        };
      } catch (error) {
        if (error instanceof DesignMediaError) {
          throw new DesignDomainError('DESIGN_INTEGRITY_FAILED', error.message, false);
        }
        throw error;
      }
    }

    try {
      const meta = await sharp(buffer, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      await sharp(buffer, { failOn: 'error', limitInputPixels: MAX_INPUT_PIXELS }).stats();
      if (
        meta.format !== 'webp'
        || meta.width !== expected.width
        || meta.height !== expected.height
      ) {
        throw new DesignDomainError(
          'DESIGN_INTEGRITY_FAILED',
          'Generated image dimensions or format do not match specification.',
          false,
        );
      }
      return {
        mime: sniffed,
        width: meta.width,
        height: meta.height,
        sizeBytes: bytes.byteLength,
        sha256: actualSha256,
      };
    } catch (error) {
      if (error instanceof DesignDomainError) throw error;
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Generated output failed image decode verification.',
        false,
      );
    }
  }

  async storePrivateBlob(input: StorePrivateDesignBlobInput): Promise<StoredPrivateDesignBlob> {
    const actualSha256 = sha256Hex(input.bytes);
    if (actualSha256 !== input.expectedSha256) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Blob checksum does not match expected digest.',
        false,
      );
    }
    const storageKey =
      input.storageKey
      ?? this.buildPrivateStorageKey(input.projectId, input.kind, randomUUID());
    await this.blobStore.put(storageKey, Buffer.from(input.bytes), input.mime);
    return {
      storageKey,
      sizeBytes: input.bytes.byteLength,
      sha256: actualSha256,
    };
  }

  async readAndVerifyPrivateBlob(input: ReadPrivateDesignBlobInput): Promise<Uint8Array> {
    let buffer: Buffer;
    try {
      buffer = await this.blobStore.get(input.storageKey, input.mimeType);
    } catch (error) {
      if (error instanceof MediaBlobNotFoundError) {
        throw new DesignDomainError(
          'DESIGN_INTEGRITY_FAILED',
          'Pinned private blob is missing.',
          false,
        );
      }
      throw error;
    }
    const bytes = new Uint8Array(buffer);
    if (sha256Hex(bytes) !== input.expectedSha256) {
      throw new DesignDomainError(
        'DESIGN_INTEGRITY_FAILED',
        'Pinned private blob checksum verification failed.',
        false,
      );
    }
    return bytes;
  }

  async deletePrivateBlobIfUnpinned(storageKey: string): Promise<void> {
    await this.blobStore.delete(storageKey);
  }
}
