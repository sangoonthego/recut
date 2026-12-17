import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignAiBaselineAdapter,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  sha256Hex,
  type DesignCampaignView,
  type DesignFactDecision,
  type DesignJobView,
} from '../../server/src/modules/design-generation';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import {
  CloudinaryMediaBlobStore,
  MediaBlobNotFoundError,
  ProductMediaService,
} from '../../server/src/modules/product-media';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { MemoryMediaBlobStore } from '../../server/src/modules/product-media/adapters/outbound/storage/memory-media-blob-store';
import { ProductMediaError } from '../../server/src/modules/product-media/domain/errors';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const LIVE_I3B_OPT_IN = process.env.RECUT_RUN_LIVE_I3B_TESTS === '1';

const OWNER_A = '00000000-0000-4000-8000-000000003b01';
const OWNER_B = '00000000-0000-4000-8000-000000003b02';
const TOKEN_A = 'i3b-live-pg-cloudinary-owner-a-token';
const TOKEN_B = 'i3b-live-pg-cloudinary-owner-b-token';
const SYNTH_WORKER_TOKEN = 'synth-i3b-py-mock-worker-token-0123456789';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

function requireLiveCloudinaryEnv(): {
  readonly cloudName: string;
  readonly apiKey: string;
  readonly apiSecret: string;
} {
  const mode = process.env.RECUT_MEDIA_STORAGE?.trim().toLowerCase();
  if (mode !== 'cloudinary') {
    throw new Error(`Expected RECUT_MEDIA_STORAGE=cloudinary for I3B live verification (got '${mode || 'unset'}').`);
  }
  const missing: string[] = [];
  for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'] as const) {
    if (!process.env[key]?.trim()) missing.push(key);
  }
  if (missing.length > 0) {
    throw new Error(`Missing required live Cloudinary environment variables: ${missing.join(', ')}`);
  }
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME!.trim(),
    apiKey: process.env.CLOUDINARY_API_KEY!.trim(),
    apiSecret: process.env.CLOUDINARY_API_SECRET!.trim(),
  };
}

function buildMultipartUpload(bytes: Buffer, filename: string, contentType: string, role?: string) {
  const boundary = `----recut-i3b-${randomUUID()}`;
  const chunks: Buffer[] = [];
  if (role) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="role"\r\n\r\n${role}\r\n`,
        'utf8',
      ),
    );
  }
  chunks.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
      'utf8',
    ),
  );
  chunks.push(bytes);
  chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat(chunks),
  };
}

async function terminateProcessTree(child: ReturnType<typeof spawn>): Promise<void> {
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
}

async function startPythonMockWorker(stateFile: string): Promise<{
  readonly port: number;
  stop(): Promise<void>;
}> {
  const child = spawn('python', ['-B', RUNTIME_PY, 'mock', '--state', stateFile, '--port', '0'], {
    env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: SYNTH_WORKER_TOKEN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const port = await new Promise<number>((resolvePort, rejectPort) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void terminateProcessTree(child);
      rejectPort(new Error(`Python mock worker startup timeout. stderr=${stderr}`));
    }, 20_000);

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
      rejectPort(new Error(`Python mock worker exited prematurely (code=${code}). stderr=${stderr}`));
    });
  });

  return {
    port,
    stop: () => terminateProcessTree(child),
  };
}

async function checkProviderResourceExists(
  creds: { readonly cloudName: string; readonly apiKey: string; readonly apiSecret: string },
  publicId: string,
): Promise<{
  readonly exists: boolean;
  readonly httpCode: number;
  readonly deliveryType?: string;
  readonly resourceType?: string;
}> {
  try {
    const info = await cloudinary.api.resource(publicId, {
      resource_type: 'image',
      type: 'authenticated',
      cloud_name: creds.cloudName,
      api_key: creds.apiKey,
      api_secret: creds.apiSecret,
      secure: true,
    }) as { type?: string; resource_type?: string };
    return {
      exists: true,
      httpCode: 200,
      deliveryType: info.type,
      resourceType: info.resource_type,
    };
  } catch (error) {
    const err = error as { http_code?: number; error?: { http_code?: number } };
    const code = err.http_code ?? err.error?.http_code ?? 500;
    if (code === 404) return { exists: false, httpCode: 404 };
    throw error;
  }
}

function buildBackendEnv(
  creds: { readonly cloudName: string; readonly apiKey: string; readonly apiSecret: string },
  runNamespace: string,
  workerPort: number,
): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    RECUT_ENV: runNamespace,
    AUTH_MODE: 'dev',
    RECUT_DEV_TOKEN: TOKEN_A,
    RECUT_AI_PROVIDER: 'fake',
    RECUT_SCRIPT_PROVIDER: 'fake',
    RECUT_MEDIA_STORAGE: 'cloudinary',
    CLOUDINARY_CLOUD_NAME: creds.cloudName,
    CLOUDINARY_API_KEY: creds.apiKey,
    CLOUDINARY_API_SECRET: creds.apiSecret,
    RECUT_DESIGN_AI_MODE: 'fake',
    RECUT_DESIGN_WORKER_MODE: 'http',
    RECUT_DESIGN_WORKER_URL: `http://127.0.0.1:${workerPort}`,
    RECUT_DESIGN_WORKER_EXPECTED_HOST: '127.0.0.1',
    RECUT_DESIGN_WORKER_TOKEN: SYNTH_WORKER_TOKEN,
    RECUT_DESIGN_WORKER_ALLOW_LOOPBACK_HTTP: 'true',
    SWAGGER_ENABLED: 'false',
  };
}

describe('RECUT-DG-I3B: Real Disposable PostgreSQL + Live Cloudinary + Python Mock Worker Integration (opt-in)', {
  skip: !LIVE_I3B_OPT_IN,
  concurrency: false,
}, () => {
  const runNamespace = `i3b-verify-${randomUUID().slice(0, 8)}`;
  const disposableDbName = `recut_i3b_${runNamespace.replace(/-/g, '_')}`;
  const verifier = new DevIdentityVerifier(new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]));

  let liveCreds: { readonly cloudName: string; readonly apiKey: string; readonly apiSecret: string };
  let liveBlobStore: CloudinaryMediaBlobStore;
  let container: StartedPostgreSqlContainer | undefined;
  let database: DatabaseContext | undefined;
  let workerTempDir: string | undefined;
  let pyWorker: { readonly port: number; stop(): Promise<void> } | undefined;
  let backend1: Awaited<ReturnType<typeof composeApp>> | undefined;
  let backend2: Awaited<ReturnType<typeof composeApp>> | undefined;

  const trackedAssets: Array<{
    readonly label: string;
    readonly storageKey: string;
    readonly mime: 'image/jpeg' | 'image/png';
    deletedInTest?: boolean;
  }> = [];
  const counters = { uploads: 0, reads: 0, retries: 0, deletions: 0 };

  const trackAsset = (label: string, storageKey: string, mime: 'image/jpeg' | 'image/png') => {
    if (!trackedAssets.some(a => a.storageKey === storageKey)) {
      trackedAssets.push({ label, storageKey, mime });
    }
  };

  after(async () => {
    // Safety-net cleanup scoped strictly to this run's isolated namespace (`recut/${runNamespace}/`).
    if (liveBlobStore && liveCreds) {
      try {
        const listed = await cloudinary.api.resources({
          type: 'authenticated',
          resource_type: 'image',
          prefix: `recut/${runNamespace}/`,
          max_results: 50,
          cloud_name: liveCreds.cloudName,
          api_key: liveCreds.apiKey,
          api_secret: liveCreds.apiSecret,
          secure: true,
        }) as { resources?: Array<{ public_id: string }> };
        for (const item of listed.resources ?? []) {
          await liveBlobStore.delete(item.public_id);
          counters.deletions += 1;
        }
      } catch {
        // Best-effort safety net; primary cleanup verification executes in DG-I3B-07.
      }
    }
    await backend1?.app.close().catch(() => undefined);
    await backend2?.app.close().catch(() => undefined);
    await pyWorker?.stop().catch(() => undefined);
    await database?.close().catch(() => undefined);
    await container?.stop().catch(() => undefined);
    if (workerTempDir) {
      rmSync(workerTempDir, { recursive: true, force: true });
    }
    console.log(
      '[RECUT-DG-I3B-SUMMARY]',
      JSON.stringify({
        runNamespace,
        disposableDbName,
        counters,
        trackedAssets: trackedAssets.map(a => ({ label: a.label, storageKey: a.storageKey, mime: a.mime })),
      }),
    );
  });

  it('DG-I3B-01..07: proves isolated PostgreSQL + live Cloudinary + Python mock worker lifecycle, restart durability, ownership, pinning, fault compensation, and verified cleanup', async () => {
    liveCreds = requireLiveCloudinaryEnv();
    liveBlobStore = new CloudinaryMediaBlobStore({
      ...liveCreds,
      environment: runNamespace,
    });

    // =========================================================================
    // A: Real disposable PostgreSQL initialization & strict isolation check
    // =========================================================================
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase(disposableDbName)
      .withUsername('recut_i3b_test')
      .withPassword('recut-i3b-disposable-only')
      .start();

    const connUri = container.getConnectionUri();
    const parsedUri = new URL(connUri);
    assert.ok(
      parsedUri.hostname === 'localhost' || parsedUri.hostname === '127.0.0.1' || parsedUri.hostname === '::1',
      `Refusing non-loopback PostgreSQL host: ${parsedUri.hostname}`,
    );
    assert.equal(parsedUri.pathname.replace(/^\//, ''), disposableDbName);

    database = createDatabaseContext({
      connectionString: connUri,
      poolMax: 8,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 20_000,
    });

    await migrateDatabase(database);

    const pgVersionRes = await database.pool.query<{ version: string }>('select version()');
    const migrationsRes = await database.pool.query<{ count: number }>(
      'select count(*)::int as count from drizzle.__drizzle_migrations',
    );
    const tablesRes = await database.pool.query<{ count: number }>(
      "select count(*)::int as count from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
    );
    const designTablesRes = await database.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' and table_name like 'design_%' order by table_name",
    );
    const activeJobIdxRes = await database.pool.query<{ indexname: string }>(
      "select indexname from pg_indexes where schemaname = 'public' and tablename = 'design_jobs' and indexname like 'design_jobs_one_active_%' order by indexname",
    );
    const restrictFkRes = await database.pool.query<{ count: number }>(
      "select count(*)::int as count from pg_constraint where confdeltype = 'r' and conname like 'design_%_fk'",
    );

    assert.equal(migrationsRes.rows[0]?.count, 12);
    assert.equal(tablesRes.rows[0]?.count, 49);
    assert.equal(designTablesRes.rows.length, 12);
    assert.equal(activeJobIdxRes.rows.length, 4);
    assert.ok((restrictFkRes.rows[0]?.count ?? 0) >= 20);

    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: OWNER_A, email: 'i3b-owner-a@recut.invalid', fullName: 'I3B Owner A' });
    await users.createUser({ id: OWNER_B, email: 'i3b-owner-b@recut.invalid', fullName: 'I3B Owner B' });

    console.log(
      '[DG-I3B-01]',
      JSON.stringify({
        pgVersion: pgVersionRes.rows[0]?.version,
        isolatedLoopbackHost: parsedUri.hostname,
        disposableDbName,
        appliedMigrations: migrationsRes.rows[0]?.count,
        publicTables: tablesRes.rows[0]?.count,
        designTables: designTablesRes.rows.map(r => r.table_name),
        activeJobUniqueIndexes: activeJobIdxRes.rows.map(r => r.indexname),
        restrictFkCount: restrictFkRes.rows[0]?.count,
      }),
    );

    // =========================================================================
    // Start Python HTTP mock worker + Backend Instance #1 via production composeApp
    // =========================================================================
    const tmpBase = realpathSync(tmpdir());
    workerTempDir = mkdtempSync(join(tmpBase, 'recut-i3b-worker-'));
    pyWorker = await startPythonMockWorker(join(workerTempDir, 'i3b-worker.sqlite'));

    const runtimeEnv = buildBackendEnv(liveCreds, runNamespace, pyWorker.port);
    backend1 = await composeApp({
      database,
      env: runtimeEnv,
      verifier,
      logger: false,
    });
    const designWorker1 = backend1.composition.workers.find(w => w.jobType === 'DESIGN_GENERATION');
    assert.ok(designWorker1, 'Expected DESIGN_GENERATION background worker in composeApp');

    // Create project & base product through canonical Fastify API
    const createProjRes = await backend1.app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'idempotency-key': `i3b-proj-${runNamespace}`,
      },
      payload: { name: `I3B Persistent Campaign ${runNamespace}` },
    });
    assert.equal(createProjRes.statusCode, 201, createProjRes.body);
    const projectId = (createProjRes.json() as { id: string }).id;

    const putProdRes = await backend1.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${projectId}/product`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
      payload: {
        name: 'Clinical Brightening Serum',
        brand: 'Lumina Lab',
        category: 'Skincare',
        description: 'Serum hỗ trợ làm sáng da và cấp ẩm nhẹ dịu hàng ngày.',
        benefits: ['Hỗ trợ dưỡng ẩm', 'Hỗ trợ làm đều màu da'],
        ingredients: ['Niacinamide 5%'],
        claims: [],
      },
    });
    assert.equal(putProdRes.statusCode, 200, putProdRes.body);
    const productId = (putProdRes.json() as { id: string }).id;

    // =========================================================================
    // B: Product media persistence (Fastify + PostgresProductMediaStore + real Cloudinary)
    // =========================================================================
    const primaryJpeg = await sharp({
      create: { width: 320, height: 240, channels: 3, background: { r: 210, g: 224, b: 232 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    const primaryJpegSha = sha256Hex(primaryJpeg);

    const mpPrimary = buildMultipartUpload(primaryJpeg, 'i3b-primary-front.jpg', 'image/jpeg', 'hero');
    const upPrimaryRes = await backend1.app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'content-type': mpPrimary.contentType,
        'idempotency-key': `i3b-media-primary-${runNamespace}`,
      },
      payload: mpPrimary.payload,
    });
    assert.equal(upPrimaryRes.statusCode, 201, upPrimaryRes.body);
    counters.uploads += 1;
    const primaryMedia = upPrimaryRes.json() as {
      id: string;
      projectId: string;
      productId: string;
      mediaType: string;
      sizeBytes: number;
      sha256: string;
    };
    assert.equal(primaryMedia.sha256, primaryJpegSha);
    assert.equal(primaryMedia.sizeBytes, primaryJpeg.byteLength);

    // Extra unpinned gallery JPEG for eligible deletion check in Requirement F
    const extraJpeg = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 230, g: 220, b: 205 } },
    })
      .jpeg({ quality: 85 })
      .toBuffer();
    const extraJpegSha = sha256Hex(extraJpeg);
    const mpExtra = buildMultipartUpload(extraJpeg, 'i3b-extra-unpinned.jpg', 'image/jpeg', 'gallery');
    const upExtraRes = await backend1.app.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/product-media`,
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'content-type': mpExtra.contentType,
        'idempotency-key': `i3b-media-extra-${runNamespace}`,
      },
      payload: mpExtra.payload,
    });
    assert.equal(upExtraRes.statusCode, 201, upExtraRes.body);
    counters.uploads += 1;
    const extraMedia = upExtraRes.json() as { id: string; sha256: string };
    assert.equal(extraMedia.sha256, extraJpegSha);

    const mediaDbRows = await database.pool.query<{
      media_id: string;
      asset_id: string;
      project_id: string;
      product_id: string;
      uploaded_by: string;
      storage_key: string;
      mime_type: string;
      size_bytes: string;
      checksum: string;
      status: string;
    }>(
      `select pm.id as media_id, pm.asset_id, a.project_id, pm.product_id, a.uploaded_by,
              a.storage_key, a.mime_type, a.size_bytes, a.checksum, a.status
         from product_media pm
         join assets a on a.id = pm.asset_id
        where pm.id in ($1, $2)`,
      [primaryMedia.id, extraMedia.id],
    );
    assert.equal(mediaDbRows.rows.length, 2);
    const primaryDbRow = mediaDbRows.rows.find(r => r.media_id === primaryMedia.id)!;
    const extraDbRow = mediaDbRows.rows.find(r => r.media_id === extraMedia.id)!;
    assert.equal(primaryDbRow.project_id, projectId);
    assert.equal(primaryDbRow.product_id, productId);
    assert.equal(primaryDbRow.uploaded_by, OWNER_A);
    assert.equal(primaryDbRow.mime_type, 'image/jpeg');
    assert.equal(Number(primaryDbRow.size_bytes), primaryJpeg.byteLength);
    assert.equal(primaryDbRow.checksum, primaryJpegSha);
    assert.equal(primaryDbRow.status, 'ready');
    trackAsset('product-media-primary', primaryDbRow.storage_key, 'image/jpeg');
    trackAsset('product-media-extra', extraDbRow.storage_key, 'image/jpeg');

    const cldPrimaryMeta = await checkProviderResourceExists(liveCreds, primaryDbRow.storage_key);
    assert.equal(cldPrimaryMeta.exists, true);
    assert.equal(cldPrimaryMeta.deliveryType, 'authenticated');

    counters.reads += 1;
    const readPrimaryHttp = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/product-media/${primaryMedia.id}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(readPrimaryHttp.statusCode, 200);
    assert.equal(readPrimaryHttp.headers['content-type'], 'image/jpeg');
    assert.equal(sha256Hex(readPrimaryHttp.rawPayload), primaryJpegSha);

    console.log(
      '[DG-I3B-02]',
      JSON.stringify({
        projectId,
        productId,
        primaryMediaId: primaryMedia.id,
        primaryAssetId: primaryDbRow.asset_id,
        primaryStorageKey: primaryDbRow.storage_key,
        primarySha256: primaryJpegSha,
        extraMediaId: extraMedia.id,
        cloudinaryDeliveryType: cldPrimaryMeta.deliveryType,
        httpReadStatus: readPrimaryHttp.statusCode,
      }),
    );

    // =========================================================================
    // C: Campaign, analysis, explicit fact confirmation, and reference persistence
    // =========================================================================
    const ensureRes = await backend1.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
      payload: {},
    });
    assert.equal(ensureRes.statusCode, 201, ensureRes.body);
    const initialCampaign = ensureRes.json<DesignCampaignView>();
    const campaignId = initialCampaign.draft.id;

    // Request ['hero', 'texture'] with 1 front reference to prove adaptive eligibility (1 admitted, 1 INELIGIBLE)
    const patchRes = await backend1.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
      payload: {
        expectedRevision: initialCampaign.draft.revision,
        title: 'I3B Clinical Science Persistence Test',
        referenceIds: [primaryMedia.id],
        primaryMediaId: primaryMedia.id,
        settings: {
          themeId: 'clinical-science',
          requestedRoles: ['hero', 'texture'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });
    assert.equal(patchRes.statusCode, 200, patchRes.body);
    const patchedDraft = patchRes.json<DesignCampaignView['draft']>();

    // Trigger analysis -> pins normalized ANALYSIS derivative to real Cloudinary + PostgreSQL
    counters.reads += 1; // readOwnedMediaBytes inside preparePinnedDerivatives
    const analyzeRes = await backend1.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/analyses`,
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'idempotency-key': `i3b-ana-${runNamespace}`,
      },
      payload: { expectedRevision: patchedDraft.revision },
    });
    assert.equal(analyzeRes.statusCode, 202, analyzeRes.body);
    counters.uploads += 1; // ANALYSIS derivative uploaded to Cloudinary
    const analysisJobId = (analyzeRes.json() as { jobId: string }).jobId;

    // Track ANALYSIS pinned derivative immediately from PostgreSQL
    const analysisPins = await database.pool.query<{
      id: string;
      scope_kind: string;
      asset_id: string;
      media_id: string;
      source_sha256: string;
      derivative_sha256: string;
      mime_type: string;
      storage_key: string;
    }>(
      `select pr.id, pr.scope_kind, pr.asset_id, pr.media_id, pr.source_sha256,
              pr.derivative_sha256, pr.mime_type, a.storage_key
         from design_pinned_references pr
         join assets a on a.id = pr.asset_id
        where pr.scope_kind = 'ANALYSIS' and pr.scope_id = $1`,
      [analysisJobId],
    );
    assert.equal(analysisPins.rows.length, 1);
    const analysisPin = analysisPins.rows[0]!;
    assert.equal(analysisPin.media_id, primaryMedia.id);
    assert.equal(analysisPin.source_sha256, primaryJpegSha);
    trackAsset('analysis-derivative', analysisPin.storage_key, analysisPin.mime_type as 'image/jpeg' | 'image/png');

    // Execute ANALYSIS job through canonical background worker
    counters.reads += 1; // orchestrator reads pinned derivative from Cloudinary
    const ranAnalysis = await designWorker1.processNext();
    assert.equal(ranAnalysis, true);

    const anaJobRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${analysisJobId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(anaJobRes.statusCode, 200);
    const anaJob = anaJobRes.json<DesignJobView>();
    assert.equal(anaJob.state, 'SUCCEEDED');
    assert.ok(anaJob.analysisId);

    const postAnaCampRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(postAnaCampRes.statusCode, 200);
    const postAnaCamp = postAnaCampRes.json<DesignCampaignView>();
    assert.ok(postAnaCamp.analysis);

    // Explicit fact confirmation (inspecting baseline candidate facts, not silent VLM approval)
    const explicitDecisions: DesignFactDecision[] = postAnaCamp.analysis.facts.map(fact => ({
      factId: fact.factId,
      action: 'ACCEPT',
    }));
    const confirmRes = await backend1.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/confirm`,
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'idempotency-key': `i3b-confirm-${runNamespace}`,
      },
      payload: {
        expectedRevision: postAnaCamp.draft.revision,
        analysisId: postAnaCamp.analysis.id,
        decisions: explicitDecisions,
      },
    });
    assert.equal(confirmRes.statusCode, 200, confirmRes.body);

    const readyCampRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(readyCampRes.statusCode, 200);
    const readyCampaign = readyCampRes.json<DesignCampaignView>();
    assert.equal(readyCampaign.draft.state, 'READY');
    assert.ok(readyCampaign.draft.profile);

    // Verify adaptive eligibility: hero=ELIGIBLE, texture=INELIGIBLE(MISSING_TEXTURE)
    const heroElig = readyCampaign.eligibility.assignments.find(a => a.requestedRole === 'hero');
    const texElig = readyCampaign.eligibility.assignments.find(a => a.requestedRole === 'texture');
    assert.equal(heroElig?.status, 'ELIGIBLE');
    assert.equal(texElig?.status, 'INELIGIBLE');
    if (texElig?.status === 'INELIGIBLE') {
      assert.equal(texElig.reason, 'MISSING_TEXTURE');
    }

    // Narrow requestedRoles to eligible ['hero'] before generation admission (honest 1-slot budget)
    const narrowPatchRes = await backend1.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campaignId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
      payload: {
        expectedRevision: readyCampaign.draft.revision,
        settings: {
          themeId: 'clinical-science',
          requestedRoles: ['hero'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });
    assert.equal(narrowPatchRes.statusCode, 200, narrowPatchRes.body);
    const narrowedCampRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(narrowedCampRes.statusCode, 200);
    const narrowedCampaign = narrowedCampRes.json<DesignCampaignView>();

    console.log(
      '[DG-I3B-03]',
      JSON.stringify({
        campaignId,
        analysisId: postAnaCamp.analysis.id,
        confirmedFactCount: explicitDecisions.length,
        analysisDerivativeAssetId: analysisPin.asset_id,
        analysisDerivativeStorageKey: analysisPin.storage_key,
        initialEligibility: readyCampaign.eligibility.assignments,
        admittedEligibility: narrowedCampaign.eligibility.assignments,
      }),
    );

    // =========================================================================
    // D: Job orchestration with real Python HTTP mock worker + real Cloudinary + PostgreSQL
    // =========================================================================
    counters.reads += 1; // readOwnedMediaBytes inside preparePinnedDerivatives for GENERATION
    const genRes = await backend1.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campaignId}/generate`,
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'idempotency-key': `i3b-gen-${runNamespace}`,
      },
      payload: {
        expectedRevision: narrowedCampaign.draft.revision,
        eligibilityDigest: narrowedCampaign.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genRes.statusCode, 202, genRes.body);
    counters.uploads += 1; // GENERATION derivative uploaded to Cloudinary
    const genAccepted = genRes.json() as { jobId: string; generationId: string };
    assert.ok(genAccepted.jobId);
    assert.ok(genAccepted.generationId);

    const genPins = await database.pool.query<{
      asset_id: string;
      storage_key: string;
      mime_type: string;
      derivative_sha256: string;
    }>(
      `select pr.asset_id, a.storage_key, pr.mime_type, pr.derivative_sha256
         from design_pinned_references pr
         join assets a on a.id = pr.asset_id
        where pr.scope_kind = 'GENERATION' and pr.scope_id = $1`,
      [genAccepted.generationId],
    );
    assert.equal(genPins.rows.length, 1);
    const genPin = genPins.rows[0]!;
    trackAsset('generation-derivative', genPin.storage_key, genPin.mime_type as 'image/jpeg' | 'image/png');

    // Execute CAMPAIGN job via real DesignJobOrchestrator + DesignAiBaselineAdapter + HttpDesignWorkerAdapter -> Python mock worker
    counters.reads += 1; // orchestrator downloads GENERATION derivative from Cloudinary
    const ranCampaign = await designWorker1.processNext();
    assert.equal(ranCampaign, true);

    const completedJobRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${genAccepted.jobId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(completedJobRes.statusCode, 200);
    const completedJob = completedJobRes.json<DesignJobView>();
    assert.equal(completedJob.state, 'SUCCEEDED', `Unexpected job state: ${JSON.stringify(completedJob)}`);
    counters.uploads += 1; // generated synthetic 1024x1024 PNG uploaded to Cloudinary
    assert.equal(completedJob.outcome, 'REVIEW_REQUIRED');
    assert.equal(completedJob.progress?.total, 1);
    assert.equal(completedJob.progress?.reviewRequired, 1);

    const completedCampRes = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign?generationId=${genAccepted.generationId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(completedCampRes.statusCode, 200);
    const completedCamp = completedCampRes.json<DesignCampaignView>();
    assert.equal(completedCamp.generation?.assets.length, 1);
    const heroSlot = completedCamp.generation!.assets[0]!;
    assert.equal(heroSlot.effectiveRole, 'hero');
    assert.equal(heroSlot.jobState, 'REVIEW_REQUIRED');
    assert.ok(heroSlot.candidate?.artifact.id);
    const artifactId = heroSlot.candidate.artifact.id;
    const artifactSha = heroSlot.candidate.artifact.sha256;

    // Verify PostgreSQL generation, attempt, version, and asset metadata rows
    const dbArtifactRes = await database.pool.query<{
      generation_id: string;
      plan_digest: string;
      snapshot_digest: string;
      slot_id: string;
      attempt_id: string;
      attempt_state: string;
      worker_remote_id: string | null;
      version_id: string;
      artifact_asset_id: string;
      storage_key: string;
      mime_type: string;
      size_bytes: string;
      width: number;
      height: number;
      checksum: string;
      status: string;
    }>(
      `select g.id as generation_id, g.plan_digest, g.snapshot_digest,
              s.id as slot_id, att.id as attempt_id, att.state as attempt_state,
              att.worker_remote_id, v.id as version_id, v.artifact_asset_id,
              a.storage_key, a.mime_type, a.size_bytes, a.width, a.height, a.checksum, a.status
         from design_generations g
         join design_asset_slots s on s.generation_id = g.id
         join design_asset_versions v on v.id = s.candidate_version_id
         join design_asset_attempts att on att.id = v.attempt_id
         join assets a on a.id = v.artifact_asset_id
        where g.id = $1`,
      [genAccepted.generationId],
    );
    assert.equal(dbArtifactRes.rows.length, 1);
    const dbArtifact = dbArtifactRes.rows[0]!;
    assert.equal(dbArtifact.artifact_asset_id, artifactId);
    assert.equal(dbArtifact.attempt_state, 'SUCCEEDED');
    assert.ok(dbArtifact.worker_remote_id, 'Expected worker_remote_id from Python mock worker');
    assert.equal(dbArtifact.mime_type, 'image/png');
    assert.equal(dbArtifact.width, 1024);
    assert.equal(dbArtifact.height, 1024);
    assert.equal(dbArtifact.checksum, artifactSha);
    assert.equal(dbArtifact.status, 'ready');
    trackAsset('generated-synthetic-png', dbArtifact.storage_key, 'image/png');

    const cldPngMeta = await checkProviderResourceExists(liveCreds, dbArtifact.storage_key);
    assert.equal(cldPngMeta.exists, true);
    assert.equal(cldPngMeta.deliveryType, 'authenticated');

    counters.reads += 1;
    const artHttp1 = await backend1.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(artHttp1.statusCode, 200);
    assert.equal(artHttp1.headers['content-type'], 'image/png');
    assert.equal(artHttp1.headers['x-content-sha256'], artifactSha);
    assert.equal(sha256Hex(artHttp1.rawPayload), artifactSha);

    console.log(
      '[DG-I3B-04]',
      JSON.stringify({
        workerMode: 'python-http-mock (synthetic 1024x1024 PNG, NOT real FLUX)',
        generationId: genAccepted.generationId,
        jobId: genAccepted.jobId,
        slotId: dbArtifact.slot_id,
        attemptId: dbArtifact.attempt_id,
        workerRemoteId: dbArtifact.worker_remote_id,
        versionId: dbArtifact.version_id,
        artifactAssetId: dbArtifact.artifact_asset_id,
        artifactStorageKey: dbArtifact.storage_key,
        artifactBytes: dbArtifact.size_bytes,
        artifactSha256: artifactSha,
        cloudinaryDeliveryType: cldPngMeta.deliveryType,
        planDigest: dbArtifact.plan_digest,
      }),
    );

    // =========================================================================
    // E: Completed-state persistence across backend restart
    // =========================================================================
    const jobCountBeforeRestart = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from design_jobs')
    ).rows[0]!.count;
    const attemptCountBeforeRestart = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from design_asset_attempts')
    ).rows[0]!.count;

    // Completely shut down Backend Instance #1 while keeping PostgreSQL + Cloudinary intact
    await backend1.app.close();
    backend1 = undefined;

    // Boot brand-new Backend Instance #2 against the same disposable PostgreSQL + live Cloudinary
    backend2 = await composeApp({
      database,
      env: runtimeEnv,
      verifier,
      logger: false,
    });

    const restartedCampRes = await backend2.app.inject({
      method: 'GET',
      url: `/api/v1/projects/${projectId}/design-campaign?generationId=${genAccepted.generationId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(restartedCampRes.statusCode, 200);
    const restartedCamp = restartedCampRes.json<DesignCampaignView>();
    assert.equal(restartedCamp.draft.id, campaignId);
    assert.equal(restartedCamp.draft.state, 'READY');
    assert.equal(restartedCamp.generation?.id, genAccepted.generationId);
    assert.equal(restartedCamp.generation?.assets[0]?.candidate?.artifact.id, artifactId);

    const restartedJobRes = await backend2.app.inject({
      method: 'GET',
      url: `/api/v1/design-jobs/${genAccepted.jobId}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(restartedJobRes.statusCode, 200);
    const restartedJob = restartedJobRes.json<DesignJobView>();
    assert.equal(restartedJob.state, 'SUCCEEDED');
    assert.equal(restartedJob.outcome, 'REVIEW_REQUIRED');

    counters.reads += 1;
    const artHttpAfterRestart = await backend2.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(artHttpAfterRestart.statusCode, 200);
    assert.equal(artHttpAfterRestart.headers['content-type'], 'image/png');
    assert.equal(sha256Hex(artHttpAfterRestart.rawPayload), artifactSha);

    counters.reads += 1;
    const origHttpAfterRestart = await backend2.app.inject({
      method: 'GET',
      url: `/api/v1/product-media/${primaryMedia.id}/content`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(origHttpAfterRestart.statusCode, 200);
    assert.equal(sha256Hex(origHttpAfterRestart.rawPayload), primaryJpegSha);

    const jobCountAfterRestart = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from design_jobs')
    ).rows[0]!.count;
    const attemptCountAfterRestart = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from design_asset_attempts')
    ).rows[0]!.count;
    assert.equal(jobCountAfterRestart, jobCountBeforeRestart, 'Reading completed campaign must not enqueue a new job');
    assert.equal(attemptCountAfterRestart, attemptCountBeforeRestart, 'Reading completed campaign must not submit a new worker attempt');

    console.log(
      '[DG-I3B-05]',
      JSON.stringify({
        backendRestarted: true,
        campaignLoaded: true,
        jobStateRetained: restartedJob.state,
        artifactShaMatchAfterRestart: sha256Hex(artHttpAfterRestart.rawPayload) === artifactSha,
        originalShaMatchAfterRestart: sha256Hex(origHttpAfterRestart.rawPayload) === primaryJpegSha,
        newJobsSubmittedOnRead: jobCountAfterRestart - jobCountBeforeRestart,
        newWorkerAttemptsOnRead: attemptCountAfterRestart - attemptCountBeforeRestart,
      }),
    );

    // =========================================================================
    // F: Ownership enforcement & asset pinning/deletion lifecycle on real PostgreSQL
    // =========================================================================
    const ownerBChecks = await Promise.all([
      backend2.app.inject({
        method: 'GET',
        url: `/api/v1/projects/${projectId}/design-campaign`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      }),
      backend2.app.inject({
        method: 'GET',
        url: `/api/v1/design-jobs/${genAccepted.jobId}`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      }),
      backend2.app.inject({
        method: 'GET',
        url: `/api/v1/product-media/${primaryMedia.id}/content`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      }),
      backend2.app.inject({
        method: 'GET',
        url: `/api/v1/design-artifacts/${artifactId}/content`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      }),
      backend2.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${extraMedia.id}`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      }),
    ]);
    for (const res of ownerBChecks) {
      assert.equal(res.statusCode, 404);
    }

    const noAuthCheck = await backend2.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
    });
    assert.equal(noAuthCheck.statusCode, 401);

    // Pinned primary product_media is protected by design_campaigns.primary_media_id ON DELETE RESTRICT
    const deletePinnedPrimary = await backend2.app.inject({
      method: 'DELETE',
      url: `/api/v1/product-media/${primaryMedia.id}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.notEqual(deletePinnedPrimary.statusCode, 204, 'Pinned primary media must not be deleted');

    // Confirm pinned primary row & Cloudinary blob remain intact
    const primaryStillInDb = await database.pool.query<{ count: number }>(
      'select count(*)::int as count from product_media where id = $1',
      [primaryMedia.id],
    );
    assert.equal(primaryStillInDb.rows[0]?.count, 1);
    assert.equal((await checkProviderResourceExists(liveCreds, primaryDbRow.storage_key)).exists, true);

    // Pinned derivative & generated artifact assets are protected by ON DELETE RESTRICT (PostgreSQL SQLSTATE 23001)
    let derivRestrictCode: string | undefined;
    await assert.rejects(
      () => database!.pool.query('delete from assets where id = $1', [genPin.asset_id]),
      (err: unknown) => {
        derivRestrictCode = (err as { code?: string }).code;
        return derivRestrictCode === '23001' || derivRestrictCode === '23503';
      },
    );
    let artRestrictCode: string | undefined;
    await assert.rejects(
      () => database!.pool.query('delete from assets where id = $1', [artifactId]),
      (err: unknown) => {
        artRestrictCode = (err as { code?: string }).code;
        return artRestrictCode === '23001' || artRestrictCode === '23503';
      },
    );

    // Unpinned eligible extra gallery media deletes cleanly across PostgreSQL + real Cloudinary
    const deleteExtraRes = await backend2.app.inject({
      method: 'DELETE',
      url: `/api/v1/product-media/${extraMedia.id}`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
    });
    assert.equal(deleteExtraRes.statusCode, 204);
    counters.deletions += 1;
    trackedAssets.find(a => a.storageKey === extraDbRow.storage_key)!.deletedInTest = true;

    const extraAfterDelDb = await database.pool.query<{ pm_count: number; asset_count: number }>(
      `select
         (select count(*)::int from product_media where id = $1) as pm_count,
         (select count(*)::int from assets where id = $2) as asset_count`,
      [extraMedia.id, extraDbRow.asset_id],
    );
    assert.equal(extraAfterDelDb.rows[0]?.pm_count, 0);
    assert.equal(extraAfterDelDb.rows[0]?.asset_count, 0);
    const extraProviderAfterDel = await checkProviderResourceExists(liveCreds, extraDbRow.storage_key);
    assert.equal(extraProviderAfterDel.exists, false);
    assert.equal(extraProviderAfterDel.httpCode, 404);

    console.log(
      '[DG-I3B-06]',
      JSON.stringify({
        ownerBAll404: true,
        unauthenticated401: true,
        pinnedPrimaryDeleteRejectedStatus: deletePinnedPrimary.statusCode,
        pinnedDerivativeRestrictCode: derivRestrictCode,
        pinnedArtifactRestrictCode: artRestrictCode,
        unpinnedExtraDeleteStatus: deleteExtraRes.statusCode,
        unpinnedExtraDbRowsRemaining: extraAfterDelDb.rows[0],
        unpinnedExtraProviderHttpCode: extraProviderAfterDel.httpCode,
      }),
    );

    // =========================================================================
    // G: Focused transaction failure & compensation verification (0 extra live Cloudinary uploads)
    // =========================================================================
    // Fault 1: Storage put fails during ProductMediaService.upload -> 503 STORAGE_UNAVAILABLE,
    // zero product_media rows, zero ready assets rows in real PostgreSQL.
    const failingCloudinaryStore = new CloudinaryMediaBlobStore({
      cloudName: 'fault-cloud',
      apiKey: 'fault-key',
      apiSecret: 'fault-secret-redacted',
      client: {
        async uploadStream() {
          throw new Error('Injected Cloudinary 500 during upload');
        },
        privateDownloadUrl() { return 'https://invalid.test'; },
        async destroy() { return { result: 'ok' }; },
      },
    });
    const faultMediaService = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      failingCloudinaryStore,
      new SharpImageInspector(),
      { blobProvider: 'cloudinary', storageEnvironment: runNamespace },
    );
    const mediaCountBeforeFault = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from product_media where product_id = $1', [productId])
    ).rows[0]!.count;
    await assert.rejects(
      () =>
        faultMediaService.upload(OWNER_A, projectId, {
          idempotencyKey: `i3b-fault-upload-${runNamespace}`,
          bytes: extraJpeg,
          originalFilename: 'fault.jpg',
          role: 'gallery',
        }),
      (err: unknown) => err instanceof ProductMediaError && err.code === 'STORAGE_UNAVAILABLE',
    );
    const mediaCountAfterFault = (
      await database.pool.query<{ count: number }>('select count(*)::int as count from product_media where product_id = $1', [productId])
    ).rows[0]!.count;
    assert.equal(mediaCountAfterFault, mediaCountBeforeFault);

    // Fault 2: PostgreSQL commit fails right after DesignJobOrchestrator stores generated PNG blob ->
    // proves no false SUCCEEDED/READY state in PostgreSQL AND immediate compensation deletes the unpinned blob.
    const spyMemBlobs = new MemoryMediaBlobStore();
    const putKeys: string[] = [];
    const deletedKeys: string[] = [];
    const spyBlobStore = {
      async put(key: string, bytes: Buffer, mediaType: string) {
        putKeys.push(key);
        return spyMemBlobs.put(key, bytes, mediaType);
      },
      get: (key: string) => spyMemBlobs.get(key),
      async delete(key: string) {
        deletedKeys.push(key);
        return spyMemBlobs.delete(key);
      },
    };
    const faultProdRes = await backend2.app.inject({
      method: 'POST',
      url: '/api/v1/projects',
      headers: {
        authorization: `Bearer ${TOKEN_A}`,
        'idempotency-key': `i3b-fault-proj-${runNamespace}`,
      },
      payload: { name: 'I3B Fault Injection Project' },
    });
    assert.equal(faultProdRes.statusCode, 201);
    const faultProjectId = (faultProdRes.json() as { id: string }).id;
    await backend2.app.inject({
      method: 'PUT',
      url: `/api/v1/projects/${faultProjectId}/product`,
      headers: { authorization: `Bearer ${TOKEN_A}` },
      payload: {
        name: 'Fault Test Serum',
        brand: 'Lumina Lab',
        category: 'Skincare',
        description: 'Serum kiểm thử lỗi transaction.',
        benefits: [],
        ingredients: [],
        claims: [],
      },
    });
    const faultLocalMediaService = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      spyBlobStore,
      new SharpImageInspector(),
      { blobProvider: 'memory', storageEnvironment: 'fault-test' },
    );
    const faultUploaded = await faultLocalMediaService.upload(OWNER_A, faultProjectId, {
      idempotencyKey: `i3b-fault-ref-${runNamespace}`,
      bytes: primaryJpeg,
      originalFilename: 'fault-ref.jpg',
      role: 'hero',
    });
    const faultCandidate = composeDesignGenerationCandidate(database.db, {
      blobStore: spyBlobStore,
      storageEnvironment: 'fault-test',
      ai: new DesignAiBaselineAdapter(),
      worker: new MockDesignWorker(),
    });
    const ensuredFault = await faultCandidate.service.ensureDesignCampaign(OWNER_A, faultProjectId);
    const patchedFault = await faultCandidate.service.updateDesignDraft(OWNER_A, ensuredFault.campaign.draft.id, {
      expectedRevision: ensuredFault.campaign.draft.revision,
      referenceIds: [faultUploaded.media.id],
      primaryMediaId: faultUploaded.media.id,
      settings: {
        themeId: 'clinical-science',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    });
    const faultAna = await faultCandidate.service.analyzeDesignProduct(
      OWNER_A,
      ensuredFault.campaign.draft.id,
      `i3b-fault-ana-${runNamespace}`,
      { expectedRevision: patchedFault.revision },
    );
    await faultCandidate.orchestrator.processNext();
    const faultAnaCamp = await faultCandidate.service.readDesignCampaign(OWNER_A, faultProjectId);
    await faultCandidate.service.confirmDesignProduct(
      OWNER_A,
      ensuredFault.campaign.draft.id,
      `i3b-fault-confirm-${runNamespace}`,
      {
        expectedRevision: faultAnaCamp.draft.revision,
        analysisId: faultAnaCamp.analysis!.id,
        decisions: faultAnaCamp.analysis!.facts.map(f => ({ factId: f.factId, action: 'ACCEPT' as const })),
      },
    );
    const faultReadyCamp = await faultCandidate.service.readDesignCampaign(OWNER_A, faultProjectId);
    const faultGen = await faultCandidate.service.generateDesignCampaign(
      OWNER_A,
      ensuredFault.campaign.draft.id,
      `i3b-fault-gen-${runNamespace}`,
      {
        expectedRevision: faultReadyCamp.draft.revision,
        eligibilityDigest: faultReadyCamp.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    );

    // Wrap PostgresDesignGenerationStore to throw once inside insertAssetAndVersion (post-blob-upload commit fault)
    const realFaultStore = new PostgresDesignGenerationStore(database.db);
    let injectedCommitFault = false;
    const faultInjectedStore: PostgresDesignGenerationStore = new Proxy(realFaultStore, {
      get(target, prop, receiver) {
        if (prop === 'transaction') {
          return <T>(work: Parameters<PostgresDesignGenerationStore['transaction']>[0]): Promise<T> =>
            target.transaction(async (tx) => {
              const wrappedTx = new Proxy(tx, {
                get(txTarget, txProp, txReceiver) {
                  if (txProp === 'insertAssetAndVersion') {
                    return async (input: Parameters<typeof tx.insertAssetAndVersion>[0]) => {
                      if (!injectedCommitFault) {
                        injectedCommitFault = true;
                        throw new Error('Injected PostgreSQL commit failure after generated PNG blob put');
                      }
                      return txTarget.insertAssetAndVersion(input);
                    };
                  }
                  const val = Reflect.get(txTarget, txProp, txReceiver) as unknown;
                  return typeof val === 'function' ? val.bind(txTarget) : val;
                },
              });
              return work(wrappedTx) as Promise<T>;
            });
        }
        const val = Reflect.get(target, prop, receiver) as unknown;
        return typeof val === 'function' ? val.bind(target) : val;
      },
    });
    const faultOrchestrator = new DesignJobOrchestrator(
      faultInjectedStore,
      new DesignMediaAdapter(new PostgresProductMediaStore(database.db), spyBlobStore, {
        storageEnvironment: 'fault-test',
      }),
      new DesignAiBaselineAdapter(),
      new MockDesignWorker(),
    );
    await faultOrchestrator.processNext();
    assert.equal(injectedCommitFault, true);

    const faultJobView = await faultCandidate.service.readDesignJob(OWNER_A, faultGen.jobId);
    assert.notEqual(faultJobView.state, 'SUCCEEDED', 'DB commit fault must never report SUCCEEDED');
    const faultImagePutKeys = putKeys.filter(k => k.includes('/design/image/'));
    assert.equal(faultImagePutKeys.length, 1);
    assert.ok(
      deletedKeys.includes(faultImagePutKeys[0]!),
      'Unpinned generated PNG blob must be immediately compensated when DB publish transaction fails',
    );
    const faultVersionsCount = (
      await database.pool.query<{ count: number }>(
        `select count(*)::int as count
           from design_asset_versions v
           join design_asset_slots s on s.id = v.slot_id
          where s.generation_id = $1`,
        [faultGen.generationId],
      )
    ).rows[0]!.count;
    assert.equal(faultVersionsCount, 0);

    // =========================================================================
    // H: Verified cleanup of all live Cloudinary assets created in this run
    // =========================================================================
    const cleanupReport: Array<{
      readonly label: string;
      readonly storageKey: string;
      readonly adminApiHttpCode: number;
      readonly signedDownloadNotFound: boolean;
    }> = [];

    for (const asset of trackedAssets) {
      if (!asset.deletedInTest) {
        await liveBlobStore.delete(asset.storageKey);
        counters.deletions += 1;
        asset.deletedInTest = true;
      }
      const adminCheck = await checkProviderResourceExists(liveCreds, asset.storageKey);
      assert.equal(adminCheck.exists, false, `Expected ${asset.storageKey} to be deleted at Cloudinary`);
      assert.equal(adminCheck.httpCode, 404);

      let signedNotFound = false;
      try {
        counters.reads += 1;
        await liveBlobStore.get(asset.storageKey, asset.mime);
      } catch (err) {
        signedNotFound = err instanceof MediaBlobNotFoundError;
      }
      assert.equal(signedNotFound, true, `Expected MediaBlobNotFoundError after delete for ${asset.storageKey}`);

      cleanupReport.push({
        label: asset.label,
        storageKey: asset.storageKey,
        adminApiHttpCode: adminCheck.httpCode,
        signedDownloadNotFound: signedNotFound,
      });
    }

    assert.equal(faultAna.jobId.length > 0, true);
    console.log(
      '[DG-I3B-07]',
      JSON.stringify({
        fault1StorageUnavailableNoFalseRows: true,
        fault2PostBlobDbFailureState: faultJobView.state,
        fault2VersionsPersisted: faultVersionsCount,
        fault2ImmediateBlobCompensated: deletedKeys.includes(faultImagePutKeys[0]!),
        cleanupVerifiedCount: cleanupReport.length,
        cleanupReport,
      }),
    );
  });
});
