import { constants, closeSync, fstatSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync,
  readSync, realpathSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, parse, relative, resolve, sep } from 'node:path';

export class KagglePackError extends Error {
  constructor(code) { super(code); this.name = 'KagglePackError'; this.code = code; }
}
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fail = code => { throw new KagglePackError(code); };
const MAX_FILE = 32 * 1024 * 1024, MAX_TOTAL = 128 * 1024 * 1024, MAX_FILES = 512;
export const within = (root, path) => {
  const key = relative(root, path); return key !== '..' && !key.startsWith('..' + sep) && !isAbsolute(key);
};
export function safeRelativePath(path) {
  return typeof path === 'string' && path.length <= 240 && /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(path)
    && !path.split('/').some(part => part.endsWith('.') || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part));
}
export function absent(path) {
  try { lstatSync(path); return false; } catch (error) { if (error.code === 'ENOENT') return true; throw error; }
}
/** Check every lexical ancestor; realpath alone would hide a symlink/junction parent. */
export function assertSafeAncestors(path) {
  const absolute = resolve(path), base = parse(absolute).root;
  let current = base;
  for (const part of absolute.slice(base.length).split(sep).filter(Boolean)) {
    if (part.toLowerCase() === '.recut-data') fail('KAGGLE_PATH_UNSAFE');
    current = resolve(current, part);
    const info = lstatSync(current);
    if (info.isSymbolicLink() || (current !== absolute && !info.isDirectory())) fail('KAGGLE_PATH_UNSAFE');
  }
  return absolute;
}
export function ensureSafeDirectory(path) {
  const absolute = resolve(path), base = parse(absolute).root;
  let current = base;
  for (const part of absolute.slice(base.length).split(sep).filter(Boolean)) {
    if (part.toLowerCase() === '.recut-data') fail('KAGGLE_PATH_UNSAFE');
    current = resolve(current, part);
    try { mkdirSync(current); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    const info = lstatSync(current);
    if (info.isSymbolicLink() || !info.isDirectory()) fail('KAGGLE_PATH_UNSAFE');
  }
  return realpathSync(absolute);
}
// Windows path stats can report an unknown dev=0 while open handles expose the volume ID.
const sameInode = (first, second) => first.ino === second.ino && (first.dev === 0n || second.dev === 0n || first.dev === second.dev);
export function readSafeFile(path) {
  assertSafeAncestors(path);
  const before = lstatSync(path, { bigint: true });
  if (!before.isFile() || before.size > BigInt(MAX_FILE)) fail('KAGGLE_FILE_UNSAFE');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const opened = fstatSync(fd, { bigint: true });
    if (!opened.isFile() || !sameInode(before, opened) || opened.size !== before.size) fail('KAGGLE_FILE_CHANGED');
    const bytes = Buffer.alloc(Number(opened.size)); let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, null); if (count === 0) break; offset += count;
    }
    const extra = readSync(fd, Buffer.alloc(1), 0, 1, null), after = fstatSync(fd, { bigint: true }), named = lstatSync(path, { bigint: true });
    if (!sameInode(opened, after) || !sameInode(opened, named) || after.size !== opened.size
      || after.mtimeNs !== opened.mtimeNs || after.ctimeNs !== opened.ctimeNs || named.mtimeNs !== after.mtimeNs
      || offset !== bytes.length || extra !== 0) fail('KAGGLE_FILE_CHANGED');
    assertSafeAncestors(path); return bytes;
  } finally { closeSync(fd); }
}
export function readSafeTree(root) {
  assertSafeAncestors(root);
  const canonical = realpathSync(root), result = Object.create(null), folded = new Set(); let total = 0;
  const visit = (directory, prefix = '') => {
    for (const name of readdirSync(directory).sort()) {
      const key = prefix + name, path = resolve(directory, name), info = lstatSync(path);
      if (!safeRelativePath(key) || folded.has(key.toLowerCase()) || info.isSymbolicLink() || !within(canonical, realpathSync(path))) fail('KAGGLE_PATH_UNSAFE');
      folded.add(key.toLowerCase());
      if (info.isDirectory()) visit(path, key + '/');
      else if (info.isFile()) {
        if (Object.keys(result).length >= MAX_FILES || info.size > MAX_FILE || total + info.size > MAX_TOTAL) fail('KAGGLE_SIZE_LIMIT');
        result[key] = readSafeFile(path); total += result[key].length;
      } else fail('KAGGLE_FILE_UNSAFE');
    }
  };
  visit(canonical); assertSafeAncestors(root); return result;
}

/** Rollback tracks only created inodes and expected bytes. Unknown concurrent content is retained. */
export function ownedDirectory(path, owned) {
  assertSafeAncestors(dirname(path)); mkdirSync(path);
  owned.push({ path, info: lstatSync(path, { bigint: true }), directory: true }); return path;
}
export function ownedFile(path, bytes, owned) {
  assertSafeAncestors(dirname(path));
  const fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o600);
  const info = fstatSync(fd, { bigint: true });
  // Register before the first write so a partial write is still a known owned inode.
  const entry = { path, info, directory: false, hash: null }; owned.push(entry);
  try { writeFileSync(fd, bytes); fsyncSync(fd); entry.hash = digest(bytes); } finally { closeSync(fd); }
}
export function cleanupOwned(owned) {
  for (const entry of [...owned].reverse()) {
    try {
      assertSafeAncestors(entry.path);
      const current = lstatSync(entry.path, { bigint: true });
      if (!sameInode(entry.info, current) || current.isSymbolicLink()) continue;
      if (entry.directory) rmdirSync(entry.path);
      else if (current.isFile() && entry.hash !== null && digest(readSafeFile(entry.path)) === entry.hash) unlinkSync(entry.path);
    } catch (error) {
      if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code) && !(error instanceof KagglePackError)) throw error;
    }
  }
}
export function writeOwnedTree(root, files, owned, order = Object.keys(files).sort()) {
  for (const key of order) {
    if (!safeRelativePath(key)) fail('KAGGLE_PATH_UNSAFE');
    const path = resolve(root, key);
    if (!within(root, path)) fail('KAGGLE_PATH_UNSAFE');
    let current = root;
    for (const part of key.split('/').slice(0, -1)) {
      current = resolve(current, part);
      if (absent(current)) ownedDirectory(current, owned);
      else if (!lstatSync(current).isDirectory()) fail('KAGGLE_PATH_UNSAFE');
    }
    ownedFile(path, files[key], owned);
  }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
export function crc32(bytes) {
  let crc = 0xffffffff; for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0;
}
function validateKeys(keys) {
  if (!keys.length || keys.length > MAX_FILES) fail('KAGGLE_ZIP_SIZE_LIMIT');
  const seen = new Set();
  for (const key of keys) {
    const folded = key.toLowerCase();
    if (!safeRelativePath(key) || seen.has(folded)) fail('KAGGLE_ZIP_PATH_UNSAFE');
    seen.add(folded);
  }
  for (const key of seen) for (let at = key.indexOf('/'); at !== -1; at = key.indexOf('/', at + 1))
    if (seen.has(key.slice(0, at))) fail('KAGGLE_ZIP_PATH_UNSAFE');
}

/** Deliberately small STORE-only ZIP profile: fixed DOS date, UTF-8 names, no extras or ZIP64. */
export function createZip(files) {
  const keys = Object.keys(files).sort(); validateKeys(keys);
  const local = [], central = []; let offset = 0, total = 0;
  for (const key of keys) {
    const name = Buffer.from(key, 'utf8'), bytes = Buffer.from(files[key]);
    total += bytes.length; if (bytes.length > MAX_FILE || total > MAX_TOTAL) fail('KAGGLE_ZIP_SIZE_LIMIT');
    const crc = crc32(bytes), header = Buffer.alloc(30), entry = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(bytes.length, 18); header.writeUInt32LE(bytes.length, 22); header.writeUInt16LE(name.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(0x0314, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x800, 8); entry.writeUInt16LE(33, 14);
    entry.writeUInt32LE(crc, 16); entry.writeUInt32LE(bytes.length, 20); entry.writeUInt32LE(bytes.length, 24); entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE((0o100644 << 16) >>> 0, 38); entry.writeUInt32LE(offset, 42);
    local.push(header, name, bytes); central.push(entry, name); offset += header.length + name.length + bytes.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(keys.length, 8); end.writeUInt16LE(keys.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

/** Reject ambiguous ZIP features instead of trusting an external extractor's interpretation. */
export function readZip(input) {
  try {
    const bytes = Buffer.from(input), end = bytes.length - 22;
    if (end < 0 || bytes.length > MAX_TOTAL + 1024 * 1024 || bytes.readUInt32LE(end) !== 0x06054b50
      || bytes.readUInt16LE(end + 4) !== 0 || bytes.readUInt16LE(end + 6) !== 0 || bytes.readUInt16LE(end + 20) !== 0) fail('KAGGLE_ZIP_INVALID');
    const count = bytes.readUInt16LE(end + 10), size = bytes.readUInt32LE(end + 12), start = bytes.readUInt32LE(end + 16);
    if (count !== bytes.readUInt16LE(end + 8) || count === 0 || count > MAX_FILES || start + size !== end) fail('KAGGLE_ZIP_INVALID');
    const files = Object.create(null), names = []; let cursor = start, nextLocal = 0, total = 0;
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > end || bytes.readUInt32LE(cursor) !== 0x02014b50) fail('KAGGLE_ZIP_INVALID');
      const length = bytes.readUInt16LE(cursor + 28), extra = bytes.readUInt16LE(cursor + 30), comment = bytes.readUInt16LE(cursor + 32);
      const mode = bytes.readUInt32LE(cursor + 38) >>> 16, localAt = bytes.readUInt32LE(cursor + 42), byteCount = bytes.readUInt32LE(cursor + 24);
      const key = bytes.subarray(cursor + 46, cursor + 46 + length).toString('utf8');
      if (cursor + 46 + length > end || extra !== 0 || comment !== 0 || bytes.readUInt16LE(cursor + 34) !== 0
        || bytes.readUInt16LE(cursor + 8) !== 0x800 || bytes.readUInt16LE(cursor + 10) !== 0
        || (mode & 0o170000) !== 0o100000 || byteCount !== bytes.readUInt32LE(cursor + 20)
        || byteCount > MAX_FILE || (total += byteCount) > MAX_TOTAL || localAt !== nextLocal || localAt + 30 > start) fail('KAGGLE_ZIP_INVALID');
      if (bytes.readUInt32LE(localAt) !== 0x04034b50 || bytes.readUInt16LE(localAt + 6) !== 0x800 || bytes.readUInt16LE(localAt + 8) !== 0
        || bytes.readUInt16LE(localAt + 26) !== length || bytes.readUInt16LE(localAt + 28) !== 0
        || bytes.readUInt32LE(localAt + 18) !== byteCount || bytes.readUInt32LE(localAt + 22) !== byteCount
        || bytes.readUInt32LE(localAt + 14) !== bytes.readUInt32LE(cursor + 16)
        || bytes.readUInt16LE(localAt + 10) !== bytes.readUInt16LE(cursor + 12) || bytes.readUInt16LE(localAt + 12) !== bytes.readUInt16LE(cursor + 14)
        || bytes.subarray(localAt + 30, localAt + 30 + length).toString('utf8') !== key) fail('KAGGLE_ZIP_INVALID');
      const dataAt = localAt + 30 + length, dataEnd = dataAt + byteCount;
      if (dataEnd > start) fail('KAGGLE_ZIP_INVALID');
      const data = Buffer.from(bytes.subarray(dataAt, dataEnd));
      if (crc32(data) !== bytes.readUInt32LE(cursor + 16)) fail('KAGGLE_ZIP_CRC_MISMATCH');
      names.push(key); files[key] = data; nextLocal = dataEnd; cursor += 46 + length;
    }
    validateKeys(names);
    if (nextLocal !== start || cursor !== end) fail('KAGGLE_ZIP_INVALID');
    return files;
  } catch (error) {
    if (error instanceof KagglePackError) throw error;
    throw new KagglePackError('KAGGLE_ZIP_INVALID');
  }
}
export function extractZip(bytes, destination) {
  const files = readZip(bytes), owned = [];
  try { ownedDirectory(resolve(destination), owned); writeOwnedTree(resolve(destination), files, owned); }
  catch (error) { cleanupOwned(owned); throw error; }
  return { files, cleanup: () => cleanupOwned(owned) };
}
