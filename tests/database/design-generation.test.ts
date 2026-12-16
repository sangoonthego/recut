import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import {
  composeDesignGenerationCandidate,
  type DesignGenerationCandidateOptions,
} from '../../server/src/app/composition/design-generation-candidate';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignAiBaselineAdapter,
  DesignAiDigestCache,
  DesignCapabilityError,
  DesignWorkerError,
  EDITABLE_CORRECTION_FIELDS,
  loadDesignRuntimeConfig,
  MockDesignAiCapabilities,
  type DesignAiCapabilitiesPort,
  type DesignAssetSlotView,
  type DesignCampaignView,
  type DesignContentView,
  type DesignExportManifest,
  type DesignFactDecision,
  type DesignJobView,
  type DesignSettings,
  type DesignWorkerPort,
} from '../../server/src/modules/design-generation';
import { startDesignWorkerHttpFixture } from './design-worker-http-fixture';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ProductMediaService } from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

/**
 * Design Generation Phase 2 Test Contract (Strict Test-First RED -> GREEN):
 * - DG-DB-MIGRATION-01: Candidate migration 0009 overlay runs cleanly in OS tmpdir,
 *   leaves ledger 0000-0008 untouched, creates all 12 design_* tables with ON DELETE RESTRICT,
 *   export_eligible CHECK constraint, and partial unique indexes on active jobs.
 * - DG-B01a: HTTP auth boundary rejects unauthenticated Design calls with 401 UNAUTHORIZED.
 * - DG-B01b, DG-B01c, DG-B02a, DG-B02b, DG-B03a, DG-B03b, DG-B04, DG-B05,
 *   DG-B06-retry, DG-B07-partial-copy: Strict Phase 2 persistence, orchestration & recovery assertions.
 * - DG-B06-review, DG-B06-regen, DG-B07-content, DG-B08-artifact-export: Strict Phase 3 delivery/review/regen/copy/artifact/export cases.
 */

const owner = randomUUID();
const stranger = randomUUID();
const ownerToken = 'design-owner-deterministic-token';
const strangerToken = 'design-other-deterministic-token';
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
const recutDataPath = resolve('.recut-data');
const recutDataMtimeBefore = existsSync(recutDataPath) ? statSync(recutDataPath).mtimeMs : null;

interface MigrationJournal {
  version: string;
  dialect: string;
  entries: { idx: number; version: string; when: number; tag: string; breakpoints: boolean }[];
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function verifyNeonUpgradeAndMigrations() {
  const active = resolve('database/migrations');
  const readJournal = (path: string) =>
    JSON.parse(readFileSync(join(path, 'meta/_journal.json'), 'utf8')) as MigrationJournal;
  const journal = readJournal(active);
  assert.equal(journal.entries.length, 12);
  assert.equal(journal.entries[9]?.tag, '0009_ai_connections');
  assert.equal(journal.entries[10]?.tag, '0010_control_video_runtime');
  assert.equal(journal.entries[11]?.tag, '0011_design_generation_runtime');

  const applied = await database.pool.query('select hash, created_at from drizzle.__drizzle_migrations order by id');
  assert.equal(applied.rows.length, 12);

  // Rehearsal: simulate Neon shared-dev's exact 10-row state (0000-0008 + reconciled 0009 hash f7701181...)
  // and verify migrateDatabase(rehearsal) upgrades to 0010 + 0011 leaving rows 1..10 untouched.
  await database.pool.query('create database recut_design_neon_rehearsal');
  const rehearsalUrl = new URL(container!.getConnectionUri());
  rehearsalUrl.pathname = '/recut_design_neon_rehearsal';
  const rehearsalDb = createDatabaseContext({
    connectionString: rehearsalUrl.toString(),
    poolMax: 4,
    idleTimeoutMs: 5_000,
    statementTimeoutMs: 20_000,
  });

  const tempRoot = realpathSync(tmpdir());
  const folder = mkdtempSync(join(tempRoot, 'recut-design-migrations-'));
  try {
    mkdirSync(join(folder, 'meta'));
    const prefixEntries = journal.entries.slice(0, 10);
    writeFileSync(
      join(folder, 'meta/_journal.json'),
      JSON.stringify({ ...journal, entries: prefixEntries }),
    );
    for (const migration of prefixEntries) {
      copyFileSync(join(active, `${migration.tag}.sql`), join(folder, `${migration.tag}.sql`));
    }

    await migrateDatabase(rehearsalDb, folder);
    await rehearsalDb.pool.query(
      `update drizzle.__drizzle_migrations
       set hash = 'f770118177e6c28d85d109a6fdb796a148a44e57f6a3cb254b4010c1a8233745',
           created_at = '1795496269672'
       where id = 10`,
    );
    const beforeUpgrade = await rehearsalDb.pool.query('select id, hash, created_at from drizzle.__drizzle_migrations order by id');
    assert.equal(beforeUpgrade.rows.length, 10);

    await migrateDatabase(rehearsalDb);
    await migrateDatabase(rehearsalDb);

    const afterUpgrade = await rehearsalDb.pool.query('select id, hash, created_at from drizzle.__drizzle_migrations order by id');
    assert.equal(afterUpgrade.rows.length, 12);
    assert.deepEqual(afterUpgrade.rows.slice(0, 10), beforeUpgrade.rows);

    const rehearsalTables = await rehearsalDb.pool.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
    );
    assert.equal(rehearsalTables.rows[0]?.n, 49);
  } finally {
    await rehearsalDb.close();
    await database.pool.query('drop database if exists recut_design_neon_rehearsal');
    assert.equal(dirname(realpathSync(folder)), tempRoot);
    assert.match(basename(folder), /^recut-design-migrations-/);
    rmSync(folder, { recursive: true, force: true });
    assert.equal(existsSync(folder), false);
  }
}

async function createOwnedProductFixture(ownerId = owner) {
  const key = randomUUID();
  const project = await upstream.service.createProject(ownerId, key, {
    name: `Design Project ${key.slice(0, 8)}`,
  });
  const product = await upstream.service.putProduct(ownerId, project.id, {
    name: 'Brightening Serum',
    brand: 'Lumina',
    category: 'Skincare',
    description: 'Serum dưỡng ẩm làm sáng da dịu nhẹ.',
    benefits: ['Hỗ trợ dưỡng ẩm'],
    ingredients: ['Niacinamide 5%'],
    claims: [],
  });
  const pngBytes = await sharp({
    create: { width: 16, height: 16, channels: 3, background: '#f5e9d6' },
  })
    .png()
    .toBuffer();
  const uploaded = await testMediaService.upload(ownerId, project.id, {
    idempotencyKey: `media-${key}`,
    bytes: pngBytes,
    originalFilename: 'serum-front.png',
    role: 'hero',
  });
  return { projectId: project.id, productId: product.id, mediaId: uploaded.media.id };
}

async function uploadExtraMedia(projectId: string, ownerId = owner, filename = 'serum-alt.png') {
  const pngBytes = await sharp({
    create: { width: 20, height: 20, channels: 3, background: '#dce8d5' },
  })
    .png()
    .toBuffer();
  const uploaded = await testMediaService.upload(ownerId, projectId, {
    idempotencyKey: `media-extra-${randomUUID()}`,
    bytes: pngBytes,
    originalFilename: filename,
    role: 'gallery',
  });
  return uploaded.media.id;
}

async function withIsolatedCandidate(
  options: DesignGenerationCandidateOptions,
  fn: (ctx: {
    app: ReturnType<typeof createHttpServer>;
    candidate: ReturnType<typeof composeDesignGenerationCandidate>;
  }) => Promise<void>,
) {
  const isolatedApp = createHttpServer(tokens, false);
  const isolatedCandidate = composeDesignGenerationCandidate(database.db, {
    blobStore: sharedBlobStore,
    ...options,
  });
  isolatedCandidate.registerRoutes(isolatedApp);
  await isolatedApp.ready();
  try {
    await fn({ app: isolatedApp, candidate: isolatedCandidate });
  } finally {
    await isolatedApp.close();
  }
}

function buildAllAcceptDecisions(analysis: NonNullable<DesignCampaignView['analysis']>): DesignFactDecision[] {
  return analysis.facts.map((fact) => ({ factId: fact.factId, action: 'ACCEPT' as const }));
}

async function setupConfirmedCampaign(
  app: ReturnType<typeof createHttpServer>,
  orchestrator: ReturnType<typeof composeDesignGenerationCandidate>['orchestrator'],
  settingsOverride?: Partial<DesignSettings>,
) {
  const fixture = await createOwnedProductFixture();
  const ensured = await app.inject({
    method: 'PUT',
    url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
    headers: auth,
    payload: {},
  });
  assert.equal(ensured.statusCode, 201, ensured.body);
  const initialCampaign = ensured.json<DesignCampaignView>();
  const campaignId = initialCampaign.draft.id;

  const patched = await app.inject({
    method: 'PATCH',
    url: `/api/v1/design-campaigns/${campaignId}`,
    headers: auth,
    payload: {
      expectedRevision: 1,
      referenceIds: [fixture.mediaId],
      primaryMediaId: fixture.mediaId,
      ...(settingsOverride
        ? { settings: { ...initialCampaign.draft.settings, ...settingsOverride } }
        : {}),
    },
  });
  assert.equal(patched.statusCode, 200, patched.body);

  const analyzeRes = await app.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/analyses`,
    headers: { ...auth, 'idempotency-key': `an-${randomUUID()}` },
    payload: { expectedRevision: 2 },
  });
  assert.equal(analyzeRes.statusCode, 202, analyzeRes.body);
  assert.equal(await orchestrator.processNext(), true);

  const afterAnalyze = await app.inject({
    method: 'GET',
    url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
    headers: auth,
  });
  assert.equal(afterAnalyze.statusCode, 200, afterAnalyze.body);
  const analyzedCampaign = afterAnalyze.json<DesignCampaignView>();
  assert.ok(analyzedCampaign.analysis, 'Analysis should be populated after processNext()');

  const confirmRes = await app.inject({
    method: 'POST',
    url: `/api/v1/design-campaigns/${campaignId}/confirm`,
    headers: { ...auth, 'idempotency-key': `cf-${randomUUID()}` },
    payload: {
      expectedRevision: 2,
      analysisId: analyzedCampaign.analysis.id,
      decisions: buildAllAcceptDecisions(analyzedCampaign.analysis),
    },
  });
  assert.equal(confirmRes.statusCode, 200, confirmRes.body);

  const readyRes = await app.inject({
    method: 'GET',
    url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
    headers: auth,
  });
  assert.equal(readyRes.statusCode, 200, readyRes.body);
  return {
    fixture,
    campaignId,
    analysis: analyzedCampaign.analysis,
    campaign: readyRes.json<DesignCampaignView>(),
  };
}

describe('Design Generation candidate Phase 2 DB & HTTP contract tests', { concurrency: false }, () => {
  before(async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_design_gen_test')
      .withUsername('recut_test')
      .withPassword('design-disposable-test')
      .start();

    database = createDatabaseContext({
      connectionString: container.getConnectionUri(),
      poolMax: 8,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 20_000,
    });

    await migrateDatabase(database);
    await verifyNeonUpgradeAndMigrations();

    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: owner, email: 'design-owner@recut.test' });
    await users.createUser({ id: stranger, email: 'design-other@recut.test' });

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

    designApp = createHttpServer(tokens, false);
    candidate = composeDesignGenerationCandidate(database.db, { blobStore: sharedBlobStore });
    candidate.registerRoutes(designApp);
    await designApp.ready();
  });

  after(async () => {
    await designApp?.close();
    await upstream?.app.close();
    await database?.close();
    await container?.stop();
  });

  afterEach(async () => {
    if (!database) return;
    await database.pool.query(
      `update design_jobs
       set state = 'CANCELLED',
           stage = null,
           lease_token = null,
           lease_expires_at = null,
           completed_at = coalesce(completed_at, now()),
           updated_at = now()
       where state in ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`,
    );
  });

  it('DG-DB-MIGRATION-01: 12 design_* tables, RESTRICT FKs, export CHECK, partial active-job indexes, and zero .recut-data writes', async () => {
    const recutDataMtimeAfter = existsSync(recutDataPath) ? statSync(recutDataPath).mtimeMs : null;
    assert.equal(recutDataMtimeAfter, recutDataMtimeBefore);
    assert.equal(existsSync(join(recutDataPath, 'design-generation')), false);

    const expectedTables = [
      'design_analyses',
      'design_asset_attempts',
      'design_asset_slots',
      'design_asset_versions',
      'design_campaigns',
      'design_content_versions',
      'design_generations',
      'design_idempotency_keys',
      'design_jobs',
      'design_pinned_references',
      'design_review_events',
      'design_visual_profiles',
    ];
    const tablesResult = await database.pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_schema = 'public' and table_name like 'design_%'
       order by table_name`,
    );
    assert.deepEqual(
      tablesResult.rows.map((row) => row.table_name),
      expectedTables,
    );
    const totalTablesResult = await database.pool.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
    );
    assert.equal(totalTablesResult.rows[0]?.n, 49);

    const fkResult = await database.pool.query<{
      table_name: string;
      constraint_name: string;
      delete_rule: string;
    }>(
      `select tc.table_name, tc.constraint_name, rc.delete_rule
       from information_schema.table_constraints tc
       join information_schema.referential_constraints rc
         on tc.constraint_catalog = rc.constraint_catalog
        and tc.constraint_schema = rc.constraint_schema
        and tc.constraint_name = rc.constraint_name
       where tc.table_schema = 'public'
         and tc.table_name like 'design_%'
         and tc.constraint_type = 'FOREIGN KEY'`,
    );
    assert.ok(fkResult.rows.length > 0);
    for (const fk of fkResult.rows) {
      assert.equal(fk.delete_rule, 'RESTRICT', `${fk.table_name}.${fk.constraint_name}`);
    }

    const fixture = await createOwnedProductFixture();
    const campaignId = randomUUID();
    const generationId = randomUUID();
    const slotId = randomUUID();
    const attemptId = randomUUID();
    const assetId = randomUUID();
    const job1Id = randomUUID();
    const now = new Date().toISOString();

    await database.pool.query(
      `insert into design_campaigns (id, project_id, product_id, revision, state, title, reference_ids, primary_media_id, settings, identity_digest, created_at, updated_at)
       values ($1, $2, $3, 1, 'DRAFT', 'Test Campaign', '[]'::jsonb, null, '{}'::jsonb, $4, $5, $5)`,
      [campaignId, fixture.projectId, fixture.productId, 'a'.repeat(64), now],
    );

    await database.pool.query(
      `insert into design_jobs (id, campaign_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
       values ($1, $2, 'ANALYSIS', 'QUEUED', 0, 3, 1, true, $3, $3)`,
      [job1Id, campaignId, now],
    );

    await assert.rejects(
      database.pool.query('delete from design_campaigns where id = $1', [campaignId]),
      (err: unknown) =>
        typeof err === 'object'
        && err !== null
        && (err as { code?: string }).code === '23001'
        && String((err as { constraint?: string }).constraint).startsWith('design_'),
    );
    await assert.rejects(
      database.pool.query(
        `insert into design_jobs (id, campaign_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
         values ($1, $2, 'ANALYSIS', 'RUNNING', 1, 3, 1, true, $3, $3)`,
        [randomUUID(), campaignId, now],
      ),
      (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505',
    );

    await database.pool.query(
      `update design_jobs set state = 'SUCCEEDED', stage = null, completed_at = $2 where id = $1`,
      [job1Id, now],
    );
    await database.pool.query(
      `insert into design_jobs (id, campaign_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
       values ($1, $2, 'ANALYSIS', 'QUEUED', 0, 3, 1, true, $3, $3)`,
      [randomUUID(), campaignId, now],
    );

    await database.pool.query(
      `insert into design_generations (id, campaign_id, generation_no, revision, title, settings_json, frozen_context_json, snapshot_digest, eligibility_digest, accepted_fallbacks_json, content_status, created_at, updated_at)
       values ($1, $2, 1, 1, 'Gen 1', '{}'::jsonb, '{}'::jsonb, $3, $3, '[]'::jsonb, 'DISABLED', $4, $4)`,
      [generationId, campaignId, 'b'.repeat(64), now],
    );
    await database.pool.query(
      `insert into design_asset_slots (id, generation_id, ordinal, requested_role, effective_role, revision, job_state, created_at, updated_at)
       values ($1, $2, 1, 'hero', 'hero', 1, 'QUEUED', $3, $3)`,
      [slotId, generationId, now],
    );

    const campaignJobId = randomUUID();
    await database.pool.query(
      `insert into design_jobs (id, campaign_id, generation_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
       values ($1, $2, $3, 'CAMPAIGN', 'CANCEL_PENDING', 1, 3, 1, true, $4, $4)`,
      [campaignJobId, campaignId, generationId, now],
    );
    await assert.rejects(
      database.pool.query(
        `insert into design_jobs (id, campaign_id, generation_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
         values ($1, $2, $3, 'CAMPAIGN', 'QUEUED', 0, 3, 1, true, $4, $4)`,
        [randomUUID(), campaignId, generationId, now],
      ),
      (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505',
    );

    await database.pool.query(
      `insert into design_asset_attempts (id, slot_id, job_id, attempt_no, state, created_at, updated_at)
       values ($1, $2, $3, 1, 'SUCCEEDED', $4, $4)`,
      [attemptId, slotId, campaignJobId, now],
    );
    await database.pool.query(
      `insert into assets (id, project_id, uploaded_by, asset_type, storage_provider, storage_key, mime_type, size_bytes, width, height, checksum, status, created_at)
       values ($1, $2, $3, 'image', 'local', 'design/test.png', 'image/png', 100, 16, 16, $4, 'ready', $5)`,
      [assetId, fixture.projectId, owner, 'c'.repeat(64), now],
    );

    await assert.rejects(
      database.pool.query(
        `insert into design_asset_versions (id, slot_id, attempt_id, version, output_kind, artifact_asset_id, review_state, export_eligible, provenance_json, created_at)
         values ($1, $2, $3, 1, 'IMAGE', $4, 'PENDING', true, '{}'::jsonb, $5)`,
        [randomUUID(), slotId, attemptId, assetId, now],
      ),
      (err: unknown) => typeof err === 'object' && err !== null && (err as { code?: string }).code === '23514',
    );

    await database.pool.query(
      `insert into design_asset_versions (id, slot_id, attempt_id, version, output_kind, artifact_asset_id, review_state, export_eligible, provenance_json, created_at)
       values ($1, $2, $3, 1, 'IMAGE', $4, 'APPROVED', true, '{}'::jsonb, $5)`,
      [randomUUID(), slotId, attemptId, assetId, now],
    );

    await database.pool.query(
      `update design_jobs
       set state = 'CANCELLED', stage = null, completed_at = $2, updated_at = $2
       where campaign_id = $1 and state in ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`,
      [campaignId, now],
    );
  });

  it('DG-B01a: unauthenticated Design endpoints return 401 UNAUTHORIZED without touching DB', async () => {
    const projectId = randomUUID();
    const campaignId = randomUUID();
    const jobId = randomUUID();
    const artifactId = randomUUID();

    for (const req of [
      { method: 'PUT' as const, url: `/api/v1/projects/${projectId}/design-campaign`, payload: {} },
      { method: 'GET' as const, url: `/api/v1/projects/${projectId}/design-campaign` },
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${campaignId}/analyses`,
        headers: { 'idempotency-key': 'k-unauth' },
        payload: { expectedRevision: 1 },
      },
      { method: 'GET' as const, url: `/api/v1/design-jobs/${jobId}` },
      { method: 'GET' as const, url: `/api/v1/design-artifacts/${artifactId}/content` },
    ]) {
      const response = await designApp.inject(req);
      assert.equal(response.statusCode, 401, response.body);
      assert.equal(response.json().code, 'UNAUTHORIZED');
      assert.deepEqual(response.json().details, {});
    }
  });

  it('DG-B01b: owner ensures singleton campaign (201 -> 200), attaches owned media (revision 2), and reads draft state', async () => {
    const emptyProject = await upstream.service.createProject(owner, randomUUID(), {
      name: 'No Product Yet',
    });
    const missingProductEnsure = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${emptyProject.id}/design-campaign`,
      headers: auth,
      payload: {},
    });
    assert.equal(missingProductEnsure.statusCode, 404, missingProductEnsure.body);
    assert.equal(missingProductEnsure.json().code, 'NOT_FOUND');

    const fixture = await createOwnedProductFixture();
    const ensured = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
      payload: {},
    });
    assert.equal(ensured.statusCode, 201, ensured.body);
    assert.equal(ensured.headers['cache-control'], 'private, no-store');
    const campaign = ensured.json<DesignCampaignView>();
    assert.equal(campaign.draft.projectId, fixture.projectId);
    assert.equal(campaign.draft.productId, fixture.productId);
    assert.equal(campaign.draft.revision, 1);
    assert.equal(campaign.draft.state, 'DRAFT');
    assert.deepEqual(campaign.draft.referenceIds, []);
    assert.equal(campaign.draft.primaryMediaId, null);
    assert.equal(campaign.draft.profile, null);
    assert.deepEqual(campaign.draft.settings, {
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      includeContent: true,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    });
    assert.equal(campaign.analysis, null);
    assert.equal(campaign.analysisJobId, null);
    assert.deepEqual(campaign.activeJobIds, []);
    assert.equal(campaign.generation, null);
    assert.equal(campaign.references.length, 1);
    assert.equal(campaign.eligibility.assignments.length, 5);
    assert.ok(campaign.eligibility.assignments.every((item) => item.status === 'INELIGIBLE'));

    const replayed = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
      payload: {},
    });
    assert.equal(replayed.statusCode, 200, replayed.body);
    assert.equal(replayed.json<DesignCampaignView>().draft.id, campaign.draft.id);
    assert.equal(replayed.json<DesignCampaignView>().draft.revision, 1);

    const patched = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaign.draft.id}`,
      headers: auth,
      payload: {
        expectedRevision: 1,
        referenceIds: [fixture.mediaId],
        primaryMediaId: fixture.mediaId,
      },
    });
    assert.equal(patched.statusCode, 200, patched.body);
    assert.equal(patched.json().revision, 2);
    assert.equal(patched.json().state, 'DRAFT');
    assert.deepEqual(patched.json().referenceIds, [fixture.mediaId]);
    assert.equal(patched.json().primaryMediaId, fixture.mediaId);

    const readRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(readRes.statusCode, 200, readRes.body);
    const readCampaign = readRes.json<DesignCampaignView>();
    assert.equal(readCampaign.draft.id, campaign.draft.id);
    assert.equal(readCampaign.draft.revision, 2);
    assert.deepEqual(readCampaign.draft.referenceIds, [fixture.mediaId]);
    assert.equal(readCampaign.references[0]?.id, fixture.mediaId);
  });

  it('DG-B01c: cross-owner and nested foreign resource access returns 404 NOT_FOUND with zero DB mutation', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
    });
    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-owner-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    const jobId = genRes.json().jobId as string;

    const foreignFixture = await createOwnedProductFixture(stranger);
    const foreignEnsure = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${foreignFixture.projectId}/design-campaign`,
      headers: otherAuth,
      payload: {},
    });
    assert.equal(foreignEnsure.statusCode, 201, foreignEnsure.body);

    const beforeRow = await database.pool.query<{ revision: number; state: string }>(
      'select revision, state from design_campaigns where id = $1',
      [setup.campaignId],
    );
    const beforeJob = await database.pool.query<{ state: string; revision: number }>(
      'select state, revision from design_jobs where id = $1',
      [jobId],
    );

    const deniedRequests = [
      { method: 'PUT' as const, url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`, payload: {} },
      { method: 'GET' as const, url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign` },
      {
        method: 'PATCH' as const,
        url: `/api/v1/design-campaigns/${setup.campaignId}`,
        payload: { expectedRevision: setup.campaign.draft.revision, title: 'Hijacked' },
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${setup.campaignId}/analyses`,
        headers: { 'idempotency-key': `an-other-${randomUUID()}` },
        payload: { expectedRevision: setup.campaign.draft.revision },
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
        headers: { 'idempotency-key': `cf-other-${randomUUID()}` },
        payload: {
          expectedRevision: setup.campaign.draft.revision,
          analysisId: setup.analysis.id,
          decisions: buildAllAcceptDecisions(setup.analysis),
        },
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
        headers: { 'idempotency-key': `gen-other-${randomUUID()}` },
        payload: {
          expectedRevision: setup.campaign.draft.revision,
          eligibilityDigest: setup.campaign.eligibility.digest,
          acceptedFallbackRoles: [],
        },
      },
      { method: 'GET' as const, url: `/api/v1/design-jobs/${jobId}` },
      {
        method: 'POST' as const,
        url: `/api/v1/design-jobs/${jobId}/retry`,
        headers: { 'idempotency-key': `rt-other-${randomUUID()}` },
        payload: {},
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-jobs/${jobId}/cancel`,
        headers: { 'idempotency-key': `cn-other-${randomUUID()}` },
        payload: {},
      },
    ];

    for (const req of deniedRequests) {
      const response = await designApp.inject({
        ...req,
        headers: { ...otherAuth, ...(req.headers ?? {}) },
      });
      assert.equal(response.statusCode, 404, `${req.method} ${req.url}: ${response.body}`);
      assert.equal(response.json().code, 'NOT_FOUND');
    }

    // Mismatched nested generationId and foreign mediaId
    const foreignGenRead = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${foreignFixture.projectId}/design-campaign?generationId=${genRes.json().generationId}`,
      headers: otherAuth,
    });
    assert.equal(foreignGenRead.statusCode, 404, foreignGenRead.body);
    assert.equal(foreignGenRead.json().code, 'NOT_FOUND');

    const foreignMediaPatch = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        referenceIds: [foreignFixture.mediaId],
        primaryMediaId: foreignFixture.mediaId,
      },
    });
    assert.equal(foreignMediaPatch.statusCode, 404, foreignMediaPatch.body);
    assert.equal(foreignMediaPatch.json().code, 'NOT_FOUND');

    const afterRow = await database.pool.query<{ revision: number; state: string }>(
      'select revision, state from design_campaigns where id = $1',
      [setup.campaignId],
    );
    const afterJob = await database.pool.query<{ state: string; revision: number }>(
      'select state, revision from design_jobs where id = $1',
      [jobId],
    );
    assert.deepEqual(afterRow.rows, beforeRow.rows);
    assert.deepEqual(afterJob.rows, beforeJob.rows);
  });

  it('DG-B02a: analysis completes, omits privateReferences, and confirm atomically supersedes prior approved Profile + writes Visual Profile', async () => {
    const fixture = await createOwnedProductFixture();
    // Seed prior approved ProductProfile v1 so confirmDesignProduct must supersede it atomically
    const priorProfileId = randomUUID();
    const priorAt = new Date('2026-12-01T00:00:00Z');
    await database.pool.query(
      `insert into product_profile_versions
       (id, product_id, version_no, status, name, brand, category, description, benefits, usps, ingredients, claims, missing_fields, source_trace, confirmed_by, confirmed_at, created_at)
       values ($1, $2, 1, 'approved', 'Brightening Serum', 'Lumina', 'Skincare', 'Prior profile', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, $3, $4, $4)`,
      [priorProfileId, fixture.productId, owner, priorAt],
    );

    const ensured = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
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
        referenceIds: [fixture.mediaId],
        primaryMediaId: fixture.mediaId,
      },
    });
    assert.equal(patched.statusCode, 200, patched.body);

    const analyzeRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': `analyze-${randomUUID()}` },
      payload: { expectedRevision: 2 },
    });
    assert.equal(analyzeRes.statusCode, 202, analyzeRes.body);
    const accepted = analyzeRes.json<{ jobId: string; statusUrl: string; generationId: string | null }>();
    assert.equal(analyzeRes.headers.location, accepted.statusUrl);
    assert.equal(accepted.generationId, null);

    const queuedJobRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${accepted.jobId}`,
      headers: auth,
    });
    assert.equal(queuedJobRes.statusCode, 200, queuedJobRes.body);
    const queuedJob = queuedJobRes.json<DesignJobView>();
    assert.equal(queuedJob.state, 'QUEUED');
    assert.equal(queuedJob.stage, null);
    assert.equal(Object.hasOwn(queuedJob, 'error'), false);

    assert.equal(await candidate.orchestrator.processNext(), true);

    const doneJobRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${accepted.jobId}`,
      headers: auth,
    });
    assert.equal(doneJobRes.statusCode, 200, doneJobRes.body);
    const doneJob = doneJobRes.json<DesignJobView>();
    assert.equal(doneJob.state, 'SUCCEEDED');
    assert.equal(doneJob.stage, null);
    assert.ok(doneJob.analysisId);
    assert.equal(Object.hasOwn(doneJob, 'error'), false);

    const readRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(readRes.statusCode, 200, readRes.body);
    const readCampaign = readRes.json<DesignCampaignView>();
    assert.ok(readCampaign.analysis);
    assert.equal(readCampaign.analysis.id, doneJob.analysisId);
    assert.equal(readCampaign.analysis.sourceDraftRevision, 2);
    assert.ok(readCampaign.analysis.facts.length > 0);
    assert.equal(Object.hasOwn(readCampaign.analysis, 'privateReferences'), false);
    assert.equal(readCampaign.analysisJobId, null);

    let correctedOne = false;
    let rejectedOne = false;
    const decisions: DesignFactDecision[] = readCampaign.analysis.facts.map((fact) => {
      if (!correctedOne && (EDITABLE_CORRECTION_FIELDS as readonly string[]).includes(fact.field)) {
        correctedOne = true;
        return { factId: fact.factId, action: 'CORRECT', value: 'chai thủy tinh màu hổ phách 30ml' };
      }
      if (!rejectedOne && fact.origin === 'INFERRED') {
        rejectedOne = true;
        return { factId: fact.factId, action: 'REJECT' };
      }
      return { factId: fact.factId, action: 'ACCEPT' };
    });

    const confirmRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `confirm-${randomUUID()}` },
      payload: {
        expectedRevision: 2,
        analysisId: readCampaign.analysis.id,
        decisions,
      },
    });
    assert.equal(confirmRes.statusCode, 200, confirmRes.body);
    const confirmed = confirmRes.json<{
      profile: { id: string; version: number; visualProfileId: string; confirmedAt: string };
      draftRevision: number;
    }>();
    assert.equal(confirmed.profile.version, 2);
    assert.equal(confirmed.draftRevision, 3);

    const readyRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(readyRes.statusCode, 200, readyRes.body);
    const readyCampaign = readyRes.json<DesignCampaignView>();
    assert.equal(readyCampaign.draft.state, 'READY');
    assert.equal(readyCampaign.draft.revision, 3);
    assert.equal(readyCampaign.draft.profile?.id, confirmed.profile.id);
    assert.equal(readyCampaign.draft.profile?.visualProfileId, confirmed.profile.visualProfileId);

    const profilesInDb = await database.pool.query<{ id: string; version_no: number; status: string }>(
      'select id, version_no, status from product_profile_versions where product_id = $1 order by version_no asc',
      [fixture.productId],
    );
    assert.equal(profilesInDb.rows.length, 2);
    assert.equal(profilesInDb.rows[0]?.status, 'superseded');
    assert.equal(profilesInDb.rows[1]?.id, confirmed.profile.id);
    assert.equal(profilesInDb.rows[1]?.status, 'approved');

    const visualProfilesInDb = await database.pool.query<{ id: string; product_profile_version_id: string }>(
      'select id, product_profile_version_id from design_visual_profiles where id = $1',
      [confirmed.profile.visualProfileId],
    );
    assert.equal(visualProfilesInDb.rows.length, 1);
    assert.equal(visualProfilesInDb.rows[0]?.product_profile_version_id, confirmed.profile.id);

    const pinnedInDb = await database.pool.query<{ size_bytes: number; width: number; height: number }>(
      `select size_bytes, width, height from design_pinned_references
       where scope_kind = 'ANALYSIS' and scope_id = $1`,
      [accepted.jobId],
    );
    assert.equal(pinnedInDb.rows.length, 1);
    assert.ok((pinnedInDb.rows[0]?.size_bytes ?? 0) <= 2_097_152);
    assert.ok((pinnedInDb.rows[0]?.width ?? 0) <= 1536);
  });

  it('DG-B02b: title/theme edits preserve confirmation & analysis; revision conflict, invalid decisions, ref changes, and external Product edits are guarded', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
    });

    // Editing title and settings.themeId MUST preserve READY confirmation & valid analysis
    const editTitleSettings = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: 3,
        title: 'Chiến dịch mùa hè',
        settings: { ...setup.campaign.draft.settings, themeId: 'clinical-science' },
      },
    });
    assert.equal(editTitleSettings.statusCode, 200, editTitleSettings.body);
    assert.equal(editTitleSettings.json().revision, 4);
    assert.equal(editTitleSettings.json().state, 'READY');
    assert.ok(editTitleSettings.json().profile);

    const afterThemeEdit = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(afterThemeEdit.statusCode, 200, afterThemeEdit.body);
    const themeEditedCampaign = afterThemeEdit.json<DesignCampaignView>();
    assert.equal(themeEditedCampaign.draft.state, 'READY');
    assert.equal(themeEditedCampaign.eligibility.assignments[0]?.status, 'ELIGIBLE');

    // Wrong expectedRevision -> 409 DESIGN_REVISION_CONFLICT
    const wrongRevConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `rev-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 99,
        analysisId: setup.analysis.id,
        decisions: buildAllAcceptDecisions(setup.analysis),
      },
    });
    assert.equal(wrongRevConfirm.statusCode, 409, wrongRevConfirm.body);
    assert.equal(wrongRevConfirm.json().code, 'DESIGN_REVISION_CONFLICT');

    // Incomplete decisions (missing 1 factId) -> 422 DESIGN_CONFIRMATION_INCOMPLETE
    const incompleteConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `inc-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 4,
        analysisId: setup.analysis.id,
        decisions: buildAllAcceptDecisions(setup.analysis).slice(0, -1),
      },
    });
    assert.equal(incompleteConfirm.statusCode, 422, incompleteConfirm.body);
    assert.equal(incompleteConfirm.json().code, 'DESIGN_CONFIRMATION_INCOMPLETE');

    // Duplicate decision -> 422 DESIGN_CONFIRMATION_INCOMPLETE
    const firstFact = setup.analysis.facts[0]!;
    const duplicateConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `dup-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 4,
        analysisId: setup.analysis.id,
        decisions: [
          { factId: firstFact.factId, action: 'ACCEPT' },
          { factId: firstFact.factId, action: 'ACCEPT' },
        ],
      },
    });
    assert.equal(duplicateConfirm.statusCode, 422, duplicateConfirm.body);
    assert.equal(duplicateConfirm.json().code, 'DESIGN_CONFIRMATION_INCOMPLETE');

    // Unknown factId -> 422 DESIGN_FACT_NOT_PERMITTED
    const unknownFactConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `unk-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 4,
        analysisId: setup.analysis.id,
        decisions: [
          ...buildAllAcceptDecisions(setup.analysis),
          { factId: 'fact_unknown_999', action: 'ACCEPT' },
        ],
      },
    });
    assert.equal(unknownFactConfirm.statusCode, 422, unknownFactConfirm.body);
    assert.equal(unknownFactConfirm.json().code, 'DESIGN_FACT_NOT_PERMITTED');

    // Disallowed medical claim on CORRECT -> 422 DESIGN_FACT_NOT_PERMITTED
    const editableFact = setup.analysis.facts.find((fact) =>
      (EDITABLE_CORRECTION_FIELDS as readonly string[]).includes(fact.field),
    )!;
    const medicalConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `med-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 4,
        analysisId: setup.analysis.id,
        decisions: setup.analysis.facts.map((fact) =>
          fact.factId === editableFact.factId
            ? { factId: fact.factId, action: 'CORRECT', value: 'Chữa khỏi mụn dứt điểm 100%' }
            : { factId: fact.factId, action: 'ACCEPT' },
        ),
      },
    });
    assert.equal(medicalConfirm.statusCode, 422, medicalConfirm.body);
    assert.equal(medicalConfirm.json().code, 'DESIGN_FACT_NOT_PERMITTED');

    // Changing referenceIds resets READY -> DRAFT and makes prior analysis STALE
    const extraMediaId = await uploadExtraMedia(setup.fixture.projectId);
    const changeRefs = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: 4,
        referenceIds: [setup.fixture.mediaId, extraMediaId],
        primaryMediaId: setup.fixture.mediaId,
      },
    });
    assert.equal(changeRefs.statusCode, 200, changeRefs.body);
    assert.equal(changeRefs.json().revision, 5);
    assert.equal(changeRefs.json().state, 'DRAFT');
    assert.equal(changeRefs.json().profile, null);

    const staleConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': `stale-cf-${randomUUID()}` },
      payload: {
        expectedRevision: 5,
        analysisId: setup.analysis.id,
        decisions: buildAllAcceptDecisions(setup.analysis),
      },
    });
    assert.equal(staleConfirm.statusCode, 409, staleConfirm.body);
    assert.equal(staleConfirm.json().code, 'DESIGN_ANALYSIS_STALE');

    // External Product edit after confirmation -> generate returns 409 DESIGN_ANALYSIS_STALE
    const setup2 = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
    });
    await upstream.service.putProduct(owner, setup2.fixture.projectId, {
      name: 'Brightening Serum',
      brand: 'Lumina',
      category: 'Skincare',
      description: 'Updated external product description causing identity digest change.',
      benefits: ['Hỗ trợ dưỡng ẩm'],
      ingredients: ['Niacinamide 5%'],
      claims: [],
    });
    const staleGen = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup2.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `stale-gen-${randomUUID()}` },
      payload: {
        expectedRevision: setup2.campaign.draft.revision,
        eligibilityDigest: setup2.campaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(staleGen.statusCode, 409, staleGen.body);
    assert.equal(staleGen.json().code, 'DESIGN_ANALYSIS_STALE');
  });

  it('DG-B03a: generate enforces role prerequisites, fallback acknowledgment, eligibility digest, and publishes PENDING candidates', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero', 'packaging', 'texture'],
    });

    // Missing texture ref -> 422 DESIGN_REFERENCE_REQUIRED
    const missingTexture = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `tex-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(missingTexture.statusCode, 422, missingTexture.body);
    assert.equal(missingTexture.json().code, 'DESIGN_REFERENCE_REQUIRED');

    // Switch roles to ['hero', 'packaging'] -> packaging falls back to alternate-hero (MISSING_PACKAGING)
    const patchRoles = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        settings: { ...setup.campaign.draft.settings, requestedRoles: ['hero', 'packaging'] },
      },
    });
    assert.equal(patchRoles.statusCode, 200, patchRoles.body);

    const campaignRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(campaignRes.statusCode, 200, campaignRes.body);
    const updatedCampaign = campaignRes.json<DesignCampaignView>();
    assert.deepEqual(updatedCampaign.eligibility.assignments, [
      { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
      {
        requestedRole: 'packaging',
        effectiveRole: 'alternate-hero',
        status: 'FALLBACK',
        reason: 'MISSING_PACKAGING',
      },
    ]);

    // Stale eligibilityDigest -> 409 DESIGN_ELIGIBILITY_CHANGED
    const staleElig = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `elig-${randomUUID()}` },
      payload: {
        expectedRevision: updatedCampaign.draft.revision,
        eligibilityDigest: 'd'.repeat(64),
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(staleElig.statusCode, 409, staleElig.body);
    assert.equal(staleElig.json().code, 'DESIGN_ELIGIBILITY_CHANGED');

    // Unacknowledged fallback -> 422 DESIGN_FALLBACK_NOT_ACKNOWLEDGED
    const unacked = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `unack-${randomUUID()}` },
      payload: {
        expectedRevision: updatedCampaign.draft.revision,
        eligibilityDigest: updatedCampaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(unacked.statusCode, 422, unacked.body);
    assert.equal(unacked.json().code, 'DESIGN_FALLBACK_NOT_ACKNOWLEDGED');

    // Valid generate -> 202 + Location + generationId
    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-ok-${randomUUID()}` },
      payload: {
        expectedRevision: updatedCampaign.draft.revision,
        eligibilityDigest: updatedCampaign.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    const accepted = genRes.json<{ jobId: string; generationId: string | null; statusUrl: string }>();
    assert.ok(accepted.generationId);
    assert.equal(genRes.headers.location, accepted.statusUrl);

    assert.equal(await candidate.orchestrator.processNext(), true);

    const jobRes = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${accepted.jobId}`,
      headers: auth,
    });
    assert.equal(jobRes.statusCode, 200, jobRes.body);
    const job = jobRes.json<DesignJobView>();
    assert.equal(job.state, 'SUCCEEDED');
    assert.equal(job.stage, null);
    assert.equal(job.outcome, 'REVIEW_REQUIRED');
    assert.equal(job.contentStatus, 'READY');
    assert.deepEqual(job.progress, {
      total: 2,
      ready: 0,
      reviewRequired: 2,
      failed: 0,
      cancelled: 0,
      pending: 0,
    });
    assert.equal(Object.hasOwn(job, 'error'), false);

    const afterGen = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
      headers: auth,
    });
    assert.equal(afterGen.statusCode, 200, afterGen.body);
    const delivered = afterGen.json<DesignCampaignView>().generation;
    assert.ok(delivered);
    assert.equal(delivered.id, accepted.generationId);
    assert.equal(delivered.outcome, 'REVIEW_REQUIRED');
    assert.equal(delivered.contentStatus, 'READY');
    assert.equal(delivered.content?.source, 'MODEL');
    assert.equal(delivered.content?.locale, 'vi-VN');
    assert.equal(delivered.assets.length, 2);
    assert.equal(delivered.assets[1]?.requestedRole, 'packaging');
    assert.equal(delivered.assets[1]?.effectiveRole, 'alternate-hero');
    for (const slot of delivered.assets) {
      assert.equal(slot.jobState, 'REVIEW_REQUIRED');
      assert.equal(slot.current, null);
      assert.ok(slot.candidate);
      assert.equal(slot.candidate.reviewState, 'PENDING');
      assert.equal(slot.candidate.exportEligible, false);
    }

    const dbVersions = await database.pool.query<{ review_state: string; export_eligible: boolean }>(
      `select dav.review_state, dav.export_eligible
       from design_asset_versions dav
       join design_asset_slots das on das.id = dav.slot_id
       where das.generation_id = $1`,
      [accepted.generationId],
    );
    assert.equal(dbVersions.rows.length, 2);
    for (const row of dbVersions.rows) {
      assert.equal(row.review_state, 'PENDING');
      assert.equal(row.export_eligible, false);
    }
  });

  it('DG-B03b: missing key returns 400; same-key replay succeeds even after draft revision advances; changed payload returns 409 IDEMPOTENCY_CONFLICT', async () => {
    const fixture = await createOwnedProductFixture();
    const ensured = await designApp.inject({
      method: 'PUT',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
      payload: {},
    });
    assert.equal(ensured.statusCode, 201, ensured.body);
    const campaignId = ensured.json<DesignCampaignView>().draft.id;

    // Missing/bad Idempotency-Key -> 400 IDEMPOTENCY_KEY_REQUIRED
    for (const req of [
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${campaignId}/analyses`,
        payload: { expectedRevision: 1 },
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-campaigns/${campaignId}/analyses`,
        headers: { 'idempotency-key': 'bad key with spaces!' },
        payload: { expectedRevision: 1 },
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-jobs/${randomUUID()}/retry`,
        payload: {},
      },
      {
        method: 'POST' as const,
        url: `/api/v1/design-jobs/${randomUUID()}/cancel`,
        payload: {},
      },
    ]) {
      const res = await designApp.inject({
        ...req,
        headers: { ...auth, ...(req.headers ?? {}) },
      });
      assert.equal(res.statusCode, 400, res.body);
      assert.equal(res.json().code, 'IDEMPOTENCY_KEY_REQUIRED');
    }

    const patchRefs = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: 1,
        referenceIds: [fixture.mediaId],
        primaryMediaId: fixture.mediaId,
      },
    });
    assert.equal(patchRefs.statusCode, 200, patchRefs.body);

    // 1. Analyze replay after revision bump + changed payload conflict
    const keyAnalyze = `replay-an-${randomUUID()}`;
    const firstAnalyze = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': keyAnalyze },
      payload: { expectedRevision: 2 },
    });
    assert.equal(firstAnalyze.statusCode, 202, firstAnalyze.body);
    assert.equal(await candidate.orchestrator.processNext(), true);

    const bumpRev3 = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: auth,
      payload: { expectedRevision: 2, title: 'Updated Title Rev 3' },
    });
    assert.equal(bumpRev3.statusCode, 200, bumpRev3.body);

    const replayAnalyze = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': keyAnalyze },
      payload: { expectedRevision: 2 },
    });
    assert.equal(replayAnalyze.statusCode, 202, replayAnalyze.body);
    assert.deepEqual(replayAnalyze.json(), firstAnalyze.json());

    const conflictAnalyze = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: { ...auth, 'idempotency-key': keyAnalyze },
      payload: { expectedRevision: 3 },
    });
    assert.equal(conflictAnalyze.statusCode, 409, conflictAnalyze.body);
    assert.equal(conflictAnalyze.json().code, 'IDEMPOTENCY_CONFLICT');

    // 2. Confirm replay after revision bump + conflict
    const readAnalyzed = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
    });
    const analyzedView = readAnalyzed.json<DesignCampaignView>();
    assert.ok(analyzedView.analysis);
    const confirmPayload = {
      expectedRevision: 3,
      analysisId: analyzedView.analysis.id,
      decisions: buildAllAcceptDecisions(analyzedView.analysis),
    };
    const keyConfirm = `replay-cf-${randomUUID()}`;
    const firstConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': keyConfirm },
      payload: confirmPayload,
    });
    assert.equal(firstConfirm.statusCode, 200, firstConfirm.body);

    const bumpRev5 = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: 4,
        title: 'Updated Title Rev 5',
        settings: { ...analyzedView.draft.settings, requestedRoles: ['hero'] },
      },
    });
    assert.equal(bumpRev5.statusCode, 200, bumpRev5.body);

    const replayConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': keyConfirm },
      payload: confirmPayload,
    });
    assert.equal(replayConfirm.statusCode, 200, replayConfirm.body);
    assert.deepEqual(replayConfirm.json(), firstConfirm.json());

    const conflictConfirm = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: { ...auth, 'idempotency-key': keyConfirm },
      payload: { ...confirmPayload, expectedRevision: 5 },
    });
    assert.equal(conflictConfirm.statusCode, 409, conflictConfirm.body);
    assert.equal(conflictConfirm.json().code, 'IDEMPOTENCY_CONFLICT');

    // 3. Generate replay after revision bump + conflict
    const readyRead = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${fixture.projectId}/design-campaign`,
      headers: auth,
    });
    const readyView = readyRead.json<DesignCampaignView>();
    const generatePayload = {
      expectedRevision: 5,
      eligibilityDigest: readyView.eligibility.digest,
      acceptedFallbackRoles: [],
    };
    const keyGenerate = `replay-gen-${randomUUID()}`;
    const firstGenerate = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': keyGenerate },
      payload: generatePayload,
    });
    assert.equal(firstGenerate.statusCode, 202, firstGenerate.body);

    const bumpRev6 = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: auth,
      payload: { expectedRevision: 5, title: 'Updated Title Rev 6' },
    });
    assert.equal(bumpRev6.statusCode, 200, bumpRev6.body);

    const replayGenerate = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': keyGenerate },
      payload: generatePayload,
    });
    assert.equal(replayGenerate.statusCode, 202, replayGenerate.body);
    assert.deepEqual(replayGenerate.json(), firstGenerate.json());

    const conflictGenerate = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': keyGenerate },
      payload: { ...generatePayload, expectedRevision: 6 },
    });
    assert.equal(conflictGenerate.statusCode, 409, conflictGenerate.body);
    assert.equal(conflictGenerate.json().code, 'IDEMPOTENCY_CONFLICT');

    const jobsCount = await database.pool.query<{ count: string }>(
      `select count(*)::text as count from design_jobs where campaign_id = $1 and operation = 'CAMPAIGN'`,
      [campaignId],
    );
    assert.equal(Number(jobsCount.rows[0]?.count), 1);

    // Clean up queued job so orchestrator queue stays empty for subsequent tests
    assert.equal(await candidate.orchestrator.processNext(), true);
  });

  it('DG-B04: readDesignCampaign recovers selected generationId without leaking later draft edits and returns 404 on unknown generationId', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero', 'packaging'],
    });

    const editOriginalTitle = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: { expectedRevision: setup.campaign.draft.revision, title: 'Frozen Snapshot V1' },
    });
    assert.equal(editOriginalTitle.statusCode, 200, editOriginalTitle.body);

    const readV1 = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();

    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-b04-${randomUUID()}` },
      payload: {
        expectedRevision: readV1.draft.revision,
        eligibilityDigest: readV1.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    const generationId = genRes.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const extraMedia = await uploadExtraMedia(setup.fixture.projectId);
    const mutateDraft = await designApp.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${setup.campaignId}`,
      headers: auth,
      payload: {
        expectedRevision: readV1.draft.revision,
        title: 'Mutated Draft After Generation',
        referenceIds: [setup.fixture.mediaId, extraMedia],
        primaryMediaId: setup.fixture.mediaId,
        settings: {
          ...readV1.draft.settings,
          themeId: 'clinical-science',
          requestedRoles: ['hero'],
        },
      },
    });
    assert.equal(mutateDraft.statusCode, 200, mutateDraft.body);

    const readSelected = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign?generationId=${generationId}`,
      headers: auth,
    });
    assert.equal(readSelected.statusCode, 200, readSelected.body);
    const selectedView = readSelected.json<DesignCampaignView>();
    assert.equal(selectedView.draft.title, 'Mutated Draft After Generation');
    assert.equal(selectedView.draft.settings.themeId, 'clinical-science');
    assert.equal(selectedView.draft.state, 'DRAFT');

    assert.ok(selectedView.generation);
    assert.equal(selectedView.generation.id, generationId);
    assert.equal(selectedView.generation.title, 'Frozen Snapshot V1');
    assert.equal(selectedView.generation.settings.themeId, 'botanical-editorial');
    assert.deepEqual(selectedView.generation.settings.requestedRoles, ['hero', 'packaging']);
    assert.equal(selectedView.generation.assets.length, 2);

    const unknownGen = await designApp.inject({
      method: 'GET',
      url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign?generationId=${randomUUID()}`,
      headers: auth,
    });
    assert.equal(unknownGen.statusCode, 404, unknownGen.body);
    assert.equal(unknownGen.json().code, 'NOT_FOUND');
  });

  it('DG-B05: parallel generate allows only one active job; cancel on QUEUED/RUNNING fences late bytes without publishing', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
    });

    // 1. Concurrent generate race with two distinct Idempotency-Keys
    const [raceA, raceB] = await Promise.all([
      designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
        headers: { ...auth, 'idempotency-key': `race-a-${randomUUID()}` },
        payload: {
          expectedRevision: setup.campaign.draft.revision,
          eligibilityDigest: setup.campaign.eligibility.digest,
          acceptedFallbackRoles: [],
        },
      }),
      designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
        headers: { ...auth, 'idempotency-key': `race-b-${randomUUID()}` },
        payload: {
          expectedRevision: setup.campaign.draft.revision,
          eligibilityDigest: setup.campaign.eligibility.digest,
          acceptedFallbackRoles: [],
        },
      }),
    ]);
    const sorted = [raceA, raceB].sort((left, right) => left.statusCode - right.statusCode);
    assert.equal(sorted[0]?.statusCode, 202, sorted[0]?.body);
    assert.equal(sorted[1]?.statusCode, 409, sorted[1]?.body);
    assert.equal(sorted[1]?.json().code, 'DESIGN_JOB_ACTIVE');

    const queuedJobId = sorted[0]!.json().jobId as string;
    const activeCount = await database.pool.query<{ count: string }>(
      `select count(*)::text as count from design_jobs
       where campaign_id = $1 and operation = 'CAMPAIGN' and state in ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`,
      [setup.campaignId],
    );
    assert.equal(Number(activeCount.rows[0]?.count), 1);

    // 2. Cancel QUEUED -> 202 CANCELLED, replay -> 200
    const cancelQueued = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-jobs/${queuedJobId}/cancel`,
      headers: { ...auth, 'idempotency-key': `cn-q-${randomUUID()}` },
      payload: {},
    });
    assert.equal(cancelQueued.statusCode, 202, cancelQueued.body);

    const cancelledJobView = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-jobs/${queuedJobId}`,
        headers: auth,
      })
    ).json<DesignJobView>();
    assert.equal(cancelledJobView.state, 'CANCELLED');
    assert.equal(cancelledJobView.stage, null);
    assert.equal(cancelledJobView.outcome, 'CANCELLED');
    assert.equal(cancelledJobView.contentStatus, 'CANCELLED');
    assert.ok(cancelledJobView.assets?.every((slot) => slot.state === 'CANCELLED'));

    const cancelReplay = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-jobs/${queuedJobId}/cancel`,
      headers: { ...auth, 'idempotency-key': `cn-replay-${randomUUID()}` },
      payload: {},
    });
    assert.equal(cancelReplay.statusCode, 200, cancelReplay.body);
    assert.equal(cancelReplay.json().jobId, queuedJobId);

    // 3. Cancel SUCCEEDED -> 409 DESIGN_JOB_NOT_CANCELLABLE
    const genDoneRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-done-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genDoneRes.statusCode, 202, genDoneRes.body);
    const doneJobId = genDoneRes.json().jobId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const cancelSucceeded = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-jobs/${doneJobId}/cancel`,
      headers: { ...auth, 'idempotency-key': `cn-done-${randomUUID()}` },
      payload: {},
    });
    assert.equal(cancelSucceeded.statusCode, 409, cancelSucceeded.body);
    assert.equal(cancelSucceeded.json().code, 'DESIGN_JOB_NOT_CANCELLABLE');

    // 4. Cancel while RUNNING using deterministic barrier -> late bytes fenced & NEVER published
    const outputBarrierEntered = deferred<void>();
    const releaseOutputBarrier = deferred<void>();
    const wrapWorker = (inner: DesignWorkerPort): DesignWorkerPort => ({
      getHealth: () => inner.getHealth(),
      getCapabilities: () => inner.getCapabilities(),
      stageReference: (input) => inner.stageReference(input),
      submitJob: (input) => inner.submitJob(input),
      readJob: (input) => inner.readJob(input),
      cancelJob: (input) => inner.cancelJob(input),
      async readOutput(input) {
        outputBarrierEntered.resolve();
        await releaseOutputBarrier.promise;
        return inner.readOutput(input);
      },
    });

    await withIsolatedCandidate({ wrapWorker }, async ({ app, candidate: iso }) => {
      const isoSetup = await setupConfirmedCampaign(app, iso.orchestrator, {
        requestedRoles: ['hero'],
      });
      const runningGenRes = await app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${isoSetup.campaignId}/generate`,
        headers: { ...auth, 'idempotency-key': `gen-run-${randomUUID()}` },
        payload: {
          expectedRevision: isoSetup.campaign.draft.revision,
          eligibilityDigest: isoSetup.campaign.eligibility.digest,
          acceptedFallbackRoles: [],
        },
      });
      assert.equal(runningGenRes.statusCode, 202, runningGenRes.body);
      const runningJobId = runningGenRes.json().jobId as string;
      const runningGenId = runningGenRes.json().generationId as string;

      const processPromise = iso.orchestrator.processNext();
      await outputBarrierEntered.promise;

      const midJob = (
        await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${runningJobId}`, headers: auth })
      ).json<DesignJobView>();
      assert.equal(midJob.state, 'RUNNING');

      const cancelRunning = await app.inject({
        method: 'POST',
        url: `/api/v1/design-jobs/${runningJobId}/cancel`,
        headers: { ...auth, 'idempotency-key': `cn-run-${randomUUID()}` },
        payload: {},
      });
      assert.equal(cancelRunning.statusCode, 202, cancelRunning.body);

      const pendingCancel = (
        await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${runningJobId}`, headers: auth })
      ).json<DesignJobView>();
      assert.equal(pendingCancel.state, 'CANCEL_PENDING');

      releaseOutputBarrier.resolve();
      assert.equal(await processPromise, true);

      const finalJob = (
        await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${runningJobId}`, headers: auth })
      ).json<DesignJobView>();
      assert.equal(finalJob.state, 'CANCELLED');
      assert.equal(finalJob.stage, null);
      assert.equal(finalJob.outcome, 'CANCELLED');

      const versionsCount = await database.pool.query<{ count: string }>(
        `select count(*)::text as count
         from design_asset_versions dav
         join design_asset_slots das on das.id = dav.slot_id
         where das.generation_id = $1`,
        [runningGenId],
      );
      assert.equal(Number(versionsCount.rows[0]?.count), 0);
    });
  });

  it('DG-B06-retry: retry reuses PLANNING checkpoint without re-calling planCampaign, blocks blind retry on OUTCOME_UNKNOWN, and rejects terminal retry', async () => {
    // 1. Checkpoint reuse on transient worker failure
    let planCampaignCalls = 0;
    let shouldFailSlot = true;
    await withIsolatedCandidate(
      {
        wrapAi: (inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort => ({
          understandProduct: (input, attachments) => inner.understandProduct(input, attachments),
          async planCampaign(input) {
            planCampaignCalls += 1;
            return inner.planCampaign(input);
          },
          writeMarketingContent: (input) => inner.writeMarketingContent(input),
          assessQuality: (input, attachments) => inner.assessQuality(input, attachments),
          compileImagePrompt: (input) => inner.compileImagePrompt(input),
        }),
        wrapWorker: (inner: DesignWorkerPort): DesignWorkerPort => ({
          getHealth: () => inner.getHealth(),
          getCapabilities: () => inner.getCapabilities(),
          stageReference: (input) => inner.stageReference(input),
          submitJob: (input) => inner.submitJob(input),
          async readJob(input) {
            const status = await inner.readJob(input);
            if (shouldFailSlot) {
              return {
                receipt: status.receipt,
                state: 'FAILED',
                error: { code: 'WORKER_INFERENCE_FAILED', retryable: true },
              };
            }
            return status;
          },
          cancelJob: (input) => inner.cancelJob(input),
          readOutput: (input) => inner.readOutput(input),
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['hero'],
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-rt-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: [],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const jobId = genRes.json().jobId as string;

        assert.equal(await iso.orchestrator.processNext(), true);
        assert.equal(planCampaignCalls, 1);

        const failedJob = (
          await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobId}`, headers: auth })
        ).json<DesignJobView>();
        assert.equal(failedJob.state, 'FAILED_RETRYABLE');
        assert.equal(failedJob.stage, null);
        assert.equal(failedJob.attempt, 1);
        assert.equal(failedJob.error?.retryable, true);

        const retryRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${jobId}/retry`,
          headers: { ...auth, 'idempotency-key': `rt-${randomUUID()}` },
          payload: {},
        });
        assert.equal(retryRes.statusCode, 202, retryRes.body);
        assert.equal(retryRes.json().jobId, jobId);

        shouldFailSlot = false;
        assert.equal(await iso.orchestrator.processNext(), true);
        assert.equal(planCampaignCalls, 1, 'Retry must reuse persisted PLANNING checkpoint');

        const recoveredJob = (
          await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobId}`, headers: auth })
        ).json<DesignJobView>();
        assert.equal(recoveredJob.state, 'SUCCEEDED');
        assert.equal(recoveredJob.attempt, 2);
        assert.equal(Object.hasOwn(recoveredJob, 'error'), false);

        // Retry on SUCCEEDED -> 409 DESIGN_JOB_NOT_RETRYABLE
        const retryTerminal = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${jobId}/retry`,
          headers: { ...auth, 'idempotency-key': `rt-term-${randomUUID()}` },
          payload: {},
        });
        assert.equal(retryTerminal.statusCode, 409, retryTerminal.body);
        assert.equal(retryTerminal.json().code, 'DESIGN_JOB_NOT_RETRYABLE');
      },
    );

    // 2. Epoch rotation mid-flight + expired lease recovery -> OUTCOME_UNKNOWN blocks blind retry
    let epochRotated = false;
    const readReached = deferred<void>();
    const releaseRead = deferred<void>();
    await withIsolatedCandidate(
      {
        wrapWorker: (inner: DesignWorkerPort): DesignWorkerPort => ({
          getHealth: () => inner.getHealth(),
          getCapabilities: () => inner.getCapabilities(),
          stageReference: (input) => inner.stageReference(input),
          submitJob: (input) => inner.submitJob(input),
          async readJob(input) {
            if (!epochRotated) {
              readReached.resolve();
              await releaseRead.promise;
            }
            if (epochRotated) {
              throw new DesignWorkerError('WORKER_EPOCH_MISMATCH', 'Worker restarted under a new epoch.', false);
            }
            return inner.readJob(input);
          },
          cancelJob: (input) => inner.cancelJob(input),
          readOutput: (input) => inner.readOutput(input),
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['hero'],
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-unk-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: [],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const jobId = genRes.json().jobId as string;

        const runningPromise = iso.orchestrator.processNext();
        await readReached.promise;

        // Simulate worker restart (new epoch) + expired lease recovery
        epochRotated = true;
        const recoveredCount = await iso.orchestrator.recoverInterruptedJobs(
          new Date(Date.now() + 60 * 60 * 1000),
        );
        assert.equal(recoveredCount, 1);

        releaseRead.resolve();
        assert.equal(await runningPromise, true);

        const attempts = await database.pool.query<{ state: string; error_code: string | null }>(
          'select state, error_code from design_asset_attempts where job_id = $1',
          [jobId],
        );
        assert.equal(attempts.rows[0]?.state, 'OUTCOME_UNKNOWN');
        assert.equal(attempts.rows[0]?.error_code, 'DESIGN_WORKER_OUTCOME_UNKNOWN');

        const blockedRetry = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${jobId}/retry`,
          headers: { ...auth, 'idempotency-key': `rt-unk-${randomUUID()}` },
          payload: {},
        });
        assert.equal(blockedRetry.statusCode, 500, blockedRetry.body);
        assert.equal(blockedRetry.json().code, 'DESIGN_WORKER_OUTCOME_UNKNOWN');

        // Cancel that failed-retryable job, then confirm retry on CANCELLED -> 409 DESIGN_JOB_NOT_RETRYABLE
        const cancelIt = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${jobId}/cancel`,
          headers: { ...auth, 'idempotency-key': `cn-unk-${randomUUID()}` },
          payload: {},
        });
        assert.equal(cancelIt.statusCode, 202, cancelIt.body);

        const retryCancelled = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${jobId}/retry`,
          headers: { ...auth, 'idempotency-key': `rt-cn-${randomUUID()}` },
          payload: {},
        });
        assert.equal(retryCancelled.statusCode, 409, retryCancelled.body);
        assert.equal(retryCancelled.json().code, 'DESIGN_JOB_NOT_RETRYABLE');
      },
    );
  });

  it('DG-B07-partial-copy: copy generation failure preserves image candidate as REVIEW_REQUIRED while setting contentStatus=FAILED_FINAL', async () => {
    await withIsolatedCandidate(
      {
        wrapAi: (inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort => ({
          understandProduct: (input, attachments) => inner.understandProduct(input, attachments),
          planCampaign: (input) => inner.planCampaign(input),
          async writeMarketingContent() {
            throw new DesignCapabilityError('BAD_OUTPUT', false, 'Simulated Vietnamese copy failure.');
          },
          assessQuality: (input, attachments) => inner.assessQuality(input, attachments),
          compileImagePrompt: (input) => inner.compileImagePrompt(input),
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['hero'],
          includeContent: true,
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-copy-fail-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: [],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const jobId = genRes.json().jobId as string;

        assert.equal(await iso.orchestrator.processNext(), true);

        const jobView = (
          await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobId}`, headers: auth })
        ).json<DesignJobView>();
        assert.equal(jobView.state, 'SUCCEEDED');
        assert.equal(jobView.outcome, 'REVIEW_REQUIRED');
        assert.equal(jobView.contentStatus, 'FAILED_FINAL');
        assert.equal(Object.hasOwn(jobView, 'error'), false);

        const campaignView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.ok(campaignView.generation);
        assert.equal(campaignView.generation.outcome, 'REVIEW_REQUIRED');
        assert.equal(campaignView.generation.contentStatus, 'FAILED_FINAL');
        assert.equal(campaignView.generation.content, null);
        assert.equal(campaignView.generation.assets[0]?.jobState, 'REVIEW_REQUIRED');
        assert.ok(campaignView.generation.assets[0]?.candidate);
        assert.equal(campaignView.generation.assets[0]?.candidate?.exportEligible, false);
      },
    );
  });

  it('DG-B06-review: APPROVE promotes candidate -> current + design_review_events + COMPLETED outcome; REJECT preserves null current -> FAILED_FINAL; idempotency & stale guards hold', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero', 'packaging'],
      includeContent: true,
    });

    const genRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-rev-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    const generationId = genRes.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const initialView = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    assert.ok(initialView.generation);
    assert.equal(initialView.generation.outcome, 'REVIEW_REQUIRED');
    const slot0 = initialView.generation.assets[0]!;
    const slot1 = initialView.generation.assets[1]!;
    assert.ok(slot0.candidate);
    assert.ok(slot1.candidate);
    const v1Slot0 = slot0.candidate;
    const v1Slot1 = slot1.candidate;

    // 1. APPROVE candidate v1 on slot0
    const approveKey = `rev-approve-${randomUUID()}`;
    const approvePayload = {
      expectedSlotRevision: slot0.revision,
      assetVersionId: v1Slot0.id,
      decision: 'APPROVE' as const,
    };
    const approveRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': approveKey },
      payload: approvePayload,
    });
    assert.equal(approveRes.statusCode, 200, approveRes.body);
    assert.equal(approveRes.headers['cache-control'], 'private, no-store');
    const approvedSlot = approveRes.json<DesignAssetSlotView>();
    assert.equal(approvedSlot.id, slot0.id);
    assert.equal(approvedSlot.revision, slot0.revision + 1);
    assert.equal(approvedSlot.jobState, 'READY');
    assert.equal(approvedSlot.candidate, null);
    assert.ok(approvedSlot.current);
    assert.equal(approvedSlot.current.id, v1Slot0.id);
    assert.equal(approvedSlot.current.reviewState, 'APPROVED');
    assert.equal(approvedSlot.current.exportEligible, true);

    const reviewEventsAfterApprove = await database.pool.query<{
      decision: string;
      slot_revision_before: number;
      slot_revision_after: number;
      actor_user_id: string;
    }>(
      `select decision, slot_revision_before, slot_revision_after, actor_user_id
       from design_review_events where slot_id = $1 and asset_version_id = $2`,
      [slot0.id, v1Slot0.id],
    );
    assert.equal(reviewEventsAfterApprove.rows.length, 1);
    assert.deepEqual(reviewEventsAfterApprove.rows[0], {
      decision: 'APPROVE',
      slot_revision_before: slot0.revision,
      slot_revision_after: slot0.revision + 1,
      actor_user_id: owner,
    });

    // While slot1 is still REVIEW_REQUIRED, live outcome stays REVIEW_REQUIRED
    const midCampaignView = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    assert.equal(midCampaignView.generation?.assets[0]?.current?.id, v1Slot0.id);
    assert.equal(midCampaignView.generation?.assets[0]?.current?.exportEligible, true);
    assert.equal(midCampaignView.generation?.outcome, 'REVIEW_REQUIRED');

    // 2. Idempotency replay even after slot revision incremented -> identical 200 with zero duplicate review events
    const replayApprove = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': approveKey },
      payload: approvePayload,
    });
    assert.equal(replayApprove.statusCode, 200, replayApprove.body);
    assert.deepEqual(replayApprove.json(), approvedSlot);

    const eventsAfterReplay = await database.pool.query<{ count: string }>(
      `select count(*)::text as count from design_review_events where slot_id = $1 and asset_version_id = $2`,
      [slot0.id, v1Slot0.id],
    );
    assert.equal(Number(eventsAfterReplay.rows[0]?.count), 1);

    // Same key + different payload -> 409 IDEMPOTENCY_CONFLICT
    const conflictApprove = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': approveKey },
      payload: { ...approvePayload, decision: 'REJECT' },
    });
    assert.equal(conflictApprove.statusCode, 409, conflictApprove.body);
    assert.equal(conflictApprove.json().code, 'IDEMPOTENCY_CONFLICT');

    // 3. Stale slot revision -> 409 DESIGN_REVISION_CONFLICT
    const staleRev = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': `rev-stale-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot0.revision,
        assetVersionId: v1Slot0.id,
        decision: 'REJECT',
      },
    });
    assert.equal(staleRev.statusCode, 409, staleRev.body);
    assert.equal(staleRev.json().code, 'DESIGN_REVISION_CONFLICT');

    // 4. Reviewing already-approved v1 at current revision -> 409 DESIGN_ARTIFACT_NOT_ELIGIBLE
    const ineligibleReview = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': `rev-inelig-${randomUUID()}` },
      payload: {
        expectedSlotRevision: approvedSlot.revision,
        assetVersionId: v1Slot0.id,
        decision: 'APPROVE',
      },
    });
    assert.equal(ineligibleReview.statusCode, 409, ineligibleReview.body);
    assert.equal(ineligibleReview.json().code, 'DESIGN_ARTIFACT_NOT_ELIGIBLE');

    // 5. Cross-owner & unknown resource -> 404 NOT_FOUND
    const foreignReview = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot1.id}/review`,
      headers: { ...otherAuth, 'idempotency-key': `rev-foreign-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot1.revision,
        assetVersionId: v1Slot1.id,
        decision: 'APPROVE',
      },
    });
    assert.equal(foreignReview.statusCode, 404, foreignReview.body);
    assert.equal(foreignReview.json().code, 'NOT_FOUND');

    const unknownVersionReview = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot1.id}/review`,
      headers: { ...auth, 'idempotency-key': `rev-unkv-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot1.revision,
        assetVersionId: randomUUID(),
        decision: 'APPROVE',
      },
    });
    assert.equal(unknownVersionReview.statusCode, 404, unknownVersionReview.body);
    assert.equal(unknownVersionReview.json().code, 'NOT_FOUND');

    // 6. REJECT initial slot1 (current === null) -> FAILED_FINAL & null current
    const rejectRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot1.id}/review`,
      headers: { ...auth, 'idempotency-key': `rev-reject-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot1.revision,
        assetVersionId: v1Slot1.id,
        decision: 'REJECT',
      },
    });
    assert.equal(rejectRes.statusCode, 200, rejectRes.body);
    const rejectedSlot = rejectRes.json<DesignAssetSlotView>();
    assert.equal(rejectedSlot.revision, slot1.revision + 1);
    assert.equal(rejectedSlot.jobState, 'FAILED_FINAL');
    assert.equal(rejectedSlot.current, null);
    assert.equal(rejectedSlot.candidate, null);

    const rejectedVersionDb = await database.pool.query<{ review_state: string; export_eligible: boolean }>(
      `select review_state, export_eligible from design_asset_versions where id = $1`,
      [v1Slot1.id],
    );
    assert.deepEqual(rejectedVersionDb.rows[0], {
      review_state: 'REJECTED',
      export_eligible: false,
    });

    const rejectEvents = await database.pool.query<{ decision: string }>(
      `select decision from design_review_events where slot_id = $1 and asset_version_id = $2`,
      [slot1.id, v1Slot1.id],
    );
    assert.equal(rejectEvents.rows.length, 1);
    assert.equal(rejectEvents.rows[0]?.decision, 'REJECT');

    // 7. Separate single-slot campaign: APPROVE advances live generation.outcome -> COMPLETED
    const setupComplete = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
      includeContent: true,
    });
    const genComplete = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setupComplete.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-comp-${randomUUID()}` },
      payload: {
        expectedRevision: setupComplete.campaign.draft.revision,
        eligibilityDigest: setupComplete.campaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genComplete.statusCode, 202, genComplete.body);
    const genCompleteId = genComplete.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const preApproveView = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setupComplete.fixture.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const heroSlot = preApproveView.generation!.assets[0]!;
    assert.equal(preApproveView.generation!.outcome, 'REVIEW_REQUIRED');

    const approveHero = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setupComplete.campaignId}/generations/${genCompleteId}/assets/${heroSlot.id}/review`,
      headers: { ...auth, 'idempotency-key': `rev-comp-${randomUUID()}` },
      payload: {
        expectedSlotRevision: heroSlot.revision,
        assetVersionId: heroSlot.candidate!.id,
        decision: 'APPROVE',
      },
    });
    assert.equal(approveHero.statusCode, 200, approveHero.body);

    const completedCampaignView = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setupComplete.fixture.projectId}/design-campaign`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    assert.equal(completedCampaignView.generation?.outcome, 'COMPLETED');
    assert.equal(completedCampaignView.generation?.assets[0]?.jobState, 'READY');
    assert.equal(completedCampaignView.generation?.assets[0]?.current?.exportEligible, true);
  });

  it('DG-B06-regen: ASSET_REGEN preserves role pair and current v1, skips planner/copy, handles REJECT v2, and fences cancelled RUNNING regen', async () => {
    let planCampaignCalls = 0;
    let writeMarketingContentCalls = 0;
    let compilePromptCalls = 0;
    let gateReadOutput = false;
    const barrierEntered = deferred<void>();
    const releaseBarrier = deferred<void>();

    await withIsolatedCandidate(
      {
        wrapAi: (inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort => ({
          understandProduct: (input, attachments) => inner.understandProduct(input, attachments),
          async planCampaign(input) {
            planCampaignCalls += 1;
            return inner.planCampaign(input);
          },
          async writeMarketingContent(input) {
            writeMarketingContentCalls += 1;
            return inner.writeMarketingContent(input);
          },
          assessQuality: (input, attachments) => inner.assessQuality(input, attachments),
          async compileImagePrompt(input) {
            compilePromptCalls += 1;
            return inner.compileImagePrompt(input);
          },
        }),
        wrapWorker: (inner: DesignWorkerPort): DesignWorkerPort => ({
          getHealth: () => inner.getHealth(),
          getCapabilities: () => inner.getCapabilities(),
          stageReference: (input) => inner.stageReference(input),
          submitJob: (input) => inner.submitJob(input),
          readJob: (input) => inner.readJob(input),
          cancelJob: (input) => inner.cancelJob(input),
          async readOutput(input) {
            if (gateReadOutput) {
              barrierEntered.resolve();
              await releaseBarrier.promise;
            }
            return inner.readOutput(input);
          },
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['packaging'],
          includeContent: true,
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-regen-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: ['packaging'],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const generationId = genRes.json().generationId as string;
        assert.equal(await iso.orchestrator.processNext(), true);

        const initialView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        const slot = initialView.generation!.assets[0]!;
        assert.equal(slot.requestedRole, 'packaging');
        assert.equal(slot.effectiveRole, 'alternate-hero');
        const v1 = slot.candidate!;

        // Approve v1 -> current = v1
        const approveV1 = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/review`,
          headers: { ...auth, 'idempotency-key': `rev-v1-${randomUUID()}` },
          payload: {
            expectedSlotRevision: slot.revision,
            assetVersionId: v1.id,
            decision: 'APPROVE',
          },
        });
        assert.equal(approveV1.statusCode, 200, approveV1.body);
        const readySlot = approveV1.json<DesignAssetSlotView>();
        assert.equal(readySlot.current?.id, v1.id);
        assert.equal(readySlot.jobState, 'READY');

        // Reset counters before selective slot regen
        planCampaignCalls = 0;
        writeMarketingContentCalls = 0;
        compilePromptCalls = 0;

        // Wrong expectedSlotRevision -> 409 DESIGN_REVISION_CONFLICT
        const staleRegen = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/regenerate`,
          headers: { ...auth, 'idempotency-key': `regen-stale-${randomUUID()}` },
          payload: { expectedSlotRevision: slot.revision },
        });
        assert.equal(staleRegen.statusCode, 409, staleRegen.body);
        assert.equal(staleRegen.json().code, 'DESIGN_REVISION_CONFLICT');

        // Valid regenerate -> 202 DesignAccepted + Location + generationId
        const regenKey = `regen-v2-${randomUUID()}`;
        const regenRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/regenerate`,
          headers: { ...auth, 'idempotency-key': regenKey },
          payload: { expectedSlotRevision: readySlot.revision },
        });
        assert.equal(regenRes.statusCode, 202, regenRes.body);
        const regenAccepted = regenRes.json<{ jobId: string; generationId: string | null; statusUrl: string }>();
        assert.equal(regenAccepted.generationId, generationId);
        assert.equal(regenRes.headers.location, regenAccepted.statusUrl);

        // While QUEUED: current=v1 remains visible & exportable; duplicate regen -> 409 DESIGN_JOB_ACTIVE; replay -> 202
        const midView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.equal(midView.generation?.assets[0]?.current?.id, v1.id);
        assert.equal(midView.generation?.assets[0]?.current?.exportEligible, true);
        assert.equal(midView.generation?.assets[0]?.jobState, 'QUEUED');

        const activeRegenRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/regenerate`,
          headers: { ...auth, 'idempotency-key': `regen-dup-${randomUUID()}` },
          payload: { expectedSlotRevision: midView.generation!.assets[0]!.revision },
        });
        assert.equal(activeRegenRes.statusCode, 409, activeRegenRes.body);
        assert.equal(activeRegenRes.json().code, 'DESIGN_JOB_ACTIVE');

        const replayRegen = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/regenerate`,
          headers: { ...auth, 'idempotency-key': regenKey },
          payload: { expectedSlotRevision: readySlot.revision },
        });
        assert.equal(replayRegen.statusCode, 202, replayRegen.body);
        assert.deepEqual(replayRegen.json(), regenAccepted);

        // Execute ASSET_REGEN -> zero planCampaign or writeMarketingContent calls
        assert.equal(await iso.orchestrator.processNext(), true);
        assert.equal(planCampaignCalls, 0);
        assert.equal(writeMarketingContentCalls, 0);
        assert.equal(compilePromptCalls, 1);

        const afterRegenView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        const slotAfterRegen = afterRegenView.generation!.assets[0]!;
        assert.equal(slotAfterRegen.requestedRole, 'packaging');
        assert.equal(slotAfterRegen.effectiveRole, 'alternate-hero');
        assert.equal(slotAfterRegen.jobState, 'REVIEW_REQUIRED');
        assert.equal(slotAfterRegen.current?.id, v1.id);
        assert.equal(slotAfterRegen.current?.exportEligible, true);
        assert.ok(slotAfterRegen.candidate);
        const v2 = slotAfterRegen.candidate;
        assert.equal(v2.version, 2);
        assert.equal(v2.reviewState, 'PENDING');
        assert.equal(v2.exportEligible, false);

        const regenJobView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/design-jobs/${regenAccepted.jobId}`,
            headers: auth,
          })
        ).json<DesignJobView>();
        assert.equal(regenJobView.state, 'SUCCEEDED');
        assert.equal(regenJobView.operation, 'ASSET_REGEN');
        assert.equal(regenJobView.stage, null);
        assert.equal(regenJobView.resultVersionId, v2.id);

        // REJECT v2 -> v2 REJECTED, current stays v1 (exportEligible: true), jobState = READY, candidate = null
        const rejectV2 = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/review`,
          headers: { ...auth, 'idempotency-key': `rev-rej-v2-${randomUUID()}` },
          payload: {
            expectedSlotRevision: slotAfterRegen.revision,
            assetVersionId: v2.id,
            decision: 'REJECT',
          },
        });
        assert.equal(rejectV2.statusCode, 200, rejectV2.body);
        const slotAfterRejectV2 = rejectV2.json<DesignAssetSlotView>();
        assert.equal(slotAfterRejectV2.jobState, 'READY');
        assert.equal(slotAfterRejectV2.candidate, null);
        assert.equal(slotAfterRejectV2.current?.id, v1.id);
        assert.equal(slotAfterRejectV2.current?.reviewState, 'APPROVED');
        assert.equal(slotAfterRejectV2.current?.exportEligible, true);

        const v2Db = await database.pool.query<{ review_state: string; export_eligible: boolean }>(
          `select review_state, export_eligible from design_asset_versions where id = $1`,
          [v2.id],
        );
        assert.deepEqual(v2Db.rows[0], { review_state: 'REJECTED', export_eligible: false });

        // Cancel RUNNING ASSET_REGEN via barrier -> late worker output fenced, v1 preserved, slot restored to READY
        gateReadOutput = true;
        const regen3Res = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/regenerate`,
          headers: { ...auth, 'idempotency-key': `regen-v3-cancel-${randomUUID()}` },
          payload: { expectedSlotRevision: slotAfterRejectV2.revision },
        });
        assert.equal(regen3Res.statusCode, 202, regen3Res.body);
        const regen3JobId = regen3Res.json().jobId as string;

        const runningPromise = iso.orchestrator.processNext();
        await barrierEntered.promise;

        const runningJob = (
          await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${regen3JobId}`, headers: auth })
        ).json<DesignJobView>();
        assert.equal(runningJob.state, 'RUNNING');

        const cancelRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-jobs/${regen3JobId}/cancel`,
          headers: { ...auth, 'idempotency-key': `cn-regen3-${randomUUID()}` },
          payload: {},
        });
        assert.equal(cancelRes.statusCode, 202, cancelRes.body);

        releaseBarrier.resolve();
        assert.equal(await runningPromise, true);

        const cancelledJob = (
          await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${regen3JobId}`, headers: auth })
        ).json<DesignJobView>();
        assert.equal(cancelledJob.state, 'CANCELLED');
        assert.equal(cancelledJob.stage, null);

        const versionCountDb = await database.pool.query<{ count: string }>(
          `select count(*)::text as count from design_asset_versions where slot_id = $1`,
          [slot.id],
        );
        assert.equal(Number(versionCountDb.rows[0]?.count), 2);

        const finalView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.equal(finalView.generation?.assets[0]?.jobState, 'READY');
        assert.equal(finalView.generation?.assets[0]?.current?.id, v1.id);
        assert.equal(finalView.generation?.assets[0]?.current?.exportEligible, true);
        assert.equal(finalView.generation?.assets[0]?.candidate, null);
      },
    );
  });

  it('DG-B07-content: PATCH /content enforces grounding (422), optimistic version (409), idempotency, FAILED_FINAL recovery, and CONTENT_REGEN skips worker/planner', async () => {
    let planCampaignCalls = 0;
    let compilePromptCalls = 0;
    let writeCopyCalls = 0;
    let workerCalls = 0;

    await withIsolatedCandidate(
      {
        wrapAi: (inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort => ({
          understandProduct: (input, attachments) => inner.understandProduct(input, attachments),
          async planCampaign(input) {
            planCampaignCalls += 1;
            return inner.planCampaign(input);
          },
          async writeMarketingContent(input) {
            writeCopyCalls += 1;
            return inner.writeMarketingContent(input);
          },
          assessQuality: (input, attachments) => inner.assessQuality(input, attachments),
          async compileImagePrompt(input) {
            compilePromptCalls += 1;
            return inner.compileImagePrompt(input);
          },
        }),
        wrapWorker: (inner: DesignWorkerPort): DesignWorkerPort => ({
          async getHealth() {
            workerCalls += 1;
            return inner.getHealth();
          },
          async getCapabilities() {
            workerCalls += 1;
            return inner.getCapabilities();
          },
          async stageReference(input) {
            workerCalls += 1;
            return inner.stageReference(input);
          },
          async submitJob(input) {
            workerCalls += 1;
            return inner.submitJob(input);
          },
          async readJob(input) {
            workerCalls += 1;
            return inner.readJob(input);
          },
          async cancelJob(input) {
            workerCalls += 1;
            return inner.cancelJob(input);
          },
          async readOutput(input) {
            workerCalls += 1;
            return inner.readOutput(input);
          },
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['hero'],
          includeContent: true,
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-copy-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: [],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const generationId = genRes.json().generationId as string;
        assert.equal(await iso.orchestrator.processNext(), true);

        planCampaignCalls = 0;
        compilePromptCalls = 0;
        writeCopyCalls = 0;
        workerCalls = 0;

        // 1. Ungrounded medical/absolute/percentage/promo claims -> 422 DESIGN_FACT_NOT_PERMITTED, zero DB mutation
        for (const badCaption of [
          'Sản phẩm chữa khỏi mụn viêm tận gốc.',
          'Hiệu quả 100% cam kết tức thì.',
          'Công thức Niacinamide 25% vượt trội.',
          'Giảm giá 50% duy nhất hôm nay, freeship toàn quốc!',
        ]) {
          const badPatch = await app.inject({
            method: 'PATCH',
            url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
            headers: { ...auth, 'idempotency-key': `bad-copy-${randomUUID()}` },
            payload: {
              expectedContentVersion: 1,
              fields: {
                headline: 'Brightening Serum mỗi ngày',
                caption: badCaption,
                cta: 'Tìm hiểu thêm',
                hashtags: ['#BrighteningSerum'],
              },
            },
          });
          assert.equal(badPatch.statusCode, 422, `${badCaption}: ${badPatch.body}`);
          assert.equal(badPatch.json().code, 'DESIGN_FACT_NOT_PERMITTED');
        }

        const countAfterBad = await database.pool.query<{ count: string }>(
          `select count(*)::text as count from design_content_versions where generation_id = $1`,
          [generationId],
        );
        assert.equal(Number(countAfterBad.rows[0]?.count), 1);

        // 2. Wrong expectedContentVersion -> 409 DESIGN_REVISION_CONFLICT
        const stalePatch = await app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
          headers: { ...auth, 'idempotency-key': `stale-copy-${randomUUID()}` },
          payload: {
            expectedContentVersion: 99,
            fields: {
              headline: 'Brightening Serum dịu nhẹ',
              caption: 'Serum dưỡng ẩm làm sáng da dịu nhẹ cùng Niacinamide 5%.',
              cta: 'Tìm hiểu thêm',
              hashtags: ['#Lumina', '#ChamSocDa'],
            },
          },
        });
        assert.equal(stalePatch.statusCode, 409, stalePatch.body);
        assert.equal(stalePatch.json().code, 'DESIGN_REVISION_CONFLICT');

        // 3. Valid grounded PATCH /content -> 200 v2 USER, zero worker/AI calls, idempotency replay & conflict
        const patchKey = `patch-copy-v2-${randomUUID()}`;
        const validPatchPayload = {
          expectedContentVersion: 1,
          fields: {
            headline: 'Brightening Serum dịu nhẹ mỗi ngày',
            caption: 'Khám phá Brightening Serum từ Lumina với Niacinamide 5% hỗ trợ dưỡng ẩm.',
            cta: 'Khám phá ngay',
            hashtags: ['#Lumina', '#DuongAm'],
          },
        };
        const patchRes = await app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
          headers: { ...auth, 'idempotency-key': patchKey },
          payload: validPatchPayload,
        });
        assert.equal(patchRes.statusCode, 200, patchRes.body);
        const contentV2 = patchRes.json<DesignContentView>();
        assert.equal(contentV2.version, 2);
        assert.equal(contentV2.source, 'USER');
        assert.equal(contentV2.headline, validPatchPayload.fields.headline);
        assert.equal(contentV2.caption, validPatchPayload.fields.caption);
        assert.equal(planCampaignCalls, 0);
        assert.equal(compilePromptCalls, 0);
        assert.equal(writeCopyCalls, 0);
        assert.equal(workerCalls, 0);

        const dbV2 = await database.pool.query<{ source: string; created_by: string | null }>(
          `select source, created_by from design_content_versions where id = $1`,
          [contentV2.id],
        );
        assert.deepEqual(dbV2.rows[0], { source: 'USER', created_by: owner });

        const replayPatch = await app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
          headers: { ...auth, 'idempotency-key': patchKey },
          payload: validPatchPayload,
        });
        assert.equal(replayPatch.statusCode, 200, replayPatch.body);
        assert.deepEqual(replayPatch.json(), contentV2);

        const conflictPatch = await app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
          headers: { ...auth, 'idempotency-key': patchKey },
          payload: {
            ...validPatchPayload,
            fields: { ...validPatchPayload.fields, cta: 'Xem chi tiết' },
          },
        });
        assert.equal(conflictPatch.statusCode, 409, conflictPatch.body);
        assert.equal(conflictPatch.json().code, 'IDEMPOTENCY_CONFLICT');

        // 4. POST /content/regenerate -> 202, concurrent -> 409 DESIGN_JOB_ACTIVE, processNext -> v3 MODEL, zero worker/planner calls
        const regenCopyKey = `regen-copy-v3-${randomUUID()}`;
        const regenCopyRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content/regenerate`,
          headers: { ...auth, 'idempotency-key': regenCopyKey },
          payload: { expectedContentVersion: 2 },
        });
        assert.equal(regenCopyRes.statusCode, 202, regenCopyRes.body);
        const regenCopyAccepted = regenCopyRes.json<{ jobId: string; generationId: string | null; statusUrl: string }>();
        assert.equal(regenCopyAccepted.generationId, generationId);
        assert.equal(regenCopyRes.headers.location, regenCopyAccepted.statusUrl);

        const concurrentRegenCopy = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content/regenerate`,
          headers: { ...auth, 'idempotency-key': `regen-copy-dup-${randomUUID()}` },
          payload: { expectedContentVersion: 2 },
        });
        assert.equal(concurrentRegenCopy.statusCode, 409, concurrentRegenCopy.body);
        assert.equal(concurrentRegenCopy.json().code, 'DESIGN_JOB_ACTIVE');

        assert.equal(await iso.orchestrator.processNext(), true);
        assert.equal(planCampaignCalls, 0);
        assert.equal(compilePromptCalls, 0);
        assert.equal(workerCalls, 0);
        assert.equal(writeCopyCalls, 1);

        const afterCopyRegen = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.equal(afterCopyRegen.generation?.contentStatus, 'READY');
        assert.equal(afterCopyRegen.generation?.content?.version, 3);
        assert.equal(afterCopyRegen.generation?.content?.source, 'MODEL');

        const copyJobView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/design-jobs/${regenCopyAccepted.jobId}`,
            headers: auth,
          })
        ).json<DesignJobView>();
        assert.equal(copyJobView.state, 'SUCCEEDED');
        assert.equal(copyJobView.operation, 'CONTENT_REGEN');
        assert.equal(copyJobView.resultVersionId, afterCopyRegen.generation?.content?.id);
      },
    );

    // 5. Recover from failed initial copy (content === null, FAILED_FINAL) via PATCH expectedContentVersion: 0
    await withIsolatedCandidate(
      {
        wrapAi: (inner: DesignAiCapabilitiesPort): DesignAiCapabilitiesPort => ({
          understandProduct: (input, attachments) => inner.understandProduct(input, attachments),
          planCampaign: (input) => inner.planCampaign(input),
          async writeMarketingContent() {
            throw new DesignCapabilityError('BAD_OUTPUT', false, 'Simulated initial copy failure.');
          },
          assessQuality: (input, attachments) => inner.assessQuality(input, attachments),
          compileImagePrompt: (input) => inner.compileImagePrompt(input),
        }),
      },
      async ({ app, candidate: iso }) => {
        const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
          requestedRoles: ['hero'],
          includeContent: true,
        });
        const genRes = await app.inject({
          method: 'POST',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
          headers: { ...auth, 'idempotency-key': `gen-fail-copy-${randomUUID()}` },
          payload: {
            expectedRevision: setup.campaign.draft.revision,
            eligibilityDigest: setup.campaign.eligibility.digest,
            acceptedFallbackRoles: [],
          },
        });
        assert.equal(genRes.statusCode, 202, genRes.body);
        const generationId = genRes.json().generationId as string;
        assert.equal(await iso.orchestrator.processNext(), true);

        const failedView = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.equal(failedView.generation?.content, null);
        assert.equal(failedView.generation?.contentStatus, 'FAILED_FINAL');

        const recoverRes = await app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/content`,
          headers: { ...auth, 'idempotency-key': `recover-copy-${randomUUID()}` },
          payload: {
            expectedContentVersion: 0,
            fields: {
              headline: 'Brightening Serum dịu nhẹ',
              caption: 'Chăm sóc da hàng ngày cùng Brightening Serum từ Lumina.',
              cta: 'Tìm hiểu thêm',
              hashtags: ['#Lumina'],
            },
          },
        });
        assert.equal(recoverRes.statusCode, 200, recoverRes.body);
        const recoveredContent = recoverRes.json<DesignContentView>();
        assert.equal(recoveredContent.version, 1);
        assert.equal(recoveredContent.source, 'USER');

        const afterRecover = (
          await app.inject({
            method: 'GET',
            url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
            headers: auth,
          })
        ).json<DesignCampaignView>();
        assert.equal(afterRecover.generation?.contentStatus, 'READY');
        assert.equal(afterRecover.generation?.content?.id, recoveredContent.id);
      },
    );

    // 6. Disabled content (includeContent: false -> DISABLED) -> POST /content/regenerate returns 409 DESIGN_ARTIFACT_NOT_ELIGIBLE
    const disabledSetup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero'],
      includeContent: false,
    });
    const genDisabled = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${disabledSetup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen-disabled-${randomUUID()}` },
      payload: {
        expectedRevision: disabledSetup.campaign.draft.revision,
        eligibilityDigest: disabledSetup.campaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genDisabled.statusCode, 202, genDisabled.body);
    const disabledGenId = genDisabled.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const regenDisabled = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${disabledSetup.campaignId}/generations/${disabledGenId}/content/regenerate`,
      headers: { ...auth, 'idempotency-key': `regen-disabled-${randomUUID()}` },
      payload: { expectedContentVersion: 0 },
    });
    assert.equal(regenDisabled.statusCode, 409, regenDisabled.body);
    assert.equal(regenDisabled.json().code, 'DESIGN_ARTIFACT_NOT_ELIGIBLE');
  });

  it('DG-B08-artifact-export: artifact streaming enforces ownership/status/SHA-256 (500 DESIGN_INTEGRITY_FAILED on tamper) and export enforces version/generation bounds with zero DB writes', async () => {
    const setup = await setupConfirmedCampaign(designApp, candidate.orchestrator, {
      requestedRoles: ['hero', 'packaging'],
      includeContent: true,
    });

    // Generation 1 (hero + packaging->alternate-hero)
    const gen1Res = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen1-exp-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(gen1Res.statusCode, 202, gen1Res.body);
    const gen1Id = gen1Res.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const gen1View = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign?generationId=${gen1Id}`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const slot0 = gen1View.generation!.assets[0]!;
    const slot1 = gen1View.generation!.assets[1]!;
    const gen1Content = gen1View.generation!.content!;
    const v1ApprovedCandidate = slot0.candidate!;
    const v1RejectedCandidate = slot1.candidate!;

    // Approve slot0 v1, then regenerate slot0 so slot0 simultaneously has APPROVED current v1 and PENDING candidate v2
    const approveSlot0 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/assets/${slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': `exp-app0-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot0.revision,
        assetVersionId: v1ApprovedCandidate.id,
        decision: 'APPROVE',
      },
    });
    assert.equal(approveSlot0.statusCode, 200, approveSlot0.body);
    const approvedSlot0 = approveSlot0.json<DesignAssetSlotView>();

    const regenSlot0 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/assets/${slot0.id}/regenerate`,
      headers: { ...auth, 'idempotency-key': `exp-reg0-${randomUUID()}` },
      payload: { expectedSlotRevision: approvedSlot0.revision },
    });
    assert.equal(regenSlot0.statusCode, 202, regenSlot0.body);
    assert.equal(await candidate.orchestrator.processNext(), true);

    // Reject slot1 v1
    const rejectSlot1 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/assets/${slot1.id}/review`,
      headers: { ...auth, 'idempotency-key': `exp-rej1-${randomUUID()}` },
      payload: {
        expectedSlotRevision: slot1.revision,
        assetVersionId: v1RejectedCandidate.id,
        decision: 'REJECT',
      },
    });
    assert.equal(rejectSlot1.statusCode, 200, rejectSlot1.body);

    const gen1AfterReviews = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign?generationId=${gen1Id}`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const pendingCandidateV2 = gen1AfterReviews.generation!.assets[0]!.candidate!;
    const approvedCurrentV1 = gen1AfterReviews.generation!.assets[0]!.current!;

    // Generation 2 (same owner & campaign, different generationId)
    const gen2Res = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
      headers: { ...auth, 'idempotency-key': `gen2-exp-${randomUUID()}` },
      payload: {
        expectedRevision: setup.campaign.draft.revision,
        eligibilityDigest: setup.campaign.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(gen2Res.statusCode, 202, gen2Res.body);
    const gen2Id = gen2Res.json().generationId as string;
    assert.equal(await candidate.orchestrator.processNext(), true);

    const gen2View = (
      await designApp.inject({
        method: 'GET',
        url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign?generationId=${gen2Id}`,
        headers: auth,
      })
    ).json<DesignCampaignView>();
    const gen2Slot0 = gen2View.generation!.assets[0]!;
    const approveGen2 = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen2Id}/assets/${gen2Slot0.id}/review`,
      headers: { ...auth, 'idempotency-key': `exp-app-g2-${randomUUID()}` },
      payload: {
        expectedSlotRevision: gen2Slot0.revision,
        assetVersionId: gen2Slot0.candidate!.id,
        decision: 'APPROVE',
      },
    });
    assert.equal(approveGen2.statusCode, 200, approveGen2.body);
    const gen2ApprovedV1 = approveGen2.json<DesignAssetSlotView>().current!;
    const gen2Content = gen2View.generation!.content!;

    // 1. Streaming PENDING candidate and APPROVED current -> 200 + strict headers & SHA-256
    for (const version of [pendingCandidateV2, approvedCurrentV1]) {
      const streamRes = await designApp.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${version.artifact.id}/content`,
        headers: auth,
      });
      assert.equal(streamRes.statusCode, 200, streamRes.body);
      assert.equal(streamRes.headers['content-type'], 'image/png');
      assert.equal(streamRes.headers['cache-control'], 'private, no-store');
      assert.equal(streamRes.headers['x-content-type-options'], 'nosniff');
      const actualSha = createHash('sha256').update(streamRes.rawPayload).digest('hex');
      assert.equal(streamRes.headers['x-content-sha256'], version.artifact.sha256);
      assert.equal(actualSha, version.artifact.sha256);
      assert.equal(Number(streamRes.headers['content-length']), streamRes.rawPayload.byteLength);
    }

    // 2. Streaming REJECTED artifact -> 409 DESIGN_ARTIFACT_NOT_ELIGIBLE; foreign or unknown -> 404 NOT_FOUND
    const rejectedStream = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${v1RejectedCandidate.artifact.id}/content`,
      headers: auth,
    });
    assert.equal(rejectedStream.statusCode, 409, rejectedStream.body);
    assert.equal(rejectedStream.json().code, 'DESIGN_ARTIFACT_NOT_ELIGIBLE');

    const foreignStream = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${approvedCurrentV1.artifact.id}/content`,
      headers: otherAuth,
    });
    assert.equal(foreignStream.statusCode, 404, foreignStream.body);
    assert.equal(foreignStream.json().code, 'NOT_FOUND');

    const unknownStream = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${randomUUID()}/content`,
      headers: auth,
    });
    assert.equal(unknownStream.statusCode, 404, unknownStream.body);
    assert.equal(unknownStream.json().code, 'NOT_FOUND');

    // 3. Export validation: PENDING, REJECTED, cross-generation -> 409 DESIGN_ARTIFACT_NOT_ELIGIBLE; cross-owner -> 404
    for (const invalidExport of [
      { assetVersionIds: [pendingCandidateV2.id], contentVersionId: null },
      { assetVersionIds: [v1RejectedCandidate.id], contentVersionId: null },
      { assetVersionIds: [gen2ApprovedV1.id], contentVersionId: null },
      { assetVersionIds: [approvedCurrentV1.id], contentVersionId: gen2Content.id },
    ]) {
      const badExport = await designApp.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/export`,
        headers: auth,
        payload: invalidExport,
      });
      assert.equal(badExport.statusCode, 409, badExport.body);
      assert.equal(badExport.json().code, 'DESIGN_ARTIFACT_NOT_ELIGIBLE');
    }

    const foreignExport = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/export`,
      headers: otherAuth,
      payload: { assetVersionIds: [approvedCurrentV1.id], contentVersionId: null },
    });
    assert.equal(foreignExport.statusCode, 404, foreignExport.body);
    assert.equal(foreignExport.json().code, 'NOT_FOUND');

    // 4. Valid full export (APPROVED assetVersionIds + contentVersionId) with zero DB writes
    const countDbState = async () => {
      const r = await database.pool.query<{
        jobs: string;
        versions: string;
        contents: string;
        reviews: string;
      }>(
        `select
          (select count(*)::text from design_jobs where campaign_id = $1) as jobs,
          (select count(*)::text from design_asset_versions dav join design_asset_slots das on das.id = dav.slot_id where das.generation_id = $2) as versions,
          (select count(*)::text from design_content_versions where generation_id = $2) as contents,
          (select count(*)::text from design_review_events dre join design_asset_slots das on das.id = dre.slot_id where das.generation_id = $2) as reviews`,
        [setup.campaignId, gen1Id],
      );
      return r.rows[0]!;
    };
    const dbBeforeExport = await countDbState();

    const exportRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/export`,
      headers: auth,
      payload: {
        assetVersionIds: [approvedCurrentV1.id],
        contentVersionId: gen1Content.id,
      },
    });
    assert.equal(exportRes.statusCode, 200, exportRes.body);
    assert.equal(exportRes.headers['cache-control'], 'private, no-store');
    const manifest = exportRes.json<DesignExportManifest>();
    assert.equal(manifest.version, 1);
    assert.equal(manifest.campaignId, setup.campaignId);
    assert.equal(manifest.generationId, gen1Id);
    assert.equal(manifest.assets.length, 1);
    assert.equal(manifest.assets[0]?.assetVersionId, approvedCurrentV1.id);
    assert.equal(manifest.assets[0]?.artifactId, approvedCurrentV1.artifact.id);
    assert.equal(manifest.assets[0]?.requestedRole, 'hero');
    assert.equal(manifest.assets[0]?.effectiveRole, 'hero');
    assert.equal(manifest.assets[0]?.sha256, approvedCurrentV1.artifact.sha256);
    assert.match(manifest.assets[0]!.filename, /^[a-zA-Z0-9._-]+\.(png|webp)$/);
    assert.ok(manifest.copy);
    assert.equal(manifest.copy.contentVersionId, gen1Content.id);
    assert.match(manifest.copy.filename, /^[a-zA-Z0-9._-]+\.txt$/);
    assert.ok(manifest.copy.text.includes(gen1Content.headline));
    assert.ok(manifest.copy.text.includes(gen1Content.caption));
    assert.ok(manifest.copy.text.includes(gen1Content.cta));
    assert.ok(manifest.copy.text.length <= 4096);

    // 5. Content-only export (assetVersionIds: [], contentVersionId: validId)
    const contentOnlyRes = await designApp.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${gen1Id}/export`,
      headers: auth,
      payload: {
        assetVersionIds: [],
        contentVersionId: gen1Content.id,
      },
    });
    assert.equal(contentOnlyRes.statusCode, 200, contentOnlyRes.body);
    const contentOnlyManifest = contentOnlyRes.json<DesignExportManifest>();
    assert.deepEqual(contentOnlyManifest.assets, []);
    assert.ok(contentOnlyManifest.copy);
    assert.equal(contentOnlyManifest.copy.contentVersionId, gen1Content.id);

    const dbAfterExport = await countDbState();
    assert.deepEqual(dbAfterExport, dbBeforeExport);

    // 6. Tamper stored bytes in sharedBlobStore -> 500 DESIGN_INTEGRITY_FAILED with safe envelope
    const assetRow = await database.pool.query<{ storage_key: string }>(
      `select storage_key from assets where id = $1`,
      [approvedCurrentV1.artifact.id],
    );
    const storageKey = assetRow.rows[0]!.storage_key;
    await sharedBlobStore.put(storageKey, Buffer.from('tampered-corrupt-bytes'), 'image/png');

    const tamperedStream = await designApp.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${approvedCurrentV1.artifact.id}/content`,
      headers: auth,
    });
    assert.equal(tamperedStream.statusCode, 500, tamperedStream.body);
    const tamperedBody = tamperedStream.json<{ code: string; details: Record<string, unknown>; message: string }>();
    assert.equal(tamperedBody.code, 'DESIGN_INTEGRITY_FAILED');
    assert.deepEqual(tamperedBody.details, {});
    assert.equal(tamperedBody.message.includes(storageKey), false);
  });

  it('DG-B09-http-e2e: Postgres + HttpDesignWorkerAdapter + GuardedDesignAiCapabilities + Loopback HTTP Worker Fixture E2E', async () => {
    const fixture = await startDesignWorkerHttpFixture({
      bearerToken: 'e2e-phase4-worker-token-secret',
      initialEpoch: 'e2e_epoch_1',
      pollsBeforeSucceeded: 2,
    });

    try {
      const runtimeConfig = loadDesignRuntimeConfig({
        RECUT_DESIGN_AI_MODE: 'fake',
        RECUT_DESIGN_WORKER_MODE: 'http',
        RECUT_DESIGN_WORKER_URL: fixture.baseUrl,
        RECUT_DESIGN_WORKER_EXPECTED_HOST: fixture.expectedHostname,
        RECUT_DESIGN_WORKER_TOKEN: fixture.bearerToken,
        RECUT_DESIGN_WORKER_ALLOW_LOOPBACK_HTTP: 'true',
      });

      const aiCache = new DesignAiDigestCache();
      let writeMarketingContentCalls = 0;
      const mockInner: DesignAiCapabilitiesPort = new MockDesignAiCapabilities();
      const countingInnerAi: DesignAiCapabilitiesPort = {
        understandProduct: (input, attachments, options) =>
          mockInner.understandProduct(input, attachments, options),
        planCampaign: (input, options) => mockInner.planCampaign(input, options),
        async writeMarketingContent(input, options) {
          writeMarketingContentCalls += 1;
          return mockInner.writeMarketingContent(input, options);
        },
        assessQuality: (input, attachments, options) =>
          mockInner.assessQuality(input, attachments, options),
        compileImagePrompt: (input, options) => mockInner.compileImagePrompt(input, options),
      };

      await withIsolatedCandidate(
        {
          runtimeConfig,
          aiCache,
          ai: countingInnerAi,
          orchestratorOptions: {
            workerPollIntervalMs: 1,
            workerMaxPollAttempts: 20,
            maxOutputDownloadRetries: 2,
          },
        },
        async ({ app, candidate: iso }) => {
          // (a) Multi-poll CAMPAIGN (QUEUED -> RUNNING -> SUCCEEDED) + ASSET_REGEN end-to-end
          fixture.resetFaults();
          fixture.resetStats();
          const setupA = await setupConfirmedCampaign(app, iso.orchestrator, {
            requestedRoles: ['hero'],
            includeContent: true,
          });
          const genA = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupA.campaignId}/generate`,
            headers: { ...auth, 'idempotency-key': `b09-a-${randomUUID()}` },
            payload: {
              expectedRevision: setupA.campaign.draft.revision,
              eligibilityDigest: setupA.campaign.eligibility.digest,
              acceptedFallbackRoles: [],
            },
          });
          assert.equal(genA.statusCode, 202, genA.body);
          const genAId = genA.json().generationId as string;
          const jobAId = genA.json().jobId as string;
          assert.equal(await iso.orchestrator.processNext(), true);

          const statsAfterA = fixture.getStats();
          assert.ok(statsAfterA.readJobRequests >= 3, `Expected >= 3 polls, got ${statsAfterA.readJobRequests}`);
          assert.equal(statsAfterA.inferenceCount, 1);

          const jobAView = (
            await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobAId}`, headers: auth })
          ).json<DesignJobView>();
          assert.equal(jobAView.state, 'SUCCEEDED');
          assert.equal(jobAView.outcome, 'REVIEW_REQUIRED');

          const viewA = (
            await app.inject({
              method: 'GET',
              url: `/api/v1/projects/${setupA.fixture.projectId}/design-campaign`,
              headers: auth,
            })
          ).json<DesignCampaignView>();
          const slotA = viewA.generation!.assets[0]!;
          assert.ok(slotA.candidate);

          const approveA = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupA.campaignId}/generations/${genAId}/assets/${slotA.id}/review`,
            headers: { ...auth, 'idempotency-key': `b09-app-${randomUUID()}` },
            payload: {
              expectedSlotRevision: slotA.revision,
              assetVersionId: slotA.candidate.id,
              decision: 'APPROVE',
            },
          });
          assert.equal(approveA.statusCode, 200, approveA.body);
          const approvedSlotA = approveA.json<DesignAssetSlotView>();

          const artifactRes = await app.inject({
            method: 'GET',
            url: `/api/v1/design-artifacts/${approvedSlotA.current!.artifact.id}/content`,
            headers: auth,
          });
          assert.equal(artifactRes.statusCode, 200, artifactRes.body);
          assert.equal(artifactRes.headers['content-type'], 'image/png');
          assert.equal(
            createHash('sha256').update(artifactRes.rawPayload).digest('hex'),
            approvedSlotA.current!.artifact.sha256,
          );

          const regenA = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupA.campaignId}/generations/${genAId}/assets/${slotA.id}/regenerate`,
            headers: { ...auth, 'idempotency-key': `b09-reg-${randomUUID()}` },
            payload: { expectedSlotRevision: approvedSlotA.revision },
          });
          assert.equal(regenA.statusCode, 202, regenA.body);
          assert.equal(await iso.orchestrator.processNext(), true);
          assert.equal(fixture.getStats().inferenceCount, 2);

          const afterRegenView = (
            await app.inject({
              method: 'GET',
              url: `/api/v1/projects/${setupA.fixture.projectId}/design-campaign`,
              headers: auth,
            })
          ).json<DesignCampaignView>();
          assert.equal(afterRegenView.generation?.assets[0]?.current?.id, approvedSlotA.current?.id);
          assert.equal(afterRegenView.generation?.assets[0]?.candidate?.version, 2);

          // (b) Ambiguous submit (drop socket after 202 acceptance) -> reconciles via GET /jobs/{attemptId} with inferenceCount === 1
          fixture.resetFaults();
          fixture.resetStats();
          fixture.setFaults({ pollsBeforeSucceeded: 2, ambiguousSubmitMode: 'drop_after_accept' });
          const setupB = await setupConfirmedCampaign(app, iso.orchestrator, {
            requestedRoles: ['hero'],
            includeContent: false,
          });
          const genB = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupB.campaignId}/generate`,
            headers: { ...auth, 'idempotency-key': `b09-b-${randomUUID()}` },
            payload: {
              expectedRevision: setupB.campaign.draft.revision,
              eligibilityDigest: setupB.campaign.eligibility.digest,
              acceptedFallbackRoles: [],
            },
          });
          assert.equal(genB.statusCode, 202, genB.body);
          const jobBId = genB.json().jobId as string;
          assert.equal(await iso.orchestrator.processNext(), true);

          const jobBView = (
            await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobBId}`, headers: auth })
          ).json<DesignJobView>();
          assert.equal(jobBView.state, 'SUCCEEDED');
          assert.equal(jobBView.outcome, 'REVIEW_REQUIRED');
          assert.equal(fixture.getStats().submitRequests, 1);
          assert.equal(fixture.getStats().inferenceCount, 1);

          // (c) Ambiguous submit when worker rotates X-Worker-Epoch -> marks attempt OUTCOME_UNKNOWN & blocks blind retry
          fixture.resetFaults();
          fixture.resetStats();
          fixture.setFaults({ ambiguousSubmitMode: 'rotate_epoch_and_drop' });
          const setupC = await setupConfirmedCampaign(app, iso.orchestrator, {
            requestedRoles: ['hero'],
            includeContent: false,
          });
          const genC = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupC.campaignId}/generate`,
            headers: { ...auth, 'idempotency-key': `b09-c-${randomUUID()}` },
            payload: {
              expectedRevision: setupC.campaign.draft.revision,
              eligibilityDigest: setupC.campaign.eligibility.digest,
              acceptedFallbackRoles: [],
            },
          });
          assert.equal(genC.statusCode, 202, genC.body);
          const jobCId = genC.json().jobId as string;
          assert.equal(await iso.orchestrator.processNext(), true);

          const attemptsC = await database.pool.query<{ state: string; error_code: string | null }>(
            'select state, error_code from design_asset_attempts where job_id = $1',
            [jobCId],
          );
          assert.equal(attemptsC.rows[0]?.state, 'OUTCOME_UNKNOWN');
          assert.equal(attemptsC.rows[0]?.error_code, 'DESIGN_WORKER_OUTCOME_UNKNOWN');

          const blockedRetryC = await app.inject({
            method: 'POST',
            url: `/api/v1/design-jobs/${jobCId}/retry`,
            headers: { ...auth, 'idempotency-key': `b09-c-rt-${randomUUID()}` },
            payload: {},
          });
          assert.equal(blockedRetryC.statusCode, 500, blockedRetryC.body);
          assert.equal(blockedRetryC.json().code, 'DESIGN_WORKER_OUTCOME_UNKNOWN');

          // (d) Output download 503 on first GET then 200 on retry succeeds with inferenceCount === 1
          fixture.resetFaults();
          fixture.resetStats();
          fixture.setFaults({ pollsBeforeSucceeded: 1, readOutputFailOnce503: true });
          const setupD = await setupConfirmedCampaign(app, iso.orchestrator, {
            requestedRoles: ['hero'],
            includeContent: true,
          });
          const genD = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupD.campaignId}/generate`,
            headers: { ...auth, 'idempotency-key': `b09-d-${randomUUID()}` },
            payload: {
              expectedRevision: setupD.campaign.draft.revision,
              eligibilityDigest: setupD.campaign.eligibility.digest,
              acceptedFallbackRoles: [],
            },
          });
          assert.equal(genD.statusCode, 202, genD.body);
          const genDId = genD.json().generationId as string;
          const jobDId = genD.json().jobId as string;
          const copyCallsBeforeD = writeMarketingContentCalls;
          assert.equal(await iso.orchestrator.processNext(), true);

          const jobDView = (
            await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobDId}`, headers: auth })
          ).json<DesignJobView>();
          assert.equal(jobDView.state, 'SUCCEEDED');
          assert.equal(jobDView.contentStatus, 'READY');
          assert.equal(fixture.getStats().outputRequests, 2);
          assert.equal(fixture.getStats().submitRequests, 1);
          assert.equal(fixture.getStats().inferenceCount, 1);
          assert.equal(writeMarketingContentCalls, copyCallsBeforeD + 1);

          // (e) CONTENT_REGEN calls writeMarketingContent fresh bypassing AI cache
          const copyCallsBeforeRegen = writeMarketingContentCalls;
          const workerReqsBeforeRegen = fixture.getStats().totalRequests;
          assert.ok(aiCache.size >= 1, 'Expected AI digest cache to hold copy entry from CAMPAIGN');

          const regenCopyD = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setupD.campaignId}/generations/${genDId}/content/regenerate`,
            headers: { ...auth, 'idempotency-key': `b09-e-${randomUUID()}` },
            payload: { expectedContentVersion: 1 },
          });
          assert.equal(regenCopyD.statusCode, 202, regenCopyD.body);
          assert.equal(await iso.orchestrator.processNext(), true);

          assert.equal(writeMarketingContentCalls, copyCallsBeforeRegen + 1);
          assert.equal(fixture.getStats().totalRequests, workerReqsBeforeRegen);

          const viewAfterCopyRegen = (
            await app.inject({
              method: 'GET',
              url: `/api/v1/projects/${setupD.fixture.projectId}/design-campaign`,
              headers: auth,
            })
          ).json<DesignCampaignView>();
          assert.equal(viewAfterCopyRegen.generation?.content?.version, 2);
          assert.equal(viewAfterCopyRegen.generation?.content?.source, 'MODEL');
        },
      );
    } finally {
      await fixture.close();
    }
  });

  it('DG-B10-real-ai-python-worker-e2e: full Fastify 15-route flow over Postgres 18 + ai/src/design-generation + real Python ai/design-worker/runtime.py mock', async () => {
    const tempRoot = realpathSync(tmpdir());
    const scratchDir = mkdtempSync(join(tempRoot, 'recut-dg-b10-py-'));
    const workerToken = 'recut-dg-b10-python-worker-token-0123456789';
    const child = spawn(
      'uv',
      [
        'run',
        '--no-project',
        '--with',
        'jsonschema==4.24.0',
        '--with',
        'Pillow==11.2.1',
        '--with',
        'rfc8785==0.1.4',
        'python',
        '-B',
        resolve('ai/design-worker/runtime.py'),
        'mock',
        '--state',
        join(scratchDir, 'state.sqlite'),
        '--port',
        '0',
      ],
      {
        env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: workerToken },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    const stopChild = async () => {
      if (child.exitCode !== null) return;
      if (process.platform === 'win32' && child.pid) {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        child.kill('SIGKILL');
      }
      await new Promise<void>((done) => {
        const force = setTimeout(() => {
          if (child.exitCode === null) child.kill('SIGKILL');
          done();
        }, 5_000);
        child.once('exit', () => {
          clearTimeout(force);
          done();
        });
      });
    };

    const port = await new Promise<number>((resolvePort, rejectPort) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        void stopChild();
        rejectPort(new Error(`Python worker startup timeout. stderr=${stderr}`));
      }, 30_000);

      void (async () => {
        if (!child.stdout) return;
        for await (const chunk of child.stdout) {
          stdout += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
          const match = /SIMULATED worker on loopback port (\d+)/.exec(stdout);
          if (match && !settled) {
            settled = true;
            clearTimeout(timer);
            resolvePort(Number(match[1]));
            break;
          }
        }
      })();
      void (async () => {
        if (!child.stderr) return;
        for await (const chunk of child.stderr) {
          stderr += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
        }
      })();
      child.on('exit', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        rejectPort(new Error(`Python worker exited prematurely (${String(code)}). stderr=${stderr}`));
      });
    });

    try {
      const runtimeConfig = loadDesignRuntimeConfig({
        RECUT_DESIGN_AI_MODE: 'fake',
        RECUT_DESIGN_WORKER_MODE: 'http',
        RECUT_DESIGN_WORKER_URL: `http://127.0.0.1:${port}`,
        RECUT_DESIGN_WORKER_EXPECTED_HOST: '127.0.0.1',
        RECUT_DESIGN_WORKER_TOKEN: workerToken,
        RECUT_DESIGN_WORKER_ALLOW_LOOPBACK_HTTP: 'true',
      });
      const baselineAi = new DesignAiBaselineAdapter();
      await withIsolatedCandidate(
        {
          runtimeConfig,
          ai: baselineAi,
          aiCache: new DesignAiDigestCache(),
          orchestratorOptions: {
            workerPollIntervalMs: 50,
            workerMaxPollAttempts: 60,
            inferenceDefaults: {
              steps: 4,
              guidance: 1,
              sampler: 'euler',
              scheduler: 'flux2',
            },
          },
        },
        async ({ app, candidate: iso }) => {
          const setup = await setupConfirmedCampaign(app, iso.orchestrator, {
            requestedRoles: ['hero'],
            includeContent: true,
          });

          const genRes = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setup.campaignId}/generate`,
            headers: { ...auth, 'idempotency-key': `b10-gen-${randomUUID()}` },
            payload: {
              expectedRevision: setup.campaign.draft.revision,
              eligibilityDigest: setup.campaign.eligibility.digest,
              acceptedFallbackRoles: [],
            },
          });
          assert.equal(genRes.statusCode, 202, genRes.body);
          const generationId = genRes.json().generationId as string;
          const jobId = genRes.json().jobId as string;

          assert.equal(await iso.orchestrator.processNext(), true);

          const jobView = (
            await app.inject({ method: 'GET', url: `/api/v1/design-jobs/${jobId}`, headers: auth })
          ).json<DesignJobView>();
          assert.equal(jobView.state, 'SUCCEEDED');
          assert.equal(jobView.outcome, 'REVIEW_REQUIRED');
          assert.equal(jobView.contentStatus, 'READY');

          const campaignView = (
            await app.inject({
              method: 'GET',
              url: `/api/v1/projects/${setup.fixture.projectId}/design-campaign`,
              headers: auth,
            })
          ).json<DesignCampaignView>();
          const slot = campaignView.generation?.assets[0];
          assert.ok(slot?.candidate, 'Expected candidate asset version from Python worker');
          assert.equal(slot.candidate.reviewState, 'PENDING');
          assert.equal(slot.candidate.exportEligible, false);
          assert.equal(campaignView.generation?.content?.source, 'MODEL');

          const reviewRes = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/assets/${slot.id}/review`,
            headers: { ...auth, 'idempotency-key': `b10-rev-${randomUUID()}` },
            payload: {
              decision: 'APPROVE',
              assetVersionId: slot.candidate.id,
              expectedSlotRevision: slot.revision,
            },
          });
          assert.equal(reviewRes.statusCode, 200, reviewRes.body);
          const reviewedSlot = reviewRes.json<DesignAssetSlotView>();
          assert.equal(reviewedSlot.current?.exportEligible, true);

          const artRes = await app.inject({
            method: 'GET',
            url: `/api/v1/design-artifacts/${reviewedSlot.current!.artifact.id}/content`,
            headers: auth,
          });
          assert.equal(artRes.statusCode, 200);
          assert.equal(artRes.headers['content-type'], 'image/png');
          const imgMeta = await sharp(artRes.rawPayload).metadata();
          assert.equal(imgMeta.format, 'png');
          assert.equal(imgMeta.width, 1024);
          assert.equal(imgMeta.height, 1024);

          const exportRes = await app.inject({
            method: 'POST',
            url: `/api/v1/design-campaigns/${setup.campaignId}/generations/${generationId}/export`,
            headers: auth,
            payload: {
              assetVersionIds: [reviewedSlot.current!.id],
              contentVersionId: campaignView.generation!.content!.id,
            },
          });
          assert.equal(exportRes.statusCode, 200, exportRes.body);
          const manifest = exportRes.json<DesignExportManifest>();
          assert.equal(manifest.version, 1);
          assert.equal(manifest.assets.length, 1);
          assert.ok(manifest.copy, 'Expected approved Vietnamese marketing copy in export manifest');

          // Confirm ai/src/design-generation compiler & baseline planner provenance persisted in DB
          const attempts = await database.pool.query<{ compiled_spec_json: Record<string, unknown> }>(
            'select compiled_spec_json from design_asset_attempts where slot_id = $1',
            [slot.id],
          );
          const promptObj = attempts.rows[0]?.compiled_spec_json?.prompt as { compilerVersion?: string } | undefined;
          assert.equal(promptObj?.compilerVersion, 'design-image-compiler.v1');
        },
      );
    } finally {
      await stopChild();
      rmSync(scratchDir, { recursive: true, force: true });
    }
  });

  it('DG-B11-runtime-activation: composeApp mounts Design routes, shares product-media blobStore, and registers DESIGN_GENERATION worker', async () => {
    const dgWorker = upstream.composition.workers.find((w) => w.jobType === 'DESIGN_GENERATION');
    assert.ok(dgWorker, 'composeApp().composition.workers must include DESIGN_GENERATION');
    assert.ok(upstream.designGenerationService, 'composeApp() must expose designGenerationService');

    const projectRes = await upstream.app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: { ...auth, 'idempotency-key': `b11-proj-${randomUUID()}` },
      payload: { name: `Runtime Activation Project ${randomUUID().slice(0, 8)}` },
    });
    assert.equal(projectRes.statusCode, 201, projectRes.body);
    const projectId = (projectRes.json() as { id: string }).id;

    const putProdRes = await upstream.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${projectId}/product`,
      headers: auth,
      payload: {
        name: 'Serum VitC Glow',
        brand: 'Lumina',
        category: 'Skincare',
        description: 'Gentle daily serum.',
        benefits: ['Bright appearance'],
        ingredients: ['Vitamin C'],
        claims: [],
      },
    });
    assert.equal(putProdRes.statusCode, 200, putProdRes.body);

    const pngBytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#f5e9d6' },
    })
      .png()
      .toBuffer();
    const uploaded = await upstream.productMediaService.upload(owner, projectId, {
      idempotencyKey: `b11-media-${randomUUID()}`,
      bytes: pngBytes,
      originalFilename: 'serum-live.png',
    });

    // Unauthenticated call on live upstream.app returns 401
    const unauthRes = await upstream.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${projectId}/design-campaign`,
    });
    assert.equal(unauthRes.statusCode, 401);

    // Authenticated ensure + attach media + analyze runs against upstream.app & shared blobStore
    const ensureRes = await upstream.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: auth,
      payload: {},
    });
    assert.equal(ensureRes.statusCode, 201, ensureRes.body);
    const campaign = ensureRes.json<DesignCampaignView>();

    const patchRes = await upstream.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaign.draft.id}`,
      headers: auth,
      payload: {
        expectedRevision: campaign.draft.revision,
        referenceIds: [uploaded.media.id],
        primaryMediaId: uploaded.media.id,
      },
    });
    assert.equal(patchRes.statusCode, 200, patchRes.body);
    const patched = patchRes.json<{ revision: number }>();

    const analyzeRes = await upstream.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaign.draft.id}/analyses`,
      headers: { ...auth, 'idempotency-key': `b11-ana-${randomUUID()}` },
      payload: { expectedRevision: patched.revision },
    });
    assert.equal(analyzeRes.statusCode, 202, analyzeRes.body);
    const analysisJobId = (analyzeRes.json() as { jobId: string }).jobId;

    assert.equal(await dgWorker.recoverInterruptedJobs(), 0);
    assert.equal(await dgWorker.processNext(), true);

    const jobRes = await upstream.app.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${analysisJobId}`,
      headers: auth,
    });
    assert.equal(jobRes.statusCode, 200, jobRes.body);
    assert.equal(jobRes.json<DesignJobView>().state, 'SUCCEEDED');
  });
});
