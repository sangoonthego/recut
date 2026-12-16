import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { validateDesignImageBytes } from '../server/src/modules/design-generation/adapters/outbound/image/image-validator';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';

async function syntheticImage(format: 'jpeg' | 'png' | 'webp', width = 64, height = 48): Promise<Buffer> {
  const base = sharp({
    create: {
      width,
      height,
      channels: format === 'jpeg' ? 3 : 4,
      background: format === 'jpeg' ? { r: 210, g: 190, b: 170 } : { r: 120, g: 160, b: 200, alpha: 0.75 },
    },
  });
  if (format === 'jpeg') return base.jpeg({ quality: 90 }).toBuffer();
  if (format === 'webp') return base.webp({ quality: 90 }).toBuffer();
  return base.png().toBuffer();
}

function injectApngActlChunk(png: Buffer): Buffer {
  // Insert a minimal 8-byte acTL chunk immediately after the 33-byte PNG signature + IHDR chunk.
  const head = png.subarray(0, 33);
  const tail = png.subarray(33);
  const actl = Buffer.alloc(20);
  actl.writeUInt32BE(8, 0);
  actl.write('acTL', 4, 'ascii');
  actl.writeUInt32BE(2, 8);
  actl.writeUInt32BE(0, 12);
  actl.writeUInt32BE(0, 16);
  return Buffer.concat([head, actl, tail]);
}

test('DG-VAL-01 accepts valid JPEG, PNG, and WebP bytes with accurate dimensions and digest', async () => {
  for (const [format, expectedMime] of [
    ['jpeg', 'image/jpeg'],
    ['png', 'image/png'],
    ['webp', 'image/webp'],
  ] as const) {
    const bytes = await syntheticImage(format, 96, 64);
    const info = await validateDesignImageBytes(bytes, { declaredMime: expectedMime });
    assert.equal(info.mime, expectedMime);
    assert.equal(info.width, 96);
    assert.equal(info.height, 64);
    assert.equal(info.sizeBytes, bytes.length);
    assert.equal(info.sha256, sha256Hex(bytes));
  }
});

test('DG-VAL-02 rejects empty payloads, spoofed MIME types, and unsupported formats', async () => {
  await assert.rejects(
    validateDesignImageBytes(Buffer.alloc(0)),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_EMPTY',
  );

  const png = await syntheticImage('png');
  await assert.rejects(
    validateDesignImageBytes(png, { declaredMime: 'image/jpeg' }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_MIME_MISMATCH',
  );

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', 'utf8');
  await assert.rejects(
    validateDesignImageBytes(svg, { declaredMime: 'image/png' }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_UNSUPPORTED_FORMAT',
  );
});

test('DG-VAL-03 rejects corrupted/truncated payloads and animated WebP / APNG images', async () => {
  const validPng = await syntheticImage('png', 120, 120);
  const truncatedPng = validPng.subarray(0, Math.floor(validPng.length / 2));
  await assert.rejects(
    validateDesignImageBytes(truncatedPng),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_CORRUPTED',
  );

  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  await assert.rejects(
    validateDesignImageBytes(fakeJpeg),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_CORRUPTED',
  );

  const apng = injectApngActlChunk(validPng);
  await assert.rejects(
    validateDesignImageBytes(apng),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_ANIMATED',
  );

  const frame1 = Buffer.alloc(16 * 16 * 4, 200);
  const frame2 = Buffer.alloc(16 * 16 * 4, 40);
  const animatedWebp = await sharp(
    Buffer.concat([frame1, frame2]),
    { raw: { width: 16, height: 32, channels: 4, pageHeight: 16 } },
  ).webp({ loop: 0 }).toBuffer();
  await assert.rejects(
    validateDesignImageBytes(animatedWebp),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_ANIMATED',
  );
});

test('DG-VAL-04 enforces maximum input bytes and decoded dimension/pixel bounds', async () => {
  const png = await syntheticImage('png', 200, 150);

  await assert.rejects(
    validateDesignImageBytes(png, { limits: { maxInputBytes: png.length - 1 } }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_LIMIT_EXCEEDED',
  );

  await assert.rejects(
    validateDesignImageBytes(png, { limits: { maxDimension: 100 } }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_DIMENSIONS_EXCEEDED',
  );

  await assert.rejects(
    validateDesignImageBytes(png, { limits: { maxInputPixels: 10_000 } }),
    (error: unknown) =>
      error instanceof DesignMediaError
      && (error.code === 'DESIGN_MEDIA_DIMENSIONS_EXCEEDED' || error.code === 'DESIGN_MEDIA_CORRUPTED'),
  );
});
