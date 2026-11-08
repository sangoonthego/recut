export interface StoredBlob {
  readonly key: string;
  readonly sizeBytes: number;
  readonly mediaType: string;
  readonly publicId?: string;
  readonly version?: number;
}

/** Raised by get() when the blob is absent. Other failures surface as ordinary errors. */
export class MediaBlobNotFoundError extends Error {
  constructor(readonly key: string) {
    super('Media blob not found.');
    this.name = 'MediaBlobNotFoundError';
  }
}

/** Binary storage port. Keys are opaque; metadata and ownership live in the database. */
export interface MediaBlobStore {
  put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob>;
  get(key: string, mediaType?: string): Promise<Buffer>;
  /** Idempotent: deleting an absent key succeeds. */
  delete(key: string): Promise<void>;
}
