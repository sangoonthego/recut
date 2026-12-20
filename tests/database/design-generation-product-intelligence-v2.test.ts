/**
 * RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03
 * Disposable PostgreSQL persistence, revision, legacy V1 compatibility, and HTTP contract tests.
 * Covers PR-01..PR-08 and VI-03 against real PostgreSQL (never touches shared Neon).
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignJobOrchestrator,
  DesignMediaAdapter,
  MockDesignAiCapabilities,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
  SharpDesignReferenceAssessor,
  type DesignAiCapabilitiesPort,
  type DesignCampaignView,
  type DesignConfirmedView,
  type DesignProductIntelligenceView,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
} from '../../server/src/modules/design-generation';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ProductMediaService, registerProductMediaRoutes } from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { productProfileVersions } from '../../server/src/shared/database/schema';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const owner = randomUUID();
const ownerToken = 'pi-v2-pg-owner-deterministic-token';
const tokens = new Map([[ownerToken, owner]]);
const auth = { authorization: `Bearer ${ownerToken}` };

let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let upstream: Awaited<ReturnType<typeof composeApp>>;
let sharedBlobStore: MemoryMediaBlobStore;
let designApp: ReturnType<typeof createHttpServer>;
let candidate: ReturnType<typeof composeDesignGenerationCandidate>;
let emitV2Mode = true;

async function makePng(seed: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 256,
      height: 256,
      channels: 3,
      background: { r: (seed * 53) % 255, g: (seed * 89) % 255, b: (seed * 31) % 255 },
    },
  })
    .png()
    .toBuffer();
}

function buildMultipart(filename: string, bytes: Buffer, role: 'hero' | 'gallery') {
  const boundary = '----RecutPiV2Boundary';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="role"\r\n\r\n${role}\r\n`
      + `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat([head, bytes, tail]),
  };
}

function createSwitchableV1V2Ai(): DesignAiCapabilitiesPort {
  const mockBase = new MockDesignAiCapabilities();
  return {
    planCampaign: (i) => mockBase.planCampaign(i),
    writeMarketingContent: (i) => mockBase.writeMarketingContent(i),
    assessQuality: (i) => mockBase.assessQuality(i),
    compileImagePrompt: (i) => mockBase.compileImagePrompt(i),
    async understandProduct(input: ProductUnderstandingInput): Promise<ProductUnderstandingResult> {
      const m1 = input.references[0]!.mediaId;
      const baseResult: ProductUnderstandingResult = {
        analysisId: input.analysisId,
        facts: [
          {
            factId: 'fact_brand',
            field: 'brand',
            value: 'Good Molecules',
            origin: 'OBSERVED',
            evidence: [{ mediaId: m1, observation: 'Logo thương hiệu rõ trên nhãn.' }],
          },
          {
            factId: 'fact_container',
            field: 'container',
            value: 'Chai thủy tinh nâu hổ phách',
            origin: 'OBSERVED',
            evidence: [{ mediaId: m1, observation: 'Thân chai trụ tròn màu nâu bóng.' }],
          },
          {
            factId: 'fact_cap',
            field: 'cap',
            value: 'Nắp nhỏ giọt trắng',
            origin: 'OBSERVED',
            evidence: [{ mediaId: m1, observation: 'Đầu nhỏ giọt màu trắng trên cổ chai.' }],
          },
        ],
        references: input.references.map((r, i) => ({
          mediaId: r.mediaId,
          sha256: r.sha256,
          roles: i === 0 ? ['FRONT'] : ['ALTERNATE'],
          identityMatch: 'MATCH',
          quality: 'USABLE',
          evidence: [{ mediaId: r.mediaId, observation: 'Ảnh tham chiếu hợp lệ.' }],
        })),
        missingFields: ['packaging'],
        provenance: {
          executionId: randomUUID(),
          provider: 'fixture:test',
          model: 'qwen/qwen3.8-27b',
          modelRevision: 'qwen/qwen3.8-27b',
          adapterVersion: 'design_ai_v2_test',
          templateVersion: emitV2Mode ? 'product_intelligence_v2' : 'product_understanding_v1',
          inputDigest: input.inputDigest,
          outputDigest: 'b'.repeat(64),
          startedAt: new Date().toISOString(),
          latencyMs: 12,
          simulated: true,
          configurationVersion: 'cfg_test',
        },
      };

      if (!emitV2Mode) {
        return baseResult;
      }

      return {
        ...baseResult,
        intelligence: {
          schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
          productIdentity: {
            consistency: 'MATCH',
            consistencyNote: 'Nhãn ảnh khớp với Good Molecules Discoloration Correcting Serum.',
            visibleLabelText: 'GOOD MOLECULES · 30 mL',
            visibleVolume: '30 mL',
            unknownFields: ['ingredients'],
          },
          visualDna: {
            observations: [
              {
                id: 'obs_geom',
                group: 'geometry_silhouette',
                attribute: 'Dáng chai',
                value: 'Chai trụ gọn bo vai tròn.',
                status: 'OBSERVED',
                evidence: [{ mediaId: m1, observation: 'Nhìn rõ thân chai trụ tròn.' }],
                linkedFactId: 'fact_container',
              },
              {
                id: 'obs_cap',
                group: 'packaging_anatomy',
                attribute: 'Nắp nhỏ giọt',
                value: 'Cụm nắp vặn trắng kèm đầu bóp nhỏ giọt.',
                status: 'OBSERVED',
                evidence: [{ mediaId: m1, observation: 'Cụm nhỏ giọt màu trắng rõ nét.' }],
                linkedFactId: 'fact_cap',
              },
            ],
            unknownAttributes: ['Kết cấu sản phẩm'],
          },
          fidelityConstraints: {
            locked: [
              {
                id: 'lock_geom',
                attribute: 'Dáng chai trụ',
                requirement: 'Giữ nguyên dáng chai trụ bo vai tròn màu nâu.',
                avoid: 'Đổi sang chai vuông hoặc màu trong suốt.',
                reason: 'Duy trì hình khối nhận diện sản phẩm.',
                status: 'PROPOSED',
                sourceObservationIds: ['obs_geom'],
                sourceFactIds: ['fact_container'],
              },
              {
                id: 'lock_cap',
                attribute: 'Cụm nắp nhỏ giọt',
                requirement: 'Giữ nguyên nắp nhỏ giọt trắng.',
                avoid: 'Thay thành vòi nhấn pump.',
                reason: 'Bảo toàn cấu trúc nắp đặc trưng.',
                status: 'PROPOSED',
                sourceObservationIds: ['obs_cap'],
                sourceFactIds: ['fact_cap'],
              },
            ],
            flexible: [],
          },
          photographyIntelligence: [
            {
              id: 'photo_refl',
              aspect: 'reflection_management',
              relevantObservation: 'Thân chai bóng màu nâu dễ phản chiếu ánh sáng mạnh.',
              recommendation: 'Dùng nguồn sáng tán xạ mềm để giảm điểm chói trên thân chai.',
              reason: 'Giữ nhãn rõ và đường viền sắc nét.',
              status: 'PROPOSED',
              sourceObservationIds: ['obs_geom'],
              sourceFactIds: ['fact_container'],
            },
          ],
        },
      };
    },
  };
}

async function setupProjectAndRefs(refCount: number): Promise<{ projectId: string; campaignId: string; mediaIds: string[] }> {
  const projRes = await upstream.app.inject({
    method: 'POST',
    url: '/api/v1/projects',
    headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `proj_${randomUUID()}` },
    payload: { name: `PI-V2 Project ${refCount}` },
  });
  assert.equal(projRes.statusCode, 201);
  const projectId = (projRes.json() as { id: string }).id;

  const prodRes = await upstream.app.inject({
    method: 'PUT',
    url: `/api/v1/projects/${projectId}/product`,
    headers: { ...auth, 'content-type': 'application/json' },
    payload: {
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      description: 'Tinh chất dưỡng sáng giúp cải thiện da không đều màu.',
      benefits: [],
    },
  });
  assert.equal(prodRes.statusCode, 200);

  const mediaIds: string[] = [];
  for (let i = 0; i < refCount; i += 1) {
    const mp = buildMultipart(`serum_${i + 1}.png`, await makePng(i + 10), i === 0 ? 'hero' : 'gallery');
    const up = await designApp.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...auth, 'content-type': mp.contentType, 'idempotency-key': `med_${randomUUID()}` },
      payload: mp.payload,
    });
    assert.equal(up.statusCode, 201);
    mediaIds.push((up.json() as { id: string }).id);
  }

  const ensureRes = await designApp.inject({
    method: 'PUT',
    url: `/api/v1/projects/${projectId}/design-campaign`,
    headers: { ...auth, 'content-type': 'application/json' },
    payload: {},
  });
  assert.equal(ensureRes.statusCode, 201);
  const campaign = ensureRes.json() as DesignCampaignView;

  const patchRes = await designApp.inject({
    method: 'PATCH',
    url: `/api/v1/design-campaigns/${campaign.draft.id}`,
    headers: { ...auth, 'content-type': 'application/json' },
    payload: {
      expectedRevision: campaign.draft.revision,
      referenceIds: mediaIds,
      primaryMediaId: mediaIds[0]!,
    },
  });
  assert.equal(patchRes.statusCode, 200);
  return { projectId, campaignId: campaign.draft.id, mediaIds };
}

describe('RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03 — Disposable PostgreSQL Persistence & Revision (PR-01..PR-08)', () => {
  before(async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
    const url = container.getConnectionUri();
    database = createDatabaseContext({
      connectionString: url,
      poolMax: 5,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 20_000,
    });
    await migrateDatabase(database);
    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: owner, email: 'pi-v2-owner@recut.test' });

    sharedBlobStore = new MemoryMediaBlobStore();
    const mediaService = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      sharedBlobStore,
      new SharpImageInspector(),
      { blobProvider: 'memory', storageEnvironment: 'test' },
    );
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
    candidate = composeDesignGenerationCandidate(database.db, {
      blobStore: sharedBlobStore,
      blobProvider: 'memory',
      storageEnvironment: 'test',
      ai: createSwitchableV1V2Ai(),
      worker: new MockDesignWorker(),
    });
    designApp = createHttpServer(tokens, false);
    registerProductMediaRoutes(designApp, mediaService);
    candidate.registerRoutes(designApp);
    await designApp.ready();
  });

  after(async () => {
    await designApp?.close();
    await upstream?.app.close();
    await database?.close();
    await container?.stop();
  });

  it('PR-01, PR-02, PR-05, PR-06, PR-07, PR-08, VI-03: persists V2 intelligence, survives reload, tracks derived consistency on correction/rejection, and preserves historical analysis on reanalysis', async () => {
    emitV2Mode = true;
    const { projectId, campaignId, mediaIds } = await setupProjectAndRefs(4);

    // Trigger analysis #1 (V2)
    const analyzeRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `an1_${randomUUID()}` },
      payload: { expectedRevision: 2 },
    });
    assert.equal(analyzeRes.statusCode, 202);
    const jobId1 = (analyzeRes.json() as { jobId: string }).jobId;
    await candidate.orchestrator.processNext();

    // Reload campaign & fetch V2 intelligence via additive endpoint (PR-01, PR-02, VI-03)
    const campRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(campRes.statusCode, 200);
    const camp1 = campRes.json() as DesignCampaignView;
    assert.equal(camp1.references.length, 4);
    assert.ok(camp1.analysis?.id);
    const analysisId1 = camp1.analysis!.id;

    const intelRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${campaignId}/analyses/${analysisId1}/intelligence`,
      headers: auth,
    });
    assert.equal(intelRes.statusCode, 200);
    const intel1 = intelRes.json() as DesignProductIntelligenceView;
    assert.equal(intel1.schemaVersion, PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION);
    assert.equal(intel1.productIdentity?.consistency, 'MATCH');
    assert.equal(intel1.visualDna?.observations.length, 2);
    assert.equal(intel1.fidelityConstraints?.locked.length, 2);
    assert.equal(intel1.photographyIntelligence?.length, 1);

    // Confirm with CORRECT on fact_container + REJECT on fact_cap (PR-06, PR-07)
    const confirmRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `cf1_${randomUUID()}` },
      payload: {
        expectedRevision: camp1.draft.revision,
        analysisId: analysisId1,
        decisions: [
          { factId: 'fact_brand', action: 'ACCEPT' },
          { factId: 'fact_container', action: 'CORRECT', value: 'Chai nhựa nâu mờ' },
          { factId: 'fact_cap', action: 'REJECT' },
        ],
      },
    });
    assert.equal(confirmRes.statusCode, 200);
    const confirmed1 = confirmRes.json() as DesignConfirmedView;

    // Verify persisted source_trace records V2 version & exact stale/invalidated consistency (PR-06, PR-07)
    const [profileRow] = await database.db
      .select()
      .from(productProfileVersions)
      .where(eq(productProfileVersions.id, confirmed1.profile.id))
      .limit(1);
    const trace = (profileRow?.sourceTrace ?? {}) as Record<string, unknown>;
    const piTrace = trace.productIntelligence as {
      schemaVersion: string;
      consistency: {
        hasAffectedItems: boolean;
        locked: { itemId: string; status: string }[];
        photography: { itemId: string; status: string }[];
      };
    };
    assert.equal(piTrace.schemaVersion, PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION);
    assert.equal(piTrace.consistency.hasAffectedItems, true);
    assert.equal(
      piTrace.consistency.locked.find((c) => c.itemId === 'lock_geom')?.status,
      'STALE_DUE_TO_CORRECTION',
    );
    assert.equal(
      piTrace.consistency.locked.find((c) => c.itemId === 'lock_cap')?.status,
      'INVALIDATED_BY_REJECTION',
    );
    assert.equal(
      piTrace.consistency.photography.find((p) => p.itemId === 'photo_refl')?.status,
      'STALE_DUE_TO_CORRECTION',
    );

    // Step 2 admission remains eligible after V2 confirmation
    const readyCampRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: auth,
    });
    const readyCamp = readyCampRes.json() as DesignCampaignView;
    assert.equal(readyCamp.draft.state, 'READY');
    assert.equal(
      readyCamp.eligibility.assignments.find((a) => a.requestedRole === 'hero')?.status,
      'ELIGIBLE',
    );

    // Reanalysis preserves historical analysis #1 and historical evidence (PR-05, PR-08)
    const patch2 = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: { ...auth, 'content-type': 'application/json' },
      payload: {
        expectedRevision: readyCamp.draft.revision,
        referenceIds: mediaIds.slice(0, 3),
        primaryMediaId: mediaIds[0]!,
      },
    });
    assert.equal(patch2.statusCode, 200);
    const revAfterPatch = (patch2.json() as { revision: number }).revision;

    const analyze2 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `an2_${randomUUID()}` },
      payload: { expectedRevision: revAfterPatch },
    });
    assert.equal(analyze2.statusCode, 202);
    await candidate.orchestrator.processNext();

    const histIntelRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${campaignId}/analyses/${analysisId1}/intelligence`,
      headers: auth,
    });
    assert.equal(histIntelRes.statusCode, 200);
    assert.equal((histIntelRes.json() as DesignProductIntelligenceView).analysisId, analysisId1);
    assert.ok(jobId1);
  });

  it('PR-03 & PR-04: legacy V1 analysis remains readable without fabricating V2 layers and V1 confirmed ProductProfile remains valid', async () => {
    emitV2Mode = false;
    const { projectId, campaignId } = await setupProjectAndRefs(1);

    const analyzeRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `v1_an_${randomUUID()}` },
      payload: { expectedRevision: 2 },
    });
    assert.equal(analyzeRes.statusCode, 202);
    await candidate.orchestrator.processNext();

    const campRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: auth,
    });
    const camp = campRes.json() as DesignCampaignView;
    assert.ok(camp.analysis?.id);

    const intelRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-campaigns/${campaignId}/analyses/${camp.analysis!.id}/intelligence`,
      headers: auth,
    });
    assert.equal(intelRes.statusCode, 200);
    const legacyIntel = intelRes.json() as DesignProductIntelligenceView;
    assert.equal(legacyIntel.schemaVersion, PRODUCT_INTELLIGENCE_V1_SCHEMA_VERSION);
    assert.equal(legacyIntel.productIdentity, null);
    assert.equal(legacyIntel.visualDna, null);
    assert.equal(legacyIntel.fidelityConstraints, null);
    assert.equal(legacyIntel.photographyIntelligence, null);

    // Confirm V1 analysis and verify READY state & Step 2 eligibility
    const confirmRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'content-type': 'application/json', 'idempotency-key': `v1_cf_${randomUUID()}` },
      payload: {
        expectedRevision: camp.draft.revision,
        analysisId: camp.analysis!.id,
        decisions: camp.analysis!.facts.map((f) => ({ factId: f.factId, action: 'ACCEPT' })),
      },
    });
    assert.equal(confirmRes.statusCode, 200);

    const afterConfirm = (await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: auth,
    })).json() as DesignCampaignView;
    assert.equal(afterConfirm.draft.state, 'READY');
    assert.equal(
      afterConfirm.eligibility.assignments.find((a) => a.requestedRole === 'hero')?.status,
      'ELIGIBLE',
    );
  });
});
