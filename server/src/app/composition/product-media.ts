import type { RecutDatabase } from '../../infrastructure/database/client';
import {
  CloudinaryMediaBlobStore,
  ProductMediaService,
  type MediaBlobStore,
  type ProductMediaLogger,
} from '../../modules/product-media';
import { PostgresProductMediaStore } from '../../modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../modules/product-media/adapters/outbound/image/sharp-image-inspector';

/** Separate from BackendComposition: product media is assembled alongside, not inside, the existing services. */
export interface ProductMediaComposition {
  productMedia: ProductMediaService;
  readonly blobStore: MediaBlobStore;
  readonly blobProvider: 'memory' | 'cloudinary' | 'local';
  readonly storageEnvironment: string;
}

export interface ProductMediaCompositionOptions {
  readonly blobStore?: MediaBlobStore;
  readonly blobProvider?: string;
  readonly logger?: ProductMediaLogger;
}

const STORAGE_VARIABLE = 'RECUT_MEDIA_STORAGE';
const CLOUDINARY_REQUIRED_VARS = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
] as const;

function stderrLogger(): ProductMediaLogger {
  return {
    warn(event, details) {
      process.stderr.write(`${JSON.stringify({ level: 'warn', event, ...details })}\n`);
    },
  };
}

function resolveStorageEnvironment(env: NodeJS.ProcessEnv): string {
  return env.RECUT_ENV?.trim() || env.NODE_ENV?.trim() || 'dev';
}

function requireCloudinaryCredentials(env: NodeJS.ProcessEnv): {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
} {
  for (const variableName of CLOUDINARY_REQUIRED_VARS) {
    const value = env[variableName]?.trim();
    if (!value) {
      throw new Error(`Missing required environment variable ${variableName} when ${STORAGE_VARIABLE}=cloudinary.`);
    }
  }
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME!.trim(),
    apiKey: env.CLOUDINARY_API_KEY!.trim(),
    apiSecret: env.CLOUDINARY_API_SECRET!.trim(),
  };
}

/**
 * Construction only: no query, seed or network call.
 * - Explicit `memory` selects the in-memory blob adapter.
 * - Explicit `cloudinary` requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.
 * - Unset fails fast telling the developer to set RECUT_MEDIA_STORAGE=memory (local without Cloudinary)
 *   or cloudinary (demo), except when NODE_ENV === 'test'.
 */
export function composeProductMedia(
  database: RecutDatabase,
  env: NodeJS.ProcessEnv = process.env,
  options: ProductMediaCompositionOptions = {},
): ProductMediaComposition {
  const logger = options.logger ?? stderrLogger();
  const rawSelected = env[STORAGE_VARIABLE]?.trim().toLowerCase() ?? '';
  const storageEnvironment = resolveStorageEnvironment(env);

  let mode: 'memory' | 'cloudinary' | 'local';
  if (options.blobStore && options.blobProvider === 'local') {
    mode = 'local';
  } else if (rawSelected === '') {
    if (env.NODE_ENV?.trim() === 'test') {
      mode = 'memory';
    } else {
      throw new Error(
        'RECUT_MEDIA_STORAGE is unset. Set RECUT_MEDIA_STORAGE=memory (local without Cloudinary) or RECUT_MEDIA_STORAGE=cloudinary (demo).',
      );
    }
  } else if (rawSelected === 'memory' || rawSelected === 'cloudinary') {
    mode = rawSelected;
  } else {
    throw new Error('RECUT_MEDIA_STORAGE must be memory or cloudinary.');
  }

  let blobs: MediaBlobStore;
  if (mode === 'local') {
    blobs = options.blobStore!;
  } else if (mode === 'cloudinary') {
    const credentials = requireCloudinaryCredentials(env);
    blobs = options.blobStore ?? new CloudinaryMediaBlobStore({
      ...credentials,
      environment: storageEnvironment,
    });
  } else {
    blobs = options.blobStore ?? new MemoryMediaBlobStore();
  }

  return {
    productMedia: new ProductMediaService(new PostgresProductMediaStore(database), blobs, new SharpImageInspector(), {
      logger,
      blobProvider: mode,
      storageEnvironment,
    }),
    blobStore: blobs,
    blobProvider: mode,
    storageEnvironment,
  };
}
