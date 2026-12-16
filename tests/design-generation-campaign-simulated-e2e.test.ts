import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import mockProfileDoc from '../ai/design-worker/mock-profile.json';
import { validateDesign, type WorkerProfile } from '../ai/src/design-generation/contract';
import { BaselineAiPreparationAdapter } from '../server/src/modules/design-generation/adapters/outbound/ai/baseline-preparation-adapter';
import { SharpReferenceProcessor } from '../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';
import {
  InMemoryCampaignJobRepository,
  InProcessWorkerLease,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/in-memory-campaign-store';
import { openLocalDesignArtifactStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-artifact-store';
import { openLocalProductMediaBlobStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-product-media-blob-store';
import { createDesignWorkerHttpClient } from '../server/src/modules/design-generation/adapters/outbound/worker/design-worker-http-client';
import { selectVerifiedWorkerProfile } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-capabilities';
import { createCampaignGeneration } from '../server/src/modules/design-generation/application/campaign/create-generation';
import { createDesignCampaignDispatchActor } from '../server/src/modules/design-generation/application/campaign/execute-campaign';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';
import {
  InMemoryDesignArtifactRepository,
  makeReferenceMetadata,
  makeSyntheticJpeg,
  makeSyntheticProductContext,
} from './design-generation-campaign-fixtures.test';

const SYNTH_TOKEN = 'synth-s74b-sim-e2e-token-0123456789ab';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

async function startSimulatedPythonMockWorker(stateFile: string): Promise<{
  readonly port: number;
  stop(): Promise<void>;
}> {
  const child = spawn('python', ['-B', RUNTIME_PY, 'mock', '--state', stateFile, '--port', '0'], {
    env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const port = await new Promise<number>((resolvePort, rejectPort) => {
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill();
      rejectPort(new Error(`Simulated mock worker timed out: ${stderr}`));
    }, 15_000);

    void (async () => {
      for await (const chunk of child.stdout) {
        stdout += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
        const match = /SIMULATED worker on loopback port (\d+)/.exec(stdout);
        if (match) {
          clearTimeout(timer);
          resolvePort(Number(match[1]));
          break;
        }
      }
    })();
    void (async () => {
      for await (const chunk of child.stderr) {
        stderr += (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)).toString('utf8');
      }
    })();
    child.on('exit', code => {
      clearTimeout(timer);
      rejectPort(new Error(`Simulated mock worker exited early (${code}): ${stderr}`));
    });
  });

  return {
    port,
    async stop(): Promise<void> {
      if (child.exitCode !== null) return;
      child.kill();
      await new Promise<void>(done => {
        const force = setTimeout(() => {
          child.kill('SIGKILL');
          done();
        }, 5_000);
        child.once('exit', () => {
          clearTimeout(force);
          done();
        });
      });
    },
  };
}

test('DG-CAMP-SIM-E2E-01 (SIMULATED) runs multi-asset campaign end-to-end through S7.2 + S7.3 + S7.4A + S7.4B against real Python mock Worker', async () => {
  const base = await realpath(tmpdir());
  const workDir = await mkdtemp(join(base, 'recut-dg-s74b-sim-e2e-'));
  const uploadRoot = join(workDir, 'uploads');
  const artifactRoot = join(workDir, 'artifacts');
  await mkdir(uploadRoot, { recursive: true });
  await mkdir(artifactRoot, { recursive: true });
  const statePath = join(workDir, 'sim-worker.sqlite');
  const mockWorker = await startSimulatedPythonMockWorker(statePath);

  try {
    // 1. Connect real S7.4A TypeScript DesignWorkerHttpClient to real SIMULATED Python Worker.
    const workerClient = createDesignWorkerHttpClient({
      url: `http://127.0.0.1:${mockWorker.port}`,
      token: SYNTH_TOKEN,
      allowLoopbackHttp: true,
    });
    const health = await workerClient.health();
    const caps = await workerClient.capabilities();
    const expectedProfile = validateDesign<WorkerProfile>('Profile', mockProfileDoc.capabilities, 'worker');
    const verifiedProfile = selectVerifiedWorkerProfile(health, caps, {
      profileId: expectedProfile.id,
      modelDigest: expectedProfile.modelDigest,
      workflowDigest: expectedProfile.workflowDigest,
      requiredSize: { width: 1024, height: 1024 },
      requiredCancellation: 'QUEUED',
    });
    assert.ok(verifiedProfile.runtimeRevision.startsWith('mock-'), 'Must explicitly verify SIMULATED mock runtime');

    // 2. Store synthetic uploaded product image in external LocalProductMediaBlobStore.
    const blobStore = await openLocalProductMediaBlobStore({ root: uploadRoot });
    const rawPhoto = await makeSyntheticJpeg(175, 205, 225, 320);
    const rawSha = sha256Hex(rawPhoto);
    const projectId = '11111111-1111-4111-8111-111111111111';
    const mediaId = '22222222-2222-4222-8222-222222222222';
    const blobKey = `recut/dev/${projectId}/${mediaId}`;
    await blobStore.put(blobKey, rawPhoto, 'image/jpeg');

    const mediaReader = {
      async readOwnedMedia(input: { ownerUserId: string; projectId: string; mediaId: string }) {
        if (input.ownerUserId !== 'owner-sim' || input.projectId !== projectId || input.mediaId !== mediaId) {
          return undefined;
        }
        const bytes = await blobStore.get(blobKey, 'image/jpeg');
        return {
          mediaId,
          assetId: mediaId,
          projectId,
          mime: 'image/jpeg' as const,
          sha256: rawSha,
          sizeBytes: bytes.byteLength,
          bytes,
        };
      },
    };

    // 3. Wire S7.2 + S7.3 + S7.4A + S7.4B together (all in external os.tmpdir()).
    const artifactStore = await openLocalDesignArtifactStore({ root: artifactRoot });
    const artifactRepository = new InMemoryDesignArtifactRepository();
    const repository = new InMemoryCampaignJobRepository();
    const lease = new InProcessWorkerLease();
    const aiPreparation = new BaselineAiPreparationAdapter();
    const referenceProcessor = new SharpReferenceProcessor();

    const requestedRoles = ['hero', 'packaging', 'lifestyle', 'artistic'] as const;
    const created = await createCampaignGeneration(
      {
        repository,
        mediaReader,
        referenceProcessor,
        artifactStore,
        artifactRepository,
        aiPreparation,
      },
      {
        ownerUserId: 'owner-sim',
        projectId,
        campaignId: 'camp_sim_e2e_01',
        idempotencyKey: 'idem-sim-e2e-01',
        themeId: 'clinical-science',
        requestedRoles,
        primaryMediaId: mediaId,
        context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles }),
        mediaReferences: [
          {
            mediaId,
            metadata: makeReferenceMetadata({ mediaId, sha256: rawSha, roles: ['FRONT'] }),
          },
        ],
        acknowledgedFallbackRoles: ['packaging'],
        profile: verifiedProfile,
        sampling: mockProfileDoc.settings,
      },
    );
    assert.equal(created.replayed, false);
    assert.equal(created.state.slots.length, 4);

    // 4. Execute sequentially via DispatchActor-compatible actor against real SIMULATED Python Worker.
    const actor = createDesignCampaignDispatchActor({
      repository,
      artifactStore,
      artifactRepository,
      aiPreparation,
      worker: workerClient,
      lease,
      holderId: 'sim-e2e-actor',
      pollIntervalMs: 50,
    });
    await actor.handle();

    // 5. Verify final persisted campaign state, 4x 1024x1024 PNGs on external disk, and recorded asset rows.
    const finalState = (await repository.findOwnedJob(created.state.jobId, 'owner-sim'))!;
    assert.equal(finalState.dbStatus, 'SUCCEEDED');
    assert.equal(finalState.outcome, 'COMPLETED');
    assert.deepEqual(
      finalState.slots.map(s => `${s.requestedRole}->${s.effectiveRole}:${s.phase}`),
      [
        'hero->hero:COMPLETED',
        'packaging->alternate-hero:COMPLETED',
        'lifestyle->lifestyle:COMPLETED',
        'artistic->artistic:COMPLETED',
      ],
    );

    for (const slot of finalState.slots) {
      assert.ok(slot.artifactId && slot.artifactStorageKey && slot.artifactSha256);
      assert.ok(slot.receipt && slot.remoteOutput);
      const pngBytes = await artifactStore.get(slot.artifactStorageKey, {
        expectedSha256: slot.artifactSha256,
        expectedSizeBytes: slot.artifactSizeBytes,
      });
      const meta = await sharp(pngBytes).metadata();
      assert.equal(meta.format, 'png');
      assert.equal(meta.width, 1024);
      assert.equal(meta.height, 1024);
      const dbRow = await artifactRepository.findOwnedArtifact(slot.artifactId, 'owner-sim');
      assert.ok(dbRow);
      assert.equal(dbRow.storageProvider, 'local');
      assert.equal(dbRow.metadata.namespace, 'design-generation');
      assert.equal(dbRow.metadata.kind, 'generated-asset');
    }
  } finally {
    await mockWorker.stop();
    await rm(workDir, { recursive: true, force: true });
  }
});
