import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  canonicalDigest,
  DesignAiBaselineAdapter,
  DesignAiDigestCache,
  GuardedDesignAiCapabilities,
  HttpDesignWorkerAdapter,
  sha256Hex,
  specDigest,
  textDigest,
  verifyGeneratedPngBytes,
  workerRequestDigest,
  type CampaignPlannerInput,
  type CompilerInput,
  type DesignWorkerRequest,
  type DesignWorkerStatus,
} from '../server/src/modules/design-generation';

const PY_WORKER_TOKEN = 'recut-design-python-worker-e2e-token-123456';
const RUNTIME_PY = resolve('ai/design-worker/runtime.py');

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
      RUNTIME_PY,
      'mock',
      '--state',
      stateFile,
      '--port',
      '0',
    ],
    {
      env: { ...process.env, RECUT_DESIGN_WORKER_TOKEN: PY_WORKER_TOKEN },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  const port = await new Promise<number>((resolvePort, rejectPort) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void terminateProcessTree(child);
      rejectPort(new Error(`Python mock worker startup timeout. stderr=${stderr}`));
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
      rejectPort(new Error(`Python mock worker exited prematurely (code=${String(code)}). stderr=${stderr}`));
    });
  });

  return {
    port,
    stop: () => terminateProcessTree(child),
  };
}

describe('Unified Design Generation AI + Python FLUX Worker E2E', () => {
  it('DG-AI-REAL-01: DesignAiBaselineAdapter integrates real ai/src/design-generation planner + compiler behind GuardedDesignAiCapabilities', async () => {
    const fixedNow = new Date('2026-12-16T12:00:00.000Z');
    const baseline = new DesignAiBaselineAdapter({ clock: () => fixedNow });
    const cache = new DesignAiDigestCache();
    const guarded = new GuardedDesignAiCapabilities(baseline, { mode: 'fake', cache });

    const generationId = randomUUID();
    const projectId = randomUUID();
    const heroSlotId = randomUUID();
    const packagingSlotId = randomUUID();
    const productId = randomUUID();
    const profileId = randomUUID();
    const visualProfileId = randomUUID();
    const analysisId = randomUUID();
    const factId = randomUUID();
    const mediaId = randomUUID();
    const derivAssetId = randomUUID();
    const refSha = 'a'.repeat(64);
    const inputSnapWithoutDigest = {
      generationId,
      profile: {
        id: profileId,
        projectId,
        productId,
        version: 1,
        status: 'approved' as const,
        facts: {
          name: 'Discoloration Correcting Serum',
          brand: 'Good Molecules',
          category: 'Skincare' as const,
          summary: 'Lightweight facial serum in an amber dropper bottle.',
          benefits: ['Even-looking skin tone'],
          usps: ['Targeted tone-evening formula'],
          ingredients: ['Tranexamic Acid', 'Niacinamide'],
          claims: [],
          useCases: ['Daily evening skincare'],
          evidence: [],
          missingFields: [],
        },
        confirmedAt: fixedNow.toISOString(),
        provenance: {
          provider: 'mock',
          modelVersion: 'mock-vlm-v1',
          promptVersion: 'v1',
          configurationVersion: 'cfg_1',
          inputDigest: 'b'.repeat(64),
          simulated: true,
          createdAt: fixedNow.toISOString(),
        },
      },
      visualProfileId,
      visualFacts: [
        { factId, field: 'container' as const, value: 'Amber glass dropper bottle' },
      ],
      approvedFacts: [
        {
          factId,
          field: 'container' as const,
          value: 'Amber glass dropper bottle',
        },
      ],
      settings: {
        themeId: 'botanical-editorial' as const,
        requestedRoles: ['hero', 'packaging'] as const,
        includeContent: true,
        locale: 'vi-VN' as const,
        platform: 'instagram' as const,
        objective: 'awareness' as const,
      },
    };
    const context = {
      ...inputSnapWithoutDigest,
      snapshotDigest: canonicalDigest(inputSnapWithoutDigest),
    };

    const planInputWithoutDigest: Omit<CampaignPlannerInput, 'inputDigest'> = {
      context,
      theme: {
        themeId: 'botanical-editorial',
        themeRevision: 1,
        mood: 'Soft garden daylight editorial',
        palette: ['#F5E9D6', '#8DA07B', '#4F5D46'],
        materials: ['cream limestone', 'sheer linen'],
        lighting: 'Warm indirect morning daylight with dappled foliage',
        composition: 'Upright product anchor with organic natural framing',
      },
      slots: [
        { slotId: heroSlotId, requestedRole: 'hero', effectiveRole: 'hero' },
        { slotId: packagingSlotId, requestedRole: 'packaging', effectiveRole: 'alternate-hero' },
      ],
      referenceCoverage: ['FRONT'],
    };

    const planned = await guarded.planCampaign(
      { ...planInputWithoutDigest, inputDigest: canonicalDigest(planInputWithoutDigest) },
      { ownerScope: randomUUID() },
    );

    assert.equal(planned.provenance.provider, 'baseline');
    assert.equal(planned.plan.assets.length, 2);
    assert.equal(planned.plan.assets[0]?.slotId, heroSlotId);
    assert.equal(planned.plan.assets[1]?.slotId, packagingSlotId);
    assert.equal(planned.plan.assets[1]?.requestedRole, 'packaging');
    assert.equal(planned.plan.assets[1]?.effectiveRole, 'alternate-hero');

    const compilerWithoutDigest: Omit<CompilerInput, 'inputDigest'> = {
      context,
      plan: planned.plan,
      slotId: heroSlotId,
      bindings: [
        {
          slot: 1,
          mediaId,
          derivativeAssetId: derivAssetId,
          sha256: refSha,
          role: 'FRONT',
        },
      ],
      limits: {
        maxPromptBytes: 2800,
        maxPromptTokens: 2800,
        constraintsVersion: 'design-image-baseline.v1',
      },
      modelProfileId: 'mock-flux-image-v1',
      inference: {
        width: 1024,
        height: 1024,
        seed: 42,
        steps: 4,
        sampler: 'euler',
        scheduler: 'flux2',
        guidance: 1,
      },
      workflowDigest: 'd'.repeat(64),
      modelDigest: 'e'.repeat(64),
    };

    const spec = await guarded.compileImagePrompt({
      ...compilerWithoutDigest,
      inputDigest: canonicalDigest(compilerWithoutDigest),
    });

    assert.equal(spec.prompt.compilerVersion, 'design-image-compiler.v2');
    assert.equal(spec.slotId, heroSlotId);
    assert.equal(textDigest(spec.prompt.text), spec.prompt.textDigest);
    assert.equal(specDigest(spec), spec.specDigest);
    assert.match(spec.prompt.text, /Good Molecules Discoloration Correcting Serum/);
    assert.match(spec.prompt.text, /botanical-editorial/);
    assert.ok(analysisId.length > 0);
  });

  it('DG-PY-E2E-01: HttpDesignWorkerAdapter completes real 7-op round-trip against Python ai/design-worker/runtime.py mock', async () => {
    const tempRoot = realpathSync(tmpdir());
    const scratchDir = mkdtempSync(join(tempRoot, 'recut-py-worker-e2e-'));
    const stateFile = join(scratchDir, 'worker-state.sqlite');
    const pythonWorker = await startPythonMockWorker(stateFile);

    try {
      const adapter = new HttpDesignWorkerAdapter({
        baseUrl: `http://127.0.0.1:${pythonWorker.port}`,
        expectedHostname: '127.0.0.1',
        bearerToken: PY_WORKER_TOKEN,
        allowLoopbackHttp: true,
      });

      const health = await adapter.getHealth();
      assert.equal(health.protocol, 'design-worker.v1');
      assert.equal(health.ready, true);

      const caps = await adapter.getCapabilities();
      assert.equal(caps.ready, true);
      const profile = caps.profiles[0];
      assert.ok(profile, 'Python mock worker must advertise at least one profile');
      assert.equal(profile.id, 'mock-flux-image-v1');

      const refBytes = await sharp({
        create: { width: 64, height: 64, channels: 3, background: '#f5e9d6' },
      })
        .jpeg({ quality: 90 })
        .toBuffer();
      const refSha = sha256Hex(refBytes);
      const attemptId = `att_${randomUUID().replace(/-/g, '').slice(0, 24)}`;

      const stage1 = await adapter.stageReference({
        attemptId,
        slot: 1,
        workerEpoch: caps.workerEpoch,
        sha256: refSha,
        mime: 'image/jpeg',
        bytes: refBytes,
      });
      const stageReplay = await adapter.stageReference({
        attemptId,
        slot: 1,
        workerEpoch: caps.workerEpoch,
        sha256: refSha,
        mime: 'image/jpeg',
        bytes: refBytes,
      });
      assert.equal(stageReplay.staged.stageId, stage1.staged.stageId);

      const reqWithoutDigest: Omit<DesignWorkerRequest, 'requestDigest'> = {
        protocol: 'design-worker.v1',
        attemptId,
        generationId: randomUUID(),
        slotId: randomUUID(),
        effectiveRole: 'hero',
        specDigest: 'c'.repeat(64),
        expectedWorkerEpoch: caps.workerEpoch,
        profileId: profile.id,
        workflowDigest: profile.workflowDigest,
        modelDigest: profile.modelDigest,
        prompt: 'Shot (hero): Center Good Molecules serum bottle on botanical stone.',
        inference: {
          width: 1024,
          height: 1024,
          seed: 42,
          steps: 4,
          sampler: 'euler',
          scheduler: 'flux2',
          guidance: 1,
        },
        references: [
          {
            slot: 1,
            stageId: stage1.staged.stageId,
            sha256: stage1.staged.sha256,
            sizeBytes: stage1.staged.sizeBytes,
            mime: stage1.staged.mime,
          },
        ],
        deadlineAt: new Date(Date.now() + 180_000).toISOString(),
      };

      const request: DesignWorkerRequest = {
        ...reqWithoutDigest,
        requestDigest: workerRequestDigest(reqWithoutDigest),
      };

      const receipt = await adapter.submitJob({
        workerEpoch: caps.workerEpoch,
        request,
      });
      assert.equal(receipt.attemptId, attemptId);
      assert.equal(receipt.requestDigest, request.requestDigest);

      let status: DesignWorkerStatus | undefined;
      for (let i = 0; i < 40; i += 1) {
        status = await adapter.readJob({ attemptId, workerEpoch: caps.workerEpoch });
        if (status.state === 'SUCCEEDED' || status.state === 'FAILED' || status.state === 'CANCELLED') {
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }

      assert.ok(status && status.state === 'SUCCEEDED', `Expected SUCCEEDED, got ${status?.state}`);
      const output = await adapter.readOutput({
        attemptId,
        outputId: status.output.id,
        workerEpoch: caps.workerEpoch,
      });

      const verified = await verifyGeneratedPngBytes(Buffer.from(output.bytes), {
        expectedWidth: 1024,
        expectedHeight: 1024,
        maxOutputBytes: profile.maxOutputBytes,
        expectedSha256: status.output.sha256,
      });
      assert.equal(verified.mime, 'image/png');
      assert.equal(verified.width, 1024);
      assert.equal(verified.height, 1024);
      assert.equal(verified.sha256, output.sha256);
    } finally {
      await pythonWorker.stop();
      rmSync(scratchDir, { recursive: true, force: true });
    }
  });
});
