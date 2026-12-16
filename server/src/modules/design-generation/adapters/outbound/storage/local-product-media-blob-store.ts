import { lstat, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  MAX_MEDIA_BYTES,
  MediaBlobNotFoundError,
  type MediaBlobStore,
  type StoredBlob,
} from '../../../../product-media';
import { DesignMediaError } from '../../../domain/errors';
import { SUPPORTED_DESIGN_IMAGE_MIMES, sha256Hex, type DesignImageMime } from '../../../domain/media';
import { readVerifiedFile, removeFileIfExists, writeImmutableAtomicFile } from './atomic-write';
import { hasForbiddenSegment, isPathInside, openVerifiedStorageRoot, type VerifiedStorageRoot } from './storage-root';

/** Matches ProductMediaService storageKey format: `recut/<storageEnvironment>/<projectId>/<mediaId>`. */
const PRODUCT_MEDIA_KEY_PATTERN =
  /^recut\/([A-Za-z0-9_-]{1,32})\/([A-Za-z0-9_-]{1,100})\/([A-Za-z0-9_-]{1,100})$/;

const MIME_TO_EXT: Readonly<Record<DesignImageMime, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export interface LocalProductMediaBlobStoreOptions {
  readonly root: string;
  readonly repositoryRoot?: string;
  readonly maxBytes?: number;
}

export interface LocalProductMediaBlobStore extends MediaBlobStore {
  readonly rootPath: string;
}

function assertSupportedMime(mediaType: string): DesignImageMime {
  if (!(SUPPORTED_DESIGN_IMAGE_MIMES as readonly string[]).includes(mediaType)) {
    throw new DesignMediaError('DESIGN_MEDIA_UNSUPPORTED_FORMAT', `Unsupported product media MIME: ${mediaType}.`);
  }
  return mediaType as DesignImageMime;
}

function parseProductMediaKey(key: string): {
  readonly env: string;
  readonly projectId: string;
  readonly mediaId: string;
} {
  if (typeof key !== 'string' || !key || key.includes('\\') || hasForbiddenSegment(key)) {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Product media blob key contains unsafe segments.');
  }
  const match = PRODUCT_MEDIA_KEY_PATTERN.exec(key);
  if (!match) {
    throw new DesignMediaError(
      'DESIGN_STORAGE_PATH_UNSAFE',
      'Product media blob key must match recut/<env>/<projectId>/<mediaId>.',
    );
  }
  return { env: match[1]!, projectId: match[2]!, mediaId: match[3]! };
}

async function resolveBlobFilePath(
  root: VerifiedStorageRoot,
  key: string,
  ext: string,
): Promise<string> {
  await root.assertUnchanged();
  const parsed = parseProductMediaKey(key);
  const segments = ['product-media', parsed.env, parsed.projectId, `${parsed.mediaId}.${ext}`];
  const filePath = resolve(join(root.path, ...segments));
  const parentDir = dirname(filePath);

  if (!isPathInside(filePath, root.path) || !isPathInside(parentDir, root.path)) {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Resolved product media path escaped verified root.');
  }

  let cursor = root.path;
  for (let index = 0; index < segments.length; index++) {
    cursor = join(cursor, segments[index]!);
    const isLeaf = index === segments.length - 1;
    const stat = await lstat(cursor).catch((error) => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Failed to inspect product media storage path.');
    });
    if (!stat) break;
    if (stat.isSymbolicLink()) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Encountered forbidden symlink or junction in blob path.');
    }
    if (!isLeaf && !stat.isDirectory()) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Expected directory segment in product media path.');
    }
    const realCursor = await realpath(cursor).catch(() => {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Could not canonicalize product media path segment.');
    });
    if (!isPathInside(realCursor, root.path)) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Canonical product media path escaped verified root.');
    }
  }

  return filePath;
}

/**
 * External local-disk MediaBlobStore compatible with ProductMediaService and its orphan sweeper.
 * Reuses S7.3 verified-root, symlink/junction checks, bounded reads, and immutable atomic writes.
 * Does NOT wire or replace the global application storage provider during S7.4B.
 */
export async function openLocalProductMediaBlobStore(
  options: LocalProductMediaBlobStoreOptions,
): Promise<LocalProductMediaBlobStore> {
  const verifiedRoot = await openVerifiedStorageRoot(options.root, options.repositoryRoot);
  const maxBytes = options.maxBytes ?? MAX_MEDIA_BYTES;

  return {
    rootPath: verifiedRoot.path,

    async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
      const mime = assertSupportedMime(mediaType);
      if (!Buffer.isBuffer(bytes) || bytes.byteLength < 1 || bytes.byteLength > maxBytes) {
        throw new DesignMediaError('DESIGN_MEDIA_LIMIT_EXCEEDED', 'Uploaded product media bytes exceed size limits.');
      }
      const expectedSha = sha256Hex(bytes);
      const filePath = await resolveBlobFilePath(verifiedRoot, key, MIME_TO_EXT[mime]);
      await writeImmutableAtomicFile(filePath, bytes);
      const verified = await readVerifiedFile(filePath, maxBytes, {
        expectedSha256: expectedSha,
        expectedSizeBytes: bytes.byteLength,
      });
      return {
        key,
        sizeBytes: verified.sizeBytes,
        mediaType: mime,
      };
    },

    async get(key: string, mediaType: string): Promise<Buffer> {
      const mime = assertSupportedMime(mediaType);
      const filePath = await resolveBlobFilePath(verifiedRoot, key, MIME_TO_EXT[mime]);
      try {
        const result = await readVerifiedFile(filePath, maxBytes);
        return result.bytes;
      } catch (error) {
        if (error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_NOT_FOUND') {
          throw new MediaBlobNotFoundError(key);
        }
        throw error;
      }
    },

    async delete(key: string): Promise<void> {
      parseProductMediaKey(key);
      for (const ext of Object.values(MIME_TO_EXT)) {
        const filePath = await resolveBlobFilePath(verifiedRoot, key, ext);
        await removeFileIfExists(filePath);
      }
    },
  };
}
