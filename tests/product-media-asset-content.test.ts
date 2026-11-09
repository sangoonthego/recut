import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import { ProductMediaService, type MediaBlobStore, type ProductMediaLogger, type StoredBlob } from '../server/src/modules/product-media';
import { MemoryMediaBlobStore } from '../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { MediaBlobNotFoundError } from '../server/src/modules/product-media/application/ports/media-blob-store';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { validateContract } from '../contracts/runtime';
import { StatusMemoryStore } from './database/product-media-memory-store';

// BE-ASSET-CONTENT-01 HTTP unit suite: ACB-BE-001..009. The route is served by the production adapter through
// buildFastifyApp; the store and blob store are in-process doubles of the ports.

const OWNER_A = '00000000-0000-4000-8000-0000000000a1';
const OWNER_B = '00000000-0000-4000-8000-0000000000b1';
const TOKEN_A = 'asset-content-owner-a-token-0001';
const TOKEN_B = 'asset-content-owner-b-token-0002';
const auth = (token: string) => ({ authorization: 'Bearer ' + token });
const url = (assetId: string) => `/api/v1/assets/${assetId}/content`;

/** Blob store whose reads can be tampered with or made to fail, to exercise the integrity and failure paths. */
class ControlledBlobStore implements MediaBlobStore {
  readonly inner = new MemoryMediaBlobStore();
  override: Buffer | undefined;
  failGet: Error | undefined;
  put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> { return this.inner.put(key, bytes, mediaType); }
  async get(key: string): Promise<Buffer> {
    if (this.failGet) throw this.failGet;
    if (this.override) return this.override;
    return this.inner.get(key);
  }
  delete(key: string): Promise<void> { return this.inner.delete(key); }
}

function harness() {
  const store = new StatusMemoryStore();
  const blobs = new ControlledBlobStore();
  const warnings: Array<{ event: string; details: Record<string, unknown> }> = [];
  const logger: ProductMediaLogger = { warn: (event, details) => { warnings.push({ event, details }); } };
  let tick = 0;
  const service = new ProductMediaService(store, blobs, new SharpImageInspector(), {
    now: () => new Date(Date.UTC(2026, 10, 9, 0, 0, tick++)), logger, blobProvider: 'memory',
  });
  const app = buildFastifyApp({ productProfile: {} as ProductProfileApplicationService, productMedia: service },
    new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]), false, undefined, { documentation: false });
  return { app, store, blobs, service, warnings };
}

async function png(red = 255): Promise<Buffer> {
  return sharp({ create: { width: 4, height: 3, channels: 3, background: { r: red, g: 10, b: 20 } } }).png().toBuffer();
}

async function seedImage(h: ReturnType<typeof harness>, owner = OWNER_A) {
  const { projectId } = h.store.seed(owner);
  const bytes = await png();
  const result = await h.service.upload(owner, projectId, { idempotencyKey: 'seed-' + randomUUID().slice(0, 8), bytes });
  const row = h.store.mediaRows.get(result.media.id)!;
  return { projectId, bytes, assetId: row.assetId, mediaId: result.media.id };
}

function expectError(response: { statusCode: number; json: () => unknown }, status: number, code: string) {
  assert.equal(response.statusCode, status, JSON.stringify(response.json()));
  const body = response.json() as { code: string };
  validateContract('Error', body);
  assert.equal(body.code, code);
}

describe('BE-ASSET-CONTENT-01: GET /api/v1/assets/:assetId/content', () => {
  it('ACB-BE-001: returns the original bytes with every documented header and a correct SHA-256 header', async () => {
    const h = harness();
    const { bytes, assetId } = await seedImage(h);
    const response = await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) });
    assert.equal(response.statusCode, 200);
    assert.ok(response.rawPayload.equals(bytes));
    const digest = createHash('sha256').update(response.rawPayload).digest('hex');
    assert.equal(response.headers['x-content-sha256'], digest);
    assert.match(String(response.headers['x-content-sha256']), /^[a-f0-9]{64}$/);
    assert.equal(response.headers.etag, `"sha256-${digest}"`);
    assert.equal(String(response.headers['content-type']).split(';')[0], 'image/png');
    assert.equal(response.headers['content-length'], String(bytes.byteLength));
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
  });

  it('ACB-BE-002: returns 401 without or with an invalid Bearer token', async () => {
    const h = harness();
    const { assetId } = await seedImage(h);
    expectError(await h.app.inject({ url: url(assetId) }), 401, 'UNAUTHORIZED');
    expectError(await h.app.inject({ url: url(assetId), headers: { authorization: 'Bearer not-a-real-token-value-0000' } }), 401, 'UNAUTHORIZED');
  });

  it('ACB-BE-003: malformed, unknown, foreign, non-ready and unreferenced assets are all 404 NOT_FOUND', async () => {
    const h = harness();
    const { assetId, mediaId } = await seedImage(h);
    const bodies: string[] = [];
    const probe = async (id: string, token = TOKEN_A) => {
      const response = await h.app.inject({ url: url(id), headers: auth(token) });
      expectError(response, 404, 'NOT_FOUND');
      const { code, message } = response.json() as { code: string; message: string };
      bodies.push(JSON.stringify({ code, message }));
    };
    await probe('not-a-uuid');
    await probe(randomUUID());
    await probe(assetId, TOKEN_B);
    for (const status of ['pending', 'failed', 'deleted'] as const) {
      h.store.assets.get(assetId)!.status = status;
      await probe(assetId);
    }
    h.store.assets.get(assetId)!.status = 'ready';
    const orphan = h.store.addAsset({ status: 'ready', createdAt: new Date(), projectId: h.store.mediaRows.get(mediaId)!.productId });
    await probe(orphan.id);
    h.store.assets.get(assetId)!.mediaType = 'image/png';
    h.store.assets.get(assetId)!.assetType = 'video';
    await probe(assetId);
    h.store.assets.get(assetId)!.assetType = 'image';
    assert.equal((await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) })).statusCode, 200);
    assert.ok(new Set(bodies).size === 1, 'every 404 carries the identical code and message');
  });

  it('ACB-BE-004: a missing blob is 404 and logs media_blob_missing', async () => {
    const h = harness();
    const { assetId } = await seedImage(h);
    h.blobs.failGet = new MediaBlobNotFoundError('k');
    expectError(await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) }), 404, 'NOT_FOUND');
    assert.ok(h.warnings.some(w => w.event === 'media_blob_missing'));
  });

  it('ACB-BE-005: a storage failure is 503 STORAGE_UNAVAILABLE', async () => {
    const h = harness();
    const { assetId } = await seedImage(h);
    h.blobs.failGet = new Error('upstream exploded');
    const response = await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) });
    expectError(response, 503, 'STORAGE_UNAVAILABLE');
    assert.ok(!response.body.includes('upstream exploded'));
  });

  it('ACB-BE-006: tampered bytes give 500 ASSET_INTEGRITY_FAILED and the bytes never reach the response', async () => {
    const h = harness();
    const { assetId, bytes } = await seedImage(h);
    const tampered = Buffer.from(bytes);
    tampered[tampered.length - 1] = tampered[tampered.length - 1]! ^ 0xff;
    h.blobs.override = tampered;
    const response = await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) });
    expectError(response, 500, 'ASSET_INTEGRITY_FAILED');
    assert.ok(!response.rawPayload.includes(tampered), 'tampered bytes must not be sent');
    assert.equal(response.headers['x-content-sha256'], undefined);
    assert.ok(h.warnings.some(w => w.event === 'media_integrity_mismatch'));
  });

  it('ACB-BE-007: a size mismatch with a matching digest still gives 500 ASSET_INTEGRITY_FAILED', async () => {
    const h = harness();
    const { assetId } = await seedImage(h);
    h.store.assets.get(assetId)!.sizeBytes += 1;
    const response = await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) });
    expectError(response, 500, 'ASSET_INTEGRITY_FAILED');
    assert.equal(response.headers['content-type']?.toString().startsWith('image/'), false);
  });

  it('ACB-BE-008: error bodies and captured warnings never contain storage keys, provider ids or the owner id', async () => {
    const h = harness();
    const { assetId, bytes } = await seedImage(h);
    const storageKey = h.store.assets.get(assetId)!.storageKey;
    const texts: string[] = [];
    h.blobs.override = Buffer.concat([bytes, Buffer.from([1])]);
    texts.push((await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) })).body);
    h.blobs.override = undefined;
    h.blobs.failGet = new MediaBlobNotFoundError(storageKey);
    texts.push((await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) })).body);
    h.blobs.failGet = new Error(`failed for ${storageKey} at https://res.cloudinary.com/x signed`);
    texts.push((await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) })).body);
    texts.push((await h.app.inject({ url: url(randomUUID()), headers: auth(TOKEN_B) })).body);
    texts.push(JSON.stringify(h.warnings));
    assert.ok(h.warnings.length >= 2);
    for (const text of texts) {
      for (const forbidden of ['recut/', 'storage_key', 'publicId', 'cloudinary', storageKey, OWNER_A, OWNER_B]) {
        assert.ok(!text.includes(forbidden), `must not contain ${forbidden}: ${text}`);
      }
    }
    const integrity = h.warnings.find(w => w.event === 'media_integrity_mismatch');
    assert.deepEqual(integrity?.details, { assetId });
  });

  it('ACB-BE-009: reading is read-only; store state is unchanged across repeated GETs', async () => {
    const h = harness();
    const { assetId } = await seedImage(h);
    const snapshot = () => JSON.stringify({
      assets: [...h.store.assets.entries()], media: [...h.store.mediaRows.entries()], blobs: h.blobs.inner.count(),
    });
    const before = snapshot();
    for (let i = 0; i < 3; i++) assert.equal((await h.app.inject({ url: url(assetId), headers: auth(TOKEN_A) })).statusCode, 200);
    await h.app.inject({ url: url(assetId), headers: auth(TOKEN_B) });
    assert.equal(snapshot(), before);
  });
});
