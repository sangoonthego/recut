import type { MediaType, Money, ProductMediaRole } from '../../domain/model';

export type MediaAssetStatus = 'pending' | 'ready' | 'failed' | 'deleted';

export interface ProductRecord {
  readonly id: string;
  readonly projectId: string;
  readonly price: Money | undefined;
  readonly updatedAt: Date;
}

export interface MediaRecord {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly assetId: string;
  readonly role: ProductMediaRole;
  readonly sortOrder: number;
  readonly idempotencyKey: string | null;
  readonly mediaType: MediaType;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly originalFilename: string | null;
  readonly assetStatus: MediaAssetStatus;
  readonly storageKey: string;
  readonly createdAt: Date;
}

export interface PendingAssetRecord {
  readonly id: string;
  readonly projectId: string;
  readonly ownerUserId: string;
  readonly storageKey: string;
  readonly provider: string;
  readonly mediaType: MediaType;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly originalFilename: string | null;
  readonly createdAt: Date;
}

export interface NewMediaRow {
  readonly id: string;
  readonly productId: string;
  readonly assetId: string;
  readonly role: ProductMediaRole;
  readonly sortOrder: number;
  readonly idempotencyKey: string;
  readonly createdAt: Date;
}

/** Selection rules for the orphan sweeper; the adapter applies them in one `FOR UPDATE SKIP LOCKED` query. */
export interface OrphanCriteria {
  /** `assets.metadata.provider` of this module's blob store (`cloudinary` or `memory`). */
  readonly provider: string;
  /** `pending` assets created before this instant are considered abandoned uploads. */
  readonly pendingBefore: Date;
  /** Rows whose `metadata.purge.attempts` reached this value are no longer selected. */
  readonly maxAttempts: number;
  /** Assets already handled by this sweep run. */
  readonly excludeAssetIds: readonly string[];
}

export interface OrphanedAssetRecord {
  readonly assetId: string;
  readonly storageKey: string;
  readonly status: 'pending' | 'failed' | 'deleted';
  readonly purgeAttempts: number;
}

export interface PurgeFailure {
  readonly attempts: number;
  readonly lastAttemptAt: Date;
}

/** Work inside one transaction. Methods that read-then-write assume lockProduct ran first. */
export interface ProductMediaTransaction {
  /** Serializes commercial, upload and role/delete changes per product (row lock). */
  lockProduct(productId: string): Promise<ProductRecord | undefined>;
  setProductPrice(productId: string, price: Money | undefined, updatedAt: Date): Promise<void>;
  findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined>;
  countMedia(productId: string): Promise<number>;
  findHeroMediaId(productId: string): Promise<string | undefined>;
  /** Locks the media row and returns it with its asset, or undefined when absent. */
  lockMedia(mediaId: string): Promise<MediaRecord | undefined>;
  insertMedia(row: NewMediaRow): Promise<void>;
  markAssetReady(assetId: string, metadata?: Record<string, unknown>): Promise<void>;
  setMediaRole(mediaId: string, role: ProductMediaRole): Promise<void>;
  /**
   * Removes the product_media row and sets the asset status to `deleted` in the same transaction. The asset row
   * (with its storage_key) is kept as the durable retry marker until the blob is confirmed gone.
   */
  removeMediaAndMarkAssetDeleted(mediaId: string, assetId: string): Promise<void>;
  /**
   * Selects at most one orphan candidate and locks it (`FOR UPDATE SKIP LOCKED`), so concurrent sweepers never
   * process the same row. Never returns a `ready` asset or one referenced by product_media.
   */
  lockNextOrphanedAsset(criteria: OrphanCriteria): Promise<OrphanedAssetRecord | undefined>;
  /** Deletes a locked orphan row once its blob is gone. */
  deleteOrphanedAsset(assetId: string): Promise<void>;
  /** Persists `metadata.purge = { attempts, lastAttemptAt }` without discarding other metadata. */
  recordPurgeFailure(assetId: string, failure: PurgeFailure): Promise<void>;
}

export interface ProductMediaStore {
  findOwnedProduct(ownerUserId: string, projectId: string): Promise<ProductRecord | undefined>;
  hasOwnedProject?(ownerUserId: string, projectId: string): Promise<boolean>;
  findOwnedMedia(ownerUserId: string, mediaId: string): Promise<MediaRecord | undefined>;
  /**
   * Owner-scoped lookup of a product image by `assets.id` through assets -> product_media -> products -> projects.
   * Only image assets that a product_media row references are returned, whatever their status.
   */
  findOwnedMediaByAsset(ownerUserId: string, assetId: string): Promise<MediaRecord | undefined>;
  listMedia(productId: string): Promise<MediaRecord[]>;
  findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined>;
  insertPendingAsset(asset: PendingAssetRecord): Promise<void>;
  /**
   * Moves a `pending` asset to `failed` (the bytes may have reached storage). Resolves true only when this call
   * made the transition, so a caller never deletes the blob of an asset that has meanwhile become `ready`.
   */
  markAssetFailed(assetId: string): Promise<boolean>;
  /** Removes a `pending`, `failed` or `deleted` asset that no product_media row references; `ready` is never touched. */
  deleteUnreferencedAsset(assetId: string): Promise<void>;
  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T>;
}
