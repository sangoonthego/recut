import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { designDigest } from '../ai/src/design-generation/contract';
import { createDesignWorkerHttpClient } from '../server/src/modules/design-generation/adapters/outbound/worker/design-worker-http-client';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import type { WorkerJobRequest } from '../server/src/modules/design-generation/application/ports/design-worker';

const SYNTH_TOKEN = 'synth-ts-worker-token-0123456789abcdef';
const EPOCH = 'epoch_jobs_01';
const NOW = Date.parse('2026-12-16T10:00:00.000Z');

function sampleRequest(attemptId = 'attempt_jobs_01'): WorkerJobRequest {
  const unsigned = {
    protocol: 'design-worker.v1' as const,
    attemptId,
    generationId: 'gen_jobs_01',
    slotId: 'hero',
    effectiveRole: 'hero' as const,
    specDigest: 'a'.repeat(64),
    expectedWorkerEpoch: EPOCH,
    profileId: 'flux3-klein-int8-convrot-s2-4',
    workflowDigest: 'b'.repeat(64),
    modelDigest: 'c'.repeat(64),
    prompt: 'One bottle on matte mineral stone.',
    inference: { width: 1024, height: 1024, seed: 42, steps: 16, sampler: 'euler', scheduler: 'simple', guidance: 1 },
    references: [{ slot: 1, stageId: 'st_1', sha256: 'd'.repeat(64), sizeBytes: 1024, mime: 'image/png' as const }],
    deadlineAt: '2026-12-16T10:15:00.000Z',
  };
  return { ...unsigned, requestDigest: designDigest(unsigned) };
}

function sampleReceipt(req: WorkerJobRequest) {
  return {
    protocol: 'design-worker.v1' as const,
    attemptId: req.attemptId,
    specDigest: req.specDigest,
    requestDigest: req.requestDigest,
    workerEpoch: EPOCH,
    remoteId: 'remote_001',
    acceptedAt: '2026-12-16T10:00:01.000Z',
    receiptExpiresAt: '2026-12-17T10:00:01.000Z',
  };
}

async function withServer(handler: http.RequestListener, fn: (baseUrl: string) => Promise<void>): Promise<void> {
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

test('DG-WK-JOB-01 submits, polls, cancels QUEUED job, and preserves 409 WORKER_NOT_CANCELLABLE for RUNNING job', async () => {
  const reqPayload = sampleRequest('attempt_lifecycle_01');
  const receipt = sampleReceipt(reqPayload);
  let state: 'QUEUED' | 'RUNNING' | 'CANCELLED' = 'QUEUED';
  let submitCount = 0;

  await withServer((req, res) => {
    assert.equal(req.headers['x-worker-epoch'], EPOCH);
    if (req.method === 'PUT' && req.url === `/worker/v1/jobs/${reqPayload.attemptId}`) {
      submitCount++;
      res.writeHead(202, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(receipt));
      return;
    }
    if (req.method === 'GET' && req.url === `/worker/v1/jobs/${reqPayload.attemptId}`) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ receipt, state }));
      return;
    }
    if (req.method === 'POST' && req.url === `/worker/v1/jobs/${reqPayload.attemptId}/cancel`) {
      if (state === 'RUNNING') {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ code: 'WORKER_NOT_CANCELLABLE', retryable: false }));
        return;
      }
      state = 'CANCELLED';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ receipt, state }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'WORKER_NOT_FOUND', retryable: false }));
  }, async baseUrl => {
    const client = createDesignWorkerHttpClient(
      { url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true },
      { nowMs: () => NOW },
    );

    const accepted = await client.submitJob({ request: reqPayload, workerEpoch: EPOCH });
    assert.deepEqual(accepted, receipt);
    assert.equal(submitCount, 1);

    const status = await client.getJob({
      attemptId: reqPayload.attemptId,
      workerEpoch: EPOCH,
      expectedReceipt: accepted,
    });
    assert.equal(status.state, 'QUEUED');

    // Explicit same-attempt replay sends identical requestDigest without allocating new attempt.
    const replayed = await client.replaySameAttempt({ request: reqPayload, workerEpoch: EPOCH });
    assert.deepEqual(replayed, receipt);
    assert.equal(submitCount, 2);

    // Cancel succeeds while QUEUED.
    const cancelled = await client.cancelJob({
      attemptId: reqPayload.attemptId,
      workerEpoch: EPOCH,
      expectedReceipt: accepted,
    });
    assert.equal(cancelled.state, 'CANCELLED');

    // Running job returns structured 409 WORKER_NOT_CANCELLABLE (never claims GPU abort).
    state = 'RUNNING';
    await assert.rejects(
      client.cancelJob({ attemptId: reqPayload.attemptId, workerEpoch: EPOCH }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_NOT_CANCELLABLE'
        && err.category === 'DEFINITIVE_REJECTION'
        && err.httpStatus === 409,
    );
  });
});

test('DG-WK-JOB-02 classifies lost submission ack as AMBIGUOUS_SUBMISSION with safe reconciliation context and zero auto-retry', async () => {
  const reqPayload = sampleRequest('attempt_lost_ack');
  let putHits = 0;

  await withServer((req, res) => {
    if (req.method === 'PUT') {
      putHits++;
      // Drop connection before sending HTTP status/headers (simulates lost ack after admission).
      req.socket.destroy();
      return;
    }
    if (req.url === '/worker/v1/jobs/attempt_epoch_bad') {
      res.writeHead(409, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 'WORKER_EPOCH_MISMATCH', retryable: false }));
      return;
    }
    if (req.url === '/worker/v1/jobs/attempt_remote_fail') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ code: 'WORKER_INFERENCE_FAILED', retryable: false }));
      return;
    }
    res.writeHead(502, { 'Content-Type': 'text/html' });
    res.end('<html>bad gateway</html>');
  }, async baseUrl => {
    const client = createDesignWorkerHttpClient(
      { url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true },
      { nowMs: () => NOW },
    );

    await assert.rejects(
      client.submitJob({ request: reqPayload, workerEpoch: EPOCH }),
      (err: unknown) => {
        assert.ok(err instanceof DesignWorkerError);
        assert.equal(err.category, 'AMBIGUOUS_SUBMISSION');
        assert.equal(err.reconciliation.attemptId, reqPayload.attemptId);
        assert.equal(err.reconciliation.workerEpoch, EPOCH);
        assert.equal(err.reconciliation.requestDigest, reqPayload.requestDigest);
        assert.equal(err.reconciliation.operation, 'submitJob');
        assert.equal(err.message.includes(SYNTH_TOKEN), false);
        return true;
      },
    );
    assert.equal(putHits, 1, 'Client must NEVER auto-retry an ambiguous submission');

    // WORKER_EPOCH_MISMATCH classified distinctly.
    await assert.rejects(
      client.getJob({ attemptId: 'attempt_epoch_bad', workerEpoch: EPOCH }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.category === 'WORKER_EPOCH_MISMATCH'
        && err.remoteCode === 'WORKER_EPOCH_MISMATCH',
    );

    // Remote execution failure classified distinctly.
    await assert.rejects(
      client.getJob({ attemptId: 'attempt_remote_fail', workerEpoch: EPOCH }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.category === 'REMOTE_EXECUTION_FAILURE'
        && err.remoteCode === 'WORKER_INFERENCE_FAILED',
    );

    // Non-JSON HTML gateway error fails cleanly without dumping HTML.
    await assert.rejects(
      client.getJob({ attemptId: 'attempt_html', workerEpoch: EPOCH }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_RESPONSE_INVALID'
        && !err.message.includes('<html>'),
    );
  });
});

