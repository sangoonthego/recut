import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { startProductMediaSweeper } from '../server/src/app/bootstrap/product-media-sweeper';
import type { IntervalScheduler } from '../server/src/infrastructure/queue/dispatcher';
import { ProductMediaError } from '../server/src/modules/product-media/domain/errors';
import { MemoryMediaBlobStore } from '../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { ProductMediaService, type MediaBlobStore, type ProductMediaLogger, type StoredBlob } from '../server/src/modules/product-media';
import { StatusMemoryStore, purgeAttempts } from './database/product-media-memory-store';

// BE-PRODUCT-MEDIA-03 service-level cases PMS-HD-001 .. PMS-HD-007 with in-memory fakes and a controllable clock.

const OWNER = '00000000-0000-4000-8000-00000000000a';
const T0 = new Date('2026-11-08T12:00:00.000Z');

class FlakyBlobStore implements MediaBlobStore {
  readonly inner = new MemoryMediaBlobStore();
  readonly deleteCalls: string[] = [];
  failAllDeletes = false;
  readonly failKeys = new Set<string>();
  /** put stores the bytes and then throws, like a timeout after the request reached storage. */
  putStoresThenThrows: Error | undefined;
  putThrows: Error | undefined;
  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    if (this.putThrows) throw this.putThrows;
    const stored = await this.inner.put(key, bytes, mediaType);
    if (this.putStoresThenThrows) throw this.putStoresThenThrows;
    return stored;
  }
  async get(key: string): Promise<Buffer> { return this.inner.get(key); }
  async delete(key: string): Promise<void> {
    this.deleteCalls.push(key);
    if (this.failAllDeletes || this.failKeys.has(key)) throw new Error('simulated blob delete failure');
    return this.inner.delete(key);
  }
}

function captureLogger(): ProductMediaLogger & { events: Array<{ event: string; details: Record<string, unknown> }> } {
  const events: Array<{ event: string; details: Record<string, unknown> }> = [];
  return { events, warn: (event, details) => { events.push({ event, details }); } };
}

function harness() {
  const store = new StatusMemoryStore();
  const blobs = new FlakyBlobStore();
  const logger = captureLogger();
  const clock = { now: new Date(T0) };
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(clock.now), logger, blobProvider: 'memory',
  });
  return { store, blobs, logger, clock, service };
}

async function png(red = 200): Promise<Buffer> {
  return sharp({ create: { width: 4, height: 3, channels: 3, background: { r: red, g: 10, b: 20 } } }).png().toBuffer();
}

function minutesAgo(minutes: number): Date {
  return new Date(T0.getTime() - minutes * 60_000);
}

async function expectCode(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => error instanceof ProductMediaError && error.code === code, 'expected ' + code);
}

describe('PMS-HD-001 delete keeps a durable marker until the blob is gone', () => {
  it('leaves a deleted asset row when blob deletion fails and removes it when deletion succeeds', async () => {
    const { store, blobs, logger, service } = harness();
    const { projectId } = store.seed(OWNER);
    const failing = await service.upload(OWNER, projectId, { idempotencyKey: 'hd1-fails', bytes: await png(10) });
    const succeeding = await service.upload(OWNER, projectId, { idempotencyKey: 'hd1-succeeds', bytes: await png(20) });
    const failingAsset = store.mediaRows.get(failing.media.id)!.assetId;
    const failingKey = store.assets.get(failingAsset)!.storageKey;
    const succeedingAsset = store.mediaRows.get(succeeding.media.id)!.assetId;

    blobs.failAllDeletes = true;
    await service.delete(OWNER, failing.media.id);
    assert.equal(store.mediaRows.has(failing.media.id), false, 'no media row may remain');
    assert.equal(store.assets.get(failingAsset)?.status, 'deleted', 'the asset row is the durable retry marker');
    assert.equal(store.assets.get(failingAsset)?.storageKey, failingKey, 'storage_key is kept for the retry');
    assert.ok(logger.events.some(entry => entry.event === 'media_blob_orphaned'));

    blobs.failAllDeletes = false;
    await service.delete(OWNER, succeeding.media.id);
    assert.equal(store.assets.has(succeedingAsset), false, 'happy path leaves no asset row');
    assert.equal(blobs.inner.has(store.assets.get(failingAsset)!.storageKey), true, 'the orphaned blob is still present');
  });
});

describe('PMS-HD-002 sweep selection', () => {
  it('purges deleted, failed and old pending assets and skips fresh pending, ready and foreign-provider rows', async () => {
    const { store, blobs, service } = harness();
    const rows = {
      deleted: store.addAsset({ status: 'deleted', createdAt: minutesAgo(60) }),
      failed: store.addAsset({ status: 'failed', createdAt: minutesAgo(30) }),
      oldPending: store.addAsset({ status: 'pending', createdAt: minutesAgo(16) }),
      freshPending: store.addAsset({ status: 'pending', createdAt: minutesAgo(14) }),
      ready: store.addAsset({ status: 'ready', createdAt: minutesAgo(600) }),
      foreign: store.addAsset({ status: 'deleted', createdAt: minutesAgo(60), provider: 'cloudinary' }),
    };
    for (const asset of Object.values(rows)) await blobs.inner.put(asset.storageKey, Buffer.from('x'), 'image/png');

    const result = await service.sweepOrphanedBlobs({ now: T0 });
    assert.deepEqual(result, { examined: 3, purged: 3, failed: 0, gaveUp: 0 });
    for (const key of ['deleted', 'failed', 'oldPending'] as const) {
      assert.equal(store.assets.has(rows[key].id), false, key + ' row removed');
      assert.equal(blobs.inner.has(rows[key].storageKey), false, key + ' blob removed');
    }
    for (const key of ['freshPending', 'ready', 'foreign'] as const) {
      assert.equal(store.assets.has(rows[key].id), true, key + ' row kept');
      assert.equal(blobs.inner.has(rows[key].storageKey), true, key + ' blob kept');
    }
  });

  it('honors the batch limit', async () => {
    const { store, service } = harness();
    for (let index = 0; index < 5; index++) store.addAsset({ status: 'failed', createdAt: minutesAgo(30 + index) });
    const first = await service.sweepOrphanedBlobs({ now: T0, limit: 2 });
    assert.equal(first.purged, 2);
    assert.equal(store.assets.size, 3);
    const rest = await service.sweepOrphanedBlobs({ now: T0 });
    assert.equal(rest.purged, 3);
    assert.equal(store.assets.size, 0);
  });
});

describe('PMS-HD-003 attempt counter and give-up', () => {
  it('counts failed attempts, logs a single give-up warning at ten and then stops retrying while keeping the row', async () => {
    const { store, blobs, logger, service } = harness();
    const asset = store.addAsset({ status: 'deleted', createdAt: minutesAgo(60) });
    blobs.failAllDeletes = true;
    for (let attempt = 1; attempt <= 10; attempt++) {
      const result = await service.sweepOrphanedBlobs({ now: new Date(T0.getTime() + attempt * 1000) });
      assert.deepEqual(result, { examined: 1, purged: 0, failed: 1, gaveUp: attempt === 10 ? 1 : 0 });
      assert.equal(purgeAttempts(store.assets.get(asset.id)!), attempt);
    }
    const purge = store.assets.get(asset.id)!.metadata.purge as { attempts: number; lastAttemptAt: string };
    assert.equal(purge.attempts, 10);
    assert.equal(purge.lastAttemptAt, new Date(T0.getTime() + 10_000).toISOString());
    assert.equal(logger.events.filter(entry => entry.event === 'media_blob_purge_gave_up').length, 1);

    const callsBefore = blobs.deleteCalls.length;
    for (let extra = 0; extra < 2; extra++) {
      assert.deepEqual(await service.sweepOrphanedBlobs({ now: T0 }), { examined: 0, purged: 0, failed: 0, gaveUp: 0 });
    }
    assert.equal(blobs.deleteCalls.length, callsBefore, 'a given-up row is no longer attempted');
    assert.equal(store.assets.has(asset.id), true, 'the row is kept');
    assert.equal(logger.events.filter(entry => entry.event === 'media_blob_purge_gave_up').length, 1, 'warned once');
  });
});

describe('PMS-HD-004 one bad row does not stop the batch', () => {
  it('purges the other rows, records the failure and does not throw', async () => {
    const { store, blobs, service } = harness();
    const first = store.addAsset({ status: 'failed', createdAt: minutesAgo(50) });
    const bad = store.addAsset({ status: 'failed', createdAt: minutesAgo(40) });
    const last = store.addAsset({ status: 'failed', createdAt: minutesAgo(30) });
    blobs.failKeys.add(bad.storageKey);
    const result = await service.sweepOrphanedBlobs({ now: T0 });
    assert.deepEqual(result, { examined: 3, purged: 2, failed: 1, gaveUp: 0 });
    assert.equal(store.assets.has(first.id), false);
    assert.equal(store.assets.has(last.id), false);
    assert.equal(purgeAttempts(store.assets.get(bad.id)!), 1);
  });
});

describe('PMS-HD-005 idempotent sweep', () => {
  it('removes the row when the blob is already gone and does nothing on the second sweep', async () => {
    const { store, service } = harness();
    const asset = store.addAsset({ status: 'deleted', createdAt: minutesAgo(60) });
    const first = await service.sweepOrphanedBlobs({ now: T0 });
    assert.deepEqual(first, { examined: 1, purged: 1, failed: 0, gaveUp: 0 });
    assert.equal(store.assets.has(asset.id), false);
    assert.deepEqual(await service.sweepOrphanedBlobs({ now: T0 }), { examined: 0, purged: 0, failed: 0, gaveUp: 0 });
  });
});

describe('PMS-HD-006 upload failure after the blob may have been stored', () => {
  it('keeps a failed row when a timed-out put cannot be cleaned up, and the sweeper removes it', async () => {
    const { store, blobs, logger, service } = harness();
    const { projectId } = store.seed(OWNER);
    blobs.putStoresThenThrows = new Error('Cloudinary upload failed: Request Timeout');
    blobs.failAllDeletes = true;
    await expectCode(service.upload(OWNER, projectId, { idempotencyKey: 'hd6-timeout', bytes: await png() }), 'STORAGE_UNAVAILABLE');
    assert.equal(store.mediaRows.size, 0);
    const [asset] = [...store.assets.values()];
    assert.equal(asset?.status, 'failed', 'the row is marked failed, not removed');
    assert.equal(blobs.inner.has(asset!.storageKey), true);
    assert.ok(logger.events.some(entry => entry.event === 'media_blob_cleanup_failed'));

    blobs.failAllDeletes = false;
    blobs.putStoresThenThrows = undefined;
    const result = await service.sweepOrphanedBlobs({ now: T0 });
    assert.equal(result.purged, 1);
    assert.equal(store.assets.size, 0);
    assert.equal(blobs.inner.count(), 0);
  });

  it('removes the row and the possibly stored blob when the best-effort delete succeeds', async () => {
    const { store, blobs, service } = harness();
    const { projectId } = store.seed(OWNER);
    blobs.putStoresThenThrows = new Error('timeout after bytes were sent');
    await expectCode(service.upload(OWNER, projectId, { idempotencyKey: 'hd6-clean', bytes: await png() }), 'STORAGE_UNAVAILABLE');
    assert.equal(store.assets.size, 0);
    assert.equal(blobs.inner.count(), 0);
    assert.equal(blobs.deleteCalls.length, 1);
  });

  it('removes the row without a delete call when put rejects the image definitively', async () => {
    const { store, blobs, service } = harness();
    const { projectId } = store.seed(OWNER);
    blobs.putThrows = new ProductMediaError('MEDIA_TOO_LARGE', 'Image exceeds the storage size limit.');
    await expectCode(service.upload(OWNER, projectId, { idempotencyKey: 'hd6-large', bytes: await png() }), 'MEDIA_TOO_LARGE');
    assert.equal(store.assets.size, 0);
    assert.equal(blobs.deleteCalls.length, 0);
  });

  it('marks the asset failed and keeps it when the transaction fails and the blob cannot be deleted', async () => {
    const { store, blobs, service } = harness();
    const { projectId } = store.seed(OWNER);
    store.failTransactions = 1;
    blobs.failAllDeletes = true;
    await assert.rejects(service.upload(OWNER, projectId, { idempotencyKey: 'hd6-commit', bytes: await png() }), /simulated transaction failure/);
    assert.deepEqual([...store.assets.values()].map(asset => asset.status), ['failed']);
    blobs.failAllDeletes = false;
    await service.sweepOrphanedBlobs({ now: T0 });
    assert.equal(store.assets.size, 0);
    assert.equal(blobs.inner.count(), 0);
  });

  it('keeps a failed marker when a rejected eleventh image cannot delete its blob, and the sweeper clears it', async () => {
    const { store, blobs, service } = harness();
    const { projectId } = store.seed(OWNER);
    const bytes = await png();
    for (let index = 0; index < 10; index++) {
      await service.upload(OWNER, projectId, { idempotencyKey: 'hd6-limit-' + index, bytes });
    }
    blobs.failAllDeletes = true;
    await expectCode(service.upload(OWNER, projectId, { idempotencyKey: 'hd6-limit-11', bytes }), 'MEDIA_LIMIT_REACHED');
    assert.deepEqual([...store.assets.values()].filter(asset => asset.status === 'failed').length, 1);
    blobs.failAllDeletes = false;
    const result = await service.sweepOrphanedBlobs({ now: T0 });
    assert.equal(result.purged, 1);
    assert.equal([...store.assets.values()].filter(asset => asset.status === 'ready').length, 10);
    assert.equal(blobs.inner.count(), 10);
  });
});

describe('PMS-HD-007 sweeper scheduling', () => {
  function fakeScheduler() {
    const registered: Array<{ tick: () => void; intervalMs: number; cancelled: boolean }> = [];
    const schedule: IntervalScheduler = (tick, intervalMs) => {
      const entry = { tick, intervalMs, cancelled: false };
      registered.push(entry);
      return () => { entry.cancelled = true; };
    };
    return { registered, schedule };
  }

  it('runs once after the initial delay, then on the interval, never overlapping, and logs failures', async () => {
    const { registered, schedule } = fakeScheduler();
    const errors: unknown[] = [];
    let runs = 0;
    let release: (() => void) | undefined;
    let fail = false;
    const target = {
      async sweepOrphanedBlobs() {
        runs += 1;
        if (fail) throw new Error('database unavailable');
        await new Promise<void>((resolve) => { release = resolve; });
        return { examined: 0, purged: 0, failed: 0, gaveUp: 0 };
      },
    };
    const sweeper = startProductMediaSweeper(target, { schedule, initialDelayMs: 1000, intervalMs: 5000, onError: error => errors.push(error) });
    assert.deepEqual(registered.map(entry => entry.intervalMs), [1000, 5000]);
    assert.equal(runs, 0, 'nothing runs synchronously at startup');

    registered[0]!.tick();
    assert.equal(runs, 1);
    assert.equal(registered[0]!.cancelled, true, 'the initial timer is one-shot');
    registered[1]!.tick();
    assert.equal(runs, 1, 'no overlapping sweep while one is in flight');
    release!();
    await new Promise(resolve => setImmediate(resolve));
    registered[1]!.tick();
    assert.equal(runs, 2);
    release!();
    await new Promise(resolve => setImmediate(resolve));

    fail = true;
    registered[1]!.tick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(runs, 3);
    assert.equal(errors.length, 1, 'failures are reported, not thrown');

    sweeper.stop();
    assert.equal(registered.every(entry => entry.cancelled), true);
    registered[1]!.tick();
    assert.equal(runs, 3, 'a stopped sweeper never runs again');
  });
});
