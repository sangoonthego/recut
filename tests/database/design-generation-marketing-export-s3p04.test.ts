import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignAiBaselineAdapter,
  DesignCapabilityError,
  MockDesignWorker,
  sha256Hex,
  type DesignAcceptedView,
  type DesignAdaptiveCampaignPlanView,
  type DesignAdaptiveGenerationExecutionView,
  type DesignAiCapabilitiesPort,
  type DesignCampaignView,
  type DesignConfirmedView,
  type DesignContentHistoryView,
  type DesignContentView,
  type DesignExportManifest,
  type DesignFactDecision,
  type DesignWorkerRequest,
} from '../../server/src/modules/design-generation';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ProductMediaService, registerProductMediaRoutes } from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const owner = randomUUID();
const stranger = randomUUID();
const ownerToken = 's3p04-pg-owner-token-01';
const strangerToken = 's3p04-pg-stranger-token-02';
const auth = { authorization: `Bearer ${ownerToken}` };
const otherAuth = { authorization: `Bearer ${strangerToken}` };

let container: StartedPostgreSqlContainer;
let database: DatabaseContext;
let upstream: Awaited<ReturnType<typeof composeApp>>;
let sharedBlobStore: MemoryMediaBlobStore;
let testMediaService: ProductMediaService;
let designApp: ReturnType<typeof createHttpServer>;
let candidate: ReturnType<typeof composeDesignGenerationCandidate>;
const workerRequests: DesignWorkerRequest[] = [];
let failNextCopy = false;
const aiCallCounts = {
  understandProduct: 0,
  planAdaptiveCampaign: 0,
  compileImagePrompt: 0,
  writeMarketingContent: 0,
};
let lastCopyInput: { rewriteIntent?: string; hasPreviousCopy: boolean } | null = null;

function makeSpyAi(inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort {
  return {
    async understandProduct(input, images, options) {
      aiCallCounts.understandProduct += 1;
      return inner.understandProduct(input, images, options);
    },
    async planCampaign(input, options) {
      return inner.planCampaign(input, options);
    },
    async planAdaptiveCampaign(input, options) {
      aiCallCounts.planAdaptiveCampaign += 1;
      return inner.planAdaptiveCampaign!(input, options);
    },
    async compileImagePrompt(input, options) {
      aiCallCounts.compileImagePrompt += 1;
      return inner.compileImagePrompt(input, options);
    },
    async writeMarketingContent(input, options) {
      aiCallCounts.writeMarketingContent += 1;
      lastCopyInput = {
        rewriteIntent: input.rewriteIntent,
        hasPreviousCopy: Boolean(input.previousCopy),
      };
      if (failNextCopy) {
        failNextCopy = false;
        throw new DesignCapabilityError('BAD_OUTPUT', false, 'Simulated copy provider failure.');
      }
      return inner.writeMarketingContent(input, options);
    },
    async assessQuality(input, images, options) {
      return inner.assessQuality(input, images, options);
    },
  };
}

async function drainOrchestrator(maxSteps = 20) {
  for (let i = 0; i < maxSteps; i += 1) {
    const did = await candidate.orchestrator.processNext();
    if (!did) break;
  }
}

async function createCompletedAdaptiveGeneration() {
  const key = randomUUID();
  const project = await upstream.service.createProject(owner, key, {
    name: `S3P04 ${key.slice(0, 8)}`,
  });
  await upstream.service.putProduct(owner, project.id, {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    productType: 'Serum',
    description: 'Chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt nắp trắng.',
    benefits: [],
    ingredients: [],
    claims: [],
  });

  const mediaIds: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: i === 0 ? '#f5e9d6' : '#d8c3a5' },
    })
      .png()
      .toBuffer();
    const up = await testMediaService.upload(owner, project.id, {
      idempotencyKey: `s3p04-media-${key}-${i}`,
      bytes: png,
      originalFilename: `serum-${i + 1}.png`,
      role: i === 0 ? 'hero' : 'gallery',
    });
    mediaIds.push(up.media.id);
  }

  const ensured = await designApp.inject({
    method: 'PUT',
    url: `/api/v1/projects/${project.id}/design-campaign`,
    headers: auth,
    payload: {},
  });
  assert.equal(ensured.statusCode, 201, ensured.body);
  const campaignId = ensured.json<DesignCampaignView>().draft.id;

  await designApp.inject({
    method: 'PATCH',
    url: `/api/v1/design-campaigns/${campaignId}`,
    headers: auth,
    payload: {
      expectedRevision: 1,
      referenceIds: mediaIds,
      primaryMediaId: mediaIds[0]!,
      settings: {
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    },
  });

  await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/analyses`,
    headers: { ...auth, 'idempotency-key': `an-${key}` },
    payload: { expectedRevision: 2 },
  });
  await drainOrchestrator();

  const afterAnalysis = (
    await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${project.id}/design-campaign`,
      headers: auth,
    })
  ).json<DesignCampaignView>();
  assert.ok(afterAnalysis.analysis);

  const decisions: DesignFactDecision[] = afterAnalysis.analysis.facts.map((f) => ({
    factId: f.factId,
    action: 'ACCEPT',
  }));
  const confirmedProduct = (
    await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `cf-${key}` },
      payload: {
        expectedRevision: afterAnalysis.draft.revision,
        analysisId: afterAnalysis.analysis.id,
        decisions,
      },
    })
  ).json<DesignConfirmedView>();

  const savedCfg = (
    await designApp.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${campaignId}/adaptive-configuration`,
      headers: auth,
      payload: {
        expectedRevision: confirmedProduct.draftRevision,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'sculptural-luxury',
        imageCount: 2,
        aspectRatio: '1:1',
        humanPresence: 'PRODUCT_ONLY',
        creativeBrief: 'Premium editorial skincare photography.',
        includeContent: false,
        approvedProductProfileId: confirmedProduct.profile.id,
      },
    })
  ).json<{ draftRevision: number }>();

  const createdPlan = (
    await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/plan`,
      headers: { ...auth, 'idempotency-key': `pl-${key}` },
      payload: { expectedRevision: savedCfg.draftRevision },
    })
  ).json<DesignAdaptiveCampaignPlanView>();

  const confirmedPlan = (
    await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/plan/confirm`,
      headers: { ...auth, 'idempotency-key': `pc-${key}` },
      payload: {
        expectedRevision: createdPlan.draftRevision,
        planId: createdPlan.planId,
        expectedPlanDigest: createdPlan.planDigest,
      },
    })
  ).json<DesignAdaptiveCampaignPlanView>();

  const genRes = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/plan/generate`,
    headers: { ...auth, 'idempotency-key': `gen-${key}` },
    payload: {
      expectedRevision: confirmedPlan.draftRevision,
      planId: confirmedPlan.planId,
      expectedPlanRevision: confirmedPlan.planRevision,
      expectedPlanDigest: confirmedPlan.planDigest,
    },
  });
  assert.equal(genRes.statusCode, 202, genRes.body);
  const generationId = genRes.json<DesignAcceptedView>().generationId!;
  await drainOrchestrator();

  const execRes = await designApp.inject({
    method: 'GET',
    url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/execution`,
    headers: auth,
  });
  assert.equal(execRes.statusCode, 200, execRes.body);
  return {
    projectId: project.id,
    campaignId,
    generationId,
    execution: execRes.json<DesignAdaptiveGenerationExecutionView>(),
  };
}

describe('RECUT-DG-S3-P04 — Marketing Content Versioning, Rewrite, Grounding & Verified Export (MC01–MC12, EX01–EX08, CR01–CR06)', () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_s3p04_test')
      .withUsername('recut')
      .withPassword('recut')
      .start();

    database = createDatabaseContext(databaseConfig({ DATABASE_URL: container.getConnectionUri() }));
    await migrateDatabase(database);

    const foundation = new PostgresFoundationRepository(database.db);
    await foundation.createUser({ id: owner, email: 's3p04-owner@recut.test' });
    await foundation.createUser({ id: stranger, email: 's3p04-stranger@recut.test' });

    const tokens = new Map([
      [ownerToken, owner],
      [strangerToken, stranger],
    ]);

    upstream = await composeApp({
      database,
      env: {
        AUTH_MODE: 'dev',
        RECUT_DEV_TOKEN: ownerToken,
        RECUT_AI_PROVIDER: 'fake',
        RECUT_SCRIPT_PROVIDER: 'fake',
        RECUT_MEDIA_STORAGE: 'memory',
        NODE_ENV: 'test',
        SWAGGER_ENABLED: 'false',
      },
      verifier: new DevIdentityVerifier(tokens),
      logger: false,
    });

    sharedBlobStore = new MemoryMediaBlobStore();
    testMediaService = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      sharedBlobStore,
      new SharpImageInspector(),
      { storageEnvironment: 'test', blobProvider: 'memory' },
    );

    const mockWorker = new MockDesignWorker({
      onBeforeSubmit(input) {
        workerRequests.push(input.request);
      },
    });

    candidate = composeDesignGenerationCandidate(database.db, {
      blobStore: sharedBlobStore,
      blobProvider: 'memory',
      storageEnvironment: 'test',
      ai: new DesignAiBaselineAdapter(),
      wrapAi: makeSpyAi,
      worker: mockWorker,
      orchestratorOptions: {
        workerPollIntervalMs: 1,
        workerMaxPollAttempts: 20,
      },
    });

    designApp = createHttpServer(tokens, false);
    candidate.registerRoutes(designApp);
    registerProductMediaRoutes(designApp, testMediaService);
    await designApp.ready();
  });

  after(async () => {
    await designApp?.close();
    await upstream?.app.close();
    await database?.close();
    await container?.stop();
  });

  it('MC01–MC12 & CR01–CR06: generates, edits, rewrites, restores, survives failure, enforces grounding/idempotency/ownership with ZERO GPU calls', async () => {
    const fx = await createCompletedAdaptiveGeneration();
    const { campaignId, generationId } = fx;
    const workerCallsBefore = workerRequests.length;
    const vlmCallsBefore = aiCallCounts.understandProduct;
    const plannerCallsBefore = aiCallCounts.planAdaptiveCampaign;

    // Initial history starts empty with contentStatus = DISABLED
    const initHist = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/versions`,
      headers: auth,
    });
    assert.equal(initHist.statusCode, 200, initHist.body);
    assert.equal(initHist.json<DesignContentHistoryView>().latestVersion, 0);
    assert.equal(initHist.json<DesignContentHistoryView>().contentStatus, 'DISABLED');

    // MC12: Owner isolation on new endpoints
    const strangerHist = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/versions`,
      headers: otherAuth,
    });
    assert.equal(strangerHist.statusCode, 404);

    // MC01 + MC11: Initial AI content generation (idempotent replay returns identical jobId)
    const idemGen1 = `s3p04-gen-v1-${randomUUID()}`;
    const gen1 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/generate`,
      headers: { ...auth, 'idempotency-key': idemGen1 },
      payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
    });
    assert.equal(gen1.statusCode, 202, gen1.body);
    const gen1Replay = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/generate`,
      headers: { ...auth, 'idempotency-key': idemGen1 },
      payload: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE' },
    });
    assert.equal(gen1Replay.statusCode, 202);
    assert.equal(gen1Replay.json<DesignAcceptedView>().jobId, gen1.json<DesignAcceptedView>().jobId);

    await drainOrchestrator();
    assert.equal(workerRequests.length, workerCallsBefore, 'Zero GPU worker calls during marketing copy generation');
    assert.equal(aiCallCounts.understandProduct, vlmCallsBefore, 'Zero VLM calls');
    assert.equal(aiCallCounts.planAdaptiveCampaign, plannerCallsBefore, 'Zero Planner calls');

    const histV1 = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/versions`,
        headers: auth,
      })
    ).json<DesignContentHistoryView>();
    assert.equal(histV1.contentStatus, 'READY');
    assert.equal(histV1.latestVersion, 1);
    assert.equal(histV1.versions.length, 1);
    assert.equal(histV1.versions[0]!.source, 'MODEL');
    const v1Id = histV1.versions[0]!.id;
    const v1Headline = histV1.versions[0]!.fields.headline;

    // MC03: Grounding rejects forbidden claims in caption or hashtag during manual edit
    const badEdit = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content`,
      headers: { ...auth, 'idempotency-key': `bad-edit-${randomUUID()}` },
      payload: {
        expectedContentVersion: 1,
        fields: {
          headline: 'Good Molecules Serum',
          caption: 'Chai thủy tinh 30 mL.',
          cta: 'Lưu bài viết.',
          hashtags: ['#GoodMolecules', '#TriMunCapToc'],
        },
      },
    });
    assert.equal(badEdit.statusCode, 422, badEdit.body);

    // MC06: Valid manual edit creates immutable v2 USER with 0 AI calls
    const copyCallsBeforeEdit = aiCallCounts.writeMarketingContent;
    const goodEdit = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content`,
      headers: { ...auth, 'idempotency-key': `good-edit-${randomUUID()}` },
      payload: {
        expectedContentVersion: 1,
        fields: {
          headline: 'Chạm vào sự tinh giản cùng Good Molecules',
          caption: 'Chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt nắp trắng cho chu trình dưỡng da tối giản.',
          cta: 'Lưu bài viết và chia sẻ chu trình của bạn.',
          hashtags: ['#GoodMolecules', '#ChamSocDa', '#goodmolecules'],
        },
      },
    });
    assert.equal(goodEdit.statusCode, 200, goodEdit.body);
    const v2 = goodEdit.json<DesignContentView>();
    assert.equal(v2.version, 2);
    assert.equal(v2.source, 'USER');
    assert.deepEqual(v2.hashtags, ['#GoodMolecules', '#ChamSocDa']);
    assert.equal(aiCallCounts.writeMarketingContent, copyCallsBeforeEdit, 'Manual edit uses 0 AI calls');

    // MC07: AI rewrite with SHORTER creates immutable v3 MODEL with rewriteIntent metadata
    const rewriteRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/generate`,
      headers: { ...auth, 'idempotency-key': `rw-${randomUUID()}` },
      payload: { expectedContentVersion: 2, rewriteIntent: 'SHORTER' },
    });
    assert.equal(rewriteRes.statusCode, 202, rewriteRes.body);
    await drainOrchestrator();
    assert.equal(lastCopyInput?.rewriteIntent, 'SHORTER');
    assert.equal(lastCopyInput?.hasPreviousCopy, true);

    const histV3 = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/versions`,
        headers: auth,
      })
    ).json<DesignContentHistoryView>();
    assert.equal(histV3.latestVersion, 3);
    assert.equal(histV3.versions[2]!.source, 'MODEL');
    assert.equal(histV3.versions[2]!.rewriteIntent, 'SHORTER');

    // MC08: Restore v1 appends immutable v4 USER with restoredFromVersion = 1 (0 AI calls)
    const copyCallsBeforeRestore = aiCallCounts.writeMarketingContent;
    const restoreRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/select-version`,
      headers: { ...auth, 'idempotency-key': `restore-${randomUUID()}` },
      payload: { expectedContentVersion: 3, contentVersionId: v1Id },
    });
    assert.equal(restoreRes.statusCode, 200, restoreRes.body);
    const histV4 = restoreRes.json<DesignContentHistoryView>();
    assert.equal(histV4.latestVersion, 4);
    assert.equal(histV4.versions[3]!.source, 'USER');
    assert.equal(histV4.versions[3]!.restoredFromVersion, 1);
    assert.equal(histV4.versions[3]!.fields.headline, v1Headline);
    assert.equal(aiCallCounts.writeMarketingContent, copyCallsBeforeRestore, 'Version restore uses 0 AI calls');

    // MC10: Failed AI rewrite preserves v1..v4 and keeps contentStatus READY
    failNextCopy = true;
    const failRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/generate`,
      headers: { ...auth, 'idempotency-key': `fail-rw-${randomUUID()}` },
      payload: { expectedContentVersion: 4, rewriteIntent: 'MORE_PREMIUM' },
    });
    assert.equal(failRes.statusCode, 202, failRes.body);
    await drainOrchestrator();

    const histAfterFail = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/content/versions`,
        headers: auth,
      })
    ).json<DesignContentHistoryView>();
    assert.equal(histAfterFail.contentStatus, 'READY');
    assert.equal(histAfterFail.latestVersion, 4);
    assert.equal(histAfterFail.versions.length, 4);

    // EX01–EX08: Unapproved image export denied -> explicit approval -> verified SHA-256 image + UTF-8 .txt export
    const item1 = fx.execution.items[0]!;
    const item1VerId = item1.selectedVersionId!;
    const unapprovedExport = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/export`,
      headers: auth,
      payload: { assetVersionIds: [item1VerId], contentVersionId: histV4.versions[3]!.id },
    });
    assert.equal(unapprovedExport.statusCode, 409, 'Unapproved image must be blocked from export');

    // Explicit approval
    const approveRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/assets/${item1.slotId}/review`,
      headers: { ...auth, 'idempotency-key': `approve-${randomUUID()}` },
      payload: {
        expectedSlotRevision: item1.slotRevision,
        assetVersionId: item1VerId,
        decision: 'APPROVE',
      },
    });
    assert.equal(approveRes.statusCode, 200, approveRes.body);

    const exportRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generations/${generationId}/export`,
      headers: auth,
      payload: { assetVersionIds: [item1VerId], contentVersionId: histV4.versions[3]!.id },
    });
    assert.equal(exportRes.statusCode, 200, exportRes.body);
    const manifest = exportRes.json<DesignExportManifest>();
    assert.equal(manifest.assets.length, 1);
    assert.equal(manifest.assets[0]!.assetVersionId, item1VerId);
    assert.equal(manifest.assets[0]!.sha256, item1.artifact!.sha256);
    assert.ok(manifest.copy);
    assert.ok(manifest.copy.filename.endsWith('.txt'));
    assert.ok(manifest.copy.text.includes(v1Headline));

    // Stream artifact binary and verify SHA-256 byte integrity
    const binRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${manifest.assets[0]!.artifactId}/content`,
      headers: auth,
    });
    assert.equal(binRes.statusCode, 200);
    assert.equal(sha256Hex(binRes.rawPayload), manifest.assets[0]!.sha256);
    assert.equal(workerRequests.length, workerCallsBefore, 'Final check: ZERO GPU worker calls throughout entire S3-P04 lifecycle');
  });
});
