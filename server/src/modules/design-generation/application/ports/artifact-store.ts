import type { DesignArtifactKind, DesignImageMime } from '../../domain/media';
import type { GeneratedPngExpectation } from './reference-processor';

export interface StoredDesignArtifact {
  readonly storageKey: string;
  readonly kind: DesignArtifactKind;
  readonly mime: DesignImageMime | 'application/json';
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ReadArtifactExpectation {
  readonly expectedSha256?: string;
  readonly expectedSizeBytes?: number;
}

export interface VerifiedStoredFile {
  readonly storageKey: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/**
 * Backend-owned artifact storage port for temporary Design Generation inputs, derivatives,
 * verified generated PNG outputs, and Worker receipts.
 * Keys are opaque; browser-facing code never receives raw filesystem paths.
 * Deletion is explicit only (no automatic destructive cleanup during S7.3).
 */
export interface DesignArtifactStore {
  putInput(input: {
    readonly campaignId: string;
    readonly artifactId: string;
    readonly bytes: Buffer;
    readonly mime: DesignImageMime;
    readonly width: number;
    readonly height: number;
  }): Promise<StoredDesignArtifact>;

  putDerivative(input: {
    readonly campaignId: string;
    readonly derivativeId: string;
    readonly bytes: Buffer;
    readonly mime: DesignImageMime;
    readonly width: number;
    readonly height: number;
    readonly expectedSha256: string;
  }): Promise<StoredDesignArtifact>;

  putGeneratedAsset(input: {
    readonly campaignId: string;
    readonly generationId: string;
    readonly artifactId: string;
    readonly bytes: Buffer;
    readonly expectation: GeneratedPngExpectation;
  }): Promise<StoredDesignArtifact>;

  putReceipt(input: {
    readonly campaignId: string;
    readonly generationId: string;
    readonly attemptId: string;
    readonly receipt: Record<string, unknown>;
  }): Promise<StoredDesignArtifact>;

  get(storageKey: string, expectation?: ReadArtifactExpectation): Promise<Buffer>;
  verify(storageKey: string, expectation?: ReadArtifactExpectation): Promise<VerifiedStoredFile>;
  /** Explicit retention/cleanup hook (idempotent when absent). */
  deleteArtifact(storageKey: string): Promise<void>;
}

