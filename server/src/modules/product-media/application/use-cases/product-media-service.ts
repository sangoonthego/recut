import { randomUUID } from 'node:crypto';
import { ProductMediaError } from '../../domain/errors';
import { sha256Hex, sniffMediaType } from '../../domain/image';
import { MAX_PRODUCT_IMAGES, isMoneyValid, isProductMediaRole, type MediaType, type Money, type ProductMediaRole } from '../../domain/model';
import {
  assertMediaSize, decideIdempotentUpload, planRoleChange, resolveUploadRole, sanitizeOriginalFilename,
} from '../../domain/rules';
import type { ImageInspector } from '../ports/image-inspector';
import { MediaBlobNotFoundError, type MediaBlobStore, type StoredBlob } from '../ports/media-blob-store';
import type { MediaRecord, ProductMediaStore, ProductRecord } from '../ports/product-media-store';

export interface ProductCommercialView {
  readonly projectId: string;
  readonly productId: string;
  readonly price: Money | undefined;
  readonly updatedAt: Date;
}

export interface ProductMediaView {
  readonly id: string;
  readonly projectId: string;
  readonly productId: string;
  readonly role: ProductMediaRole;
  readonly mediaType: MediaType;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly originalFilename: string | null;
  readonly createdAt: Date;
}

export interface ProductMediaGenerationImage {
  readonly assetId: string;
  readonly role: ProductMediaRole;
  readonly mediaType: MediaType;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly sortOrder: number;
  readonly createdAt: Date;
}

export interface ProductMediaUploadInput {
  readonly idempotencyKey: string;
  readonly bytes: Buffer;
  readonly role?: ProductMediaRole;
  readonly originalFilename?: string;
}

export interface ProductMediaLogger {
  warn(event: string, details: Record<string, unknown>): void;
}

/** A `pending` asset older than this is treated as an abandoned upload by the sweeper. */
export const DEFAULT_SWEEP_PENDING_THRESHOLD_MS = 15 * 60 * 1000;
/** Rows processed per sweep. */
export const DEFAULT_SWEEP_BATCH_LIMIT = 25;
/** Failed purge attempts after which a row is kept but no longer retried. */
export const MAX_PURGE_ATTEMPTS = 10;

export interface ProductMediaSweepOptions {
  readonly pendingThresholdMs?: number;
  readonly batchLimit?: number;
  readonly maxPurgeAttempts?: number;
}

export interface OrphanSweepInput {
  readonly now?: Date;
  readonly limit?: number;
  /** Inspect eligible orphaned rows without deleting provider blobs or DB rows. */
  readonly dryRun?: boolean;
  /** Checked between rows so shutdown never waits for a whole batch. */
  readonly shouldStop?: () => boolean;
}

export interface OrphanSweepCandidate {
  readonly assetId: string;
  readonly storageKey: string;
  readonly status: 'pending' | 'failed' | 'deleted';
  readonly purgeAttempts: number;
}

export interface OrphanSweepResult {
  /** Rows picked up (purged, failed, or inspected in dryRun). */
  readonly examined: number;
  readonly purged: number;
  readonly failed: number;
  /** Rows that reached the attempt limit in this sweep. */
  readonly gaveUp: number;
  /** Populated when `dryRun: true` to inspect eligible orphans safely. */
  readonly candidates?: readonly OrphanSweepCandidate[];
}

export interface ProductMediaServiceOptions {
  readonly now?: () => Date;
  readonly newId?: () => string;
  readonly logger?: ProductMediaLogger;
  /** Recorded in asset metadata, for example 'memory' or 'cloudinary'. */
  readonly blobProvider?: string;
  /** Environment prefix for storage keys (`recut/<env>/<projectId>/<mediaId>`). */
  readonly storageEnvironment?: string;
  /** Sweeper tuning; defaults are the exported constants. */
  readonly sweep?: ProductMediaSweepOptions;
}

const noopLogger: ProductMediaLogger = { warn: () => undefined };
const KEY_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

function resolveStorageEnvironment(value?: string): string {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'dev';
}

function notFound(): ProductMediaError {
  return new ProductMediaError('NOT_FOUND', 'Resource not found.');
}

function commercialView(product: ProductRecord): ProductCommercialView {
  return { projectId: product.projectId, productId: product.id, price: product.price, updatedAt: product.updatedAt };
}

export function mediaView(record: MediaRecord): ProductMediaView {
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
    originalFilename: record.originalFilename,
    createdAt: record.createdAt,
  };
}

type UploadOutcome =
  | { readonly kind: 'created'; readonly media: MediaRecord }
  | { readonly kind: 'replay'; readonly media: MediaRecord }
  | { readonly kind: 'conflict' }
  | { readonly kind: 'limit' }
  | { readonly kind: 'missing' };

/**
 * Product commercial and media use cases. Every method resolves ownership first, so a missing or foreign
 * resource is reported as NOT_FOUND without touching state.
 */
export class ProductMediaService {
  private readonly now: () => Date;
  private readonly newId: () => string;
  private readonly logger: ProductMediaLogger;
  private readonly blobProvider: string;
  private readonly storageEnvironment: string;
  private readonly sweepOptions: Required<ProductMediaSweepOptions>;

  constructor(
    private readonly store: ProductMediaStore,
    private readonly blobs: MediaBlobStore,
    private readonly inspector: ImageInspector,
    options: ProductMediaServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date());
    this.newId = options.newId ?? randomUUID;
    this.logger = options.logger ?? noopLogger;
    this.blobProvider = options.blobProvider ?? 'memory';
    this.storageEnvironment = resolveStorageEnvironment(options.storageEnvironment);
    this.sweepOptions = {
      pendingThresholdMs: options.sweep?.pendingThresholdMs ?? DEFAULT_SWEEP_PENDING_THRESHOLD_MS,
      batchLimit: options.sweep?.batchLimit ?? DEFAULT_SWEEP_BATCH_LIMIT,
      maxPurgeAttempts: options.sweep?.maxPurgeAttempts ?? MAX_PURGE_ATTEMPTS,
    };
  }

  async getCommercial(ownerUserId: string, projectId: string): Promise<ProductCommercialView> {
    return commercialView(await this.requireProduct(ownerUserId, projectId));
  }

  async putCommercial(ownerUserId: string, projectId: string, input: { price?: Money }): Promise<ProductCommercialView> {
    if (input.price !== undefined && !isMoneyValid(input.price)) {
      throw new ProductMediaError('VALIDATION_ERROR', 'Price needs an integer amount and an uppercase ISO 4217 currency.');
    }
    const product = await this.requireProduct(ownerUserId, projectId);
    const price = input.price === undefined ? undefined : { amount: input.price.amount, currency: input.price.currency };
    const updatedAt = this.now();
    await this.store.transaction(async (tx) => {
      if (!await tx.lockProduct(product.id)) throw notFound();
      await tx.setProductPrice(product.id, price, updatedAt);
    });
    return { projectId: product.projectId, productId: product.id, price, updatedAt };
  }

  async listMedia(ownerUserId: string, projectId: string): Promise<ProductMediaView[]> {
    const product = await this.requireProduct(ownerUserId, projectId);
    return (await this.store.listMedia(product.id)).map(mediaView);
  }

  /**
   * Narrow owner-scoped read for GenerationContext assembly: returns only ready product media with the
   * asset's primary key (`assets.id`) and validated original-byte SHA-256.
   */
  async listGenerationImages(ownerUserId: string, projectId: string): Promise<ProductMediaGenerationImage[]> {
    const product = await this.store.findOwnedProduct(ownerUserId, projectId);
    if (!product) {
      if (this.store.hasOwnedProject && await this.store.hasOwnedProject(ownerUserId, projectId)) {
        return [];
      }
      throw notFound();
    }
    const records = await this.store.listMedia(product.id);
    return records
      .filter(record => record.assetStatus === 'ready')
      .map(record => ({
        assetId: record.assetId,
        role: record.role,
        mediaType: record.mediaType,
        sha256: record.sha256,
        sizeBytes: record.sizeBytes,
        sortOrder: record.sortOrder,
        createdAt: record.createdAt,
      }));
  }

  /**
   * Order: size, sniffed format, decodability, then idempotency and transactional persistence. Blob first,
   * then the database transaction; any failure after the blob write compensates the pending asset and blob.
   */
  async upload(ownerUserId: string, projectId: string, input: ProductMediaUploadInput):
  Promise<{ media: ProductMediaView; replayed: boolean }> {
    if (!KEY_PATTERN.test(input.idempotencyKey)) {
      throw new ProductMediaError('IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
    }
    if (input.role !== undefined && !isProductMediaRole(input.role)) {
      throw new ProductMediaError('VALIDATION_ERROR', 'Role must be hero, gallery, demo or extra_upload.');
    }
    const product = await this.requireProduct(ownerUserId, projectId);
    assertMediaSize(input.bytes.byteLength);
    const sniffed = sniffMediaType(input.bytes);
    const inspected = sniffed === undefined ? undefined : await this.inspector.inspect(input.bytes);
    if (sniffed === undefined || inspected === undefined || inspected.mediaType !== sniffed) {
      throw new ProductMediaError('UNSUPPORTED_MEDIA_TYPE', 'Upload a readable PNG, JPEG or WebP image.');
    }

    const sha256 = sha256Hex(input.bytes);
    const prior = await this.store.findMediaByIdempotencyKey(product.id, input.idempotencyKey);
    const early = decideIdempotentUpload(prior ? { mediaId: prior.id, sha256: prior.sha256 } : undefined, sha256);
    if (prior && early.kind === 'replay') return { media: mediaView(prior), replayed: true };
    if (early.kind === 'conflict') throw conflictError();

    const assetId = this.newId();
    const mediaId = this.newId();
    const storageKey = `recut/${this.storageEnvironment}/${product.projectId}/${mediaId}`;
    const createdAt = this.now();
    const originalFilename = sanitizeOriginalFilename(input.originalFilename);
    await this.store.insertPendingAsset({
      id: assetId, projectId: product.projectId, ownerUserId, storageKey, provider: this.blobProvider,
      mediaType: sniffed, sizeBytes: input.bytes.byteLength, sha256, width: inspected.width, height: inspected.height,
      originalFilename, createdAt,
    });
    let storedBlob: StoredBlob;
    try {
      storedBlob = await this.blobs.put(storageKey, input.bytes, sniffed);
    } catch (error) {
      if (error instanceof ProductMediaError) {
        // Definitive rejection (size/type): nothing reached storage, so the pending row can simply go.
        await this.discardRejectedUpload(assetId);
        throw error;
      }
      // A timeout or network error may still have stored the bytes: keep a durable failed marker until the blob is gone.
      await this.discardUploadedAsset(assetId, storageKey, 'blob_put_failed');
      throw new ProductMediaError('STORAGE_UNAVAILABLE', 'Media storage is unavailable.');
    }

    const readyMetadata = this.blobProvider === 'cloudinary'
      ? {
          provider: 'cloudinary',
          publicId: storedBlob.publicId ?? storageKey,
          ...(storedBlob.version !== undefined ? { version: storedBlob.version } : {}),
        }
      : undefined;

    let outcome: UploadOutcome;
    try {
      outcome = await this.store.transaction(async (tx): Promise<UploadOutcome> => {
        if (!await tx.lockProduct(product.id)) return { kind: 'missing' };
        const existing = await tx.findMediaByIdempotencyKey(product.id, input.idempotencyKey);
        const decision = decideIdempotentUpload(existing ? { mediaId: existing.id, sha256: existing.sha256 } : undefined, sha256);
        if (existing && decision.kind === 'replay') return { kind: 'replay', media: existing };
        if (decision.kind === 'conflict') return { kind: 'conflict' };
        const count = await tx.countMedia(product.id);
        if (count >= MAX_PRODUCT_IMAGES) return { kind: 'limit' };
        const heroId = await tx.findHeroMediaId(product.id);
        const role = resolveUploadRole(input.role, heroId !== undefined);
        const plan = planRoleChange({ mediaId, nextRole: role, currentHeroMediaId: heroId });
        if (plan.demoteMediaId !== undefined) await tx.setMediaRole(plan.demoteMediaId, 'gallery');
        await tx.markAssetReady(assetId, readyMetadata);
        await tx.insertMedia({ id: mediaId, productId: product.id, assetId, role, sortOrder: count,
          idempotencyKey: input.idempotencyKey, createdAt });
        return { kind: 'created', media: {
          id: mediaId, projectId: product.projectId, productId: product.id, assetId, role, sortOrder: count,
          idempotencyKey: input.idempotencyKey, mediaType: sniffed, sizeBytes: input.bytes.byteLength, sha256,
          width: inspected.width, height: inspected.height, originalFilename, assetStatus: 'ready', storageKey, createdAt,
        } };
      });
    } catch (error) {
      await this.discardUploadedAsset(assetId, storageKey, 'transaction_failed');
      throw error;
    }

    if (outcome.kind === 'created') return { media: mediaView(outcome.media), replayed: false };
    await this.discardUploadedAsset(assetId, storageKey, outcome.kind);
    if (outcome.kind === 'replay') return { media: mediaView(outcome.media), replayed: true };
    if (outcome.kind === 'conflict') throw conflictError();
    if (outcome.kind === 'limit') {
      throw new ProductMediaError('MEDIA_LIMIT_REACHED', 'A product can have at most ' + MAX_PRODUCT_IMAGES + ' images.',
        { limit: MAX_PRODUCT_IMAGES });
    }
    throw notFound();
  }

  async getContent(ownerUserId: string, mediaId: string): Promise<{ media: ProductMediaView; bytes: Buffer }> {
    const media = await this.store.findOwnedMedia(ownerUserId, mediaId);
    if (!media || media.assetStatus !== 'ready') throw notFound();
    try {
      return { media: mediaView(media), bytes: await this.blobs.get(media.storageKey, media.mediaType) };
    } catch (error) {
      if (error instanceof MediaBlobNotFoundError) {
        this.logger.warn('media_blob_missing', { mediaId });
        throw notFound();
      }
      throw new ProductMediaError('STORAGE_UNAVAILABLE', 'Media storage is unavailable.');
    }
  }

  /**
   * Resolves a product image by `assets.id` and returns its original bytes after verifying them against the recorded
   * SHA-256 and size. Every unavailable case (missing, not owned, not ready, not a product image, blob gone) is
   * NOT_FOUND; a mismatch throws INTEGRITY_FAILED and the bytes are never returned.
   */
  async getAssetContent(ownerUserId: string, assetId: string): Promise<{ media: ProductMediaView; bytes: Buffer }> {
    const media = await this.store.findOwnedMediaByAsset(ownerUserId, assetId);
    if (!media || media.assetStatus !== 'ready') throw notFound();
    let bytes: Buffer;
    try {
      bytes = await this.blobs.get(media.storageKey, media.mediaType);
    } catch (error) {
      if (error instanceof MediaBlobNotFoundError) {
        this.logger.warn('media_blob_missing', { mediaId: media.id });
        throw notFound();
      }
      throw new ProductMediaError('STORAGE_UNAVAILABLE', 'Media storage is unavailable.');
    }
    if (bytes.byteLength !== media.sizeBytes || sha256Hex(bytes) !== media.sha256) {
      this.logger.warn('media_integrity_mismatch', { assetId });
      throw new ProductMediaError('INTEGRITY_FAILED', 'Stored asset failed integrity verification.');
    }
    return { media: mediaView(media), bytes };
  }

  async setRole(ownerUserId: string, mediaId: string, role: ProductMediaRole): Promise<ProductMediaView> {
    if (!isProductMediaRole(role)) throw new ProductMediaError('VALIDATION_ERROR', 'Role must be hero, gallery, demo or extra_upload.');
    const media = await this.store.findOwnedMedia(ownerUserId, mediaId);
    if (!media) throw notFound();
    const updated = await this.store.transaction(async (tx) => {
      if (!await tx.lockProduct(media.productId)) return undefined;
      const current = await tx.lockMedia(mediaId);
      if (!current) return undefined;
      const heroId = await tx.findHeroMediaId(media.productId);
      const plan = planRoleChange({ mediaId, nextRole: role, currentHeroMediaId: heroId });
      if (plan.demoteMediaId !== undefined) await tx.setMediaRole(plan.demoteMediaId, 'gallery');
      await tx.setMediaRole(mediaId, role);
      return { ...current, role };
    });
    if (!updated) throw notFound();
    return mediaView(updated);
  }

  /**
   * Ordering: the media row is removed and the asset is marked `deleted` in one committed transaction, then the
   * blob is deleted, then the asset row. A blob failure after commit leaves the `deleted` asset row as the durable
   * retry marker for the sweeper (and logs), never a media row that points at a missing blob. No hero promotion.
   */
  async delete(ownerUserId: string, mediaId: string): Promise<void> {
    const media = await this.store.findOwnedMedia(ownerUserId, mediaId);
    if (!media) throw notFound();
    const removed = await this.store.transaction(async (tx) => {
      if (!await tx.lockProduct(media.productId)) return undefined;
      const current = await tx.lockMedia(mediaId);
      if (!current) return undefined;
      await tx.removeMediaAndMarkAssetDeleted(mediaId, current.assetId);
      return current;
    });
    if (!removed) throw notFound();
    try {
      await this.blobs.delete(removed.storageKey);
    } catch {
      this.logger.warn('media_blob_orphaned', {
        mediaId,
        assetId: removed.assetId,
        storageKey: removed.storageKey,
        provider: this.blobProvider,
        retryPending: true,
      });
      return;
    }
    try {
      await this.store.deleteUnreferencedAsset(removed.assetId);
    } catch {
      // The marker stays `deleted`; the sweeper removes it (the blob delete is idempotent).
      this.logger.warn('media_asset_marker_cleanup_failed', { assetId: removed.assetId, reason: 'delete' });
    }
  }

  /**
   * Removes blobs and rows left behind by interrupted uploads and deletes: assets that are `deleted`, `failed`, or
   * `pending` for longer than the threshold. Each row is processed in its own transaction with the row locked
   * (`SKIP LOCKED`), so concurrent sweepers never handle the same row. The blob delete is idempotent. A failing
   * row records `metadata.purge`, and after the attempt limit it is kept and no longer retried. `ready` assets are
   * never selected. A single bad row never aborts the batch.
   */
  async sweepOrphanedBlobs(input: OrphanSweepInput = {}): Promise<OrphanSweepResult> {
    const now = input.now ?? this.now();
    const limit = Math.max(1, Math.floor(input.limit ?? this.sweepOptions.batchLimit));
    const maxAttempts = this.sweepOptions.maxPurgeAttempts;
    const pendingBefore = new Date(now.getTime() - this.sweepOptions.pendingThresholdMs);
    const dryRun = input.dryRun === true;
    const handled = new Set<string>();
    const candidates: OrphanSweepCandidate[] = [];
    const result = { examined: 0, purged: 0, failed: 0, gaveUp: 0 };

    while (result.examined < limit && !input.shouldStop?.()) {
      const handledBefore = handled.size;
      let outcome: SweepRowOutcome;
      try {
        outcome = await this.store.transaction(async (tx): Promise<SweepRowOutcome> => {
          const row = await tx.lockNextOrphanedAsset({
            provider: this.blobProvider, pendingBefore, maxAttempts, excludeAssetIds: [...handled],
          });
          if (!row) return { kind: 'none' };
          handled.add(row.assetId);
          if (dryRun) {
            return { kind: 'dry_run', candidate: row };
          }
          try {
            await this.blobs.delete(row.storageKey);
          } catch {
            const attempts = row.purgeAttempts + 1;
            await tx.recordPurgeFailure(row.assetId, { attempts, lastAttemptAt: now });
            return { kind: 'failed', assetId: row.assetId, storageKey: row.storageKey, attempts };
          }
          await tx.deleteOrphanedAsset(row.assetId);
          return { kind: 'purged' };
        });
      } catch {
        result.examined += 1;
        result.failed += 1;
        this.logger.warn('media_sweep_row_failed', { provider: this.blobProvider });
        // Without a locked row there is nothing to skip next time: stop instead of retrying the same failure.
        if (handled.size === handledBefore) break;
        continue;
      }
      if (outcome.kind === 'none') break;
      result.examined += 1;
      if (outcome.kind === 'dry_run') {
        candidates.push(outcome.candidate);
        continue;
      }
      if (outcome.kind === 'purged') {
        result.purged += 1;
        continue;
      }
      result.failed += 1;
      if (outcome.attempts >= maxAttempts) {
        result.gaveUp += 1;
        this.logger.warn('media_blob_purge_gave_up', {
          assetId: outcome.assetId, storageKey: outcome.storageKey, provider: this.blobProvider, attempts: outcome.attempts,
        });
      }
    }
    return dryRun ? { ...result, candidates } : result;
  }

  private async requireProduct(ownerUserId: string, projectId: string): Promise<ProductRecord> {
    const product = await this.store.findOwnedProduct(ownerUserId, projectId);
    if (!product) throw notFound();
    return product;
  }

  /** The blob was definitively not stored: drop the pending row; if that fails the sweeper removes it later. */
  private async discardRejectedUpload(assetId: string): Promise<void> {
    try {
      await this.store.deleteUnreferencedAsset(assetId);
    } catch {
      this.logger.warn('media_pending_asset_cleanup_failed', { assetId, reason: 'blob_put_rejected' });
    }
  }

  /**
   * The blob may exist but no media row will reference it. Mark the asset `failed` first (a durable marker), then
   * try to delete the blob, and remove the row only when that delete succeeds; otherwise the sweeper retries.
   * Nothing happens to a blob whose asset is no longer `pending` (for example because a commit actually succeeded).
   */
  private async discardUploadedAsset(assetId: string, storageKey: string, reason: string): Promise<void> {
    let marked: boolean;
    try {
      marked = await this.store.markAssetFailed(assetId);
    } catch {
      this.logger.warn('media_pending_asset_cleanup_failed', { assetId, reason });
      return;
    }
    if (!marked) return;
    try {
      await this.blobs.delete(storageKey);
    } catch {
      this.logger.warn('media_blob_cleanup_failed', { assetId, storageKey, provider: this.blobProvider, reason });
      return;
    }
    try {
      await this.store.deleteUnreferencedAsset(assetId);
    } catch {
      this.logger.warn('media_pending_asset_cleanup_failed', { assetId, reason });
    }
  }
}

type SweepRowOutcome =
  | { readonly kind: 'none' }
  | { readonly kind: 'dry_run'; readonly candidate: OrphanSweepCandidate }
  | { readonly kind: 'purged' }
  | { readonly kind: 'failed'; readonly assetId: string; readonly storageKey: string; readonly attempts: number };

function conflictError(): ProductMediaError {
  return new ProductMediaError('IDEMPOTENCY_CONFLICT', 'Idempotency-Key was already used for different content.');
}
