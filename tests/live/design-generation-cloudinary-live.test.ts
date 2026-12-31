import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, describe, it } from 'node:test';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { composeProductMedia } from '../../server/src/app/composition/product-media';
import { buildFastifyApp } from '../../server/src/fastify-app';
import type { RecutDatabase } from '../../server/src/infrastructure/database/client';
import {
  DesignDomainError,
  DesignMediaAdapter,
  sha256Hex,
  type DesignGenerationService,
} from '../../server/src/modules/design-generation';
import {
  CloudinaryMediaBlobStore,
  MediaBlobNotFoundError,
  ProductMediaService,
  type MediaAssetStatus,
  type MediaRecord,
  type NewMediaRow,
  type PendingAssetRecord,
  type ProductMediaRole,
  type ProductMediaStore,
  type ProductMediaTransaction,
  type ProductRecord,
} from '../../server/src/modules/product-media';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { ProductMediaError } from '../../server/src/modules/product-media/domain/errors';
import type { ProductProfileApplicationService } from '../../server/src/workflows/generate-product-profile/service';

const LIVE_OPT_IN = process.env.RECUT_RUN_LIVE_CLOUDINARY_TESTS === '1';

const OWNER_A = '00000000-0000-4000-8000-000000000a01';
const OWNER_B = '00000000-0000-4000-8000-000000000b02';
const TOKEN_A = 'i3a-live-cloudinary-owner-a-token';
const TOKEN_B = 'i3a-live-cloudinary-owner-b-token';

/**
 * Isolated in-memory ProductMediaStore for live Cloudinary storage verification.
 * Intentionally does NOT connect to PostgreSQL or shared Neon.
 */
class IsolatedInMemoryMediaStore implements ProductMediaStore {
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
    this.products.set(productId, {
      id: productId,
      projectId,
      price: undefined,
      updatedAt: new Date(),
    });
    return { projectId, productId };
  }

  async findOwnedProduct(owner: string, projectId: string): Promise<ProductRecord | undefined> {
    if (this.owners.get(projectId) !== owner) return undefined;
    return [...this.products.values()].find(p => p.projectId === projectId);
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
    return [...this.media.values()]
      .filter(record => record.productId === productId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.getTime() - b.createdAt.getTime());
  }

  async findMediaByIdempotencyKey(productId: string, idempotencyKey: string): Promise<MediaRecord | undefined> {
    return [...this.media.values()].find(r => r.productId === productId && r.idempotencyKey === idempotencyKey);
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
    return [...this.media.values()].find(r => r.productId === productId && r.role === 'hero')?.id;
  }

  async lockMedia(mediaId: string): Promise<MediaRecord | undefined> {
    return this.media.get(mediaId);
  }

  async insertMedia(row: NewMediaRow): Promise<void> {
    const asset = this.pending.get(row.assetId);
    if (!asset) throw new Error('Missing pending asset.');
    const status: MediaAssetStatus = this.ready.has(row.assetId) ? 'ready' : 'pending';
    this.media.set(row.id, {
      id: row.id,
      projectId: asset.projectId,
      productId: row.productId,
      assetId: row.assetId,
      role: row.role,
      sortOrder: row.sortOrder,
      idempotencyKey: row.idempotencyKey,
      mediaType: asset.mediaType,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      width: asset.width,
      height: asset.height,
      originalFilename: asset.originalFilename,
      assetStatus: status,
      storageKey: asset.storageKey,
      createdAt: row.createdAt,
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

  async lockNextOrphanedAsset(): Promise<undefined> {
    return undefined;
  }

  async deleteOrphanedAsset(): Promise<void> {
    return undefined;
  }

  async recordPurgeFailure(): Promise<void> {
    return undefined;
  }
}

function buildMultipartUpload(bytes: Buffer, filename: string, contentType: string, role?: string) {
  const boundary = `----recut-i3a-${randomUUID()}`;
  const chunks: Buffer[] = [];
  if (role) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="role"\r\n\r\n${role}\r\n`,
        'utf8',
      ),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
      'utf8',
    ),
  );
  chunks.push(bytes);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat(chunks),
  };
}

function requireLiveCloudinaryEnv(): {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
} {
  const mode = process.env.RECUT_MEDIA_STORAGE?.trim().toLowerCase();
  if (mode !== 'cloudinary') {
    throw new Error(`Expected RECUT_MEDIA_STORAGE=cloudinary for live verification (got '${mode || 'unset'}').`);
  }
  const missing: string[] = [];
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
  if (missing.length > 0) {
    throw new Error(`Missing required live Cloudinary environment variables: ${missing.join(', ')}`);
  }
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME!.trim(),
    apiKey: process.env.CLOUDINARY_API_KEY!.trim(),
    apiSecret: process.env.CLOUDINARY_API_SECRET!.trim(),
  };
}

function resolvePublicId(environment: string, storageKey: string): string {
  const trimmed = storageKey.trim().replace(/^\/+/, '');
  return trimmed.startsWith('recut/') ? trimmed : `recut/${environment}/${trimmed}`;
}

async function checkProviderResourceExists(
  creds: { readonly cloudName: string; readonly apiKey: string; readonly apiSecret: string },
  publicId: string,
): Promise<{ readonly exists: boolean; readonly httpCode: number; readonly deliveryType?: string; readonly resourceType?: string }> {
  try {
    const info = await cloudinary.api.resource(publicId, {
      resource_type: 'image',
      type: 'authenticated',
      cloud_name: creds.cloudName,
      api_key: creds.apiKey,
      api_secret: creds.apiSecret,
      secure: true,
    }) as { type?: string; resource_type?: string };
    return {
      exists: true,
      httpCode: 200,
      deliveryType: info.type,
      resourceType: info.resource_type,
    };
  } catch (error) {
    const err = error as { http_code?: number; error?: { http_code?: number } };
    const code = err.http_code ?? err.error?.http_code ?? 500;
    if (code === 404) {
      return { exists: false, httpCode: 404 };
    }
    throw error;
  }
}

describe('RECUT-DG-I3A: Live Cloudinary Storage Verification (opt-in)', { skip: !LIVE_OPT_IN }, () => {
  const runNamespace = `i3a-verify-${randomUUID().slice(0, 8)}`;
  const createdAssets: Array<{
    readonly label: string;
    readonly storageKey: string;
    readonly publicId: string;
    readonly mime: 'image/jpeg' | 'image/png';
  }> = [];
  const counters = { uploads: 0, reads: 0, retries: 0, deletions: 0 };

  let liveCreds: { readonly cloudName: string; readonly apiKey: string; readonly apiSecret: string };
  let liveBlobStore: CloudinaryMediaBlobStore;

  after(async () => {
    if (!liveBlobStore || !liveCreds) return;
    // Guaranteed cleanup for any remaining assets created during this run.
    for (const asset of createdAssets) {
      try {
        const check = await checkProviderResourceExists(liveCreds, asset.publicId);
        if (check.exists) {
          await liveBlobStore.delete(asset.storageKey);
          counters.deletions += 1;
        }
      } catch {
        // Best-effort safety net; primary deletion verification runs in DG-CLD-LIVE-05.
      }
    }
    console.log(
      '[RECUT-DG-I3A-SUMMARY]',
      JSON.stringify({
        runNamespace,
        counters,
        trackedAssets: createdAssets.map(a => ({
          label: a.label,
          publicId: a.publicId,
          mime: a.mime,
        })),
      }),
    );
  });

  it('DG-CLD-LIVE-01: selects CloudinaryMediaBlobStore at runtime, rejects invalid configs, and proves authenticated Cloudinary connectivity', async () => {
    liveCreds = requireLiveCloudinaryEnv();

    // Negative configuration checks (no network calls, no silent fallback to memory).
    assert.throws(
      () => composeProductMedia({} as RecutDatabase, { NODE_ENV: 'production' }),
      /RECUT_MEDIA_STORAGE is unset/,
    );
    assert.throws(
      () => composeProductMedia({} as RecutDatabase, { RECUT_MEDIA_STORAGE: 's3' }),
      /must be memory or cloudinary/,
    );
    assert.throws(
      () =>
        composeProductMedia({} as RecutDatabase, {
          RECUT_MEDIA_STORAGE: 'cloudinary',
          CLOUDINARY_CLOUD_NAME: 'redacted',
          CLOUDINARY_API_KEY: 'redacted',
        }),
      /CLOUDINARY_API_SECRET/,
    );

    // Real composition with live .env selects CloudinaryMediaBlobStore.
    const composed = composeProductMedia({} as RecutDatabase, {
      ...process.env,
      RECUT_ENV: runNamespace,
    });
    assert.ok(composed.blobStore instanceof CloudinaryMediaBlobStore);
    assert.equal(composed.storageEnvironment, runNamespace);
    liveBlobStore = composed.blobStore;

    // Authenticated provider connectivity check via Cloudinary Admin ping API.
    const ping = await cloudinary.api.ping({
      cloud_name: liveCreds.cloudName,
      api_key: liveCreds.apiKey,
      api_secret: liveCreds.apiSecret,
      secure: true,
    }) as { status?: string };
    assert.equal(ping.status, 'ok');
    console.log('[DG-CLD-LIVE-01]', JSON.stringify({ adapter: 'CloudinaryMediaBlobStore', runNamespace, pingStatus: ping.status }));
  });

  it('DG-CLD-LIVE-02..05: proves live original JPEG round-trip, access control, derivative normalization, synthetic PNG artifact delivery, fault mapping, and verified cleanup', async () => {
    liveCreds = requireLiveCloudinaryEnv();
    if (!liveBlobStore) {
      liveBlobStore = new CloudinaryMediaBlobStore({
        ...liveCreds,
        environment: runNamespace,
      });
    }

    const mediaStore = new IsolatedInMemoryMediaStore();
    const seeded = mediaStore.seed(OWNER_A);
    const productMediaService = new ProductMediaService(mediaStore, liveBlobStore, new SharpImageInspector(), {
      blobProvider: 'cloudinary',
      storageEnvironment: runNamespace,
    });
    const designMediaAdapter = new DesignMediaAdapter(mediaStore, liveBlobStore, {
      storageEnvironment: runNamespace,
    });

    // Artifact registry for authenticated GET /api/v1/design-artifacts/:artifactId/content
    const designArtifacts = new Map<string, {
      readonly ownerUserId: string;
      readonly storageKey: string;
      readonly mime: 'image/png';
      readonly expectedSha256: string;
      readonly filename: string;
    }>();

    const designService: DesignGenerationService = {
      async ensureDesignCampaign() { throw new Error('unused'); },
      async readDesignCampaign() { throw new Error('unused'); },
      async readDesignAdaptiveConfiguration() { throw new Error('unused'); },
      async saveDesignAdaptiveConfiguration() { throw new Error('unused'); },
      async readDesignAdaptivePlan() { throw new Error('unused'); },
      async createDesignAdaptivePlan() { throw new Error('unused'); },
      async confirmDesignAdaptivePlan() { throw new Error('unused'); },
      async readDesignProductIntelligence() { throw new Error('unused'); },
      async readDesignConfirmedProductIntelligence() { throw new Error('unused'); },
      async updateDesignDraft() { throw new Error('unused'); },
      async analyzeDesignProduct() { throw new Error('unused'); },
      async confirmDesignProduct() { throw new Error('unused'); },
      async reviseDesignProductProfile() { throw new Error('unused'); },
      async generateDesignCampaign() { throw new Error('unused'); },
      async generateDesignAdaptiveCampaign() { throw new Error('unused'); },
      async readDesignAdaptiveGenerationExecution() { throw new Error('unused'); },
      async previewDesignAdaptiveAssetRefinement() { throw new Error('unused'); },
      async refineDesignAdaptiveAsset() { throw new Error('unused'); },
      async selectDesignAdaptiveAssetVersion() { throw new Error('unused'); },
      async readDesignJob() { throw new Error('unused'); },
      async retryDesignJob() { throw new Error('unused'); },
      async cancelDesignJob() { throw new Error('unused'); },
      async regenerateDesignAsset() { throw new Error('unused'); },
      async reviewDesignAsset() { throw new Error('unused'); },
      async updateDesignContent() { throw new Error('unused'); },
      async regenerateDesignContent() { throw new Error('unused'); },
      async listDesignContentVersions() { throw new Error('unused'); },
      async generateDesignAdaptiveContent() { throw new Error('unused'); },
      async selectDesignContentVersion() { throw new Error('unused'); },
      async prepareDesignExport() { throw new Error('unused'); },
      async readDesignArtifact(ownerUserId, artifactId) {
        const entry = designArtifacts.get(artifactId);
        if (!entry || entry.ownerUserId !== ownerUserId) {
          throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        }
        counters.reads += 1;
        const bytes = await designMediaAdapter.readAndVerifyPrivateBlob({
          storageKey: entry.storageKey,
          mimeType: entry.mime,
          expectedSha256: entry.expectedSha256,
        });
        return {
          mime: entry.mime,
          sha256: entry.expectedSha256,
          bytes,
          filename: entry.filename,
        };
      },
    };

    const app = buildFastifyApp(
      {
        productProfile: {} as ProductProfileApplicationService,
        productMedia: productMediaService,
        designGeneration: designService,
      },
      new Map([
        [TOKEN_A, OWNER_A],
        [TOKEN_B, OWNER_B],
      ]),
      false,
      undefined,
      { documentation: false },
    );

    try {
      // =========================================================================
      // B & C & F (Product Media): Original JPEG upload, integrity, access control, HTTP delivery
      // =========================================================================
      const originalJpeg = await sharp({
        create: { width: 320, height: 240, channels: 3, background: { r: 196, g: 214, b: 202 } },
      })
        .jpeg({ quality: 90 })
        .toBuffer();
      const originalJpegSha = sha256Hex(originalJpeg);

      const multipart = buildMultipartUpload(originalJpeg, 'i3a-synthetic-original.jpg', 'image/jpeg', 'hero');
      const uploadRes = await app.inject({
        method: 'POST',
        url: `/api/v1/projects/${seeded.projectId}/product-media`,
        headers: {
          authorization: `Bearer ${TOKEN_A}`,
          'content-type': multipart.contentType,
          'idempotency-key': `i3a-orig-${runNamespace}`,
        },
        payload: multipart.payload,
      });
      assert.equal(uploadRes.statusCode, 201, `Upload failed: ${uploadRes.body}`);
      counters.uploads += 1;

      const uploadedMedia = uploadRes.json() as {
        id: string;
        mediaType: string;
        sizeBytes: number;
        sha256: string;
        width: number;
        height: number;
      };
      assert.equal(uploadedMedia.mediaType, 'image/jpeg');
      assert.equal(uploadedMedia.sizeBytes, originalJpeg.byteLength);
      assert.equal(uploadedMedia.sha256, originalJpegSha);

      const storedRecord = await mediaStore.findOwnedMedia(OWNER_A, uploadedMedia.id);
      assert.ok(storedRecord);
      const originalPublicId = resolvePublicId(runNamespace, storedRecord.storageKey);
      createdAssets.push({
        label: 'original-jpeg',
        storageKey: storedRecord.storageKey,
        publicId: originalPublicId,
        mime: 'image/jpeg',
      });

      // Verify provider metadata confirms resource_type=image & delivery type=authenticated.
      const providerMetaOrig = await checkProviderResourceExists(liveCreds, originalPublicId);
      assert.equal(providerMetaOrig.exists, true);
      assert.equal(providerMetaOrig.resourceType, 'image');
      assert.equal(providerMetaOrig.deliveryType, 'authenticated');

      // Authorized retrieval through DesignMediaAdapter.readOwnedMediaBytes (verifies exact SHA-256).
      counters.reads += 1;
      const ownedRead = await designMediaAdapter.readOwnedMediaBytes(OWNER_A, uploadedMedia.id);
      assert.ok(ownedRead);
      assert.equal(ownedRead.bytes.byteLength, originalJpeg.byteLength);
      assert.equal(sha256Hex(ownedRead.bytes), originalJpegSha);

      // Authorized HTTP delivery via GET /api/v1/product-media/:mediaId/content.
      counters.reads += 1;
      const httpOrigOk = await app.inject({
        method: 'GET',
        url: `/api/v1/product-media/${uploadedMedia.id}/content`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(httpOrigOk.statusCode, 200);
      assert.equal(httpOrigOk.headers['content-type'], 'image/jpeg');
      assert.equal(httpOrigOk.headers['cache-control'], 'private, no-store');
      assert.equal(httpOrigOk.headers['x-content-type-options'], 'nosniff');
      assert.equal(sha256Hex(httpOrigOk.rawPayload), originalJpegSha);

      // Application-level auth & ownership enforcement.
      const httpOrigNoAuth = await app.inject({
        method: 'GET',
        url: `/api/v1/product-media/${uploadedMedia.id}/content`,
      });
      assert.equal(httpOrigNoAuth.statusCode, 401);

      const httpOrigWrongOwner = await app.inject({
        method: 'GET',
        url: `/api/v1/product-media/${uploadedMedia.id}/content`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      });
      assert.equal(httpOrigWrongOwner.statusCode, 404);

      // Cloudinary-level access control checks (never print URLs or cloudName!).
      const directPublicRes = await fetch(
        `https://res.cloudinary.com/${liveCreds.cloudName}/image/upload/${originalPublicId}.jpg`,
      );
      const directAuthUnsignedRes = await fetch(
        `https://res.cloudinary.com/${liveCreds.cloudName}/image/authenticated/${originalPublicId}.jpg`,
      );
      const sdkAuth = {
        cloud_name: liveCreds.cloudName,
        api_key: liveCreds.apiKey,
        api_secret: liveCreds.apiSecret,
        secure: true,
      };
      const validSignedUrl = cloudinary.utils.private_download_url(originalPublicId, 'jpg', {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 60,
        ...sdkAuth,
      });
      const parsedSigned = new URL(validSignedUrl);
      const origSig = parsedSigned.searchParams.get('signature') ?? '';
      parsedSigned.searchParams.set('signature', `${origSig.slice(0, -1)}${origSig.endsWith('a') ? 'b' : 'a'}`);
      const tamperedSignedRes = await fetch(parsedSigned.toString());

      const expiredSignedUrl = cloudinary.utils.private_download_url(originalPublicId, 'jpg', {
        resource_type: 'image',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) - 60,
        ...sdkAuth,
      });
      const expiredSignedRes = await fetch(expiredSignedUrl);

      assert.notEqual(directPublicRes.status, 200, 'Direct public URL must not return 200 for authenticated asset');
      assert.notEqual(directAuthUnsignedRes.status, 200, 'Unsigned authenticated URL must not return 200');
      assert.notEqual(tamperedSignedRes.status, 200, 'Tampered signed download URL must not return 200');
      assert.notEqual(expiredSignedRes.status, 200, 'Expired signed download URL must not return 200');

      console.log(
        '[DG-CLD-LIVE-02]',
        JSON.stringify({
          mediaId: uploadedMedia.id,
          storageKey: storedRecord.storageKey,
          publicId: originalPublicId,
          resourceType: providerMetaOrig.resourceType,
          deliveryType: providerMetaOrig.deliveryType,
          mime: uploadedMedia.mediaType,
          originalBytes: originalJpeg.byteLength,
          retrievedBytes: httpOrigOk.rawPayload.byteLength,
          originalSha256: originalJpegSha,
          retrievedSha256: sha256Hex(httpOrigOk.rawPayload),
          shaMatch: sha256Hex(httpOrigOk.rawPayload) === originalJpegSha,
          accessControl: {
            httpAuthorized: httpOrigOk.statusCode,
            httpUnauthenticated: httpOrigNoAuth.statusCode,
            httpWrongOwner: httpOrigWrongOwner.statusCode,
            cloudinaryDirectUploadStatus: directPublicRes.status,
            cloudinaryDirectAuthUnsignedStatus: directAuthUnsignedRes.status,
            cloudinaryTamperedSignatureStatus: tamperedSignedRes.status,
            cloudinaryExpiredSignatureStatus: expiredSignedRes.status,
          },
        }),
      );

      // =========================================================================
      // D: Design Generation reference normalization & derivative Cloudinary storage
      // =========================================================================
      const derivative = await designMediaAdapter.normalizeAnalysisDerivative(ownedRead.bytes, 'image/jpeg');
      assert.equal(derivative.sourceSha256, originalJpegSha);
      assert.ok(derivative.width > 0 && derivative.width <= 1536);
      assert.ok(derivative.height > 0 && derivative.height <= 1536);
      assert.ok(derivative.sizeBytes > 0 && derivative.sizeBytes <= 2_097_152);
      assert.equal(sha256Hex(ownedRead.bytes), originalJpegSha, 'Source bytes must remain unchanged');

      const storedDeriv = await designMediaAdapter.storePrivateBlob({
        projectId: seeded.projectId,
        kind: 'DERIVATIVE',
        mime: derivative.mime,
        bytes: derivative.bytes,
        expectedSha256: derivative.derivativeSha256,
      });
      counters.uploads += 1;
      const derivPublicId = resolvePublicId(runNamespace, storedDeriv.storageKey);
      createdAssets.push({
        label: 'normalized-derivative',
        storageKey: storedDeriv.storageKey,
        publicId: derivPublicId,
        mime: derivative.mime as 'image/jpeg' | 'image/png',
      });

      counters.reads += 1;
      const readDerivBytes = await designMediaAdapter.readAndVerifyPrivateBlob({
        storageKey: storedDeriv.storageKey,
        mimeType: derivative.mime,
        expectedSha256: derivative.derivativeSha256,
      });
      assert.equal(readDerivBytes.byteLength, derivative.sizeBytes);
      assert.equal(sha256Hex(readDerivBytes), derivative.derivativeSha256);

      const derivProviderMeta = await checkProviderResourceExists(liveCreds, derivPublicId);
      assert.equal(derivProviderMeta.exists, true);
      assert.equal(derivProviderMeta.deliveryType, 'authenticated');

      console.log(
        '[DG-CLD-LIVE-03]',
        JSON.stringify({
          storageKey: storedDeriv.storageKey,
          publicId: derivPublicId,
          deliveryType: derivProviderMeta.deliveryType,
          mime: derivative.mime,
          width: derivative.width,
          height: derivative.height,
          sizeBytes: derivative.sizeBytes,
          sourceSha256: derivative.sourceSha256,
          derivativeSha256: derivative.derivativeSha256,
          retrievedSha256: sha256Hex(readDerivBytes),
          shaMatch: sha256Hex(readDerivBytes) === derivative.derivativeSha256,
        }),
      );

      // =========================================================================
      // E & F: Synthetic worker-output PNG fixture -> verify -> store -> HTTP deliver
      // =========================================================================
      const syntheticWorkerPng = await sharp({
        create: { width: 1024, height: 1024, channels: 4, background: { r: 220, g: 228, b: 235, alpha: 1 } },
      })
        .png({ compressionLevel: 9 })
        .toBuffer();
      const syntheticPngSha = sha256Hex(syntheticWorkerPng);

      const verifiedPng = await designMediaAdapter.verifyGeneratedImage(new Uint8Array(syntheticWorkerPng), {
        width: 1024,
        height: 1024,
        maxBytes: 16_777_216,
        expectedSha256: syntheticPngSha,
      });
      assert.equal(verifiedPng.mime, 'image/png');
      assert.equal(verifiedPng.width, 1024);
      assert.equal(verifiedPng.height, 1024);

      const storedPng = await designMediaAdapter.storePrivateBlob({
        projectId: seeded.projectId,
        kind: 'IMAGE',
        mime: 'image/png',
        bytes: new Uint8Array(syntheticWorkerPng),
        expectedSha256: syntheticPngSha,
      });
      counters.uploads += 1;
      const pngPublicId = resolvePublicId(runNamespace, storedPng.storageKey);
      createdAssets.push({
        label: 'synthetic-worker-png',
        storageKey: storedPng.storageKey,
        publicId: pngPublicId,
        mime: 'image/png',
      });

      const artifactId = randomUUID();
      designArtifacts.set(artifactId, {
        ownerUserId: OWNER_A,
        storageKey: storedPng.storageKey,
        mime: 'image/png',
        expectedSha256: syntheticPngSha,
        filename: 'i3a-synthetic-worker-output.png',
      });

      const httpArtOk = await app.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${artifactId}/content`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(httpArtOk.statusCode, 200);
      assert.equal(httpArtOk.headers['content-type'], 'image/png');
      assert.equal(httpArtOk.headers['cache-control'], 'private, no-store');
      assert.equal(httpArtOk.headers['x-content-type-options'], 'nosniff');
      assert.equal(httpArtOk.headers['x-content-sha256'], syntheticPngSha);
      assert.equal(httpArtOk.rawPayload.byteLength, syntheticWorkerPng.byteLength);
      assert.equal(sha256Hex(httpArtOk.rawPayload), syntheticPngSha);

      const httpArtNoAuth = await app.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${artifactId}/content`,
      });
      assert.equal(httpArtNoAuth.statusCode, 401);

      const httpArtWrongOwner = await app.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${artifactId}/content`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      });
      assert.equal(httpArtWrongOwner.statusCode, 404);

      const pngProviderMeta = await checkProviderResourceExists(liveCreds, pngPublicId);
      assert.equal(pngProviderMeta.exists, true);
      assert.equal(pngProviderMeta.deliveryType, 'authenticated');

      const pngDirectUnsigned = await fetch(
        `https://res.cloudinary.com/${liveCreds.cloudName}/image/authenticated/${pngPublicId}.png`,
      );
      assert.notEqual(pngDirectUnsigned.status, 200);

      console.log(
        '[DG-CLD-LIVE-04]',
        JSON.stringify({
          fixtureLabel: 'synthetic-worker-output-png (NOT real FLUX output)',
          artifactId,
          storageKey: storedPng.storageKey,
          publicId: pngPublicId,
          deliveryType: pngProviderMeta.deliveryType,
          mime: 'image/png',
          width: verifiedPng.width,
          height: verifiedPng.height,
          originalBytes: syntheticWorkerPng.byteLength,
          retrievedBytes: httpArtOk.rawPayload.byteLength,
          originalSha256: syntheticPngSha,
          retrievedSha256: sha256Hex(httpArtOk.rawPayload),
          shaMatch: sha256Hex(httpArtOk.rawPayload) === syntheticPngSha,
          accessControl: {
            httpAuthorized: httpArtOk.statusCode,
            httpUnauthenticated: httpArtNoAuth.statusCode,
            httpWrongOwner: httpArtWrongOwner.statusCode,
            cloudinaryDirectAuthUnsignedStatus: pngDirectUnsigned.status,
          },
        }),
      );

      // =========================================================================
      // G: Negative cases, deterministic fault injection, and verified cleanup
      // =========================================================================
      // 1. Live missing asset returns MediaBlobNotFoundError -> DESIGN_INTEGRITY_FAILED.
      counters.reads += 1;
      await assert.rejects(
        () => liveBlobStore.get(`recut/${runNamespace}/missing-${randomUUID()}`, 'image/png'),
        (err: unknown) => err instanceof MediaBlobNotFoundError,
      );
      counters.reads += 1;
      await assert.rejects(
        () =>
          designMediaAdapter.readAndVerifyPrivateBlob({
            storageKey: `recut/${runNamespace}/missing-${randomUUID()}`,
            mimeType: 'image/png',
            expectedSha256: syntheticPngSha,
          }),
        (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_INTEGRITY_FAILED',
      );

      // 2. Unsupported mediaType fails closed without provider call.
      await assert.rejects(
        () => liveBlobStore.get(storedPng.storageKey, 'application/pdf'),
        /supported mediaType/,
      );

      // 3. Deterministic provider fault injection (offline mock client): secret redaction & error mapping.
      const fakeSecret = 'synthetic-fault-injection-secret-xyz';
      const faultTooLarge = new CloudinaryMediaBlobStore({
        cloudName: 'fault-cloud',
        apiKey: 'fault-key',
        apiSecret: fakeSecret,
        client: {
          async uploadStream() {
            throw Object.assign(new Error('File size too large'), { http_code: 413 });
          },
          privateDownloadUrl() { return 'https://invalid.test'; },
          async destroy() { return { result: 'ok' }; },
        },
      });
      await assert.rejects(
        () => faultTooLarge.put('recut/fault/a', Buffer.from([1, 2, 3]), 'image/png'),
        (err: unknown) => err instanceof ProductMediaError && err.code === 'MEDIA_TOO_LARGE',
      );

      const faultSecretLeak = new CloudinaryMediaBlobStore({
        cloudName: 'fault-cloud',
        apiKey: 'fault-key',
        apiSecret: fakeSecret,
        client: {
          async uploadStream() {
            throw new Error(`Upstream 500 at https://api.cloudinary.test/v1?api_secret=${fakeSecret}`);
          },
          privateDownloadUrl() { return 'https://invalid.test'; },
          async destroy() { return { result: 'ok' }; },
        },
      });
      await assert.rejects(
        () => faultSecretLeak.put('recut/fault/b', Buffer.from([1, 2, 3]), 'image/png'),
        (err: unknown) =>
          err instanceof Error
          && !err.message.includes(fakeSecret)
          && err.message.includes('[REDACTED_URL]'),
      );

      // 4. Delete all 3 created live assets via ReCut storage abstractions and verify at provider.
      const deleteOriginalRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${uploadedMedia.id}`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(deleteOriginalRes.statusCode, 204);
      counters.deletions += 1;

      await designMediaAdapter.deletePrivateBlobIfUnpinned(storedDeriv.storageKey);
      counters.deletions += 1;

      await designMediaAdapter.deletePrivateBlobIfUnpinned(storedPng.storageKey);
      counters.deletions += 1;

      // Verify provider-level deletion via BOTH Admin API (resource 404) AND signed download (404).
      const cleanupVerification: Array<{
        readonly label: string;
        readonly publicId: string;
        readonly adminApiHttpCode: number;
        readonly signedDownloadNotFound: boolean;
      }> = [];
      for (const asset of createdAssets) {
        const providerCheck = await checkProviderResourceExists(liveCreds, asset.publicId);
        assert.equal(providerCheck.exists, false, `Expected ${asset.publicId} to be deleted at provider`);
        assert.equal(providerCheck.httpCode, 404);

        let signedNotFound = false;
        try {
          counters.reads += 1;
          await liveBlobStore.get(asset.storageKey, asset.mime);
        } catch (err) {
          signedNotFound = err instanceof MediaBlobNotFoundError;
        }
        assert.equal(signedNotFound, true, `Expected MediaBlobNotFoundError after deletion for ${asset.publicId}`);
        cleanupVerification.push({
          label: asset.label,
          publicId: asset.publicId,
          adminApiHttpCode: providerCheck.httpCode,
          signedDownloadNotFound: signedNotFound,
        });
      }

      console.log(
        '[DG-CLD-LIVE-05]',
        JSON.stringify({
          missingAssetHandled: true,
          faultInjectionHandled: true,
          secretRedacted: true,
          cleanupVerification,
        }),
      );
    } finally {
      await app.close();
    }
  });
});
