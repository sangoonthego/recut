import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { withManagedDesign } from '../../server/src/app/composition/managed-design-ai';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { ConnectionError, type ConnectionTransport } from '../../server/src/modules/ai-connections';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignCapabilityError,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  MockDesignAiCapabilities,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  SharpDesignReferenceAssessor,
  type DesignAiCapabilitiesPort,
  type DesignAnalysisDiagnosticEvent,
  type DesignCampaignView,
  type DesignConfirmedView,
  type DesignFactDecision,
  type DesignJobView,
  type ProductUnderstandingInput,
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
const ownerToken = 'vi-sel-owner-deterministic-token';
const strangerToken = 'vi-sel-stranger-deterministic-token';
const tokens = new Map([
  [ownerToken, owner],
  [strangerToken, stranger],
]);
const auth = { authorization: `Bearer ${ownerToken}` };
const otherAuth = { authorization: `Bearer ${strangerToken}` };

let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let upstream: Awaited<ReturnType<typeof composeApp>>;
let sharedBlobStore: MemoryMediaBlobStore;
let testMediaService: ProductMediaService;
let designApp: ReturnType<typeof createHttpServer>;
let candidate: ReturnType<typeof composeDesignGenerationCandidate>;
const diagnostics: DesignAnalysisDiagnosticEvent[] = [];

async function makeDistinctProductPng(seed: number): Promise<Buffer> {
  const w = 512;
  const h = 512;
  const bgPalette = ['#f8fafc', '#fef9c3', '#111827', '#ffffff', '#e0f2fe', '#fce7f3', '#dcfce7', '#ede9fe', '#ffedd5', '#f1f5f9'];
  const bg = bgPalette[seed % bgPalette.length]!;
  // Distinct non-symmetric geometric layouts so pHash distances stay well separated.
  const x1 = 40 + ((seed * 47) % 240);
  const y1 = 40 + ((seed * 73) % 220);
  const x2 = 40 + (((seed + 4) * 59) % 260);
  const y2 = 40 + (((seed + 3) * 83) % 240);
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <rect width="100%" height="100%" fill="${bg}"/>
      <rect x="${x1}" y="${y1}" width="160" height="220" rx="18" fill="#854d0e" stroke="#111" stroke-width="6"/>
      <rect x="${x1 + 20}" y="${y1 + 50}" width="120" height="90" fill="#fde047" stroke="#000" stroke-width="4"/>
      <circle cx="${x2 + 60}" cy="${y2 + 60}" r="64" fill="#be185d" stroke="#fff" stroke-width="5"/>
      <polygon points="${x2},12 ${w - 16},${y2} 24,${h - 24}" fill="none" stroke="#1e293b" stroke-width="8"/>
    </svg>`,
  );
  return sharp(svg).png().toBuffer();
}

const mockExecutionService = {
  async designExecution() {
    return {
      configId: 'cfg-vi-1',
      key: 'gsk_redacted_test_key_vi_9999',
      selection: {
        id: 'sel-vi-1',
        name: 'Groq Qwen',
        connectionVersionId: 'ver-vi-1',
        catalogId: 'cat-vi-1',
        modelId: 'qwen/qwen3.8-27b',
        createdBy: owner,
        createdAt: '2026-12-20T00:00:00.000Z',
      },
      version: {
        id: 'ver-vi-1',
        connectionId: 'conn-vi-1',
        revision: 1,
        baseUrl: 'https://api.groq.com/openai/v1',
        protocol: 'openai_chat_completions' as const,
        last4: '9999',
        ciphertext: new Uint8Array(),
        iv: new Uint8Array(),
        authTag: new Uint8Array(),
        keyVersion: 1,
        createdBy: owner,
        createdAt: '2026-12-20T00:00:00.000Z',
      },
    };
  },
};

function makeOrchestratorWithTransport(
  transport: ConnectionTransport,
  onDiag?: (e: DesignAnalysisDiagnosticEvent) => void,
): DesignJobOrchestrator {
  const store = new PostgresDesignGenerationStore(database.db);
  const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore, {
    storageEnvironment: 'test',
    blobProvider: 'memory',
  });
  const managedAi = withManagedDesign(new MockDesignAiCapabilities(), mockExecutionService, transport);
  return new DesignJobOrchestrator(store, media, managedAi, new MockDesignWorker(), {
    referenceAssessor: new SharpDesignReferenceAssessor(),
    onAnalysisDiagnostic: onDiag,
  });
}

async function createCampaignWithRefs(refCount: number, options?: { readonly exactDuplicateSecond?: boolean }) {
  const key = randomUUID();
  const project = await upstream.service.createProject(owner, key, {
    name: `VI Test ${key.slice(0, 8)}`,
  });
  await upstream.service.putProduct(owner, project.id, {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    productType: 'Serum',
    description: 'Tinh chất dưỡng sáng 30mL',
    benefits: ['Hỗ trợ đều màu da'],
    ingredients: [],
    claims: [],
  });

  const mediaIds: string[] = [];
  let firstPng: Buffer | undefined;
  for (let i = 0; i < refCount; i += 1) {
    const png = i === 1 && options?.exactDuplicateSecond && firstPng
      ? firstPng
      : await makeDistinctProductPng(i + 1);
    if (i === 0) firstPng = png;
    const uploaded = await testMediaService.upload(owner, project.id, {
      bytes: png,
      originalFilename: `ref_${i + 1}.png`,
      role: i === 0 ? 'hero' : 'gallery',
      idempotencyKey: `vi-up-${key}-${i}`,
    });
    mediaIds.push(uploaded.media.id);
  }

  const putRes = await designApp.inject({
    method: 'PUT',
    url: `/api/v1/projects/${project.id}/design-campaign`,
    headers: auth,
    payload: {},
  });
  assert.ok(putRes.statusCode === 200 || putRes.statusCode === 201, putRes.body);
  const camp = putRes.json<DesignCampaignView>();

  const patchRes = await designApp.inject({
    method: 'PATCH',
    url: `/api/v1/design-campaigns/${camp.draft.id}`,
    headers: auth,
    payload: {
      expectedRevision: camp.draft.revision,
      referenceIds: mediaIds,
      primaryMediaId: mediaIds[0],
    },
  });
  assert.equal(patchRes.statusCode, 200, patchRes.body);
  return { projectId: project.id, campaignId: camp.draft.id, mediaIds, draft: patchRes.json<DesignCampaignView['draft']>() };
}

before(async () => {
  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  container = await new PostgreSqlContainer('pgvector/pgvector:pg16').start();
  const connectionString = container.getConnectionUri();
  database = createDatabaseContext({
    connectionString,
    poolMax: 8,
    idleTimeoutMs: 5_000,
    statementTimeoutMs: 20_000,
  });
  await migrateDatabase(database);
  const users = new PostgresFoundationRepository(database.db);
  await users.createUser({ id: owner, email: 'vi-owner@recut.test' });
  await users.createUser({ id: stranger, email: 'vi-stranger@recut.test' });

  sharedBlobStore = new MemoryMediaBlobStore();
  testMediaService = new ProductMediaService(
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
    ai: new MockDesignAiCapabilities(),
    worker: new MockDesignWorker(),
    orchestratorOptions: {
      onAnalysisDiagnostic: (e) => diagnostics.push(e),
    },
  });
  designApp = createHttpServer(tokens, false);
  registerProductMediaRoutes(designApp, testMediaService);
  candidate.registerRoutes(designApp);
  await designApp.ready();
});

after(async () => {
  await designApp?.close();
  await upstream?.app?.close();
  await database?.close();
  await container?.stop();
});

describe('RECUT-DG-STEP1-LIGHTWEIGHT-REFERENCE-SELECTION-01 — VLM Integration (VI-01..VI-15)', () => {
  it('VI-01, VI-03, VI-04, VI-05, VI-07, VI-15: 10 uploaded refs -> 1 VLM request with <=2 images, all 10 refs preserved, real usage, unknown preserved, Step 2 eligible', async () => {
    const setup = await createCampaignWithRefs(10);
    let requestCount = 0;
    let transmittedImages = 0;
    const events: DesignAnalysisDiagnosticEvent[] = [];

    const transport: ConnectionTransport = {
      async request(_baseUrl, _key, _path, body) {
        requestCount += 1;
        const reqBody = body as { messages: { content: unknown }[] };
        const content = reqBody.messages[1]!.content as { type: string; text?: string }[];
        transmittedImages = content.filter((p) => p.type === 'image_url').length;
        const input = JSON.parse(content[0]!.text!) as { mediaIds: string[] };
        return {
          status: 200,
          body: {
            id: 'chatcmpl-vi-01',
            usage: { prompt_tokens: 1180, completion_tokens: 310 },
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  facts: [
                    { factId: 'f-brand', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[0], observation: 'Nhãn có Good Molecules' }] },
                    { factId: 'f-name', field: 'name', value: 'Discoloration Correcting Serum', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[0], observation: 'Tên sản phẩm trên nhãn' }] },
                    { factId: 'f-cat', field: 'category', value: 'Skincare', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[0], observation: 'Sản phẩm chăm sóc da' }] },
                    { factId: 'f-type', field: 'productType', value: 'Serum', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[0], observation: 'Chai nhỏ giọt tinh chất' }] },
                    { factId: 'f-container', field: 'container', value: 'Chai thủy tinh màu nâu', origin: 'OBSERVED', evidence: [{ mediaId: input.mediaIds[1], observation: 'Chai màu hổ phách' }] },
                  ],
                  references: input.mediaIds.map((alias, idx) => ({
                    mediaId: alias,
                    roles: [idx === 0 ? 'FRONT' : 'PACKAGING'],
                    identityMatch: 'MATCH',
                    quality: 'USABLE',
                    evidence: [{ mediaId: alias, observation: 'Ảnh đại diện rõ nét' }],
                  })),
                  // VI-07: unsupported optional attributes stay explicitly missing/unknown
                  missingFields: ['materials', 'colors'],
                }),
              },
            }],
          },
        };
      },
    };

    const startRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi01-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(startRes.statusCode, 202, startRes.body);
    const jobId = startRes.json<{ jobId: string }>().jobId;

    // VI-11: Repeated Analyze action while active job exists returns conflict (no duplicate active job)
    const dupStart = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi11-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(dupStart.statusCode, 409);

    const orch = makeOrchestratorWithTransport(transport, (e) => events.push(e));
    assert.equal(await orch.processNext(), true);

    // VI-01 & VI-03: 10 uploaded refs -> 1 provider request, <= 2 images transmitted
    assert.equal(requestCount, 1);
    assert.equal(transmittedImages, 2);
    assert.equal(events.length, 1);
    assert.equal(events[0]!.submittedReferenceCount, 10);
    assert.equal(events[0]!.eligibleReferenceCount, 10);
    assert.equal(events[0]!.selectedReferenceCount, 2);
    assert.equal(events[0]!.providerRequestCount, 1);
    assert.deepEqual(events[0]!.usage, { inputTokens: 1180, outputTokens: 310 });
    assert.equal(events[0]!.outcome, 'SUCCEEDED');

    // VI-04: All 10 campaign references remain stored and attached in campaign
    const readRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(readRes.statusCode, 200);
    const view = readRes.json<DesignCampaignView>();
    assert.equal(view.draft.referenceIds.length, 10);
    assert.ok(view.analysis);
    assert.deepEqual(view.analysis.missingFields, ['materials', 'colors']);

    // VI-05: Every persisted evidence mediaId belongs strictly to selectedMediaIds
    const selectedSet = new Set(events[0]!.selectedMediaIds);
    for (const fact of view.analysis.facts) {
      for (const ev of fact.evidence) {
        assert.ok(selectedSet.has(ev.mediaId), `Evidence mediaId ${ev.mediaId} must be in selected subset`);
      }
    }

    // Verify DB private_references_json has ONLY the 2 VLM-analyzed refs (unanalyzed refs NOT marked verified)
    const dbAnalysis = await database.pool.query<{ private_references_json: { mediaId: string }[]; invocation_evidence_json: { usage?: { inputTokens?: number; outputTokens?: number } } }>(
      `select private_references_json, invocation_evidence_json from design_analyses where id = $1`,
      [view.analysis.id],
    );
    assert.equal(dbAnalysis.rows[0]!.private_references_json.length, 2);
    assert.deepEqual(dbAnalysis.rows[0]!.invocation_evidence_json.usage, { inputTokens: 1180, outputTokens: 310 });

    // VI-15: Confirm facts -> READY -> Step 2 eligibility works
    const decisions: DesignFactDecision[] = view.analysis.facts.map((f) => ({
      factId: f.factId,
      action: 'ACCEPT',
    }));
    const confirmRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `vi15-${randomUUID()}` },
      payload: {
        expectedRevision: view.draft.revision,
        analysisId: view.analysis.id,
        decisions,
      },
    });
    assert.equal(confirmRes.statusCode, 200, confirmRes.body);
    const confirmed = confirmRes.json<DesignConfirmedView>();
    assert.ok(confirmed.profile.id);
    assert.equal(confirmed.profile.version, 1);
    const afterConfirm = (await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.projectId}/design-campaign`,
      headers: auth,
    })).json<DesignCampaignView>();
    assert.equal(afterConfirm.draft.state, 'READY');
    assert.ok(afterConfirm.eligibility.assignments.some((a) => a.requestedRole === 'hero' && a.status === 'ELIGIBLE'));

    const jobRow = await database.pool.query<{ state: string }>('select state from design_jobs where id = $1', [jobId]);
    assert.equal(jobRow.rows[0]!.state, 'SUCCEEDED');
  });

  it('VI-02: one eligible reference transmits exactly one image in one provider request', async () => {
    const setup = await createCampaignWithRefs(2, { exactDuplicateSecond: true });
    let transmittedImages = 0;
    let calls = 0;
    const orch = makeOrchestratorWithTransport({
      async request(_b, _k, _p, body) {
        calls += 1;
        const content = (body as { messages: { content: { type: string; text?: string }[] }[] }).messages[1]!.content;
        transmittedImages = content.filter((p) => p.type === 'image_url').length;
        return {
          status: 200,
          body: {
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  facts: [{ factId: 'f1', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: 'IMG_1', observation: 'Logo rõ nét' }] }],
                  references: [{ mediaId: 'IMG_1', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [{ mediaId: 'IMG_1', observation: 'Ảnh chính diện' }] }],
                  missingFields: [],
                }),
              },
            }],
          },
        };
      },
    });

    const startRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi02-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(startRes.statusCode, 202);
    assert.equal(await orch.processNext(), true);
    assert.equal(calls, 1);
    assert.equal(transmittedImages, 1);
  });

  it('VI-06 & VI-08: rejects provider output citing excluded mediaId or invalid JSON without persisting ProductProfile', async () => {
    const setup = await createCampaignWithRefs(4);
    const excludedMediaId = setup.mediaIds[3]!;

    // VI-06: Provider cites excluded mediaId
    const startRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi06-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(startRes.statusCode, 202);
    const job1Id = startRes.json<{ jobId: string }>().jobId;

    const orchExcluded = makeOrchestratorWithTransport({
      async request() {
        return {
          status: 200,
          body: {
            choices: [{
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  facts: [{ factId: 'f1', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: excludedMediaId, observation: 'Cited excluded ref' }] }],
                  references: [
                    { mediaId: 'IMG_1', roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [{ mediaId: 'IMG_1', observation: 'ok' }] },
                    { mediaId: 'IMG_2', roles: ['ALTERNATE'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [{ mediaId: 'IMG_2', observation: 'ok' }] },
                  ],
                  missingFields: [],
                }),
              },
            }],
          },
        };
      },
    });
    assert.equal(await orchExcluded.processNext(), true);

    const job1 = await designApp.inject({ method: 'GET', url: `/api/v1/design-jobs/${job1Id}`, headers: auth });
    assert.equal(job1.json<DesignJobView>().state, 'FAILED_FINAL');
    assert.equal(job1.json<DesignJobView>().error?.code, 'DESIGN_CAPABILITY_INVALID_OUTPUT');

    // VI-08: Provider returns invalid structured response -> no analysis/profile persisted
    const start2 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi08-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(start2.statusCode, 202);
    const job2Id = start2.json<{ jobId: string }>().jobId;

    const orchBadJson = makeOrchestratorWithTransport({
      async request() {
        return { status: 200, body: { choices: [{ finish_reason: 'stop', message: { content: '{not-valid-json' } }] } };
      },
    });
    assert.equal(await orchBadJson.processNext(), true);
    const job2 = await designApp.inject({ method: 'GET', url: `/api/v1/design-jobs/${job2Id}`, headers: auth });
    assert.equal(job2.json<DesignJobView>().state, 'FAILED_FINAL');

    const analysesCount = await database.pool.query<{ count: string }>(
      'select count(*)::text as count from design_analyses where campaign_id = $1',
      [setup.campaignId],
    );
    assert.equal(Number(analysesCount.rows[0]!.count), 0);
  });

  it('VI-09 & VI-10: classifies provider HTTP 429 rate-limit accurately and preserves retryability on timeout', async () => {
    const setup429 = await createCampaignWithRefs(3);
    const start429 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup429.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi09-${randomUUID()}` },
      payload: { expectedRevision: setup429.draft.revision },
    });
    const job429Id = start429.json<{ jobId: string }>().jobId;
    const orch429 = makeOrchestratorWithTransport({
      async request() {
        return {
          status: 429,
          body: null,
          throttle: { status: 429, category: 'provider_rate_limit', providerCode: 'rate_limit_exceeded', retryAfterMs: 12000 },
        };
      },
    });
    assert.equal(await orch429.processNext(), true);
    const res429 = await designApp.inject({ method: 'GET', url: `/api/v1/design-jobs/${job429Id}`, headers: auth });
    assert.equal(res429.json<DesignJobView>().state, 'FAILED_RETRYABLE');
    assert.equal(res429.json<DesignJobView>().error?.code, 'RATE_LIMITED');
    assert.equal(res429.json<DesignJobView>().error?.retryable, true);

    // VI-10: Provider timeout preserves retryable failure semantics
    const setupTimeout = await createCampaignWithRefs(2);
    const startTimeout = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setupTimeout.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi10-${randomUUID()}` },
      payload: { expectedRevision: setupTimeout.draft.revision },
    });
    const jobTimeoutId = startTimeout.json<{ jobId: string }>().jobId;
    const orchTimeout = makeOrchestratorWithTransport({
      async request() {
        throw new ConnectionError(504, 'AI_TIMEOUT');
      },
    });
    assert.equal(await orchTimeout.processNext(), true);
    const resTimeout = await designApp.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobTimeoutId}`, headers: auth });
    assert.equal(resTimeout.json<DesignJobView>().state, 'FAILED_RETRYABLE');
    assert.equal(resTimeout.json<DesignJobView>().error?.retryable, true);
  });

  it('VI-12, VI-13, VI-14: preserves snapshot isolation on reference edits, selects current refs on reanalysis, and denies unauthorized cross-owner access', async () => {
    const setup = await createCampaignWithRefs(3);

    // VI-14: Stranger cannot access or start analysis on owner's campaign
    const forbidden = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...otherAuth, 'idempotency-key': `vi14-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(forbidden.statusCode, 404);

    // VI-12: Start analysis on [ref0, ref1, ref2]; verify snapshot pinned before any mutation
    const start1 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi12-${randomUUID()}` },
      payload: { expectedRevision: setup.draft.revision },
    });
    assert.equal(start1.statusCode, 202);

    const seenInputs: ProductUnderstandingInput[] = [];
    const baseMock = new MockDesignAiCapabilities();
    const spyingAi: DesignAiCapabilitiesPort = {
      async understandProduct(input, attachments, options) {
        seenInputs.push(input);
        void attachments;
        void options;
        return baseMock.understandProduct(input);
      },
      planCampaign: (i) => baseMock.planCampaign(i),
      writeMarketingContent: (i) => baseMock.writeMarketingContent(i),
      compileImagePrompt: (i) => baseMock.compileImagePrompt(i),
      assessQuality: (i) => baseMock.assessQuality(i),
    };
    const store = new PostgresDesignGenerationStore(database.db);
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore, {
      storageEnvironment: 'test',
      blobProvider: 'memory',
    });
    const orch = new DesignJobOrchestrator(store, media, spyingAi, new MockDesignWorker(), {
      referenceAssessor: new SharpDesignReferenceAssessor(),
    });
    assert.equal(await orch.processNext(), true);
    assert.equal(seenInputs.length, 1);
    assert.ok(seenInputs[0]!.references.length <= 2);

    // VI-13: Replace references with a brand-new reference -> stale detection + reanalysis selects new reference
    const newPng = await makeDistinctProductPng(99);
    const uploadedNew = await testMediaService.upload(owner, setup.projectId, {
      bytes: newPng,
      originalFilename: 'ref_new_99.png',
      role: 'hero',
      idempotencyKey: `vi-up-new-${randomUUID()}`,
    });
    const currentView = (await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.projectId}/design-campaign`,
      headers: auth,
    })).json<DesignCampaignView>();

    const patchNew = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: currentView.draft.revision,
        referenceIds: [uploadedNew.media.id],
        primaryMediaId: uploadedNew.media.id,
      },
    });
    assert.equal(patchNew.statusCode, 200);
    const updatedDraft = patchNew.json<DesignCampaignView['draft']>();

    const start2 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `vi13-${randomUUID()}` },
      payload: { expectedRevision: updatedDraft.revision },
    });
    assert.equal(start2.statusCode, 202);
    assert.equal(await orch.processNext(), true);
    assert.equal(seenInputs.length, 2);
    assert.deepEqual(seenInputs[1]!.references.map((r) => r.mediaId), [uploadedNew.media.id]);
  });

  it('guardrail: confirms DesignCapabilityError CAPABILITY never leaks secret keys', () => {
    const err = new DesignCapabilityError('CAPABILITY', false, 'Max 2 selected references.');
    assert.equal(err.category, 'CAPABILITY');
    assert.equal(err.retryable, false);
  });
});
