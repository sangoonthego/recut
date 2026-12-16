import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { verifyGeneratedPngBytes } from '../server/src/modules/design-generation/adapters/outbound/image/generated-png-verifier';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import {
  DEFAULT_GENERATED_DIMENSION,
  DEFAULT_MAX_OUTPUT_BYTES,
  sha256Hex,
} from '../server/src/modules/design-generation/domain/media';

async function syntheticPng(width = DEFAULT_GENERATED_DIMENSION, height = DEFAULT_GENERATED_DIMENSION): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 235, g: 228, b: 218 } },
  })
    .png({ compressionLevel: 6 })
    .toBuffer();
}

test('DG-INT-01 verifies valid 1024x1024 PNG and preserves exact unmodified bytes', async () => {
  const png = await syntheticPng(1024, 1024);
  const expectedSha = sha256Hex(png);

  const verified = await verifyGeneratedPngBytes(png, {
    expectedSha256: expectedSha,
    expectedWidth: 1024,
    expectedHeight: 1024,
    maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
  });

  assert.equal(verified.mime, 'image/png');
  assert.equal(verified.width, 1024);
  assert.equal(verified.height, 1024);
  assert.equal(verified.sizeBytes, png.length);
  assert.equal(verified.sha256, expectedSha);
  assert.equal(verified.bytes, png, 'Must preserve exact original PNG buffer without re-encoding');
});

test('DG-INT-02 rejects SHA-256 mismatch, non-PNG bytes, wrong dimensions, oversized output, and corrupted PNG', async () => {
  const png = await syntheticPng(1024, 1024);
  const sha = sha256Hex(png);

  // Digest mismatch
  await assert.rejects(
    verifyGeneratedPngBytes(png, {
      expectedSha256: 'a'.repeat(64),
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_INTEGRITY_FAILED',
  );

  // Oversized output
  await assert.rejects(
    verifyGeneratedPngBytes(png, {
      expectedSha256: sha,
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: png.length - 1,
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_MEDIA_LIMIT_EXCEEDED',
  );

  // Wrong dimensions
  const smallPng = await syntheticPng(512, 512);
  await assert.rejects(
    verifyGeneratedPngBytes(smallPng, {
      expectedSha256: sha256Hex(smallPng),
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_DIMENSIONS_MISMATCH',
  );

  // JPEG masquerading as PNG
  const jpeg = await sharp({
    create: { width: 1024, height: 1024, channels: 3, background: { r: 200, g: 200, b: 200 } },
  })
    .jpeg()
    .toBuffer();
  await assert.rejects(
    verifyGeneratedPngBytes(jpeg, {
      expectedSha256: sha256Hex(jpeg),
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_INTEGRITY_FAILED',
  );

  // Corrupted/truncated PNG with matching digest
  const corrupted = png.subarray(0, Math.floor(png.length / 2));
  await assert.rejects(
    verifyGeneratedPngBytes(corrupted, {
      expectedSha256: sha256Hex(corrupted),
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_INTEGRITY_FAILED',
  );
});

