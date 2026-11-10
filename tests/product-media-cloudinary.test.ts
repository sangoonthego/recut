import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import {
  MediaBlobNotFoundError,
  ProductMediaService,
  type ProductMediaLogger,
} from '../server/src/modules/product-media';
import type {
  MediaAssetStatus,
  MediaRecord,
  NewMediaRow,
  PendingAssetRecord,
  ProductMediaStore,
  ProductMediaTransaction,
  ProductRecord,
} from '../server/src/modules/product-media/application/ports/product-media-store';
import { ProductMediaError } from '../server/src/modules/product-media/domain/errors';
import type { ProductMediaRole } from '../server/src/modules/product-media/domain/model';
import { StatusMemoryStore } from './database/product-media-memory-store';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import {
  CloudinaryMediaBlobStore,
  type CloudinaryClient,
  type CloudinaryMediaBlobStoreOptions,
  type CloudinaryDestroyOptions,
  type CloudinaryPrivateDownloadOptions,
  type CloudinaryUploadOptions,
} from '../server/src/modules/product-media/adapters/outbound/storage/cloudinary-media-blob-store';

const OWNER_A = '00000000-0000-4000-8000-00000000000a';
const TOKEN_A = 'cloudinary-product-media-owner-a-token';
const FAKE_SECRET = 'cloudinary-fake-secret-never-leak-999';

interface StoredCloudinaryItem {
  readonly bytes: Buffer;
  readonly format: string;
  readonly version: number;
  readonly options: CloudinaryUploadOptions;
}

class FakeCloudinaryClient implements CloudinaryClient {
  readonly items = new Map<string, StoredCloudinaryItem>();
  readonly uploads: Array<{ options: CloudinaryUploadOptions; sizeBytes: number }> = [];
  readonly downloads: Array<{ publicId: string; format: string; options: CloudinaryPrivateDownloadOptions }> = [];
  readonly destroys: Array<{ publicId: string; options: CloudinaryDestroyOptions }> = [];

  uploadError: unknown = undefined;
  destroyError: unknown = undefined;
  destroyResultOverride: string | undefined = undefined;
  fetchStatusOverride: number | undefined = undefined;
  fetchError: unknown = undefined;
  private nextVersion = 1731000001;

  async uploadStream(options: CloudinaryUploadOptions, bytes: Buffer) {
    this.uploads.push({ options: { ...options }, sizeBytes: bytes.byteLength });
    if (this.uploadError !== undefined) {
      throw this.uploadError;
    }
    const version = this.nextVersion++;
    const format = 'png';
    this.items.set(options.public_id, {
      bytes: Buffer.from(bytes),
      format,
      version,
      options: { ...options },
    });
    return {
      public_id: options.public_id,
      bytes: bytes.byteLength,
      format,
      version,
    };
  }

  privateDownloadUrl(publicId: string, format: string, options: CloudinaryPrivateDownloadOptions): string {
    this.downloads.push({ publicId, format, options: { ...options } });
    return `https://api.cloudinary.test/v1_1/fake-cloud/image/download?public_id=${encodeURIComponent(publicId)}&format=${encodeURIComponent(format)}&expires_at=${options.expires_at}&signature=signed-${FAKE_SECRET}`;
  }

  async destroy(publicId: string, options: CloudinaryDestroyOptions): Promise<{ result?: string }> {
    this.destroys.push({ publicId, options: { ...options } });
    if (this.destroyError !== undefined) {
      throw this.destroyError;
    }
    if (this.destroyResultOverride !== undefined) {
      return { result: this.destroyResultOverride };
    }
    const existed = this.items.delete(publicId);
    return { result: existed ? 'ok' : 'not found' };
  }

  readonly fetchBytes = async (url: string): Promise<{ status: number; bytes: Buffer }> => {
    if (this.fetchError !== undefined) {
      throw this.fetchError;
    }
    if (this.fetchStatusOverride !== undefined) {
      return { status: this.fetchStatusOverride, bytes: Buffer.from('upstream failure') };
    }
    const parsed = new URL(url);
    const publicId = parsed.searchParams.get('public_id') ?? '';
    const item = this.items.get(publicId);
    if (!item) {
      return { status: 404, bytes: Buffer.alloc(0) };
    }
    return { status: 200, bytes: Buffer.from(item.bytes) };
  };
}

class MemoryStore implements ProductMediaStore {
  readonly owners = new Map<string, string>();
  readonly products = new Map<string, ProductRecord>();
  readonly media = new Map<string, MediaRecord>();
  readonly pending = new Map<string, PendingAssetRecord>();
  readonly ready = new Set<string>();
  readonly readyMetadata = new Map<string, Record<string, unknown>>();
  failTransaction = false;
  private queue: Promise<unknown> = Promise.resolve();

  seed(owner: string): { projectId: string; productId: string } {
    const projectId = randomUUID();
    const productId = randomUUID();
    this.owners.set(projectId, owner);
    this.products.set(productId, { id: productId, projectId, price: undefined, updatedAt: new Date('2026-11-08T00:00:00.000Z') });
    return { projectId, productId };
  }

  async findOwnedProduct(owner: string, projectId: string): Promise<ProductRecord | undefined> {
    if (this.owners.get(projectId) !== owner) return undefined;
    return [...this.products.values()].find(product => product.projectId === projectId);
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
    if (this.failTransaction) {
      this.failTransaction = false;
      return Promise.reject(new Error('simulated DB commit failure after upload'));
    }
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

  async markAssetReady(assetId: string, metadata?: Record<string, unknown>): Promise<void> {
    this.ready.add(assetId);
    if (metadata) this.readyMetadata.set(assetId, metadata);
  }

  async setMediaRole(mediaId: string, role: ProductMediaRole): Promise<void> {
    const record = this.media.get(mediaId);
    if (record) this.media.set(mediaId, { ...record, role });
  }

  async removeMediaAndMarkAssetDeleted(mediaId: string, assetId: string): Promise<void> {
    this.media.delete(mediaId);
    this.pending.delete(assetId);
    this.ready.delete(assetId);
    this.readyMetadata.delete(assetId);
  }

  async lockNextOrphanedAsset(): Promise<undefined> { return undefined; }
  async deleteOrphanedAsset(): Promise<void> { /* sweeping is covered by PMS-HD / PMD-HD */ }
  async recordPurgeFailure(): Promise<void> { /* sweeping is covered by PMS-HD / PMD-HD */ }
}

function captureLogger(): ProductMediaLogger & { entries: Array<{ event: string; fields?: Record<string, unknown> }> } {
  const entries: Array<{ event: string; fields?: Record<string, unknown> }> = [];
  return {
    entries,
    warn: (event, fields) => {
      entries.push({ event, fields });
    },
  };
}

function createHarness(environment = 'dev') {
  const store = new MemoryStore();
  const fakeClient = new FakeCloudinaryClient();
  const blobs = new CloudinaryMediaBlobStore({
    cloudName: 'fake-cloud',
    apiKey: 'fake-api-key',
    apiSecret: FAKE_SECRET,
    environment,
    client: fakeClient,
    fetchBytes: fakeClient.fetchBytes,
    now: () => new Date('2026-11-08T12:00:00.000Z'),
  });
  const logger = captureLogger();
  let tick = 0;
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(Date.UTC(2026, 10, 8, 12, 0, tick++)),
    logger,
    blobProvider: 'cloudinary',
    storageEnvironment: environment,
  });
  const app = buildFastifyApp(
    { productProfile: {} as ProductProfileApplicationService, productMedia: service },
    new Map([[TOKEN_A, OWNER_A]]),
    false,
    undefined,
    { documentation: false },
  );
  return { app, store, blobs, fakeClient, service, logger };
}

async function tinyPng(): Promise<Buffer> {
  return sharp({ create: { width: 4, height: 3, channels: 3, background: { r: 220, g: 80, b: 120 } } }).png().toBuffer();
}

function multipartPng(idempotencyKey: string, data: Buffer) {
  const boundary = '----recutCloudinaryBoundary' + randomUUID().replace(/-/g, '');
  const payload = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="bottle.png"\r\nContent-Type: image/png\r\n\r\n`,
      'utf8',
    ),
    data,
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  ]);
  return {
    headers: {
      authorization: `Bearer ${TOKEN_A}`,
      'idempotency-key': idempotencyKey,
      'content-type': `multipart/form-data; boundary=${boundary}`,
    },
    payload,
  };
}

describe('PMC-AD-001 Cloudinary upload options and public_id naming', () => {
  it('uploads with resource_type="image", type="authenticated", overwrite=false, public_id=recut/<env>/<projectId>/<mediaId> and no eager transformations', async () => {
    const { store, fakeClient, service } = createHarness('staging');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();

    const result = await service.upload(OWNER_A, projectId, {
      idempotencyKey: 'pmc-ad-001',
      bytes: png,
      originalFilename: 'bottle.png',
    });

    assert.equal(fakeClient.uploads.length, 1);
    const uploadCall = fakeClient.uploads[0]!;
    const expectedPublicId = `recut/staging/${projectId}/${result.media.id}`;
    assert.deepEqual(uploadCall.options, {
      resource_type: 'image',
      type: 'authenticated',
      overwrite: false,
      public_id: expectedPublicId,
      timeout: 30_000,
    });
    assert.equal('eager' in uploadCall.options, false);
    assert.equal('transformation' in uploadCall.options, false);

    const pendingRecord = store.pending.get(store.media.get(result.media.id)!.assetId);
    assert.ok(pendingRecord);
    assert.equal(pendingRecord.provider, 'cloudinary');
    assert.equal(pendingRecord.storageKey, expectedPublicId);
    assert.deepEqual(store.readyMetadata.get(pendingRecord.id), {
      provider: 'cloudinary',
      publicId: expectedPublicId,
      version: 1731000001,
    });
  });
});

describe('PMC-AD-002 Cloudinary authenticated read via short-lived signed URL proxy', () => {
  it('fetches private bytes server-side with a short-lived signed URL and proxies via GET /api/v1/product-media/{id}/content without leaking secrets', async () => {
    const { app, store, fakeClient, service, logger } = createHarness('dev');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();

    const upload = await service.upload(OWNER_A, projectId, {
      idempotencyKey: 'pmc-ad-002',
      bytes: png,
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/product-media/${upload.media.id}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(Buffer.compare(response.rawPayload, png), 0);
    assert.equal(fakeClient.downloads.length, 1);
    const download = fakeClient.downloads[0]!;
    assert.equal(download.publicId, `recut/dev/${projectId}/${upload.media.id}`);
    assert.equal(download.format, 'png');
    assert.equal(download.options.resource_type, 'image');
    assert.equal(download.options.type, 'authenticated');
    const nowEpoch = Math.floor(new Date('2026-11-08T12:00:00.000Z').getTime() / 1000);
    assert.ok(download.options.expires_at > nowEpoch && download.options.expires_at <= nowEpoch + 300);

    const headersText = JSON.stringify(response.headers);
    assert.equal(headersText.includes(FAKE_SECRET), false);
    assert.equal(headersText.includes('api.cloudinary'), false);
    assert.equal(JSON.stringify(logger.entries).includes(FAKE_SECRET), false);

    // Missing upstream blob maps to MediaBlobNotFoundError / 404 NOT_FOUND
    fakeClient.items.clear();
    const missingResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/product-media/${upload.media.id}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(missingResponse.statusCode, 404);
    assert.equal(missingResponse.json().code, 'NOT_FOUND');
  });
});

describe('PMC-AD-003 Cloudinary idempotent delete', () => {
  it('calls uploader.destroy with resource_type="image", type="authenticated", invalidate=true and treats "not found" as success', async () => {
    const { blobs, fakeClient } = createHarness('dev');
    const png = await tinyPng();
    const key = 'recut/dev/proj-1/media-1';

    await blobs.put(key, png, 'image/png');
    await blobs.delete(key);
    // Second delete returns { result: 'not found' } from FakeCloudinaryClient and must also succeed
    await blobs.delete(key);

    assert.equal(fakeClient.destroys.length, 2);
    for (const call of fakeClient.destroys) {
      assert.equal(call.publicId, key);
      assert.deepEqual(call.options, {
        resource_type: 'image',
        type: 'authenticated',
        invalidate: true,
        timeout: 30_000,
      });
    }
  });
});

describe('PMC-AD-004 Cloudinary upload failure and Free Plan limit mapping', () => {
  it('maps general Cloudinary upload failure to 503 STORAGE_UNAVAILABLE with no product_media row or persisted pending asset', async () => {
    const { app, store, fakeClient } = createHarness('dev');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();
    fakeClient.uploadError = Object.assign(new Error(`Cloudinary upstream timeout (secret=${FAKE_SECRET})`), { http_code: 502 });

    const req = multipartPng('pmc-ad-004-503', png);
    const response = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: req.headers,
      payload: req.payload,
    });

    assert.equal(response.statusCode, 503);
    assert.equal(response.json().code, 'STORAGE_UNAVAILABLE');
    assert.equal(response.body.includes(FAKE_SECRET), false);
    assert.equal(store.media.size, 0);
    assert.equal(store.pending.size, 0);
  });

  it('maps Cloudinary Free Plan image size rejection to 413 MEDIA_TOO_LARGE and invalid image rejection to 415 UNSUPPORTED_MEDIA_TYPE', async () => {
    const { app, store, fakeClient } = createHarness('dev');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();

    fakeClient.uploadError = Object.assign(
      new Error('File size too large. Got 10485760. Maximum is 10000000.'),
      { http_code: 400 },
    );
    const reqTooLarge = multipartPng('pmc-ad-004-413', png);
    const tooLargeResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: reqTooLarge.headers,
      payload: reqTooLarge.payload,
    });
    assert.equal(tooLargeResponse.statusCode, 413);
    assert.equal(tooLargeResponse.json().code, 'MEDIA_TOO_LARGE');
    assert.equal(store.media.size, 0);
    assert.equal(store.pending.size, 0);

    fakeClient.uploadError = Object.assign(
      new Error('Invalid image file'),
      { http_code: 400 },
    );
    const reqInvalid = multipartPng('pmc-ad-004-415', png);
    const invalidImageResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: reqInvalid.headers,
      payload: reqInvalid.payload,
    });
    assert.equal(invalidImageResponse.statusCode, 415);
    assert.equal(invalidImageResponse.json().code, 'UNSUPPORTED_MEDIA_TYPE');
    assert.equal(store.media.size, 0);
    assert.equal(store.pending.size, 0);
  });
});

describe('PMC-AD-005 Compensating Cloudinary delete on DB commit failure', () => {
  it('deletes the uploaded Cloudinary asset when the DB commit fails after upload and logs without secrets if cleanup fails', async () => {
    const { store, fakeClient, service, logger } = createHarness('dev');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();

    store.failTransaction = true;
    await assert.rejects(
      service.upload(OWNER_A, projectId, { idempotencyKey: 'pmc-ad-005-ok', bytes: png }),
      /simulated DB commit failure after upload/,
    );
    assert.equal(fakeClient.uploads.length, 1);
    assert.equal(fakeClient.destroys.length, 1);
    assert.equal(fakeClient.destroys[0]!.publicId, fakeClient.uploads[0]!.options.public_id);
    assert.equal(fakeClient.items.size, 0);
    assert.equal(store.media.size, 0);
    assert.equal(store.pending.size, 0);

    // Now test when compensating destroy also fails: must log media_blob_cleanup_failed without secrets
    store.failTransaction = true;
    fakeClient.destroyError = new Error(`destroy failed with secret ${FAKE_SECRET}`);
    await assert.rejects(
      service.upload(OWNER_A, projectId, { idempotencyKey: 'pmc-ad-005-cleanup-err', bytes: png }),
      /simulated DB commit failure after upload/,
    );
    assert.equal(logger.entries.some(entry => entry.event === 'media_blob_cleanup_failed'), true);
    assert.equal(JSON.stringify(logger.entries).includes(FAKE_SECRET), false);
  });
});

describe('PMC-AD-006 Delete order and orphan retry marker when Cloudinary delete fails after DB commit', () => {
  it('commits DB row removal before Cloudinary destroy and records media_blob_orphaned retry marker when destroy fails', async () => {
    const { store, fakeClient, service, logger } = createHarness('dev');
    const { projectId } = store.seed(OWNER_A);
    const png = await tinyPng();

    const upload = await service.upload(OWNER_A, projectId, {
      idempotencyKey: 'pmc-ad-006',
      bytes: png,
    });
    const assetId = store.media.get(upload.media.id)!.assetId;
    const expectedPublicId = `recut/dev/${projectId}/${upload.media.id}`;

    fakeClient.destroyError = new Error(`cloudinary destroy network error (${FAKE_SECRET})`);
    await service.delete(OWNER_A, upload.media.id);

    assert.equal(store.media.has(upload.media.id), false, 'DB row must be removed before blob delete');
    const orphanLog = logger.entries.find(entry => entry.event === 'media_blob_orphaned');
    assert.ok(orphanLog, 'expected media_blob_orphaned log entry');
    assert.deepEqual(orphanLog.fields, {
      mediaId: upload.media.id,
      assetId,
      storageKey: expectedPublicId,
      provider: 'cloudinary',
      retryPending: true,
    });
    assert.equal(JSON.stringify(logger.entries).includes(FAKE_SECRET), false);
  });
});

describe('PMC-AD-007 Secret hygiene across upload, read and delete errors', () => {
  it('strips API secret and signed URL query strings from thrown errors', async () => {
    const { blobs, fakeClient } = createHarness('dev');
    const png = await tinyPng();
    const key = 'recut/dev/proj-sec/media-sec';

    fakeClient.uploadError = new Error(`Upload failed at https://api.cloudinary.com?api_secret=${FAKE_SECRET}`);
    await assert.rejects(
      blobs.put(key, png, 'image/png'),
      (error: unknown) => error instanceof Error && !error.message.includes(FAKE_SECRET),
    );
    fakeClient.uploadError = undefined;

    await blobs.put(key, png, 'image/png');
    fakeClient.fetchError = new Error(`Fetch failed for https://api.cloudinary.test/v1_1/fake-cloud/image/download?signature=${FAKE_SECRET}`);
    await assert.rejects(
      blobs.get(key, 'image/png'),
      (error: unknown) => error instanceof Error
        && !error.message.includes(FAKE_SECRET)
        && !error.message.includes('signature='),
    );
    fakeClient.fetchError = undefined;

    fakeClient.destroyResultOverride = 'error';
    await assert.rejects(
      blobs.delete(key),
      (error: unknown) => error instanceof Error && !error.message.includes(FAKE_SECRET),
    );
  });
});

// BE-PRODUCT-MEDIA-03 hardening cases (fake Cloudinary client, fake clock, status-aware in-memory store).
const SDK_TIMEOUT_ERROR = { message: 'Request Timeout', http_code: 499, name: 'TimeoutError' };
const SIGNED_URL = 'https://api.cloudinary.test/v1_1/fake-cloud/image/download?public_id=x&signature=sig-abc';

type FetchImpl = NonNullable<CloudinaryMediaBlobStoreOptions['fetchBytes']>;

function hardeningHarness(overrides: Partial<CloudinaryMediaBlobStoreOptions> = {}) {
  const store = new StatusMemoryStore();
  const fakeClient = new FakeCloudinaryClient();
  const clock = { now: new Date('2026-11-08T12:00:00.000Z') };
  const state: { fetchImpl: FetchImpl } = { fetchImpl: fakeClient.fetchBytes };
  const blobs = new CloudinaryMediaBlobStore({
    cloudName: 'fake-cloud',
    apiKey: 'fake-api-key',
    apiSecret: FAKE_SECRET,
    environment: 'dev',
    client: fakeClient,
    fetchBytes: (url, init) => state.fetchImpl(url, init),
    now: () => new Date(clock.now),
    ...overrides,
  });
  const logger = captureLogger();
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(clock.now), logger, blobProvider: 'cloudinary', storageEnvironment: 'dev',
  });
  return { store, fakeClient, blobs, logger, service, clock, state };
}

describe('PMC-HD-001 upload timeout', () => {
  it('maps an SDK request timeout to STORAGE_UNAVAILABLE, passes the configured timeout and leaves a failed row for the sweeper', async () => {
    const { store, fakeClient, logger, service, clock } = hardeningHarness();
    const { projectId } = store.seed(OWNER_A);
    fakeClient.uploadError = SDK_TIMEOUT_ERROR;
    fakeClient.destroyError = SDK_TIMEOUT_ERROR;

    await assert.rejects(
      service.upload(OWNER_A, projectId, { idempotencyKey: 'pmc-hd-001', bytes: await tinyPng() }),
      (error: unknown) => error instanceof ProductMediaError && error.code === 'STORAGE_UNAVAILABLE'
        && !error.message.includes(FAKE_SECRET),
    );
    assert.equal(fakeClient.uploads[0]!.options.timeout, 30_000);
    assert.equal(fakeClient.destroys[0]!.options.timeout, 30_000, 'the best-effort cleanup is bounded too');
    assert.deepEqual([...store.assets.values()].map(asset => asset.status), ['failed']);
    assert.equal(store.mediaRows.size, 0);

    fakeClient.destroyError = undefined;
    clock.now = new Date(clock.now.getTime() + 60_000);
    const result = await service.sweepOrphanedBlobs({ now: clock.now });
    assert.equal(result.purged, 1);
    assert.equal(store.assets.size, 0);
    assert.equal(fakeClient.destroys.length, 2, 'the sweeper retried the destroy');
    assert.equal(JSON.stringify(logger.entries).includes(FAKE_SECRET), false);
  });

  it('lets callers inject the upload and destroy timeouts', async () => {
    const { blobs, fakeClient } = hardeningHarness({ uploadTimeoutMs: 1234, destroyTimeoutMs: 4321 });
    await blobs.put('recut/dev/p/m', await tinyPng(), 'image/png');
    await blobs.delete('recut/dev/p/m');
    assert.equal(fakeClient.uploads[0]!.options.timeout, 1234);
    assert.equal(fakeClient.destroys[0]!.options.timeout, 4321);
  });
});

describe('PMC-HD-002 download timeout', () => {
  it('aborts the signed-URL fetch through an AbortSignal and surfaces a plain error that the service maps to 503', async () => {
    const { blobs, store, service, state } = hardeningHarness({ downloadTimeoutMs: 20 });
    const { projectId } = store.seed(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'pmc-hd-002', bytes: await tinyPng() });
    let seen: AbortSignal | undefined;
    state.fetchImpl = (_url, init) => new Promise((_resolve, reject) => {
      seen = init.signal;
      // AbortSignal.timeout timers are unref'd, so a referenced timer keeps this standalone test's event loop alive.
      const keepAlive = setTimeout(() => undefined, 5_000);
      init.signal.addEventListener('abort', () => {
        clearTimeout(keepAlive);
        reject(init.signal.reason);
      });
    });

    const key = store.assets.get(store.mediaRows.get(upload.media.id)!.assetId)!.storageKey;
    await assert.rejects(blobs.get(key, 'image/png'), (error: unknown) => error instanceof Error
      && /timed out/i.test(error.message) && !error.message.includes('https://') && !error.message.includes('signature=')
      && !error.message.includes(FAKE_SECRET));
    assert.ok(seen instanceof AbortSignal);
    assert.equal(seen.aborted, true, 'the fetch was aborted by the timeout');

    await assert.rejects(service.getContent(OWNER_A, upload.media.id),
      (error: unknown) => error instanceof ProductMediaError && error.code === 'STORAGE_UNAVAILABLE');
  });

  it('passes a live (not yet aborted) 15 second signal by default', async () => {
    const { blobs, store, service, state } = hardeningHarness();
    const { projectId } = store.seed(OWNER_A);
    const upload = await service.upload(OWNER_A, projectId, { idempotencyKey: 'pmc-hd-002-default', bytes: await tinyPng() });
    let signal: AbortSignal | undefined;
    state.fetchImpl = async (_url, init) => {
      signal = init.signal;
      return { status: 200, bytes: Buffer.from('ok') };
    };
    await blobs.get(store.assets.get(store.mediaRows.get(upload.media.id)!.assetId)!.storageKey, 'image/png');
    assert.ok(signal instanceof AbortSignal);
    assert.equal(signal.aborted, false);
  });
});

describe('PMC-HD-003 get() requires the media type', () => {
  it('throws a programming error without a supported mediaType and derives the format from it otherwise', async () => {
    const { blobs, fakeClient } = hardeningHarness();
    const key = 'recut/dev/p/m-format';
    await blobs.put(key, await tinyPng(), 'image/png');

    await assert.rejects((blobs as unknown as { get(key: string): Promise<Buffer> }).get(key),
      (error: unknown) => error instanceof Error && /mediaType/.test(error.message));
    await assert.rejects(blobs.get(key, 'image/gif'), (error: unknown) => error instanceof Error && /mediaType/.test(error.message));
    assert.equal(fakeClient.downloads.length, 0, 'no signed URL is generated for a programming error');

    await blobs.get(key, 'image/jpeg').catch(() => undefined);
    await blobs.get(key, 'image/webp').catch(() => undefined);
    await blobs.get(key, 'image/png');
    assert.deepEqual(fakeClient.downloads.map(call => call.format), ['jpg', 'webp', 'png']);
  });
});

describe('PMC-HD-004 no secrets or URLs on the new paths', () => {
  it('keeps the API secret, signed URLs and signatures out of thrown errors and logs for timeouts and sweeps', async () => {
    const { blobs, fakeClient, store, service, logger, state } = hardeningHarness();
    const leaky = (label: string) => ({
      error: { message: `${label} timeout calling ${SIGNED_URL}&api_secret=${FAKE_SECRET}`, http_code: 499, name: 'TimeoutError' },
    });
    const clean = (error: unknown) => error instanceof Error
      && !error.message.includes(FAKE_SECRET) && !error.message.includes('https://') && !error.message.includes('signature=')
      && !error.message.includes('api_secret');

    fakeClient.uploadError = leaky('upload');
    await assert.rejects(blobs.put('recut/dev/p/m-sec', await tinyPng(), 'image/png'), clean);
    fakeClient.uploadError = undefined;
    await blobs.put('recut/dev/p/m-sec', await tinyPng(), 'image/png');
    state.fetchImpl = async () => { throw new Error(`fetch failed ${SIGNED_URL}&api_secret=${FAKE_SECRET}`); };
    await assert.rejects(blobs.get('recut/dev/p/m-sec', 'image/png'), clean);
    fakeClient.destroyError = leaky('destroy');
    await assert.rejects(blobs.delete('recut/dev/p/m-sec'), clean);

    const asset = store.addAsset({ status: 'deleted', provider: 'cloudinary', createdAt: new Date('2026-11-08T00:00:00.000Z'),
      storageKey: 'recut/dev/p/m-sweep' });
    for (let attempt = 0; attempt < 10; attempt++) await service.sweepOrphanedBlobs({ now: new Date('2026-11-08T13:00:00.000Z') });
    assert.equal(store.assets.get(asset.id)?.status, 'deleted', 'a given-up row is kept');
    assert.ok(logger.entries.some(entry => entry.event === 'media_blob_purge_gave_up'));
    const logged = JSON.stringify(logger.entries);
    for (const forbidden of [FAKE_SECRET, 'https://', 'signature=', 'api_secret']) {
      assert.equal(logged.includes(forbidden), false, 'logs must not contain ' + forbidden);
    }
    assert.equal(JSON.stringify(store.assets.get(asset.id)!.metadata).includes(FAKE_SECRET), false);
  });
});

describe('PMC-LIVE-001 Opt-in live Cloudinary smoke test', () => {
  it(
    'uploads a tiny PNG, reads back identical bytes (SHA-256 equal), deletes, and confirms gone',
    { skip: process.env.RECUT_LIVE_CLOUDINARY !== '1' },
    async () => {
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
      const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
      assert.ok(cloudName, 'CLOUDINARY_CLOUD_NAME is required when RECUT_LIVE_CLOUDINARY=1');
      assert.ok(apiKey, 'CLOUDINARY_API_KEY is required when RECUT_LIVE_CLOUDINARY=1');
      assert.ok(apiSecret, 'CLOUDINARY_API_SECRET is required when RECUT_LIVE_CLOUDINARY=1');

      const store = new CloudinaryMediaBlobStore({
        cloudName,
        apiKey,
        apiSecret,
        environment: process.env.RECUT_ENV?.trim() || 'smoke',
      });
      const bytes = await tinyPng();
      const expectedSha256 = createHash('sha256').update(bytes).digest('hex');
      const key = `recut/${process.env.RECUT_ENV?.trim() || 'smoke'}/${randomUUID()}/${randomUUID()}`;

      const stored = await store.put(key, bytes, 'image/png');
      assert.equal(stored.key, key);
      assert.equal(stored.sizeBytes, bytes.byteLength);

      const downloaded = await store.get(key, 'image/png');
      const downloadedSha256 = createHash('sha256').update(downloaded).digest('hex');
      assert.equal(downloadedSha256, expectedSha256);

      await store.delete(key);
      await assert.rejects(store.get(key, 'image/png'), MediaBlobNotFoundError);
      // Idempotent second delete
      await store.delete(key);
    },
  );
});

describe('PMC-LIVE-002 Opt-in diagnostic: free-plan size boundary (10 MB decimal vs 10 MiB)', () => {
  it(
    'uploads a valid ~10,200,000-byte noise image and reports whether Cloudinary accepted or rejected it',
    {
      skip: process.env.RECUT_LIVE_CLOUDINARY !== '1' || process.env.RECUT_LIVE_CLOUDINARY_LARGE !== '1',
      timeout: 300_000,
    },
    async () => {
      const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
      const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
      const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
      assert.ok(cloudName, 'CLOUDINARY_CLOUD_NAME is required for the live diagnostic');
      assert.ok(apiKey, 'CLOUDINARY_API_KEY is required for the live diagnostic');
      assert.ok(apiSecret, 'CLOUDINARY_API_SECRET is required for the live diagnostic');

      // Uncompressed PNG of random pixels: about 10,224,000 bytes, between 10 MB (decimal) and 10 MiB.
      const width = 1800;
      const height = 1890;
      const bytes = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } })
        .png({ compressionLevel: 0, adaptiveFiltering: false }).toBuffer();
      assert.ok(bytes.byteLength > 10_000_000 && bytes.byteLength < 10_485_760,
        'fixture must sit between 10 MB decimal and 10 MiB, got ' + bytes.byteLength);
      const expectedSha256 = createHash('sha256').update(bytes).digest('hex');

      const environment = process.env.RECUT_ENV?.trim() || 'smoke';
      const store = new CloudinaryMediaBlobStore({
        cloudName, apiKey, apiSecret, environment,
        uploadTimeoutMs: 180_000, destroyTimeoutMs: 60_000, downloadTimeoutMs: 120_000,
      });
      const key = `recut/${environment}/${randomUUID()}/${randomUUID()}`;
      try {
        let outcome: 'accepted' | 'rejected-as-MEDIA_TOO_LARGE';
        try {
          await store.put(key, bytes, 'image/png');
          outcome = 'accepted';
        } catch (error) {
          if (error instanceof ProductMediaError && error.code === 'MEDIA_TOO_LARGE') {
            outcome = 'rejected-as-MEDIA_TOO_LARGE';
          } else {
            throw error;
          }
        }
        console.log(`PMC-LIVE-002 diagnostic: size=${bytes.byteLength} bytes (${(bytes.byteLength / 1_000_000).toFixed(3)} MB decimal, `
          + `${(bytes.byteLength / 1_048_576).toFixed(3)} MiB) outcome=${outcome}`);
        if (outcome === 'accepted') {
          const downloaded = await store.get(key, 'image/png');
          assert.equal(createHash('sha256').update(downloaded).digest('hex'), expectedSha256, 'SHA-256 round trip');
        }
      } finally {
        await store.delete(key).catch(() => undefined);
      }
    },
  );
});
