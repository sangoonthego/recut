import type {
  DesignArtifactStore,
  ReadArtifactExpectation,
  StoredDesignArtifact,
  VerifiedStoredFile,
} from '../../../application/ports/artifact-store';
import { DesignMediaError } from '../../../domain/errors';
import {
  DEFAULT_MAX_INPUT_BYTES,
  DEFAULT_MAX_OUTPUT_BYTES,
  DEFAULT_MAX_REFERENCE_BYTES,
  assertSha256Hex,
  buildDerivativeStorageKey,
  buildGeneratedAssetStorageKey,
  buildInputStorageKey,
  buildReceiptStorageKey,
  sha256Hex,
} from '../../../domain/media';
import { verifyGeneratedPngBytes } from '../image/generated-png-verifier';
import { readVerifiedFile, removeFileIfExists, writeImmutableAtomicFile } from './atomic-write';
import { resolveSafeStoragePath } from './safe-path';
import { openVerifiedStorageRoot, type VerifiedStorageRoot } from './storage-root';

const MAX_RECEIPT_BYTES = 256 * 1024;

export interface LocalDesignArtifactStoreOptions {
  readonly root: string;
  readonly repositoryRoot?: string;
  readonly maxInputBytes?: number;
  readonly maxDerivativeBytes?: number;
  readonly maxOutputBytes?: number;
  readonly maxReceiptBytes?: number;
}

export interface LocalDesignArtifactStore extends DesignArtifactStore {
  readonly rootPath: string;
}

function limitForKind(
  kind: 'input' | 'derivative' | 'generated-asset' | 'receipt',
  limits: {
    readonly maxInputBytes: number;
    readonly maxDerivativeBytes: number;
    readonly maxOutputBytes: number;
    readonly maxReceiptBytes: number;
  },
): number {
  switch (kind) {
    case 'input':
      return limits.maxInputBytes;
    case 'derivative':
      return limits.maxDerivativeBytes;
    case 'generated-asset':
      return limits.maxOutputBytes;
    case 'receipt':
      return limits.maxReceiptBytes;
  }
}

/**
 * Opens an external local-disk DesignArtifactStore verified to live outside the repository
 * and outside `.recut-data/`. All writes are atomic and immutable (no accidental overwrite).
 */
export async function openLocalDesignArtifactStore(
  options: LocalDesignArtifactStoreOptions,
): Promise<LocalDesignArtifactStore> {
  const verifiedRoot: VerifiedStorageRoot = await openVerifiedStorageRoot(
    options.root,
    options.repositoryRoot,
  );
  const limits = {
    maxInputBytes: options.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES,
    maxDerivativeBytes: options.maxDerivativeBytes ?? DEFAULT_MAX_REFERENCE_BYTES,
    maxOutputBytes: options.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES,
    maxReceiptBytes: options.maxReceiptBytes ?? MAX_RECEIPT_BYTES,
  };

  return {
    rootPath: verifiedRoot.path,

    async putInput(input): Promise<StoredDesignArtifact> {
      if (!Buffer.isBuffer(input.bytes) || input.bytes.length < 1 || input.bytes.length > limits.maxInputBytes) {
        throw new DesignMediaError('DESIGN_MEDIA_LIMIT_EXCEEDED', 'Input bytes are empty or exceed configured limit.');
      }
      const storageKey = buildInputStorageKey(input.campaignId, input.artifactId, input.mime);
      const { filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      const digest = sha256Hex(input.bytes);
      await writeImmutableAtomicFile(filePath, input.bytes);
      return {
        storageKey,
        kind: 'input',
        mime: input.mime,
        sizeBytes: input.bytes.length,
        sha256: digest,
        width: input.width,
        height: input.height,
      };
    },

    async putDerivative(input): Promise<StoredDesignArtifact> {
      if (!Buffer.isBuffer(input.bytes) || input.bytes.length < 1 || input.bytes.length > limits.maxDerivativeBytes) {
        throw new DesignMediaError('DESIGN_REFERENCE_LIMIT_EXCEEDED', 'Derivative bytes are empty or exceed limit.');
      }
      const expectedSha = assertSha256Hex(input.expectedSha256);
      const actualSha = sha256Hex(input.bytes);
      if (actualSha !== expectedSha) {
        throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Derivative SHA-256 mismatch before write.');
      }
      const storageKey = buildDerivativeStorageKey(input.campaignId, input.derivativeId, input.mime);
      const { filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      await writeImmutableAtomicFile(filePath, input.bytes);
      return {
        storageKey,
        kind: 'derivative',
        mime: input.mime,
        sizeBytes: input.bytes.length,
        sha256: actualSha,
        width: input.width,
        height: input.height,
      };
    },

    async putGeneratedAsset(input): Promise<StoredDesignArtifact> {
      const effectiveMaxBytes = Math.min(input.expectation.maxOutputBytes, limits.maxOutputBytes);
      const verified = await verifyGeneratedPngBytes(input.bytes, {
        ...input.expectation,
        maxOutputBytes: effectiveMaxBytes,
      });
      const storageKey = buildGeneratedAssetStorageKey(input.campaignId, input.generationId, input.artifactId);
      const { filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      await writeImmutableAtomicFile(filePath, verified.bytes);
      return {
        storageKey,
        kind: 'generated-asset',
        mime: 'image/png',
        sizeBytes: verified.sizeBytes,
        sha256: verified.sha256,
        width: verified.width,
        height: verified.height,
      };
    },

    async putReceipt(input): Promise<StoredDesignArtifact> {
      const encoded = Buffer.from(JSON.stringify(input.receipt, null, 2) + '\n', 'utf8');
      if (encoded.length > limits.maxReceiptBytes) {
        throw new DesignMediaError('DESIGN_MEDIA_LIMIT_EXCEEDED', 'Receipt payload exceeds maximum byte limit.');
      }
      const storageKey = buildReceiptStorageKey(input.campaignId, input.generationId, input.attemptId);
      const { filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      const digest = sha256Hex(encoded);
      await writeImmutableAtomicFile(filePath, encoded);
      return {
        storageKey,
        kind: 'receipt',
        mime: 'application/json',
        sizeBytes: encoded.length,
        sha256: digest,
      };
    },

    async get(storageKey: string, expectation?: ReadArtifactExpectation): Promise<Buffer> {
      const { parsed, filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      const result = await readVerifiedFile(filePath, limitForKind(parsed.kind, limits), expectation);
      return result.bytes;
    },

    async verify(storageKey: string, expectation?: ReadArtifactExpectation): Promise<VerifiedStoredFile> {
      const { parsed, filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      const result = await readVerifiedFile(filePath, limitForKind(parsed.kind, limits), expectation);
      return {
        storageKey,
        sizeBytes: result.sizeBytes,
        sha256: result.sha256,
      };
    },

    async deleteArtifact(storageKey: string): Promise<void> {
      const { filePath } = await resolveSafeStoragePath(verifiedRoot, storageKey);
      await removeFileIfExists(filePath);
    },
  };
}

