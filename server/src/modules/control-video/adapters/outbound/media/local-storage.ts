import { createHash } from 'node:crypto';
import { lstat, link, mkdir, open, realpath, rm, unlink } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { MediaBlobNotFoundError, type MediaBlobStore } from '../../../../product-media';
import { mediaAssetId, mediaKey, VideoMediaError } from '../../../domain/media';

const mp4 = 'video/mp4';

/** Isolated single-host storage. The database owns all key reservations and public references. */
export async function openLocalVideoStorage(root: string, maxBytes: number) {
  if (!isAbsolute(root) || resolve(root) !== root || !Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
  const directory = await lstat(root);
  if (!directory.isDirectory() || directory.isSymbolicLink() || await realpath(root) !== root)
    throw new VideoMediaError('VIDEO_MEDIA_STORAGE');

  async function checkRoot() {
    const current = await lstat(root);
    if (!current.isDirectory() || current.isSymbolicLink() || current.ino !== directory.ino
      || current.dev !== directory.dev || await realpath(root) !== root) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
  }

  function paths(id: string) {
    if (!mediaAssetId.test(id)) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
    return { work: join(root, id + '.work'), final: join(root, id + '.mp4') };
  }

  function idOf(key: string, mediaType = mp4) {
    const match = /^control-video\/([a-f0-9-]{36})\.mp4$/.exec(key);
    if (!match || key !== mediaKey(match[1]!) || mediaType !== mp4) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
    return match[1]!;
  }

  async function syncDirectory(path: string) {
    // Windows does not expose fsync on directory handles through Node.
    if (process.platform === 'win32') return;
    const handle = await open(path, 'r');
    try { await handle.sync(); } finally { await handle.close(); }
  }

  async function inspectFile<T>(path: string, read: (handle: Awaited<ReturnType<typeof open>>, size: number) => Promise<T>) {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 1 || stat.size > maxBytes)
      throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
    const handle = await open(path, 'r');
    try {
      const actual = await handle.stat();
      if (!actual.isFile() || actual.ino !== stat.ino || actual.dev !== stat.dev || actual.size !== stat.size)
        throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
      return await read(handle, actual.size);
    } finally { await handle.close(); }
  }

  async function removeWork(id: string) {
    await checkRoot();
    const path = paths(id).work;
    const stat = await lstat(path).catch(error => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
    if (!stat) return;
    if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(path) !== path)
      throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
    await rm(path, { recursive: true });
  }

  const blob: MediaBlobStore = {
    async put(key, bytes, mediaType) {
      const id = idOf(key, mediaType);
      await checkRoot();
      if (!bytes.length || bytes.length > maxBytes) throw new VideoMediaError('VIDEO_MEDIA_LIMIT');
      const { work, final } = paths(id);
      if (await realpath(work) !== work) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
      const staged = join(work, 'stored.mp4');
      const handle = await open(staged, 'wx', 0o600);
      try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      // Same-volume link commits the complete file atomically and cannot overwrite another artifact.
      await link(staged, final);
      await syncDirectory(root);
      return { key, mediaType, sizeBytes: bytes.length };
    },
    async get(key, mediaType) {
      const { final } = paths(idOf(key, mediaType));
      await checkRoot();
      try {
        return await inspectFile(final, async (handle, size) => {
          const bytes = Buffer.alloc(size);
          let offset = 0;
          while (offset < size) {
            const { bytesRead } = await handle.read(bytes, offset, size - offset, offset);
            if (!bytesRead) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
            offset += bytesRead;
          }
          if ((await handle.stat()).size !== size) throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
          return bytes;
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new MediaBlobNotFoundError(key);
        throw error;
      }
    },
    async delete(key) {
      const { final } = paths(idOf(key));
      await checkRoot();
      try { await unlink(final); } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      await syncDirectory(root);
    },
  };

  return {
    blob,
    async createWork(id: string) {
      await checkRoot();
      const { work } = paths(id);
      await mkdir(work, { mode: 0o700 });
      return work;
    },
    async verify(key: string) {
      const { final } = paths(idOf(key));
      await checkRoot();
      return inspectFile(final, async (handle, sizeBytes) => {
        const hash = createHash('sha256');
        let count = 0;
        for await (const chunk of handle.createReadStream({ autoClose: false, end: sizeBytes - 1 })) {
          count += chunk.length;
          hash.update(chunk);
        }
        if (count !== sizeBytes || (await handle.stat()).size !== sizeBytes)
          throw new VideoMediaError('VIDEO_MEDIA_STORAGE');
        return { sha256: hash.digest('hex'), sizeBytes };
      });
    },
    removeWork,
    async discard(id: string) {
      await removeWork(id);
      await blob.delete(mediaKey(id));
    },
  };
}

export type LocalVideoStorage = Awaited<ReturnType<typeof openLocalVideoStorage>>;
