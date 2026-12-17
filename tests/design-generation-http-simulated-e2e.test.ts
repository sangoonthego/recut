import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import {
  composeDesignGeneration,
  openDesignLocalProductMediaBlobStore,
  parseDesignGenerationFeatureConfig,
} from '../server/src/app/composition/design-generation';
import { buildFastifyApp } from '../server/src/fastify-app';
import {
  InMemoryCampaignJobRepository,
  InProcessWorkerLease,
  openLocalFileDesignDraftRepository,
  ProductMediaReaderAdapter,
  type ProjectProductReader,
} from '../server/src/modules/design-generation';
import {
  ProductMediaService,
  type MediaRecord,
  type NewMediaRow,
  type PendingAssetRecord,
  type ProductMediaStore,
  type ProductRecord,
} from '../server/src/modules/product-media';
import { SharpImageInspector } from '../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import {
  InMemoryDesignArtifactRepository,
  makeSyntheticJpeg,
} from './design-generation-campaign-fixtures.test';

const SYNTH_TOKEN = 'synth-s74c-http-sim-e2e-token-01234567';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

async function startSimulatedPythonMockWorker(stateFile: string): Promise<{
  readonly port: number;
  stop(): Promise<void>;
}> {
  const child = spawn('python', ['-B', RUNTIME_PY, 'mock', '--state', stateFile, '--port', '0'], {
    env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const port = await new Promise<number>((resolvePort, rejectPort) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      rejectPort(new Error(`Simulated worker startup timed out: ${stderr}`));
    }, 15_000);

    void (async () => {
      for await (const chunk of child.stdout) {
        stdout += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
        const match = /SIMULATED worker on loopback port (\d+)/.exec(stdout);
        if (match) {
          clearTimeout(timer);
          resolvePort(Number(match[1]));
          break;
        }
      }
    })();
    void (async () => {
      for await (const chunk of child.stderr) {
        stderr += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
      }
    })();
    child.on('exit', code => {
      clearTimeout(timer);
      rejectPort(new Error(`Simulated worker exited early (${code}): ${stderr}`));
    });
  });

  return {
    port,
    async stop(): Promise<void> {
      if (child.exitCode !== null) return;
      child.kill();
      await new Promise<void>(done => {
        const force = setTimeout(() => {
          child.kill('SIGKILL');
          done();
        }, 5_000);
        child.once('exit', () => {
          clearTimeout(force);
          done();
        });
      });
    },
  };
}

function createInMemoryProductMediaStore(projectId: string, productId: string, ownerUserId: string): ProductMediaStore {
  const product: ProductRecord = { id: productId, projectId, price: undefined, updatedAt: new Date() };
  const assetsMap = new Map<string, PendingAssetRecord & { status: 'pending' | 'ready' | 'failed' | 'deleted' }>();
  const mediaMap = new Map<string, MediaRecord>();

  const tx = {
    lockProduct: async (id: string) => (id === productId ? product : undefined),
    setProductPrice: async () => undefined,
    findMediaByIdempotencyKey: async (_pid: string, key: string) =>
      [...mediaMap.values()].find(m => m.idempotencyKey === key),
    countMedia: async () => mediaMap.size,
    findHeroMediaId: async () => [...mediaMap.values()].find(m => m.role === 'hero')?.id,
    setMediaRole: async (mediaId: string, role: MediaRecord['role']) => {
      const m = mediaMap.get(mediaId);
      if (m) mediaMap.set(mediaId, { ...m, role });
    },
    markAssetReady: async (assetId: string) => {
      const a = assetsMap.get(assetId);
      if (a) assetsMap.set(assetId, { ...a, status: 'ready' });
    },
    insertMedia: async (row: NewMediaRow) => {
      const a = assetsMap.get(row.assetId)!;
      mediaMap.set(row.id, {
        id: row.id,
        projectId: a.projectId,
        productId: row.productId,
        assetId: row.assetId,
        role: row.role,
        sortOrder: row.sortOrder,
        idempotencyKey: row.idempotencyKey,
        mediaType: a.mediaType,
        sizeBytes: a.sizeBytes,
        sha256: a.sha256,
        width: a.width,
        height: a.height,
        originalFilename: a.originalFilename,
        assetStatus: 'ready',
        storageKey: a.storageKey,
        createdAt: row.createdAt,
      });
    },
    findMediaForProduct: async (_pid: string, mediaId: string) => mediaMap.get(mediaId),
    lockMedia: async (mediaId: string) => mediaMap.get(mediaId),
    removeMediaAndMarkAssetDeleted: async (mediaId: string, assetId: string) => {
      mediaMap.delete(mediaId);
      const a = assetsMap.get(assetId);
      if (a) assetsMap.set(assetId, { ...a, status: 'deleted' });
    },
    lockNextOrphanedAsset: async () => undefined,
    deleteOrphanedAsset: async () => undefined,
    recordPurgeFailure: async () => undefined,
  };

  return {
    findOwnedProduct: async (uid, pid) => (uid === ownerUserId && pid === projectId ? product : undefined),
    hasOwnedProject: async (uid, pid) => uid === ownerUserId && pid === projectId,
    findOwnedMedia: async (uid, mid) => (uid === ownerUserId ? mediaMap.get(mid) : undefined),
    findOwnedMediaByAsset: async (uid, aid) =>
      uid === ownerUserId ? [...mediaMap.values()].find(m => m.assetId === aid) : undefined,
    listMedia: async () => [...mediaMap.values()],
    findMediaByIdempotencyKey: tx.findMediaByIdempotencyKey,
    insertPendingAsset: async (asset) => { assetsMap.set(asset.id, { ...asset, status: 'pending' }); },
    deleteUnreferencedAsset: async (assetId: string) => { assetsMap.delete(assetId); },
    markAssetFailed: async (assetId: string) => {
      const a = assetsMap.get(assetId);
      if (!a) return false;
      assetsMap.set(assetId, { ...a, status: 'failed' });
      return true;
    },
    transaction: async (fn) => fn(tx),
  };
}

function buildMultipartUpload(filename: string, mime: string, bytes: Buffer): {
  readonly boundary: string;
  readonly body: Buffer;
} {
  const boundary = '----RecutSimE2EBoundary12345';
  const head = Buffer.from(
    `--${boundary}\r\n`
    + `Content-Disposition: form-data; name="file"; filename="${filename}"\r\n`
    + `Content-Type: ${mime}\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return { boundary, body: Buffer.concat([head, bytes, tail]) };
}

test('DG-API-SIM-E2E-01 (SIMULATED) executes full authenticated HTTP vertical slice against real Python mock Worker', async () => {
  const base = await realpath(tmpdir());
  const workDir = await mkdtemp(join(base, 'recut-dg-s74c-e2e-'));
  const storageRoot = join(workDir, 'storage');
  await mkdir(storageRoot, { recursive: true });
  const stateFile = join(workDir, 'sim-worker.sqlite');
  const mockWorker = await startSimulatedPythonMockWorker(stateFile);

  const ownerUserId = 'owner_sim_e2e';
  const projectId = '11111111-1111-4111-8111-111111111111';
  const productId = '22222222-2222-4222-8222-222222222222';

  try {
    const config = parseDesignGenerationFeatureConfig({
      NODE_ENV: 'development',
      RECUT_DESIGN_GENERATION_ENABLED: 'true',
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: storageRoot,
      RECUT_DESIGN_WORKER_MODE: 'simulated',
      RECUT_DESIGN_WORKER_URL: `http://127.0.0.1:${mockWorker.port}`,
      RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
    })!;
    assert.equal(config.simulated, true);

    const localBlobStore = await openDesignLocalProductMediaBlobStore(config);
    const productMediaService = new ProductMediaService(
      createInMemoryProductMediaStore(projectId, productId, ownerUserId),
      localBlobStore,
      new SharpImageInspector(),
      { blobProvider: 'local', storageEnvironment: 'dev' },
    );

    const projectProductReader: ProjectProductReader = {
      async findOwnedProjectProduct(uid, pid) {
        if (uid !== ownerUserId || pid !== projectId) return undefined;
        return {
          projectId,
          projectTitle: 'Lumiere Cleanser Launch',
          productId,
          name: 'Lumiere Dew Gel Cleanser',
          brand: 'Lumiere Lab',
          category: 'Cleanser',
          summary: 'Gentle amino-acid gel cleanser in a translucent matte mint squeeze tube.',
        };
      },
      async listOwnedProductMedia(uid, pid) {
        const list = await productMediaService.listMedia(uid, pid);
        return list.map(m => ({ ...m, mediaType: m.mediaType as 'image/jpeg' | 'image/png' | 'image/webp' }));
      },
    };

    const draftRepository = await openLocalFileDesignDraftRepository({ root: storageRoot });
    const campaignRepository = new InMemoryCampaignJobRepository();
    const artifactRepository = new InMemoryDesignArtifactRepository();
    const lease = new InProcessWorkerLease();

    const composed = await composeDesignGeneration(config, {
      draftRepository,
      campaignRepository,
      artifactRepository,
      lease,
      projectProductReader,
      mediaReader: new ProductMediaReaderAdapter(productMediaService),
      pollIntervalMs: 50,
    });

    const app = buildFastifyApp(
      {
        productProfile: {} as never,
        productMedia: productMediaService,
        designGeneration: composed.facade,
      },
      new Map([['tok-sim', ownerUserId]]),
      false,
      undefined,
      { documentation: false },
    );

    try {
      const auth = { authorization: 'Bearer tok-sim' };

      // 1. Upload real JPEG product photo via existing ProductMedia multipart route -> stored on external local disk.
      const rawJpg = await makeSyntheticJpeg(160, 215, 195, 320);
      const mp = buildMultipartUpload('lumiere-tube.jpg', 'image/jpeg', rawJpg);
      const uploadRes = await app.inject({
        method: 'POST',
        url: `/api/v1/projects/${projectId}/product-media`,
        headers: {
          ...auth,
          'idempotency-key': 'pm-up-1',
          'content-type': `multipart/form-data; boundary=${mp.boundary}`,
        },
        payload: mp.body,
      });
      assert.equal(uploadRes.statusCode, 201);
      const mediaId = uploadRes.json().id as string;

      // 2. Ensure Design Campaign.
      const ensureRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/projects/${projectId}/design-campaign`,
        headers: auth,
        payload: {},
      });
      assert.equal(ensureRes.statusCode, 201);
      const campaignId = ensureRes.json().draft.id as string;

      // 3. Patch draft: attach uploaded media, select sculptural-luxury & 4 eligible roles.
      const patchRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/design-campaigns/${campaignId}`,
        headers: auth,
        payload: {
          expectedRevision: 1,
          title: 'Lumiere Dew Sculptural Campaign',
          referenceIds: [mediaId],
          primaryMediaId: mediaId,
          settings: {
            themeId: 'sculptural-luxury',
            requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
            includeContent: false,
            locale: 'vi-VN',
            platform: 'instagram',
            objective: 'awareness',
          },
        },
      });
      assert.equal(patchRes.statusCode, 200);
      assert.equal(patchRes.json().revision, 2);

      // 4. Baseline product analysis + confirmation.
      const anlRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${campaignId}/analyses`,
        headers: { ...auth, 'idempotency-key': 'anl-sim-1' },
        payload: { expectedRevision: 2 },
      });
      assert.equal(anlRes.statusCode, 202);
      const analysisId = (
        await app.inject({ method: 'GET', url: anlRes.json().statusUrl, headers: auth })
      ).json().analysisId as string;

      const confirmRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${campaignId}/confirm`,
        headers: { ...auth, 'idempotency-key': 'cnf-sim-1' },
        payload: { expectedRevision: 2, analysisId, decisions: [] },
      });
      assert.equal(confirmRes.statusCode, 200);
      assert.equal(confirmRes.json().draftRevision, 3);

      // 5. Read campaign & eligibility digest.
      const readRes = await app.inject({
        method: 'GET',
        url: `/api/v1/projects/${projectId}/design-campaign`,
        headers: auth,
      });
      assert.equal(readRes.statusCode, 200);
      const eligibilityDigest = readRes.json().eligibility.digest as string;

      // 6. Submit generation with acknowledged packaging fallback.
      const genRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${campaignId}/generate`,
        headers: { ...auth, 'idempotency-key': 'gen-sim-1' },
        payload: {
          expectedRevision: 3,
          eligibilityDigest,
          acceptedFallbackRoles: ['packaging'],
        },
      });
      assert.equal(genRes.statusCode, 202);
      assert.equal(genRes.json().simulated, true);
      const jobUrl = genRes.json().statusUrl as string;

      // 7. Run dispatcher worker tick sequentially against real Python mock Worker.
      const processed = await composed.worker.processNext();
      assert.equal(processed, true);

      // 8. Poll job status -> SUCCEEDED (SIMULATED), 4/4 REVIEW_REQUIRED.
      const jobRes = await app.inject({ method: 'GET', url: jobUrl, headers: auth });
      assert.equal(jobRes.statusCode, 200);
      const jobBody = jobRes.json();
      assert.equal(jobBody.state, 'SUCCEEDED');
      assert.equal(jobBody.outcome, 'REVIEW_REQUIRED');
      assert.equal(jobBody.simulated, true);
      assert.equal(jobBody.progress.total, 4);
      assert.equal(jobBody.progress.reviewRequired, 4);

      // 9. Read campaign delivery & download all 4 verified 1024x1024 PNGs through authenticated HTTP endpoint.
      const finalCampaign = (
        await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/design-campaign`, headers: auth })
      ).json();
      assert.equal(finalCampaign.generation.assets.length, 4);

      for (const asset of finalCampaign.generation.assets) {
        assert.equal(asset.candidate.reviewState, 'PENDING');
        assert.equal(asset.candidate.exportEligible, false);
        const artId = asset.candidate.artifact.id as string;
        const expectedSha = asset.candidate.artifact.sha256 as string;
        const binRes = await app.inject({
          method: 'GET',
          url: `/api/v1/design-artifacts/${artId}/content`,
          headers: auth,
        });
        assert.equal(binRes.statusCode, 200);
        assert.equal(binRes.headers['content-type'], 'image/png');
        assert.equal(binRes.headers['x-content-sha256'], expectedSha);
        assert.equal(binRes.headers['cache-control'], 'private, no-store');
        assert.equal(binRes.headers['x-content-type-options'], 'nosniff');
        const meta = await sharp(binRes.rawPayload).metadata();
        assert.equal(meta.format, 'png');
        assert.equal(meta.width, 1024);
        assert.equal(meta.height, 1024);
      }

      // 10. Confirm persisted draft survives repository reload (backend restart simulation).
      const reloadedRepo = await openLocalFileDesignDraftRepository({ root: storageRoot });
      const reloadedDraft = await reloadedRepo.findOwnedById(campaignId, ownerUserId);
      assert.ok(reloadedDraft);
      assert.equal(reloadedDraft.latestGenerationJobId, genRes.json().jobId);
    } finally {
      await app.close();
    }
  } finally {
    await mockWorker.stop();
    await rm(workDir, { recursive: true, force: true });
  }
});
