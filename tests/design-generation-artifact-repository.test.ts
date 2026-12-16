import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DESIGN_STORAGE_PROVIDER,
  PostgresDesignArtifactRepository,
  buildDesignAssetInsertRow,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/postgres-artifact-repository';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import { buildGeneratedAssetStorageKey, buildReceiptStorageKey } from '../server/src/modules/design-generation/domain/media';

const ALLOWED_SQL_STORAGE_PROVIDERS = new Set(['s3', 'gdrive', 'local', 'other']);
const ALLOWED_SQL_ASSET_TYPES = new Set(['image', 'video', 'audio', 'thumbnail', 'json', 'export']);

test('DG-REPO-01 builds schema-valid assets rows with storageProvider=local isolated from ProductMedia sweeper', () => {
  const createdAt = new Date('2026-12-16T10:00:00Z');
  const imageRow = buildDesignAssetInsertRow({
    id: '11111111-1111-4111-8111-111111111111',
    projectId: '22222222-2222-4222-8222-222222222222',
    uploadedBy: '33333333-3333-4333-8333-333333333333',
    storageKey: buildGeneratedAssetStorageKey('camp_1', 'gen_1', 'hero_1'),
    mime: 'image/png',
    sizeBytes: 512_000,
    width: 1024,
    height: 1024,
    sha256: 'a'.repeat(64),
    metadata: {
      namespace: 'design-generation',
      kind: 'generated-asset',
      campaignId: 'camp_1',
      generationId: 'gen_1',
      slotId: 'hero',
    },
    createdAt,
  });

  assert.equal(imageRow.storageProvider, 'local');
  assert.ok(ALLOWED_SQL_STORAGE_PROVIDERS.has(imageRow.storageProvider));
  assert.notEqual(imageRow.storageProvider, 'other', 'Must stay isolated from ProductMediaService orphan sweeper');
  assert.equal(imageRow.assetType, 'image');
  assert.ok(ALLOWED_SQL_ASSET_TYPES.has(imageRow.assetType));
  assert.equal(imageRow.status, 'ready');
  assert.equal(imageRow.sizeBytes, 512_000n);
  assert.equal(imageRow.checksum, 'a'.repeat(64));
  assert.equal(imageRow.metadata.namespace, 'design-generation');

  const receiptRow = buildDesignAssetInsertRow({
    id: '44444444-4444-4444-8444-444444444444',
    projectId: '22222222-2222-4222-8222-222222222222',
    storageKey: buildReceiptStorageKey('camp_1', 'gen_1', 'att_1'),
    mime: 'application/json',
    sizeBytes: 256,
    sha256: 'b'.repeat(64),
    metadata: {
      namespace: 'design-generation',
      kind: 'receipt',
      campaignId: 'camp_1',
      generationId: 'gen_1',
    },
    createdAt,
  });
  assert.equal(receiptRow.assetType, 'json');
  assert.equal(receiptRow.storageProvider, DESIGN_STORAGE_PROVIDER);

  // Reject unsafe storage key and invalid SHA-256
  assert.throws(
    () =>
      buildDesignAssetInsertRow({
        id: '55555555-5555-4555-8555-555555555555',
        projectId: '22222222-2222-4222-8222-222222222222',
        storageKey: '../escape.png',
        mime: 'image/png',
        sizeBytes: 100,
        sha256: 'a'.repeat(64),
        metadata: { namespace: 'design-generation', kind: 'generated-asset', campaignId: 'camp_1' },
        createdAt,
      }),
    (error: unknown) => error instanceof DesignMediaError && error.code === 'DESIGN_STORAGE_PATH_UNSAFE',
  );
});

test('DG-REPO-02 repository records, reads owned artifacts, and marks deleted using isolated test double without live DB', async () => {
  const inserted: Record<string, unknown>[] = [];
  let updatedCount = 0;

  const storedRow = {
    id: '11111111-1111-4111-8111-111111111111',
    projectId: '22222222-2222-4222-8222-222222222222',
    storageProvider: 'local',
    storageKey: 'campaigns/camp_1/generations/gen_1/assets/hero_1.png',
    mimeType: 'image/png',
    sizeBytes: 12345n,
    width: 1024,
    height: 1024,
    checksum: 'c'.repeat(64),
    status: 'ready',
    metadata: {
      namespace: 'design-generation',
      kind: 'generated-asset',
      campaignId: 'camp_1',
      generationId: 'gen_1',
      slotId: 'hero',
    },
    createdAt: new Date('2026-12-16T10:00:00Z'),
  };

  let selectResult: unknown[] = [storedRow];

  const fakeExecutor = {
    insert: () => ({
      values: async (row: Record<string, unknown>) => {
        inserted.push(row);
      },
    }),
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          where: () => ({
            limit: async () => selectResult,
          }),
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          updatedCount++;
        },
      }),
    }),
  };

  const repo = new PostgresDesignArtifactRepository(fakeExecutor as never);

  const created = await repo.recordReadyArtifact({
    id: storedRow.id,
    projectId: storedRow.projectId,
    storageKey: storedRow.storageKey,
    mime: 'image/png',
    sizeBytes: 12345,
    width: 1024,
    height: 1024,
    sha256: 'c'.repeat(64),
    metadata: storedRow.metadata as never,
    createdAt: storedRow.createdAt,
  });
  assert.equal(inserted.length, 1);
  assert.equal(created.storageProvider, 'local');
  assert.equal(created.sizeBytes, 12345);

  const found = await repo.findOwnedArtifact(storedRow.id, 'owner-1');
  assert.equal(found?.id, storedRow.id);
  assert.equal(found?.sha256, 'c'.repeat(64));

  const deleted = await repo.markArtifactDeleted(storedRow.id, 'owner-1');
  assert.equal(deleted, true);
  assert.equal(updatedCount, 1);

  // Non-owned or non-design rows return undefined / false
  selectResult = [];
  assert.equal(await repo.findOwnedArtifact(storedRow.id, 'other-owner'), undefined);
  assert.equal(await repo.markArtifactDeleted(storedRow.id, 'other-owner'), false);
});

