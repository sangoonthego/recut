import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import {
  ProductMediaService, type MediaBlobStore, type ProductMediaLogger, type ProductMediaStore, type ProductMediaTransaction,
  type StoredBlob,
} from '../../server/src/modules/product-media';
import { ProductMediaError } from '../../server/src/modules/product-media/domain/errors';
import type { PendingAssetRecord } from '../../server/src/modules/product-media/application/ports/product-media-store';

// BE-PRODUCT-MEDIA-03 PostgreSQL cases PMD-HD-001 .. PMD-HD-005 against an owned PostgreSQL 18 + pgvector container.
// It never reads shared or Neon configuration.

const OWNER_A = '00000000-0000-4000-8000-0000000000aa';
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;

/** Delegates to the real PostgreSQL store; can fail after the work ran so the transaction rolls back. */
class FaultyStore implements ProductMediaStore {
  mode: 'none' | 'after-work' = 'none';
  constructor(private readonly inner: PostgresProductMediaStore) {}
  findOwnedProduct(owner: string, projectId: string) { return this.inner.findOwnedProduct(owner, projectId); }
  hasOwnedProject(owner: string, projectId: string) { return this.inner.hasOwnedProject(owner, projectId); }
  findOwnedMedia(owner: string, mediaId: string) { return this.inner.findOwnedMedia(owner, mediaId); }
  findOwnedMediaByAsset(owner: string, assetId: string) { return this.inner.findOwnedMediaByAsset(owner, assetId); }
  listMedia(productId: string) { return this.inner.listMedia(productId); }
  findMediaByIdempotencyKey(productId: string, key: string) { return this.inner.findMediaByIdempotencyKey(productId, key); }
  insertPendingAsset(asset: PendingAssetRecord) { return this.inner.insertPendingAsset(asset); }
  markAssetFailed(assetId: string) { return this.inner.markAssetFailed(assetId); }
  deleteUnreferencedAsset(assetId: string) { return this.inner.deleteUnreferencedAsset(assetId); }
  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    if (this.mode === 'after-work') {
      return this.inner.transaction(async (tx) => {
        await work(tx);
        throw new Error('injected failure after work');
      });
    }
    return this.inner.transaction(work);
  }
}

class ControlledBlobStore implements MediaBlobStore {
  readonly inner = new MemoryMediaBlobStore();
  failDelete = false;
  putStoresThenThrows = false;
  deleteDelayMs = 0;
  readonly deleteCalls = new Map<string, number>();
  inFlight = 0;
  maxInFlight = 0;
  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    const stored = await this.inner.put(key, bytes, mediaType);
    if (this.putStoresThenThrows) throw new Error('Cloudinary upload failed: Request Timeout');
    return stored;
  }
  get(key: string) { return this.inner.get(key); }
  async delete(key: string): Promise<void> {
    this.deleteCalls.set(key, (this.deleteCalls.get(key) ?? 0) + 1);
    this.inFlight += 1;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (this.deleteDelayMs > 0) await new Promise(resolve => setTimeout(resolve, this.deleteDelayMs));
      if (this.failDelete) throw new Error('injected blob delete failure');
      await this.inner.delete(key);
    } finally {
      this.inFlight -= 1;
    }
  }
}

function captureLogger(): ProductMediaLogger & { events: string[] } {
  const events: string[] = [];
  return { events, warn: (event: string) => { events.push(event); } };
}

function build(blobs = new ControlledBlobStore(), faulty = new FaultyStore(new PostgresProductMediaStore(database.db))) {
  const logger = captureLogger();
  const service = new ProductMediaService(faulty, blobs, new SharpImageInspector(), {
    now: () => new Date(), logger, blobProvider: 'memory',
  });
  return { service, blobs, faulty, logger };
}

async function seedProject(owner: string): Promise<{ projectId: string; productId: string }> {
  const projectId = randomUUID();
  const productId = randomUUID();
  const now = new Date('2026-11-06T00:00:00.000Z');
  await database.pool.query('insert into projects (id, owner_user_id, idempotency_key, title, created_at, updated_at) values ($1,$2,$3,$4,$5,$5)',
    [projectId, owner, 'key-' + projectId, 'Product media sweeper fixture', now]);
  await database.pool.query('insert into products (id, project_id, created_at, updated_at) values ($1,$2,$3,$3)', [productId, projectId, now]);
  return { projectId, productId };
}

interface AssetFixture {
  status: string;
  createdAt: Date;
  assetType?: string;
  storageProvider?: string;
  metadata?: Record<string, unknown> | null;
  storageKey?: string;
}

async function insertAsset(projectId: string, fixture: AssetFixture): Promise<{ id: string; storageKey: string }> {
  const id = randomUUID();
  const storageKey = fixture.storageKey ?? `recut/test/${projectId}/${id}`;
  const metadata = fixture.metadata === undefined ? { provider: 'memory' } : fixture.metadata;
  await database.pool.query(
    `insert into assets (id, project_id, asset_type, storage_provider, storage_key, mime_type, size_bytes, status, metadata, created_at)
     values ($1,$2,$3,$4,$5,'image/png',1,$6,$7::jsonb,$8)`,
    [id, projectId, fixture.assetType ?? 'image', fixture.storageProvider ?? 'other', storageKey, fixture.status,
      metadata === null ? null : JSON.stringify(metadata), fixture.createdAt]);
  return { id, storageKey };
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const result = await database.pool.query(sql, params);
  return Number(result.rows[0]?.count ?? 0);
}

async function pngBytes(red: number): Promise<Buffer> {
  return sharp({ create: { width: 4, height: 4, channels: 3, background: { r: red, g: 40, b: 90 } } }).png().toBuffer();
}

function minutesAgo(minutes: number): Date {
  return new Date(Date.now() - minutes * 60_000);
}

before(async () => {
  process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_product_media_sweeper_test').withUsername('recut_test').withPassword('product-media-sweeper-owned-test').start();
  database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 10, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
  await migrateDatabase(database);
  const foundation = new PostgresFoundationRepository(database.db);
  await foundation.createUser({ id: OWNER_A, email: 'product-media-sweeper@recut.test' });
});

after(async () => {
  await database?.close();
  await container?.stop();
});

describe('PMD-HD-001 transactional delete', () => {
  it('removes the product_media row and marks the asset deleted in one commit, with no dangling reference', async () => {
    const { service, blobs, faulty } = build();
    const { projectId } = await seedProject(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'hd1-rollback', bytes: await pngBytes(30) });
    const assetId = (await database.pool.query('select asset_id from product_media where id = $1', [upload.media.id])).rows[0].asset_id as string;

    faulty.mode = 'after-work';
    await assert.rejects(service.delete(OWNER_A, upload.media.id), /injected failure after work/);
    faulty.mode = 'none';
    assert.equal(await count('select count(*) from product_media where id = $1', [upload.media.id]), 1, 'rollback keeps the media row');
    assert.equal((await database.pool.query('select status from assets where id = $1', [assetId])).rows[0].status, 'ready',
      'rollback does not half-mark the asset');

    blobs.failDelete = true;
    await service.delete(OWNER_A, upload.media.id);
    assert.equal(await count('select count(*) from product_media where id = $1', [upload.media.id]), 0);
    const marker = await database.pool.query('select status, storage_key from assets where id = $1', [assetId]);
    assert.equal(marker.rows[0].status, 'deleted');
    assert.equal(await count('select count(*) from product_media where asset_id = $1', [assetId]), 0, 'no dangling reference');
    assert.equal(blobs.inner.has(marker.rows[0].storage_key), true, 'the blob is still there for the retry');

    blobs.failDelete = false;
    const result = await service.sweepOrphanedBlobs({ now: new Date() });
    assert.equal(result.purged, 1);
    assert.equal(await count('select count(*) from assets where id = $1', [assetId]), 0);
    assert.equal(blobs.inner.has(marker.rows[0].storage_key), false);
  });

  it('keeps the happy-path end state: no media row, no asset row, no blob', async () => {
    const { service, blobs } = build();
    const { projectId } = await seedProject(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'hd1-happy', bytes: await pngBytes(31) });
    await service.delete(OWNER_A, upload.media.id);
    assert.equal(await count('select count(*) from assets where project_id = $1', [projectId]), 0);
    assert.equal(await count('select count(*) from product_media pm join products p on p.id = pm.product_id where p.project_id = $1', [projectId]), 0);
    assert.equal(blobs.inner.count(), 0);
  });
});

describe('PMD-HD-002 concurrent sweepers', () => {
  it('never process the same row twice and genuinely run in parallel (FOR UPDATE SKIP LOCKED)', async () => {
    const blobs = new ControlledBlobStore();
    blobs.deleteDelayMs = 60;
    const first = build(blobs).service;
    const second = build(blobs).service;
    const { projectId } = await seedProject(OWNER_A);
    const rows = [];
    for (let index = 0; index < 8; index++) {
      const row = await insertAsset(projectId, { status: index % 2 === 0 ? 'deleted' : 'failed', createdAt: minutesAgo(30 + index) });
      await blobs.inner.put(row.storageKey, Buffer.from('x'), 'image/png');
      rows.push(row);
    }
    const [one, two] = await Promise.all([
      first.sweepOrphanedBlobs({ now: new Date() }),
      second.sweepOrphanedBlobs({ now: new Date() }),
    ]);
    assert.equal(one.purged + two.purged, 8, 'every row purged');
    assert.ok(one.purged > 0 && two.purged > 0, 'both sweepers did work');
    for (const row of rows) {
      assert.equal(blobs.deleteCalls.get(row.storageKey), 1, 'each blob deleted exactly once');
    }
    assert.ok(blobs.maxInFlight >= 2, 'rows locked by one sweeper are skipped, not awaited, by the other');
    assert.equal(await count('select count(*) from assets where project_id = $1', [projectId]), 0);
  });
});

describe('PMD-HD-003 sweeper scope', () => {
  it('never touches ready rows, referenced rows, fresh pending rows or assets that are not this module’s product images', async () => {
    const { service, blobs } = build();
    const first = await seedProject(OWNER_A);
    const second = await seedProject(OWNER_A);
    const readyA = await service.upload(OWNER_A, first.projectId, { idempotencyKey: 'hd3-ready-a', bytes: await pngBytes(40) });
    const readyB = await service.upload(OWNER_A, second.projectId, { idempotencyKey: 'hd3-ready-b', bytes: await pngBytes(41) });

    const untouched = [
      await insertAsset(second.projectId, { status: 'ready', createdAt: minutesAgo(900) }),
      await insertAsset(second.projectId, { status: 'pending', createdAt: minutesAgo(5) }),
      await insertAsset(first.projectId, { status: 'deleted', createdAt: minutesAgo(90), assetType: 'json' }),
      await insertAsset(first.projectId, { status: 'deleted', createdAt: minutesAgo(90), storageProvider: 's3' }),
      await insertAsset(first.projectId, { status: 'deleted', createdAt: minutesAgo(90), metadata: { provider: 'cloudinary' } }),
      await insertAsset(first.projectId, { status: 'deleted', createdAt: minutesAgo(90), metadata: null }),
    ];
    // A deleted-status asset that is still referenced by product_media must not be swept.
    const referenced = await insertAsset(first.projectId, { status: 'deleted', createdAt: minutesAgo(90) });
    await database.pool.query(`insert into product_media (id, product_id, asset_id, role, sort_order, created_at) values ($1,$2,$3,'extra_upload',5,now())`,
      [randomUUID(), first.productId, referenced.id]);
    for (const row of [...untouched, referenced]) await blobs.inner.put(row.storageKey, Buffer.from('x'), 'image/png');

    const eligible = [
      await insertAsset(second.projectId, { status: 'pending', createdAt: minutesAgo(20) }),
      await insertAsset(second.projectId, { status: 'failed', createdAt: minutesAgo(20) }),
    ];

    const result = await service.sweepOrphanedBlobs({ now: new Date() });
    assert.equal(result.purged, eligible.length);
    for (const row of [...untouched, referenced]) {
      assert.equal(await count('select count(*) from assets where id = $1', [row.id]), 1, 'kept ' + row.id);
      assert.equal(blobs.deleteCalls.has(row.storageKey), false, 'no blob delete for ' + row.id);
    }
    for (const media of [readyA, readyB]) {
      const asset = await database.pool.query(
        'select a.status from assets a join product_media m on m.asset_id = a.id where m.id = $1', [media.media.id]);
      assert.equal(asset.rows[0].status, 'ready');
    }
    for (const row of eligible) assert.equal(await count('select count(*) from assets where id = $1', [row.id]), 0);
  });
});

describe('PMD-HD-004 end-to-end upload failure', () => {
  it('leaves a failed row when the timed-out upload cannot be cleaned up, and the sweeper clears row and blob', async () => {
    const { service, blobs } = build();
    const { projectId } = await seedProject(OWNER_A);
    blobs.putStoresThenThrows = true;
    blobs.failDelete = true;
    await assert.rejects(service.upload(OWNER_A, projectId, { idempotencyKey: 'hd4-timeout', bytes: await pngBytes(50) }),
      (error: unknown) => error instanceof ProductMediaError && error.code === 'STORAGE_UNAVAILABLE');
    const failed = await database.pool.query(`select id, status, storage_key from assets where project_id = $1`, [projectId]);
    assert.deepEqual(failed.rows.map(row => row.status), ['failed']);
    assert.equal(blobs.inner.has(failed.rows[0].storage_key), true);

    blobs.putStoresThenThrows = false;
    blobs.failDelete = false;
    const result = await service.sweepOrphanedBlobs({ now: new Date() });
    assert.equal(result.purged, 1);
    assert.equal(await count('select count(*) from assets where project_id = $1', [projectId]), 0);
    assert.equal(blobs.inner.count(), 0);
  });

  it('removes the row immediately when the best-effort delete succeeds', async () => {
    const { service, blobs } = build();
    const { projectId } = await seedProject(OWNER_A);
    blobs.putStoresThenThrows = true;
    await assert.rejects(service.upload(OWNER_A, projectId, { idempotencyKey: 'hd4-clean', bytes: await pngBytes(51) }), /./);
    assert.equal(await count('select count(*) from assets where project_id = $1', [projectId]), 0);
    assert.equal(blobs.inner.count(), 0);
  });

  it('records purge attempts in assets.metadata and gives up after ten failures while keeping the row', async () => {
    const { service, blobs, logger } = build();
    const { projectId } = await seedProject(OWNER_A);
    const row = await insertAsset(projectId, { status: 'deleted', createdAt: minutesAgo(60) });
    blobs.failDelete = true;
    for (let attempt = 1; attempt <= 11; attempt++) await service.sweepOrphanedBlobs({ now: new Date() });
    const stored = await database.pool.query('select status, metadata from assets where id = $1', [row.id]);
    assert.equal(stored.rows[0].status, 'deleted');
    assert.equal(stored.rows[0].metadata.provider, 'memory', 'existing metadata is preserved');
    assert.equal(stored.rows[0].metadata.purge.attempts, 10);
    assert.ok(Number.isFinite(Date.parse(stored.rows[0].metadata.purge.lastAttemptAt)));
    assert.equal(logger.events.filter(event => event === 'media_blob_purge_gave_up').length, 1);
    assert.equal(blobs.deleteCalls.get(row.storageKey), 10, 'the 11th sweep did not retry');
  });
});

describe('PMD-HD-005 residue is invisible to product reads and limits', () => {
  it('ignores deleted, failed and pending asset rows for generation images, listings and the ten-image limit', async () => {
    const { service, blobs } = build();
    const { projectId } = await seedProject(OWNER_A);
    await insertAsset(projectId, { status: 'deleted', createdAt: minutesAgo(90) });
    await insertAsset(projectId, { status: 'failed', createdAt: minutesAgo(90) });
    await insertAsset(projectId, { status: 'pending', createdAt: minutesAgo(1) });

    assert.deepEqual(await service.listGenerationImages(OWNER_A, projectId), []);
    assert.deepEqual(await service.listMedia(OWNER_A, projectId), []);

    const uploads = [];
    for (let index = 0; index < 10; index++) {
      uploads.push(await service.upload(OWNER_A, projectId, { idempotencyKey: 'hd5-' + index, bytes: await pngBytes(60 + index) }));
    }
    await assert.rejects(service.upload(OWNER_A, projectId, { idempotencyKey: 'hd5-extra', bytes: await pngBytes(99) }),
      (error: unknown) => error instanceof ProductMediaError && error.code === 'MEDIA_LIMIT_REACHED');
    const images = await service.listGenerationImages(OWNER_A, projectId);
    assert.equal(images.length, 10);
    assert.equal(blobs.inner.count(), 10);
    assert.equal((await service.listMedia(OWNER_A, projectId)).length, 10);
  });
});
