// @vitest-environment node
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureDesignCampaign,
  readDesignCampaign,
  readDesignJob,
} from '../../src/api/design-generation';
import { LiveArtifactLoader } from '../../src/features/design-generation/services/live/artifact-loader';
import {
  mapLiveDeliveryToAssets,
  mapLiveJobProgress,
} from '../../src/features/design-generation/services/live/response-mapper';
import {
  confirmLiveBaselineProduct,
  submitLiveGeneration,
  syncLiveDirectionDraft,
  uploadLiveProductFile,
} from '../../src/features/design-generation/services/live/workflow-actions';
import { DEMO_PRODUCT_PROFILE } from '../../src/features/design-generation/model/fixtures';
import {
  composeDesignGeneration,
  openDesignLocalProductMediaBlobStore,
  parseDesignGenerationFeatureConfig,
} from '../../server/src/app/composition/design-generation';
import { buildFastifyApp } from '../../server/src/fastify-app';
import {
  InMemoryCampaignJobRepository,
  InProcessWorkerLease,
  openLocalFileDesignDraftRepository,
  ProductMediaReaderAdapter,
  type ProjectProductReader,
} from '../../server/src/modules/design-generation';
import {
  ProductMediaService,
  type MediaRecord,
  type NewMediaRow,
  type PendingAssetRecord,
  type ProductMediaStore,
  type ProductRecord,
} from '../../server/src/modules/product-media';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import {
  InMemoryDesignArtifactRepository,
  makeSyntheticJpeg,
} from '../design-generation-campaign-fixtures.test';

const SYNTH_WORKER_TOKEN = 'synth-s75-fe-bridge-worker-token-0123456';
const DEV_BEARER_TOKEN = 'tok-s75-fe-bridge';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

async function startPythonMockWorker(stateFile: string): Promise<{ port: number; stop(): Promise<void> }> {
  const child = spawn('python', ['-B', RUNTIME_PY, 'mock', '--state', stateFile, '--port', '0'], {
    env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: SYNTH_WORKER_TOKEN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const port = await new Promise<number>((resolvePort, rejectPort) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      rejectPort(new Error(`Python mock worker startup timeout: ${stderr}`));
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
      rejectPort(new Error(`Python mock worker exited (${code}): ${stderr}`));
    });
  });

  return {
    port,
    async stop() {
      if (child.exitCode !== null) return;
      child.kill();
      await new Promise<void>((done) => {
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

function createInMemoryMediaStore(projectId: string, productId: string, ownerUserId: string): ProductMediaStore {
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

describe('Design Generation S7.5 real HTTP frontend-to-Fastify + Python mock Worker bridge (SIMULATED)', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('executes real frontend upload -> confirm -> 4-role SIMULATED generation -> authenticated PNG delivery over HTTP', async () => {
    const base = await realpath(tmpdir());
    const workDir = await mkdtemp(join(base, 'recut-dg-s75-bridge-'));
    const storageRoot = join(workDir, 'storage');
    await mkdir(storageRoot, { recursive: true });
    const mockWorker = await startPythonMockWorker(join(workDir, 'sim-worker.sqlite'));

    const ownerUserId = 'owner_s75_bridge';
    const projectId = '33333333-3333-4333-8333-333333333333';
    const productId = '44444444-4444-4444-8444-444444444444';

    const config = parseDesignGenerationFeatureConfig({
      NODE_ENV: 'development',
      RECUT_DESIGN_GENERATION_ENABLED: 'true',
      RECUT_DESIGN_STORAGE: 'local',
      RECUT_DESIGN_STORAGE_ROOT: storageRoot,
      RECUT_DESIGN_WORKER_MODE: 'simulated',
      RECUT_DESIGN_WORKER_URL: `http://127.0.0.1:${mockWorker.port}`,
      RECUT_DESIGN_WORKER_TOKEN: SYNTH_WORKER_TOKEN,
    })!;

    const localBlobStore = await openDesignLocalProductMediaBlobStore(config);
    const productMediaService = new ProductMediaService(
      createInMemoryMediaStore(projectId, productId, ownerUserId),
      localBlobStore,
      new SharpImageInspector(),
      { blobProvider: 'local', storageEnvironment: 'dev' },
    );

    const projectProductReader: ProjectProductReader = {
      async findOwnedProjectProduct(uid, pid) {
        if (uid !== ownerUserId || pid !== projectId) return undefined;
        return {
          projectId,
          projectTitle: 'Bridge Smoke Project',
          productId,
          name: DEMO_PRODUCT_PROFILE.name,
          brand: DEMO_PRODUCT_PROFILE.brand,
          category: 'Skincare',
          summary: DEMO_PRODUCT_PROFILE.description,
        };
      },
      async listOwnedProductMedia(uid, pid) {
        const list = await productMediaService.listMedia(uid, pid);
        return list.map(m => ({ ...m, mediaType: m.mediaType as 'image/jpeg' | 'image/png' | 'image/webp' }));
      },
    };

    const composed = await composeDesignGeneration(config, {
      draftRepository: await openLocalFileDesignDraftRepository({ root: storageRoot }),
      campaignRepository: new InMemoryCampaignJobRepository(),
      artifactRepository: new InMemoryDesignArtifactRepository(),
      lease: new InProcessWorkerLease(),
      projectProductReader,
      mediaReader: new ProductMediaReaderAdapter(productMediaService),
      pollIntervalMs: 50,
    });

    const nowIso = new Date().toISOString();
    const app = buildFastifyApp(
      {
        productProfile: {
          putProduct: async () => ({
            id: productId,
            projectId,
            name: DEMO_PRODUCT_PROFILE.name,
            brand: DEMO_PRODUCT_PROFILE.brand,
            category: 'Skincare',
            description: DEMO_PRODUCT_PROFILE.description,
            benefits: [],
            ingredients: [],
            claims: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          }),
        } as never,
        productMedia: productMediaService,
        designGeneration: composed.facade,
      },
      new Map([[DEV_BEARER_TOKEN, ownerUserId]]),
      false,
      undefined,
      { documentation: false },
    );

    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const createdBlobBytes = new Map<string, Uint8Array>();

    try {
      // Simulate Vite dev proxy: route relative /api/* to ephemeral Fastify with server-side dev bearer header.
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const target = rawUrl.startsWith('/') ? `${address}${rawUrl}` : rawUrl;
        const headers = new Headers(init?.headers);
        if (!headers.has('authorization')) headers.set('authorization', `Bearer ${DEV_BEARER_TOKEN}`);
        return realFetch(target, { ...init, headers });
      }) as typeof fetch;

      vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
        const id = `blob:s75-bridge-${createdBlobBytes.size + 1}`;
        if (obj instanceof Blob) {
          void obj.arrayBuffer().then(buf => createdBlobBytes.set(id, new Uint8Array(buf)));
        }
        return id;
      });
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      // 1. Real frontend multipart upload -> Fastify -> external local disk
      const jpegBuf = await makeSyntheticJpeg(165, 205, 190, 320);
      const uploadedFile = new File([new Uint8Array(jpegBuf)], 'real-product.jpg', { type: 'image/jpeg' });
      const uploaded = await uploadLiveProductFile({ projectId, file: uploadedFile, isFirst: true });
      expect(uploaded.id).toBeTruthy();

      // 2. Ensure campaign & run real frontend baseline confirmation sequence
      const ensured = await ensureDesignCampaign(projectId);
      const confirmed = await confirmLiveBaselineProduct({
        projectId,
        campaign: ensured,
        product: DEMO_PRODUCT_PROFILE,
        referenceIds: [uploaded.id],
        primaryMediaId: uploaded.id,
        title: 'S7.5 Simulated Bridge Campaign',
      });
      expect(confirmed.draft.primaryMediaId).toBe(uploaded.id);
      const textureRule = confirmed.eligibility.assignments.find(a => a.requestedRole === 'texture');
      expect(textureRule?.status).toBe('INELIGIBLE');
      if (textureRule?.status === 'INELIGIBLE') {
        expect(textureRule.reason).toBe('MISSING_TEXTURE');
      }

      // 3. Select sculptural-luxury + 4 eligible roles, submit generation with acknowledged packaging fallback
      const synced = await syncLiveDirectionDraft({
        projectId,
        campaign: confirmed,
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        title: 'S7.5 Simulated Bridge Campaign',
      });
      const { accepted } = await submitLiveGeneration({
        projectId,
        campaign: synced,
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        acceptedFallbackRoles: ['packaging'],
        idempotencyKey: 'gen_s75_bridge_1',
        title: 'S7.5 Simulated Bridge Campaign',
      });
      expect(accepted.jobId).toBeTruthy();

      // 4. Execute backend worker sequentially against real Python mock Worker
      const processed = await composed.worker.processNext();
      expect(processed).toBe(true);

      // 5. Read authoritative job & campaign via real frontend API client
      const finalJob = await readDesignJob(accepted.jobId);
      expect(finalJob.state).toBe('SUCCEEDED');
      expect(finalJob.simulated).toBe(true);
      expect((finalJob.progress?.ready ?? 0) + (finalJob.progress?.reviewRequired ?? 0)).toBe(4);
      expect(finalJob.progress?.reviewRequired).toBe(4);

      const finalCampaign = await readDesignCampaign(projectId, accepted.generationId ?? undefined);
      const deliveryAssets = finalCampaign.generation?.assets ?? [];
      expect(deliveryAssets).toHaveLength(4);

      // 6. Download ALL 4 authenticated PNGs via LiveArtifactLoader over real HTTP
      const loader = new LiveArtifactLoader();
      const artifactStates: Record<string, { objectUrl?: string; loading: boolean }> = {};
      for (const asset of deliveryAssets) {
        const version = asset.current ?? asset.candidate;
        const artifact = version?.artifact;
        expect(artifact?.id).toBeTruthy();
        expect(version?.reviewState).toBe('PENDING');
        expect(version?.exportEligible).toBe(false);
        const objectUrl = await loader.load(artifact!.id);
        artifactStates[artifact!.id] = { objectUrl, loading: false };
      }

      // Verify PNG bytes & 1024x1024 dimensions of downloaded artifacts via sharp
      await new Promise(r => setTimeout(r, 30));
      expect(createdBlobBytes.size).toBe(4);
      for (const bytes of createdBlobBytes.values()) {
        const meta = await sharp(Buffer.from(bytes)).metadata();
        expect(meta.format).toBe('png');
        expect(meta.width).toBe(1024);
        expect(meta.height).toBe(1024);
      }

      // 7. Verify frontend response mapper preserves honest SIMULATED & pending-review flags
      const mappedAssets = mapLiveDeliveryToAssets({
        campaign: finalCampaign,
        job: finalJob,
        artifactStates,
        isSimulated: finalJob.simulated,
      });
      expect(mappedAssets).toHaveLength(4);
      expect(mappedAssets.every(a => a.status === 'completed' && a.includedInExport === false)).toBe(true);
      expect(mappedAssets.some(a => a.roleId === 'alternate-hero' && a.isFallback)).toBe(true);
      expect(mapLiveJobProgress(finalJob, mappedAssets).status).toBe('completed');

      loader.revokeAll();
      expect(revokeSpy).toHaveBeenCalledTimes(4);
      // Verify all temporary storage stayed strictly outside the repository root
      expect(resolve(storageRoot).startsWith(resolve('.'))).toBe(false);
    } finally {
      await app.close();
      await mockWorker.stop();
      await rm(workDir, { recursive: true, force: true });
    }
  }, 45_000);
});
