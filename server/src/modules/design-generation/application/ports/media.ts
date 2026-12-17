export type SupportedReferenceMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type SupportedDesignArtifactMime = 'image/png' | 'image/webp';

export interface OwnedProductMediaRecord {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly role: 'hero' | 'gallery' | 'demo' | 'extra_upload';
  readonly mediaType: SupportedReferenceMime;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly originalFilename?: string;
  readonly createdAt: string;
}

export interface NormalizedDerivative {
  readonly bytes: Uint8Array;
  readonly mime: SupportedReferenceMime;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly sourceSha256: string;
  readonly derivativeSha256: string;
}

export interface StorePrivateDesignBlobInput {
  readonly projectId: string;
  readonly kind: 'DERIVATIVE' | 'IMAGE' | 'THUMBNAIL';
  readonly mime: SupportedReferenceMime;
  readonly bytes: Uint8Array;
  readonly expectedSha256: string;
  /** Optional pre-allocated stable storage key persisted before external upload. */
  readonly storageKey?: string;
}

export interface StoredPrivateDesignBlob {
  readonly storageKey: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface ReadPrivateDesignBlobInput {
  readonly storageKey: string;
  readonly mimeType: SupportedDesignArtifactMime | SupportedReferenceMime;
  readonly expectedSha256: string;
}

export interface VerifiedGeneratedImage {
  readonly mime: SupportedDesignArtifactMime;
  readonly width: number;
  readonly height: number;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/**
 * Port for reading owned ProductMedia, normalizing derivatives (<=1536px, <=2 MiB, EXIF stripped),
 * verifying worker output images, and storing/verifying private Design image blobs by SHA-256.
 */
export interface DesignMediaPort {
  listOwnedProductMedia(ownerUserId: string, projectId: string): Promise<readonly OwnedProductMediaRecord[]>;
  readOwnedMediaBytes(
    ownerUserId: string,
    mediaId: string,
  ): Promise<{ readonly media: OwnedProductMediaRecord; readonly bytes: Uint8Array } | undefined>;
  normalizeAnalysisDerivative(
    bytes: Uint8Array,
    mimeType: SupportedReferenceMime,
  ): Promise<NormalizedDerivative>;
  verifyGeneratedImage(
    bytes: Uint8Array,
    expected: { readonly width: number; readonly height: number; readonly maxBytes: number; readonly expectedSha256: string },
  ): Promise<VerifiedGeneratedImage>;
  /** Returns the configured blob provider tag (`cloudinary`, `memory`, `local`) for durable asset metadata. */
  getBlobProvider?(): string;
  /** Builds a deterministic, collision-free private storage key before persisting upload intent. */
  buildPrivateStorageKey?(
    projectId: string,
    kind: 'DERIVATIVE' | 'IMAGE' | 'THUMBNAIL',
    assetId: string,
  ): string;
  storePrivateBlob(input: StorePrivateDesignBlobInput): Promise<StoredPrivateDesignBlob>;
  readAndVerifyPrivateBlob(input: ReadPrivateDesignBlobInput): Promise<Uint8Array>;
  deletePrivateBlobIfUnpinned(storageKey: string): Promise<void>;
}
