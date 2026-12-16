import http from 'node:http';
import https from 'node:https';
import type { WorkerOperationName, WorkerReceipt } from '../../../application/ports/design-worker';
import { MAX_WORKER_TIMEOUT_MS, type ValidatedDesignWorkerConfig } from './worker-config';
import { DesignWorkerError } from './worker-errors';

export interface WorkerTransportRequest {
  readonly operation: WorkerOperationName;
  readonly method: 'GET' | 'PUT' | 'POST';
  readonly path: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Buffer;
  readonly maxResponseBytes: number;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
  readonly reconciliationHint?: {
    readonly attemptId?: string;
    readonly workerEpoch?: string;
    readonly requestDigest?: string;
    readonly lastReceipt?: WorkerReceipt;
  };
}

export interface WorkerTransportResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string | undefined>>;
  readonly body: Buffer;
}

export interface WorkerHttpTransport {
  send(request: WorkerTransportRequest): Promise<WorkerTransportResponse>;
}

function normalizeResponseHeaders(raw: http.IncomingHttpHeaders): Readonly<Record<string, string | undefined>> {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(raw)) {
    normalized[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value;
  }
  return normalized;
}

function failureCategoryForTransport(operation: WorkerOperationName) {
  return operation === 'submitJob' || operation === 'replaySameAttempt'
    ? ('AMBIGUOUS_SUBMISSION' as const)
    : ('NETWORK_FAILURE_BEFORE_SUBMISSION' as const);
}

function assertSafeWorkerPath(path: string, operation: WorkerOperationName): void {
  if (
    !path.startsWith('/worker/v1/')
    || path.includes('..')
    || path.includes('?')
    || path.includes('#')
    || path.includes('\\')
    || /[\r\n\0]/.test(path)
  ) {
    throw new DesignWorkerError({
      code: 'WORKER_ORIGIN_INVALID',
      category: 'DEFINITIVE_REJECTION',
      operation,
      message: 'Worker request path is invalid.',
    });
  }
}

function buildRequestHeaders(
  config: ValidatedDesignWorkerConfig,
  request: WorkerTransportRequest,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.token}`,
    Accept: request.operation === 'retrieveOutput' ? 'image/png' : 'application/json',
    ...request.headers,
  };
  if (request.body !== undefined) {
    headers['Content-Length'] = String(request.body.length);
  } else if (request.method === 'POST' || request.method === 'PUT') {
    headers['Content-Length'] = '0';
  }
  return headers;
}

async function attachResponseReader(
  res: http.IncomingMessage,
  req: http.ClientRequest,
  request: WorkerTransportRequest,
  finishOk: (response: WorkerTransportResponse) => void,
  finishError: (error: DesignWorkerError) => void,
): Promise<void> {
  const status = res.statusCode ?? 0;
  const responseHeaders = normalizeResponseHeaders(res.headers);
  if (status >= 300 && status < 400) {
    res.resume();
    finishError(new DesignWorkerError({
      code: 'WORKER_REDIRECT_REJECTED',
      category: 'DEFINITIVE_REJECTION',
      operation: request.operation,
      message: `Worker redirect (HTTP ${status}) was rejected to protect credentials.`,
      httpStatus: status,
      ...request.reconciliationHint,
    }));
    return;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  try {
    for await (const rawChunk of res) {
      const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk as Uint8Array);
      totalBytes += chunk.length;
      if (totalBytes > request.maxResponseBytes) {
        req.destroy();
        res.destroy();
        finishError(new DesignWorkerError({
          code: 'WORKER_RESPONSE_LIMIT',
          category: request.operation === 'retrieveOutput'
            ? 'OUTPUT_INTEGRITY_FAILURE'
            : failureCategoryForTransport(request.operation),
          operation: request.operation,
          message: 'Worker response exceeded maximum allowed byte size.',
          httpStatus: status,
          ...request.reconciliationHint,
        }));
        return;
      }
      chunks.push(chunk);
    }
    finishOk({ status, headers: responseHeaders, body: Buffer.concat(chunks, totalBytes) });
  } catch {
    finishError(new DesignWorkerError({
      code: 'WORKER_TRANSPORT_FAILED',
      category: failureCategoryForTransport(request.operation),
      operation: request.operation,
      message: 'Worker response stream failed before completion.',
      retryable: true,
      ...request.reconciliationHint,
    }));
  }
}

function dispatchSingleHttpRequest(
  config: ValidatedDesignWorkerConfig,
  request: WorkerTransportRequest,
  timeoutMs: number,
): Promise<WorkerTransportResponse> {
  const client = config.protocol === 'https:' ? https : http;
  const headers = buildRequestHeaders(config, request);
  const reqOptions: https.RequestOptions = {
    protocol: config.protocol,
    hostname: config.hostname,
    port: config.port,
    method: request.method,
    path: request.path,
    headers,
    agent: false,
    ...(config.protocol === 'https:'
      ? { rejectUnauthorized: true, servername: config.expectedHost ?? config.hostname }
      : {}),
  };

  return new Promise<WorkerTransportResponse>((resolvePromise, rejectPromise) => {
    let settled = false;
    const finish = (cb: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onAbort);
      cb();
    };
    const finishOk = (response: WorkerTransportResponse) => finish(() => resolvePromise(response));
    const finishError = (error: DesignWorkerError) => finish(() => rejectPromise(error));

    const req = client.request(reqOptions, res => {
      void attachResponseReader(res, req, request, finishOk, finishError);
    });

    const onAbort = () => {
      req.destroy();
      finishError(new DesignWorkerError({
        code: 'WORKER_ABORTED',
        category: failureCategoryForTransport(request.operation),
        operation: request.operation,
        message: 'Worker request was aborted.',
        retryable: false,
        ...request.reconciliationHint,
      }));
    };

    const timer = setTimeout(() => {
      req.destroy();
      finishError(new DesignWorkerError({
        code: 'WORKER_TRANSFER_TIMEOUT',
        category: failureCategoryForTransport(request.operation),
        operation: request.operation,
        message: 'Worker HTTP request timed out.',
        retryable: true,
        ...request.reconciliationHint,
      }));
    }, timeoutMs);

    request.signal?.addEventListener('abort', onAbort, { once: true });
    req.on('error', () => {
      finishError(new DesignWorkerError({
        code: 'WORKER_TRANSPORT_FAILED',
        category: failureCategoryForTransport(request.operation),
        operation: request.operation,
        message: 'Could not reach Design Worker over HTTP transport.',
        retryable: true,
        ...request.reconciliationHint,
      }));
    });
    req.end(request.body);
  });
}

/**
 * Direct node:http / node:https transport.
 * - Immune to HTTP_PROXY/HTTPS_PROXY environment variables (never forwards credentials to proxies).
 * - Never follows HTTP redirects (3xx fails closed with WORKER_REDIRECT_REJECTED).
 * - Preserves TLS certificate verification (rejectUnauthorized: true) for HTTPS.
 * - Sends exact Content-Length (never Transfer-Encoding: chunked) to satisfy http_api.py.
 * - Enforces streaming byte limits while reading chunks (never trusts Content-Length alone).
 */
export function createNodeWorkerTransport(config: ValidatedDesignWorkerConfig): WorkerHttpTransport {
  return {
    async send(request: WorkerTransportRequest): Promise<WorkerTransportResponse> {
      assertSafeWorkerPath(request.path, request.operation);
      const timeoutMs = request.timeoutMs ?? config.defaultTimeoutMs;
      if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_WORKER_TIMEOUT_MS) {
        throw new DesignWorkerError({
          code: 'WORKER_CONFIG_INVALID',
          category: 'DEFINITIVE_REJECTION',
          operation: request.operation,
          message: 'Worker request timeout is out of bounds.',
          ...request.reconciliationHint,
        });
      }
      if (request.signal?.aborted) {
        throw new DesignWorkerError({
          code: 'WORKER_ABORTED',
          category: failureCategoryForTransport(request.operation),
          operation: request.operation,
          message: 'Worker request was aborted before dispatch.',
          retryable: false,
          ...request.reconciliationHint,
        });
      }
      return dispatchSingleHttpRequest(config, request, timeoutMs);
    },
  };
}
