import { MediaBlobNotFoundError, type MediaBlobStore, type StoredBlob } from '../../../application/ports/media-blob-store';

/**
 * Process-local blob adapter for development and tests. Bytes do not survive a restart, so metadata rows
 * outlive their blobs after a restart; the content route then reports NOT_FOUND.
 */
export class MemoryMediaBlobStore implements MediaBlobStore {
  private readonly blobs = new Map<string, { readonly bytes: Buffer; readonly mediaType: string }>();

  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    this.blobs.set(key, { bytes: Buffer.from(bytes), mediaType });
    return { key, sizeBytes: bytes.byteLength, mediaType };
  }

  async get(key: string): Promise<Buffer> {
    const blob = this.blobs.get(key);
    if (!blob) throw new MediaBlobNotFoundError(key);
    return Buffer.from(blob.bytes);
  }

  async delete(key: string): Promise<void> {
    this.blobs.delete(key);
  }

  has(key: string): boolean {
    return this.blobs.has(key);
  }

  count(): number {
    return this.blobs.size;
  }
}
