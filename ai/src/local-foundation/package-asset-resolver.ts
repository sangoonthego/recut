import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { LocalFoundationError, type AssetDeclaration, type AssetLimits, type AssetResolver } from './types';

const failure = (code: string): never => { throw new LocalFoundationError(code); };
const contained = (root: string, actual: string): boolean => {
  const path = relative(root, actual);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
};

/** Offline package boundary only. Production ownership and backend asset IDs are unsupported. */
export function createPackageAssetResolver(packageRoot: string): AssetResolver {
  let root: string;
  try {
    root = realpathSync(packageRoot);
    if (!lstatSync(root).isDirectory()) return failure('LF_PACKAGE_ROOT_INVALID');
  } catch { return failure('LF_PACKAGE_ROOT_INVALID'); }
  return {
    async resolve(asset: AssetDeclaration, limits: AssetLimits) {
      if (asset.reference.kind !== 'package-relative') return failure('LF_ASSET_REFERENCE_UNSUPPORTED');
      const path = asset.reference.path;
      if (typeof path !== 'string' || path.length > 512
        || !/^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(path)
        || path.split('/').some(segment => segment.endsWith('.')
          || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)))
        return failure('LF_ASSET_REFERENCE_INVALID');
      if (!Number.isSafeInteger(limits.maxBytes) || limits.maxBytes < 1)
        return failure('LF_ASSET_LIMITS_INVALID');
      const requested = resolve(root, path);
      let descriptor: number | undefined;
      try {
        const actual = realpathSync(requested);
        if (!contained(root, actual)) return failure('LF_ASSET_PATH_ESCAPE');
        if (lstatSync(requested).isSymbolicLink()) return failure('LF_ASSET_SYMLINK_DISALLOWED');
        const before = lstatSync(actual, { bigint: true });
        if (!before.isFile()) return failure('LF_ASSET_NOT_REGULAR');
        if (before.size > BigInt(limits.maxBytes)) return failure('LF_ASSET_BYTE_LIMIT');
        descriptor = openSync(actual, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
        const opened = fstatSync(descriptor, { bigint: true });
        if (!opened.isFile()) return failure('LF_ASSET_NOT_REGULAR');
        if (opened.size > BigInt(limits.maxBytes)) return failure('LF_ASSET_BYTE_LIMIT');
        // Windows path stats may report unknown dev=0 while handle stats report a volume ID.
        // Keep exact bigint file IDs and compare devices whenever both are available.
        if (opened.ino !== before.ino || opened.dev !== 0n && before.dev !== 0n && opened.dev !== before.dev)
          return failure('LF_ASSET_CHANGED_DURING_READ');
        const checkedPath = realpathSync(requested);
        if (!contained(root, checkedPath)) return failure('LF_ASSET_PATH_ESCAPE');
        const checked = lstatSync(checkedPath, { bigint: true });
        if (!checked.isFile() || checked.ino !== opened.ino
          || checked.dev !== 0n && opened.dev !== 0n && checked.dev !== opened.dev)
          return failure('LF_ASSET_CHANGED_DURING_READ');
        const bytes = Buffer.alloc(Number(opened.size));
        let offset = 0;
        while (offset < bytes.length) {
          const count = readSync(descriptor, bytes, offset, bytes.length - offset, null);
          if (count === 0) break;
          offset += count;
        }
        const extra = Buffer.alloc(1), extraBytes = readSync(descriptor, extra, 0, 1, null);
        const after = fstatSync(descriptor, { bigint: true });
        if (offset !== bytes.length || extraBytes !== 0 || after.size !== opened.size
          || after.mtimeNs !== opened.mtimeNs || after.ctimeNs !== opened.ctimeNs)
          return failure('LF_ASSET_CHANGED_DURING_READ');
        return { bytes: new Uint8Array(bytes), sourceReference: path };
      } catch (error) {
        if (error instanceof LocalFoundationError) throw error;
        if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return undefined;
        return failure('LF_ASSET_READ_FAILED');
      } finally { if (descriptor !== undefined) closeSync(descriptor); }
    },
  };
}
