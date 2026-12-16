import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import sharp from 'sharp';
import { SharpReferenceProcessor } from '../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import {
  DEFAULT_MAX_REFERENCE_BYTES,
  DEFAULT_MAX_REFERENCE_DIMENSION,
  buildAvailableReferenceHandoff,
  sha256Hex,
} from '../server/src/modules/design-generation/domain/media';

const processor = new SharpReferenceProcessor();

function createNoisyRgbBuffer(width: number, height: number): Buffer {
  const total = width * height * 3;
  const chunks: Buffer[] = [];
  let generated = 0;
  let counter = 0;
  while (generated < total) {
    const digest = createHash('sha256').update(`recut-s73-noise-${counter++}`).digest();
    chunks.push(digest);
    generated += digest.length;
  }
  return Buffer.concat(chunks, total);
}

test('DG-NORM-01 applies EXIF orientation, strips EXIF metadata, preserves aspect ratio, and keeps original untouched', async () => {
  // 120x80 image tagged with EXIF Orientation=6 (90 deg CW -> visual 80x120) and private EXIF metadata.
  const sourceWithExif = await sharp({
    create: { width: 120, height: 80, channels: 3, background: { r: 205, g: 165, b: 140 } },
  })
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Make: 'PrivateCamera', ImageDescription: 'SecretStudioLocation' },
    })
    .jpeg({ quality: 92 })
    .toBuffer();
  const originalSnapshot = Buffer.from(sourceWithExif);

  const normalized = await processor.normalizeReference({
    bytes: sourceWithExif,
    declaredMime: 'image/jpeg',
    limits: {
      maxReferenceBytes: DEFAULT_MAX_REFERENCE_BYTES,
      maxReferenceDimension: DEFAULT_MAX_REFERENCE_DIMENSION,
    },
  });

  // Original buffer was not mutated.
  assert.deepEqual(sourceWithExif, originalSnapshot);
  assert.equal(normalized.sourceSha256, sha256Hex(originalSnapshot));
  assert.equal(normalized.width, 80);
  assert.equal(normalized.height, 120);
  assert.equal(normalized.sizeBytes, normalized.bytes.length);
  assert.equal(normalized.sha256, sha256Hex(normalized.bytes));

  // Verify EXIF metadata was stripped from the normalized derivative.
  const meta = await sharp(normalized.bytes).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.orientation, undefined);
  assert.equal(normalized.bytes.includes(Buffer.from('PrivateCamera')), false);
  assert.equal(normalized.bytes.includes(Buffer.from('SecretStudioLocation')), false);

  // Verify determinism across repeated runs.
  const second = await processor.normalizeReference({
    bytes: sourceWithExif,
    declaredMime: 'image/jpeg',
    limits: {
      maxReferenceBytes: DEFAULT_MAX_REFERENCE_BYTES,
      maxReferenceDimension: DEFAULT_MAX_REFERENCE_DIMENSION,
    },
  });
  assert.equal(second.sha256, normalized.sha256);
  assert.deepEqual(second.bytes, normalized.bytes);
});

test('DG-NORM-02 preserves PNG transparency and aspect ratio during downscaling', async () => {
  const transparentPng = await sharp({
    create: { width: 600, height: 300, channels: 4, background: { r: 50, g: 140, b: 220, alpha: 0.4 } },
  })
    .png()
    .toBuffer();

  const normalized = await processor.normalizeReference({
    bytes: transparentPng,
    declaredMime: 'image/png',
    limits: {
      maxReferenceBytes: 256 * 1024,
      maxReferenceDimension: 300,
    },
  });

  assert.equal(normalized.width, 300);
  assert.equal(normalized.height, 150);
  assert.ok(normalized.mime === 'image/png' || normalized.mime === 'image/webp');
  const meta = await sharp(normalized.bytes).metadata();
  assert.equal(meta.hasAlpha, true);
});

test('DG-NORM-03 compresses high-entropy reference within configured byte limit and fails closed when impossible', async () => {
  const noisy = await sharp(createNoisyRgbBuffer(512, 384), {
    raw: { width: 512, height: 384, channels: 3 },
  })
    .png()
    .toBuffer();
  assert.ok(noisy.length > 200_000, 'Expected high-entropy PNG larger than tight budget');

  const normalized = await processor.normalizeReference({
    bytes: noisy,
    limits: {
      maxReferenceBytes: 80_000,
      maxReferenceDimension: 512,
    },
  });

  assert.ok(normalized.sizeBytes <= 80_000);
  assert.ok(normalized.width <= 512 && normalized.height <= 512);
  // Preserve 4:3 aspect ratio within rounding tolerance.
  assert.ok(Math.abs(normalized.width / normalized.height - 512 / 384) < 0.03);

  await assert.rejects(
    processor.normalizeReference({
      bytes: noisy,
      limits: {
        maxReferenceBytes: 200,
        maxReferenceDimension: 512,
      },
    }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_REFERENCE_LIMIT_EXCEEDED',
  );
});

test('DG-NORM-04 builds AI preparation AvailableReference handoff without fabricating semantic roles', async () => {
  const png = await sharp({
    create: { width: 128, height: 128, channels: 3, background: { r: 230, g: 225, b: 220 } },
  })
    .png()
    .toBuffer();
  const normalized = await processor.normalizeReference({
    bytes: png,
    limits: {
      maxReferenceBytes: DEFAULT_MAX_REFERENCE_BYTES,
      maxReferenceDimension: DEFAULT_MAX_REFERENCE_DIMENSION,
    },
  });

  const handoff = buildAvailableReferenceHandoff('drv_ref_01', normalized, {
    mediaId: 'media_01',
    sha256: normalized.sha256,
    roles: ['UNCLASSIFIED'],
    identityMatch: 'UNKNOWN',
    quality: 'USABLE',
    evidence: [],
  });
  assert.equal(handoff.derivativeAssetId, 'drv_ref_01');
  assert.equal(handoff.derivativeSha256, normalized.sha256);
  assert.equal(handoff.sizeBytes, normalized.sizeBytes);
  assert.deepEqual(handoff.metadata.roles, ['UNCLASSIFIED']);
  assert.equal(handoff.metadata.identityMatch, 'UNKNOWN');

  assert.throws(
    () =>
      buildAvailableReferenceHandoff('drv_ref_01', normalized, {
        mediaId: 'media_01',
        sha256: '0'.repeat(64),
        roles: ['UNCLASSIFIED'],
        identityMatch: 'UNKNOWN',
        quality: 'USABLE',
        evidence: [],
      }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_HANDOFF_DIGEST_MISMATCH',
  );
});
