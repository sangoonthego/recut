import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { CloudinaryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/cloudinary-media-blob-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { ProductMediaService, type MediaBlobStore, type ProductMediaStore, type ProductMediaTransaction, type StoredBlob } from '../../server/src/modules/product-media';
import { ProductMediaError } from '../../server/src/modules/product-media/domain/errors';
import type { ProductMediaRole, Money } from '../../server/src/modules/product-media/domain/model';
import type { PendingAssetRecord } from '../../server/src/modules/product-media/application/ports/product-media-store';

// BE-PRODUCT-MEDIA-01 PostgreSQL cases PMD-DB-001 .. PMD-DB-006 against an owned PostgreSQL 18 + pgvector container.
// It never reads shared or Neon configuration.

const OWNER_A = '00000000-0000-4000-8000-0000000000aa';
const OWNER_B = '00000000-0000-4000-8000-0000000000bb';
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;

/** Delegates to the real PostgreSQL store and can inject a failure before the work or after it (rollback path). */
class FaultyStore implements ProductMediaStore {
  mode: 'none' | 'before' | 'after-work' = 'none';
  constructor(private readonly inner: PostgresProductMediaStore) {}
  findOwnedProduct(owner: string, projectId: string) { return this.inner.findOwnedProduct(owner, projectId); }
  findOwnedMedia(owner: string, mediaId: string) { return this.inner.findOwnedMedia(owner, mediaId); }
  findOwnedMediaByAsset(owner: string, assetId: string) { return this.inner.findOwnedMediaByAsset(owner, assetId); }
  listMedia(productId: string) { return this.inner.listMedia(productId); }
  findMediaByIdempotencyKey(productId: string, key: string) { return this.inner.findMediaByIdempotencyKey(productId, key); }
  insertPendingAsset(asset: PendingAssetRecord) { return this.inner.insertPendingAsset(asset); }
  markAssetFailed(assetId: string) { return this.inner.markAssetFailed(assetId); }
  deleteUnreferencedAsset(assetId: string) { return this.inner.deleteUnreferencedAsset(assetId); }
  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    if (this.mode === 'before') return Promise.reject(new Error('injected failure before work'));
    if (this.mode === 'after-work') {
      return this.inner.transaction(async (tx) => {
        await work(tx);
        throw new Error('injected failure after work');
      });
    }
    return this.inner.transaction(work);
  }
}

class FaultyBlobStore implements MediaBlobStore {
  failPut = false;
  failDelete = false;
  readonly inner = new MemoryMediaBlobStore();
  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    if (this.failPut) throw new Error('injected blob put failure');
    return this.inner.put(key, bytes, mediaType);
  }
  get(key: string) { return this.inner.get(key); }
  async delete(key: string): Promise<void> {
    if (this.failDelete) throw new Error('injected blob delete failure');
    return this.inner.delete(key);
  }
}

async function seedProject(owner: string): Promise<{ projectId: string; productId: string }> {
  const projectId = randomUUID();
  const productId = randomUUID();
  const now = new Date('2026-11-06T00:00:00.000Z');
  await database.pool.query('insert into projects (id, owner_user_id, idempotency_key, title, created_at, updated_at) values ($1,$2,$3,$4,$5,$5)',
    [projectId, owner, 'key-' + projectId, 'Product media fixture', now]);
  await database.pool.query('insert into products (id, project_id, created_at, updated_at) values ($1,$2,$3,$3)', [productId, projectId, now]);
  return { projectId, productId };
}

function build(faulty = new FaultyStore(new PostgresProductMediaStore(database.db))) {
  const blobs = new FaultyBlobStore();
  let tick = 0;
  const service = new ProductMediaService(faulty, blobs, new SharpImageInspector(), {
    now: () => new Date(Date.UTC(2026, 10, 6, 0, 0, 0, tick++)),
    logger: { warn: () => undefined },
  });
  return { service, faulty, blobs };
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  const result = await database.pool.query(sql, params);
  return Number(result.rows[0]?.count ?? 0);
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof ProductMediaError && error.code === code, 'expected ' + code);
}

async function pngBytes(width: number, height: number, red: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: red, g: 40, b: 90 } } }).png().toBuffer();
}

before(async () => {
  process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_product_media_test').withUsername('recut_test').withPassword('product-media-owned-test').start();
  database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 10, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
  await migrateDatabase(database);
  const foundation = new PostgresFoundationRepository(database.db);
  await foundation.createUser({ id: OWNER_A, email: 'product-media-a@recut.test' });
  await foundation.createUser({ id: OWNER_B, email: 'product-media-b@recut.test' });
});

after(async () => {
  await database?.close();
  await container?.stop();
});

describe('PMD-DB-001 migration 0006 and constraints', () => {
  it('adds the price columns, idempotency column and hero index with the expected checks', async () => {
    assert.equal(await count(`select count(*) from information_schema.columns where table_name='products' and column_name in ('price_amount','price_currency')`), 2);
    const column = await database.pool.query(`select data_type from information_schema.columns where table_name='products' and column_name='price_amount'`);
    assert.equal(column.rows[0].data_type, 'bigint');
    assert.equal(await count(`select count(*) from information_schema.columns where table_name='product_media' and column_name='idempotency_key'`), 1);
    const hero = await database.pool.query(`select indexdef from pg_indexes where indexname='product_media_one_hero_per_product_idx'`);
    assert.match(hero.rows[0].indexdef, /UNIQUE INDEX.*\(product_id\).*WHERE .*hero/);
    assert.equal(await count(`select count(*) from pg_constraint where conname='product_media_product_idempotency_unique'`), 1);
    assert.equal(await count(`select count(*) from drizzle.__drizzle_migrations`), 12);
  });

  it('rejects negative amounts, lowercase currency, half-set prices and malformed idempotency keys at the database', async () => {
    const { projectId, productId } = await seedProject(OWNER_A);
    const violations = [
      `update products set price_amount = -1, price_currency = 'VND' where id = '${productId}'`,
      `update products set price_amount = 10, price_currency = 'vnd' where id = '${productId}'`,
      `update products set price_amount = 10, price_currency = null where id = '${productId}'`,
      `update products set price_amount = 1000000000001, price_currency = 'VND' where id = '${productId}'`,
    ];
    for (const sql of violations) await assert.rejects(database.pool.query(sql), (error: { code?: string }) => error.code === '23514', sql);

    const assetId = randomUUID();
    await database.pool.query(`insert into assets (id, project_id, asset_type, storage_provider, storage_key, mime_type, size_bytes, status, created_at) values ($1,$2,'image','other','bad-key-probe','image/png',1,'ready',now())`,
      [assetId, projectId]);
    await assert.rejects(database.pool.query(`insert into product_media (id, product_id, asset_id, role, sort_order, idempotency_key, created_at) values ($1,$2,$3,'gallery',0,'bad key!',now())`,
      [randomUUID(), productId, assetId]), (error: { code?: string }) => error.code === '23514');
  });

  it('round-trips a price through the store with integer amount and currency', async () => {
    const { service } = build();
    const { projectId } = await seedProject(OWNER_A);
    const saved = await service.putCommercial(OWNER_A, projectId, { price: { amount: 279500, currency: 'USD' } as Money });
    assert.deepEqual(saved.price, { amount: 279500, currency: 'USD' });
    const read = await service.getCommercial(OWNER_A, projectId);
    assert.deepEqual(read.price, { amount: 279500, currency: 'USD' });
    const cleared = await service.putCommercial(OWNER_A, projectId, {});
    assert.equal(cleared.price, undefined);
  });
});

describe('PMD-DB-002 hero under concurrency', () => {
  it('leaves exactly one hero after parallel uploads and parallel role changes', async () => {
    const { service } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const images = await Promise.all(Array.from({ length: 6 }, (_, index) => pngBytes(3 + index, 3, 20 + index * 30)));
    const uploads = await Promise.all(images.map((bytes, index) =>
      service.upload(OWNER_A, projectId, { idempotencyKey: 'hero-race-' + index, bytes })));
    assert.equal(uploads.length, 6);
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}' and role='hero'`), 1);

    const ids = uploads.map(item => item.media.id);
    await Promise.all(ids.map(id => service.setRole(OWNER_A, id, 'hero').catch(() => undefined)));
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}' and role='hero'`), 1);
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}'`), 6);
  });

  it('rejects a second hero row at the database even when written directly', async () => {
    const { projectId, productId } = await seedProject(OWNER_A);
    const { service } = build();
    const bytes = await pngBytes(4, 4, 90);
    const first = await service.upload(OWNER_A, projectId, { idempotencyKey: 'direct-hero-1', bytes, role: 'hero' as ProductMediaRole });
    assert.equal(first.media.role, 'hero');
    const assetId = randomUUID();
    await database.pool.query(`insert into assets (id, project_id, asset_type, storage_provider, storage_key, mime_type, size_bytes, status, created_at) values ($1,$2,'image','other','direct-key','image/png',1,'ready',now())`,
      [assetId, projectId]);
    await assert.rejects(database.pool.query(`insert into product_media (id, product_id, asset_id, role, sort_order, created_at) values ($1,$2,$3,'hero',1,now())`,
      [randomUUID(), productId, assetId]), (error: { code?: string }) => error.code === '23505');
  });
});

describe('PMD-DB-003 idempotency race', () => {
  it('stores one media row when the same key and bytes arrive in parallel', async () => {
    const { service } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const bytes = await pngBytes(7, 5, 200);
    const results = await Promise.all(Array.from({ length: 6 }, () => service.upload(OWNER_A, projectId, { idempotencyKey: 'race-same', bytes })));
    assert.equal(new Set(results.map(item => item.media.id)).size, 1);
    assert.equal(results.filter(item => !item.replayed).length, 1);
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}'`), 1);
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}' and status='pending'`), 0);
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}' and status='ready'`), 1);
  });

  it('accepts one resource when the same key arrives with different bytes in parallel', async () => {
    const { service } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const [first, second] = await Promise.allSettled([
      service.upload(OWNER_A, projectId, { idempotencyKey: 'race-diff', bytes: await pngBytes(8, 8, 10) }),
      service.upload(OWNER_A, projectId, { idempotencyKey: 'race-diff', bytes: await pngBytes(9, 9, 240) }),
    ]);
    const fulfilled = [first, second].filter(item => item.status === 'fulfilled');
    const rejected = [first, second].filter(item => item.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal((rejected[0] as PromiseRejectedResult).reason.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}'`), 1);
  });
});

describe('PMD-DB-004 limit race', () => {
  it('persists exactly ten images from twelve parallel uploads', async () => {
    const { service, blobs } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const images = await Promise.all(Array.from({ length: 12 }, (_, index) => pngBytes(10 + index, 4, 30 + index * 10)));
    const results = await Promise.allSettled(images.map((bytes, index) =>
      service.upload(OWNER_A, projectId, { idempotencyKey: 'limit-race-' + index, bytes })));
    const succeeded = results.filter(item => item.status === 'fulfilled').length;
    const limited = results.filter(item => item.status === 'rejected'
      && (item.reason as ProductMediaError).code === 'MEDIA_LIMIT_REACHED').length;
    assert.equal(succeeded, 10);
    assert.equal(limited, 2);
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}'`), 10);
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}' and status='pending'`), 0);
    assert.equal(blobs.inner.count(), 10, 'rejected attempts leave no blob behind');
  });
});

describe('PMD-DB-005 upload compensation', () => {
  it('leaves no asset row when blob storage fails before the transaction', async () => {
    const { service, blobs } = build();
    const { projectId } = await seedProject(OWNER_A);
    blobs.failPut = true;
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'blob-put-fails', bytes: await pngBytes(4, 4, 60) }),
      'STORAGE_UNAVAILABLE');
    blobs.failPut = false;
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}'`), 0);
  });

  it('rolls back a failed transaction and removes the pending asset and blob', async () => {
    const { service, faulty, blobs } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    faulty.mode = 'after-work';
    await assert.rejects(service.upload(OWNER_A, projectId, { idempotencyKey: 'tx-after-work', bytes: await pngBytes(5, 5, 70) }),
      /injected failure after work/);
    faulty.mode = 'none';
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}'`), 0, 'rolled back media row');
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}'`), 0, 'pending asset removed');
    assert.equal(blobs.inner.count(), 0, 'blob removed after failed commit');
  });
});

describe('PMD-DB-006 delete ordering', () => {
  it('keeps both the row and the blob when the delete transaction fails', async () => {
    const { service, faulty, blobs } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'delete-tx-fails', bytes: await pngBytes(6, 6, 110) });
    faulty.mode = 'after-work';
    await assert.rejects(service.delete(OWNER_A, upload.media.id), /injected failure after work/);
    faulty.mode = 'none';
    assert.equal(await count(`select count(*) from product_media where id='${upload.media.id}'`), 1);
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}' and status='ready'`), 1);
    assert.equal(blobs.inner.count(), 1, 'blob kept while the row still references it');
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}' and role='hero'`), 1);
  });

  it('commits the row removal before the blob, so a blob failure never leaves a dangling row', async () => {
    const { service, blobs } = build();
    const { projectId, productId } = await seedProject(OWNER_A);
    const hero = await service.upload(OWNER_A, projectId, { idempotencyKey: 'delete-blob-fails-hero', bytes: await pngBytes(3, 9, 150) });
    const gallery = await service.upload(OWNER_A, projectId, { idempotencyKey: 'delete-blob-fails-gallery', bytes: await pngBytes(9, 3, 180) });
    const heroKey = (await database.pool.query(
      'select a.storage_key from assets a join product_media m on m.asset_id = a.id where m.id = $1', [hero.media.id])).rows[0].storage_key as string;
    blobs.failDelete = true;
    await service.delete(OWNER_A, hero.media.id);
    blobs.failDelete = false;
    assert.equal(await count(`select count(*) from product_media where id='${hero.media.id}'`), 0, 'committed row removal');
    assert.equal(await count(`select count(*) from assets where storage_key='${heroKey}' and status='deleted'`), 1,
      'BE-PRODUCT-MEDIA-03: the asset row stays as the durable retry marker until the blob is deleted');
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}' and status <> 'deleted' and id not in (select asset_id from product_media)`), 0,
      'no unreferenced asset row remains other than the deleted marker');
    assert.equal(blobs.inner.has(heroKey), true, 'the failed blob is an orphan, not a dangling row');
    assert.equal(blobs.inner.count(), 2, 'orphan hero blob plus the gallery blob that is still referenced');
    assert.equal(await count(`select count(*) from product_media where product_id='${productId}' and role='hero'`), 0,
      'deleting the hero does not promote a new hero');
    assert.equal((await service.getContent(OWNER_A, gallery.media.id)).media.role, 'gallery');
  });
});

describe('PMC-AD-008 Cloudinary PostgreSQL asset persistence', () => {
  it('persists storage_provider="other", publicId key and metadata {provider:"cloudinary", publicId, version} and removes both on delete', async () => {
    const store = new PostgresProductMediaStore(database.db);
    const uploadedBlobs = new Map<string, { bytes: Buffer; format: string; version: number }>();
    const destroyedPublicIds: string[] = [];
    const cloudinaryBlobs = new CloudinaryMediaBlobStore({
      cloudName: 'recut-db-test',
      apiKey: 'key-db-test',
      apiSecret: 'secret-db-test',
      environment: 'test',
      client: {
        uploadStream: async (options, bytes) => {
          uploadedBlobs.set(options.public_id, { bytes: Buffer.from(bytes), format: 'png', version: 1731040000 });
          return { public_id: options.public_id, bytes: bytes.byteLength, format: 'png', version: 1731040000 };
        },
        privateDownloadUrl: (publicId, format) => `https://api.cloudinary.test/v1_1/recut-db-test/image/download?public_id=${encodeURIComponent(publicId)}&format=${format}`,
        destroy: async (publicId) => {
          destroyedPublicIds.push(publicId);
          uploadedBlobs.delete(publicId);
          return { result: 'ok' };
        },
      },
      fetchBytes: async (url) => {
        const parsed = new URL(url);
        const publicId = parsed.searchParams.get('public_id') ?? '';
        const found = uploadedBlobs.get(publicId);
        return found ? { status: 200, bytes: found.bytes } : { status: 404, bytes: Buffer.alloc(0) };
      },
    });
    const service = new ProductMediaService(store, cloudinaryBlobs, new SharpImageInspector(), {
      now: () => new Date('2026-11-08T00:00:00.000Z'),
      logger: { warn: () => undefined },
      blobProvider: 'cloudinary',
      storageEnvironment: 'test',
    });

    const { projectId } = await seedProject(OWNER_A);
    const bytes = await pngBytes(6, 4, 200);
    const upload = await service.upload(OWNER_A, projectId, {
      idempotencyKey: 'cloudinary-db-persist',
      bytes,
      originalFilename: 'serum-bottle.png',
    });

    const expectedPublicId = `recut/test/${projectId}/${upload.media.id}`;
    const assetResult = await database.pool.query(
      'select a.storage_provider, a.storage_key, a.status, a.metadata from assets a join product_media m on m.asset_id = a.id where m.id = $1',
      [upload.media.id],
    );
    assert.equal(assetResult.rowCount, 1);
    const assetRow = assetResult.rows[0] as {
      storage_provider: string;
      storage_key: string;
      status: string;
      metadata: Record<string, unknown>;
    };
    assert.equal(assetRow.storage_provider, 'other');
    assert.equal(assetRow.storage_key, expectedPublicId);
    assert.equal(assetRow.status, 'ready');
    assert.deepEqual(assetRow.metadata, {
      provider: 'cloudinary',
      publicId: expectedPublicId,
      version: 1731040000,
    });

    const content = await service.getContent(OWNER_A, upload.media.id);
    assert.equal(Buffer.compare(content.bytes, bytes), 0);

    await service.delete(OWNER_A, upload.media.id);
    assert.equal(await count(`select count(*) from product_media where id='${upload.media.id}'`), 0);
    assert.equal(await count(`select count(*) from assets where storage_key='${expectedPublicId}'`), 0);
    assert.deepEqual(destroyedPublicIds, [expectedPublicId]);
  });
});
