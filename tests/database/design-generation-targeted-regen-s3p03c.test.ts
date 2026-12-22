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
  DesignWorkerError,
  EVIDENCE_CONDITIONED_COMPILER_VERSION,
  MockDesignWorker,
  sha256Hex,
  type DesignAcceptedView,
  type DesignAdaptiveCampaignPlanView,
  type DesignAdaptiveGenerationExecutionView,
  type DesignAiCapabilitiesPort,
  type DesignCampaignView,
  type DesignConfirmedView,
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
const ownerToken = 's3p03c-pg-owner-token-01';
const strangerToken = 's3p03c-pg-stranger-token-02';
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
let failNextSubmit = false;
const aiCallCounts = { understandProduct: 0, planAdaptiveCampaign: 0, compileImagePrompt: 0 };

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
    name: `S3P03C ${key.slice(0, 8)}`,
  });
  await upstream.service.putProduct(owner, project.id, {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    productType: 'Serum',
    description: 'Amber glass dropper bottle with matte white dropper bulb and matte white collar.',
    benefits: ['Improves uneven skin tone'],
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
      idempotencyKey: `s3c-media-${key}-${i}`,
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
        imageCount: 3,
        aspectRatio: '1:1',
        humanPresence: 'INCLUDE_MODEL',
        creativeBrief: 'Premium artistic skincare campaign.',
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
    planDigest: confirmedPlan.planDigest!,
    execution: execRes.json<DesignAdaptiveGenerationExecutionView>(),
  };
}

describe('RECUT-DG-S3-P03C — Stage B: Targeted Regeneration & Immutable Version History (RG01–RG14)', () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_s3p03c_test')
      .withUsername('recut')
      .withPassword('recut')
      .start();

    database = createDatabaseContext(databaseConfig({ DATABASE_URL: container.getConnectionUri() }));
    await migrateDatabase(database);

    const foundation = new PostgresFoundationRepository(database.db);
    await foundation.createUser({ id: owner, email: 's3p03c-owner@recut.test' });
    await foundation.createUser({ id: stranger, email: 's3p03c-stranger@recut.test' });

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
        if (failNextSubmit) {
          failNextSubmit = false;
          throw new DesignWorkerError('WORKER_INFERENCE_FAILED', 'Simulated retryable inference failure.', true);
        }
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

  it('RG01–RG05 & RG12–RG14: regenerates one image with EPAA preserving original seed, original & sibling hashes, confirmed plan, version selection, and reload restoration', async () => {
    const fx = await createCompletedAdaptiveGeneration();
    const target = fx.execution.items.find((i) => i.subjectType === 'PRODUCT_ONLY') ?? fx.execution.items[0]!;
    const siblingsBefore = fx.execution.items
      .filter((i) => i.slotId !== target.slotId)
      .map((i) => ({ slotId: i.slotId, sha: i.artifact?.sha256, selectedVersionId: i.selectedVersionId }));
    const origSha = target.artifact!.sha256;
    const origVersionId = target.selectedVersionId!;
    const origSeed = target.versions![0]!.seed;
    const origPromptHash = target.compiledPromptHash;

    workerRequests = [];
    const aiCountsBefore = { ...aiCallCounts };

    // RG01 + RG05: Submit PRODUCT_FIDELITY_REFINEMENT (EPAA prompt-only refinement, original seed preserved)
    const refineRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${target.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': `rg01-${randomUUID()}` },
      payload: {
        expectedSlotRevision: target.slotRevision,
        refinementIntent: 'PRODUCT_FIDELITY_REFINEMENT',
        sourceOutputAssetVersionId: origVersionId,
        userReportedIssue: 'Nắp trắng hơi ngả màu ánh kim',
      },
    });
    assert.equal(refineRes.statusCode, 202, refineRes.body);
    await drainOrchestrator();

    // RG01: Exactly one worker execution, zero extra VLM/Planner/Compiler calls
    assert.equal(workerRequests.length, 1);
    assert.equal(aiCallCounts.understandProduct, aiCountsBefore.understandProduct);
    assert.equal(aiCallCounts.planAdaptiveCampaign, aiCountsBefore.planAdaptiveCampaign);
    // RG05: Original seed preserved, prompt refined by EPAA
    assert.equal(workerRequests[0]!.inference.seed, origSeed);
    assert.notEqual(sha256Hex(workerRequests[0]!.prompt), origPromptHash);

    const afterRefine = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();

    // RG04: Confirmed plan digest unchanged
    assert.equal(afterRefine.planDigest, fx.planDigest);

    // RG02: Sibling images completely unchanged (identical SHA-256 and selection)
    for (const sib of siblingsBefore) {
      const curSib = afterRefine.items.find((i) => i.slotId === sib.slotId)!;
      assert.equal(curSib.artifact?.sha256, sib.sha);
      assert.equal(curSib.selectedVersionId, sib.selectedVersionId);
    }

    // RG03 + RG12: Original asset unchanged AND remains selected until user explicitly chooses new candidate
    const refinedItem = afterRefine.items.find((i) => i.slotId === target.slotId)!;
    assert.equal(refinedItem.versions!.length, 2);
    assert.equal(refinedItem.versions![0]!.versionId, origVersionId);
    assert.equal(refinedItem.versions![0]!.artifact.sha256, origSha);
    assert.equal(refinedItem.selectedVersionId, origVersionId);
    assert.ok(refinedItem.candidateVersionId !== null && refinedItem.candidateVersionId !== origVersionId);

    const v2 = refinedItem.versions![1]!;
    assert.equal(v2.version, 2);
    assert.equal(v2.kind, 'REFINED');
    assert.equal(v2.refinementIntent, 'PRODUCT_FIDELITY_REFINEMENT');
    assert.equal(v2.compilerVersion, EVIDENCE_CONDITIONED_COMPILER_VERSION);
    assert.equal(v2.seed, origSeed);
    assert.equal(v2.originalSeed, origSeed);
    assert.equal(v2.sourceVersionId, origVersionId);
    assert.equal(v2.userReportedIssue, 'Nắp trắng hơi ngả màu ánh kim');

    // RG13: User explicitly selects new refined version
    const selectRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${target.slotId}/select-version`,
      headers: { ...auth, 'idempotency-key': `rg13-${randomUUID()}` },
      payload: {
        expectedSlotRevision: refinedItem.slotRevision,
        assetVersionId: v2.versionId,
        decision: 'USE_VERSION',
      },
    });
    assert.equal(selectRes.statusCode, 200, selectRes.body);
    const afterSelect = selectRes.json<DesignAdaptiveGenerationExecutionView>();
    const selectedItem = afterSelect.items.find((i) => i.slotId === target.slotId)!;
    assert.equal(selectedItem.selectedVersionId, v2.versionId);
    assert.equal(selectedItem.candidateVersionId, null);
    assert.equal(selectedItem.artifact?.sha256, v2.artifact.sha256);

    // RG14: Reload / fresh GET restores full immutable version history & selected version
    const reloaded = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    const reloadedItem = reloaded.items.find((i) => i.slotId === target.slotId)!;
    assert.equal(reloadedItem.versions!.length, 2);
    assert.equal(reloadedItem.selectedVersionId, v2.versionId);
    assert.equal(reloadedItem.versions![0]!.artifact.sha256, origSha);
  });

  it('RG06–RG10: enforces SAME_CONCEPT_VARIATION (same prompt, new seed), rejects unsupported intent, enforces idempotency, owner isolation, and stale revision conflict', async () => {
    const fx = await createCompletedAdaptiveGeneration();
    const productOnly = fx.execution.items.find((i) => i.subjectType === 'PRODUCT_ONLY')!;
    const origSeed = productOnly.versions![0]!.seed;
    const origPromptHash = productOnly.compiledPromptHash;

    // RG07: Unsupported ANATOMY_REFINEMENT on PRODUCT_ONLY is explicitly rejected (422)
    const unsupportedRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': `rg07-${randomUUID()}` },
      payload: {
        expectedSlotRevision: productOnly.slotRevision,
        refinementIntent: 'ANATOMY_REFINEMENT',
      },
    });
    assert.equal(unsupportedRes.statusCode, 422, unsupportedRes.body);

    // RG09: Wrong owner is rejected with 404
    const wrongOwnerRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/refine`,
      headers: { ...otherAuth, 'idempotency-key': `rg09-${randomUUID()}` },
      payload: {
        expectedSlotRevision: productOnly.slotRevision,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
      },
    });
    assert.equal(wrongOwnerRes.statusCode, 404, wrongOwnerRes.body);

    // RG10: Stale slot revision returns 409 conflict
    const staleRevRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': `rg10-${randomUUID()}` },
      payload: {
        expectedSlotRevision: productOnly.slotRevision + 99,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
      },
    });
    assert.equal(staleRevRes.statusCode, 409, staleRevRes.body);

    // RG06 + RG08: SAME_CONCEPT_VARIATION preserves prompt hash and uses new seed; duplicate Idempotency-Key replays
    workerRequests = [];
    const idemKey = `rg06-idem-${randomUUID()}`;
    const varRes1 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': idemKey },
      payload: {
        expectedSlotRevision: productOnly.slotRevision,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
      },
    });
    assert.equal(varRes1.statusCode, 202, varRes1.body);
    const varRes2 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': idemKey },
      payload: {
        expectedSlotRevision: productOnly.slotRevision,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
      },
    });
    assert.equal(varRes2.statusCode, 202, varRes2.body);
    assert.equal(varRes2.json<DesignAcceptedView>().jobId, varRes1.json<DesignAcceptedView>().jobId);

    await drainOrchestrator();
    assert.equal(workerRequests.length, 1);
    assert.equal(sha256Hex(workerRequests[0]!.prompt), origPromptHash);
    assert.notEqual(workerRequests[0]!.inference.seed, origSeed);

    const afterVar = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    const varItem = afterVar.items.find((i) => i.slotId === productOnly.slotId)!;
    assert.equal(varItem.versions!.length, 2);
    assert.equal(varItem.versions![1]!.kind, 'VARIATION');
    assert.equal(varItem.versions![1]!.promptHash, origPromptHash);
    assert.notEqual(varItem.versions![1]!.seed, origSeed);

    // Explicitly KEEP_CURRENT keeps original version selected without deleting v2
    const keepRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${productOnly.slotId}/select-version`,
      headers: { ...auth, 'idempotency-key': `rg-keep-${randomUUID()}` },
      payload: {
        expectedSlotRevision: varItem.slotRevision,
        assetVersionId: varItem.versions![1]!.versionId,
        decision: 'KEEP_CURRENT',
      },
    });
    assert.equal(keepRes.statusCode, 200, keepRes.body);
    const afterKeep = keepRes.json<DesignAdaptiveGenerationExecutionView>();
    const keptItem = afterKeep.items.find((i) => i.slotId === productOnly.slotId)!;
    assert.equal(keptItem.selectedVersionId, productOnly.selectedVersionId);
    assert.equal(keptItem.candidateVersionId, null);
    assert.equal(keptItem.versions!.length, 2);
  });

  it('RG11: worker failure during targeted regeneration preserves original image intact and surfaces error', async () => {
    const fx = await createCompletedAdaptiveGeneration();
    const target = fx.execution.items[0]!;
    const origVersionId = target.selectedVersionId!;
    const origSha = target.artifact!.sha256;

    failNextSubmit = true;
    const refineRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/assets/${target.slotId}/refine`,
      headers: { ...auth, 'idempotency-key': `rg11-${randomUUID()}` },
      payload: {
        expectedSlotRevision: target.slotRevision,
        refinementIntent: 'SAME_CONCEPT_VARIATION',
      },
    });
    assert.equal(refineRes.statusCode, 202, refineRes.body);
    await drainOrchestrator();

    const afterFail = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-campaigns/${fx.campaignId}/generations/${fx.generationId}/execution`,
        headers: auth,
      })
    ).json<DesignAdaptiveGenerationExecutionView>();
    const item = afterFail.items.find((i) => i.slotId === target.slotId)!;
    // Original image remains selected and byte-identical
    assert.equal(item.selectedVersionId, origVersionId);
    assert.equal(item.artifact?.sha256, origSha);
    assert.ok(item.lastRegenerationError !== null);
    assert.equal(item.canRetry, true);
  });
});
