export {
  DEFAULT_SWEEP_BATCH_LIMIT, DEFAULT_SWEEP_PENDING_THRESHOLD_MS, MAX_PURGE_ATTEMPTS, ProductMediaService, mediaView,
} from './application/use-cases/product-media-service';
export type {
  OrphanSweepInput,
  OrphanSweepResult,
  ProductCommercialView,
  ProductMediaGenerationImage,
  ProductMediaLogger,
  ProductMediaServiceOptions,
  ProductMediaSweepOptions,
  ProductMediaUploadInput,
  ProductMediaView,
} from './application/use-cases/product-media-service';
export type {
  MediaAssetStatus, MediaRecord, NewMediaRow, OrphanCriteria, OrphanedAssetRecord, PendingAssetRecord, ProductMediaStore,
  ProductMediaTransaction, ProductRecord, PurgeFailure,
} from './application/ports/product-media-store';
export { MediaBlobNotFoundError } from './application/ports/media-blob-store';
export type { MediaBlobStore, StoredBlob } from './application/ports/media-blob-store';
export type { ImageInspector, InspectedImage } from './application/ports/image-inspector';
export { ProductMediaError } from './domain/errors';
export type { ProductMediaErrorCode } from './domain/errors';
export { MAX_MEDIA_BYTES, MAX_PRODUCT_IMAGES, type MediaType, type Money, type ProductMediaRole } from './domain/model';
export { registerProductMediaRoutes } from './adapters/inbound/http/routes';
export { CloudinaryMediaBlobStore } from './adapters/outbound/storage/cloudinary-media-blob-store';
export type {
  CloudinaryClient,
  CloudinaryDestroyOptions,
  CloudinaryMediaBlobStoreOptions,
  CloudinaryPrivateDownloadOptions,
  CloudinaryUploadOptions,
  CloudinaryUploadResult,
} from './adapters/outbound/storage/cloudinary-media-blob-store';
