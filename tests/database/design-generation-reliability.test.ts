import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeDesignGenerationCandidate } from '../../server/src/app/composition/design-generation-candidate';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import {
  DesignAiBaselineAdapter,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  DesignWorkerError,
  HttpDesignWorkerAdapter,
  MockDesignWorker,
  PostgresDesignGenerationStore,
  sha256Hex,
  workerRequestDigest,
  type DesignCampaignView,
  type DesignWorkerPort,
  type DesignWorkerRequest,
} from '../../server/src/modules/design-generation';
import {
  createPendingDesignAssetIntent,
  reconcileAndCleanupPendingAsset,
  type DesignAssetLifecycleLogger,
} from '../../server/src/modules/design-generation/application/use-cases/asset-intent-reconciler';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import {
  MediaBlobNotFoundError,
  ProductMediaService,
  type MediaBlobStore,
  type StoredBlob,
} from '../../server/src/modules/product-media';
import { SharpImageInspector } from '../../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const OWNER_A = '00000000-0000-4000-8000-000000003c01';
const OWNER_B = '00000000-0000-4000-8000-000000003c02';
const TOKEN_A = 'i3c-reliability-owner-a-token';
const TOKEN_B = 'i3c-reliability-owner-b-token';
const WORKER_TOKEN = 'synth-i3c-py-worker-token-0123456789abc';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');
const CRASH_CHILD_TS = resolve('tests/database/design-generation-crash-child.ts');

class SharedTempDirBlobStore implements MediaBlobStore {
  failDelete = false;
  readonly putKeys: string[] = [];
  readonly deleteKeys: string[] = [];

  constructor(readonly rootDir: string) {}

  pathFor(key: string): string {
    return join(this.rootDir, `${Buffer.from(key, 'utf8').toString('hex')}.bin`);
  }

  has(key: string): boolean {
    return existsSync(this.pathFor(key));
  }

  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    const file = this.pathFor(key);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    this.putKeys.push(key);
    return { key, sizeBytes: bytes.byteLength, mediaType };
  }

  async get(key: string): Promise<Buffer> {
    try {
      return readFileSync(this.pathFor(key));
    } catch {
      throw new MediaBlobNotFoundError(key);
    }
  }

  async delete(key: string): Promise<void> {
    this.deleteKeys.push(key);
    if (this.failDelete) {
      throw new Error('Injected provider delete failure (secret=redacted-test)');
    }
    rmSync(this.pathFor(key), { force: true });
  }
}

function captureLogger(): DesignAssetLifecycleLogger & {
  readonly entries: Array<{ readonly event: string; readonly details: Record<string, unknown> }>;
} {
  const entries: Array<{ readonly event: string; readonly details: Record<string, unknown> }> = [];
  return {
    entries,
    warn(event, details) {
      entries.push({ event, details });
    },
  };
}

function deferred<T = void>() {
  let resolveFn!: (value: T) => void;
  let rejectFn!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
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
    env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: WORKER_TOKEN },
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
  return { port, stop: () => terminateProcessTree(child) };
}

async function spawnCrashChildAndKillOnReady(env: Record<string, string>): Promise<Record<string, unknown>> {
  const child = spawn(process.execPath, ['--import', 'tsx', CRASH_CHILD_TS], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  const payload = await new Promise<Record<string, unknown>>((resolveReady, rejectReady) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void terminateProcessTree(child);
      rejectReady(new Error(`Crash child timeout. stdout=${stdout} stderr=${stderr}`));
    }, 30_000);

    void (async () => {
      if (!child.stdout) return;
      for await (const chunk of child.stdout) {
        stdout += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
        const match = /CRASH_READY:([^\r\n]+)/.exec(stdout);
        if (match && !settled) {
          settled = true;
          clearTimeout(timer);
          resolveReady(JSON.parse(match[1]!) as Record<string, unknown>);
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
      rejectReady(new Error(`Crash child exited early (code=${code}). stdout=${stdout} stderr=${stderr}`));
    });
  });

  // Abruptly terminate the real child OS process (hard crash simulation, NOT in-process exception)
  await terminateProcessTree(child);
  return payload;
}

describe('RECUT-DG-I3C: Reliability, Consistency and Crash Recovery (PostgreSQL 18 + Python Mock Worker)', {
  concurrency: false,
}, () => {
  let container: StartedPostgreSqlContainer | undefined;
  let database: DatabaseContext;
  let dbUri = '';
  let workDir = '';
  let sharedBlobs: SharedTempDirBlobStore;
  let appBundle: Awaited<ReturnType<typeof composeApp>>;
  let sampleJpeg: Buffer;

  const verifier = new DevIdentityVerifier(new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]));

  async function cancelLeftoverQueuedJobs(): Promise<void> {
    await database.pool.query(
      `update design_jobs
          set state = 'CANCELLED',
              stage = null,
              lease_token = null,
              lease_expires_at = null,
              updated_at = now()
        where state in ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`,
    );
  }

  async function createReadyCampaignWithSingleHero(options?: {
    readonly blobStore?: SharedTempDirBlobStore;
  }): Promise<{
    readonly projectId: string;
    readonly productId: string;
    readonly mediaId: string;
    readonly campaignId: string;
    readonly generationId: string;
    readonly jobId: string;
    readonly slotId: string;
  }> {
    await cancelLeftoverQueuedJobs();
    const blobs = options?.blobStore ?? sharedBlobs;
    const localMediaSvc = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      blobs,
      new SharpImageInspector(),
      { blobProvider: 'local', storageEnvironment: 'i3c-test' },
    );
    const key = randomUUID();
    const project = await appBundle.service.createProject(OWNER_A, `proj-${key}`, {
      name: `I3C Project ${key.slice(0, 8)}`,
    });
    const product = await appBundle.service.putProduct(OWNER_A, project.id, {
      name: 'I3C Clinical Serum',
      brand: 'Lumina Lab',
      category: 'Skincare',
      description: 'Serum kiểm thử độ tin cậy và phục hồi sự cố.',
      benefits: ['Hỗ trợ dưỡng ẩm'],
      ingredients: ['Niacinamide 5%'],
      claims: [],
    });
    const uploaded = await localMediaSvc.upload(OWNER_A, project.id, {
      idempotencyKey: `media-${key}`,
      bytes: sampleJpeg,
      originalFilename: 'serum.jpg',
      role: 'hero',
    });

    const cand = composeDesignGenerationCandidate(database.db, {
      blobStore: blobs,
      blobProvider: 'local',
      storageEnvironment: 'i3c-test',
      ai: new DesignAiBaselineAdapter(),
      worker: new MockDesignWorker(),
    });
    const ensured = await cand.service.ensureDesignCampaign(OWNER_A, project.id);
    const campaignId = ensured.campaign.draft.id;
    const patched = await cand.service.updateDesignDraft(OWNER_A, campaignId, {
      expectedRevision: ensured.campaign.draft.revision,
      referenceIds: [uploaded.media.id],
      primaryMediaId: uploaded.media.id,
      settings: {
        themeId: 'clinical-science',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    });
    await cand.service.analyzeDesignProduct(OWNER_A, campaignId, `ana-${key}`, {
      expectedRevision: patched.revision,
    });
    await cand.orchestrator.processNext();
    const postAna = await cand.service.readDesignCampaign(OWNER_A, project.id);
    await cand.service.confirmDesignProduct(OWNER_A, campaignId, `cfm-${key}`, {
      expectedRevision: postAna.draft.revision,
      analysisId: postAna.analysis!.id,
      decisions: postAna.analysis!.facts.map(f => ({ factId: f.factId, action: 'ACCEPT' as const })),
    });
    const ready = await cand.service.readDesignCampaign(OWNER_A, project.id);
    const accepted = await cand.service.generateDesignCampaign(OWNER_A, campaignId, `gen-${key}`, {
      expectedRevision: ready.draft.revision,
      eligibilityDigest: ready.eligibility.digest,
      acceptedFallbackRoles: [],
    });
    const afterGen = await cand.service.readDesignCampaign(OWNER_A, project.id, accepted.generationId!);
    return {
      projectId: project.id,
      productId: product.id,
      mediaId: uploaded.media.id,
      campaignId,
      generationId: accepted.generationId!,
      jobId: accepted.jobId,
      slotId: afterGen.generation!.assets[0]!.id,
    };
  }

  before(async () => {
    const tmpBase = realpathSync(tmpdir());
    workDir = mkdtempSync(join(tmpBase, 'recut-i3c-'));
    sharedBlobs = new SharedTempDirBlobStore(join(workDir, 'blobs'));
    sampleJpeg = await sharp({
      create: { width: 128, height: 128, channels: 3, background: { r: 212, g: 224, b: 230 } },
    })
      .jpeg({ quality: 88 })
      .toBuffer();

    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_i3c_reliability')
      .withUsername('recut_i3c')
      .withPassword('recut-i3c-disposable-only')
      .start();

    dbUri = container.getConnectionUri();
    database = createDatabaseContext({
      connectionString: dbUri,
      poolMax: 10,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 20_000,
    });
    await migrateDatabase(database);

    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: OWNER_A, email: 'i3c-owner-a@recut.invalid', fullName: 'I3C Owner A' });
    await users.createUser({ id: OWNER_B, email: 'i3c-owner-b@recut.invalid', fullName: 'I3C Owner B' });

    appBundle = await composeApp({
      database,
      env: {
        NODE_ENV: 'test',
        AUTH_MODE: 'dev',
        RECUT_DEV_TOKEN: TOKEN_A,
        RECUT_AI_PROVIDER: 'fake',
        RECUT_SCRIPT_PROVIDER: 'fake',
        RECUT_MEDIA_STORAGE: 'memory',
        SWAGGER_ENABLED: 'false',
      },
      verifier,
      logger: false,
    });
  });

  after(async () => {
    await appBundle?.app.close().catch(() => undefined);
    await database?.close().catch(() => undefined);
    await container?.stop().catch(() => undefined);
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  });

  it('DG-I3C-01: safe asset publication protects ambiguous commits, handles confirmed rollback, DB unavailable, cleanup failure recovery, and concurrent publish-vs-cleanup race', async () => {
    // 1a. Confirmed rollback (pre-commit error inside insertAssetAndVersion)
    {
      const blobs = new SharedTempDirBlobStore(join(workDir, 'case-1a'));
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const realStore = new PostgresDesignGenerationStore(database.db);
      let injected = false;
      const store1a = new Proxy(realStore, {
        get(target, prop, receiver) {
          if (prop === 'transaction') {
            return <T>(work: Parameters<PostgresDesignGenerationStore['transaction']>[0]): Promise<T> =>
              target.transaction(async (tx) => {
                const wrappedTx = new Proxy(tx, {
                  get(txTarget, txProp, txReceiver) {
                    if (txProp === 'insertAssetAndVersion') {
                      return async (input: Parameters<typeof tx.insertAssetAndVersion>[0]) => {
                        if (!injected) {
                          injected = true;
                          throw new Error('Injected pre-commit DB error (confirmed rollback)');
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
      const logger = captureLogger();
      const orch = new DesignJobOrchestrator(
        store1a,
        new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
          storageEnvironment: 'i3c-test',
          blobProvider: 'local',
        }),
        new DesignAiBaselineAdapter(),
        new MockDesignWorker(),
        { logger },
      );
      await orch.processNext();
      assert.equal(injected, true);
      const imageKeys = blobs.putKeys.filter(k => k.includes('/design/image/'));
      assert.equal(imageKeys.length, 1);
      assert.equal(blobs.has(imageKeys[0]!), false, 'Confirmed rollback must delete unpinned blob');
      const jobRow = await realStore.findJobById(fixture.jobId);
      assert.equal(jobRow?.state, 'FAILED_FINAL');
      const versions = await realStore.listAssetVersionsBySlot(fixture.slotId);
      assert.equal(versions.length, 0);
    }

    // 1b. TRUE post-commit ambiguous failure: PostgreSQL transaction ACTUALLY COMMITS, then client receives ECONNRESET!
    {
      const blobs = new SharedTempDirBlobStore(join(workDir, 'case-1b'));
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const realStore = new PostgresDesignGenerationStore(database.db);
      let sawInsertAndVersion = false;
      let threwPostCommit = false;
      const store1b = new Proxy(realStore, {
        get(target, prop, receiver) {
          if (prop === 'transaction') {
            return async <T>(work: Parameters<PostgresDesignGenerationStore['transaction']>[0]): Promise<T> => {
              let thisTxPublished = false;
              const result = await target.transaction(async (tx) => {
                const wrappedTx = new Proxy(tx, {
                  get(txTarget, txProp, txReceiver) {
                    if (txProp === 'insertAssetAndVersion') {
                      return async (input: Parameters<typeof tx.insertAssetAndVersion>[0]) => {
                        sawInsertAndVersion = true;
                        thisTxPublished = true;
                        return txTarget.insertAssetAndVersion(input);
                      };
                    }
                    const val = Reflect.get(txTarget, txProp, txReceiver) as unknown;
                    return typeof val === 'function' ? val.bind(txTarget) : val;
                  },
                });
                return work(wrappedTx) as Promise<T>;
              });
              // Transaction HAS ALREADY COMMITTED in PostgreSQL! Now throw a simulated lost-ack network failure!
              if (thisTxPublished && !threwPostCommit) {
                threwPostCommit = true;
                throw new Error('ECONNRESET: lost TCP acknowledgement after PostgreSQL COMMIT');
              }
              return result;
            };
          }
          const val = Reflect.get(target, prop, receiver) as unknown;
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
      const logger = captureLogger();
      const orch = new DesignJobOrchestrator(
        store1b,
        new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
          storageEnvironment: 'i3c-test',
          blobProvider: 'local',
        }),
        new DesignAiBaselineAdapter(),
        new MockDesignWorker(),
        { logger },
      );
      await orch.processNext();
      assert.equal(sawInsertAndVersion, true);
      assert.equal(threwPostCommit, true);

      const imageKeys = blobs.putKeys.filter(k => k.includes('/design/image/'));
      assert.equal(imageKeys.length, 1);
      assert.equal(
        blobs.deleteKeys.includes(imageKeys[0]!),
        false,
        'Compensation MUST NOT delete a blob whose DB publication actually committed',
      );
      assert.equal(blobs.has(imageKeys[0]!), true, 'Committed artifact blob must still exist in storage');
      assert.ok(logger.entries.some(e => e.event === 'design_asset_preserved_committed'));

      const versions = await realStore.listAssetVersionsBySlot(fixture.slotId);
      assert.equal(versions.length, 1);
      const assetStatus = await realStore.findAssetStatusById(versions[0]!.artifactAssetId);
      assert.equal(assetStatus, 'ready');
      const jobRow = await realStore.findJobById(fixture.jobId);
      assert.equal(jobRow?.state, 'SUCCEEDED');
    }

    // 1c. DB unavailable during reconciliation -> retains blob, logs observable warning, never false success
    {
      const blobs = new SharedTempDirBlobStore(join(workDir, 'case-1c'));
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const realStore = new PostgresDesignGenerationStore(database.db);
      const logger = captureLogger();
      const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
        storageEnvironment: 'i3c-test',
        blobProvider: 'local',
      });
      const pngBytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#abcdef' } }).png().toBuffer();
      const intent = await createPendingDesignAssetIntent({
        store: realStore,
        media,
        projectId: fixture.projectId,
        uploadedBy: OWNER_A,
        blobKind: 'IMAGE',
        assetKind: 'design-artifact',
        mimeType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        width: 16,
        height: 16,
        sha256: sha256Hex(pngBytes),
        createdAt: new Date(Date.now() - 30 * 60 * 1000),
      });
      await media.storePrivateBlob({
        projectId: fixture.projectId,
        kind: 'IMAGE',
        mime: 'image/png',
        bytes: new Uint8Array(pngBytes),
        expectedSha256: sha256Hex(pngBytes),
        storageKey: intent.storageKey,
      });

      const dbDownStore = new Proxy(realStore, {
        get(target, prop, receiver) {
          if (prop === 'markPendingDesignAssetFailed') {
            return async () => {
              throw new Error('57P01: terminating connection due to administrator command');
            };
          }
          const val = Reflect.get(target, prop, receiver) as unknown;
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
      const outcome = await reconcileAndCleanupPendingAsset({
        store: dbDownStore,
        media,
        intent,
        reason: 'unit_db_unavailable',
        logger,
      });
      assert.equal(outcome, 'deferred_db_unavailable');
      assert.equal(blobs.has(intent.storageKey), true, 'Must retain blob when DB is unavailable during reconciliation');
      assert.equal(await realStore.findAssetStatusById(intent.assetId), 'pending');
      assert.ok(logger.entries.some(e => e.event === 'design_asset_reconciliation_deferred'));

      // Clean up via sweeper once DB is back
      const sweeper = new ProductMediaService(
        new PostgresProductMediaStore(database.db),
        blobs,
        new SharpImageInspector(),
        { blobProvider: 'local', storageEnvironment: 'i3c-test' },
      );
      const dry = await sweeper.sweepOrphanedBlobs({ dryRun: true });
      assert.ok(dry.candidates?.some(c => c.assetId === intent.assetId));
      assert.equal(blobs.has(intent.storageKey), true, 'dryRun must NOT delete blobs');
      const swept = await sweeper.sweepOrphanedBlobs();
      assert.ok(swept.purged >= 1);
      assert.equal(blobs.has(intent.storageKey), false);
    }

    // 1d. Provider cleanup failure -> observable warning + durable `failed` row -> recovered by bounded sweeper + idempotent re-sweep
    {
      const blobs = new SharedTempDirBlobStore(join(workDir, 'case-1d'));
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const realStore = new PostgresDesignGenerationStore(database.db);
      const logger = captureLogger();
      const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
        storageEnvironment: 'i3c-test',
        blobProvider: 'local',
      });
      const pngBytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#112233' } }).png().toBuffer();
      const intent = await createPendingDesignAssetIntent({
        store: realStore,
        media,
        projectId: fixture.projectId,
        uploadedBy: OWNER_A,
        blobKind: 'IMAGE',
        assetKind: 'design-artifact',
        mimeType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        width: 16,
        height: 16,
        sha256: sha256Hex(pngBytes),
        createdAt: new Date(),
      });
      await media.storePrivateBlob({
        projectId: fixture.projectId,
        kind: 'IMAGE',
        mime: 'image/png',
        bytes: new Uint8Array(pngBytes),
        expectedSha256: sha256Hex(pngBytes),
        storageKey: intent.storageKey,
      });

      blobs.failDelete = true;
      const outcome = await reconcileAndCleanupPendingAsset({
        store: realStore,
        media,
        intent,
        reason: 'provider_cleanup_fault',
        logger,
      });
      assert.equal(outcome, 'cleanup_failed_retained_for_sweep');
      assert.equal(await realStore.findAssetStatusById(intent.assetId), 'failed');
      assert.ok(logger.entries.some(e => e.event === 'design_asset_cleanup_failed'));
      assert.equal(JSON.stringify(logger.entries).includes('redacted-test'), false, 'Secrets must never appear in logs');

      // Sweeper retries while provider still fails -> increments metadata.purge.attempts cleanly
      const sweeper = new ProductMediaService(
        new PostgresProductMediaStore(database.db),
        blobs,
        new SharpImageInspector(),
        { blobProvider: 'local', storageEnvironment: 'i3c-test' },
      );
      const sweepFail = await sweeper.sweepOrphanedBlobs();
      assert.equal(sweepFail.failed >= 1, true);
      assert.equal(await realStore.findAssetStatusById(intent.assetId), 'failed');

      // Provider recovers -> sweeper deletes blob & row; repeated sweep is idempotent no-op
      blobs.failDelete = false;
      const sweepOk = await sweeper.sweepOrphanedBlobs();
      assert.equal(sweepOk.purged >= 1, true);
      assert.equal(blobs.has(intent.storageKey), false);
      assert.equal(await realStore.findAssetStatusById(intent.assetId), undefined);
      const sweepAgain = await sweeper.sweepOrphanedBlobs();
      assert.equal(sweepAgain.examined, 0);
    }

    // 1e. Concurrent publication vs cleanup race on real PostgreSQL: atomic mutual exclusion (zero dangling versions)
    {
      const blobs = new SharedTempDirBlobStore(join(workDir, 'case-1e'));
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const realStore = new PostgresDesignGenerationStore(database.db);
      const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
        storageEnvironment: 'i3c-test',
        blobProvider: 'local',
      });
      const pngBytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#445566' } }).png().toBuffer();
      const sha = sha256Hex(pngBytes);
      const intent = await createPendingDesignAssetIntent({
        store: realStore,
        media,
        projectId: fixture.projectId,
        uploadedBy: OWNER_A,
        blobKind: 'IMAGE',
        assetKind: 'design-artifact',
        mimeType: 'image/png',
        sizeBytes: pngBytes.byteLength,
        width: 16,
        height: 16,
        sha256: sha,
        createdAt: new Date(),
      });
      await media.storePrivateBlob({
        projectId: fixture.projectId,
        kind: 'IMAGE',
        mime: 'image/png',
        bytes: new Uint8Array(pngBytes),
        expectedSha256: sha,
        storageKey: intent.storageKey,
      });

      const [publishResult, cleanupOutcome] = await Promise.all([
        realStore.transaction(async (tx) => {
          await tx.insertDesignAsset({
            assetId: intent.assetId,
            projectId: fixture.projectId,
            uploadedBy: OWNER_A,
            storageKey: intent.storageKey,
            mimeType: 'image/png',
            sizeBytes: pngBytes.byteLength,
            width: 16,
            height: 16,
            sha256: sha,
            kind: 'design-artifact',
            provider: intent.provider,
            expectPending: true,
            createdAt: new Date(),
          });
          return 'published' as const;
        }).catch(() => 'rolled_back' as const),
        reconcileAndCleanupPendingAsset({
          store: realStore,
          media,
          intent,
          reason: 'concurrent_race',
          logger: captureLogger(),
        }),
      ]);

      if (publishResult === 'published') {
        assert.equal(cleanupOutcome, 'preserved_committed');
        assert.equal(blobs.has(intent.storageKey), true);
        assert.equal(await realStore.findAssetStatusById(intent.assetId), 'ready');
      } else {
        assert.equal(cleanupOutcome, 'cleaned');
        assert.equal(blobs.has(intent.storageKey), false);
        assert.equal(await realStore.findAssetStatusById(intent.assetId), undefined);
      }
    }
  });

  it('DG-I3C-02: real OS process crash (SIGKILL) after durable intent and after upload is recovered by sweeper while protecting referenced assets', async () => {
    const blobs = new SharedTempDirBlobStore(join(workDir, 'case-2'));
    const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });

    // Complete a real published generation so we also verify sweeper NEVER touches ready/referenced assets
    const orch = new DesignJobOrchestrator(
      new PostgresDesignGenerationStore(database.db),
      new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
        storageEnvironment: 'i3c-test',
        blobProvider: 'local',
      }),
      new DesignAiBaselineAdapter(),
      new MockDesignWorker(),
    );
    await orch.processNext();
    const publishedVersions = await new PostgresDesignGenerationStore(database.db).listAssetVersionsBySlot(fixture.slotId);
    assert.equal(publishedVersions.length, 1);

    // 2a. Real child process crashes (SIGKILL) after persisting pending intent, BEFORE external upload
    const crashedIntentOnly = await spawnCrashChildAndKillOnReady({
      I3C_CRASH_MODE: 'intent-before-upload',
      I3C_DB_URL: dbUri,
      I3C_BLOB_DIR: blobs.rootDir,
      I3C_PROJECT_ID: fixture.projectId,
      I3C_OWNER_ID: OWNER_A,
      I3C_STORAGE_ENV: 'i3c-test',
    });
    const intentOnlyId = String(crashedIntentOnly.assetId);
    const intentOnlyKey = String(crashedIntentOnly.storageKey);
    assert.equal(blobs.has(intentOnlyKey), false);

    // 2b. Real child process crashes (SIGKILL) AFTER uploading blob, BEFORE DB publication
    const crashedAfterUpload = await spawnCrashChildAndKillOnReady({
      I3C_CRASH_MODE: 'upload-before-publish',
      I3C_DB_URL: dbUri,
      I3C_BLOB_DIR: blobs.rootDir,
      I3C_PROJECT_ID: fixture.projectId,
      I3C_OWNER_ID: OWNER_A,
      I3C_STORAGE_ENV: 'i3c-test',
    });
    const uploadedOrphanId = String(crashedAfterUpload.assetId);
    const uploadedOrphanKey = String(crashedAfterUpload.storageKey);
    assert.equal(blobs.has(uploadedOrphanKey), true, 'Uploaded blob must exist on disk after SIGKILL');

    // Restart sweeper -> dryRun inspects both abandoned intents without deleting
    const sweeper = new ProductMediaService(
      new PostgresProductMediaStore(database.db),
      blobs,
      new SharpImageInspector(),
      { blobProvider: 'local', storageEnvironment: 'i3c-test' },
    );
    const dryRun = await sweeper.sweepOrphanedBlobs({ dryRun: true });
    const dryIds = new Set((dryRun.candidates ?? []).map(c => c.assetId));
    assert.equal(dryIds.has(intentOnlyId), true);
    assert.equal(dryIds.has(uploadedOrphanId), true);
    assert.equal(dryIds.has(publishedVersions[0]!.artifactAssetId), false, 'Published artifact must never be selected');

    // Execute real sweep -> removes both crashed intents & orphan blob while preserving published artifact + product media + pinned derivatives
    const swept = await sweeper.sweepOrphanedBlobs();
    assert.ok(swept.purged >= 2);
    assert.equal(blobs.has(uploadedOrphanKey), false, 'Orphaned blob from crashed process must be purged');
    const store = new PostgresDesignGenerationStore(database.db);
    assert.equal(await store.findAssetStatusById(intentOnlyId), undefined);
    assert.equal(await store.findAssetStatusById(uploadedOrphanId), undefined);
    assert.equal(await store.findAssetStatusById(publishedVersions[0]!.artifactAssetId), 'ready');
    const publishedArtifactKey = blobs.putKeys.find(k => k.includes(publishedVersions[0]!.artifactAssetId));
    assert.ok(publishedArtifactKey && blobs.has(publishedArtifactKey), 'Published artifact blob must stay intact');
  });

  it('DG-I3C-03: real Python mock worker enforces submission idempotency/conflict, survives response loss and real backend SIGKILL restart without duplicate execution, handles unavailable reconciliation and epoch loss', async () => {
    const blobs = new SharedTempDirBlobStore(join(workDir, 'case-3'));
    const stateFile1 = join(workDir, 'py-worker-1.sqlite');
    let pyWorker = await startPythonMockWorker(stateFile1);
    try {
      const httpWorker = new HttpDesignWorkerAdapter({
        baseUrl: `http://127.0.0.1:${pyWorker.port}`,
        expectedHostname: '127.0.0.1',
        bearerToken: WORKER_TOKEN,
        allowLoopbackHttp: true,
      });

      // 3a. Direct Python worker idempotent replay vs conflicting payload under same attemptId
      const caps = await httpWorker.getCapabilities();
      const profile = caps.profiles[0]!;
      const attemptDirect = `att_${randomUUID().replace(/-/g, '')}`;
      const refSha = sha256Hex(sampleJpeg);
      const staged = await httpWorker.stageReference({
        attemptId: attemptDirect,
        slot: 1,
        workerEpoch: caps.workerEpoch,
        sha256: refSha,
        mime: 'image/jpeg',
        bytes: new Uint8Array(sampleJpeg),
      });
      const baseReq: Omit<DesignWorkerRequest, 'requestDigest'> = {
        protocol: 'design-worker.v1',
        attemptId: attemptDirect,
        generationId: randomUUID(),
        slotId: randomUUID(),
        effectiveRole: 'hero',
        specDigest: 'a'.repeat(64),
        expectedWorkerEpoch: caps.workerEpoch,
        profileId: profile.id,
        workflowDigest: profile.workflowDigest,
        modelDigest: profile.modelDigest,
        prompt: 'Clinical serum hero studio photograph.',
        inference: { width: 1024, height: 1024, seed: 42, steps: 4, guidance: 1, sampler: 'euler', scheduler: 'flux2' },
        references: [staged.staged],
        deadlineAt: new Date(Date.now() + 120_000).toISOString(),
      };
      const req1: DesignWorkerRequest = { ...baseReq, requestDigest: workerRequestDigest(baseReq) };
      const receipt1 = await httpWorker.submitJob({ workerEpoch: caps.workerEpoch, request: req1 });
      const receiptReplay = await httpWorker.submitJob({ workerEpoch: caps.workerEpoch, request: req1 });
      assert.equal(receiptReplay.remoteId, receipt1.remoteId, 'Identical replay must deduplicate to exact same remoteId');

      const conflictBase = { ...baseReq, prompt: 'DIFFERENT conflicting prompt under same attemptId.' };
      const reqConflict: DesignWorkerRequest = { ...conflictBase, requestDigest: workerRequestDigest(conflictBase) };
      await assert.rejects(
        () => httpWorker.submitJob({ workerEpoch: caps.workerEpoch, request: reqConflict }),
        (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_CONFLICT',
      );

      // 3b. Worker accepts submission, HTTP response dropped -> orchestrator reconciles via readJob with 0 duplicate attempts
      {
        const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
        let droppedOnce = false;
        let submitCalls = 0;
        const dropRespWorker: DesignWorkerPort = {
          getHealth: () => httpWorker.getHealth(),
          getCapabilities: () => httpWorker.getCapabilities(),
          stageReference: (i) => httpWorker.stageReference(i),
          async submitJob(i) {
            submitCalls += 1;
            const accepted = await httpWorker.submitJob(i);
            if (!droppedOnce) {
              droppedOnce = true;
              throw new DesignWorkerError('WORKER_UNAVAILABLE', 'Simulated TCP drop after worker 202', true);
            }
            return accepted;
          },
          readJob: (i) => httpWorker.readJob(i),
          cancelJob: (i) => httpWorker.cancelJob(i),
          readOutput: (i) => httpWorker.readOutput(i),
        };
        const orch = new DesignJobOrchestrator(
          new PostgresDesignGenerationStore(database.db),
          new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
            storageEnvironment: 'i3c-test',
            blobProvider: 'local',
          }),
          new DesignAiBaselineAdapter(),
          dropRespWorker,
        );
        await orch.processNext();
        assert.equal(submitCalls, 1, 'Reconciled response loss must NEVER submit a second worker job');
        const store = new PostgresDesignGenerationStore(database.db);
        const attempts = await store.listAttemptsByJob(fixture.jobId);
        assert.equal(attempts.length, 1);
        assert.equal(attempts[0]?.state, 'SUCCEEDED');
        assert.equal((await store.findJobById(fixture.jobId))?.state, 'SUCCEEDED');
      }

      // 3c. REAL backend process crash (SIGKILL) after Python worker accepts job -> restart resumes EXACT attemptId with 0 duplicate submit!
      {
        const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
        const crashed = await spawnCrashChildAndKillOnReady({
          I3C_CRASH_MODE: 'worker-after-accept',
          I3C_DB_URL: dbUri,
          I3C_BLOB_DIR: blobs.rootDir,
          I3C_PROJECT_ID: fixture.projectId,
          I3C_OWNER_ID: OWNER_A,
          I3C_STORAGE_ENV: 'i3c-test',
          I3C_WORKER_URL: `http://127.0.0.1:${pyWorker.port}`,
          I3C_WORKER_TOKEN: WORKER_TOKEN,
        });
        const crashedAttemptId = String(crashed.attemptId);

        let submitCallsAfterRestart = 0;
        const spyWorker: DesignWorkerPort = {
          getHealth: () => httpWorker.getHealth(),
          getCapabilities: () => httpWorker.getCapabilities(),
          stageReference: (i) => httpWorker.stageReference(i),
          async submitJob(i) {
            submitCallsAfterRestart += 1;
            return httpWorker.submitJob(i);
          },
          readJob: (i) => httpWorker.readJob(i),
          cancelJob: (i) => httpWorker.cancelJob(i),
          readOutput: (i) => httpWorker.readOutput(i),
        };
        const restartedOrch = new DesignJobOrchestrator(
          new PostgresDesignGenerationStore(database.db),
          new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
            storageEnvironment: 'i3c-test',
            blobProvider: 'local',
          }),
          new DesignAiBaselineAdapter(),
          spyWorker,
        );

        const recovered = await restartedOrch.recoverInterruptedJobs(new Date(Date.now() + 60 * 60 * 1000));
        assert.equal(recovered, 1);
        // Repeated recovery is idempotent no-op
        assert.equal(await restartedOrch.recoverInterruptedJobs(new Date(Date.now() + 60 * 60 * 1000)), 0);

        const resumed = await restartedOrch.processNext();
        assert.equal(resumed, true);
        assert.equal(submitCallsAfterRestart, 0, 'Restarted backend MUST resume accepted worker attempt without re-submitting');

        const store = new PostgresDesignGenerationStore(database.db);
        const attempts = await store.listAttemptsByJob(fixture.jobId);
        assert.equal(attempts.length, 1);
        assert.equal(attempts[0]?.id, crashedAttemptId);
        assert.equal(attempts[0]?.state, 'SUCCEEDED');
        assert.equal((await store.findJobById(fixture.jobId))?.state, 'SUCCEEDED');
        assert.equal((await store.listAssetVersionsBySlot(fixture.slotId)).length, 1);
      }

      // 3d. Worker unavailable during expired-lease reconciliation -> preserves existing attempt (no duplicate!) and recovers on retry
      {
        const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
        const crashed = await spawnCrashChildAndKillOnReady({
          I3C_CRASH_MODE: 'worker-after-accept',
          I3C_DB_URL: dbUri,
          I3C_BLOB_DIR: blobs.rootDir,
          I3C_PROJECT_ID: fixture.projectId,
          I3C_OWNER_ID: OWNER_A,
          I3C_STORAGE_ENV: 'i3c-test',
          I3C_WORKER_URL: `http://127.0.0.1:${pyWorker.port}`,
          I3C_WORKER_TOKEN: WORKER_TOKEN,
        });
        const origAttemptId = String(crashed.attemptId);

        let workerDown = true;
        let postRecoverySubmits = 0;
        const flakyWorker: DesignWorkerPort = {
          getHealth: () => httpWorker.getHealth(),
          getCapabilities: () => httpWorker.getCapabilities(),
          stageReference: (i) => httpWorker.stageReference(i),
          async submitJob(i) {
            postRecoverySubmits += 1;
            return httpWorker.submitJob(i);
          },
          async readJob(i) {
            if (workerDown) {
              throw new DesignWorkerError('WORKER_UNAVAILABLE', 'Worker temporarily unreachable during reconciliation', true);
            }
            return httpWorker.readJob(i);
          },
          cancelJob: (i) => httpWorker.cancelJob(i),
          readOutput: (i) => httpWorker.readOutput(i),
        };
        const cand = composeDesignGenerationCandidate(database.db, {
          blobStore: blobs,
          blobProvider: 'local',
          storageEnvironment: 'i3c-test',
          ai: new DesignAiBaselineAdapter(),
          worker: flakyWorker,
        });
        const rec = await cand.orchestrator.recoverInterruptedJobs(new Date(Date.now() + 60 * 60 * 1000));
        assert.equal(rec, 1);

        const store = new PostgresDesignGenerationStore(database.db);
        const jobAfterDown = await store.findJobById(fixture.jobId);
        assert.equal(jobAfterDown?.state, 'FAILED_RETRYABLE');
        const attemptsAfterDown = await store.listAttemptsByJob(fixture.jobId);
        assert.equal(attemptsAfterDown[0]?.state, 'RUNNING', 'In-flight attempt must be retained while worker is unreachable');

        // Worker comes back online -> retry resumes exact origAttemptId with 0 duplicate submits!
        workerDown = false;
        await cand.service.retryDesignJob(OWNER_A, fixture.jobId, `retry-3d-${randomUUID()}`);
        await cand.orchestrator.processNext();
        assert.equal(postRecoverySubmits, 0);
        const finalAttempts = await store.listAttemptsByJob(fixture.jobId);
        assert.equal(finalAttempts.length, 1);
        assert.equal(finalAttempts[0]?.id, origAttemptId);
        assert.equal(finalAttempts[0]?.state, 'SUCCEEDED');
        assert.equal((await store.findJobById(fixture.jobId))?.state, 'SUCCEEDED');
      }

      // 3e. Worker restart with fresh SQLite file (identity & epoch lost) -> fails safely to OUTCOME_UNKNOWN, blocks blind retry
      {
        const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
        await spawnCrashChildAndKillOnReady({
          I3C_CRASH_MODE: 'worker-after-accept',
          I3C_DB_URL: dbUri,
          I3C_BLOB_DIR: blobs.rootDir,
          I3C_PROJECT_ID: fixture.projectId,
          I3C_OWNER_ID: OWNER_A,
          I3C_STORAGE_ENV: 'i3c-test',
          I3C_WORKER_URL: `http://127.0.0.1:${pyWorker.port}`,
          I3C_WORKER_TOKEN: WORKER_TOKEN,
        });

        // Restart worker with a brand-new SQLite file (new workerEpoch, previous job identity lost)
        await pyWorker.stop();
        const stateFile2 = join(workDir, 'py-worker-2-fresh.sqlite');
        pyWorker = await startPythonMockWorker(stateFile2);
        const freshWorker = new HttpDesignWorkerAdapter({
          baseUrl: `http://127.0.0.1:${pyWorker.port}`,
          expectedHostname: '127.0.0.1',
          bearerToken: WORKER_TOKEN,
          allowLoopbackHttp: true,
        });
        const cand = composeDesignGenerationCandidate(database.db, {
          blobStore: blobs,
          blobProvider: 'local',
          storageEnvironment: 'i3c-test',
          ai: new DesignAiBaselineAdapter(),
          worker: freshWorker,
        });
        const rec = await cand.orchestrator.recoverInterruptedJobs(new Date(Date.now() + 60 * 60 * 1000));
        assert.equal(rec, 1);

        const store = new PostgresDesignGenerationStore(database.db);
        const attempts = await store.listAttemptsByJob(fixture.jobId);
        assert.equal(attempts[0]?.state, 'OUTCOME_UNKNOWN');
        assert.equal(attempts[0]?.errorCode, 'DESIGN_WORKER_OUTCOME_UNKNOWN');
        await assert.rejects(
          () => cand.service.retryDesignJob(OWNER_A, fixture.jobId, `retry-3e-${randomUUID()}`),
          (err: unknown) => (err as { code?: string }).code === 'DESIGN_WORKER_OUTCOME_UNKNOWN',
        );
      }
    } finally {
      await pyWorker.stop();
    }
  });

  it('DG-I3C-04: concurrent orchestrators claim atomically, expired lease + late stale attempt is fenced, and duplicate finalization is blocked', async () => {
    const blobs = new SharedTempDirBlobStore(join(workDir, 'case-4'));

    // 4a. Two orchestrators competing for the exact same queued job on real PostgreSQL
    {
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const makeOrch = () =>
        new DesignJobOrchestrator(
          new PostgresDesignGenerationStore(database.db),
          new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
            storageEnvironment: 'i3c-test',
            blobProvider: 'local',
          }),
          new DesignAiBaselineAdapter(),
          new MockDesignWorker(),
        );
      const orchA = makeOrch();
      const orchB = makeOrch();
      const [claimedA, claimedB] = await Promise.all([orchA.processNext(), orchB.processNext()]);
      assert.equal(Number(claimedA) + Number(claimedB), 1, 'Exactly one competing orchestrator may claim the job');

      const store = new PostgresDesignGenerationStore(database.db);
      assert.equal((await store.listAttemptsByJob(fixture.jobId)).length, 1);
      assert.equal((await store.listAssetVersionsBySlot(fixture.slotId)).length, 1);
      assert.equal((await store.findJobById(fixture.jobId))?.state, 'SUCCEEDED');
    }

    // 4b. Lease expiration while Orch A is stalled before publish -> Orch B takes over & publishes -> stale Orch A wakes up and is fenced (no duplicate version, stale blob cleaned)
    {
      const fixture = await createReadyCampaignWithSingleHero({ blobStore: blobs });
      const workerShared = new MockDesignWorker();
      const readOutputEntered = deferred<void>();
      const releaseStaleOrchA = deferred<void>();
      let stalledOnce = false;

      const stallingWorkerA: DesignWorkerPort = {
        getHealth: () => workerShared.getHealth(),
        getCapabilities: () => workerShared.getCapabilities(),
        stageReference: (i) => workerShared.stageReference(i),
        submitJob: (i) => workerShared.submitJob(i),
        readJob: (i) => workerShared.readJob(i),
        cancelJob: (i) => workerShared.cancelJob(i),
        async readOutput(i) {
          const out = await workerShared.readOutput(i);
          if (!stalledOnce) {
            stalledOnce = true;
            readOutputEntered.resolve();
            await releaseStaleOrchA.promise;
          }
          return out;
        },
      };

      const orchA = new DesignJobOrchestrator(
        new PostgresDesignGenerationStore(database.db),
        new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
          storageEnvironment: 'i3c-test',
          blobProvider: 'local',
        }),
        new DesignAiBaselineAdapter(),
        stallingWorkerA,
      );
      const orchB = new DesignJobOrchestrator(
        new PostgresDesignGenerationStore(database.db),
        new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobs, {
          storageEnvironment: 'i3c-test',
          blobProvider: 'local',
        }),
        new DesignAiBaselineAdapter(),
        workerShared,
      );

      const runningA = orchA.processNext();
      await readOutputEntered.promise;

      // Lease expires while Orch A is paused -> Orch B recovers & resumes the same accepted worker attempt to completion!
      const recovered = await orchB.recoverInterruptedJobs(new Date(Date.now() + 60 * 60 * 1000));
      assert.equal(recovered, 1);
      assert.equal(await orchB.processNext(), true);

      const store = new PostgresDesignGenerationStore(database.db);
      const versionsAfterB = await store.listAssetVersionsBySlot(fixture.slotId);
      assert.equal(versionsAfterB.length, 1);
      const winningVersionId = versionsAfterB[0]!.id;

      // Now wake stale Orch A: it uploads its own blob, hits publish fencing (lease/attempt mismatch), cleans its stale blob, and leaves Orch B's winning version intact!
      releaseStaleOrchA.resolve();
      await runningA;

      const versionsAfterStaleA = await store.listAssetVersionsBySlot(fixture.slotId);
      assert.equal(versionsAfterStaleA.length, 1, 'Stale orchestrator must NEVER publish a second logical artifact');
      assert.equal(versionsAfterStaleA[0]!.id, winningVersionId);
      assert.equal((await store.findJobById(fixture.jobId))?.state, 'SUCCEEDED');
      const winningAssetId = versionsAfterStaleA[0]!.artifactAssetId;
      const imageKeys4b = blobs.putKeys.filter(
        k => k.includes(fixture.projectId) && k.includes('/design/image/'),
      );
      assert.equal(imageKeys4b.length, 2, 'Expected both winning Orch B and fenced stale Orch A uploads');
      const winningKey = imageKeys4b.find(k => k.includes(winningAssetId));
      const staleKeys = imageKeys4b.filter(k => !k.includes(winningAssetId));
      assert.equal(staleKeys.length, 1);
      assert.ok(winningKey && blobs.has(winningKey), 'Winning published blob must remain intact');
      for (const staleKey of staleKeys) {
        assert.equal(blobs.has(staleKey), false, 'Fenced stale attempt blob must be cleaned up');
      }
    }
  });

  it('DG-I3C-05: DELETE /api/v1/product-media/:mediaId returns 409 MEDIA_IN_USE for pinned media, handles pin-vs-delete race, preserves ownership/404, and keeps unrelated DB errors at 500', async () => {
    // Use real Fastify app wired with real PostgresProductMediaStore + SharedTempDirBlobStore
    const blobs = new SharedTempDirBlobStore(join(workDir, 'case-5'));
    const httpApp = await composeApp({
      database,
      env: {
        NODE_ENV: 'test',
        AUTH_MODE: 'dev',
        RECUT_DEV_TOKEN: TOKEN_A,
        RECUT_AI_PROVIDER: 'fake',
        RECUT_SCRIPT_PROVIDER: 'fake',
        RECUT_MEDIA_STORAGE: 'memory',
        SWAGGER_ENABLED: 'false',
      },
      verifier,
      logger: false,
    });
    try {
      const projRes = await httpApp.app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: { authorization: `Bearer ${TOKEN_A}`, 'idempotency-key': `i3c-5-proj-${randomUUID()}` },
        payload: { name: 'I3C Pinned Delete Project' },
      });
      assert.equal(projRes.statusCode, 201);
      const projectId = (projRes.json() as { id: string }).id;
      await httpApp.app.inject({
        method: 'PUT',
        url: `/api/v1/projects/${projectId}/product`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
        payload: {
          name: 'Pinned Serum',
          brand: 'Lumina',
          category: 'Skincare',
          description: 'Serum kiểm thử xóa media.',
          benefits: [],
          ingredients: [],
          claims: [],
        },
      });

      const uploadOne = async (name: string) => {
        const up = await httpApp.productMediaService.upload(OWNER_A, projectId, {
          idempotencyKey: `up-${randomUUID()}`,
          bytes: sampleJpeg,
          originalFilename: name,
          role: 'gallery',
        });
        return up.media.id;
      };

      const pinnedMediaId = await uploadOne('pinned.jpg');
      const unpinnedMediaId = await uploadOne('unpinned.jpg');

      const ensureRes = await httpApp.app.inject({
        method: 'PUT',
        url: `/api/v1/projects/${projectId}/design-campaign`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
        payload: {},
      });
      assert.equal(ensureRes.statusCode, 201);
      const camp = ensureRes.json<DesignCampaignView>();
      const patchRes = await httpApp.app.inject({
        method: 'PATCH',
        url: `/api/v1/design-campaigns/${camp.draft.id}`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
        payload: {
          expectedRevision: camp.draft.revision,
          referenceIds: [pinnedMediaId],
          primaryMediaId: pinnedMediaId,
        },
      });
      assert.equal(patchRes.statusCode, 200);

      // 5a. Pinned media -> HTTP 409 MEDIA_IN_USE, DB row + blob completely intact
      const delPinned = await httpApp.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${pinnedMediaId}`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(delPinned.statusCode, 409, delPinned.body);
      const errBody = delPinned.json() as { code: string; message: string; details: Record<string, unknown>; requestId: string };
      assert.equal(errBody.code, 'MEDIA_IN_USE');
      assert.ok(errBody.requestId);

      // Confirm pinned media is still readable via authenticated GET /content (blob untouched!)
      const getPinned = await httpApp.app.inject({
        method: 'GET',
        url: `/api/v1/product-media/${pinnedMediaId}/content`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(getPinned.statusCode, 200);
      assert.equal(sha256Hex(getPinned.rawPayload), sha256Hex(sampleJpeg));

      // 5b. Unpinned media -> HTTP 204, cleanly removed
      const delUnpinned = await httpApp.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${unpinnedMediaId}`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(delUnpinned.statusCode, 204);

      // 5c. Unauthorized (401), cross-owner (404), missing media (404)
      const delNoAuth = await httpApp.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${pinnedMediaId}`,
      });
      assert.equal(delNoAuth.statusCode, 401);

      const delOtherOwner = await httpApp.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${pinnedMediaId}`,
        headers: { authorization: `Bearer ${TOKEN_B}` },
      });
      assert.equal(delOtherOwner.statusCode, 404);

      const delMissing = await httpApp.app.inject({
        method: 'DELETE',
        url: `/api/v1/product-media/${randomUUID()}`,
        headers: { authorization: `Bearer ${TOKEN_A}` },
      });
      assert.equal(delMissing.statusCode, 404);

      // 5d. Concurrent campaign pin vs delete race -> never HTTP 500, always consistent
      const raceMediaId = await uploadOne('race.jpg');
      const currentCamp = (
        await httpApp.app.inject({
          method: 'GET',
          url: `/api/v1/projects/${projectId}/design-campaign`,
          headers: { authorization: `Bearer ${TOKEN_A}` },
        })
      ).json<DesignCampaignView>();
      const [pinRaceRes, delRaceRes] = await Promise.all([
        httpApp.app.inject({
          method: 'PATCH',
          url: `/api/v1/design-campaigns/${currentCamp.draft.id}`,
          headers: { authorization: `Bearer ${TOKEN_A}` },
          payload: {
            expectedRevision: currentCamp.draft.revision,
            referenceIds: [raceMediaId],
            primaryMediaId: raceMediaId,
          },
        }),
        httpApp.app.inject({
          method: 'DELETE',
          url: `/api/v1/product-media/${raceMediaId}`,
          headers: { authorization: `Bearer ${TOKEN_A}` },
        }),
      ]);
      assert.notEqual(delRaceRes.statusCode, 500, `Race must never produce 500: ${delRaceRes.body}`);
      assert.ok(delRaceRes.statusCode === 204 || delRaceRes.statusCode === 409);
      if (pinRaceRes.statusCode === 200) {
        assert.equal(delRaceRes.statusCode, 409);
      }

      // 5e. Unrelated DB failure during delete -> NOT falsely mapped to 409 (propagates as non-409 error)
      const realPmStore = new PostgresProductMediaStore(database.db);
      const unrelatedFailStore = new Proxy(realPmStore, {
        get(target, prop, receiver) {
          if (prop === 'transaction') {
            return async () => {
              throw Object.assign(new Error('57P01: database connection terminated'), { code: '57P01' });
            };
          }
          const val = Reflect.get(target, prop, receiver) as unknown;
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
      const failSvc = new ProductMediaService(unrelatedFailStore, blobs, new SharpImageInspector(), {
        blobProvider: 'local',
      });
      await assert.rejects(
        () => failSvc.delete(OWNER_A, pinnedMediaId),
        (err: unknown) => (err as { code?: string }).code === '57P01',
      );
    } finally {
      await httpApp.app.close();
    }
  });
});
