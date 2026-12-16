import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import mockProfileDoc from '../ai/design-worker/mock-profile.json';
import { designDigest, validateDesign, type WorkerProfile } from '../ai/src/design-generation/contract';
import { prepareDesignCampaign } from '../ai/src/design-generation/prepare-campaign';
import { SharpReferenceProcessor } from '../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';
import { createDesignWorkerHttpClient } from '../server/src/modules/design-generation/adapters/outbound/worker/design-worker-http-client';
import { selectVerifiedWorkerProfile } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-capabilities';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import { buildCanonicalWorkerRequest } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-request';
import { buildAvailableReferenceHandoff } from '../server/src/modules/design-generation/domain/media';

const SYNTH_TOKEN = 'synth-parity-mock-token-0123456789abcd';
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
      rejectPort(new Error(`Mock worker startup timed out: ${stderr}`));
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
      rejectPort(new Error(`Mock worker exited early (${code}): ${stderr}`));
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

test('DG-WK-PARITY-01 (SIMULATED) runs S7.3 normalizer -> S7.2 dynamic planner -> S7.4A TS client against real Python mock Worker', async () => {
  const base = await realpath(tmpdir());
  const workDir = await mkdtemp(join(base, 'recut-dg-s74a-parity-'));
  const statePath = join(workDir, 'sim-worker.sqlite');
  const mockWorker = await startSimulatedPythonMockWorker(statePath);

  try {
    const client = createDesignWorkerHttpClient({
      url: `http://127.0.0.1:${mockWorker.port}`,
      token: SYNTH_TOKEN,
      allowLoopbackHttp: true,
    });

    // 1 & 2. Health + Capabilities + pinned profile check (explicitly SIMULATED mock-* runtime).
    const health = await client.health();
    const caps = await client.capabilities();
    const expectedProfile = validateDesign<WorkerProfile>('Profile', mockProfileDoc.capabilities, 'worker');
    const verifiedProfile = selectVerifiedWorkerProfile(health, caps, {
      profileId: expectedProfile.id,
      modelDigest: expectedProfile.modelDigest,
      workflowDigest: expectedProfile.workflowDigest,
      requiredSize: { width: 1024, height: 1024 },
      requiredCancellation: 'QUEUED',
    });
    assert.ok(verifiedProfile.runtimeRevision.startsWith('mock-'), 'Must be explicitly SIMULATED mock worker');

    // Normalize synthetic product photo via S7.3 SharpReferenceProcessor.
    const processor = new SharpReferenceProcessor();
    const rawPhoto = await sharp({
      create: { width: 256, height: 256, channels: 3, background: { r: 220, g: 205, b: 190 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();
    const derivative = await processor.normalizeReference({
      bytes: rawPhoto,
      declaredMime: 'image/jpeg',
      limits: {
        maxReferenceBytes: verifiedProfile.maxReferenceBytes,
        maxReferenceDimension: 4096,
      },
    });
    const refHandoff = buildAvailableReferenceHandoff('drv_sim_01', derivative, {
      mediaId: 'media_sim_01',
      sha256: derivative.sha256,
      roles: ['FRONT'] as ('FRONT')[],
      identityMatch: 'MATCH',
      quality: 'USABLE',
      evidence: [],
    });

    // Compile dynamic spec via S7.2 prepareDesignCampaign().
    const settings = {
      themeId: 'clinical-science' as const,
      requestedRoles: ['hero' as const],
      includeContent: false,
      locale: 'vi-VN' as const,
      platform: 'instagram' as const,
      objective: 'awareness' as const,
    };
    const snap = designDigest({ brand: 'Solis Botanics', name: 'Barrier Moisturizer Jar', settings });
    const prepared = prepareDesignCampaign({
      context: {
        generationId: 'gen_sim_parity_01',
        snapshotDigest: snap,
        visualProfileId: 'vp_sim_01',
        visualFacts: [],
        approvedFacts: [],
        settings,
        profile: {
          id: 'prof_sim_01',
          projectId: 'proj_sim_01',
          productId: 'prd_sim_01',
          version: 1,
          status: 'approved',
          confirmedAt: '2026-12-16T00:00:00Z',
          facts: {
            brand: 'Solis Botanics',
            name: 'Barrier Moisturizer Jar',
            category: 'Skincare',
            productType: 'moisturizer jar',
            summary: 'Synthetic parity test moisturizer jar.',
            benefits: [],
            usps: [],
            ingredients: [],
            claims: [],
            useCases: [],
            evidence: [],
            missingFields: [],
          },
          provenance: {
            provider: 'baseline',
            modelVersion: 'fixture',
            promptVersion: 'v1',
            configurationVersion: 'v1',
            inputDigest: snap,
            simulated: true,
            createdAt: '2026-12-16T00:00:00Z',
          },
        },
      },
      references: [refHandoff],
      primaryMediaId: 'media_sim_01',
      profile: expectedProfile,
      sampling: mockProfileDoc.settings,
    });

    // 3. Stage reference on Python mock Worker.
    const attemptId = 'ts_parity_attempt_01';
    const stageReceipt = await client.stageReference({
      attemptId,
      workerEpoch: caps.workerEpoch,
      slot: 1,
      bytes: derivative.bytes,
      mime: derivative.mime,
      sha256: derivative.sha256,
      profile: verifiedProfile,
    });

    // 4. Build canonical RFC 8785 Request and submit via PUT /worker/v1/jobs/{attemptId}.
    const built = buildCanonicalWorkerRequest({
      spec: prepared.slots[0]!.spec,
      stagedReferences: [stageReceipt.staged],
      profile: verifiedProfile,
      attemptId,
      workerEpoch: caps.workerEpoch,
      deadlineAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const receipt = await client.submitJob({ request: built.request, workerEpoch: caps.workerEpoch });
    assert.equal(receipt.requestDigest, built.request.requestDigest);

    // 5. Same-attempt idempotent replay returns identical receipt.
    const replayed = await client.replaySameAttempt({ request: built.request, workerEpoch: caps.workerEpoch });
    assert.deepEqual(replayed, receipt);

    // 6. Poll GET /worker/v1/jobs/{attemptId} until SUCCEEDED.
    let finalStatus = await client.getJob({ attemptId, workerEpoch: caps.workerEpoch, expectedReceipt: receipt });
    const deadline = Date.now() + 10_000;
    while ((finalStatus.state === 'QUEUED' || finalStatus.state === 'RUNNING') && Date.now() < deadline) {
      await new Promise(resolveDelay => setTimeout(resolveDelay, 100));
      finalStatus = await client.getJob({ attemptId, workerEpoch: caps.workerEpoch, expectedReceipt: receipt });
    }
    assert.equal(finalStatus.state, 'SUCCEEDED');

    // 7. Retrieve and verify 1024x1024 SIMULATED PNG via S7.3 verifyGeneratedPngBytes().
    const verifiedPng = await client.retrieveOutput({
      attemptId,
      workerEpoch: caps.workerEpoch,
      output: finalStatus.output,
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: verifiedProfile.maxOutputBytes,
    });
    assert.equal(verifiedPng.mime, 'image/png');
    assert.equal(verifiedPng.width, 1024);
    assert.equal(verifiedPng.height, 1024);
    assert.equal(verifiedPng.sha256, finalStatus.output.sha256);

    // 8. Cancel on completed job returns 409 WORKER_NOT_CANCELLABLE from Python Worker.
    await assert.rejects(
      client.cancelJob({ attemptId, workerEpoch: caps.workerEpoch }),
      (err: unknown) => err instanceof DesignWorkerError && err.remoteCode === 'WORKER_NOT_CANCELLABLE',
    );
  } finally {
    await mockWorker.stop();
    await rm(workDir, { recursive: true, force: true });
  }
});
