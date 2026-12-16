import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { writeImmutableAtomicFile } from '../server/src/modules/design-generation/adapters/outbound/storage/atomic-write';
import { openLocalDesignArtifactStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-artifact-store';
import { parseDesignStorageKey } from '../server/src/modules/design-generation/adapters/outbound/storage/safe-path';
import {
  REPOSITORY_ROOT,
  openVerifiedStorageRoot,
  parseDesignStorageEnv,
} from '../server/src/modules/design-generation/adapters/outbound/storage/storage-root';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import {
  DEFAULT_MAX_OUTPUT_BYTES,
  sha256Hex,
} from '../server/src/modules/design-generation/domain/media';

async function withExternalTempDir(fn: (dir: string) => Promise<void>): Promise<void> {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s73-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function syntheticPng(width = 1024, height = 1024): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 240, g: 235, b: 225 } },
  })
    .png()
    .toBuffer();
}

test('DG-STR-01 validates storage root: accepts external root, rejects repo-internal, public, .recut-data, and relative roots', async () => {
  await withExternalTempDir(async dir => {
    const verified = await openVerifiedStorageRoot(dir);
    assert.equal(verified.path, dir);

    const envCfg = parseDesignStorageEnv({
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: dir,
    });
    assert.deepEqual(envCfg, { mode: 'local', root: dir });

    // Reject repo root, repo subdirectory, and public/
    for (const forbidden of [REPOSITORY_ROOT, join(REPOSITORY_ROOT, 'server'), join(REPOSITORY_ROOT, 'public')]) {
      await assert.rejects(
        openVerifiedStorageRoot(forbidden),
        (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_ROOT_UNSAFE',
      );
    }

    // Reject .recut-data even outside repo
    const forbiddenExternal = join(dir, '.recut-data');
    await mkdir(forbiddenExternal);
    await assert.rejects(
      openVerifiedStorageRoot(forbiddenExternal),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_ROOT_UNSAFE',
    );

    // Reject relative or invalid env config
    assert.throws(
      () => parseDesignStorageEnv({ RECUT_DESIGN_STORAGE: 'local', RECUT_DESIGN_STORAGE_ROOT: './relative' }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_ROOT_UNSAFE',
    );
    assert.throws(
      () => parseDesignStorageEnv({ RECUT_DESIGN_STORAGE: 's3', RECUT_DESIGN_STORAGE_ROOT: dir }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_CONFIG_INVALID',
    );
  });
});

test('DG-STR-02 rejects path traversal and unsafe storage keys', () => {
  const badKeys = [
    '../escape.png',
    'campaigns/../../etc/passwd',
    'campaigns/.recut-data/inputs/a.png',
    'campaigns/c1/inputs/a.exe',
    'campaigns/c1\\inputs\\a.png',
    '/absolute/path/a.png',
    'campaigns/c1/generations/g1/assets/a.jpg',
    'campaigns/c1/generations/g1/receipts/r1.txt',
  ];
  for (const bad of badKeys) {
    assert.throws(
      () => parseDesignStorageKey(bad),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_PATH_UNSAFE',
    );
  }
});

test('DG-STR-03 persists inputs, derivatives, verified PNGs, and receipts atomically with immutability, isolation, and readback across re-instantiation', async () => {
  await withExternalTempDir(async dir => {
    const store = await openLocalDesignArtifactStore({ root: dir });
    const png = await syntheticPng(1024, 1024);
    const pngSha = sha256Hex(png);

    const savedInput = await store.putInput({
      campaignId: 'camp_a',
      artifactId: 'in_1',
      bytes: png,
      mime: 'image/png',
      width: 1024,
      height: 1024,
    });
    assert.equal(savedInput.storageKey, 'campaigns/camp_a/inputs/in_1.png');
    assert.equal(savedInput.sha256, pngSha);

    const savedDerivative = await store.putDerivative({
      campaignId: 'camp_a',
      derivativeId: 'drv_1',
      bytes: png,
      mime: 'image/png',
      width: 1024,
      height: 1024,
      expectedSha256: pngSha,
    });
    assert.equal(savedDerivative.storageKey, 'campaigns/camp_a/derivatives/drv_1.png');

    const savedGenerated = await store.putGeneratedAsset({
      campaignId: 'camp_a',
      generationId: 'gen_1',
      artifactId: 'hero_v1',
      bytes: png,
      expectation: {
        expectedSha256: pngSha,
        expectedWidth: 1024,
        expectedHeight: 1024,
        maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
      },
    });
    assert.equal(savedGenerated.storageKey, 'campaigns/camp_a/generations/gen_1/assets/hero_v1.png');
    assert.equal(savedGenerated.sha256, pngSha);

    // Campaign/generation namespace isolation
    const savedOtherCampaign = await store.putGeneratedAsset({
      campaignId: 'camp_b',
      generationId: 'gen_1',
      artifactId: 'hero_v1',
      bytes: png,
      expectation: {
        expectedSha256: pngSha,
        expectedWidth: 1024,
        expectedHeight: 1024,
        maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
      },
    });
    assert.notEqual(savedOtherCampaign.storageKey, savedGenerated.storageKey);

    const savedReceipt = await store.putReceipt({
      campaignId: 'camp_a',
      generationId: 'gen_1',
      attemptId: 'att_1',
      receipt: { attemptId: 'att_1', state: 'SUCCEEDED' },
    });
    assert.equal(savedReceipt.storageKey, 'campaigns/camp_a/generations/gen_1/receipts/att_1.json');

    // Immutable artifact overwrite protection
    await assert.rejects(
      store.putGeneratedAsset({
        campaignId: 'camp_a',
        generationId: 'gen_1',
        artifactId: 'hero_v1',
        bytes: png,
        expectation: {
          expectedSha256: pngSha,
          expectedWidth: 1024,
          expectedHeight: 1024,
          maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES,
        },
      }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_EXISTS',
    );

    // Readback after fresh adapter re-instantiation (simulates backend restart)
    const reopened = await openLocalDesignArtifactStore({ root: dir });
    const readBack = await reopened.get(savedGenerated.storageKey, {
      expectedSha256: pngSha,
      expectedSizeBytes: png.length,
    });
    assert.deepEqual(readBack, png);

    const verified = await reopened.verify(savedGenerated.storageKey, { expectedSha256: pngSha });
    assert.equal(verified.sha256, pngSha);
    assert.equal(verified.sizeBytes, png.length);

    // Byte-length & digest mismatch detection on tampered disk file
    const diskPath = join(dir, 'campaigns', 'camp_a', 'generations', 'gen_1', 'assets', 'hero_v1.png');
    await writeFile(diskPath, Buffer.concat([png, Buffer.from([0x00])]));
    await assert.rejects(
      reopened.get(savedGenerated.storageKey, { expectedSha256: pngSha }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_INTEGRITY_FAILED',
    );
    await assert.rejects(
      reopened.get(savedGenerated.storageKey, { expectedSizeBytes: png.length }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_INTEGRITY_FAILED',
    );

    // Explicit deletion works and is idempotent
    await reopened.deleteArtifact(savedGenerated.storageKey);
    await reopened.deleteArtifact(savedGenerated.storageKey);
    await assert.rejects(
      reopened.get(savedGenerated.storageKey),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_ARTIFACT_NOT_FOUND',
    );
  });
});

test('DG-STR-04 cleans up staged temp file and publishes nothing when write fails partway through', async () => {
  await withExternalTempDir(async dir => {
    const targetDir = join(dir, 'partial');
    const finalPath = join(targetDir, 'hero.png');

    await assert.rejects(
      writeImmutableAtomicFile(finalPath, Buffer.from('incomplete-bytes'), {
        simulateWriteFailure: () => {
          throw new Error('simulated disk error');
        },
      }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_IO_FAILED',
    );

    const remaining = await readdir(targetDir);
    assert.deepEqual(remaining, [], 'Neither target nor temp staging file should remain after failed write');
  });
});

test('DG-STR-05 rejects symlink or NTFS junction inside storage root', async () => {
  await withExternalTempDir(async dir => {
    const storeRoot = join(dir, 'store');
    const outsideTarget = join(dir, 'outside');
    await mkdir(storeRoot);
    await mkdir(outsideTarget);
    const store = await openLocalDesignArtifactStore({ root: storeRoot });

    // Create campaigns/camp_link as a junction on Windows (requires no elevation) or dir symlink on POSIX.
    await mkdir(join(storeRoot, 'campaigns'));
    const linkPath = join(storeRoot, 'campaigns', 'camp_link');
    const linkType = process.platform === 'win32' ? 'junction' : 'dir';
    await symlink(outsideTarget, linkPath, linkType);

    const png = await syntheticPng(64, 64);
    await assert.rejects(
      store.putInput({
        campaignId: 'camp_link',
        artifactId: 'in_1',
        bytes: png,
        mime: 'image/png',
        width: 64,
        height: 64,
      }),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_PATH_UNSAFE',
    );

    // Also reject a junction/symlink as the storage root itself.
    const rootLink = join(dir, 'root_link');
    await symlink(storeRoot, rootLink, linkType);
    await assert.rejects(
      openVerifiedStorageRoot(rootLink),
      (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_ROOT_UNSAFE',
    );
  });
});

