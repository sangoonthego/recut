import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import type { RecutDatabase } from '../server/src/infrastructure/database/client';
import { composeProductMedia } from '../server/src/app/composition/product-media';
import { ProductMediaError } from '../server/src/modules/product-media/domain/errors';
import { sha256Hex } from '../server/src/modules/product-media/domain/image';
import { MAX_MEDIA_BYTES, type ProductMediaRole } from '../server/src/modules/product-media/domain/model';
import { ProductMediaService, type MediaBlobStore, type ProductMediaLogger, type StoredBlob } from '../server/src/modules/product-media';
import type {
  MediaAssetStatus, MediaRecord, NewMediaRow, PendingAssetRecord, ProductMediaStore, ProductMediaTransaction, ProductRecord,
} from '../server/src/modules/product-media/application/ports/product-media-store';
import { MemoryMediaBlobStore } from '../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';

// BE-PRODUCT-MEDIA-01 service-level cases. The HTTP route layer is intentionally not registered in this
// delivery (see the task file): HTTP-only cases PMS-TC-001 401/404 transport, PMS-TC-002, PMS-TC-008 headers,
// PMS-TC-011 are NOT_RUN. The store below is an in-process double of the port; PostgreSQL behavior is in
// tests/database/product-media.test.ts.

const OWNER_A = '00000000-0000-4000-8000-00000000000a';
const OWNER_B = '00000000-0000-4000-8000-00000000000b';

class MemoryStore implements ProductMediaStore {
  readonly owners = new Map<string, string>();
  readonly products = new Map<string, ProductRecord>();
  readonly media = new Map<string, MediaRecord>();
  readonly pending = new Map<string, PendingAssetRecord>();
  readonly ready = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  seed(owner: string): { projectId: string; productId: string } {
    const projectId = randomUUID();
    const productId = randomUUID();
    this.owners.set(projectId, owner);
    this.products.set(productId, { id: productId, projectId, price: undefined, updatedAt: new Date('2026-11-06T00:00:00.000Z') });
    return { projectId, productId };
  }

  async findOwnedProduct(owner: string, projectId: string): Promise<ProductRecord | undefined> {
    if (this.owners.get(projectId) !== owner) return undefined;
    return [...this.products.values()].find(product => product.projectId === projectId);
  }

  async hasOwnedProject(owner: string, projectId: string): Promise<boolean> {
    return this.owners.get(projectId) === owner;
  }

  async findOwnedMedia(owner: string, mediaId: string): Promise<MediaRecord | undefined> {
    const record = this.media.get(mediaId);
    return record && this.owners.get(record.projectId) === owner ? record : undefined;
  }

  async findOwnedMediaByAsset(owner: string, assetId: string): Promise<MediaRecord | undefined> {
    const record = [...this.media.values()].find(item => item.assetId === assetId);
    return record && this.owners.get(record.projectId) === owner ? record : undefined;
  }

  async listMedia(productId: string): Promise<MediaRecord[]> {
    return [...this.media.values()].filter(record => record.productId === productId)
      .sort((left, right) => left.sortOrder - right.sortOrder || left.createdAt.getTime() - right.createdAt.getTime());
  }

  async findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined> {
    return [...this.media.values()].find(record => record.productId === productId && record.idempotencyKey === idempotencyKey);
  }

  async insertPendingAsset(asset: PendingAssetRecord): Promise<void> {
    this.pending.set(asset.id, asset);
  }

  async markAssetFailed(assetId: string): Promise<boolean> {
    return this.pending.has(assetId) && !this.ready.has(assetId);
  }

  async deleteUnreferencedAsset(assetId: string): Promise<void> {
    if (!this.ready.has(assetId)) this.pending.delete(assetId);
  }

  transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    const run = this.queue.then(() => work(this));
    this.queue = run.catch(() => undefined);
    return run;
  }

  async lockProduct(productId: string): Promise<ProductRecord | undefined> {
    return this.products.get(productId);
  }

  async setProductPrice(productId: string, price: ProductRecord['price'], updatedAt: Date): Promise<void> {
    const product = this.products.get(productId);
    if (product) this.products.set(productId, { ...product, price, updatedAt });
  }

  async countMedia(productId: string): Promise<number> {
    return (await this.listMedia(productId)).length;
  }

  async findHeroMediaId(productId: string): Promise<string | undefined> {
    return [...this.media.values()].find(record => record.productId === productId && record.role === 'hero')?.id;
  }

  async lockMedia(mediaId: string): Promise<MediaRecord | undefined> {
    return this.media.get(mediaId);
  }

  async insertMedia(row: NewMediaRow): Promise<void> {
    const asset = this.pending.get(row.assetId);
    if (!asset) throw new Error('Missing asset for media row.');
    const status: MediaAssetStatus = this.ready.has(row.assetId) ? 'ready' : 'pending';
    this.media.set(row.id, {
      id: row.id, projectId: asset.projectId, productId: row.productId, assetId: row.assetId, role: row.role,
      sortOrder: row.sortOrder, idempotencyKey: row.idempotencyKey, mediaType: asset.mediaType, sizeBytes: asset.sizeBytes,
      sha256: asset.sha256, width: asset.width, height: asset.height, originalFilename: asset.originalFilename,
      assetStatus: status, storageKey: asset.storageKey, createdAt: row.createdAt,
    });
  }

  async markAssetReady(assetId: string): Promise<void> {
    this.ready.add(assetId);
  }

  async setMediaRole(mediaId: string, role: ProductMediaRole): Promise<void> {
    const record = this.media.get(mediaId);
    if (record) this.media.set(mediaId, { ...record, role });
  }

  async removeMediaAndMarkAssetDeleted(mediaId: string, assetId: string): Promise<void> {
    this.media.delete(mediaId);
    this.pending.delete(assetId);
    this.ready.delete(assetId);
  }

  async lockNextOrphanedAsset(): Promise<undefined> { return undefined; }
  async deleteOrphanedAsset(): Promise<void> { /* sweeping is covered by PMS-HD / PMD-HD */ }
  async recordPurgeFailure(): Promise<void> { /* sweeping is covered by PMS-HD / PMD-HD */ }
}

class FailingTransactionStore extends MemoryStore {
  failNext = true;
  override transaction<T>(work: (tx: ProductMediaTransaction) => Promise<T>): Promise<T> {
    if (this.failNext) {
      this.failNext = false;
      return Promise.reject(new Error('simulated transaction failure'));
    }
    return super.transaction(work);
  }
}

class CountingBlobStore implements MediaBlobStore {
  readonly inner = new MemoryMediaBlobStore();
  readonly puts: string[] = [];
  failPut = false;
  failDelete = false;
  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    if (this.failPut) throw new Error('simulated storage outage');
    this.puts.push(key);
    return this.inner.put(key, bytes, mediaType);
  }
  async get(key: string): Promise<Buffer> {
    return this.inner.get(key);
  }
  async delete(key: string): Promise<void> {
    if (this.failDelete) throw new Error('simulated delete failure');
    return this.inner.delete(key);
  }
  get size(): number {
    return this.inner.count();
  }
}

function captureLogger(): ProductMediaLogger & { events: string[] } {
  const events: string[] = [];
  return { events, warn: (event: string) => { events.push(event); } };
}

function harness(store: MemoryStore = new MemoryStore(), blobs: CountingBlobStore = new CountingBlobStore(),
  logger: ProductMediaLogger = captureLogger()) {
  let tick = 0;
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(Date.UTC(2026, 10, 6, 0, 0, tick++)),
    logger,
    blobProvider: 'memory',
  });
  return { store, blobs, service, logger };
}

async function fixtures() {
  const png = await sharp({ create: { width: 4, height: 3, channels: 3, background: { r: 255, g: 0, b: 0 } } }).png().toBuffer();
  const jpeg = await sharp({ create: { width: 5, height: 2, channels: 3, background: { r: 0, g: 255, b: 0 } } }).jpeg().toBuffer();
  const webp = await sharp({ create: { width: 6, height: 6, channels: 3, background: { r: 0, g: 0, b: 255 } } }).webp().toBuffer();
  const corruptPng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('not image data')]);
  return { png, jpeg, webp, corruptPng };
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof ProductMediaError && error.code === code,
    'expected ' + code);
}

describe('PMS-TC-005 upload service rules', () => {
  it('stores the original bytes with sha256 and dimensions; first image is hero, later images gallery', async () => {
    const { store, service, blobs } = harness();
    const { png, jpeg, webp } = await fixtures();
    const { projectId, productId } = store.seed(OWNER_A);

    const first = await service.upload(OWNER_A, projectId, { idempotencyKey: 'key-png-1', bytes: png, originalFilename: 'C:\\pics\\front.png' });
    assert.equal(first.replayed, false);
    assert.equal(first.media.role, 'hero');
    assert.equal(first.media.mediaType, 'image/png');
    assert.equal(first.media.width, 4);
    assert.equal(first.media.height, 3);
    assert.equal(first.media.sha256, sha256Hex(png));
    assert.equal(first.media.sizeBytes, png.byteLength);
    assert.equal(first.media.originalFilename, 'front.png');
    assert.equal(first.media.productId, productId);

    const second = await service.upload(OWNER_A, projectId, { idempotencyKey: 'key-jpeg-2', bytes: jpeg });
    const third = await service.upload(OWNER_A, projectId, { idempotencyKey: 'key-webp-3', bytes: webp });
    assert.equal(second.media.role, 'gallery');
    assert.equal(second.media.mediaType, 'image/jpeg');
    assert.equal(third.media.role, 'gallery');
    assert.equal(third.media.mediaType, 'image/webp');
    assert.equal(blobs.inner.has(store.media.get(first.media.id)!.storageKey), true);
    assert.equal(blobs.size, 3);
  });

  it('demotes the previous hero when an upload explicitly requests hero', async () => {
    const { store, service } = harness();
    const { png, jpeg } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const first = await service.upload(OWNER_A, projectId, { idempotencyKey: 'hero-old', bytes: png });
    const second = await service.upload(OWNER_A, projectId, { idempotencyKey: 'hero-new', bytes: jpeg, role: 'hero' });
    assert.equal(second.media.role, 'hero');
    const list = await service.listMedia(OWNER_A, projectId);
    assert.equal(list.find(item => item.id === first.media.id)?.role, 'gallery');
  });

  it('rejects GIF, plain text, a corrupt PNG signature and empty input with 415 and stores nothing', async () => {
    const { store, service, blobs } = harness();
    const { corruptPng } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const gif = Buffer.from('GIF89a' + '\u0000'.repeat(20), 'latin1');
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'bad-gif', bytes: gif }), 'UNSUPPORTED_MEDIA_TYPE');
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'bad-text', bytes: Buffer.from('hello world, not an image') }),
      'UNSUPPORTED_MEDIA_TYPE');
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'bad-png', bytes: corruptPng }), 'UNSUPPORTED_MEDIA_TYPE');
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'bad-empty', bytes: Buffer.alloc(0) }), 'UNSUPPORTED_MEDIA_TYPE');
    assert.equal(store.media.size, 0);
    assert.equal(store.pending.size, 0);
    assert.equal(blobs.puts.length, 0);
  });

  it('rejects an upload above 10 MiB with 413 before any decoding', async () => {
    const { store, service, blobs } = harness();
    const { projectId } = store.seed(OWNER_A);
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'too-big', bytes: Buffer.alloc(MAX_MEDIA_BYTES + 1) }),
      'MEDIA_TOO_LARGE');
    assert.equal(blobs.puts.length, 0);
  });

  it('requires a valid Idempotency-Key and reports another owner’s project as NOT_FOUND', async () => {
    const { store, service } = harness();
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'bad key!', bytes: png }), 'IDEMPOTENCY_KEY_REQUIRED');
    await expectCode(service.upload(OWNER_B, projectId, { idempotencyKey: 'key-b', bytes: png }), 'NOT_FOUND');
    assert.equal(store.media.size, 0);
  });

  it('leaves no pending row when blob storage fails', async () => {
    const store = new MemoryStore();
    const blobs = new CountingBlobStore();
    blobs.failPut = true;
    const { service } = harness(store, blobs);
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'put-fails', bytes: png }), 'STORAGE_UNAVAILABLE');
    assert.equal(store.pending.size, 0);
    assert.equal(store.media.size, 0);
  });

  it('compensates a failed persistence transaction by removing the pending row and blob', async () => {
    const store = new FailingTransactionStore();
    const blobs = new CountingBlobStore();
    const { service } = harness(store, blobs);
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    await assert.rejects(service.upload(OWNER_A, projectId, { idempotencyKey: 'tx-fails', bytes: png }), /simulated transaction failure/);
    assert.equal(store.pending.size, 0);
    assert.equal(store.media.size, 0);
    assert.equal(blobs.size, 0, 'the blob written for the failed attempt is removed');
  });
});

describe('PMS-TC-006 limit of ten images', () => {
  it('rejects the eleventh image with MEDIA_LIMIT_REACHED and keeps the stored set unchanged', async () => {
    const { store, service, blobs } = harness();
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    for (let index = 0; index < 10; index++) {
      await service.upload(OWNER_A, projectId, { idempotencyKey: 'limit-' + index, bytes: Buffer.from(png) });
    }
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'limit-11', bytes: png }), 'MEDIA_LIMIT_REACHED');
    assert.equal((await service.listMedia(OWNER_A, projectId)).length, 10);
    assert.equal(store.pending.size, 10, 'rejected attempt leaves no pending row');
    assert.equal(blobs.size, 10, 'rejected attempt leaves no blob');
  });
});

describe('PMS-TC-007 idempotent replay and conflict', () => {
  it('replays the original resource for the same key and identical bytes', async () => {
    const { store, service, blobs } = harness();
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const original = await service.upload(OWNER_A, projectId, { idempotencyKey: 'same-key', bytes: png });
    const replay = await service.upload(OWNER_A, projectId, { idempotencyKey: 'same-key', bytes: Buffer.from(png) });
    assert.equal(replay.replayed, true);
    assert.equal(replay.media.id, original.media.id);
    assert.equal((await service.listMedia(OWNER_A, projectId)).length, 1);
    assert.equal(blobs.size, 1, 'replay removes the duplicate blob it wrote');
    assert.equal(store.pending.size, 1);
  });

  it('conflicts for the same key with different bytes and stores nothing new', async () => {
    const { store, service } = harness();
    const { png, jpeg } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    await service.upload(OWNER_A, projectId, { idempotencyKey: 'conflict-key', bytes: png });
    await expectCode(service.upload(OWNER_A, projectId, { idempotencyKey: 'conflict-key', bytes: jpeg }), 'IDEMPOTENCY_CONFLICT');
    assert.equal((await service.listMedia(OWNER_A, projectId)).length, 1);
    assert.equal(store.pending.size, 1);
  });
});

describe('PMS-TC-003 and PMS-TC-004 commercial price service rules', () => {
  it('returns no price before any write, then stores, reads and clears the price', async () => {
    const { store, service } = harness();
    const { projectId, productId } = store.seed(OWNER_A);
    const initial = await service.getCommercial(OWNER_A, projectId);
    assert.equal(initial.price, undefined);
    assert.equal(initial.productId, productId);
    assert.ok(initial.updatedAt instanceof Date);

    const saved = await service.putCommercial(OWNER_A, projectId, { price: { amount: 349000, currency: 'VND' } });
    assert.deepEqual(saved.price, { amount: 349000, currency: 'VND' });
    assert.deepEqual((await service.getCommercial(OWNER_A, projectId)).price, { amount: 349000, currency: 'VND' });

    const cleared = await service.putCommercial(OWNER_A, projectId, {});
    assert.equal(cleared.price, undefined);
    assert.equal((await service.getCommercial(OWNER_A, projectId)).price, undefined);
  });

  it('rejects invalid amounts and currencies with VALIDATION_ERROR without changing the stored price', async () => {
    const { store, service } = harness();
    const { projectId } = store.seed(OWNER_A);
    await service.putCommercial(OWNER_A, projectId, { price: { amount: 10, currency: 'USD' } });
    const invalid = [
      { amount: -1, currency: 'VND' },
      { amount: 1.5, currency: 'VND' },
      { amount: 1, currency: 'vnd' },
      { amount: 1_000_000_000_001, currency: 'VND' },
    ];
    for (const price of invalid) {
      await expectCode(service.putCommercial(OWNER_A, projectId, { price }), 'VALIDATION_ERROR');
    }
    assert.deepEqual((await service.getCommercial(OWNER_A, projectId)).price, { amount: 10, currency: 'USD' });
  });
});

describe('PMS-TC-001 ownership scope at service level', () => {
  it('reports another owner’s project or media as NOT_FOUND and never mutates it', async () => {
    const { store, service } = harness();
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const stored = await service.upload(OWNER_A, projectId, { idempotencyKey: 'scope-seed', bytes: png });
    await expectCode(service.getCommercial(OWNER_B, projectId), 'NOT_FOUND');
    await expectCode(service.putCommercial(OWNER_B, projectId, { price: { amount: 1, currency: 'VND' } }), 'NOT_FOUND');
    await expectCode(service.listMedia(OWNER_B, projectId), 'NOT_FOUND');
    await expectCode(service.getContent(OWNER_B, stored.media.id), 'NOT_FOUND');
    await expectCode(service.setRole(OWNER_B, stored.media.id, 'gallery'), 'NOT_FOUND');
    await expectCode(service.delete(OWNER_B, stored.media.id), 'NOT_FOUND');
    await expectCode(service.getCommercial(OWNER_A, randomUUID()), 'NOT_FOUND');
    assert.ok(store.media.has(stored.media.id));
    assert.equal(store.media.get(stored.media.id)?.role, 'hero');
    assert.equal((await service.getCommercial(OWNER_A, projectId)).price, undefined);
  });
});

describe('PMS-TC-008 content at service level', () => {
  it('returns the stored original bytes and media type; a missing blob is NOT_FOUND', async () => {
    const { store, service, blobs } = harness();
    const { png, jpeg } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const pngUpload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'content-png', bytes: png });
    const jpegUpload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'content-jpeg', bytes: jpeg });
    const content = await service.getContent(OWNER_A, pngUpload.media.id);
    assert.equal(content.media.mediaType, 'image/png');
    assert.ok(png.equals(content.bytes));
    assert.equal((await service.getContent(OWNER_A, jpegUpload.media.id)).media.mediaType, 'image/jpeg');

    await blobs.inner.delete(store.media.get(pngUpload.media.id)!.storageKey);
    await expectCode(service.getContent(OWNER_A, pngUpload.media.id), 'NOT_FOUND');
  });
});

describe('PMS-TC-009 role changes at service level', () => {
  it('moves hero to another image in one step, demoting the previous hero', async () => {
    const { store, service } = harness();
    const { png, jpeg } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const hero = await service.upload(OWNER_A, projectId, { idempotencyKey: 'role-hero', bytes: png });
    const other = await service.upload(OWNER_A, projectId, { idempotencyKey: 'role-other', bytes: jpeg });
    const updated = await service.setRole(OWNER_A, other.media.id, 'hero');
    assert.equal(updated.role, 'hero');
    const roles = new Map((await service.listMedia(OWNER_A, projectId)).map(item => [item.id, item.role]));
    assert.equal(roles.get(hero.media.id), 'gallery');
    assert.equal(roles.get(other.media.id), 'hero');
  });

  it('rejects an invalid role with VALIDATION_ERROR and an unknown media with NOT_FOUND', async () => {
    const { store, service } = harness();
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'role-invalid', bytes: png });
    await expectCode(service.setRole(OWNER_A, upload.media.id, 'best' as ProductMediaRole), 'VALIDATION_ERROR');
    await expectCode(service.setRole(OWNER_A, randomUUID(), 'gallery'), 'NOT_FOUND');
  });
});

describe('PMS-TC-010 delete ordering and no hero promotion at service level', () => {
  it('removes the row and blob, does not promote a new hero, and reports NOT_FOUND afterwards', async () => {
    const { store, service, blobs } = harness();
    const { png, jpeg } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const hero = await service.upload(OWNER_A, projectId, { idempotencyKey: 'del-hero', bytes: png });
    const gallery = await service.upload(OWNER_A, projectId, { idempotencyKey: 'del-gallery', bytes: jpeg });
    const heroKey = store.media.get(hero.media.id)!.storageKey;

    await service.delete(OWNER_A, hero.media.id);
    assert.equal(blobs.inner.has(heroKey), false);
    const list = await service.listMedia(OWNER_A, projectId);
    assert.deepEqual(list.map(item => [item.id, item.role]), [[gallery.media.id, 'gallery']],
      'deleting the hero never promotes another image');
    await expectCode(service.getContent(OWNER_A, hero.media.id), 'NOT_FOUND');
    await expectCode(service.delete(OWNER_A, hero.media.id), 'NOT_FOUND');
  });

  it('removes the row first and only logs an orphan blob when blob deletion fails after commit', async () => {
    const store = new MemoryStore();
    const blobs = new CountingBlobStore();
    const logger = captureLogger();
    const { service } = harness(store, blobs, logger);
    const { png } = await fixtures();
    const { projectId } = store.seed(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'orphan', bytes: png });
    blobs.failDelete = true;
    await service.delete(OWNER_A, upload.media.id);
    assert.equal(store.media.has(upload.media.id), false, 'no row may point at a missing blob');
    assert.ok(logger.events.includes('media_blob_orphaned'));
  });
});

describe('PMS-TC-012 storage configuration', () => {
  const database = {} as RecutDatabase;

  it('accepts memory explicitly without warnings', () => {
    const logger = captureLogger();
    const composition = composeProductMedia(database, { RECUT_MEDIA_STORAGE: 'memory' }, { logger });
    assert.ok(composition.productMedia instanceof ProductMediaService);
    assert.deepEqual(logger.events, []);
  });

  it('defaults to memory only when NODE_ENV is test and RECUT_MEDIA_STORAGE is unset', () => {
    const logger = captureLogger();
    const composition = composeProductMedia(database, { NODE_ENV: 'test' }, { logger });
    assert.ok(composition.productMedia instanceof ProductMediaService);
    assert.deepEqual(logger.events, []);
  });

  it('fails fast when RECUT_MEDIA_STORAGE is unset outside NODE_ENV=test', () => {
    for (const env of [{}, { NODE_ENV: 'development' }, { NODE_ENV: 'production' }]) {
      assert.throws(() => composeProductMedia(database, env, { logger: captureLogger() }),
        /RECUT_MEDIA_STORAGE.*memory.*cloudinary/i);
    }
  });

  it('fails fast for cloudinary when any credential variable is missing without leaking values', () => {
    const secret = 'super-secret-cloudinary-key-do-not-print';
    assert.throws(
      () => composeProductMedia(database, {
        RECUT_MEDIA_STORAGE: 'cloudinary',
        CLOUDINARY_API_KEY: 'key-123',
        CLOUDINARY_API_SECRET: secret,
      }, { logger: captureLogger() }),
      (error: unknown) => error instanceof Error
        && /CLOUDINARY_CLOUD_NAME/.test(error.message)
        && !error.message.includes(secret),
    );
    assert.throws(
      () => composeProductMedia(database, {
        RECUT_MEDIA_STORAGE: 'cloudinary',
        CLOUDINARY_CLOUD_NAME: 'recut-cloud',
        CLOUDINARY_API_SECRET: secret,
      }, { logger: captureLogger() }),
      (error: unknown) => error instanceof Error
        && /CLOUDINARY_API_KEY/.test(error.message)
        && !error.message.includes(secret),
    );
    assert.throws(
      () => composeProductMedia(database, {
        RECUT_MEDIA_STORAGE: 'cloudinary',
        CLOUDINARY_CLOUD_NAME: 'recut-cloud',
        CLOUDINARY_API_KEY: 'key-123',
      }, { logger: captureLogger() }),
      (error: unknown) => error instanceof Error
        && /CLOUDINARY_API_SECRET/.test(error.message),
    );
  });

  it('composes Cloudinary storage when RECUT_MEDIA_STORAGE=cloudinary and all credentials are present', () => {
    const logger = captureLogger();
    const composition = composeProductMedia(database, {
      RECUT_MEDIA_STORAGE: 'cloudinary',
      CLOUDINARY_CLOUD_NAME: 'recut-cloud',
      CLOUDINARY_API_KEY: 'key-123',
      CLOUDINARY_API_SECRET: 'secret-456',
    }, { logger });
    assert.ok(composition.productMedia instanceof ProductMediaService);
    assert.deepEqual(logger.events, []);
  });

  it('fails fast for unknown RECUT_MEDIA_STORAGE values', () => {
    assert.throws(() => composeProductMedia(database, { RECUT_MEDIA_STORAGE: 'disk' }, { logger: captureLogger() }),
      /memory or cloudinary/);
  });
});

describe('PMS-GC-001 listGenerationImages for GenerationContext assembly', () => {
  it('returns only ready assets with assetId, role, mediaType, original-byte sha256, sizeBytes, sortOrder and createdAt; excludes pending/failed/deleted; enforces ownership', async () => {
    const { store, service } = harness();
    const { png, jpeg, webp } = await fixtures();
    const { projectId, productId } = store.seed(OWNER_A);

    assert.deepEqual(await service.listGenerationImages(OWNER_A, projectId), []);
    const projectWithoutProduct = randomUUID();
    store.owners.set(projectWithoutProduct, OWNER_A);
    assert.deepEqual(await service.listGenerationImages(OWNER_A, projectWithoutProduct), []);
    await expectCode(service.listGenerationImages(OWNER_B, projectWithoutProduct), 'NOT_FOUND');

    const first = await service.upload(OWNER_A, projectId, { idempotencyKey: 'gen-hero', bytes: png });
    const second = await service.upload(OWNER_A, projectId, { idempotencyKey: 'gen-gallery', bytes: jpeg });
    const third = await service.upload(OWNER_A, projectId, { idempotencyKey: 'gen-to-delete', bytes: webp });
    await service.delete(OWNER_A, third.media.id);

    // Inject non-ready media records (pending, failed, deleted) to verify status filtering.
    for (const status of ['pending', 'failed', 'deleted'] as const) {
      const id = randomUUID();
      store.media.set(id, {
        id,
        projectId,
        productId,
        assetId: `asset-${status}`,
        role: 'gallery',
        sortOrder: 99,
        idempotencyKey: `key-${status}`,
        mediaType: 'image/png',
        sizeBytes: png.byteLength,
        sha256: sha256Hex(png),
        width: 4,
        height: 3,
        originalFilename: `${status}.png`,
        assetStatus: status,
        storageKey: `recut/dev/${projectId}/${id}`,
        createdAt: new Date('2026-11-08T00:00:00.000Z'),
      });
    }

    const images = await service.listGenerationImages(OWNER_A, projectId);
    assert.equal(images.length, 2);
    const storedHero = store.media.get(first.media.id)!;
    const storedGallery = store.media.get(second.media.id)!;
    assert.deepEqual(images, [
      {
        assetId: storedHero.assetId,
        role: 'hero',
        mediaType: 'image/png',
        sha256: sha256Hex(png),
        sizeBytes: png.byteLength,
        sortOrder: 0,
        createdAt: storedHero.createdAt,
      },
      {
        assetId: storedGallery.assetId,
        role: 'gallery',
        mediaType: 'image/jpeg',
        sha256: sha256Hex(jpeg),
        sizeBytes: jpeg.byteLength,
        sortOrder: 1,
        createdAt: storedGallery.createdAt,
      },
    ]);
    assert.notEqual(images[0].assetId, first.media.id, 'assetId must be the assets.id column, not product_media.id');

    await expectCode(service.listGenerationImages(OWNER_B, projectId), 'NOT_FOUND');
    await expectCode(service.listGenerationImages(OWNER_A, randomUUID()), 'NOT_FOUND');
  });
});
