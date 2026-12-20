import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignCapabilityError,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  MockDesignAiCapabilities,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  type DesignCampaignView,
  type DesignConfirmedView,
  type DesignFactDecision,
  type DesignJobView,
  type DesignProfileRevisionResultView,
} from '../../server/src/modules/design-generation';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ProductMediaService, registerProductMediaRoutes } from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { AppError } from '../../server/src/shared/errors';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const owner = randomUUID();
const stranger = randomUUID();
const ownerToken = 'step1-pg-owner-deterministic-token';
const strangerToken = 'step1-pg-stranger-deterministic-token';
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
let mockAi: MockDesignAiCapabilities;

async function createQueuedAnalysisFixture(overrides?: {
  readonly name?: string;
  readonly brand?: string;
  readonly description?: string;
  readonly benefits?: string[];
  readonly secondReference?: boolean;
}) {
  const key = randomUUID();
  const project = await upstream.service.createProject(owner, key, {
    name: `Step1 PG ${key.slice(0, 8)}`,
  });
  const product = await upstream.service.putProduct(owner, project.id, {
    name: overrides?.name ?? 'Discoloration Corecting Serum',
    brand: overrides?.brand ?? 'GOOD MOLECULES',
    category: 'Skincare',
    productType: 'Serum',
    description: overrides?.description ?? 'SENTINEL_DESC_INPUT_A',
    benefits: overrides?.benefits ?? ['SENTINEL_BENEFIT_INPUT_A'],
    ingredients: [],
    claims: [],
  });
  const pngBytes = await sharp({
    create: { width: 16, height: 16, channels: 3, background: '#f5e9d6' },
  })
    .png()
    .toBuffer();
  const uploaded = await testMediaService.upload(owner, project.id, {
    idempotencyKey: `media-${key}`,
    bytes: pngBytes,
    originalFilename: 'serum-front.png',
    role: 'hero',
  });

  const alternate = overrides?.secondReference
    ? await testMediaService.upload(owner, project.id, {
      idempotencyKey: `alternate-${key}`,
      bytes: await sharp({
        create: { width: 16, height: 16, channels: 3, background: '#c8af96' },
      }).png().toBuffer(),
      originalFilename: 'serum-alternate.png',
      role: 'gallery',
    })
    : undefined;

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
      referenceIds: alternate ? [uploaded.media.id, alternate.media.id] : [uploaded.media.id],
      primaryMediaId: uploaded.media.id,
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
  assert.equal(patched.statusCode, 200, patched.body);

  const analyzeRes = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/analyses`,
    headers: { ...auth, 'idempotency-key': `an-${randomUUID()}` },
    payload: { expectedRevision: 2 },
  });
  assert.equal(analyzeRes.statusCode, 202, analyzeRes.body);
  return { projectId: project.id, productId: product.id, mediaId: uploaded.media.id, alternateMediaId: alternate?.media.id, campaignId,
    jobId: analyzeRes.json<{ jobId: string }>().jobId };
}

async function createConfirmedCampaignFixture(overrides?: Parameters<typeof createQueuedAnalysisFixture>[0]) {
  const queued = await createQueuedAnalysisFixture(overrides);
  const { campaignId, projectId } = queued;
  const processed = await candidate.orchestrator.processNext();
  assert.equal(processed, true);

  const readAnalyzed = await designApp.inject({
    method: 'GET',
    url: `/api/v1/projects/${projectId}/design-campaign`,
    headers: auth,
  });
  assert.equal(readAnalyzed.statusCode, 200, readAnalyzed.body);
  const analyzedCampaign = readAnalyzed.json<DesignCampaignView>();
  assert.ok(analyzedCampaign.analysis);

  const decisions: DesignFactDecision[] = analyzedCampaign.analysis.facts.map((fact) => ({
    factId: fact.factId,
    action: 'ACCEPT',
  }));
  const confirmRes = await designApp.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/confirm`,
    headers: { ...auth, 'idempotency-key': `cf-${randomUUID()}` },
    payload: {
      expectedRevision: 2,
      analysisId: analyzedCampaign.analysis.id,
      decisions,
    },
  });
  assert.equal(confirmRes.statusCode, 200, confirmRes.body);
  const confirmed = confirmRes.json<DesignConfirmedView>();

  return {
    ...queued,
    analysisId: analyzedCampaign.analysis.id,
    confirmed,
  };
}

describe('RECUT-DG-STEP1-FINAL-CLOSURE-03 — WP1 & WP2 Real PostgreSQL Integration', { concurrency: false }, () => {
  before(async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_step1_closure_test')
      .withUsername('recut_test')
      .withPassword('step1-disposable-test')
      .start();

    database = createDatabaseContext({
      connectionString: container.getConnectionUri(),
      poolMax: 8,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 20_000,
    });

    await migrateDatabase(database);

    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: owner, email: 'step1-owner@recut.test' });
    await users.createUser({ id: stranger, email: 'step1-stranger@recut.test' });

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
      { blobProvider: 'memory', storageEnvironment: 'test' },
    );

    mockAi = new MockDesignAiCapabilities();
    designApp = createHttpServer(tokens, false);
    candidate = composeDesignGenerationCandidate(database.db, {
      blobStore: sharedBlobStore,
      ai: mockAi,
    });
    candidate.registerRoutes(designApp);
    registerProductMediaRoutes(designApp, testMediaService);
    await designApp.ready();
  });

  after(async () => {
    if (designApp) await designApp.close();
    if (upstream) await upstream.app.close();
    if (database) await database.close();
    if (container) await container.stop();
  });

  it('PG-STEP1-01 (6.2): persists immutable V1->V2 in PostgreSQL, supersedes V1, preserves visualFacts/analysisId, keeps READY, 0 VLM calls', async () => {
    const f = await createConfirmedCampaignFixture();
    const vlmBefore = mockAi.callCounters.understandProduct;
    const original = await database.pool.query<{ content: unknown }>(
      "select to_jsonb(p) - 'status' as content from product_profile_versions p where id = $1",
      [f.confirmed.profile.id],
    );

    const revRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `rev-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: {
          brand: 'Good Molecules',
          name: 'Discoloration Correcting Serum',
          summary: 'Tinh chất dưỡng da 30 mL không hương liệu.',
          benefits: ['SENTINEL_BENEFIT_INPUT_A', 'Hỗ trợ sáng da dịu nhẹ'],
        },
      },
    });
    assert.equal(revRes.statusCode, 200, revRes.body);
    const body = revRes.json<DesignProfileRevisionResultView>();
    assert.equal(body.outcome, 'REVISED');
    assert.equal(body.classification, 'TEXTUAL_CORRECTION');
    assert.equal(body.profile.version, 2);
    assert.equal(mockAi.callCounters.understandProduct, vlmBefore);

    // Direct PostgreSQL persistence verification
    const profiles = await database.pool.query<{
      id: string; version_no: number; status: string; brand: string; name: string; content: unknown;
      source_trace: { evidence: Array<{ field: string; value: string; source: string }> };
    }>(
      `select id, version_no, status, brand, name, source_trace, to_jsonb(p) - 'status' as content
       from product_profile_versions p where product_id = $1 order by version_no asc`,
      [f.productId],
    );
    assert.equal(profiles.rows.length, 2);
    assert.equal(profiles.rows[0].id, f.confirmed.profile.id);
    assert.equal(profiles.rows[0].version_no, 1);
    assert.equal(profiles.rows[0].status, 'superseded');
    assert.equal(profiles.rows[0].brand, 'GOOD MOLECULES');
    assert.deepEqual(profiles.rows[0].content, original.rows[0].content);
    assert.equal(profiles.rows[1].id, body.profile.id);
    assert.equal(profiles.rows[1].version_no, 2);
    assert.equal(profiles.rows[1].status, 'approved');
    assert.equal(profiles.rows[1].brand, 'Good Molecules');
    assert.equal(profiles.rows[1].name, 'Discoloration Correcting Serum');
    assert.ok(
      profiles.rows[1].source_trace.evidence.some((e) => e.field === 'brand' && e.value === 'Good Molecules' && e.source === 'user-claim'),
    );

    const visualRows = await database.pool.query<{
      id: string; analysis_id: string; product_profile_version_id: string; visual_facts: unknown[];
    }>(
      `select v.id, v.analysis_id, v.product_profile_version_id, v.visual_facts_json as visual_facts
       from design_visual_profiles v join product_profile_versions p on p.id = v.product_profile_version_id
       where v.campaign_id = $1 order by p.version_no`,
      [f.campaignId],
    );
    assert.equal(visualRows.rows.length, 2);
    assert.equal(visualRows.rows[1].analysis_id, f.analysisId);
    assert.equal(visualRows.rows[1].product_profile_version_id, body.profile.id);
    assert.deepEqual(visualRows.rows[1].visual_facts, visualRows.rows[0].visual_facts);

    const campRow = await database.pool.query<{
      state: string; revision: number; approved_profile_id: string; approved_visual_profile_id: string;
    }>(
      'select state, revision, approved_profile_id, approved_visual_profile_id from design_campaigns where id = $1',
      [f.campaignId],
    );
    assert.equal(campRow.rows[0].state, 'READY');
    assert.equal(campRow.rows[0].approved_profile_id, body.profile.id);
    assert.equal(campRow.rows[0].approved_visual_profile_id, body.profile.visualProfileId);
  });

  it('PG-STEP1-02 (6.3): NO_CHANGE creates zero new PostgreSQL profile versions and zero VLM calls', async () => {
    const f = await createConfirmedCampaignFixture();
    const vlmBefore = mockAi.callCounters.understandProduct;

    const res = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `noop-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: '  GOOD MOLECULES  ' },
      },
    });
    assert.equal(res.statusCode, 200, res.body);
    const body = res.json<DesignProfileRevisionResultView>();
    assert.equal(body.outcome, 'NO_CHANGE');
    assert.equal(body.profile.version, 1);
    assert.equal(body.draftRevision, f.confirmed.draftRevision);
    assert.equal(mockAi.callCounters.understandProduct, vlmBefore);

    const count = await database.pool.query<{ n: number }>(
      'select count(*)::int as n from product_profile_versions where product_id = $1',
      [f.productId],
    );
    assert.equal(count.rows[0].n, 1);
  });

  it('PG-STEP1-03 (6.4): rolls back entire PostgreSQL transaction atomically on injected persistence failure (zero orphaned V2/pin/idempotency)', async () => {
    const f = await createConfirmedCampaignFixture();

    // Inject controlled fault at PostgreSQL boundary without touching production code
    await database.pool.query(`
      create or replace function pg_temp.fail_campaign_pin_update() returns trigger as $$
      begin
        if NEW.id = '${f.campaignId}' then
          raise exception 'INJECTED_PG_ROLLBACK_FAULT';
        end if;
        return NEW;
      end;
      $$ language plpgsql;
      create trigger trg_inject_fault_campaign_update
        before update on design_campaigns
        for each row execute function pg_temp.fail_campaign_pin_update();
    `);

    const idemKey = `rb-${randomUUID()}`;
    try {
      const failedRes = await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
        headers: { ...auth, 'idempotency-key': idemKey },
        payload: {
          expectedRevision: f.confirmed.draftRevision,
          baseProfileId: f.confirmed.profile.id,
          baseProfileVersion: f.confirmed.profile.version,
          confirm: true,
          changes: { brand: 'Good Molecules' },
        },
      });
      assert.equal(failedRes.statusCode, 500);

      // Verify full PostgreSQL rollback: ONLY V1 exists and stays approved, no orphaned V2/visual/idempotency
      const profiles = await database.pool.query<{ id: string; status: string }>(
        'select id, status from product_profile_versions where product_id = $1',
        [f.productId],
      );
      assert.equal(profiles.rows.length, 1);
      assert.equal(profiles.rows[0].id, f.confirmed.profile.id);
      assert.equal(profiles.rows[0].status, 'approved');

      const idemRows = await database.pool.query<{ n: number }>(
        'select count(*)::int as n from design_idempotency_keys where idempotency_key = $1',
        [idemKey],
      );
      assert.equal(idemRows.rows[0].n, 0);

      const camp = await database.pool.query<{ approved_profile_id: string; state: string }>(
        'select approved_profile_id, state from design_campaigns where id = $1',
        [f.campaignId],
      );
      assert.equal(camp.rows[0].approved_profile_id, f.confirmed.profile.id);
      assert.equal(camp.rows[0].state, 'READY');
    } finally {
      await database.pool.query('drop trigger if exists trg_inject_fault_campaign_update on design_campaigns');
    }

    // After fault clears, retrying with the same idempotency key succeeds cleanly
    const retryRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': idemKey },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(retryRes.statusCode, 200, retryRes.body);
    assert.equal(retryRes.json<DesignProfileRevisionResultView>().profile.version, 2);
  });

  it('PG-STEP1-04 (6.5): competing concurrent revisions over PostgreSQL row locks produce exactly 1 winner and 1 conflict (no lost updates)', async () => {
    const f = await createConfirmedCampaignFixture();

    const [resA, resB] = await Promise.all([
      designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
        headers: { ...auth, 'idempotency-key': `conc-a-${randomUUID()}` },
        payload: {
          expectedRevision: f.confirmed.draftRevision,
          baseProfileId: f.confirmed.profile.id,
          baseProfileVersion: f.confirmed.profile.version,
          confirm: true,
          changes: { summary: 'Concurrent revision A description.' },
        },
      }),
      designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
        headers: { ...auth, 'idempotency-key': `conc-b-${randomUUID()}` },
        payload: {
          expectedRevision: f.confirmed.draftRevision,
          baseProfileId: f.confirmed.profile.id,
          baseProfileVersion: f.confirmed.profile.version,
          confirm: true,
          changes: { summary: 'Concurrent revision B description.' },
        },
      }),
    ]);

    const statuses = [resA.statusCode, resB.statusCode].sort();
    assert.deepEqual(statuses, [200, 409]);

    const winner = (resA.statusCode === 200 ? resA : resB).json<DesignProfileRevisionResultView>();
    const approvedCount = await database.pool.query<{ n: number }>(
      "select count(*)::int as n from product_profile_versions where product_id = $1 and status = 'approved'",
      [f.productId],
    );
    assert.equal(approvedCount.rows[0].n, 1);

    const camp = await database.pool.query<{ approved_profile_id: string }>(
      'select approved_profile_id from design_campaigns where id = $1',
      [f.campaignId],
    );
    assert.equal(camp.rows[0].approved_profile_id, winner.profile.id);
  });

  it('PG-STEP1-05 (6.6 & 6.7): enforces idempotency replay/conflict and auth/ownership boundaries in PostgreSQL', async () => {
    const f = await createConfirmedCampaignFixture();

    // Unauthenticated -> 401
    const unauth = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { 'idempotency-key': `unauth-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(unauth.statusCode, 401);

    // Other user -> 404 (no mutation)
    const crossUser = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...otherAuth, 'idempotency-key': `other-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(crossUser.statusCode, 404);

    // Idempotent replay vs conflict
    const key = `idem-${randomUUID()}`;
    const first = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': key },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(first.statusCode, 200);

    const replay = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': key },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(replay.statusCode, 200);
    assert.deepEqual(replay.json(), first.json());

    const mismatch = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': key },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { summary: 'Different payload' },
      },
    });
    assert.equal(mismatch.statusCode, 409);
  });

  it('PG-STEP1-06 (6.8 & 6.9): enforces Classes C/D invalidation and active-job protection in PostgreSQL', async () => {
    const f = await createConfirmedCampaignFixture();

    // Class C: material identity change -> REANALYSIS_REQUIRED without mutating V1
    const matRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `mat-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { category: 'Cosmetics', brand: 'CeraVe' },
      },
    });
    assert.equal(matRes.statusCode, 200, matRes.body);
    assert.equal(matRes.json<DesignProfileRevisionResultView>().outcome, 'REANALYSIS_REQUIRED');

    // Active ANALYSIS job blocks revision -> 409 DESIGN_JOB_ACTIVE
    const activeJobId = randomUUID();
    await database.pool.query(
      `insert into design_jobs (id, campaign_id, operation, state, simulated, created_at, updated_at)
       values ($1, $2, 'ANALYSIS', 'QUEUED', true, now(), now())`,
      [activeJobId, f.campaignId],
    );
    const scopedStore = new PostgresDesignGenerationStore(database.db, { jobId: activeJobId, campaignId: f.campaignId });
    const now = new Date();
    const claimed = await scopedStore.claimNextDueJob(now, randomUUID(), new Date(now.getTime() + 60_000));
    assert.equal(claimed?.id, activeJobId);
    assert.equal(claimed.state, 'RUNNING');
    assert.equal(claimed.attempt, 1);
    const busyRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `busy-${randomUUID()}` },
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: f.confirmed.profile.version,
        confirm: true,
        changes: { brand: 'Good Molecules' },
      },
    });
    assert.equal(busyRes.statusCode, 409, busyRes.body);
    await database.pool.query(
      `update design_jobs set state = 'CANCELLED', stage = null, lease_token = null,
       lease_expires_at = null, completed_at = now() where id = $1`,
      [activeJobId],
    );

    // Class D: removing reference via PATCH invalidates READY -> DRAFT and unpins approved profile
    const rmRef = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${f.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: f.confirmed.draftRevision,
        referenceIds: [],
        primaryMediaId: null,
      },
    });
    assert.equal(rmRef.statusCode, 200, rmRef.body);
    const campAfter = await database.pool.query<{ state: string; approved_profile_id: string | null }>(
      'select state, approved_profile_id from design_campaigns where id = $1',
      [f.campaignId],
    );
    assert.equal(campAfter.rows[0].state, 'DRAFT');
    assert.equal(campAfter.rows[0].approved_profile_id, null);
  });

  it('STEP1-REF-01 detaches the uploaded alternate without deleting it or its historical lineage', async () => {
    const f = await createConfirmedCampaignFixture({ secondReference: true });
    assert.ok(f.alternateMediaId);
    const vlmBefore = mockAi.callCounters.understandProduct;
    const original = await database.pool.query(
      'select to_jsonb(p) content from product_profile_versions p where id = $1',
      [f.confirmed.profile.id],
    );
    const pins = await database.pool.query(
      'select media_id, asset_id from design_pinned_references where scope_id = $1 order by ordinal',
      [f.jobId],
    );
    assert.deepEqual(pins.rows.map(row => row.media_id), [f.mediaId, f.alternateMediaId]);

    const url = `/api/v1/design-campaigns/${f.campaignId}`;
    const patch = { expectedRevision: f.confirmed.draftRevision, referenceIds: [f.mediaId], primaryMediaId: f.mediaId };
    const detached = await designApp.inject({ method: 'PATCH', url, headers: auth, payload: patch });
    assert.equal(detached.statusCode, 200, detached.body);
    assert.ok(detached.headers['x-request-id']);
    assert.deepEqual(detached.json().referenceIds, [f.mediaId]);
    assert.equal(detached.json().state, 'DRAFT');
    assert.equal(detached.json().profile, null);

    const stale = await designApp.inject({ method: 'PATCH', url, headers: auth, payload: patch });
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.json().code, 'DESIGN_REVISION_CONFLICT');
    const denial = await designApp.inject({
      method: 'DELETE', url: `/api/v1/product-media/${f.alternateMediaId}`, headers: auth,
    });
    assert.equal(denial.statusCode, 409, denial.body);
    assert.equal(denial.json().code, 'MEDIA_IN_USE');
    const media = await designApp.inject({
      method: 'GET', url: `/api/v1/product-media/${f.alternateMediaId}/content`, headers: auth,
    });
    assert.equal(media.statusCode, 200);
    assert.deepEqual((await database.pool.query(
      'select to_jsonb(p) content from product_profile_versions p where id = $1',
      [f.confirmed.profile.id],
    )).rows, original.rows);
    assert.deepEqual((await database.pool.query(
      'select media_id, asset_id from design_pinned_references where scope_id = $1 order by ordinal',
      [f.jobId],
    )).rows, pins.rows);
    assert.equal(mockAi.callCounters.understandProduct, vlmBefore);
  });

  it('STEP1-GUARD-01 separates owner-scoped campaign edits from paid or destructive operations', async () => {
    const f = await createConfirmedCampaignFixture({ secondReference: true });
    assert.ok(f.alternateMediaId);
    const scoped = createHttpServer(tokens, false);
    const campaignUrl = `/api/v1/design-campaigns/${f.campaignId}`;
    let allowCampaignEdits = false;
    scoped.addHook('preHandler', async (request) => {
      if (request.method === 'GET' || request.method === 'HEAD') return;
      if (allowCampaignEdits && request.ownerUserId === owner
        && request.method === 'PATCH' && request.url === campaignUrl) return;
      throw new AppError(403, 'FORBIDDEN', 'Outside Step 1 acceptance scope.');
    });
    candidate.registerRoutes(scoped);
    registerProductMediaRoutes(scoped, testMediaService);
    try {
      const vlmBefore = mockAi.callCounters.understandProduct;
      const refs = [f.mediaId, f.alternateMediaId];
      const revision = f.confirmed.draftRevision;
      const detach = { expectedRevision: revision, referenceIds: [f.mediaId], primaryMediaId: f.mediaId };
      const blocked = await scoped.inject({ method: 'PATCH', url: campaignUrl, headers: auth, payload: detach });
      assert.equal(blocked.statusCode, 403, blocked.body);
      assert.equal(blocked.json().code, 'FORBIDDEN');
      assert.equal(blocked.json().message, 'Outside Step 1 acceptance scope.');
      assert.equal(blocked.headers['x-request-id'], blocked.json().requestId);
      const read = () => scoped.inject({ method: 'GET', url: `/api/v1/projects/${f.projectId}/design-campaign`, headers: auth });
      const stillApproved = (await read()).json<DesignCampaignView>().draft;
      assert.deepEqual(stillApproved.referenceIds, refs);
      assert.equal(stillApproved.revision, revision);
      assert.equal(stillApproved.profile?.id, f.confirmed.profile.id);

      allowCampaignEdits = true;
      for (const [method, url] of [
        ['POST', `${campaignUrl}/analyses`],
        ['POST', `/api/v1/design-jobs/${f.jobId}/retry`],
        ['POST', `${campaignUrl}/generate`],
        ['DELETE', `/api/v1/product-media/${f.alternateMediaId}`],
      ] as const) {
        const response = await scoped.inject({ method, url, headers: auth, payload: method === 'POST' ? {} : undefined });
        assert.equal(response.statusCode, 403, response.body);
      }
      assert.equal((await scoped.inject({ method: 'PATCH', url: campaignUrl, headers: otherAuth, payload: detach })).statusCode, 403);
      const settings = { ...stillApproved.settings, themeId: 'clinical-science' };
      const persisted = await scoped.inject({
        method: 'PATCH', url: campaignUrl, headers: auth, payload: { expectedRevision: revision, settings },
      });
      assert.equal(persisted.statusCode, 200, persisted.body);
      assert.equal(persisted.json().profile.id, f.confirmed.profile.id);
      assert.deepEqual((await read()).json<DesignCampaignView>().draft.settings, settings);

      const switchPrimary = await scoped.inject({
        method: 'PATCH', url: campaignUrl, headers: auth,
        payload: { expectedRevision: revision + 1, referenceIds: refs, primaryMediaId: f.alternateMediaId },
      });
      assert.equal(switchPrimary.statusCode, 200, switchPrimary.body);
      assert.equal(switchPrimary.json().state, 'DRAFT');
      assert.equal(switchPrimary.json().profile, null);
      const allowed = await scoped.inject({
        method: 'PATCH', url: campaignUrl, headers: auth, payload: { ...detach, expectedRevision: revision + 2 },
      });
      assert.equal(allowed.statusCode, 200, allowed.body);
      assert.equal(allowed.json().primaryMediaId, f.mediaId);
      assert.equal(mockAi.callCounters.understandProduct, vlmBefore);
    } finally {
      await scoped.close();
    }
  });

  it('STEP1-QUEUE-01 queues without a dispatcher and calls only after a scoped claim', async () => {
    const f = await createQueuedAnalysisFixture();
    const scopedStore = new PostgresDesignGenerationStore(database.db, {
      jobId: f.jobId, campaignId: f.campaignId, expectedAttempt: 0,
    });
    const queued = await scopedStore.findJobById(f.jobId);
    assert.ok(queued);
    assert.equal(queued.state, 'QUEUED');
    assert.equal(queued.startedAt, null);
    const claimAt = queued.createdAt.getTime() + 283_601;
    let now = claimAt;
    class TimedMock extends MockDesignAiCapabilities {
      override async understandProduct(...args: Parameters<MockDesignAiCapabilities['understandProduct']>) {
        assert.equal((await scopedStore.findJobById(f.jobId))?.state, 'RUNNING');
        now += 2_967;
        return super.understandProduct(...args);
      }
    }
    const ai = new TimedMock();
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore);
    const runner = new DesignJobOrchestrator(scopedStore, media, ai, new MockDesignWorker(), { clock: () => new Date(now) });
    assert.equal(ai.callCounters.understandProduct, 0);
    assert.equal(await runner.processNext(), true);
    const terminal = await scopedStore.findJobById(f.jobId);
    assert.equal(terminal?.state, 'SUCCEEDED');
    assert.equal(terminal?.startedAt?.getTime(), claimAt);
    assert.equal(terminal?.completedAt?.getTime(), claimAt + 2_967);
    assert.equal(ai.callCounters.understandProduct, 1);
    assert.equal(ai.callCounters.planCampaign, 0);
    assert.equal(await runner.processNext(), false);
  });

  it('PG-STEP1-07 (WP2 7.4 & 7.5): Sentinel-value downstream consistency — Gen #1 keeps V1, Gen #2 freezes V2 (0 Planner calls), products row keeps Input, unapproved draft rejects generation', async () => {
    const f = await createConfirmedCampaignFixture({
      name: 'SENTINEL_NAME_A',
      brand: 'GOOD MOLECULES',
      description: 'SENTINEL_DESC_INPUT_A',
      benefits: ['SENTINEL_BENEFIT_INPUT_A'],
    });
    const plannerBefore = mockAi.callCounters.planCampaign;
    const vlmBefore = mockAi.callCounters.understandProduct;

    // Read campaign to get eligibility digest
    const c1 = (await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${f.projectId}/design-campaign`,
      headers: auth,
    })).json<DesignCampaignView>();

    // Admit Generation #1 (WITHOUT running orchestrator -> 0 Campaign Planner calls!)
    const gen1Res = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen1-${randomUUID()}` },
      payload: {
        expectedRevision: c1.draft.revision,
        eligibilityDigest: c1.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(gen1Res.statusCode, 202, gen1Res.body);
    const gen1Id = gen1Res.json<{ generationId: string; jobId: string }>().generationId;
    const gen1JobId = gen1Res.json<{ generationId: string; jobId: string }>().jobId;

    // A bounded analysis runner must leave a queued campaign job untouched.
    const analysisOnlyStore = new PostgresDesignGenerationStore(database.db, {
      jobId: gen1JobId, campaignId: f.campaignId,
    });
    const now = new Date();
    assert.equal(await analysisOnlyStore.claimNextDueJob(now, randomUUID(), new Date(now.getTime() + 60_000)), undefined);

    const cancelGen1 = await designApp.inject({
      method: 'POST', url: `/api/v1/design-jobs/${gen1JobId}/cancel`,
      headers: { ...auth, 'idempotency-key': `cancel-${randomUUID()}` }, payload: {},
    });
    assert.equal(cancelGen1.statusCode, 202, cancelGen1.body);

    // Revise V1 -> V2 with sentinel V2 values
    const revRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/profile-revisions`,
      headers: { ...auth, 'idempotency-key': `rev-sent-${randomUUID()}` },
      payload: {
        expectedRevision: c1.draft.revision,
        baseProfileId: f.confirmed.profile.id,
        baseProfileVersion: 1,
        confirm: true,
        changes: {
          brand: 'Good Molecules',
          name: 'SENTINEL_NAME_A 30mL',
          summary: 'SENTINEL_DESC_V2',
          benefits: ['SENTINEL_BENEFIT_INPUT_A', 'SENTINEL_BENEFIT_V2'],
        },
      },
    });
    assert.equal(revRes.statusCode, 200, revRes.body);
    const v2 = revRes.json<DesignProfileRevisionResultView>();
    assert.equal(v2.outcome, 'REVISED');
    assert.equal(v2.profile.version, 2);

    // Read updated campaign & admit Generation #2 (0 Campaign Planner / 0 VLM calls!)
    const c2 = (await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${f.projectId}/design-campaign`,
      headers: auth,
    })).json<DesignCampaignView>();
    assert.equal(c2.draft.profile?.id, v2.profile.id);
    assert.equal(c2.draft.profile?.version, 2);

    const gen2Res = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen2-${randomUUID()}` },
      payload: {
        expectedRevision: c2.draft.revision,
        eligibilityDigest: c2.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(gen2Res.statusCode, 202, gen2Res.body);
    const gen2Id = gen2Res.json<{ generationId: string; jobId: string }>().generationId;
    const gen2JobId = gen2Res.json<{ generationId: string; jobId: string }>().jobId;

    // Verify PostgreSQL frozen_context for BOTH historical Gen #1 (V1) and current Gen #2 (V2)
    const gens = await database.pool.query<{
      id: string;
      frozen_context: {
        profile: { id: string; version: number; facts: { brand: string; name: string; summary: string; benefits: string[] } };
        visualFacts: unknown[];
      };
    }>(
      'select id, frozen_context_json as frozen_context from design_generations where id in ($1, $2)',
      [gen1Id, gen2Id],
    );
    const row1 = gens.rows.find((r) => r.id === gen1Id)!;
    const row2 = gens.rows.find((r) => r.id === gen2Id)!;

    assert.equal(row1.frozen_context.profile.id, f.confirmed.profile.id);
    assert.equal(row1.frozen_context.profile.version, 1);
    assert.equal(row1.frozen_context.profile.facts.summary, 'SENTINEL_DESC_INPUT_A');

    assert.equal(row2.frozen_context.profile.id, v2.profile.id);
    assert.equal(row2.frozen_context.profile.version, 2);
    assert.equal(row2.frozen_context.profile.facts.brand, 'Good Molecules');
    assert.equal(row2.frozen_context.profile.facts.name, 'SENTINEL_NAME_A 30mL');
    assert.equal(row2.frozen_context.profile.facts.summary, 'SENTINEL_DESC_V2');
    assert.deepEqual(row2.frozen_context.profile.facts.benefits, [
      'SENTINEL_BENEFIT_INPUT_A',
      'SENTINEL_BENEFIT_V2',
    ]);
    assert.ok(row2.frozen_context.visualFacts.length > 0);

    // Original products row intentionally preserved untouched
    const originalInput = await upstream.service.getProduct(owner, f.projectId);
    assert.equal(originalInput.name, 'SENTINEL_NAME_A');
    assert.equal(originalInput.brand, 'GOOD MOLECULES');
    assert.equal(originalInput.description, 'SENTINEL_DESC_INPUT_A');

    // Missing/unapproved profile rejects generation explicitly (never falls back to products row!)
    const cancelGen2 = await designApp.inject({
      method: 'POST', url: `/api/v1/design-jobs/${gen2JobId}/cancel`,
      headers: { ...auth, 'idempotency-key': `cancel-${randomUUID()}` }, payload: {},
    });
    assert.equal(cancelGen2.statusCode, 202, cancelGen2.body);
    await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${f.campaignId}`,
      headers: auth,
      payload: { expectedRevision: c2.draft.revision, referenceIds: [], primaryMediaId: null },
    });
    const blockedGen = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${f.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-blocked-${randomUUID()}` },
      payload: {
        expectedRevision: c2.draft.revision + 1,
        eligibilityDigest: c2.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(blockedGen.statusCode, 422, blockedGen.body);

    // Zero additional VLM or Campaign Planner calls during revision & admission checks
    assert.equal(mockAi.callCounters.understandProduct, vlmBefore);
    assert.equal(mockAi.callCounters.planCampaign, plannerBefore);
  });

  it('STEP1-DIAG-03 persists separate throttle errors and only resumes the same analysis after an explicit retry', async () => {
    const f = await createQueuedAnalysisFixture();
    const { jobId } = f;
    const readCampaign = async () => {
      const response = await designApp.inject({
        method: 'GET', url: `/api/v1/projects/${f.projectId}/design-campaign`, headers: auth,
      });
      assert.equal(response.statusCode, 200, response.body);
      return response.json<DesignCampaignView>();
    };
    const read = async () => {
      const response = await designApp.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobId}`, headers: auth });
      assert.equal(response.statusCode, 200, response.body);
      return response.json<DesignJobView>();
    };
    const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), sharedBlobStore);
    const store = new PostgresDesignGenerationStore(database.db);
    const pins = await store.listPinnedReferences('ANALYSIS', jobId);
    const calls: string[] = [];
    class ThrottledAi extends MockDesignAiCapabilities {
      override async understandProduct(...args: Parameters<MockDesignAiCapabilities['understandProduct']>) {
        calls.push(jobId);
        if (calls.length === 1) {
          throw new DesignCapabilityError('RATE_LIMIT', true, 'Provider rate limiting.', 30_000, 'provider_rate_limit');
        }
        if (calls.length === 2) {
          throw new DesignCapabilityError('RATE_LIMIT', true, 'Local request budget exhausted.', undefined, 'local_budget');
        }
        return super.understandProduct(...args);
      }
    }
    const ai = new ThrottledAi();
    const runner = (expectedAttempt: number) => new DesignJobOrchestrator(
      new PostgresDesignGenerationStore(database.db, { jobId, campaignId: f.campaignId, expectedAttempt }),
      media, ai, new MockDesignWorker(),
    );
    const retry = (key: string, headers = auth) => designApp.inject({
      method: 'POST', url: `/api/v1/design-jobs/${jobId}/retry`, headers: { ...headers, 'idempotency-key': key },
      payload: {},
    });
    for (const [attempt, expectedCode] of [[0, 'RATE_LIMITED'], [1, 'DESIGN_BUDGET_EXHAUSTED']] as const) {
      const scoped = runner(attempt);
      assert.equal(await scoped.processNext(), true);
      const failed = await read();
      assert.equal(failed.state, 'FAILED_RETRYABLE');
      assert.equal(failed.attempt, attempt + 1);
      assert.equal(failed.error?.code, expectedCode);
      assert.equal(failed.error?.retryable, true);
      const hydrated = await readCampaign();
      assert.equal(hydrated.analysisJobId, jobId, 'STEP1-RETRY-02 restores the failed job on a fresh campaign read');
      assert.deepEqual(hydrated.activeJobIds, []);
      assert.equal(await scoped.processNext(), false);
      assert.equal(calls.length, attempt + 1);
      assert.equal((await retry(randomUUID(), otherAuth)).statusCode, 404);
      const key = randomUUID();
      const accepted = await retry(key);
      const replay = await retry(key);
      assert.equal(accepted.statusCode, 202, accepted.body);
      assert.equal(accepted.json().jobId, jobId);
      assert.deepEqual(replay.json(), accepted.json());
      assert.equal((await read()).attempt, attempt + 1);
      assert.deepEqual(await store.listPinnedReferences('ANALYSIS', jobId), pins);
      assert.equal(await scoped.processNext(), false, 'A spent attempt scope cannot claim the retry');
    }
    assert.equal(await runner(2).processNext(), true);
    assert.equal((await read()).state, 'SUCCEEDED');
    assert.equal((await read()).attempt, 3);
    assert.equal(ai.callCounters.planCampaign, 0);
  });
});
