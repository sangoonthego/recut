import { lstat, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DesignMediaError } from '../../../domain/errors';

export const REPOSITORY_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../../../..',
);

export interface DesignStorageEnvConfig {
  readonly mode: 'local';
  readonly root: string;
}

export interface VerifiedStorageRoot {
  readonly path: string;
  readonly ino: number;
  readonly dev: number;
  assertUnchanged(): Promise<void>;
}

function normalizeForComparison(target: string): string {
  const resolved = resolve(target).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function isPathInside(candidate: string, base: string): boolean {
  const normCandidate = normalizeForComparison(candidate);
  const normBase = normalizeForComparison(base);
  if (normCandidate === normBase) return true;
  return normCandidate.startsWith(normBase + sep);
}

export function hasForbiddenSegment(target: string): boolean {
  const segments = target.split(/[\\/]+/).filter(Boolean);
  return segments.some(segment => segment.toLowerCase() === '.recut-data' || segment === '..');
}

async function assertNoSymlinkAncestors(target: string): Promise<void> {
  let current = resolve(target);
  const { root } = parse(current);
  while (true) {
    const stat = await lstat(current).catch(() => undefined);
    if (!stat || stat.isSymbolicLink()) {
      throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root or ancestor contains an unsafe symlink/junction.');
    }
    if (current === root) break;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
}

export function parseDesignStorageEnv(
  env: Readonly<Record<string, string | undefined>>,
): DesignStorageEnvConfig {
  const mode = env.RECUT_DESIGN_STORAGE?.trim();
  if (mode !== 'local') {
    throw new DesignMediaError(
      'DESIGN_STORAGE_CONFIG_INVALID',
      'RECUT_DESIGN_STORAGE must be explicitly set to "local" for external local artifact storage.',
    );
  }
  const root = env.RECUT_DESIGN_STORAGE_ROOT?.trim();
  if (!root || !isAbsolute(root) || hasForbiddenSegment(root)) {
    throw new DesignMediaError(
      'DESIGN_STORAGE_ROOT_UNSAFE',
      'RECUT_DESIGN_STORAGE_ROOT must be an absolute external directory path.',
    );
  }
  return { mode: 'local', root };
}

/**
 * Verifies an existing external storage root directory: must be absolute, canonical,
 * outside the repository checkout, free of `.recut-data` segments, and free of symlinks/junctions.
 */
export async function openVerifiedStorageRoot(
  rawRoot: string,
  repositoryRoot: string = REPOSITORY_ROOT,
): Promise<VerifiedStorageRoot> {
  if (typeof rawRoot !== 'string' || !rawRoot.trim() || !isAbsolute(rawRoot) || hasForbiddenSegment(rawRoot)) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root must be an absolute external path.');
  }

  const normalizedInput = resolve(rawRoot);
  if (isPathInside(normalizedInput, repositoryRoot)) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root must be outside the repository checkout.');
  }

  let stat;
  let canonicalRoot: string;
  try {
    stat = await lstat(normalizedInput);
    canonicalRoot = await realpath(normalizedInput);
  } catch {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root directory does not exist or is unreadable.');
  }

  if (!stat.isDirectory() || stat.isSymbolicLink()) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root must be a regular non-symlink directory.');
  }

  if (hasForbiddenSegment(canonicalRoot) || isPathInside(canonicalRoot, repositoryRoot)) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Canonical storage root resolves inside a forbidden location.');
  }

  const canonicalRepo = await realpath(repositoryRoot).catch(() => resolve(repositoryRoot));
  if (isPathInside(canonicalRoot, canonicalRepo)) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Canonical storage root resolves inside the repository.');
  }

  if (normalizeForComparison(canonicalRoot) !== normalizeForComparison(normalizedInput)) {
    throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root path must be canonical without symlink indirection.');
  }

  await assertNoSymlinkAncestors(canonicalRoot);

  const initialIno = stat.ino;
  const initialDev = stat.dev;

  return {
    path: canonicalRoot,
    ino: initialIno,
    dev: initialDev,
    async assertUnchanged(): Promise<void> {
      let current;
      let currentReal: string;
      try {
        current = await lstat(canonicalRoot);
        currentReal = await realpath(canonicalRoot);
      } catch {
        throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root is no longer accessible.');
      }
      if (
        !current.isDirectory()
        || current.isSymbolicLink()
        || current.ino !== initialIno
        || current.dev !== initialDev
        || normalizeForComparison(currentReal) !== normalizeForComparison(canonicalRoot)
      ) {
        throw new DesignMediaError('DESIGN_STORAGE_ROOT_UNSAFE', 'Storage root identity changed unexpectedly.');
      }
    },
  };
}

