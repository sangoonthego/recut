import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import sharp from 'sharp';
import { createDesignWorkerHttpClient } from '../server/src/modules/design-generation/adapters/outbound/worker/design-worker-http-client';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';

const SYNTH_TOKEN = 'synth-ts-worker-token-0123456789abcdef';
const EPOCH = 'epoch_out_01';
const NOW = Date.parse('2026-12-16T10:00:00.000Z');
const FUTURE = '2026-12-16T12:00:00.000Z';

async function syntheticPng(width = 1024, height = 1024): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 230, g: 222, b: 210 } },
  })
    .png()
    .toBuffer();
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

test('DG-WK-OUT-01 downloads and verifies 1024x1024 PNG via S7.3 verifier preserving exact unmodified bytes', async () => {
  const validPng = await syntheticPng(1024, 1024);
  const validSha = sha256Hex(validPng);
  const wrongDimPng = await syntheticPng(512, 512);
  const wrongDimSha = sha256Hex(wrongDimPng);
  const corruptPng = validPng.subarray(0, Math.floor(validPng.length / 2));
  const corruptSha = sha256Hex(corruptPng);

  await withServer((req, res) => {
    if (req.url === '/worker/v1/jobs/att_1/outputs/out_ok') {
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': String(validPng.length),
        'X-Content-SHA256': validSha,
      });
      res.end(validPng);
      return;
    }
    if (req.url === '/worker/v1/jobs/att_1/outputs/out_bad_sha') {
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': String(validPng.length),
        'X-Content-SHA256': '0'.repeat(64),
      });
      res.end(validPng);
      return;
    }
    if (req.url === '/worker/v1/jobs/att_1/outputs/out_bad_mime') {
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Content-Length': String(validPng.length),
        'X-Content-SHA256': validSha,
      });
      res.end(validPng);
      return;
    }
    if (req.url === '/worker/v1/jobs/att_1/outputs/out_wrong_dim') {
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': String(wrongDimPng.length),
        'X-Content-SHA256': wrongDimSha,
      });
      res.end(wrongDimPng);
      return;
    }
    if (req.url === '/worker/v1/jobs/att_1/outputs/out_corrupt') {
      res.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': String(corruptPng.length),
        'X-Content-SHA256': corruptSha,
      });
      res.end(corruptPng);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ code: 'WORKER_NOT_FOUND', retryable: false }));
  }, async baseUrl => {
    const client = createDesignWorkerHttpClient(
      { url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true },
      { nowMs: () => NOW },
    );

    const verified = await client.retrieveOutput({
      attemptId: 'att_1',
      workerEpoch: EPOCH,
      output: {
        id: 'out_ok',
        mime: 'image/png',
        sizeBytes: validPng.length,
        sha256: validSha,
        width: 1024,
        height: 1024,
        downloadExpiresAt: FUTURE,
        inferenceMs: 76000,
      },
      expectedWidth: 1024,
      expectedHeight: 1024,
      maxOutputBytes: 16_777_216,
    });
    assert.deepEqual(verified.bytes, validPng);
    assert.equal(verified.sha256, validSha);
    assert.equal(verified.width, 1024);
    assert.equal(verified.height, 1024);

    // Bad SHA header, bad MIME, wrong dimensions, corrupt PNG all classify as OUTPUT_INTEGRITY_FAILURE.
    for (const [id, sha, sizeBytes] of [
      ['out_bad_sha', validSha, validPng.length],
      ['out_bad_mime', validSha, validPng.length],
      ['out_wrong_dim', wrongDimSha, wrongDimPng.length],
      ['out_corrupt', corruptSha, corruptPng.length],
    ] as const) {
      await assert.rejects(
        client.retrieveOutput({
          attemptId: 'att_1',
          workerEpoch: EPOCH,
          output: {
            id,
            mime: 'image/png',
            sizeBytes,
            sha256: sha,
            width: 1024,
            height: 1024,
            downloadExpiresAt: FUTURE,
            inferenceMs: 100,
          },
          expectedWidth: 1024,
          expectedHeight: 1024,
          maxOutputBytes: 16_777_216,
        }),
        (err: unknown) => err instanceof DesignWorkerError && err.category === 'OUTPUT_INTEGRITY_FAILURE',
      );
    }

    // Expired output rejected before network download.
    await assert.rejects(
      client.retrieveOutput({
        attemptId: 'att_1',
        workerEpoch: EPOCH,
        output: {
          id: 'out_ok',
          mime: 'image/png',
          sizeBytes: validPng.length,
          sha256: validSha,
          width: 1024,
          height: 1024,
          downloadExpiresAt: '2026-12-16T09:59:59.000Z',
          inferenceMs: 100,
        },
        expectedWidth: 1024,
        expectedHeight: 1024,
        maxOutputBytes: 16_777_216,
      }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_OUTPUT_EXPIRED'
        && err.category === 'OUTPUT_UNAVAILABLE',
    );

    // 404 WORKER_NOT_FOUND classified as OUTPUT_UNAVAILABLE.
    await assert.rejects(
      client.retrieveOutput({
        attemptId: 'att_1',
        workerEpoch: EPOCH,
        output: {
          id: 'out_missing',
          mime: 'image/png',
          sizeBytes: validPng.length,
          sha256: validSha,
          width: 1024,
          height: 1024,
          downloadExpiresAt: FUTURE,
          inferenceMs: 100,
        },
        expectedWidth: 1024,
        expectedHeight: 1024,
        maxOutputBytes: 16_777_216,
      }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.remoteCode === 'WORKER_NOT_FOUND'
        && err.category === 'OUTPUT_UNAVAILABLE',
    );
  });
});

