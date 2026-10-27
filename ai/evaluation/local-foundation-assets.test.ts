import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { sha256, validateGenerationContext } from '../src/local-foundation/context';
import { DEFAULT_ASSET_LIMITS, intakeAssets } from '../src/local-foundation/asset-intake';
import { prepareProductImage } from '../src/local-foundation/image-preprocessing';
import { createPackageAssetResolver } from '../src/local-foundation/package-asset-resolver';
import { LocalFoundationError, type AssetDeclaration, type AssetResolver, type ValidatedGenerationContext } from '../src/local-foundation/types';

const goldenRoot = fileURLToPath(new URL('./fixtures/generation-context-v1/serum-minimal/', import.meta.url));
const goldenBytes = readFileSync(join(goldenRoot, 'generation-context.json'));
const golden = () => validateGenerationContext(JSON.parse(goldenBytes.toString('utf8')), goldenBytes);
const rejects = (code: string) => (error: unknown) => error instanceof LocalFoundationError && error.code === code;
const memory = (bytes: Uint8Array): AssetResolver => ({ resolve: async asset => ({ bytes, sourceReference:
  asset.reference.kind === 'package-relative' ? asset.reference.path : asset.reference.assetId }) });
const declaration = (path = 'hero.png'): AssetDeclaration => ({ id: 'test-hero', role: 'hero', required: true,
  reference: { kind: 'package-relative', path }, mediaType: 'image/png' });

function temp(t: TestContext): string {
  const parent = realpathSync(tmpdir()), root = mkdtempSync(join(parent, 'recut-s01-s02-'));
  t.after(() => {
    assert.equal(dirname(root), parent); assert.ok(basename(root).startsWith('recut-s01-s02-'));
    assert.equal(realpathSync(root), root); rmSync(root, { recursive: true, force: true });
  });
  return root;
}
function forBytes(bytes: Uint8Array, mediaType = 'image/png'): ValidatedGenerationContext {
  const context = JSON.parse(goldenBytes.toString('utf8'));
  context.assets = [{ ...declaration(), mediaType, sha256: sha256(bytes) }];
  return validateGenerationContext(context);
}
async function synthetic(options: { width?: number; height?: number; alpha?: number; noAlpha?: boolean;
  orientation?: number; faintPixel?: boolean } = {}): Promise<Buffer> {
  const width = options.width ?? 40, height = options.height ?? 60;
  const channels = options.noAlpha ? 3 : 4, raw = Buffer.alloc(width * height * channels);
  for (let y = 10; y < height - 10; y++) for (let x = 10; x < width - 10; x++) {
    const index = (y * width + x) * channels;
    raw[index] = 172; raw[index + 1] = 92; raw[index + 2] = 23;
    if (channels === 4) raw[index + 3] = options.alpha ?? 255;
  }
  if (channels === 4 && options.faintPixel) raw[3] = 1;
  let image = sharp(raw, { raw: { width, height, channels } }).png();
  if (options.orientation !== undefined) image = image.withMetadata({ orientation: options.orientation });
  return image.toBuffer();
}
async function verified(bytes: Uint8Array) { return (await intakeAssets(forBytes(bytes), memory(bytes))).assets[0]; }

test('LF-S01-001: actual Golden V1 decodes with pinned integrity and no source/context mutation', async () => {
  const input = golden(), before = JSON.stringify(input), sourcePath = join(goldenRoot, 'assets/product-hero.png');
  const source = readFileSync(sourcePath), digest = sha256(source);
  const actual = await intakeAssets(input, createPackageAssetResolver(goldenRoot));
  assert.equal(actual.status, 'PASS'); assert.deepEqual(actual.context, input.identity);
  assert.equal(actual.assets.length, 1);
  const asset = actual.assets[0];
  assert.equal(asset.sha256, '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc');
  assert.equal(asset.byteLength, 1555273); assert.equal(asset.mediaType, 'image/png');
  assert.deepEqual(asset.metadata, { width: 2000, height: 2000, channels: 4, hasAlpha: true, format: 'png' });
  assert.equal(asset.alpha.transparentPixels, 3396545); assert.equal(asset.sourceReference, 'assets/product-hero.png');
  assert.equal(JSON.stringify(input), before); assert.equal(sha256(readFileSync(sourcePath)), digest);
  asset.bytes[0] ^= 1; assert.equal(sha256(readFileSync(sourcePath)), digest);
});

test('LF-S01-002: required missing assets fail without manufactured data', async () => {
  await assert.rejects(intakeAssets(golden(), { resolve: async () => undefined }), rejects('LF_ASSET_MISSING'));
});
test('LF-S01-003: optional absence/invalid media return explicit per-asset warnings', async () => {
  const bytes = await synthetic(), context = structuredClone(forBytes(bytes).context);
  context.assets.push({ ...declaration('optional.png'), id: 'optional', role: 'gallery', required: false });
  const input = validateGenerationContext(context);
  const missing: AssetResolver = { resolve: async asset => asset.id === 'optional' ? undefined : memory(bytes).resolve(asset, DEFAULT_ASSET_LIMITS) };
  let actual = await intakeAssets(input, missing);
  assert.equal(actual.assets.length, 1);
  assert.ok(actual.diagnostics.some(d => d.assetId === 'optional' && d.code === 'LF_ASSET_MISSING' && d.severity === 'warning'));
  actual = await intakeAssets(input, { resolve: async asset => asset.id === 'optional'
    ? { bytes: Buffer.from('not image bytes'), sourceReference: 'optional.png' } : memory(bytes).resolve(asset, DEFAULT_ASSET_LIMITS) });
  assert.ok(actual.diagnostics.some(d => d.assetId === 'optional' && d.code === 'LF_ASSET_DECODE_FAILED'));
});
test('LF-S01-004: hash mismatches and missing required hashes fail', async () => {
  // Deliberately corrupt a mutable copy to exercise defensive S01 checks below the context gate.
  const bytes = await synthetic(), input = structuredClone(forBytes(bytes)); input.context.assets[0].sha256 = 'a'.repeat(64);
  await assert.rejects(intakeAssets(input, memory(bytes)), rejects('LF_ASSET_HASH_MISMATCH'));
  delete input.context.assets[0].sha256;
  await assert.rejects(intakeAssets(input, memory(bytes)), rejects('LF_ASSET_HASH_REQUIRED'));
});
test('LF-S01-005: corrupt data is rejected even when the declared SHA is updated', async () => {
  const bytes = Buffer.from('not an image');
  await assert.rejects(intakeAssets(forBytes(bytes), memory(bytes)), rejects('LF_ASSET_DECODE_FAILED'));
  const truncated = (await synthetic()).subarray(0, 40);
  await assert.rejects(intakeAssets(forBytes(truncated), memory(truncated)), rejects('LF_ASSET_DECODE_FAILED'));
});
test('LF-S01-006: actual MIME must match the declaration', async () => {
  const bytes = await synthetic();
  await assert.rejects(intakeAssets(forBytes(bytes, 'image/jpeg'), memory(bytes)), rejects('LF_ASSET_MIME_MISMATCH'));
});
test('LF-S01-007: byte, pixel and dimension caps are independently enforced', async () => {
  const bytes = await synthetic(), input = forBytes(bytes);
  await assert.rejects(intakeAssets(input, memory(bytes), { maxBytes: bytes.length - 1 }), rejects('LF_ASSET_BYTE_LIMIT'));
  await assert.rejects(intakeAssets(input, memory(bytes), { maxPixels: 100 }), rejects('LF_ASSET_PIXEL_LIMIT'));
  await assert.rejects(intakeAssets(input, memory(bytes), { maxDimension: 20 }), rejects('LF_ASSET_DIMENSION_LIMIT'));
  for (const value of [0, -1, NaN, Infinity, 1.5])
    await assert.rejects(intakeAssets(input, memory(bytes), { maxBytes: value }), rejects('LF_ASSET_LIMITS_INVALID'));
});
test('LF-S01-008: resolver/context copies isolate caller data from a mutating resolver', async () => {
  const bytes = await synthetic(), input = forBytes(bytes), before = JSON.stringify(input);
  const actual = await intakeAssets(input, { resolve: async (asset, limits) => {
    asset.id = 'resolver-mutated'; limits.maxBytes = 0;
    return { bytes, sourceReference: 'hero.png' };
  } });
  assert.equal(actual.assets[0].id, 'test-hero'); assert.equal(JSON.stringify(input), before);
  assert.equal(sha256(bytes), input.context.assets[0].sha256);
});
test('LF-S01-009: research cannot resolve backend IDs even via an injected resolver', async () => {
  const context = JSON.parse(goldenBytes.toString('utf8'));
  context.assets[0].reference = { kind: 'backend-asset', assetId: context.assets[0].id };
  const input = validateGenerationContext(context);
  let called = false;
  await assert.rejects(intakeAssets(input, { resolve: async () => { called = true; return undefined; } }), rejects('LF_ASSET_REFERENCE_UNSUPPORTED'));
  assert.equal(called, false);
});
test('LF-S01-010: safe resolver returns regular-file bytes and portable references only', async t => {
  const root = temp(t), bytes = await synthetic(); writeFileSync(join(root, 'hero.png'), bytes);
  const resolver = createPackageAssetResolver(root), result = await resolver.resolve(declaration(), DEFAULT_ASSET_LIMITS);
  assert.ok(result); assert.deepEqual(Buffer.from(result.bytes), bytes); assert.equal(result.sourceReference, 'hero.png');
  assert.equal(await resolver.resolve(declaration('missing.png'), DEFAULT_ASSET_LIMITS), undefined);
  await assert.rejects(resolver.resolve(declaration(), { ...DEFAULT_ASSET_LIMITS, maxBytes: 1 }), rejects('LF_ASSET_BYTE_LIMIT'));
  mkdirSync(join(root, 'directory'));
  await assert.rejects(resolver.resolve(declaration('directory'), DEFAULT_ASSET_LIMITS), rejects('LF_ASSET_NOT_REGULAR'));
});
test('LF-S01-011: absolute, encoded, traversal and nonportable references fail closed', async t => {
  const resolver = createPackageAssetResolver(temp(t));
  for (const path of ['../private.png', '/private.png', 'C:/private.png', 'C:\\private.png',
    'assets/../private.png', 'assets/%2e%2e/private.png', 'assets//private.png', 'assets/./private.png',
    'https://example.com/a.png', 'hero.png?key=x', 'hero.png#part', 'CON.png', 'a.', ''])
    await assert.rejects(resolver.resolve(declaration(path), DEFAULT_ASSET_LIMITS), rejects('LF_ASSET_REFERENCE_INVALID'));
});
test('LF-S01-012: directory symlink/junction escapes are rejected without reading outside bytes', async t => {
  const root = temp(t), pkg = join(root, 'package'), outside = join(root, 'outside');
  mkdirSync(pkg); mkdirSync(outside); writeFileSync(join(outside, 'secret.png'), await synthetic());
  symlinkSync(outside, join(pkg, 'link'), 'junction');
  await assert.rejects(createPackageAssetResolver(pkg).resolve(declaration('link/secret.png'), DEFAULT_ASSET_LIMITS), rejects('LF_ASSET_PATH_ESCAPE'));
});
test('LF-S01-013: unsafe optional references remain hard failures', async t => {
  // Deliberately bypass the canonical gate on a copy to test resolver defense in depth.
  const input = structuredClone(golden()); input.context.assets = [{ ...declaration('../secret.png'), required: false }];
  await assert.rejects(intakeAssets(input, createPackageAssetResolver(temp(t))), rejects('LF_ASSET_REFERENCE_INVALID'));
});
test('LF-S01-014: root/read errors use typed errors without disclosing host paths', t => {
  const root = temp(t);
  assert.throws(() => createPackageAssetResolver(join(root, 'missing')), error => error instanceof LocalFoundationError
    && error.code === 'LF_PACKAGE_ROOT_INVALID' && !error.message.includes(root));
});
test('LF-S01-015: repeated intake is deterministic and empty bytes cannot become a verified asset', async () => {
  const bytes = await synthetic(), input = forBytes(bytes);
  assert.deepEqual(await intakeAssets(input, memory(bytes)), await intakeAssets(input, memory(bytes)));
  const empty = Buffer.alloc(0);
  await assert.rejects(intakeAssets(forBytes(empty), memory(empty)), rejects('LF_ASSET_EMPTY'));
});
test('LF-S02-001: default Golden preparation is720x1280 with aligned actual alpha and repeatable hashes', async () => {
  const input = golden(), before = sha256(readFileSync(join(goldenRoot, 'assets/product-hero.png')));
  const asset = (await intakeAssets(input, createPackageAssetResolver(goldenRoot))).assets[0];
  const first = await prepareProductImage(asset), second = await prepareProductImage(asset);
  assert.equal(first.width, 720); assert.equal(first.height, 1280); assert.equal(first.width * 16, first.height * 9);
  assert.equal(first.transform.padding, 64); assert.equal(first.sourceSha256, before);
  assert.equal(first.tool.name, 'sharp'); assert.equal(first.tool.version, '0.35.5');
  assert.equal(first.imageSha256, sha256(first.referencePng)); assert.equal(first.maskSha256, sha256(first.maskPng));
  assert.equal(first.imageSha256, second.imageSha256); assert.equal(first.maskSha256, second.maskSha256);
  const image = await sharp(first.referencePng).ensureAlpha().raw().toBuffer();
  const mask = await sharp(first.maskPng).greyscale().raw().toBuffer();
  assert.equal(mask.length, 720 * 1280);
  for (let pixel = 0; pixel < mask.length; pixel++) assert.equal(mask[pixel], image[pixel * 4 + 3]);
  assert.ok(first.transform.offsetX >= 64); assert.ok(first.transform.offsetY >= 64);
  assert.ok(first.transform.offsetX + first.transform.resizedWidth <= 720 - 64);
  assert.ok(first.transform.offsetY + first.transform.resizedHeight <= 1280 - 64);
  assert.ok(first.diagnostics.some(d => d.code === 'LF_EDGE_REVIEW_REQUIRED'));
  assert.equal(sha256(asset.bytes), before); assert.equal(sha256(readFileSync(join(goldenRoot, 'assets/product-hero.png'))), before);
});
test('LF-S02-002: synthetic geometry preserves complete foreground, aspect and interior product colour', async () => {
  const asset = await verified(await synthetic()), actual = await prepareProductImage(asset, { width: 180, height: 320, padding: 20 });
  assert.deepEqual(actual.transform.foreground, { left: 10, top: 10, width: 20, height: 40 });
  assert.ok(Math.abs(actual.transform.resizedWidth / actual.transform.resizedHeight - 0.5) < 0.01);
  const raw = await sharp(actual.referencePng).ensureAlpha().raw().toBuffer();
  const centre = ((160 * 180) + 90) * 4;
  assert.deepEqual([...raw.subarray(centre, centre + 4)], [172, 92, 23, 255]);
});
test('LF-S02-003: EXIF orientation is applied before bounds and placement', async () => {
  const asset = await verified(await synthetic({ width: 40, height: 60, orientation: 6 }));
  const actual = await prepareProductImage(asset, { width: 180, height: 320, padding: 20 });
  assert.equal(actual.transform.orientationApplied, true);
  assert.equal(actual.transform.sourceWidth, 40); assert.equal(actual.transform.sourceHeight, 60);
  assert.equal(actual.transform.orientedWidth, 60); assert.equal(actual.transform.orientedHeight, 40);
  assert.deepEqual(actual.transform.foreground, { left: 10, top: 10, width: 40, height: 20 });
});
test('LF-S02-004: opaque/no-alpha/checkerboard sources are not silently background-removed', async () => {
  const noAlpha = await verified(await synthetic({ noAlpha: true }));
  await assert.rejects(prepareProductImage(noAlpha), rejects('LF_ALPHA_REQUIRED'));
  const opaque = await sharp({ create: { width: 20, height: 30, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer();
  await assert.rejects(prepareProductImage(await verified(opaque)), rejects('LF_ALPHA_OPAQUE'));
});
test('LF-S02-005: fully transparent/invalid masks fail', async () => {
  await assert.rejects(prepareProductImage(await verified(await synthetic({ alpha: 0 }))), rejects('LF_ALPHA_EMPTY'));
});
test('LF-S02-006: threshold never clips faint nonzero source alpha', async () => {
  const actual = await prepareProductImage(await verified(await synthetic({ faintPixel: true })), { width: 180, height: 320, padding: 20, alphaThreshold: 16 });
  assert.deepEqual(actual.transform.foreground, { left: 0, top: 0, width: 30, height: 50 });
  assert.ok(actual.diagnostics.some(d => d.code === 'LF_FAINT_ALPHA_RETAINED'));
});
test('LF-S02-007: input mutation after intake is rejected before preparation', async () => {
  const asset = await verified(await synthetic()); asset.bytes[0] ^= 1;
  await assert.rejects(prepareProductImage(asset), rejects('LF_ASSET_HASH_MISMATCH'));
});
test('LF-S02-008: invalid output geometry/resource/threshold options fail', async () => {
  const asset = await verified(await synthetic());
  for (const options of [{ width: 0 }, { width: 720.5 }, { width: 500, height: 500 }, { height: 100000 },
    { padding: -1 }, { padding: 360 }, { alphaThreshold: -1 }, { alphaThreshold: 255 }])
    await assert.rejects(prepareProductImage(asset, options), rejects('LF_IMAGE_OPTIONS_INVALID'));
});
test('LF-S02-009: a baked opaque checkerboard is not mistaken for transparency', async () => {
  const width = 40, height = 60, raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const tone = (Math.floor(x / 5) + Math.floor(y / 5)) % 2 ? 210 : 255;
    raw.fill(tone, (y * width + x) * 3, (y * width + x + 1) * 3);
  }
  const bytes = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
  await assert.rejects(prepareProductImage(await verified(bytes)), rejects('LF_ALPHA_REQUIRED'));
});
test('LF-S02-010: a uniformly translucent frame has no usable transparent cutout', async () => {
  const bytes = await sharp({ create: { width: 40, height: 60, channels: 4,
    background: { r: 172, g: 92, b: 23, alpha: 0.5 } } }).png().toBuffer();
  await assert.rejects(prepareProductImage(await verified(bytes)), rejects('LF_ALPHA_NOT_USABLE'));
});
