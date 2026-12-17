import { createHash, randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import type {
  DesignWorkerCapabilities,
  DesignWorkerErrorPayload,
  DesignWorkerOutputMeta,
  DesignWorkerReceipt,
  DesignWorkerStageReceipt,
  DesignWorkerStatus,
} from '../../server/src/modules/design-generation';
import { sha256Hex, workerRequestDigest } from '../../server/src/modules/design-generation';
import type { DesignEffectiveRole, DesignWorkerRequest } from '../../server/src/modules/design-generation';

const ROLE_COLORS: Record<DesignEffectiveRole, string> = {
  hero: '#e6dcc8',
  packaging: '#dde5d3',
  lifestyle: '#e5d5cd',
  artistic: '#d7dfe8',
  texture: '#eae0d5',
  'alternate-hero': '#e0e7db',
};

const WORKFLOW_DIGEST = 'e'.repeat(64);
const MODEL_DIGEST = 'f'.repeat(64);

interface StagedRecord {
  readonly workerEpoch: string;
  readonly slot: 1 | 2;
  readonly stageId: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly stageExpiresAt: string;
}

interface WorkerJobRecord {
  readonly workerEpoch: string;
  readonly requestDigest: string;
  readonly request: DesignWorkerRequest;
  readonly receipt: DesignWorkerReceipt;
  pollCount: number;
  readonly pollsBeforeSucceeded: number;
  cancelled: boolean;
  failed: boolean;
  outputMeta?: DesignWorkerOutputMeta;
  outputBytes?: Uint8Array;
}

export type AmbiguousSubmitMode =
  | 'none'
  | 'drop_after_accept'
  | '503_after_accept'
  | 'rotate_epoch_and_drop';

export interface DesignWorkerHttpFixtureFaults {
  capabilitiesReady?: boolean;
  capabilities503ErrorOnce?: boolean;
  pollsBeforeSucceeded?: number;
  cancellationMode?: 'QUEUED' | 'COOPERATIVE' | 'NONE';
  failNextInference?: boolean;
  ambiguousSubmitMode?: AmbiguousSubmitMode;
  corruptNextSubmitReceiptDigest?: boolean;
  corruptNextPollReceiptDigest?: boolean;
  readOutputFailOnce503?: boolean;
  redirect302OnNext?: boolean;
  jsonBombOnNext?: boolean;
  pngBombOnNext?: boolean;
  badOutputShaOnNext?: boolean;
  wrongOutputContentTypeOnNext?: boolean;
  missingOutputContentLengthOnNext?: boolean;
  malformedJsonOnNext?: boolean;
  invalidSchemaJsonOnNext?: boolean;
}

export interface DesignWorkerHttpFixtureStats {
  totalRequests: number;
  healthRequests: number;
  capabilitiesRequests: number;
  stagingRequests: number;
  submitRequests: number;
  readJobRequests: number;
  cancelRequests: number;
  outputRequests: number;
  inferenceCount: number;
}

export interface DesignWorkerHttpFixture {
  readonly baseUrl: string;
  readonly expectedHostname: string;
  readonly bearerToken: string;
  getCurrentEpoch(): string;
  rotateEpoch(nextEpoch?: string): string;
  setFaults(patch: Partial<DesignWorkerHttpFixtureFaults>): void;
  resetFaults(): void;
  getStats(): DesignWorkerHttpFixtureStats;
  resetStats(): void;
  close(): Promise<void>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.byteLength),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function sendWorkerError(
  res: ServerResponse,
  status: number,
  error: DesignWorkerErrorPayload,
): void {
  sendJson(res, status, error);
}

async function readBodyBuffer(req: IncomingMessage, maxBytes = 8 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new Error('REQUEST_BODY_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

export async function startDesignWorkerHttpFixture(options: {
  readonly bearerToken?: string;
  readonly initialEpoch?: string;
  readonly pollsBeforeSucceeded?: number;
  readonly cancellationMode?: 'QUEUED' | 'COOPERATIVE' | 'NONE';
} = {}): Promise<DesignWorkerHttpFixture> {
  const bearerToken = options.bearerToken ?? `worker-fixture-token-${randomUUID()}`;
  let epochCounter = 1;
  let workerEpoch = options.initialEpoch ?? 'http_epoch_1';

  const defaultFaults = (): DesignWorkerHttpFixtureFaults => ({
    capabilitiesReady: true,
    capabilities503ErrorOnce: false,
    pollsBeforeSucceeded: options.pollsBeforeSucceeded ?? 2,
    cancellationMode: options.cancellationMode ?? 'COOPERATIVE',
    failNextInference: false,
    ambiguousSubmitMode: 'none',
    corruptNextSubmitReceiptDigest: false,
    corruptNextPollReceiptDigest: false,
    readOutputFailOnce503: false,
    redirect302OnNext: false,
    jsonBombOnNext: false,
    pngBombOnNext: false,
    badOutputShaOnNext: false,
    wrongOutputContentTypeOnNext: false,
    missingOutputContentLengthOnNext: false,
    malformedJsonOnNext: false,
    invalidSchemaJsonOnNext: false,
  });

  let faults: DesignWorkerHttpFixtureFaults = defaultFaults();
  const staged = new Map<string, StagedRecord>();
  const jobs = new Map<string, WorkerJobRecord>();

  const stats: DesignWorkerHttpFixtureStats = {
    totalRequests: 0,
    healthRequests: 0,
    capabilitiesRequests: 0,
    stagingRequests: 0,
    submitRequests: 0,
    readJobRequests: 0,
    cancelRequests: 0,
    outputRequests: 0,
    inferenceCount: 0,
  };

  function rotateEpoch(nextEpoch?: string): string {
    epochCounter += 1;
    workerEpoch = nextEpoch ?? `http_epoch_${epochCounter}`;
    return workerEpoch;
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    stats.totalRequests += 1;
    const method = (req.method ?? 'GET').toUpperCase();
    const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;

    if (faults.redirect302OnNext) {
      faults.redirect302OnNext = false;
      res.writeHead(302, { location: 'https://evil.example/redirect' });
      res.end();
      return;
    }

    const authHeader = req.headers.authorization;
    if (authHeader !== `Bearer ${bearerToken}`) {
      sendWorkerError(res, 401, { code: 'WORKER_AUTH_REQUIRED', retryable: false });
      return;
    }

    if (faults.jsonBombOnNext) {
      faults.jsonBombOnNext = false;
      const hugePad = 'x'.repeat(70_000);
      const body = Buffer.from(
        JSON.stringify({
          protocol: 'design-worker.v1',
          ready: true,
          workerEpoch,
          pad: hugePad,
        }),
        'utf8',
      );
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-length': String(body.byteLength),
      });
      res.end(body);
      return;
    }

    if (faults.malformedJsonOnNext) {
      faults.malformedJsonOnNext = false;
      const body = Buffer.from('{malformed-json', 'utf8');
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-length': String(body.byteLength),
      });
      res.end(body);
      return;
    }

    if (faults.invalidSchemaJsonOnNext) {
      faults.invalidSchemaJsonOnNext = false;
      sendJson(res, 200, { unexpected: true });
      return;
    }

    if (method === 'GET' && pathname === '/worker/v1/health') {
      stats.healthRequests += 1;
      sendJson(res, 200, {
        protocol: 'design-worker.v1',
        ready: true,
        workerEpoch,
      });
      return;
    }

    if (method === 'GET' && pathname === '/worker/v1/capabilities') {
      stats.capabilitiesRequests += 1;
      if (faults.capabilities503ErrorOnce) {
        faults.capabilities503ErrorOnce = false;
        sendWorkerError(res, 503, { code: 'WORKER_UNAVAILABLE', retryable: true });
        return;
      }
      const ready = faults.capabilitiesReady !== false;
      const payload: DesignWorkerCapabilities = {
        protocol: 'design-worker.v1',
        ready,
        workerEpoch,
        minimumReceiptRetentionSec: 86_400,
        profiles: ready
          ? [
            {
              id: 'flux_http_fixture_1',
              workflowDigest: WORKFLOW_DIGEST,
              modelDigest: MODEL_DIGEST,
              runtimeRevision: 'flux_http_fixture_rev_1',
              maxReferences: 2,
              maxConcurrency: 1,
              maxPromptBytes: 2800,
              maxReferenceBytes: 2_097_152,
              maxTotalReferenceBytes: 4_194_304,
              maxOutputBytes: 16_777_216,
              sizes: [
                { width: 1024, height: 1024 },
                { width: 512, height: 512 },
                { width: 16, height: 16 },
              ],
              cancellation: faults.cancellationMode ?? 'COOPERATIVE',
            },
          ]
          : [],
      };
      sendJson(res, ready ? 200 : 503, payload);
      return;
    }

    const stagingMatch = pathname.match(/^\/worker\/v1\/staging\/([A-Za-z0-9_-]{1,100})\/(1|2)$/);
    if (method === 'PUT' && stagingMatch) {
      stats.stagingRequests += 1;
      const attemptId = stagingMatch[1]!;
      const slot = Number(stagingMatch[2]!) as 1 | 2;
      const reqEpoch = req.headers['x-worker-epoch'];
      if (reqEpoch !== workerEpoch) {
        sendWorkerError(res, 409, { code: 'WORKER_EPOCH_MISMATCH', retryable: false });
        return;
      }

      const contentType = String(req.headers['content-type'] ?? '').split(';', 1)[0]!.trim().toLowerCase();
      if (contentType !== 'image/jpeg' && contentType !== 'image/png' && contentType !== 'image/webp') {
        sendWorkerError(res, 415, { code: 'WORKER_MEDIA_TYPE', retryable: false });
        return;
      }

      const headerSha = String(req.headers['x-content-sha256'] ?? '').trim();
      if (!/^[a-f0-9]{64}$/.test(headerSha)) {
        sendWorkerError(res, 422, { code: 'WORKER_INVALID_INPUT', retryable: false });
        return;
      }

      let body: Buffer;
      try {
        body = await readBodyBuffer(req, 2_097_152);
      } catch {
        sendWorkerError(res, 413, { code: 'WORKER_LIMIT', retryable: false });
        return;
      }
      if (body.byteLength < 1 || body.byteLength > 2_097_152) {
        sendWorkerError(res, 413, { code: 'WORKER_LIMIT', retryable: false });
        return;
      }

      const computedSha = createHash('sha256').update(body).digest('hex');
      if (computedSha !== headerSha) {
        sendWorkerError(res, 422, { code: 'WORKER_INTEGRITY_FAILED', retryable: false });
        return;
      }

      const key = `${attemptId}:${slot}`;
      const existing = staged.get(key);
      if (existing && existing.workerEpoch === workerEpoch) {
        if (existing.sha256 !== computedSha) {
          sendWorkerError(res, 409, { code: 'WORKER_CONFLICT', retryable: false });
          return;
        }
        const replayReceipt: DesignWorkerStageReceipt = {
          protocol: 'design-worker.v1',
          attemptId,
          workerEpoch,
          staged: {
            slot: existing.slot,
            stageId: existing.stageId,
            sha256: existing.sha256,
            sizeBytes: existing.sizeBytes,
            mime: existing.mime,
          },
          stageExpiresAt: existing.stageExpiresAt,
        };
        sendJson(res, 200, replayReceipt);
        return;
      }

      const record: StagedRecord = {
        workerEpoch,
        slot,
        stageId: `stage_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        sha256: computedSha,
        sizeBytes: body.byteLength,
        mime: contentType,
        stageExpiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      };
      staged.set(key, record);

      const receipt: DesignWorkerStageReceipt = {
        protocol: 'design-worker.v1',
        attemptId,
        workerEpoch,
        staged: {
          slot: record.slot,
          stageId: record.stageId,
          sha256: record.sha256,
          sizeBytes: record.sizeBytes,
          mime: record.mime,
        },
        stageExpiresAt: record.stageExpiresAt,
      };
      sendJson(res, 201, receipt);
      return;
    }

    const submitMatch = pathname.match(/^\/worker\/v1\/jobs\/([A-Za-z0-9_-]{1,100})$/);
    if (method === 'PUT' && submitMatch) {
      stats.submitRequests += 1;
      const attemptId = submitMatch[1]!;
      const reqEpoch = req.headers['x-worker-epoch'];
      if (reqEpoch !== workerEpoch) {
        sendWorkerError(res, 409, { code: 'WORKER_EPOCH_MISMATCH', retryable: false });
        return;
      }

      let rawBody: Buffer;
      try {
        rawBody = await readBodyBuffer(req, 65_536);
      } catch {
        sendWorkerError(res, 413, { code: 'WORKER_LIMIT', retryable: false });
        return;
      }

      let parsed: DesignWorkerRequest;
      try {
        parsed = JSON.parse(rawBody.toString('utf8')) as DesignWorkerRequest;
      } catch {
        sendWorkerError(res, 400, { code: 'WORKER_INVALID_INPUT', retryable: false });
        return;
      }

      if (
        parsed.attemptId !== attemptId
        || parsed.expectedWorkerEpoch !== workerEpoch
        || workerRequestDigest(parsed) !== parsed.requestDigest
      ) {
        sendWorkerError(res, 422, { code: 'WORKER_INVALID_INPUT', retryable: false });
        return;
      }

      for (const ref of parsed.references) {
        const st = staged.get(`${attemptId}:${ref.slot}`);
        if (
          !st
          || st.workerEpoch !== workerEpoch
          || st.stageId !== ref.stageId
          || st.sha256 !== ref.sha256
        ) {
          sendWorkerError(res, 422, { code: 'WORKER_INVALID_INPUT', retryable: false });
          return;
        }
      }

      const existing = jobs.get(attemptId);
      if (existing && existing.workerEpoch === workerEpoch) {
        if (existing.requestDigest !== parsed.requestDigest) {
          sendWorkerError(res, 409, { code: 'WORKER_CONFLICT', retryable: false });
          return;
        }
        sendJson(res, 202, existing.receipt);
        return;
      }

      const now = new Date();
      const receipt: DesignWorkerReceipt = {
        protocol: 'design-worker.v1',
        attemptId,
        specDigest: parsed.specDigest,
        requestDigest: parsed.requestDigest,
        workerEpoch,
        remoteId: `remote_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
        acceptedAt: now.toISOString(),
        receiptExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      };

      const failInference = faults.failNextInference === true;
      faults.failNextInference = false;

      let outputMeta: DesignWorkerOutputMeta | undefined;
      let outputBytes: Uint8Array | undefined;
      if (!failInference) {
        const color = ROLE_COLORS[parsed.effectiveRole] ?? '#f5e9d6';
        const png = await sharp({
          create: {
            width: parsed.inference.width,
            height: parsed.inference.height,
            channels: 3,
            background: color,
          },
        })
          .png()
          .toBuffer();
        outputBytes = new Uint8Array(png);
        outputMeta = {
          id: `out_${randomUUID().replace(/-/g, '').slice(0, 16)}`,
          mime: 'image/png',
          sizeBytes: outputBytes.byteLength,
          sha256: sha256Hex(outputBytes),
          width: parsed.inference.width,
          height: parsed.inference.height,
          downloadExpiresAt: new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString(),
          inferenceMs: 140,
        };
      }

      stats.inferenceCount += 1;
      jobs.set(attemptId, {
        workerEpoch,
        requestDigest: parsed.requestDigest,
        request: parsed,
        receipt,
        pollCount: 0,
        pollsBeforeSucceeded: faults.pollsBeforeSucceeded ?? 2,
        cancelled: false,
        failed: failInference,
        outputMeta,
        outputBytes,
      });

      const ambiguousMode = faults.ambiguousSubmitMode ?? 'none';
      faults.ambiguousSubmitMode = 'none';
      if (ambiguousMode === 'drop_after_accept') {
        req.socket.destroy();
        return;
      }
      if (ambiguousMode === '503_after_accept') {
        sendWorkerError(res, 503, { code: 'WORKER_UNAVAILABLE', retryable: true });
        return;
      }
      if (ambiguousMode === 'rotate_epoch_and_drop') {
        rotateEpoch();
        req.socket.destroy();
        return;
      }

      if (faults.corruptNextSubmitReceiptDigest) {
        faults.corruptNextSubmitReceiptDigest = false;
        sendJson(res, 202, {
          ...receipt,
          requestDigest: '0'.repeat(64),
        });
        return;
      }

      sendJson(res, 202, receipt);
      return;
    }

    if (method === 'GET' && submitMatch) {
      stats.readJobRequests += 1;
      const attemptId = submitMatch[1]!;
      const reqEpoch = req.headers['x-worker-epoch'];
      if (reqEpoch !== workerEpoch) {
        sendWorkerError(res, 409, { code: 'WORKER_EPOCH_MISMATCH', retryable: false });
        return;
      }
      const entry = jobs.get(attemptId);
      if (!entry || entry.workerEpoch !== workerEpoch) {
        sendWorkerError(res, 404, { code: 'WORKER_NOT_FOUND', retryable: false });
        return;
      }

      entry.pollCount += 1;
      const receipt = faults.corruptNextPollReceiptDigest
        ? (() => {
          faults.corruptNextPollReceiptDigest = false;
          return { ...entry.receipt, requestDigest: '0'.repeat(64) };
        })()
        : entry.receipt;

      let statusPayload: DesignWorkerStatus;
      if (entry.cancelled) {
        statusPayload = { receipt, state: 'CANCELLED' };
      } else if (entry.pollCount <= entry.pollsBeforeSucceeded) {
        statusPayload = {
          receipt,
          state: entry.pollCount === 1 ? 'QUEUED' : 'RUNNING',
        };
      } else if (entry.failed) {
        statusPayload = {
          receipt,
          state: 'FAILED',
          error: { code: 'WORKER_INFERENCE_FAILED', retryable: true },
        };
      } else {
        statusPayload = {
          receipt,
          state: 'SUCCEEDED',
          output: entry.outputMeta!,
        };
      }
      sendJson(res, 200, statusPayload);
      return;
    }

    const cancelMatch = pathname.match(/^\/worker\/v1\/jobs\/([A-Za-z0-9_-]{1,100})\/cancel$/);
    if (method === 'POST' && cancelMatch) {
      stats.cancelRequests += 1;
      const attemptId = cancelMatch[1]!;
      const reqEpoch = req.headers['x-worker-epoch'];
      if (reqEpoch !== workerEpoch) {
        sendWorkerError(res, 409, { code: 'WORKER_EPOCH_MISMATCH', retryable: false });
        return;
      }
      const entry = jobs.get(attemptId);
      if (!entry || entry.workerEpoch !== workerEpoch) {
        sendWorkerError(res, 404, { code: 'WORKER_NOT_FOUND', retryable: false });
        return;
      }
      if ((faults.cancellationMode ?? 'COOPERATIVE') === 'NONE') {
        sendWorkerError(res, 409, { code: 'WORKER_NOT_CANCELLABLE', retryable: false });
        return;
      }
      entry.cancelled = true;
      sendJson(res, 200, { receipt: entry.receipt, state: 'CANCELLED' } satisfies DesignWorkerStatus);
      return;
    }

    const outputMatch = pathname.match(
      /^\/worker\/v1\/jobs\/([A-Za-z0-9_-]{1,100})\/outputs\/([A-Za-z0-9_-]{1,100})$/,
    );
    if (method === 'GET' && outputMatch) {
      stats.outputRequests += 1;
      const attemptId = outputMatch[1]!;
      const outputId = outputMatch[2]!;
      const reqEpoch = req.headers['x-worker-epoch'];
      if (reqEpoch !== workerEpoch) {
        sendWorkerError(res, 409, { code: 'WORKER_EPOCH_MISMATCH', retryable: false });
        return;
      }

      if (faults.readOutputFailOnce503) {
        faults.readOutputFailOnce503 = false;
        sendWorkerError(res, 503, { code: 'WORKER_UNAVAILABLE', retryable: true });
        return;
      }

      if (faults.pngBombOnNext) {
        faults.pngBombOnNext = false;
        // Lie in Content-Length (100) while streaming > 16 MiB
        res.writeHead(200, {
          'content-type': 'image/png',
          'content-length': '100',
          'x-content-sha256': '0'.repeat(64),
        });
        const chunk = Buffer.alloc(1024 * 1024, 0x41);
        for (let i = 0; i < 17; i += 1) {
          if (res.destroyed) break;
          res.write(chunk);
        }
        res.end();
        return;
      }

      const entry = jobs.get(attemptId);
      if (!entry || entry.workerEpoch !== workerEpoch || !entry.outputMeta || !entry.outputBytes) {
        sendWorkerError(res, 404, { code: 'WORKER_NOT_FOUND', retryable: false });
        return;
      }
      if (entry.outputMeta.id !== outputId) {
        sendWorkerError(res, 404, { code: 'WORKER_NOT_FOUND', retryable: false });
        return;
      }

      const bytes = Buffer.from(entry.outputBytes);
      let sha = entry.outputMeta.sha256;
      if (faults.badOutputShaOnNext) {
        faults.badOutputShaOnNext = false;
        sha = (sha.startsWith('0') ? '1' : '0') + sha.slice(1);
      }
      const contentType = faults.wrongOutputContentTypeOnNext
        ? (() => {
          faults.wrongOutputContentTypeOnNext = false;
          return 'image/jpeg';
        })()
        : 'image/png';
      const omitLength = faults.missingOutputContentLengthOnNext === true;
      faults.missingOutputContentLengthOnNext = false;

      const headers: Record<string, string> = {
        'content-type': contentType,
        'x-content-sha256': sha,
        'cache-control': 'private, no-store',
      };
      if (!omitLength) {
        headers['content-length'] = String(bytes.byteLength);
      }
      res.writeHead(200, headers);
      res.end(bytes);
      return;
    }

    sendWorkerError(res, 404, { code: 'WORKER_NOT_FOUND', retryable: false });
  }

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch(() => {
      if (!res.headersSent) {
        sendWorkerError(res, 500, { code: 'WORKER_UNAVAILABLE', retryable: false });
      } else {
        res.destroy();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    expectedHostname: '127.0.0.1',
    bearerToken,
    getCurrentEpoch: () => workerEpoch,
    rotateEpoch,
    setFaults(patch) {
      faults = { ...faults, ...patch };
    },
    resetFaults() {
      faults = defaultFaults();
    },
    getStats() {
      return { ...stats };
    },
    resetStats() {
      stats.totalRequests = 0;
      stats.healthRequests = 0;
      stats.capabilitiesRequests = 0;
      stats.stagingRequests = 0;
      stats.submitRequests = 0;
      stats.readJobRequests = 0;
      stats.cancelRequests = 0;
      stats.outputRequests = 0;
      stats.inferenceCount = 0;
    },
    async close() {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}
