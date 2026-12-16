import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import fluxProfileDoc from '../ai/design-worker/flux3-int8-convrot-profile.json';
import { createDesignWorkerHttpClient } from '../server/src/modules/design-generation/adapters/outbound/worker/design-worker-http-client';
import { selectVerifiedWorkerProfile } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-capabilities';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';

const SYNTH_TOKEN = 'synth-ts-worker-token-0123456789abcdef';
const EPOCH = 'epoch_live_001';
const NOW = Date.parse('2026-12-16T10:00:00.000Z');
const FUTURE = '2026-12-16T11:00:00.000Z';

async function withMockWorkerServer(
  handler: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  try {
    await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('DG-WK-CAP-01 fetches health and capabilities and validates pinned profile, digests, epoch, and limits', async () => {
  const capabilitiesBody = {
    protocol: 'design-worker.v1',
    ready: true,
    workerEpoch: EPOCH,
    minimumReceiptRetentionSec: 86400,
    profiles: [fluxProfileDoc.capabilities],
  };

  await withMockWorkerServer((req, res) => {
    assert.equal(req.headers.authorization, `Bearer ${SYNTH_TOKEN}`);
    if (req.url === '/worker/v1/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ protocol: 'design-worker.v1', ready: true, workerEpoch: EPOCH }));
      return;
    }
    if (req.url === '/worker/v1/capabilities') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(capabilitiesBody));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'WORKER_NOT_FOUND', retryable: false }));
  }, async baseUrl => {
    const client = createDesignWorkerHttpClient(
      { url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true },
      { nowMs: () => NOW },
    );

    const health = await client.health();
    const caps = await client.capabilities();
    const verified = selectVerifiedWorkerProfile(health, caps, {
      profileId: 'flux3-klein-int8-convrot-s2-4',
      modelDigest: '00ac8c4abb7621dc8307dbf22f3e088267215967a2f8c7d1725caae40020432c',
      workflowDigest: 'b94c8621cab328f51efd3c955c1805b09fd07380ce0d80fb9385f50906001a42',
      runtimeRevision: 'comfy-d01a94788a03b30ee1772a764e438686dcdc0408',
      requiredSize: { width: 1024, height: 1024 },
      requiredCancellation: 'QUEUED',
      minReferences: 2,
      minPromptBytes: 2800,
      minOutputBytes: 16777216,
    });
    assert.equal(verified.id, 'flux3-klein-int8-convrot-s2-4');

    // Rejects epoch mismatch between health and capabilities.
    assert.throws(
      () => selectVerifiedWorkerProfile({ ...health, workerEpoch: 'epoch_other' }, caps, {
        profileId: verified.id,
        modelDigest: verified.modelDigest,
        workflowDigest: verified.workflowDigest,
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.category === 'WORKER_EPOCH_MISMATCH',
    );

    // Rejects model digest mismatch even when Worker reports ready: true.
    assert.throws(
      () => selectVerifiedWorkerProfile(health, caps, {
        profileId: verified.id,
        modelDigest: '0'.repeat(64),
        workflowDigest: verified.workflowDigest,
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_PROFILE_MISMATCH',
    );
  });
});

test('DG-WK-STG-01 stages normalized reference with exact headers and rejects limit, SHA, or expired receipt violations', async () => {
  const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
  const digest = sha256Hex(bytes);
  let stageExpiresAt = FUTURE;
  let capturedHeaders: http.IncomingHttpHeaders = {};

  await withMockWorkerServer((req, res) => {
    capturedHeaders = req.headers;
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
      }
      const received = Buffer.concat(chunks);
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        protocol: 'design-worker.v1',
        attemptId: 'attempt_stage_1',
        workerEpoch: EPOCH,
        staged: {
          slot: 1,
          stageId: 'stage_01',
          sha256: sha256Hex(received),
          sizeBytes: received.length,
          mime: 'image/png',
        },
        stageExpiresAt,
      }));
    })();
  }, async baseUrl => {
    const client = createDesignWorkerHttpClient(
      { url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true },
      { nowMs: () => NOW },
    );

    const receipt = await client.stageReference({
      attemptId: 'attempt_stage_1',
      workerEpoch: EPOCH,
      slot: 1,
      bytes,
      mime: 'image/png',
      sha256: digest,
      profile: { maxReferences: 2, maxReferenceBytes: 2097152 },
    });
    assert.equal(receipt.staged.stageId, 'stage_01');
    assert.equal(capturedHeaders['x-worker-epoch'], EPOCH);
    assert.equal(capturedHeaders['x-content-sha256'], digest);
    assert.equal(capturedHeaders['content-type'], 'image/png');
    assert.equal(capturedHeaders['content-length'], String(bytes.length));
    assert.equal(capturedHeaders['transfer-encoding'], undefined);

    // Rejects bytes exceeding profile maxReferenceBytes before network send.
    await assert.rejects(
      client.stageReference({
        attemptId: 'attempt_stage_1',
        workerEpoch: EPOCH,
        slot: 1,
        bytes,
        mime: 'image/png',
        sha256: digest,
        profile: { maxReferences: 2, maxReferenceBytes: bytes.length - 1 },
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_LIMIT',
    );

    // Rejects SHA mismatch before network send.
    await assert.rejects(
      client.stageReference({
        attemptId: 'attempt_stage_1',
        workerEpoch: EPOCH,
        slot: 1,
        bytes,
        mime: 'image/png',
        sha256: 'f'.repeat(64),
        profile: { maxReferences: 2, maxReferenceBytes: 2097152 },
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INTEGRITY_FAILED',
    );

    // Rejects expired StageReceipt from server.
    stageExpiresAt = '2026-12-16T09:59:59.000Z';
    await assert.rejects(
      client.stageReference({
        attemptId: 'attempt_stage_1',
        workerEpoch: EPOCH,
        slot: 1,
        bytes,
        mime: 'image/png',
        sha256: digest,
        profile: { maxReferences: 2, maxReferenceBytes: 2097152 },
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_STAGE_INVALID',
    );
  });
});
