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
  DesignCampaignService,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  sha256Hex,
  type DesignAcceptedView,
  type DesignAdaptiveCampaignPlanView,
  type DesignAdaptiveGenerationExecutionView,
  type DesignAiCapabilitiesPort,
  type DesignCampaignView,
  type DesignConfirmedView,
  type DesignFactDecision,
  type DesignJobView,
  type DesignWorkerPort,
  type DesignWorkerRequest,
} from '../../server/src/modules/design-generation';
import type { DesignGenerationTransaction } from '../../server/src/modules/design-generation/application/ports/store';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ProductMediaService, registerProductMediaRoutes } from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const owner = randomUUID();
const stranger = randomUUID();
const ownerToken = 's3p01-pg-owner-deterministic-token-01';
const strangerToken = 's3p01-pg-stranger-deterministic-token-02';
const auth = { authorization: `Bearer ${ownerToken}` };
const otherAuth = { authorization: `Bearer ${strangerToken}` };

let container: StartedPostgreSqlContainer;
let database: DatabaseContext;
let upstream: Awaited<ReturnType<typeof composeApp>>;
let sharedBlobStore: MemoryMediaBlobStore;
let testMediaService: ProductMediaService;
let designApp: ReturnType<typeof createHttpServer>;
let candidate: ReturnType<typeof composeDesignGenerationCandidate>;
let workerRequests: DesignWorkerRequest[] = [];
let aiCallCounts = {
  understandProduct: 0,
  planCampaign: 0,
  planAdaptiveCampaign: 0,
  compileImagePrompt: 0,
  writeMarketingContent: 0,
};

function resetCallSpies() {
  workerRequests = [];
  aiCallCounts = {
    understandProduct: 0,
    planCampaign: 0,
    planAdaptiveCampaign: 0,
    compileImagePrompt: 0,
    writeMarketingContent: 0,
  };
}

function makeSpyAi(inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort {
  return {
    async understandProduct(input, images, options) {
      aiCallCounts.understandProduct += 1;
      return inner.understandProduct(input, images, options);
    },
    async planCampaign(input, options) {
      aiCallCounts.planCampaign += 1;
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
      return inner.writeMarketingContent(input, options);
    },
    async assessQuality(input, images, options) {
      return inner.assessQuality(input, images, options);
    },
  };
}

async function drainOrchestrator(orch: { processNext(): Promise<boolean> }, maxSteps = 20) {
  let processed = 0;
  for (let i = 0; i < maxSteps; i += 1) {
    const did = await orch.processNext();
    if (!did) break;
    processed += 1;
  }
  return processed;
}

async function createConfirmedAdaptiveFixture(options?: {
  readonly themeId?: 'sculptural-luxury' | 'optical-art' | 'botanical-editorial';
  readonly imageCount?: number;
  readonly humanPresence?: 'AUTO' | 'PRODUCT_ONLY' | 'INCLUDE_MODEL' | 'INCLUDE_HANDS';
  readonly confirmPlan?: boolean;
  readonly refCount?: 1 | 2;
}) {
  const key = randomUUID();
  const project = await upstream.service.createProject(owner, key, {
    name: `S3P01 ${key.slice(0, 8)}`,
  });
  await upstream.service.putProduct(owner, project.id, {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    productType: 'Serum',
    description: 'Amber glass dropper bottle skincare serum.',
    benefits: ['Improves uneven skin tone'],
    ingredients: [],
    claims: [],
  });

  const mediaIds: string[] = [];
  const colors = ['#f5e9d6', '#d8c3a5'];
  const refCount = options?.refCount ?? 2;
  for (let i = 0; i < refCount; i += 1) {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: colors[i]! },
    })
      .png()
      .toBuffer();
    const up = await testMediaService.upload(owner, project.id, {
      idempotencyKey: `s3-media-${key}-${i}`,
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

  const patched = await designApp.inject({
    method: 'PATCH',
    url: `/api/v1/design-campaigns/${campaignId}`,
    headers: auth,
    payload: {
      expectedRevision: 1,
      referenceIds: mediaIds,
      primaryMediaId: mediaIds[0]!,
      settings: {
        themeId: options?.themeId ?? 'sculptural-luxury',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    },
  });
  assert.equal(patched.statusCode, 200, patched.body);

  // Step 1: Analyze & confirm product profile
  const analyzed = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/analyses`,
    headers: { ...auth, 'idempotency-key': `an-${key}` },
    payload: { expectedRevision: 2 },
  });
  assert.equal(analyzed.statusCode, 202, analyzed.body);
  await drainOrchestrator(candidate.orchestrator);

  const afterAnalysis = (
    await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${project.id}/design-campaign`,
      headers: auth,
    })
  ).json<DesignCampaignView>();
  assert.ok(afterAnalysis.analysis, 'Expected analysis result');

  const decisions: DesignFactDecision[] = afterAnalysis.analysis.facts.map((f) => ({
    factId: f.factId,
    action: 'ACCEPT',
  }));
  const confirmedProduct = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/confirm`,
    headers: { ...auth, 'idempotency-key': `cf-${key}` },
    payload: {
      expectedRevision: afterAnalysis.draft.revision,
      analysisId: afterAnalysis.analysis.id,
      decisions,
    },
  });
  assert.equal(confirmedProduct.statusCode, 200, confirmedProduct.body);
  const prodConfirm = confirmedProduct.json<DesignConfirmedView>();

  // Step 2: Save adaptive configuration
  const savedCfg = await designApp.inject({
    method: 'PUT',
    url: `/api/v1/design-campaigns/${campaignId}/adaptive-configuration`,
    headers: auth,
    payload: {
      expectedRevision: prodConfirm.draftRevision,
      configurationVersion: 'adaptive-studio.v1',
      themeId: options?.themeId ?? 'sculptural-luxury',
      imageCount: options?.imageCount ?? 3,
      aspectRatio: '1:1',
      humanPresence: options?.humanPresence ?? 'INCLUDE_MODEL',
      creativeBrief: 'Premium artistic skincare campaign.',
      includeContent: false,
      approvedProductProfileId: prodConfirm.profile.id,
    },
  });
  assert.equal(savedCfg.statusCode, 200, savedCfg.body);
  const cfgRev = savedCfg.json<{ draftRevision: number }>().draftRevision;

  // Step 2: Create adaptive plan
  const createdPlanRes = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/plan`,
    headers: { ...auth, 'idempotency-key': `pl-${key}` },
    payload: { expectedRevision: cfgRev },
  });
  assert.equal(createdPlanRes.statusCode, 200, createdPlanRes.body);
  let plan = createdPlanRes.json<DesignAdaptiveCampaignPlanView>();
  assert.equal(plan.status, 'PLAN_REVIEW');

  if (options?.confirmPlan !== false) {
    const confirmedPlanRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/plan/confirm`,
      headers: { ...auth, 'idempotency-key': `pc-${key}` },
      payload: {
        expectedRevision: plan.draftRevision,
        planId: plan.planId,
        expectedPlanDigest: plan.planDigest,
      },
    });
    assert.equal(confirmedPlanRes.statusCode, 200, confirmedPlanRes.body);
    plan = confirmedPlanRes.json<DesignAdaptiveCampaignPlanView>();
    assert.equal(plan.status, 'PLAN_CONFIRMED');
  }

  return {
    projectId: project.id,
    campaignId,
    mediaIds,
    profileId: prodConfirm.profile.id,
    plan,
  };
}

describe('RECUT-DG-S3-P01 — Adaptive Generation Integration (Disposable PostgreSQL)', () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_s3p01_test')
      .withUsername('recut')
      .withPassword('recut')
      .start();

    database = createDatabaseContext(databaseConfig({ DATABASE_URL: container.getConnectionUri() }));
    await migrateDatabase(database);

    const foundation = new PostgresFoundationRepository(database.db);
    await foundation.createUser({ id: owner, email: 's3p01-owner@recut.test' });
    await foundation.createUser({ id: stranger, email: 's3p01-stranger@recut.test' });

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

  it('GA01, EX02, EX05, EX06, EX07, EX09, PS01–PS06: executes confirmed 3-image plan with exact UTF-8 prompts, exact refs, zero AI calls, immutable snapshot after edits, reload persistence, and owner isolation', async () => {
    const fix = await createConfirmedAdaptiveFixture({
      themeId: 'sculptural-luxury',
      imageCount: 3,
      humanPresence: 'INCLUDE_MODEL',
      refCount: 2,
    });
    const originalPlanDigest = fix.plan.planDigest!;
    const originalPromptHashes = fix.plan.compiledPrompts.map((p) => sha256Hex(p.prompt));

    resetCallSpies();

    // GA01: Admit generation directly from confirmed adaptive plan
    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `gen-${randomUUID()}` },
      payload: {
        expectedRevision: fix.plan.draftRevision,
        planId: fix.plan.planId,
        expectedPlanRevision: fix.plan.planRevision,
        expectedPlanDigest: fix.plan.planDigest,
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    const accepted = genRes.json<DesignAcceptedView>();
    assert.equal(accepted.simulated, true);
    assert.ok(accepted.generationId);
    assert.equal(genRes.headers.location, `/api/v1/design-jobs/${accepted.jobId}`);

    // Execute queued generation via orchestrator + mock worker
    await drainOrchestrator(candidate.orchestrator);

    // EX09: ZERO Planner, VLM, Compiler, or Marketing Copy calls during generation!
    assert.equal(aiCallCounts.understandProduct, 0);
    assert.equal(aiCallCounts.planCampaign, 0);
    assert.equal(aiCallCounts.planAdaptiveCampaign, 0);
    assert.equal(aiCallCounts.compileImagePrompt, 0);
    assert.equal(aiCallCounts.writeMarketingContent, 0);

    // EX02: 3 Image Plans -> 3 worker submissions with exact UTF-8 prompt & ordered references
    assert.equal(workerRequests.length, 3);
    for (let i = 0; i < 3; i += 1) {
      const expectedCompiled = fix.plan.compiledPrompts[i]!;
      const submitted = workerRequests[i]!;
      // EX05: Exact UTF-8 prompt byte-for-byte + SHA-256 hash match
      assert.equal(submitted.prompt, expectedCompiled.prompt);
      assert.equal(sha256Hex(submitted.prompt), originalPromptHashes[i]);
      // EX06: Exact reference slot count and order
      assert.equal(submitted.references.length, expectedCompiled.referenceBindings.length);
      assert.deepEqual(
        submitted.references.map((r) => r.slot),
        expectedCompiled.referenceBindings.map((b) => b.slot),
      );
    }

    // Regression guard: GET /api/v1/projects/:projectId/design-campaign must pass strict OpenAPI response
    // validation after adaptive generation (generation.settings must be sanitized via toWireSettings).
    const campAfterGen = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fix.projectId}/design-campaign?generationId=${accepted.generationId}`,
      headers: auth,
    });
    assert.equal(campAfterGen.statusCode, 200, campAfterGen.body);
    assert.equal(campAfterGen.json<DesignCampaignView>().generation?.id, accepted.generationId);

    // PS01, PS02, PS06: Read execution view & verify provenance, outputs, and simulated flag
    const execRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/execution`,
      headers: auth,
    });
    assert.equal(execRes.statusCode, 200, execRes.body);
    const execution = execRes.json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execution.planId, fix.plan.planId);
    assert.equal(execution.planDigest, originalPlanDigest);
    assert.equal(execution.simulated, true);
    assert.equal(execution.progress.total, 3);
    assert.equal(execution.progress.completed, 3);
    assert.equal(execution.progress.failed, 0);
    assert.deepEqual(
      execution.items.map((item) => item.imagePlanId),
      ['image-01', 'image-02', 'image-03'],
    );
    assert.deepEqual(
      execution.items.map((item) => item.compiledPromptHash),
      originalPromptHashes,
    );
    for (const item of execution.items) {
      assert.ok(item.artifact?.id);
      assert.ok(item.workerRemoteId);
      // PS03: Owner can download artifact bytes
      const artRes = await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${item.artifact!.id}/content`,
        headers: auth,
      });
      assert.equal(artRes.statusCode, 200);
      assert.equal(artRes.headers['x-content-sha256'], item.artifact!.sha256);

      // PS04: Wrong owner denied access to artifact
      const strangerArt = await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${item.artifact!.id}/content`,
        headers: otherAuth,
      });
      assert.equal(strangerArt.statusCode, 404);
    }

    // PS04: Wrong owner denied access to execution view
    const strangerExec = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/execution`,
      headers: otherAuth,
    });
    assert.equal(strangerExec.statusCode, 404);

    // EX07 & PS05: Later Step 2 config edit after admission does NOT mutate admitted execution or historical plan digest
    const editRes = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${fix.campaignId}/adaptive-configuration`,
      headers: auth,
      payload: {
        expectedRevision: fix.plan.draftRevision,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'optical-art',
        imageCount: 5,
        aspectRatio: '1:1',
        humanPresence: 'PRODUCT_ONLY',
        creativeBrief: 'Changed after generation admission.',
        includeContent: false,
        approvedProductProfileId: fix.profileId,
      },
    });
    assert.equal(editRes.statusCode, 200, editRes.body);

    const execAfterEdit = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execAfterEdit.themeId, 'sculptural-luxury');
    assert.equal(execAfterEdit.items.length, 3);
    assert.equal(execAfterEdit.planDigest, originalPlanDigest);
    assert.deepEqual(
      execAfterEdit.items.map((item) => item.compiledPromptHash),
      originalPromptHashes,
    );

    // PS05: Persisted plan record digest & prompt hashes remain untouched
    const planAfter = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix.campaignId}/plan`,
        headers: auth,
      })
    ).json<DesignAdaptiveCampaignPlanView>();
    assert.equal(planAfter.planDigest, originalPlanDigest);
    assert.deepEqual(
      planAfter.compiledPrompts.map((p) => sha256Hex(p.prompt)),
      originalPromptHashes,
    );
  });

  it('EX01, EX03, EX04: supports 1-image, 5-image, and 3x repeated PRODUCT_ONLY subject plans independently', async () => {
    // EX01: 1-image plan
    const fix1 = await createConfirmedAdaptiveFixture({ imageCount: 1, humanPresence: 'AUTO', refCount: 1 });
    resetCallSpies();
    const g1 = (
      await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fix1.campaignId}/plan/generate`,
        headers: { ...auth, 'idempotency-key': `g1-${randomUUID()}` },
        payload: {
          expectedRevision: fix1.plan.draftRevision,
          planId: fix1.plan.planId,
          expectedPlanRevision: fix1.plan.planRevision,
          expectedPlanDigest: fix1.plan.planDigest,
        },
      })
    ).json<DesignAcceptedView>();
    await drainOrchestrator(candidate.orchestrator);
    assert.equal(workerRequests.length, 1);
    const e1 = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix1.campaignId}/generations/${g1.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(e1.items.length, 1);
    assert.equal(e1.progress.completed, 1);

    // EX03: 5-image plan
    const fix5 = await createConfirmedAdaptiveFixture({ imageCount: 5, humanPresence: 'AUTO', refCount: 2 });
    resetCallSpies();
    const g5 = (
      await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fix5.campaignId}/plan/generate`,
        headers: { ...auth, 'idempotency-key': `g5-${randomUUID()}` },
        payload: {
          expectedRevision: fix5.plan.draftRevision,
          planId: fix5.plan.planId,
          expectedPlanRevision: fix5.plan.planRevision,
          expectedPlanDigest: fix5.plan.planDigest,
        },
      })
    ).json<DesignAcceptedView>();
    await drainOrchestrator(candidate.orchestrator);
    assert.equal(workerRequests.length, 5);
    const e5 = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix5.campaignId}/generations/${g5.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(e5.items.length, 5);
    assert.equal(e5.progress.completed, 5);

    // EX04: 3x repeated PRODUCT_ONLY concepts -> 3 independent logical jobs & distinct slotIds
    const fixProd = await createConfirmedAdaptiveFixture({
      themeId: 'optical-art',
      imageCount: 3,
      humanPresence: 'PRODUCT_ONLY',
      refCount: 2,
    });
    resetCallSpies();
    const gp = (
      await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fixProd.campaignId}/plan/generate`,
        headers: { ...auth, 'idempotency-key': `gp-${randomUUID()}` },
        payload: {
          expectedRevision: fixProd.plan.draftRevision,
          planId: fixProd.plan.planId,
          expectedPlanRevision: fixProd.plan.planRevision,
          expectedPlanDigest: fixProd.plan.planDigest,
        },
      })
    ).json<DesignAcceptedView>();
    await drainOrchestrator(candidate.orchestrator);
    const ep = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fixProd.campaignId}/generations/${gp.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(ep.items.length, 3);
    assert.ok(ep.items.every((i) => i.subjectType === 'PRODUCT_ONLY'));
    assert.equal(new Set(ep.items.map((i) => i.slotId)).size, 3);
    assert.equal(new Set(ep.items.map((i) => i.imagePlanId)).size, 3);
    assert.equal(ep.progress.completed, 3);
    assert.equal(aiCallCounts.planCampaign + aiCallCounts.compileImagePrompt, 0);
  });

  it('GA02–GA07: rejects unconfirmed plan, stale plan, wrong revision/digest, wrong owner, profile binding drift, and missing required reference safely', async () => {
    // GA02: Unconfirmed plan rejected (both on /plan/generate and legacy /generate — never falls back!)
    const unconfirmed = await createConfirmedAdaptiveFixture({ confirmPlan: false });
    const ga02 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${unconfirmed.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `ga02-${randomUUID()}` },
      payload: {
        expectedRevision: unconfirmed.plan.draftRevision,
        planId: unconfirmed.plan.planId,
        expectedPlanRevision: unconfirmed.plan.planRevision,
        expectedPlanDigest: unconfirmed.plan.planDigest,
      },
    });
    assert.equal(ga02.statusCode, 422);
    assert.equal(ga02.json<{ code: string }>().code, 'DESIGN_CONFIRMATION_INCOMPLETE');

    const campUnconf = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${unconfirmed.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const legacyFallbackAttempt = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${unconfirmed.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `ga02-leg-${randomUUID()}` },
      payload: {
        expectedRevision: campUnconf.draft.revision,
        eligibilityDigest: campUnconf.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(legacyFallbackAttempt.statusCode, 422);
    assert.equal(legacyFallbackAttempt.json<{ code: string }>().code, 'DESIGN_CONFIRMATION_INCOMPLETE');

    // GA04 & GA05: Wrong plan digest / revision & wrong owner
    const valid = await createConfirmedAdaptiveFixture({ imageCount: 2, refCount: 2 });
    const ga04 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${valid.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `ga04-${randomUUID()}` },
      payload: {
        expectedRevision: valid.plan.draftRevision,
        planId: valid.plan.planId,
        expectedPlanRevision: valid.plan.planRevision,
        expectedPlanDigest: '0'.repeat(64),
      },
    });
    assert.equal(ga04.statusCode, 409);
    assert.equal(ga04.json<{ code: string }>().code, 'DESIGN_REVISION_CONFLICT');

    const ga05 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${valid.campaignId}/plan/generate`,
      headers: { ...otherAuth, 'idempotency-key': `ga05-${randomUUID()}` },
      payload: {
        expectedRevision: valid.plan.draftRevision,
        planId: valid.plan.planId,
        expectedPlanRevision: valid.plan.planRevision,
        expectedPlanDigest: valid.plan.planDigest,
      },
    });
    assert.equal(ga05.statusCode, 404);

    // GA03: Stale plan after config edit rejected
    const staleEdit = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/design-campaigns/${valid.campaignId}/adaptive-configuration`,
      headers: auth,
      payload: {
        expectedRevision: valid.plan.draftRevision,
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'optical-art',
        imageCount: 2,
        aspectRatio: '1:1',
        humanPresence: 'PRODUCT_ONLY',
        creativeBrief: '',
        includeContent: false,
        approvedProductProfileId: valid.profileId,
      },
    });
    assert.equal(staleEdit.statusCode, 200);
    const staleRev = staleEdit.json<{ draftRevision: number }>().draftRevision;
    const ga03 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${valid.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `ga03-${randomUUID()}` },
      payload: {
        expectedRevision: staleRev,
        planId: valid.plan.planId,
        expectedPlanRevision: valid.plan.planRevision,
        expectedPlanDigest: valid.plan.planDigest,
      },
    });
    assert.equal(ga03.statusCode, 409);
    assert.equal(ga03.json<{ code: string }>().code, 'DESIGN_ANALYSIS_STALE');

    // GA06: Product Profile revised -> old confirmed plan rejected as stale (profile binding changed)
    const profFix = await createConfirmedAdaptiveFixture({ imageCount: 2, refCount: 1 });
    const revRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${profFix.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `rev-${randomUUID()}` },
      payload: {
        expectedRevision: profFix.plan.draftRevision,
        baseProfileId: profFix.profileId,
        baseProfileVersion: 1,
        confirm: true,
        changes: { summary: 'Updated approved summary after plan confirmation.' },
      },
    });
    assert.equal(revRes.statusCode, 200, revRes.body);
    const newRev = revRes.json<{ draftRevision: number }>().draftRevision;
    const ga06 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${profFix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `ga06-${randomUUID()}` },
      payload: {
        expectedRevision: newRev,
        planId: profFix.plan.planId,
        expectedPlanRevision: profFix.plan.planRevision,
        expectedPlanDigest: profFix.plan.planDigest,
      },
    });
    assert.equal(ga06.statusCode, 409);
    assert.equal(ga06.json<{ code: string }>().code, 'DESIGN_ANALYSIS_STALE');

    // GA07: Pinned-media protection blocks HTTP delete (409 MEDIA_IN_USE), AND if a bound reference
    // asset becomes unavailable in storage (status='deleted'), admission fails safely without starting worker.
    const refFix = await createConfirmedAdaptiveFixture({ imageCount: 2, refCount: 2 });
    const delRef = await designApp.inject({
      method: 'DELETE',
      url: `/api/v1/product-media/${refFix.mediaIds[1]}`,
      headers: auth,
    });
    assert.equal(delRef.statusCode, 409, delRef.body);
    assert.equal(delRef.json<{ code: string }>().code, 'MEDIA_IN_USE');
    await database.pool.query(
      `UPDATE assets SET status = 'deleted' WHERE id = (SELECT asset_id FROM product_media WHERE id = $1)`,
      [refFix.mediaIds[1]],
    );
    const ga07 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${refFix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `ga07-${randomUUID()}` },
      payload: {
        expectedRevision: refFix.plan.draftRevision,
        planId: refFix.plan.planId,
        expectedPlanRevision: refFix.plan.planRevision,
        expectedPlanDigest: refFix.plan.planDigest,
      },
    });
    assert.ok(ga07.statusCode === 409 || ga07.statusCode === 422, ga07.body);
  });

  it('GA08, RL06: rejects unsupported worker settings without silent substitution and returns 503 when worker is unavailable', async () => {
    const fix = await createConfirmedAdaptiveFixture({ imageCount: 2, refCount: 1 });
    const store = new PostgresDesignGenerationStore(database.db);
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore, {
      storageEnvironment: 'test',
      blobProvider: 'memory',
    });

    // GA08: Worker only supports 512x512 (not 1024x1024) -> rejected without silently changing resolution
    const smallWorker: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities'> = {
      async getHealth() {
        return { protocol: 'design-worker.v1', ready: true, workerEpoch: 'small_1' };
      },
      async getCapabilities() {
        return {
          protocol: 'design-worker.v1',
          ready: true,
          workerEpoch: 'small_1',
          minimumReceiptRetentionSec: 3600,
          profiles: [
            {
              id: 'small-only-profile',
              workflowDigest: 'a'.repeat(64),
              modelDigest: 'b'.repeat(64),
              runtimeRevision: 'small-1',
              maxReferences: 2,
              maxConcurrency: 1,
              maxPromptBytes: 2800,
              maxReferenceBytes: 2_097_152,
              maxTotalReferenceBytes: 4_194_304,
              maxOutputBytes: 16_777_216,
              sizes: [{ width: 512, height: 512 }],
              cancellation: 'NONE',
            },
          ],
        };
      },
    };
    const svcSmall = new DesignCampaignService(store, media, { worker: smallWorker });
    await assert.rejects(
      () =>
        svcSmall.generateDesignAdaptiveCampaign(owner, fix.campaignId, `ga08-${randomUUID()}`, {
          expectedRevision: fix.plan.draftRevision,
          planId: fix.plan.planId!,
          expectedPlanRevision: fix.plan.planRevision!,
          expectedPlanDigest: fix.plan.planDigest!,
        }),
      (err: unknown) => err instanceof Error && 'code' in err && (err as { code: string }).code === 'VALIDATION_ERROR',
    );

    // RL06: Worker unavailable -> truthful recoverable DESIGN_WORKER_UNAVAILABLE
    const downWorker: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities'> = {
      async getHealth() {
        return { protocol: 'design-worker.v1', ready: false, workerEpoch: 'down' };
      },
      async getCapabilities() {
        return {
          protocol: 'design-worker.v1',
          ready: false,
          workerEpoch: 'down',
          minimumReceiptRetentionSec: 3600,
          profiles: [],
        };
      },
    };
    const svcDown = new DesignCampaignService(store, media, { worker: downWorker });
    await assert.rejects(
      () =>
        svcDown.generateDesignAdaptiveCampaign(owner, fix.campaignId, `rl06-${randomUUID()}`, {
          expectedRevision: fix.plan.draftRevision,
          planId: fix.plan.planId!,
          expectedPlanRevision: fix.plan.planRevision!,
          expectedPlanDigest: fix.plan.planDigest!,
        }),
      (err: unknown) =>
        err instanceof Error && 'code' in err && (err as { code: string }).code === 'DESIGN_WORKER_UNAVAILABLE',
    );
  });

  it('RL01, RL02, RL03: idempotency replay prevents duplicates, concurrent requests block atomically, and aborted admission leaves zero orphan records', async () => {
    const fix = await createConfirmedAdaptiveFixture({ imageCount: 3, refCount: 1 });
    const sameKey = `rl01-${randomUUID()}`;
    const payload = {
      expectedRevision: fix.plan.draftRevision,
      planId: fix.plan.planId,
      expectedPlanRevision: fix.plan.planRevision,
      expectedPlanDigest: fix.plan.planDigest,
    };

    // RL01: Double submission with same key -> exact same jobId & generationId
    const first = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': sameKey },
      payload,
    });
    assert.equal(first.statusCode, 202);
    const second = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': sameKey },
      payload,
    });
    assert.equal(second.statusCode, 202);
    assert.equal(second.json<DesignAcceptedView>().jobId, first.json<DesignAcceptedView>().jobId);
    assert.equal(second.json<DesignAcceptedView>().generationId, first.json<DesignAcceptedView>().generationId);

    // RL02: Second concurrent request with a DIFFERENT idempotency key while job is QUEUED -> 409 DESIGN_JOB_ACTIVE
    const dupOtherKey = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `rl02-${randomUUID()}` },
      payload,
    });
    assert.equal(dupOtherKey.statusCode, 409);
    assert.equal(dupOtherKey.json<{ code: string }>().code, 'DESIGN_JOB_ACTIVE');

    // Drain cleanly
    await drainOrchestrator(candidate.orchestrator);

    // RL03: Failed admission transaction leaves zero partial generation/slot rows
    const fixTx = await createConfirmedAdaptiveFixture({ imageCount: 2, refCount: 1 });
    const baseStore = new PostgresDesignGenerationStore(database.db);
    const failingStore = Object.create(baseStore) as PostgresDesignGenerationStore;
    failingStore.transaction = async <T>(work: (tx: DesignGenerationTransaction) => Promise<T>): Promise<T> =>
      baseStore.transaction(async (tx) => {
        const wrappedTx: DesignGenerationTransaction = Object.create(tx);
        wrappedTx.insertJob = async () => {
          throw new Error('simulated_db_failure_after_slots');
        };
        return work(wrappedTx);
      });
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore, {
      storageEnvironment: 'test',
      blobProvider: 'memory',
    });
    const svcFail = new DesignCampaignService(failingStore, media, {});
    await assert.rejects(() =>
      svcFail.generateDesignAdaptiveCampaign(owner, fixTx.campaignId, `rl03-${randomUUID()}`, {
        expectedRevision: fixTx.plan.draftRevision,
        planId: fixTx.plan.planId!,
        expectedPlanRevision: fixTx.plan.planRevision!,
        expectedPlanDigest: fixTx.plan.planDigest!,
      }),
    );
    const latestAfterRollback = await baseStore.findLatestGenerationForCampaign(fixTx.campaignId);
    assert.equal(latestAfterRollback, undefined);
  });

  it('RL04, RL05, RL07, RL08: partial worker failure preserves successful outputs, single-image retry targets ONLY failed image with exact prompt/refs, expired lease recovers, and publication failure cleans up pending asset', async () => {
    const fix = await createConfirmedAdaptiveFixture({
      themeId: 'optical-art',
      imageCount: 3,
      humanPresence: 'PRODUCT_ONLY',
      refCount: 2,
    });

    const submittedByPrompt: { prompt: string; slotId: string; refs: number }[] = [];
    const partialWorker = new MockDesignWorker({
      failOnceOrdinals: [2], // Fail ONLY image-02 on attempt 1; succeed on retry!
      onBeforeSubmit(input) {
        submittedByPrompt.push({
          prompt: input.request.prompt,
          slotId: input.request.slotId,
          refs: input.request.references.length,
        });
      },
    });
    const store = new PostgresDesignGenerationStore(database.db);
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore, {
      storageEnvironment: 'test',
      blobProvider: 'memory',
    });
    const spyAi = makeSpyAi(new DesignAiBaselineAdapter());
    const partialOrch = new DesignJobOrchestrator(store, media, spyAi, partialWorker, {
      workerPollIntervalMs: 1,
      workerMaxPollAttempts: 10,
    });

    resetCallSpies();
    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/plan/generate`,
      headers: { ...auth, 'idempotency-key': `rl04-${randomUUID()}` },
      payload: {
        expectedRevision: fix.plan.draftRevision,
        planId: fix.plan.planId,
        expectedPlanRevision: fix.plan.planRevision,
        expectedPlanDigest: fix.plan.planDigest,
      },
    });
    assert.equal(genRes.statusCode, 202);
    const accepted = genRes.json<DesignAcceptedView>();

    await drainOrchestrator(partialOrch);

    // RL04: image-01 & image-03 succeeded; image-02 failed
    const execPartial = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execPartial.progress.completed, 2);
    assert.equal(execPartial.progress.failed, 1);
    const img1Before = execPartial.items[0]!;
    const img2Before = execPartial.items[1]!;
    const img3Before = execPartial.items[2]!;
    assert.equal(img1Before.jobState, 'REVIEW_REQUIRED');
    assert.equal(img2Before.jobState, 'FAILED_RETRYABLE');
    assert.equal(img2Before.canRetry, true);
    assert.equal(img3Before.jobState, 'REVIEW_REQUIRED');
    assert.ok(img1Before.outputAssetVersionId);
    assert.ok(img3Before.outputAssetVersionId);

    // RL05: Single-image retry targets ONLY image-02 via regenerateDesignAsset (ASSET_REGEN)
    const submitsBeforeRetry = submittedByPrompt.length;
    const retryRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/assets/${img2Before.slotId}/regenerate`,
      headers: { ...auth, 'idempotency-key': `rl05-${randomUUID()}` },
      payload: { expectedSlotRevision: img2Before.slotRevision },
    });
    assert.equal(retryRes.statusCode, 202, retryRes.body);
    await drainOrchestrator(partialOrch);

    // Exactly 1 new worker submission, targeting ONLY image-02 with exact persisted prompt!
    assert.equal(submittedByPrompt.length, submitsBeforeRetry + 1);
    const retrySub = submittedByPrompt[submittedByPrompt.length - 1]!;
    assert.equal(retrySub.slotId, img2Before.slotId);
    assert.equal(retrySub.prompt, fix.plan.compiledPrompts[1]!.prompt);
    assert.equal(aiCallCounts.planCampaign + aiCallCounts.compileImagePrompt + aiCallCounts.planAdaptiveCampaign, 0);

    const execFinal = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fix.campaignId}/generations/${accepted.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execFinal.progress.completed, 3);
    assert.equal(execFinal.progress.failed, 0);
    assert.equal(execFinal.jobState, 'SUCCEEDED');
    // Successful outputs from attempt 1 remained completely unchanged!
    assert.equal(execFinal.items[0]!.outputAssetVersionId, img1Before.outputAssetVersionId);
    assert.equal(execFinal.items[2]!.outputAssetVersionId, img3Before.outputAssetVersionId);
    assert.ok(execFinal.items[1]!.outputAssetVersionId);

    // RL07: Expired lease recovery recovers interrupted RUNNING job safely after simulated restart
    const fixRestart = await createConfirmedAdaptiveFixture({ imageCount: 1, refCount: 1 });
    const gRestart = (
      await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fixRestart.campaignId}/plan/generate`,
        headers: { ...auth, 'idempotency-key': `rl07-${randomUUID()}` },
        payload: {
          expectedRevision: fixRestart.plan.draftRevision,
          planId: fixRestart.plan.planId,
          expectedPlanRevision: fixRestart.plan.planRevision,
          expectedPlanDigest: fixRestart.plan.planDigest,
        },
      })
    ).json<DesignAcceptedView>();
    // Simulate process crash mid-lease by claiming job with an already-expired lease
    const past = new Date(Date.now() - 60_000);
    await store.claimNextDueJob(past, randomUUID(), past);
    const recoveredCount = await candidate.orchestrator.recoverInterruptedJobs(new Date());
    assert.equal(recoveredCount, 1);
    const jobAfterRecover = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-jobs/${gRestart.jobId}`,
        headers: auth,
      })
    ).json<DesignJobView>();
    assert.equal(jobAfterRecover.state, 'FAILED_RETRYABLE');
    // Retry recovered job -> completes cleanly!
    const retriedRestart = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-jobs/${gRestart.jobId}/retry`,
      headers: { ...auth, 'idempotency-key': `rl07-retry-${randomUUID()}` },
      payload: {},
    });
    assert.equal(retriedRestart.statusCode, 202);
    await drainOrchestrator(candidate.orchestrator);
    const execRestart = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fixRestart.campaignId}/generations/${gRestart.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execRestart.progress.completed, 1);

    // RL08: Publication blob-upload failure triggers existing compensation cleanup without committing broken asset
    const fixPubFail = await createConfirmedAdaptiveFixture({ imageCount: 1, refCount: 1 });
    const gPub = (
      await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${fixPubFail.campaignId}/plan/generate`,
        headers: { ...auth, 'idempotency-key': `rl08-${randomUUID()}` },
        payload: {
          expectedRevision: fixPubFail.plan.draftRevision,
          planId: fixPubFail.plan.planId,
          expectedPlanRevision: fixPubFail.plan.planRevision,
          expectedPlanDigest: fixPubFail.plan.planDigest,
        },
      })
    ).json<DesignAcceptedView>();

    const failingUploadMedia = Object.create(media) as DesignMediaAdapter;
    failingUploadMedia.storePrivateBlob = async (input) => {
      if (input.kind === 'IMAGE') {
        throw new Error('simulated_cloudinary_upload_failure');
      }
      return media.storePrivateBlob(input);
    };
    const pubFailOrch = new DesignJobOrchestrator(store, failingUploadMedia, spyAi, new MockDesignWorker(), {
      workerPollIntervalMs: 1,
      workerMaxPollAttempts: 10,
    });
    await drainOrchestrator(pubFailOrch);
    const execPubFail = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fixPubFail.campaignId}/generations/${gPub.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    assert.equal(execPubFail.progress.completed, 0);
    assert.equal(execPubFail.progress.failed, 1);
    assert.equal(execPubFail.items[0]!.outputAssetVersionId, null);
  });

  it('EX08: preserves backward-compatible legacy role-based generation for non-adaptive historical campaigns', async () => {
    const key = randomUUID();
    const project = await upstream.service.createProject(owner, key, { name: `Legacy ${key.slice(0, 6)}` });
    await upstream.service.putProduct(owner, project.id, {
      name: 'Legacy Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      productType: 'Serum',
      description: 'Legacy role-based flow verification.',
      benefits: ['Hydration'],
      ingredients: [],
      claims: [],
    });
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#f5e9d6' } })
      .png()
      .toBuffer();
    const up = await testMediaService.upload(owner, project.id, {
      idempotencyKey: `leg-m-${key}`,
      bytes: png,
      originalFilename: 'legacy-front.png',
      role: 'hero',
    });
    const ensured = (
      await designApp.inject({
        method: 'PUT',
        url: `/api/v1/projects/${project.id}/design-campaign`,
        headers: auth,
        payload: {},
      })
    ).json<DesignCampaignView>();
    const cid = ensured.draft.id;
    await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${cid}`,
      headers: auth,
      payload: {
        expectedRevision: 1,
        referenceIds: [up.media.id],
        primaryMediaId: up.media.id,
        settings: {
          themeId: 'botanical-editorial',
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
      url: `/api/v1/design-campaigns/${cid}/analyses`,
      headers: { ...auth, 'idempotency-key': `leg-a-${key}` },
      payload: { expectedRevision: 2 },
    });
    await drainOrchestrator(candidate.orchestrator);
    const afterA = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${project.id}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${cid}/confirm`,
      headers: { ...auth, 'idempotency-key': `leg-c-${key}` },
      payload: {
        expectedRevision: afterA.draft.revision,
        analysisId: afterA.analysis!.id,
        decisions: afterA.analysis!.facts.map((f) => ({ factId: f.factId, action: 'ACCEPT' })),
      },
    });
    const readyCamp = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${project.id}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const legGen = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${cid}/generate`,
      headers: { ...auth, 'idempotency-key': `leg-g-${key}` },
      payload: {
        expectedRevision: readyCamp.draft.revision,
        eligibilityDigest: readyCamp.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(legGen.statusCode, 202, legGen.body);
    await drainOrchestrator(candidate.orchestrator);
    const doneCamp = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${project.id}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    assert.equal(doneCamp.generation?.assets.length, 1);
    assert.equal(doneCamp.generation?.assets[0]?.jobState, 'REVIEW_REQUIRED');
  });
});
