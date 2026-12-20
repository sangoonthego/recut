import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import type { ArtifactReader, ArtifactRoot } from '../../ai/evaluation/design-generation-cel04/types';

export const projectRoot = realpathSync(new URL('../../', import.meta.url));
export const historicalDefaults: Record<ArtifactRoot, string> = {
  p05Freeze: 'C:/temp/recut-p05-benchmark-confirmed',
  p05Run: 'C:/temp/recut-p05-benchmark-execution/p05-b-full/p05b_full_20261219_084800',
  closure: 'C:/temp/recut-dg-cinematic-pilot-01-closure',
  cel02Run: 'C:/temp/recut-dg-cinematic-pilot-execution/cel02_20261219T102600Z_r01',
  cel03Run: 'C:/temp/recut-dg-cel03/cel03_20261219T104600Z_r01',
  references: 'C:/temp/recut-p05-inputs',
  source: projectRoot,
};

function within(root: string, path: string) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep);
}

function clean(path: string) {
  if (!path || /(?:^|[\\/])(?:\.{1,2}|\.recut-data)(?:[\\/]|$)|\0/i.test(path)) throw new Error('Invalid artifact path: ' + path);
}

function safestExistingAncestor(path: string): string {
  if (existsSync(path)) return realpathSync(path);
  const parent = dirname(path);
  if (parent === path) throw new Error('No accessible ancestor for ' + path);
  return resolve(safestExistingAncestor(parent), basename(path));
}

export function historicalReader(paths: Record<ArtifactRoot, string>): ArtifactReader {
  return { read(key, file) {
    clean(file);
    const root = realpathSync(paths[key]);
    let path: string;
    if (isAbsolute(file)) {
      const original = historicalDefaults[key];
      if (within(root, file)) path = resolve(file);
      else if (within(resolve(original), file)) path = resolve(root, relative(resolve(original), file));
      else throw new Error('Manifest path is outside its historical root: ' + file);
    } else path = resolve(root, file);
    clean(path);
    const real = realpathSync(path);
    if (!within(root, real) || !lstatSync(real).isFile()) throw new Error('Invalid historical artifact: ' + file);
    return readFileSync(real);
  } };
}

export function outputStore(target: string, roots: Record<ArtifactRoot, string>) {
  clean(target);
  const absolute = resolve(target);
  const root = safestExistingAncestor(absolute);
  clean(root);
  if (relative(absolute, root)) throw new Error('Evaluation directory cannot use symlinks or junctions');
  const protectedRoots = [...Object.values(roots), ...Object.values(historicalDefaults), 'C:/temp/recut-p05-benchmark-execution', 'C:/temp/recut-dg-cinematic-pilot-execution', 'C:/temp/recut-dg-cel03'];
  for (const protectedPath of protectedRoots.map(path => safestExistingAncestor(resolve(path)))) {
    if (within(protectedPath, root) || within(root, protectedPath)) throw new Error('Evaluation output overlaps a protected path: ' + root);
  }
  function safeFile(file: string) {
    clean(file);
    const path = resolve(root, file);
    if (isAbsolute(file) || path === root || !within(root, path) || relative(path, safestExistingAncestor(path))) throw new Error('Invalid evaluation file: ' + file);
    return path;
  }
  return { root, exists: (file: string) => existsSync(safeFile(file)), read: (file: string) => readFileSync(safeFile(file)),
    names(directory: string) { const path = safeFile(directory); return existsSync(path) ? readdirSync(path).sort() : []; },
    mutate<T>(operation: () => T): T {
      mkdirSync(root, { recursive: true });
      const lock = safeFile('.evaluation-write.lock');
      const fd = openSync(lock, 'wx', 0o600);
      try { writeFileSync(fd, String(process.pid)); return operation(); }
      finally { closeSync(fd); rmSync(lock); }
    },
    put(file: string, bytes: Buffer | string) {
      const path = safeFile(file);
      const expected = Buffer.from(bytes);
      if (existsSync(path)) {
        if (!readFileSync(path).equals(expected)) throw new Error('Immutable evaluation file already exists with different bytes: ' + file);
        return;
      }
      mkdirSync(dirname(path), { recursive: true });
      safeFile(file);
      const temporary = resolve(dirname(path), '.cel04-' + randomUUID() + '.tmp');
      try {
        const fd = openSync(temporary, 'wx', 0o600);
        try { writeFileSync(fd, expected); fsyncSync(fd); }
        finally { closeSync(fd); }
        // The run-level lock serializes publication. Rename publishes the flushed bytes as one file.
        renameSync(temporary, path);
      } finally { if (existsSync(temporary)) rmSync(temporary); }
    },
  };
}

export function jsonText(value: unknown): string { return JSON.stringify(value, null, 2) + '\n'; }
