// @vitest-environment node
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureDesignCampaign, patchDesignDraft, analyzeDesignProduct,
  readDesignCampaign,
  readDesignJob,
} from '../../src/api/design-generation';
import { DEMO_PRODUCT_PROFILE } from '../../src/features/design-generation/model/fixtures';
import { LiveArtifactLoader } from '../../src/features/design-generation/services/live/artifact-loader';
import {
  mapLiveDeliveryToAssets,
  mapLiveJobProgress,
} from '../../src/features/design-generation/services/live/response-mapper';
import {
  confirmReviewedProduct,
  submitLiveGeneration,
  syncLiveDirectionDraft,
  uploadLiveProductFile,
} from '../../src/features/design-generation/services/live/workflow-actions';
import { buildFastifyApp } from '../../server/src/fastify-app';
import {
  canonicalDigest,
  computeDesignEligibility,
  DesignAiBaselineAdapter,
  HttpDesignWorkerAdapter,
  sha256Hex,
  verifyGeneratedPngBytes,
  workerRequestDigest,
  type CompilerInput,
  type DesignAssetSlotView,
  type DesignCampaignView,
  type DesignDraftView,
  type DesignGenerationService,
  type DesignJobView,
  type DesignWorkerRequest,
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
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';

const SYNTH_WORKER_TOKEN = 'synth-s75-fe-bridge-worker-token-0123456';
const DEV_BEARER_TOKEN = 'tok-s75-fe-bridge';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

async function makeSyntheticJpeg(r: number, g: number, b: number, size = 320): Promise<Buffer> {
  return sharp({
    create: { width: size, height: size, channels: 3, background: { r, g, b } },
  })
    .jpeg({ quality: 88 })
    .toBuffer();
}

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

/**
 * In-memory bridge implementing the unified PR #38 `DesignGenerationService` HTTP contract
 * backed by the real `DesignAiBaselineAdapter` (PR #39 adaptive planner + compiler) and real
 * `HttpDesignWorkerAdapter` -> Python mock Worker, so Vitest exercises the full HTTP stack
 * without requiring Docker/PostgreSQL.
 */
function createUnifiedBridgeHarness(options: {
  readonly ownerUserId: string;
  readonly projectId: string;
  readonly productId: string;
  readonly productMediaService: ProductMediaService;
  readonly worker: HttpDesignWorkerAdapter;
  readonly ai: DesignAiBaselineAdapter;
}) {
  const campaignId = randomUUID();
  let created = false;
  let draft: DesignDraftView = {
    id: campaignId,
    projectId: options.projectId,
    productId: options.productId,
    revision: 1,
    state: 'DRAFT',
    title: DEMO_PRODUCT_PROFILE.name,
    referenceIds: [],
    primaryMediaId: null,
    settings: {
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
    profile: null,
  };

  let analysisId: string | null = null;
  let analysisJobId: string | null = null;
  let generation: DesignCampaignView['generation'] = null;
  const jobs = new Map<string, DesignJobView>();
  const artifacts = new Map<string, { mime: 'image/png'; sha256: string; bytes: Uint8Array }>();
  let pendingGenWork: (() => Promise<void>) | null = null;

  const listOwnedRefs = async () => {
    const items = await options.productMediaService.listMedia(options.ownerUserId, options.projectId);
    return items.map(item => ({
      id: item.id,
      projectId: item.projectId,
      productId: item.productId,
      role: item.role,
      mediaType: item.mediaType as 'image/jpeg' | 'image/png' | 'image/webp',
      sizeBytes: item.sizeBytes,
      sha256: item.sha256,
      width: item.width,
      height: item.height,
      ...(item.originalFilename ? { originalFilename: item.originalFilename } : {}),
      createdAt: item.createdAt.toISOString(),
    }));
  };

  const buildEligibility = (refs: Awaited<ReturnType<typeof listOwnedRefs>>) =>
    computeDesignEligibility({
      draftRevision: draft.revision,
      identityDigest: canonicalDigest({ primaryMediaId: draft.primaryMediaId, referenceIds: draft.referenceIds }),
      confirmed: draft.profile !== null,
      analysisId,
      visualProfileId: draft.profile?.visualProfileId ?? null,
      settings: draft.settings,
      selectedReferenceCount: refs.length,
      analyzedReferences: refs.map(ref => ({
        mediaId: ref.id,
        sha256: ref.sha256,
        roles: ref.id === draft.primaryMediaId ? ['FRONT'] : ['UNCLASSIFIED'],
        identityMatch: ref.id === draft.primaryMediaId ? 'MATCH' : 'UNKNOWN',
        quality: 'USABLE',
        evidence: [],
      })),
    });

  const buildView = async (): Promise<DesignCampaignView> => {
    const refs = await listOwnedRefs();
    return {
      draft,
      references: refs,
      analysis: analysisId
        ? {
            id: analysisId,
            sourceDraftRevision: draft.revision,
            identityDigest: canonicalDigest({ primaryMediaId: draft.primaryMediaId, referenceIds: draft.referenceIds }),
            facts: [],
            missingFields: [],
          }
        : null,
      analysisJobId,
      eligibility: buildEligibility(refs),
      activeJobIds: [...jobs.values()].filter(j => j.state === 'QUEUED' || j.state === 'RUNNING').map(j => j.id),
      generation,
    };
  };

  const service: DesignGenerationService = {
    async ensureDesignCampaign() {
      const wasCreated = !created;
      created = true;
      return { created: wasCreated, campaign: await buildView() };
    },
    async reviseDesignProductProfile() {
      throw new Error('unused in S7.5 bridge test');
    },
    async generateDesignAdaptiveCampaign() {
      throw new Error('unused in S7.5 bridge test');
    },
    async readDesignAdaptiveGenerationExecution() {
      throw new Error('unused in S7.5 bridge test');
    },
    async previewDesignAdaptiveAssetRefinement() {
      throw new Error('unused in S7.5 bridge test');
    },
    async refineDesignAdaptiveAsset() {
      throw new Error('unused in S7.5 bridge test');
    },
    async selectDesignAdaptiveAssetVersion() {
      throw new Error('unused in S7.5 bridge test');
    },
    async readDesignConfirmedProductIntelligence() {
      throw new Error('unused in S7.5 bridge test');
    },
    async readDesignCampaign() {
      return buildView();
    },
    async readDesignAdaptiveConfiguration(_uid, campaignId) {
      return {
        campaignId,
        draftRevision: draft.revision,
        state: 'CONFIGURING',
        configurationVersion: 'adaptive-studio.v1',
        themeId: draft.settings.themeId,
        imageCount: Math.min(5, Math.max(1, draft.settings.requestedRoles.length)),
        aspectRatio: '1:1',
        supportedAspectRatios: ['1:1'],
        pendingAspectRatios: ['4:5', '9:16'],
        humanPresence: 'AUTO',
        creativeBrief: '',
        includeContent: draft.settings.includeContent,
        approvedProductProfileId: draft.profile?.id ?? null,
        profileBindingStatus: draft.profile ? 'CURRENT' : 'MISSING',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: false,
        configuredAt: null,
      };
    },
    async saveDesignAdaptiveConfiguration(_uid, campaignId, input) {
      draft = {
        ...draft,
        revision: draft.revision + 1,
        settings: {
          ...draft.settings,
          themeId: input.themeId,
          includeContent: input.includeContent ?? draft.settings.includeContent,
        },
      };
      return {
        campaignId,
        draftRevision: draft.revision,
        state: 'CONFIGURATION_READY',
        configurationVersion: input.configurationVersion,
        themeId: input.themeId,
        imageCount: input.imageCount,
        aspectRatio: input.aspectRatio,
        supportedAspectRatios: ['1:1'],
        pendingAspectRatios: ['4:5', '9:16'],
        humanPresence: input.humanPresence ?? 'AUTO',
        creativeBrief: (input.creativeBrief ?? '').trim(),
        includeContent: draft.settings.includeContent,
        approvedProductProfileId: draft.profile?.id ?? null,
        profileBindingStatus: draft.profile ? 'CURRENT' : 'MISSING',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: true,
        configuredAt: new Date().toISOString(),
      };
    },
    async readDesignAdaptivePlan(_uid, campaignId) {
      return {
        campaignId,
        draftRevision: draft.revision,
        status: 'NOT_PLANNED',
        compatibilityStatus: 'NOT_APPLICABLE',
        staleReasons: [],
        planId: null,
        planRevision: null,
        planDigest: null,
        trustedContextVersion: null,
        plannerPromptVersion: null,
        compilerVersion: null,
        configurationSnapshot: null,
        artDirection: null,
        imagePlans: [],
        compiledPrompts: [],
        referenceRankings: [],
        validationTrace: null,
        telemetry: null,
        errorCode: null,
        errorMessage: null,
        createdAt: null,
        updatedAt: null,
        confirmedAt: null,
        historyCount: 0,
      };
    },
    async createDesignAdaptivePlan() {
      throw new Error('unused in S7.5 bridge test');
    },
    async confirmDesignAdaptivePlan() {
      throw new Error('unused in S7.5 bridge test');
    },
    async readDesignProductIntelligence(_uid, campaignId, analysisId) {
      return {
        schemaVersion: 'product-intelligence.v1',
        campaignId,
        analysisId,
        productIdentity: null,
        visualDna: null,
        fidelityConstraints: null,
        photographyIntelligence: null,
      };
    },
    async updateDesignDraft(_uid, _cid, input) {
      draft = {
        ...draft,
        revision: draft.revision + 1,
        title: input.title ?? draft.title,
        referenceIds: input.referenceIds ? [...input.referenceIds] : draft.referenceIds,
        primaryMediaId: input.primaryMediaId !== undefined ? input.primaryMediaId : draft.primaryMediaId,
        settings: input.settings ? { ...input.settings, requestedRoles: [...input.settings.requestedRoles] } : draft.settings,
      };
      return draft;
    },
    async analyzeDesignProduct() {
      const jobId = randomUUID();
      analysisId = randomUUID();
      analysisJobId = jobId;
      jobs.set(jobId, {
        id: jobId,
        campaignId,
        operation: 'ANALYSIS',
        generationId: null,
        state: 'SUCCEEDED',
        stage: null,
        attempt: 1,
        revision: 1,
        simulated: true,
        updatedAt: new Date().toISOString(),
        analysisId,
      });
      return {
        campaignId,
        jobId,
        generationId: null,
        statusUrl: `/api/v1/design-jobs/${jobId}`,
        simulated: true,
      };
    },
    async confirmDesignProduct() {
      const profile = {
        id: randomUUID(),
        version: 1,
        visualProfileId: randomUUID(),
        confirmedAt: new Date().toISOString(),
      };
      draft = { ...draft, revision: draft.revision + 1, state: 'READY', profile };
      return { profile, draftRevision: draft.revision };
    },
    async generateDesignCampaign(_uid, _cid, _key, input) {
      const refs = await listOwnedRefs();
      const eligibility = buildEligibility(refs);
      const generationId = randomUUID();
      const jobId = randomUUID();
      const slots: DesignAssetSlotView[] = eligibility.assignments
        .filter((a): a is Exclude<typeof a, { status: 'INELIGIBLE' }> => a.effectiveRole !== null)
        .map((a) => ({
          id: randomUUID(),
          requestedRole: a.requestedRole,
          effectiveRole: a.effectiveRole,
          revision: 1,
          jobState: 'QUEUED',
          current: null,
          candidate: null,
        }));
      generation = {
        id: generationId,
        jobId,
        revision: 1,
        outcome: null,
        title: draft.title,
        settings: draft.settings,
        assets: slots,
        content: null,
        contentStatus: 'DISABLED',
      };
      jobs.set(jobId, {
        id: jobId,
        campaignId,
        operation: 'CAMPAIGN',
        generationId,
        state: 'QUEUED',
        stage: null,
        attempt: 1,
        revision: 1,
        simulated: true,
        updatedAt: new Date().toISOString(),
        progress: { total: slots.length, pending: slots.length, ready: 0, reviewRequired: 0, failed: 0, cancelled: 0 },
        assets: slots.map(s => ({ id: s.id, slotId: s.id, attempt: 0, state: 'QUEUED' })),
        contentStatus: 'DISABLED',
      });

      pendingGenWork = async () => {
        const caps = await options.worker.getCapabilities();
        const profile = caps.profiles[0]!;
        const primaryRef = refs.find(r => r.id === draft.primaryMediaId)!;
        const primaryContent = await options.productMediaService.getContent(options.ownerUserId, primaryRef.id);
        const nowIso = new Date().toISOString();
        const contextUnsigned = {
          generationId,
          profile: {
            id: draft.profile!.id,
            projectId: options.projectId,
            productId: options.productId,
            version: 1,
            status: 'approved' as const,
            confirmedAt: draft.profile!.confirmedAt,
            facts: {
              name: DEMO_PRODUCT_PROFILE.name,
              brand: DEMO_PRODUCT_PROFILE.brand,
              category: 'Skincare' as const,
              summary: DEMO_PRODUCT_PROFILE.description,
              benefits: [],
              usps: [],
              ingredients: [],
              claims: [],
              useCases: [],
              evidence: [],
              missingFields: [],
            },
            provenance: {
              provider: 'baseline',
              modelVersion: 'baseline-v1',
              promptVersion: 'v1',
              configurationVersion: 'v1',
              inputDigest: primaryRef.sha256,
              simulated: true,
              createdAt: nowIso,
            },
          },
          visualProfileId: draft.profile!.visualProfileId,
          visualFacts: [],
          approvedFacts: [],
          settings: draft.settings,
        };
        const context = { ...contextUnsigned, snapshotDigest: canonicalDigest(contextUnsigned) };
        const planInputUnsigned = {
          context,
          theme: {
            themeId: draft.settings.themeId,
            themeRevision: 1,
            mood: 'Elegant, premium, sculptural poise',
            palette: ['#F1DFC0', '#C9A47B', '#B69676', '#9E7F61', '#6E543D'],
            materials: ['champagne silk satin'],
            lighting: 'Controlled directional studio key light',
            composition: 'Centered monumental framing',
          },
          slots: slots.map(s => ({ slotId: s.id, requestedRole: s.requestedRole, effectiveRole: s.effectiveRole })),
          referenceCoverage: ['FRONT' as const],
        };
        const planned = await options.ai.planCampaign({
          ...planInputUnsigned,
          inputDigest: canonicalDigest(planInputUnsigned),
        });

        const updatedSlots: DesignAssetSlotView[] = [];
        for (let idx = 0; idx < slots.length; idx++) {
          const slot = slots[idx]!;
          const attemptId = `att_${randomUUID().replace(/-/g, '')}`;
          const staged = await options.worker.stageReference({
            attemptId,
            slot: 1,
            workerEpoch: caps.workerEpoch,
            sha256: primaryRef.sha256,
            mime: primaryRef.mediaType,
            bytes: primaryContent.bytes,
          });
          const compilerUnsigned: Omit<CompilerInput, 'inputDigest'> = {
            context,
            plan: planned.plan,
            slotId: slot.id,
            bindings: [
              {
                slot: 1,
                mediaId: primaryRef.id,
                derivativeAssetId: primaryRef.id,
                sha256: primaryRef.sha256,
                role: 'FRONT',
              },
            ],
            modelProfileId: profile.id,
            workflowDigest: profile.workflowDigest,
            modelDigest: profile.modelDigest,
            limits: {
              maxPromptBytes: profile.maxPromptBytes,
              maxPromptTokens: profile.maxPromptBytes,
              constraintsVersion: 'design-image-baseline.v1',
            },
            inference: {
              width: 1024,
              height: 1024,
              steps: 4,
              guidance: 1,
              sampler: 'euler',
              scheduler: 'flux2',
              seed: 42 + idx,
            },
          };
          const spec = await options.ai.compileImagePrompt({
            ...compilerUnsigned,
            inputDigest: canonicalDigest(compilerUnsigned),
          });
          const reqUnsigned: Omit<DesignWorkerRequest, 'requestDigest'> = {
            protocol: 'design-worker.v1',
            attemptId,
            generationId,
            slotId: slot.id,
            effectiveRole: slot.effectiveRole,
            specDigest: spec.specDigest,
            expectedWorkerEpoch: caps.workerEpoch,
            profileId: profile.id,
            workflowDigest: profile.workflowDigest,
            modelDigest: profile.modelDigest,
            prompt: spec.prompt.text,
            inference: spec.inference,
            references: [staged.staged],
            deadlineAt: new Date(Date.now() + 120_000).toISOString(),
          };
          await options.worker.submitJob({
            workerEpoch: caps.workerEpoch,
            request: { ...reqUnsigned, requestDigest: workerRequestDigest(reqUnsigned) },
          });

          let status = await options.worker.readJob({ attemptId, workerEpoch: caps.workerEpoch });
          while (status.state === 'QUEUED' || status.state === 'RUNNING') {
            await new Promise(r => setTimeout(r, 40));
            status = await options.worker.readJob({ attemptId, workerEpoch: caps.workerEpoch });
          }
          if (status.state !== 'SUCCEEDED') {
            throw new Error(`Worker attempt failed: ${status.state}`);
          }
          const downloaded = await options.worker.readOutput({
            attemptId,
            outputId: status.output.id,
            workerEpoch: caps.workerEpoch,
          });
          const verified = await verifyGeneratedPngBytes(Buffer.from(downloaded.bytes), {
            expectedSha256: status.output.sha256,
            expectedWidth: 1024,
            expectedHeight: 1024,
            maxOutputBytes: profile.maxOutputBytes,
          });
          const artifactId = randomUUID();
          artifacts.set(artifactId, {
            mime: 'image/png',
            sha256: verified.sha256,
            bytes: downloaded.bytes,
          });
          updatedSlots.push({
            ...slot,
            jobState: 'REVIEW_REQUIRED',
            candidate: {
              id: randomUUID(),
              version: 1,
              artifact: {
                id: artifactId,
                kind: 'IMAGE',
                mime: 'image/png',
                sizeBytes: verified.sizeBytes,
                sha256: verified.sha256,
                width: verified.width,
                height: verified.height,
              },
              reviewState: 'PENDING',
              exportEligible: false,
              createdAt: new Date().toISOString(),
            },
          });
        }

        generation = {
          ...generation!,
          revision: 2,
          outcome: 'REVIEW_REQUIRED',
          assets: updatedSlots,
        };
        jobs.set(jobId, {
          ...jobs.get(jobId)!,
          state: 'SUCCEEDED',
          stage: null,
          revision: 2,
          outcome: 'REVIEW_REQUIRED',
          updatedAt: new Date().toISOString(),
          progress: {
            total: updatedSlots.length,
            pending: 0,
            ready: 0,
            reviewRequired: updatedSlots.length,
            failed: 0,
            cancelled: 0,
          },
          assets: updatedSlots.map(s => ({ id: s.id, slotId: s.id, attempt: 1, state: 'REVIEW_REQUIRED' })),
          contentStatus: 'DISABLED',
        });
      };

      void input;
      return {
        campaignId,
        jobId,
        generationId,
        statusUrl: `/api/v1/design-jobs/${jobId}`,
        simulated: true,
      };
    },
    async readDesignJob(_uid, jobId) {
      return jobs.get(jobId)!;
    },
    async retryDesignJob() { throw new Error('unused'); },
    async cancelDesignJob() { throw new Error('unused'); },
    async regenerateDesignAsset() { throw new Error('unused'); },
    async reviewDesignAsset() { throw new Error('unused'); },
    async updateDesignContent() { throw new Error('unused'); },
    async regenerateDesignContent() { throw new Error('unused'); },
    async listDesignContentVersions() { throw new Error('unused'); },
    async generateDesignAdaptiveContent() { throw new Error('unused'); },
    async selectDesignContentVersion() { throw new Error('unused'); },
    async readDesignArtifact(_uid, artifactId) {
      const found = artifacts.get(artifactId)!;
      return { mime: found.mime, sha256: found.sha256, bytes: found.bytes };
    },
    async prepareDesignExport() { throw new Error('unused'); },
  };

  return {
    service,
    async processNext(): Promise<boolean> {
      if (!pendingGenWork) return false;
      const run = pendingGenWork;
      pendingGenWork = null;
      await run();
      return true;
    },
  };
}

describe('Unified Design Generation FE -> Fastify (PR #38) + Adaptive AI (PR #39) + Python mock Worker HTTP bridge', () => {
  const realFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = realFetch;
    vi.restoreAllMocks();
  });

  it('executes real frontend upload -> confirm -> 4-role SIMULATED generation -> authenticated PNG delivery over HTTP', async () => {
    const base = await realpath(tmpdir());
    const workDir = await mkdtemp(join(base, 'recut-dg-unified-bridge-'));
    const mockWorker = await startPythonMockWorker(join(workDir, 'sim-worker.sqlite'));

    const ownerUserId = 'owner_s75_bridge';
    const projectId = '33333333-3333-4333-8333-333333333333';
    const productId = '44444444-4444-4444-8444-444444444444';

    const productMediaService = new ProductMediaService(
      createInMemoryMediaStore(projectId, productId, ownerUserId),
      new MemoryMediaBlobStore(),
      new SharpImageInspector(),
      { blobProvider: 'memory', storageEnvironment: 'test' },
    );

    const worker = new HttpDesignWorkerAdapter({
      baseUrl: `http://127.0.0.1:${mockWorker.port}`,
      expectedHostname: '127.0.0.1',
      bearerToken: SYNTH_WORKER_TOKEN,
      allowLoopbackHttp: true,
    });
    const ai = new DesignAiBaselineAdapter();
    const harness = createUnifiedBridgeHarness({
      ownerUserId,
      projectId,
      productId,
      productMediaService,
      worker,
      ai,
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
        designGeneration: harness.service,
      },
      new Map([[DEV_BEARER_TOKEN, ownerUserId]]),
      false,
      undefined,
      { documentation: false },
    );

    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const createdBlobBytes = new Map<string, Uint8Array>();

    try {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        const target = rawUrl.startsWith('/') ? `${address}${rawUrl}` : rawUrl;
        const headers = new Headers(init?.headers);
        if (!headers.has('authorization')) headers.set('authorization', `Bearer ${DEV_BEARER_TOKEN}`);
        return realFetch(target, { ...init, headers });
      }) as typeof fetch;

      vi.spyOn(URL, 'createObjectURL').mockImplementation((obj: Blob | MediaSource) => {
        const id = `blob:unified-bridge-${createdBlobBytes.size + 1}`;
        if (obj instanceof Blob) {
          void obj.arrayBuffer().then(buf => createdBlobBytes.set(id, new Uint8Array(buf)));
        }
        return id;
      });
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

      // 1. Real frontend multipart upload -> Fastify -> ProductMediaService
      const jpegBuf = await makeSyntheticJpeg(165, 205, 190, 320);
      const uploadedFile = new File([new Uint8Array(jpegBuf)], 'real-product.jpg', { type: 'image/jpeg' });
      const uploaded = await uploadLiveProductFile({ projectId, file: uploadedFile, isFirst: true });
      expect(uploaded.id).toBeTruthy();

      // 2. Ensure campaign & run real frontend confirmation sequence
      const ensured = await ensureDesignCampaign(projectId);
      const draft = await patchDesignDraft(ensured.draft.id, {
        expectedRevision: ensured.draft.revision, referenceIds: [uploaded.id], primaryMediaId: uploaded.id,
        title: 'Unified Bridge Campaign',
      });
      const analysis = await analyzeDesignProduct(draft.id, draft.revision, 'bridge_analysis');
      const analyzed = await readDesignCampaign(projectId);
      expect((await readDesignJob(analysis.jobId)).analysisId).toBe(analyzed.analysis?.id);
      expect(analyzed.analysis?.facts).toEqual([]);
      await confirmReviewedProduct(analyzed, [], 'bridge_confirmation');
      const confirmed = await readDesignCampaign(projectId);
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
        title: 'Unified Bridge Campaign',
      });
      const { accepted } = await submitLiveGeneration({
        projectId,
        campaign: synced,
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        acceptedFallbackRoles: ['packaging'],
        idempotencyKey: 'gen_unified_bridge_1',
        title: 'Unified Bridge Campaign',
      });
      expect(accepted.jobId).toBeTruthy();

      // 4. Execute backend worker sequentially via real DesignAiBaselineAdapter + Python mock Worker
      const processed = await harness.processNext();
      expect(processed).toBe(true);

      // 5. Read authoritative job & campaign via real frontend API client
      const finalJob = await readDesignJob(accepted.jobId);
      expect(finalJob.state).toBe('SUCCEEDED');
      expect(finalJob.simulated).toBe(true);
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
      expect(sha256Hex(Buffer.from('ok'))).toHaveLength(64);
    } finally {
      await app.close();
      await mockWorker.stop();
      await rm(workDir, { recursive: true, force: true });
    }
  }, 45_000);
});
