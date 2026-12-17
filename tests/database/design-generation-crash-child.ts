import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import {
  DesignAiBaselineAdapter,
  DesignJobOrchestrator,
  DesignMediaAdapter,
  HttpDesignWorkerAdapter,
  PostgresDesignGenerationStore,
  sha256Hex,
  type DesignWorkerPort,
} from '../../server/src/modules/design-generation';
import { createPendingDesignAssetIntent } from '../../server/src/modules/design-generation/application/use-cases/asset-intent-reconciler';
import {
  MediaBlobNotFoundError,
  type MediaBlobStore,
  type StoredBlob,
} from '../../server/src/modules/product-media';
import { PostgresProductMediaStore } from '../../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store';

/**
 * Simple OS-temp-directory MediaBlobStore shared between parent test and killed child process
 * to simulate cross-process external blob storage durability without making live cloud calls.
 */
class SharedTempDirBlobStore implements MediaBlobStore {
  constructor(private readonly rootDir: string) {}

  private pathFor(key: string): string {
    return join(this.rootDir, `${Buffer.from(key, 'utf8').toString('hex')}.bin`);
  }

  async put(key: string, bytes: Buffer, mediaType: string): Promise<StoredBlob> {
    const file = this.pathFor(key);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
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
    rmSync(this.pathFor(key), { force: true });
  }
}

async function waitForever(): Promise<never> {
  await new Promise(() => undefined);
  throw new Error('unreachable');
}

async function main(): Promise<void> {
  const mode = process.env.I3C_CRASH_MODE ?? '';
  const dbUrl = process.env.I3C_DB_URL ?? '';
  const blobDir = process.env.I3C_BLOB_DIR ?? '';
  const projectId = process.env.I3C_PROJECT_ID ?? '';
  const ownerId = process.env.I3C_OWNER_ID ?? '';
  const storageEnv = process.env.I3C_STORAGE_ENV ?? 'i3c-crash';

  if (!mode || !dbUrl || !blobDir) {
    throw new Error('Missing I3C_CRASH_MODE, I3C_DB_URL, or I3C_BLOB_DIR.');
  }

  const database = createDatabaseContext({
    connectionString: dbUrl,
    poolMax: 4,
    idleTimeoutMs: 5_000,
    statementTimeoutMs: 20_000,
  });
  const blobStore = new SharedTempDirBlobStore(blobDir);
  const store = new PostgresDesignGenerationStore(database.db);
  const media = new DesignMediaAdapter(new PostgresProductMediaStore(database.db), blobStore, {
    storageEnvironment: storageEnv,
    blobProvider: 'local',
  });

  if (mode === 'intent-before-upload' || mode === 'upload-before-publish') {
    const pngBytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 120, g: 160, b: 190 } },
    })
      .png()
      .toBuffer();
    const sha = sha256Hex(pngBytes);
    const createdAt = new Date(Date.now() - 30 * 60 * 1000); // older than 15m pending threshold

    const intent = await createPendingDesignAssetIntent({
      store,
      media,
      projectId,
      uploadedBy: ownerId,
      blobKind: 'IMAGE',
      assetKind: 'design-artifact',
      mimeType: 'image/png',
      sizeBytes: pngBytes.byteLength,
      width: 32,
      height: 32,
      sha256: sha,
      operationId: `crash_${randomUUID().slice(0, 8)}`,
      createdAt,
    });

    if (mode === 'upload-before-publish') {
      await media.storePrivateBlob({
        projectId,
        kind: 'IMAGE',
        mime: 'image/png',
        bytes: new Uint8Array(pngBytes),
        expectedSha256: sha,
        storageKey: intent.storageKey,
      });
    }

    process.stdout.write(`CRASH_READY:${JSON.stringify({ assetId: intent.assetId, storageKey: intent.storageKey })}\n`);
    await waitForever();
  }

  if (mode === 'worker-after-accept') {
    const workerUrl = process.env.I3C_WORKER_URL ?? '';
    const workerToken = process.env.I3C_WORKER_TOKEN ?? '';
    const rawWorker = new HttpDesignWorkerAdapter({
      baseUrl: workerUrl,
      expectedHostname: '127.0.0.1',
      bearerToken: workerToken,
      allowLoopbackHttp: true,
    });

    const crashingWorker: DesignWorkerPort = {
      getHealth: () => rawWorker.getHealth(),
      getCapabilities: () => rawWorker.getCapabilities(),
      stageReference: (input) => rawWorker.stageReference(input),
      async submitJob(input) {
        const receipt = await rawWorker.submitJob(input);
        // Let the orchestrator persist RUNNING + workerRemoteId, then stall right before readJob so parent SIGKILLs us!
        return receipt;
      },
      async readJob(input) {
        process.stdout.write(
          `CRASH_READY:${JSON.stringify({ attemptId: input.attemptId, workerEpoch: input.workerEpoch })}\n`,
        );
        await waitForever();
        return rawWorker.readJob(input);
      },
      cancelJob: (input) => rawWorker.cancelJob(input),
      readOutput: (input) => rawWorker.readOutput(input),
    };

    const orchestrator = new DesignJobOrchestrator(
      store,
      media,
      new DesignAiBaselineAdapter(),
      crashingWorker,
    );
    await orchestrator.processNext();
    await database.close();
    return;
  }

  throw new Error(`Unknown I3C_CRASH_MODE: ${mode}`);
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
  process.exit(1);
});
