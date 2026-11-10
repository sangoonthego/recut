import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import { ProductMediaService, type MediaBlobStore, type ProductMediaLogger, type StoredBlob } from '../server/src/modules/product-media';
import type {
  MediaAssetStatus, MediaRecord, NewMediaRow, PendingAssetRecord, ProductMediaStore, ProductMediaTransaction, ProductRecord,
} from '../server/src/modules/product-media/application/ports/product-media-store';
import type { ProductMediaRole } from '../server/src/modules/product-media/domain/model';
import { MemoryMediaBlobStore } from '../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { validateContract } from '../contracts/runtime';

// BE-PRODUCT-MEDIA-01B HTTP legs: PMS-TC-001, 002, 003, 004, 005, 006, 007, 008, 009, 010 and 011.
// Routes are served by the production adapter through buildFastifyApp; the store is an in-process double of the
// port. PostgreSQL behavior and composeApp wiring are covered in tests/database/product-media-http.test.ts.

const OWNER_A = '00000000-0000-4000-8000-00000000000a';
const OWNER_B = '00000000-0000-4000-8000-00000000000b';
const TOKEN_A = 'product-media-http-owner-a-token-01';
const TOKEN_B = 'product-media-http-owner-b-token-02';
const KEY_HEADER = 'idempotency-key';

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
    this.products.set(productId, { id: productId, projectId, price: undefined, updatedAt: new Date('2026-11-07T00:00:00.000Z') });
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

class CountingBlobStore implements MediaBlobStore {
  readonly inner = new MemoryMediaBlobStore();
  failDelete = false;
  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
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

function harness(options: { deleteFails?: boolean } = {}) {
  const store = new MemoryStore();
  const blobs = new CountingBlobStore();
  blobs.failDelete = options.deleteFails ?? false;
  const logger = captureLogger();
  let tick = 0;
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(Date.UTC(2026, 10, 7, 0, 0, tick++)),
    logger,
    blobProvider: 'memory',
  });
  const app = buildFastifyApp({ productProfile: {} as ProductProfileApplicationService, productMedia: service },
    new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]), false, undefined, { documentation: false });
  return { app, store, blobs, service, logger };
}

async function fixtures() {
  const png = await sharp({ create: { width: 4, height: 3, channels: 3, background: { r: 255, g: 0, b: 0 } } }).png().toBuffer();
  const jpeg = await sharp({ create: { width: 5, height: 2, channels: 3, background: { r: 0, g: 255, b: 0 } } }).jpeg().toBuffer();
  const webp = await sharp({ create: { width: 6, height: 6, channels: 3, background: { r: 0, g: 0, b: 255 } } }).webp().toBuffer();
  const gif = Buffer.from('GIF89a' + '\u0000'.repeat(20), 'latin1');
  return { png, jpeg, webp, gif };
}

function auth(token: string): Record<string, string> {
  return { authorization: 'Bearer ' + token };
}

/** Builds a multipart/form-data body by hand so the test controls every part. */
function multipart(fields: Record<string, string>, file?: { name: string; filename: string; type: string; data: Buffer }) {
  const boundary = '----recutBoundary' + randomUUID().replace(/-/g, '');
  const chunks: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`, 'utf8'));
  }
  if (file) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\n`
      + `Content-Type: ${file.type}\r\n\r\n`, 'utf8'));
    chunks.push(file.data, Buffer.from('\r\n', 'utf8'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

function uploadRequest(projectId: string, token: string, key: string | undefined,
  file: { type: string; data: Buffer; filename?: string }, role?: ProductMediaRole) {
  const body = multipart(role === undefined ? {} : { role }, { name: 'file', filename: file.filename ?? 'image.bin', type: file.type, data: file.data });
  const headers: Record<string, string> = { ...body.headers, ...auth(token) };
  if (key !== undefined) headers[KEY_HEADER] = key;
  return { method: 'POST' as const, url: `/api/v1/projects/${projectId}/product-media`, headers, payload: body.payload };
}

function expectError(response: { statusCode: number; json: () => unknown }, status: number, code: string) {
  assert.equal(response.statusCode, status, 'status for ' + code + ': ' + JSON.stringify(response.json()));
  const body = response.json() as { code: string };
  validateContract('Error', body);
  assert.equal(body.code, code);
}

describe('PMS-TC-003 and PMS-TC-004 commercial price over HTTP', () => {
  it('returns no price before a PUT, stores and clears the price, and validates every response', async () => {
    const { app, store } = harness();
    const { projectId, productId } = store.seed(OWNER_A);
    const initial = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A) });
    assert.equal(initial.statusCode, 200);
    validateContract('ProductCommercial', initial.json());
    assert.equal(initial.json().price, undefined);
    assert.equal(initial.json().productId, productId);

    const put = await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A),
      payload: { price: { amount: 349000, currency: 'VND' } } });
    assert.equal(put.statusCode, 200);
    validateContract('ProductCommercial', put.json());
    assert.deepEqual(put.json().price, { amount: 349000, currency: 'VND' });

    const read = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A) });
    assert.deepEqual(read.json().price, { amount: 349000, currency: 'VND' });

    const cleared = await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A), payload: {} });
    assert.equal(cleared.statusCode, 200);
    assert.equal(cleared.json().price, undefined);
  });

  it('rejects invalid price bodies with 422 and leaves the stored price unchanged', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A),
      payload: { price: { amount: 10, currency: 'USD' } } });
    const invalid: Array<Record<string, unknown>> = [
      { price: { amount: -1, currency: 'VND' } },
      { price: { amount: 1.5, currency: 'VND' } },
      { price: { amount: 1, currency: 'vnd' } },
      { price: { amount: 1, currency: 'VND', extra: true } },
      { price: { amount: 1 } },
      { price: { amount: 1, currency: 'VND' }, unknown: 1 },
    ];
    for (const payload of invalid) {
      const response = await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A), payload });
      expectError(response, 422, 'VALIDATION_ERROR');
    }
    const read = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A) });
    assert.deepEqual(read.json().price, { amount: 10, currency: 'USD' });
  });
});

describe('PMS-TC-001 and PMS-TC-002 ownership and authentication over HTTP', () => {
  async function routes(store: MemoryStore, service: ProductMediaService) {
    const { projectId } = store.seed(OWNER_A);
    const { png } = await fixtures();
    const stored = await service.upload(OWNER_A, projectId, { idempotencyKey: 'scope-seed', bytes: png });
    return {
      projectId,
      mediaId: stored.media.id,
      all: [
        { method: 'GET' as const, url: `/api/v1/projects/${projectId}/product-commercial` },
        { method: 'PUT' as const, url: `/api/v1/projects/${projectId}/product-commercial`, payload: { price: { amount: 1, currency: 'VND' } } },
        { method: 'GET' as const, url: `/api/v1/projects/${projectId}/product-media` },
        { method: 'GET' as const, url: `/api/v1/product-media/${stored.media.id}/content` },
        { method: 'PUT' as const, url: `/api/v1/product-media/${stored.media.id}/role`, payload: { role: 'gallery' } },
        { method: 'DELETE' as const, url: `/api/v1/product-media/${stored.media.id}` },
      ],
    };
  }

  it('PMS-TC-002: returns 401 for every route without a valid Bearer token', async () => {
    const { app, store, service } = harness();
    const { all, projectId } = await routes(store, service);
    for (const route of [...all, { method: 'POST' as const, url: `/api/v1/projects/${projectId}/product-media` }]) {
      expectError(await app.inject(route), 401, 'UNAUTHORIZED');
      expectError(await app.inject({ ...route, headers: { authorization: 'Bearer not-a-real-token-value-0000' } }), 401, 'UNAUTHORIZED');
    }
  });

  it('PMS-TC-001: returns 404 for another owner, a missing resource or a malformed identifier on every route', async () => {
    const { app, store, service } = harness();
    const { all, projectId, mediaId } = await routes(store, service);
    const missing = randomUUID();
    const cases = [
      { method: 'GET' as const, url: `/api/v1/projects/${missing}/product-commercial` },
      { method: 'GET' as const, url: `/api/v1/product-media/${missing}/content` },
      { method: 'GET' as const, url: '/api/v1/projects/not-a-uuid/product-media' },
      { method: 'DELETE' as const, url: '/api/v1/product-media/not-a-uuid' },
      { method: 'PUT' as const, url: `/api/v1/product-media/${missing}/role`, payload: { role: 'gallery' } },
    ];
    for (const route of cases) {
      expectError(await app.inject({ ...route, headers: auth(TOKEN_B) }), 404, 'NOT_FOUND');
    }
    // Owner B's upload to owner A's project is NOT_FOUND once the request shape is valid.
    const png = (await fixtures()).png;
    expectError(await app.inject(uploadRequest(projectId, TOKEN_B, 'owner-b-upload', { type: 'image/png', data: png })), 404, 'NOT_FOUND');
    for (const route of all) {
      expectError(await app.inject({ ...route, headers: auth(TOKEN_B) }), 404, 'NOT_FOUND');
    }
    assert.ok(store.media.has(mediaId));
    assert.equal(store.media.get(mediaId)?.role, 'hero');
  });
});

describe('PMS-TC-005, PMS-TC-006 and PMS-TC-007 upload over HTTP', () => {
  it('returns 201 with contract-valid bodies; first image is hero, then gallery; sha256 of the original bytes', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg, webp } = await fixtures();

    const first = await app.inject(uploadRequest(projectId, TOKEN_A, 'http-png-1', { type: 'image/png', data: png, filename: 'C:\\pics\\front.png' }));
    assert.equal(first.statusCode, 201);
    validateContract('ProductMedia', first.json());
    assert.equal(first.json().role, 'hero');
    assert.equal(first.json().mediaType, 'image/png');
    assert.equal(first.json().originalFilename, 'front.png');
    assert.equal(first.json().sha256, createHash('sha256').update(png).digest('hex'));

    const second = await app.inject(uploadRequest(projectId, TOKEN_A, 'http-jpeg-2', { type: 'image/jpeg', data: jpeg }));
    const third = await app.inject(uploadRequest(projectId, TOKEN_A, 'http-webp-3', { type: 'image/webp', data: webp }));
    assert.equal(second.statusCode, 201);
    assert.equal(second.json().role, 'gallery');
    assert.equal(third.json().mediaType, 'image/webp');

    const list = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-media`, headers: auth(TOKEN_A) });
    assert.equal(list.statusCode, 200);
    validateContract('ProductMediaList', list.json());
    assert.equal(list.json().items.length, 3);
  });

  it('accepts an explicit role and rejects an invalid role field with 422', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg } = await fixtures();
    const hero = await app.inject(uploadRequest(projectId, TOKEN_A, 'explicit-hero', { type: 'image/png', data: png }, 'hero'));
    assert.equal(hero.statusCode, 201);
    const swap = await app.inject(uploadRequest(projectId, TOKEN_A, 'explicit-hero-2', { type: 'image/jpeg', data: jpeg }, 'hero'));
    assert.equal(swap.json().role, 'hero');
    const invalid = await app.inject(uploadRequest(projectId, TOKEN_A, 'bad-role', { type: 'image/png', data: png }, 'best' as ProductMediaRole));
    expectError(invalid, 422, 'VALIDATION_ERROR');
  });

  it('PMS-TC-005: rejects unsupported and unreadable images with 415 and stores nothing', async () => {
    const { app, store, blobs } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { gif } = await fixtures();
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'bad-gif', { type: 'image/gif', data: gif })), 415, 'UNSUPPORTED_MEDIA_TYPE');
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'bad-text', { type: 'image/png', data: Buffer.from('plain text') })),
      415, 'UNSUPPORTED_MEDIA_TYPE');
    expectError(await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...auth(TOKEN_A), 'idempotency-key': 'json-body', 'content-type': 'application/json' }, payload: { file: 'x' } }),
    415, 'UNSUPPORTED_MEDIA_TYPE');
    expectError(await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...auth(TOKEN_A), 'idempotency-key': 'text-plain', 'content-type': 'text/plain' }, payload: 'hello' }),
    415, 'UNSUPPORTED_MEDIA_TYPE');
    assert.equal(store.media.size, 0);
    assert.equal(blobs.size, 0);
  });

  it('PMS-TC-005: rejects an oversized upload with 413 MEDIA_TOO_LARGE, both by declared length and by file size', async () => {
    const { app, store, blobs } = harness();
    const { projectId } = store.seed(OWNER_A);
    const oversize = Buffer.alloc(10 * 1024 * 1024 + 1, 0);
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'too-big-file', { type: 'image/png', data: oversize })),
      413, 'MEDIA_TOO_LARGE');
    const huge = Buffer.alloc(12 * 1024 * 1024, 0);
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'too-big-length', { type: 'image/png', data: huge })),
      413, 'MEDIA_TOO_LARGE');
    assert.equal(store.media.size, 0);
    assert.equal(blobs.size, 0);
  });

  it('PMS-TC-005: requires Idempotency-Key with 400, and a file with 422', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png } = await fixtures();
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, undefined, { type: 'image/png', data: png })), 400, 'IDEMPOTENCY_KEY_REQUIRED');
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'bad key!', { type: 'image/png', data: png })), 400, 'IDEMPOTENCY_KEY_REQUIRED');

    const onlyRole = multipart({ role: 'gallery' });
    expectError(await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...onlyRole.headers, ...auth(TOKEN_A), [KEY_HEADER]: 'no-file' }, payload: onlyRole.payload }), 422, 'VALIDATION_ERROR');

    const extraField = multipart({ note: 'hello' }, { name: 'file', filename: 'a.png', type: 'image/png', data: png });
    expectError(await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...extraField.headers, ...auth(TOKEN_A), [KEY_HEADER]: 'extra-field' }, payload: extraField.payload }), 422, 'VALIDATION_ERROR');
    assert.equal(store.media.size, 0);
  });

  it('PMS-TC-006: returns 409 MEDIA_LIMIT_REACHED for an eleventh image and stores nothing extra', async () => {
    const { app, store, blobs, service } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png } = await fixtures();
    for (let index = 0; index < 10; index++) {
      await service.upload(OWNER_A, projectId, { idempotencyKey: 'limit-seed-' + index, bytes: Buffer.from(png) });
    }
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'limit-http', { type: 'image/png', data: png })),
      409, 'MEDIA_LIMIT_REACHED');
    assert.equal(store.media.size, 10);
    assert.equal(blobs.size, 10);
  });

  it('PMS-TC-007: replays the original resource for the same key and bytes, and conflicts for different bytes', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg } = await fixtures();
    const original = await app.inject(uploadRequest(projectId, TOKEN_A, 'http-replay', { type: 'image/png', data: png }));
    const replay = await app.inject(uploadRequest(projectId, TOKEN_A, 'http-replay', { type: 'image/png', data: png }));
    assert.equal(replay.statusCode, 201);
    assert.equal(replay.json().id, original.json().id);
    assert.equal(store.media.size, 1);
    expectError(await app.inject(uploadRequest(projectId, TOKEN_A, 'http-replay', { type: 'image/jpeg', data: jpeg })),
      409, 'IDEMPOTENCY_CONFLICT');
    assert.equal(store.media.size, 1);
  });
});

describe('PMS-TC-008 content delivery over HTTP', () => {
  it('streams the original bytes with the sniffed Content-Type and the required cache and sniffing headers', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg } = await fixtures();
    const pngUpload = await app.inject(uploadRequest(projectId, TOKEN_A, 'content-png', { type: 'image/png', data: png }));
    const jpegUpload = await app.inject(uploadRequest(projectId, TOKEN_A, 'content-jpeg', { type: 'image/jpeg', data: jpeg }));

    const pngResponse = await app.inject({ method: 'GET', url: `/api/v1/product-media/${pngUpload.json().id}/content`, headers: auth(TOKEN_A) });
    assert.equal(pngResponse.statusCode, 200);
    assert.equal(pngResponse.headers['content-type'], 'image/png');
    assert.equal(pngResponse.headers['cache-control'], 'private, no-store');
    assert.equal(pngResponse.headers['x-content-type-options'], 'nosniff');
    assert.ok(png.equals(pngResponse.rawPayload));

    const jpegResponse = await app.inject({ method: 'GET', url: `/api/v1/product-media/${jpegUpload.json().id}/content`, headers: auth(TOKEN_A) });
    assert.equal(jpegResponse.headers['content-type'], 'image/jpeg');
    assert.ok(jpeg.equals(jpegResponse.rawPayload));

    expectError(await app.inject({ method: 'GET', url: `/api/v1/product-media/${randomUUID()}/content`, headers: auth(TOKEN_A) }),
      404, 'NOT_FOUND');
  });
});

describe('PMS-TC-009 role changes over HTTP', () => {
  it('moves hero to another image in one step and rejects invalid roles with 422 and unknown media with 404', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg } = await fixtures();
    const hero = await app.inject(uploadRequest(projectId, TOKEN_A, 'role-hero', { type: 'image/png', data: png }));
    const other = await app.inject(uploadRequest(projectId, TOKEN_A, 'role-other', { type: 'image/jpeg', data: jpeg }));
    const swapped = await app.inject({ method: 'PUT', url: `/api/v1/product-media/${other.json().id}/role`, headers: auth(TOKEN_A),
      payload: { role: 'hero' } });
    assert.equal(swapped.statusCode, 200);
    validateContract('ProductMedia', swapped.json());
    assert.equal(swapped.json().role, 'hero');
    const list = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-media`, headers: auth(TOKEN_A) });
    const roles = new Map(list.json().items.map((item: { id: string; role: string }) => [item.id, item.role]));
    assert.equal(roles.get(hero.json().id), 'gallery');

    for (const payload of [{ role: 'best' }, {}, { role: 'hero', extra: 1 }]) {
      expectError(await app.inject({ method: 'PUT', url: `/api/v1/product-media/${other.json().id}/role`, headers: auth(TOKEN_A), payload }),
        422, 'VALIDATION_ERROR');
    }
    expectError(await app.inject({ method: 'PUT', url: `/api/v1/product-media/${randomUUID()}/role`, headers: auth(TOKEN_A),
      payload: { role: 'gallery' } }), 404, 'NOT_FOUND');
  });
});

describe('PMS-TC-010 delete over HTTP', () => {
  it('returns 204, removes the blob and row, never promotes a new hero, and then reports 404', async () => {
    const { app, store, blobs } = harness();
    const { projectId } = store.seed(OWNER_A);
    const { png, jpeg } = await fixtures();
    const hero = await app.inject(uploadRequest(projectId, TOKEN_A, 'del-hero', { type: 'image/png', data: png }));
    const gallery = await app.inject(uploadRequest(projectId, TOKEN_A, 'del-gallery', { type: 'image/jpeg', data: jpeg }));
    const heroKey = store.media.get(hero.json().id)!.storageKey;

    const deleted = await app.inject({ method: 'DELETE', url: `/api/v1/product-media/${hero.json().id}`, headers: auth(TOKEN_A) });
    assert.equal(deleted.statusCode, 204);
    assert.equal(deleted.body, '');
    assert.equal(blobs.inner.has(heroKey), false);
    const list = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-media`, headers: auth(TOKEN_A) });
    assert.deepEqual(list.json().items.map((item: { id: string; role: string }) => [item.id, item.role]),
      [[gallery.json().id, 'gallery']]);
    expectError(await app.inject({ method: 'GET', url: `/api/v1/product-media/${hero.json().id}/content`, headers: auth(TOKEN_A) }),
      404, 'NOT_FOUND');
    expectError(await app.inject({ method: 'DELETE', url: `/api/v1/product-media/${hero.json().id}`, headers: auth(TOKEN_A) }),
      404, 'NOT_FOUND');
  });

  it('still returns 204 when the blob deletion fails after the row is committed, and logs the orphan', async () => {
    const { app, store, logger } = harness({ deleteFails: true });
    const { projectId } = store.seed(OWNER_A);
    const { png } = await fixtures();
    const upload = await app.inject(uploadRequest(projectId, TOKEN_A, 'orphan-http', { type: 'image/png', data: png }));
    const response = await app.inject({ method: 'DELETE', url: `/api/v1/product-media/${upload.json().id}`, headers: auth(TOKEN_A) });
    assert.equal(response.statusCode, 204);
    assert.equal(store.media.has(upload.json().id), false, 'no row may point at a missing blob');
    assert.ok(logger.events.includes('media_blob_orphaned'));
  });
});

describe('PMS-TC-011 global JSON limit over HTTP', () => {
  it('keeps the 64 KiB JSON limit for routes other than the upload', async () => {
    const { app, store } = harness();
    const { projectId } = store.seed(OWNER_A);
    const padding = 'x'.repeat(70 * 1024);
    expectError(await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A),
      payload: { price: { amount: 1, currency: 'VND' }, padding } }), 413, 'BODY_TOO_LARGE');
    const upload = await app.inject(uploadRequest(projectId, TOKEN_A, 'limit-check', { type: 'image/png', data: (await fixtures()).png }));
    const mediaId = upload.json().id as string;
    expectError(await app.inject({ method: 'PUT', url: `/api/v1/product-media/${mediaId}/role`, headers: auth(TOKEN_A),
      payload: { role: 'gallery', padding } }), 413, 'BODY_TOO_LARGE');
  });
});
