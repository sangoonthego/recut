import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import {
  parseDesignWorkerEnv,
  validateDesignWorkerConfig,
} from '../server/src/modules/design-generation/adapters/outbound/worker/worker-config';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import { createNodeWorkerTransport } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-transport';

const SYNTH_TOKEN = 'synth-ts-worker-token-0123456789abcdef';
const REMOTE_HOST = 'worker-demo.example.invalid';
const REMOTE_URL = `https://${REMOTE_HOST}`;

async function withLoopbackServer(
  handler: http.RequestListener,
  fn: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = http.createServer(handler);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('DG-WK-CFG-01 validates remote HTTPS pinning and explicit loopback opt-in while failing closed on unsafe inputs', () => {
  const remote = parseDesignWorkerEnv({
    RECUT_DESIGN_WORKER_URL: `${REMOTE_URL}/`,
    RECUT_DESIGN_WORKER_HOST: REMOTE_HOST,
    RECUT_DESIGN_WORKER_TOKEN: SYNTH_TOKEN,
  });
  assert.equal(remote.origin, REMOTE_URL);
  assert.equal(remote.expectedHost, REMOTE_HOST);
  assert.equal(remote.isLoopback, false);

  // Loopback HTTP rejected by default, accepted only with explicit allowLoopbackHttp: true.
  assert.throws(
    () => validateDesignWorkerConfig({ url: 'http://127.0.0.1:8189', token: SYNTH_TOKEN }),
    (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_ORIGIN_INVALID',
  );
  const loopback = validateDesignWorkerConfig({
    url: 'http://127.0.0.1:8189',
    token: SYNTH_TOKEN,
    allowLoopbackHttp: true,
  });
  assert.equal(loopback.isLoopback, true);
  assert.equal(loopback.expectedHost, null);

  // Reject remote HTTP, embedded credentials, paths, query, fragment, missing/mismatched host, bad token.
  const badConfigs = [
    { input: { url: `http://${REMOTE_HOST}`, expectedHost: REMOTE_HOST, token: SYNTH_TOKEN }, code: 'WORKER_ORIGIN_INVALID' },
    { input: { url: `https://user:pass@${REMOTE_HOST}`, expectedHost: REMOTE_HOST, token: SYNTH_TOKEN }, code: 'WORKER_ORIGIN_INVALID' },
    { input: { url: `${REMOTE_URL}/worker/v1`, expectedHost: REMOTE_HOST, token: SYNTH_TOKEN }, code: 'WORKER_ORIGIN_INVALID' },
    { input: { url: `${REMOTE_URL}?a=1`, expectedHost: REMOTE_HOST, token: SYNTH_TOKEN }, code: 'WORKER_ORIGIN_INVALID' },
    { input: { url: `${REMOTE_URL}#frag`, expectedHost: REMOTE_HOST, token: SYNTH_TOKEN }, code: 'WORKER_ORIGIN_INVALID' },
    { input: { url: REMOTE_URL, token: SYNTH_TOKEN }, code: 'WORKER_HOST_MISSING' },
    { input: { url: REMOTE_URL, expectedHost: 'other.example.invalid', token: SYNTH_TOKEN }, code: 'WORKER_HOST_MISMATCH' },
    { input: { url: REMOTE_URL, expectedHost: `https://${REMOTE_HOST}`, token: SYNTH_TOKEN }, code: 'WORKER_CONFIG_INVALID' },
    { input: { url: REMOTE_URL, expectedHost: REMOTE_HOST, token: 'short' }, code: 'WORKER_TOKEN_INVALID' },
  ];
  for (const { input, code } of badConfigs) {
    assert.throws(
      () => validateDesignWorkerConfig(input),
      (err: unknown) => {
        assert.ok(err instanceof DesignWorkerError);
        assert.equal(err.code, code);
        assert.equal(err.message.includes(SYNTH_TOKEN), false);
        return true;
      },
    );
  }
});

test('DG-WK-TRN-01 rejects redirects, unexpected paths, oversized JSON/streamed responses, timeouts, and aborts without leaking tokens', async () => {
  await withLoopbackServer((req, res) => {
    if (req.url === '/worker/v1/redirect') {
      res.writeHead(302, { Location: 'https://evil.example.invalid/' });
      res.end();
      return;
    }
    if (req.url === '/worker/v1/huge') {
      // Deliberately omit Content-Length and stream more than limit.
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.write(Buffer.alloc(4096, 0x41));
      res.end(Buffer.alloc(4096, 0x42));
      return;
    }
    if (req.url === '/worker/v1/slow') {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{}');
      }, 400);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ authSeen: req.headers.authorization === `Bearer ${SYNTH_TOKEN}` }));
  }, async baseUrl => {
    const config = validateDesignWorkerConfig({ url: baseUrl, token: SYNTH_TOKEN, allowLoopbackHttp: true });
    const transport = createNodeWorkerTransport(config);

    // Rejects unexpected path outside /worker/v1/.
    await assert.rejects(
      transport.send({ operation: 'health', method: 'GET', path: '/admin/secret', maxResponseBytes: 1024 }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_ORIGIN_INVALID',
    );

    // Rejects HTTP 302 redirect (credentials never forwarded).
    await assert.rejects(
      transport.send({ operation: 'health', method: 'GET', path: '/worker/v1/redirect', maxResponseBytes: 1024 }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_REDIRECT_REJECTED'
        && !err.message.includes(SYNTH_TOKEN),
    );

    // Enforces streaming byte cap even without Content-Length.
    await assert.rejects(
      transport.send({ operation: 'retrieveOutput', method: 'GET', path: '/worker/v1/huge', maxResponseBytes: 2048 }),
      (err: unknown) =>
        err instanceof DesignWorkerError
        && err.code === 'WORKER_RESPONSE_LIMIT'
        && err.category === 'OUTPUT_INTEGRITY_FAILURE',
    );

    // Enforces bounded request timeout.
    await assert.rejects(
      transport.send({ operation: 'health', method: 'GET', path: '/worker/v1/slow', maxResponseBytes: 1024, timeoutMs: 40 }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_TRANSFER_TIMEOUT',
    );

    // Supports AbortSignal cancellation.
    const controller = new AbortController();
    controller.abort();
    await assert.rejects(
      transport.send({
        operation: 'health',
        method: 'GET',
        path: '/worker/v1/slow',
        maxResponseBytes: 1024,
        signal: controller.signal,
      }),
      (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_ABORTED',
    );

    // Direct node:http ignores HTTP_PROXY/HTTPS_PROXY environment variables.
    const prevProxy = process.env.HTTP_PROXY;
    process.env.HTTP_PROXY = 'http://127.0.0.1:1';
    try {
      const ok = await transport.send({
        operation: 'health',
        method: 'GET',
        path: '/worker/v1/health',
        maxResponseBytes: 1024,
      });
      assert.equal(ok.status, 200);
      assert.deepEqual(JSON.parse(ok.body.toString('utf8')), { authSeen: true });
    } finally {
      if (prevProxy === undefined) delete process.env.HTTP_PROXY;
      else process.env.HTTP_PROXY = prevProxy;
    }
  });
});

