import type { DesignImageMime } from '../../domain/media';

export interface AuthorizedProductMediaBytes {
  readonly mediaId: string;
  readonly assetId: string;
  readonly projectId: string;
  readonly mime: DesignImageMime;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly bytes: Buffer;
}

/**
 * Server-owned, owner-scoped media reader boundary.
 * Orchestration never accepts raw filesystem paths or arbitrary browser URLs.
 */
export interface ProductMediaReader {
  readOwnedMedia(input: {
    readonly ownerUserId: string;
    readonly projectId: string;
    readonly mediaId: string;
  }): Promise<AuthorizedProductMediaBytes | undefined>;
}
