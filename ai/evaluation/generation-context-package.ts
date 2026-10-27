import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import generationSchema from '../../contracts/schemas/generation-context-v1.json';
import { ContractViolation, validateContract } from '../../contracts/runtime';
import { inspectGenerationContext } from '../../contracts/generation-context';

export const GOLDEN_FIXTURE_ROOT = fileURLToPath(new URL('./fixtures/generation-context-v1/serum-minimal/', import.meta.url));
export const FROZEN_GENERATION_DIGEST = '3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72';
const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object'
  && !Array.isArray(value) ? value as Record<string, unknown> : {};
export class GoldenPackageError extends Error {
  constructor(readonly code: string, readonly contractCodes: string[] = []) { super(code); }
}
const fail = (code: string): never => { throw new GoldenPackageError(code); };
const expect = (condition: unknown, code: string): void => { if (!condition) fail(code); };

// Same sorted-object-key/ordered-array digest procedure pinned by the frozen task/tooling.
function semanticDigest(value: unknown): string {
  const sort = (node: unknown): unknown => Array.isArray(node) ? node.map(sort)
    : node && typeof node === 'object'
      ? Object.fromEntries(Object.keys(node).sort().map(key => [key, sort(record(node)[key])])) : node;
  return sha256(JSON.stringify(sort(value)));
}

function packageFile(root: string, path: unknown, missingCode: string): Buffer {
  expect(typeof path === 'string' && /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/.test(path), 'GF_ASSET_REFERENCE_INVALID');
  const target = resolve(root, path as string);
  try {
    const actual = realpathSync(target), rel = relative(root, actual);
    expect(rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel) && lstatSync(target).isFile(), 'GF_ASSET_REFERENCE_INVALID');
    expect(statSync(actual).size <= 16 * 1024 * 1024, 'GF_SIZE_MISMATCH');
    return readFileSync(actual);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') fail(missingCode);
    throw error;
  }
}
function json(bytes: Buffer, code: string): Record<string, unknown> {
  try { const value: unknown = JSON.parse(bytes.toString('utf8')); expect(value && typeof value === 'object' && !Array.isArray(value), code); return record(value); }
  catch (error) { if (error instanceof SyntaxError) fail(code); throw error; }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ crc >>> 1 : crc >>> 1;
  return crc >>> 0;
});
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8;
  return (crc ^ 0xffffffff) >>> 0;
}
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Fixture-format decode smoke only: PNG RGBA8/noninterlaced; not a general S01 decoder. */
export function decodeFixturePng(bytes: Buffer) {
  expect(bytes.length >= 57 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'GF_MEDIA_INVALID');
  let offset = 8, width = 0, height = 0, ended = false, seenIdat = false;
  const compressed: Buffer[] = [];
  while (offset < bytes.length) {
    expect(offset + 12 <= bytes.length && !ended, 'GF_MEDIA_INVALID');
    const length = bytes.readUInt32BE(offset), end = offset + 12 + length;
    expect(end <= bytes.length, 'GF_MEDIA_INVALID');
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    expect(/^[A-Za-z]{4}$/.test(type) && crc32(bytes.subarray(offset + 4, end - 4)) === bytes.readUInt32BE(end - 4), 'GF_MEDIA_INVALID');
    const data = bytes.subarray(offset + 8, end - 4);
    if (type === 'IHDR') {
      expect(offset === 8 && width === 0 && length === 13, 'GF_MEDIA_INVALID');
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      expect(width > 0 && height > 0 && width <= 4096 && height <= 4096
        && data[8] === 8 && data[9] === 6 && data[10] === 0 && data[11] === 0 && data[12] === 0, 'GF_MEDIA_INVALID');
    } else {
      expect(width > 0, 'GF_MEDIA_INVALID');
      if (type === 'IDAT') { compressed.push(data); seenIdat = true; }
      else if (type === 'IEND') { expect(length === 0 && seenIdat && end === bytes.length, 'GF_MEDIA_INVALID'); ended = true; }
      else expect(type[0] === type[0].toLowerCase(), 'GF_MEDIA_INVALID');
    }
    offset = end;
  }
  expect(ended, 'GF_MEDIA_INVALID');
  const stride = width * 4, expected = (stride + 1) * height;
  expect(expected <= 64 * 1024 * 1024, 'GF_MEDIA_INVALID');
  let raw: Buffer;
  try { raw = inflateSync(Buffer.concat(compressed), { maxOutputLength: expected }); }
  catch { return fail('GF_MEDIA_INVALID'); }
  expect(raw.length === expected, 'GF_MEDIA_INVALID');
  const rgba = Buffer.alloc(stride * height);
  let min = 255, max = 0, transparentPixels = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]; expect(filter <= 4, 'GF_MEDIA_INVALID');
    for (let x = 0; x < stride; x++) {
      const index = y * stride + x, left = x >= 4 ? rgba[index - 4] : 0;
      const up = y > 0 ? rgba[index - stride] : 0, upperLeft = y > 0 && x >= 4 ? rgba[index - stride - 4] : 0;
      const predictor = filter === 0 ? 0 : filter === 1 ? left : filter === 2 ? up
        : filter === 3 ? Math.floor((left + up) / 2) : paeth(left, up, upperLeft);
      rgba[index] = (raw[y * (stride + 1) + 1 + x] + predictor) & 255;
      if (x % 4 === 3) { const alpha = rgba[index]; min = Math.min(min, alpha); max = Math.max(max, alpha); if (alpha === 0) transparentPixels++; }
    }
  }
  return { width, height, format: 'PNG RGBA8 noninterlaced' as const,
    alpha: { min, max, transparentPixels }, rgbaSha256: sha256(rgba) };
}

/** Offline research package checks. No mutation, auth, business DB, network or image transforms. */
export function verifyGoldenPackage(packageRoot = GOLDEN_FIXTURE_ROOT) {
  const root = realpathSync(packageRoot);
  expect(semanticDigest(generationSchema) === FROZEN_GENERATION_DIGEST, 'GF_CONTRACT_MISMATCH');
  const manifest = json(packageFile(root, 'package-manifest.json', 'GF_MANIFEST_MISSING'), 'GF_MANIFEST_INVALID');
  expect(manifest.format === 'recut-golden-fixture-v1' && manifest.schemaVersion === 'generation-context-v1'
    && manifest.schemaReference === 'contracts/schemas/generation-context-v1.json'
    && manifest.schemaSemanticSha256 === FROZEN_GENERATION_DIGEST, 'GF_MANIFEST_INVALID');
  const entry = record(manifest.context);
  expect(entry.path === 'generation-context.json' && entry.mediaType === 'application/json', 'GF_MANIFEST_INVALID');
  const contextBytes = packageFile(root, entry.path, 'GF_CONTEXT_MISSING');
  expect(sha256(contextBytes) === entry.sha256, 'GF_CONTEXT_HASH_MISMATCH');
  expect(contextBytes.length === entry.bytes, 'GF_SIZE_MISMATCH');
  const context = json(contextBytes, 'GF_CONTEXT_JSON_INVALID');
  try { validateContract('GenerationContextV1', context); }
  catch (error) { if (error instanceof ContractViolation) return fail('GF_CONTEXT_SCHEMA_INVALID'); throw error; }
  const readiness = inspectGenerationContext(context);
  if (!readiness.contractReady) throw new GoldenPackageError('GF_CONTEXT_SEMANTIC_INVALID', readiness.issues.map(issue => issue.code));
  const source = record(context.source);
  expect(source.kind === 'research-fixture' && source.approvalBasis === 'fixture-simulation'
    && manifest.researchOnly === true && manifest.approvalBasis === source.approvalBasis
    && manifest.fixtureId === source.fixtureId && manifest.fixtureVersion === source.fixtureVersion, 'GF_SOURCE_INVALID');
  const provenance = record(manifest.provenance);
  expect(provenance.sourceKind === 'user-supplied-product-photo' && provenance.assetSynthetic === false
    && provenance.userAuthorizedOn === '2026-10-27' && provenance.externalRightsVerified === false
    && typeof provenance.acquisitionMethod === 'string'
    && typeof provenance.contextBuilder === 'string' && typeof provenance.permissionBasis === 'string'
    && [provenance.acquisitionMethod, provenance.contextBuilder, provenance.permissionBasis].every(value => (value as string).trim())
    && Array.isArray(provenance.limitations) && provenance.limitations.length > 0, 'GF_PROVENANCE_MISSING');
  expect(Array.isArray(manifest.assets) && Array.isArray(context.assets) && manifest.assets.length === context.assets.length, 'GF_MANIFEST_INVALID');
  const seen = new Set<unknown>();
  const assets = (context.assets as Record<string, unknown>[]).map(asset => {
    const ref = record(asset.reference);
    expect(ref.kind === 'package-relative', 'GF_ASSET_REFERENCE_INVALID');
    const matches = (manifest.assets as Record<string, unknown>[]).filter(row => row.id === asset.id);
    expect(matches.length === 1 && !seen.has(asset.id), 'GF_MANIFEST_INVALID'); seen.add(asset.id);
    const row = matches[0];
    expect(row.path === ref.path && row.mediaType === asset.mediaType && row.role === asset.role && row.sha256 === asset.sha256, 'GF_MANIFEST_INVALID');
    const bytes = packageFile(root, ref.path, 'GF_ASSET_MISSING');
    expect(sha256(bytes) === asset.sha256, 'GF_ASSET_HASH_MISMATCH');
    expect(bytes.length === row.bytes, 'GF_SIZE_MISMATCH');
    expect(asset.mediaType === 'image/png', 'GF_MEDIA_INVALID');
    const decoded = decodeFixturePng(bytes);
    expect(decoded.width === row.width && decoded.height === row.height, 'GF_SIZE_MISMATCH');
    return { id: asset.id as string, path: ref.path as string, bytes: bytes.length,
      sha256: sha256(bytes), ...decoded };
  });
  return { fixtureId: source.fixtureId as string, fixtureVersion: source.fixtureVersion as number,
    packageVerified: true as const, contractReady: true as const, executionReady: false as const,
    contextSha256: sha256(contextBytes), contextBytes: contextBytes.length, assets,
    deferredChecks: readiness.deferredChecks };
}
