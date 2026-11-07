import type { RecutDatabase } from '../../infrastructure/database/client';
import { ProductMediaService, type MediaBlobStore, type ProductMediaLogger } from '../../modules/product-media';
import { PostgresProductMediaStore } from '../../modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../modules/product-media/adapters/outbound/image/sharp-image-inspector';

/** Separate from BackendComposition: product media is assembled alongside, not inside, the existing services. */
export interface ProductMediaComposition {
  productMedia: ProductMediaService;
}

export interface ProductMediaCompositionOptions {
  readonly blobStore?: MediaBlobStore;
  readonly logger?: ProductMediaLogger;
}

const STORAGE_VARIABLE = 'RECUT_MEDIA_STORAGE';

function stderrLogger(): ProductMediaLogger {
  return {
    warn(event, details) {
      process.stderr.write(`${JSON.stringify({ level: 'warn', event, ...details })}\n`);
    },
  };
}

/**
 * Construction only: no query, seed or network call. RECUT_MEDIA_STORAGE unset selects the in-memory blob
 * adapter with a single startup warning; cloudinary is reserved for BE-PRODUCT-MEDIA-02 and fails fast.
 */
export function composeProductMedia(
  database: RecutDatabase,
  env: NodeJS.ProcessEnv = process.env,
  options: ProductMediaCompositionOptions = {},
): ProductMediaComposition {
  const logger = options.logger ?? stderrLogger();
  const selected = env[STORAGE_VARIABLE]?.trim().toLowerCase() ?? '';
  if (selected === 'cloudinary') {
    throw new Error('RECUT_MEDIA_STORAGE=cloudinary is available in BE-PRODUCT-MEDIA-02.');
  }
  if (selected !== '' && selected !== 'memory') {
    throw new Error('RECUT_MEDIA_STORAGE must be memory or cloudinary.');
  }
  if (selected === '') {
    logger.warn('media_storage_default', {
      message: 'RECUT_MEDIA_STORAGE is unset; using in-memory media storage. Uploaded bytes do not survive a restart.',
    });
  }
  const blobs = options.blobStore ?? new MemoryMediaBlobStore();
  return {
    productMedia: new ProductMediaService(new PostgresProductMediaStore(database), blobs, new SharpImageInspector(), {
      logger,
      blobProvider: 'memory',
    }),
  };
}
