import { lstat, realpath } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { DesignMediaError } from '../../../domain/errors';
import type { DesignArtifactKind, DesignImageMime } from '../../../domain/media';
import { hasForbiddenSegment, isPathInside, type VerifiedStorageRoot } from './storage-root';

const INPUT_OR_DERIVATIVE_KEY =
  /^campaigns\/([A-Za-z0-9_-]{1,100})\/(inputs|derivatives)\/([A-Za-z0-9_-]{1,100})\.(jpg|png|webp)$/;
const GENERATED_ASSET_KEY =
  /^campaigns\/([A-Za-z0-9_-]{1,100})\/generations\/([A-Za-z0-9_-]{1,100})\/assets\/([A-Za-z0-9_-]{1,100})\.png$/;
const RECEIPT_KEY =
  /^campaigns\/([A-Za-z0-9_-]{1,100})\/generations\/([A-Za-z0-9_-]{1,100})\/receipts\/([A-Za-z0-9_-]{1,100})\.json$/;

const EXT_TO_MIME: Readonly<Record<string, DesignImageMime>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface ParsedDesignStorageKey {
  readonly storageKey: string;
  readonly kind: DesignArtifactKind;
  readonly campaignId: string;
  readonly generationId?: string;
  readonly artifactId: string;
  readonly mime: DesignImageMime | 'application/json';
  readonly relativeSegments: readonly string[];
}

export function parseDesignStorageKey(storageKey: string): ParsedDesignStorageKey {
  if (typeof storageKey !== 'string' || !storageKey || storageKey.includes('\\') || hasForbiddenSegment(storageKey)) {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Storage key contains forbidden characters or segments.');
  }

  const inputMatch = INPUT_OR_DERIVATIVE_KEY.exec(storageKey);
  if (inputMatch) {
    const [, campaignId, bucket, artifactId, ext] = inputMatch;
    return {
      storageKey,
      kind: bucket === 'inputs' ? 'input' : 'derivative',
      campaignId: campaignId!,
      artifactId: artifactId!,
      mime: EXT_TO_MIME[ext!]!,
      relativeSegments: ['campaigns', campaignId!, bucket!, `${artifactId!}.${ext!}`],
    };
  }

  const assetMatch = GENERATED_ASSET_KEY.exec(storageKey);
  if (assetMatch) {
    const [, campaignId, generationId, artifactId] = assetMatch;
    return {
      storageKey,
      kind: 'generated-asset',
      campaignId: campaignId!,
      generationId: generationId!,
      artifactId: artifactId!,
      mime: 'image/png',
      relativeSegments: ['campaigns', campaignId!, 'generations', generationId!, 'assets', `${artifactId!}.png`],
    };
  }

  const receiptMatch = RECEIPT_KEY.exec(storageKey);
  if (receiptMatch) {
    const [, campaignId, generationId, attemptId] = receiptMatch;
    return {
      storageKey,
      kind: 'receipt',
      campaignId: campaignId!,
      generationId: generationId!,
      artifactId: attemptId!,
      mime: 'application/json',
      relativeSegments: ['campaigns', campaignId!, 'generations', generationId!, 'receipts', `${attemptId!}.json`],
    };
  }

  throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Storage key does not match an allowed Design Generation namespace.');
}

/**
 * Resolves a validated storage key strictly beneath `root`, verifying that no existing
 * intermediate directory or target file is a symlink/junction escaping the verified root.
 */
export async function resolveSafeStoragePath(
  root: VerifiedStorageRoot,
  storageKey: string,
): Promise<{ readonly parsed: ParsedDesignStorageKey; readonly filePath: string; readonly parentDir: string }> {
  await root.assertUnchanged();
  const parsed = parseDesignStorageKey(storageKey);
  const filePath = resolve(join(root.path, ...parsed.relativeSegments));
  const parentDir = dirname(filePath);

  if (!isPathInside(filePath, root.path) || !isPathInside(parentDir, root.path)) {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Resolved storage path escapes the verified root.');
  }

  let cursor = root.path;
  for (let index = 0; index < parsed.relativeSegments.length; index++) {
    cursor = join(cursor, parsed.relativeSegments[index]!);
    const isLeaf = index === parsed.relativeSegments.length - 1;
    const stat = await lstat(cursor).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Failed to inspect storage path segment.');
    });
    if (!stat) break;
    if (stat.isSymbolicLink()) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Encountered forbidden symlink or junction inside storage root.');
    }
    if (!isLeaf && !stat.isDirectory()) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Expected directory segment in storage path.');
    }
    const realCursor = await realpath(cursor).catch(() => {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Could not canonicalize existing storage path segment.');
    });
    if (!isPathInside(realCursor, root.path)) {
      throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Canonical path segment escaped the verified storage root.');
    }
  }

  return { parsed, filePath, parentDir };
}

