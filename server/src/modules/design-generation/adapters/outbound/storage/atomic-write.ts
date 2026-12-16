import { randomBytes } from 'node:crypto';
import { link, lstat, mkdir, open, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { ReadArtifactExpectation } from '../../../application/ports/artifact-store';
import { DesignMediaError } from '../../../domain/errors';
import { assertSha256Hex, sha256Hex } from '../../../domain/media';

async function syncDirectoryIfSupported(directory: string): Promise<void> {
  // Windows does not support fsync on directory handles through Node.
  if (process.platform === 'win32') return;
  const handle = await open(directory, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function ensureParentDirectory(parentDir: string): Promise<void> {
  try {
    await mkdir(parentDir, { recursive: true, mode: 0o700 });
  } catch {
    throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Could not create artifact parent directory.');
  }
}

/**
 * Publishes an immutable file atomically via exclusive staging (`wx`, 0o600), fsync,
 * and `link()` (failing with DESIGN_ARTIFACT_EXISTS if destination already exists).
 * Temporary staging files are always cleaned up on failure or completion.
 */
export async function writeImmutableAtomicFile(
  finalPath: string,
  bytes: Buffer,
  options?: { readonly simulateWriteFailure?: () => void },
): Promise<void> {
  const parentDir = dirname(finalPath);
  await ensureParentDirectory(parentDir);

  const stagePath = join(parentDir, `.tmp-${basename(finalPath)}-${randomBytes(8).toString('hex')}`);
  let stageCreated = false;
  try {
    const handle = await open(stagePath, 'wx', 0o600);
    stageCreated = true;
    try {
      await handle.writeFile(bytes);
      options?.simulateWriteFailure?.();
      await handle.sync();
    } finally {
      await handle.close();
    }

    try {
      await link(stagePath, finalPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') {
        throw new DesignMediaError('DESIGN_ARTIFACT_EXISTS', 'Immutable artifact already exists at target key.');
      }
      throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Failed to atomically publish staged artifact.');
    }

    await syncDirectoryIfSupported(parentDir);
  } catch (error) {
    if (error instanceof DesignMediaError) throw error;
    throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Failed to write staged artifact.');
  } finally {
    if (stageCreated) {
      await unlink(stagePath).catch(() => undefined);
    }
  }
}

/**
 * Reads a non-symlink regular file within `maxBytes`, verifying inode/dev/size stability
 * and optional expected byte length and SHA-256 digest.
 */
export async function readVerifiedFile(
  filePath: string,
  maxBytes: number,
  expectation?: ReadArtifactExpectation,
): Promise<{ readonly bytes: Buffer; readonly sizeBytes: number; readonly sha256: string }> {
  let stat;
  try {
    stat = await lstat(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new DesignMediaError('DESIGN_ARTIFACT_NOT_FOUND', 'Stored artifact was not found.');
    }
    throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Could not inspect stored artifact.');
  }

  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new DesignMediaError('DESIGN_STORAGE_PATH_UNSAFE', 'Stored artifact is not a regular non-symlink file.');
  }
  if (stat.size < 1 || stat.size > maxBytes) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Stored artifact size is outside safe bounds.');
  }

  const handle = await open(filePath, 'r');
  let bytes: Buffer;
  try {
    const actual = await handle.stat();
    if (!actual.isFile() || actual.ino !== stat.ino || actual.dev !== stat.dev || actual.size !== stat.size) {
      throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Stored artifact changed during read.');
    }
    bytes = Buffer.alloc(actual.size);
    let offset = 0;
    while (offset < actual.size) {
      const { bytesRead } = await handle.read(bytes, offset, actual.size - offset, offset);
      if (bytesRead === 0) {
        throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Unexpected EOF while reading artifact.');
      }
      offset += bytesRead;
    }
    if ((await handle.stat()).size !== actual.size) {
      throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Stored artifact size changed during read.');
    }
  } finally {
    await handle.close();
  }

  const actualSha = sha256Hex(bytes);
  if (expectation?.expectedSizeBytes !== undefined && bytes.length !== expectation.expectedSizeBytes) {
    throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Stored artifact byte length mismatch.');
  }
  if (expectation?.expectedSha256 !== undefined) {
    const expectedSha = assertSha256Hex(expectation.expectedSha256);
    if (actualSha !== expectedSha) {
      throw new DesignMediaError('DESIGN_ARTIFACT_INTEGRITY_FAILED', 'Stored artifact SHA-256 digest mismatch.');
    }
  }

  return { bytes, sizeBytes: bytes.length, sha256: actualSha };
}

export async function removeFileIfExists(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw new DesignMediaError('DESIGN_STORAGE_IO_FAILED', 'Failed to delete stored artifact.');
  }
  await syncDirectoryIfSupported(dirname(filePath));
}

