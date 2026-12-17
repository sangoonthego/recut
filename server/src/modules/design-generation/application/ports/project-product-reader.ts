import type { DesignImageMime } from '../../domain/media';

export interface OwnedProjectProductInfo {
  readonly projectId: string;
  readonly projectTitle: string;
  readonly productId: string;
  readonly name: string | null;
  readonly brand: string | null;
  readonly category: string | null;
  readonly summary: string | null;
}

export interface OwnedProductMediaItem {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly role: 'hero' | 'gallery' | 'demo' | 'extra_upload';
  readonly mediaType: DesignImageMime;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly originalFilename: string | null;
  readonly createdAt: Date;
}

/**
 * Owner-scoped read boundary over existing project, product, and ProductMedia records.
 */
export interface ProjectProductReader {
  findOwnedProjectProduct(
    ownerUserId: string,
    projectId: string,
  ): Promise<OwnedProjectProductInfo | undefined>;

  listOwnedProductMedia(
    ownerUserId: string,
    projectId: string,
  ): Promise<readonly OwnedProductMediaItem[]>;
}

