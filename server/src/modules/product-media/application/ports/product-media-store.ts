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
  /** Deletes the product_media row before its asset row, so no reference survives the commit. */
  deleteMediaWithAsset(mediaId: string, assetId: string): Promise<void>;
}

export interface ProductMediaStore {
  findOwnedProduct(ownerUserId: string, projectId: string): Promise<ProductRecord | undefined>;
  hasOwnedProject?(ownerUserId: string, projectId: string): Promise<boolean>;
  findOwnedMedia(ownerUserId: string, mediaId: string): Promise<MediaRecord | undefined>;
  listMedia(productId: string): Promise<MediaRecord[]>;
  findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined>;
  insertPendingAsset(asset: PendingAssetRecord): Promise<void>;
  /** Removes a pending asset that never became ready; a ready asset is never touched. */
  deletePendingAsset(assetId: string): Promise<void>;
  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T>;
}
