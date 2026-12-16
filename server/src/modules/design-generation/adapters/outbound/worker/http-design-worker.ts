import { createHash } from 'node:crypto';
import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import foundationSchema from '../../../../../../../contracts/schemas/foundation.json';
import productMediaSchema from '../../../../../../../contracts/schemas/product-media-v1.json';
import designGenerationSchema from '../../../../../../../contracts/schemas/design-generation-v1.json';
import designGenerationAiSchema from '../../../../../../../contracts/schemas/design-generation-ai-v1.json';
import designGenerationWorkerSchema from '../../../../../../../contracts/schemas/design-generation-worker-v1.json';
import {
  DesignWorkerError,
  type CancelDesignWorkerJobInput,
  type DesignWorkerCapabilities,
  type DesignWorkerErrorCode,
  type DesignWorkerErrorPayload,
  type DesignWorkerHealth,
  type DesignWorkerOutputBytes,
  type DesignWorkerPort,
  type DesignWorkerReceipt,
  type DesignWorkerStageReceipt,
  type DesignWorkerStatus,
  type ReadDesignWorkerJobInput,
  type ReadDesignWorkerOutputInput,
  type StageDesignWorkerReferenceInput,
  type SubmitDesignWorkerJobInput,
} from '../../../application/ports/worker';
import { sha256Hex, workerRequestDigest } from '../../../domain/digests';

const MAX_JSON_RESPONSE_BYTES = 65_536;
const MAX_REQUEST_BODY_BYTES = 65_536;
const MAX_PROMPT_BYTES = 2800;
const MAX_REFERENCE_BYTES = 2_097_152;
const MAX_OUTPUT_BYTES = 16_777_216;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_OUTPUT_TIMEOUT_MS = 60_000;

const PATH_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const DIGITS_RE = /^\d+$/;

const FOUNDATION_ID = 'https://recut.invalid/contracts/schemas/foundation.json';
const PRODUCT_MEDIA_ID = 'https://recut.invalid/contracts/schemas/product-media-v1.json';
const DESIGN_GEN_ID = 'https://recut.invalid/contracts/schemas/design-generation-v1.json';
const DESIGN_AI_ID = 'https://recut.invalid/contracts/schemas/design-generation-ai-v1.json';
const DESIGN_WORKER_ID = 'https://recut.invalid/contracts/schemas/design-generation-worker-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundationSchema, FOUNDATION_ID);
ajv.addSchema(productMediaSchema, PRODUCT_MEDIA_ID);
ajv.addSchema(designGenerationSchema, DESIGN_GEN_ID);
ajv.addSchema(designGenerationAiSchema, DESIGN_AI_ID);
ajv.addSchema(designGenerationWorkerSchema, DESIGN_WORKER_ID);

function compileWorkerDef(name: string): ValidateFunction {
  const validator = ajv.getSchema(`${DESIGN_WORKER_ID}#/$defs/${name}`);
  if (!validator) {
    throw new Error(`Missing Design Worker schema definition: ${name}`);
  }
  return validator;
}

const workerValidators = {
  Health: compileWorkerDef('Health'),
  Capabilities: compileWorkerDef('Capabilities'),
  StageReceipt: compileWorkerDef('StageReceipt'),
  Receipt: compileWorkerDef('Receipt'),
  Status: compileWorkerDef('Status'),
  Error: compileWorkerDef('Error'),
} as const;

export interface HttpDesignWorkerAdapterOptions {
  readonly baseUrl: string;
  readonly expectedHostname: string;
  readonly bearerToken: string;
  readonly allowLoopbackHttp?: boolean;
  readonly requestTimeoutMs?: number;
  readonly outputTimeoutMs?: number;
  readonly fetchImpl?: typeof globalThis.fetch;
}

interface AdapterSecrets {
  readonly bearerToken: string;
}

const adapterSecrets = new WeakMap<HttpDesignWorkerAdapter, AdapterSecrets>();

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === '127.0.0.1'
    || normalized === 'localhost'
    || normalized === '[::1]'
    || normalized === '::1'
  );
}

function redactSecret(message: string, secret: string): string {
  let cleaned = message.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]');
  if (secret.length > 0 && cleaned.includes(secret)) {
    cleaned = cleaned.split(secret).join('[REDACTED]');
  }
  return cleaned;
}

function isRedirectFetchError(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const rec = current as { message?: unknown; code?: unknown; cause?: unknown };
    if (typeof rec.message === 'string' && /redirect/i.test(rec.message)) {
      return true;
    }
    if (typeof rec.code === 'string' && /redirect/i.test(rec.code)) {
      return true;
    }
    current = rec.cause;
  }
  return false;
}

function assertPathId(value: string, label: string): string {
  if (typeof value !== 'string' || !PATH_ID_RE.test(value)) {
    throw new DesignWorkerError('WORKER_INVALID_INPUT', `Invalid worker ${label}.`, false);
  }
  return value;
}

function assertPositiveMs(value: number | undefined, fallback: number, label: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new DesignWorkerError('WORKER_INVALID_INPUT', `Invalid ${label}.`, false);
  }
  return value;
}

function fallbackErrorForStatus(status: number, secret: string, detail?: string): DesignWorkerError {
  const safeDetail = detail ? redactSecret(detail, secret) : `Worker responded with HTTP ${status}.`;
  switch (status) {
    case 401:
      return new DesignWorkerError('WORKER_AUTH_REQUIRED', safeDetail, false);
    case 404:
      return new DesignWorkerError('WORKER_NOT_FOUND', safeDetail, false);
    case 413:
      return new DesignWorkerError('WORKER_LIMIT', safeDetail, false);
    case 415:
      return new DesignWorkerError('WORKER_MEDIA_TYPE', safeDetail, false);
    case 429:
      return new DesignWorkerError('WORKER_THROTTLED', safeDetail, true);
    case 503:
      return new DesignWorkerError('WORKER_UNAVAILABLE', safeDetail, true);
    default:
      return new DesignWorkerError('WORKER_UNAVAILABLE', safeDetail, false);
  }
}

async function readBoundedBytes(
  response: Response,
  maxBytes: number,
  abortController: AbortController,
  integrityMessage: string,
): Promise<Uint8Array> {
  const rawLength = response.headers.get('content-length');
  if (rawLength !== null) {
    const trimmed = rawLength.trim();
    if (!DIGITS_RE.test(trimmed) || Number(trimmed) > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      abortController.abort();
      throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', integrityMessage, false);
    }
  }

  if (!response.body) {
    return new Uint8Array(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Response exceeded maximum allowed byte size').catch(() => undefined);
        abortController.abort();
        throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', integrityMessage, false);
      }
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (error instanceof DesignWorkerError) throw error;
    throw error;
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

function parseJsonBytes(bytes: Uint8Array): unknown {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker response is not valid UTF-8.', false);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker returned malformed JSON.', false);
  }
}

function mapWorkerErrorPayload(
  status: number,
  parsed: unknown,
  secret: string,
): DesignWorkerError {
  if (workerValidators.Error(parsed)) {
    const err = parsed as unknown as DesignWorkerErrorPayload;
    const message = redactSecret(`Worker rejected request with ${err.code} (HTTP ${status}).`, secret);
    return new DesignWorkerError(err.code, message, err.retryable, err.retryAfterMs);
  }
  return fallbackErrorForStatus(status, secret);
}

/**
 * Authenticated HTTP client adapter implementing all 7 design-worker.v1 operations
 * with host pinning, redirect denial, streaming byte caps, SHA-256 verification, and secret redaction.
 */
export class HttpDesignWorkerAdapter implements DesignWorkerPort {
  private readonly baseUrl: URL;
  private readonly basePathPrefix: string;
  private readonly expectedHostname: string;
  private readonly allowLoopbackHttp: boolean;
  private readonly requestTimeoutMs: number;
  private readonly outputTimeoutMs: number;
  private readonly fetchImpl?: typeof globalThis.fetch;

  constructor(options: HttpDesignWorkerAdapterOptions) {
    const token = typeof options.bearerToken === 'string' ? options.bearerToken.trim() : '';
    if (!token) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker bearer token is required.', false);
    }
    const expectedHost = typeof options.expectedHostname === 'string' ? options.expectedHostname.trim() : '';
    if (!expectedHost) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Expected worker hostname is required.', false);
    }

    const rawBase = typeof options.baseUrl === 'string' ? options.baseUrl.trim() : '';
    if (!rawBase || rawBase.includes('?') || rawBase.includes('#')) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker base URL is invalid.', false);
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawBase);
    } catch {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker base URL could not be parsed.', false);
    }

    if (parsedUrl.username !== '' || parsedUrl.password !== '' || parsedUrl.search !== '' || parsedUrl.hash !== '') {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker base URL must not contain credentials, query, or hash.', false);
    }

    const allowLoopback = options.allowLoopbackHttp === true;
    if (parsedUrl.protocol === 'https:') {
      // Allowed
    } else if (parsedUrl.protocol === 'http:') {
      if (!allowLoopback || !isLoopbackHost(parsedUrl.hostname)) {
        throw new DesignWorkerError(
          'WORKER_INVALID_INPUT',
          'Worker HTTP transport requires HTTPS unless loopback HTTP is explicitly allowed.',
          false,
        );
      }
    } else {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Unsupported worker URL protocol.', false);
    }

    if (parsedUrl.hostname.toLowerCase() !== expectedHost.toLowerCase()) {
      throw new DesignWorkerError(
        'WORKER_INVALID_INPUT',
        'Worker URL hostname does not match expectedHostname.',
        false,
      );
    }

    this.baseUrl = parsedUrl;
    this.basePathPrefix = parsedUrl.pathname.replace(/\/+$/, '');
    this.expectedHostname = expectedHost;
    this.allowLoopbackHttp = allowLoopback;
    this.requestTimeoutMs = assertPositiveMs(options.requestTimeoutMs, DEFAULT_REQUEST_TIMEOUT_MS, 'requestTimeoutMs');
    this.outputTimeoutMs = assertPositiveMs(options.outputTimeoutMs, DEFAULT_OUTPUT_TIMEOUT_MS, 'outputTimeoutMs');
    this.fetchImpl = options.fetchImpl;
    adapterSecrets.set(this, { bearerToken: token });
  }

  toJSON(): Record<string, never> {
    return {};
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return 'HttpDesignWorkerAdapter {}';
  }

  private getSecret(): string {
    const secret = adapterSecrets.get(this);
    if (!secret) {
      throw new DesignWorkerError('WORKER_AUTH_REQUIRED', 'Worker credentials unavailable.', false);
    }
    return secret.bearerToken;
  }

  private buildEndpointUrl(endpointPath: string): string {
    const url = new URL(this.baseUrl.toString());
    url.pathname = `${this.basePathPrefix}${endpointPath}`;
    url.search = '';
    url.hash = '';
    if (
      url.hostname.toLowerCase() !== this.expectedHostname.toLowerCase()
      || url.username !== ''
      || url.password !== ''
      || (url.protocol !== 'https:' && !(this.allowLoopbackHttp && url.protocol === 'http:' && isLoopbackHost(url.hostname)))
    ) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Constructed worker endpoint failed security validation.', false);
    }
    return url.toString();
  }

  private async executeFetch(
    endpointPath: string,
    init: {
      readonly method: string;
      readonly headers?: Record<string, string>;
      readonly body?: Uint8Array | string;
      readonly timeoutMs: number;
    },
  ): Promise<{
    readonly response: Response;
    readonly controller: AbortController;
    readonly clearTimer: () => void;
  }> {
    const token = this.getSecret();
    const targetUrl = this.buildEndpointUrl(endpointPath);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort(new DesignWorkerError('WORKER_UNAVAILABLE', 'Worker request timed out.', true));
    }, init.timeoutMs);
    timer.unref?.();
    const clearTimer = () => clearTimeout(timer);

    const transport = this.fetchImpl ?? globalThis.fetch;
    try {
      const response = await transport(targetUrl, {
        method: init.method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(init.headers ?? {}),
        },
        ...(init.body !== undefined
          ? { body: typeof init.body === 'string' ? init.body : Buffer.from(init.body) }
          : {}),
        redirect: 'error',
        signal: controller.signal,
      });

      if (response.status >= 300 && response.status < 400) {
        clearTimer();
        await response.body?.cancel().catch(() => undefined);
        throw new DesignWorkerError('WORKER_UNAVAILABLE', 'Worker redirects are forbidden.', false);
      }
      return { response, controller, clearTimer };
    } catch (error) {
      clearTimer();
      if (error instanceof DesignWorkerError) {
        throw new DesignWorkerError(
          error.code,
          redactSecret(error.message, token),
          error.retryable,
          error.retryAfterMs,
        );
      }
      const rawMessage = error instanceof Error ? error.message : 'Worker transport error.';
      const safeMessage = redactSecret(rawMessage, token);
      if (isRedirectFetchError(error)) {
        throw new DesignWorkerError('WORKER_UNAVAILABLE', safeMessage, false);
      }
      throw new DesignWorkerError('WORKER_UNAVAILABLE', safeMessage, true);
    }
  }

  private async readJsonResponse(
    response: Response,
    controller: AbortController,
    clearTimer: () => void,
    allowedStatuses: readonly number[],
    validator: ValidateFunction,
    schemaLabel: string,
    options: { readonly allow503Capabilities?: boolean } = {},
  ): Promise<unknown> {
    const token = this.getSecret();
    let bytes: Uint8Array;
    try {
      bytes = await readBoundedBytes(
        response,
        MAX_JSON_RESPONSE_BYTES,
        controller,
        'Worker JSON response exceeded 64 KiB cap.',
      );
    } finally {
      clearTimer();
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    const isJsonContent = contentType.includes('application/json');

    if (options.allow503Capabilities && response.status === 503) {
      if (bytes.byteLength === 0 && !isJsonContent) {
        throw fallbackErrorForStatus(503, token);
      }
      const parsed503 = parseJsonBytes(bytes);
      if (validator(parsed503) && (parsed503 as { ready?: unknown }).ready === false) {
        return parsed503;
      }
      throw mapWorkerErrorPayload(503, parsed503, token);
    }

    if (!allowedStatuses.includes(response.status)) {
      if (bytes.byteLength === 0 || (!isJsonContent && bytes[0] !== 0x7b)) {
        throw fallbackErrorForStatus(response.status, token);
      }
      const parsedErr = parseJsonBytes(bytes);
      throw mapWorkerErrorPayload(response.status, parsedErr, token);
    }

    const parsed = parseJsonBytes(bytes);
    if (!validator(parsed)) {
      throw new DesignWorkerError(
        'WORKER_INTEGRITY_FAILED',
        `Worker ${schemaLabel} payload failed contract validation.`,
        false,
      );
    }
    return parsed;
  }

  async getHealth(): Promise<DesignWorkerHealth> {
    const { response, controller, clearTimer } = await this.executeFetch('/worker/v1/health', {
      method: 'GET',
      headers: { accept: 'application/json' },
      timeoutMs: this.requestTimeoutMs,
    });
    return (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [200],
      workerValidators.Health,
      'Health',
    )) as DesignWorkerHealth;
  }

  async getCapabilities(): Promise<DesignWorkerCapabilities> {
    const { response, controller, clearTimer } = await this.executeFetch('/worker/v1/capabilities', {
      method: 'GET',
      headers: { accept: 'application/json' },
      timeoutMs: this.requestTimeoutMs,
    });
    return (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [200],
      workerValidators.Capabilities,
      'Capabilities',
      { allow503Capabilities: true },
    )) as DesignWorkerCapabilities;
  }

  async stageReference(input: StageDesignWorkerReferenceInput): Promise<DesignWorkerStageReceipt> {
    const attemptId = assertPathId(input.attemptId, 'attemptId');
    const workerEpoch = assertPathId(input.workerEpoch, 'workerEpoch');
    if (input.slot !== 1 && input.slot !== 2) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Invalid staging slot.', false);
    }
    if (!SHA256_RE.test(input.sha256)) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Invalid reference SHA-256 digest.', false);
    }
    if (input.mime !== 'image/jpeg' && input.mime !== 'image/png' && input.mime !== 'image/webp') {
      throw new DesignWorkerError('WORKER_MEDIA_TYPE', 'Unsupported reference media type.', false);
    }
    if (input.bytes.byteLength < 1 || input.bytes.byteLength > MAX_REFERENCE_BYTES) {
      throw new DesignWorkerError('WORKER_LIMIT', 'Staged reference size outside 2 MiB limit.', false);
    }
    if (sha256Hex(input.bytes) !== input.sha256) {
      throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Staged reference checksum mismatch.', false);
    }

    const { response, controller, clearTimer } = await this.executeFetch(
      `/worker/v1/staging/${attemptId}/${input.slot}`,
      {
        method: 'PUT',
        headers: {
          accept: 'application/json',
          'content-type': input.mime,
          'x-worker-epoch': workerEpoch,
          'x-content-sha256': input.sha256,
        },
        body: input.bytes,
        timeoutMs: this.requestTimeoutMs,
      },
    );

    const receipt = (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [200, 201],
      workerValidators.StageReceipt,
      'StageReceipt',
    )) as DesignWorkerStageReceipt;

    if (
      receipt.attemptId !== attemptId
      || receipt.workerEpoch !== workerEpoch
      || receipt.staged.slot !== input.slot
      || receipt.staged.sha256 !== input.sha256
      || receipt.staged.sizeBytes !== input.bytes.byteLength
      || receipt.staged.mime !== input.mime
    ) {
      throw new DesignWorkerError(
        'WORKER_INTEGRITY_FAILED',
        'Worker StageReceipt fields do not match staged reference.',
        false,
      );
    }

    return receipt;
  }

  async submitJob(input: SubmitDesignWorkerJobInput): Promise<DesignWorkerReceipt> {
    const workerEpoch = assertPathId(input.workerEpoch, 'workerEpoch');
    const attemptId = assertPathId(input.request.attemptId, 'attemptId');
    if (input.request.expectedWorkerEpoch !== workerEpoch) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Request expectedWorkerEpoch mismatch.', false);
    }
    if (Buffer.byteLength(input.request.prompt, 'utf8') > MAX_PROMPT_BYTES) {
      throw new DesignWorkerError('WORKER_LIMIT', 'Compiled prompt exceeds 2800 UTF-8 byte limit.', false);
    }
    if (workerRequestDigest(input.request) !== input.request.requestDigest) {
      throw new DesignWorkerError('WORKER_INVALID_INPUT', 'Worker request digest mismatch.', false);
    }
    const serialized = JSON.stringify(input.request);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_REQUEST_BODY_BYTES) {
      throw new DesignWorkerError('WORKER_LIMIT', 'Worker submit body exceeds 64 KiB limit.', false);
    }

    const { response, controller, clearTimer } = await this.executeFetch(`/worker/v1/jobs/${attemptId}`, {
      method: 'PUT',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-worker-epoch': workerEpoch,
      },
      body: serialized,
      timeoutMs: this.requestTimeoutMs,
    });

    const receipt = (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [202],
      workerValidators.Receipt,
      'Receipt',
    )) as DesignWorkerReceipt;

    if (
      receipt.attemptId !== attemptId
      || receipt.workerEpoch !== workerEpoch
      || receipt.specDigest !== input.request.specDigest
      || receipt.requestDigest !== input.request.requestDigest
    ) {
      throw new DesignWorkerError(
        'WORKER_OUTCOME_UNKNOWN',
        'Worker accepted receipt does not match submitted epoch or digests.',
        false,
      );
    }

    return receipt;
  }

  async readJob(input: ReadDesignWorkerJobInput): Promise<DesignWorkerStatus> {
    const attemptId = assertPathId(input.attemptId, 'attemptId');
    const workerEpoch = assertPathId(input.workerEpoch, 'workerEpoch');

    const { response, controller, clearTimer } = await this.executeFetch(`/worker/v1/jobs/${attemptId}`, {
      method: 'GET',
      headers: {
        accept: 'application/json',
        'x-worker-epoch': workerEpoch,
      },
      timeoutMs: this.requestTimeoutMs,
    });

    const status = (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [200],
      workerValidators.Status,
      'Status',
    )) as DesignWorkerStatus;

    if (status.receipt.attemptId !== attemptId || status.receipt.workerEpoch !== workerEpoch) {
      throw new DesignWorkerError(
        'WORKER_OUTCOME_UNKNOWN',
        'Worker status receipt attemptId or epoch mismatch.',
        false,
      );
    }

    return status;
  }

  async cancelJob(input: CancelDesignWorkerJobInput): Promise<DesignWorkerStatus> {
    const attemptId = assertPathId(input.attemptId, 'attemptId');
    const workerEpoch = assertPathId(input.workerEpoch, 'workerEpoch');

    const { response, controller, clearTimer } = await this.executeFetch(`/worker/v1/jobs/${attemptId}/cancel`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'x-worker-epoch': workerEpoch,
      },
      timeoutMs: this.requestTimeoutMs,
    });

    const status = (await this.readJsonResponse(
      response,
      controller,
      clearTimer,
      [200],
      workerValidators.Status,
      'Status',
    )) as DesignWorkerStatus;

    if (status.receipt.attemptId !== attemptId || status.receipt.workerEpoch !== workerEpoch) {
      throw new DesignWorkerError(
        'WORKER_OUTCOME_UNKNOWN',
        'Worker cancel status receipt attemptId or epoch mismatch.',
        false,
      );
    }

    return status;
  }

  async readOutput(input: ReadDesignWorkerOutputInput): Promise<DesignWorkerOutputBytes> {
    const attemptId = assertPathId(input.attemptId, 'attemptId');
    const outputId = assertPathId(input.outputId, 'outputId');
    const workerEpoch = assertPathId(input.workerEpoch, 'workerEpoch');
    const token = this.getSecret();

    const { response, controller, clearTimer } = await this.executeFetch(
      `/worker/v1/jobs/${attemptId}/outputs/${outputId}`,
      {
        method: 'GET',
        headers: {
          accept: 'image/png',
          'x-worker-epoch': workerEpoch,
        },
        timeoutMs: this.outputTimeoutMs,
      },
    );

    try {
      if (response.status !== 200) {
        const errBytes = await readBoundedBytes(
          response,
          MAX_JSON_RESPONSE_BYTES,
          controller,
          'Worker error response exceeded 64 KiB cap.',
        );
        const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
        if (errBytes.byteLength === 0 || (!contentType.includes('application/json') && errBytes[0] !== 0x7b)) {
          throw fallbackErrorForStatus(response.status, token);
        }
        const parsedErr = parseJsonBytes(errBytes);
        throw mapWorkerErrorPayload(response.status, parsedErr, token);
      }

      const contentType = (response.headers.get('content-type') ?? '').split(';', 1)[0]!.trim().toLowerCase();
      if (contentType !== 'image/png') {
        await response.body?.cancel().catch(() => undefined);
        controller.abort();
        throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker output Content-Type must be image/png.', false);
      }

      const rawLength = response.headers.get('content-length')?.trim() ?? '';
      const parsedLength = DIGITS_RE.test(rawLength) ? Number(rawLength) : NaN;
      if (!Number.isInteger(parsedLength) || parsedLength < 1 || parsedLength > MAX_OUTPUT_BYTES) {
        await response.body?.cancel().catch(() => undefined);
        controller.abort();
        throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker output Content-Length missing or invalid.', false);
      }

      const expectedSha = response.headers.get('x-content-sha256')?.trim() ?? '';
      if (!SHA256_RE.test(expectedSha)) {
        await response.body?.cancel().catch(() => undefined);
        controller.abort();
        throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker output X-Content-SHA256 missing or invalid.', false);
      }

      if (!response.body) {
        throw new DesignWorkerError('WORKER_INTEGRITY_FAILED', 'Worker output body missing.', false);
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      const hash = createHash('sha256');
      let actualLength = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          actualLength += value.byteLength;
          if (actualLength > MAX_OUTPUT_BYTES || actualLength > parsedLength) {
            await reader.cancel('Worker output exceeded allowed length').catch(() => undefined);
            controller.abort();
            throw new DesignWorkerError(
              'WORKER_INTEGRITY_FAILED',
              'Worker output stream exceeded allowed byte cap or declared Content-Length.',
              false,
            );
          }
          hash.update(value);
          chunks.push(value);
        }
      } catch (error) {
        await reader.cancel().catch(() => undefined);
        if (error instanceof DesignWorkerError) throw error;
        const msg = error instanceof Error ? error.message : 'Worker output stream failed.';
        throw new DesignWorkerError('WORKER_UNAVAILABLE', redactSecret(msg, token), true);
      }

      if (actualLength !== parsedLength) {
        throw new DesignWorkerError(
          'WORKER_INTEGRITY_FAILED',
          'Worker output byte count does not match Content-Length.',
          false,
        );
      }

      const actualSha = hash.digest('hex');
      if (actualSha !== expectedSha) {
        throw new DesignWorkerError(
          'WORKER_INTEGRITY_FAILED',
          'Worker output SHA-256 verification failed.',
          false,
        );
      }

      const bytes = new Uint8Array(actualLength);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }

      return {
        bytes,
        sha256: actualSha,
        contentLength: actualLength,
        mime: 'image/png',
      };
    } finally {
      clearTimer();
    }
  }
}

export type { DesignWorkerErrorCode };
