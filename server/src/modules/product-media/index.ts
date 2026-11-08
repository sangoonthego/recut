export { ProductMediaService, mediaView } from './application/use-cases/product-media-service';
export type {
  ProductCommercialView,
  ProductMediaGenerationImage,
  ProductMediaLogger,
  ProductMediaServiceOptions,
  ProductMediaUploadInput,
  ProductMediaView,
} from './application/use-cases/product-media-service';
export type {
  MediaAssetStatus, MediaRecord, NewMediaRow, PendingAssetRecord, ProductMediaStore, ProductMediaTransaction, ProductRecord,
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
