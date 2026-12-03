import { type ApiErrorDto, isApiErrorDto, PublicApiError, publicApiErrorFromDto } from './errors';

export interface TransportOptions {
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  allowEmptySuccess?: boolean;
}

const DEFAULT_TIMEOUT_MS = 15_000;

const retryableStatus = (status: number) => status === 408 || status === 429 || status >= 500;
const jsonContentType = (contentType: string | null) => {
  const mediaType = contentType?.split(';', 1)[0]?.trim().toLowerCase();
  return mediaType === 'application/json'
    || Boolean(mediaType?.startsWith('application/') && mediaType.endsWith('+json'));
};

const safeRequestId = (value: string | null) => value && /^[a-zA-Z0-9_-]{1,100}$/.test(value) ? value : undefined;

function responseError(code: string, response: Response, requestId: string | undefined, cause?: unknown) {
  return new PublicApiError({
    code,
    status: response.status,
    retryable: retryableStatus(response.status),
    requestId,
    cause,
  });
}

async function parseResponse(response: Response, allowEmptySuccess: boolean): Promise<unknown> {
  const requestId = safeRequestId(response.headers.get('x-request-id'));
  let body: string;
  try {
    body = await response.text();
  } catch (cause) {
    throw responseError('BAD_RESPONSE', response, requestId, cause);
  }

  const empty = body.trim().length === 0;
  if (response.ok && (response.status === 204 || response.status === 205 || (empty && allowEmptySuccess))) {
    return undefined;
  }
  if (empty) {
    throw responseError(response.ok ? 'BAD_RESPONSE' : 'EMPTY_ERROR_RESPONSE', response, requestId);
  }
  if (!jsonContentType(response.headers.get('content-type'))) {
    const code = !response.ok && [502, 503, 504].includes(response.status) ? 'SERVER_UNAVAILABLE' : 'BAD_RESPONSE';
    throw responseError(code, response, requestId);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (cause) {
    throw responseError('INVALID_JSON_RESPONSE', response, requestId, cause);
  }

  if (response.ok) return parsed;
  if (!isApiErrorDto(parsed)) throw responseError('BAD_RESPONSE', response, requestId);
  throw publicApiErrorFromDto(response.status, parsed as ApiErrorDto, requestId);
}


/** Technical transport only: cancellation, timeout, headers and fail-closed response parsing. */
export async function requestJson(method: string, url: string, token: string | undefined, options: TransportOptions = {}): Promise<unknown> {
    const controller = new AbortController();
    let timedOut = false;
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const abortFromCaller = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) abortFromCaller();
    else options.signal?.addEventListener('abort', abortFromCaller, { once: true });
    const timer = timeoutMs > 0 ? globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs) : undefined;

    try {
      // Async credential lookup can finish after the caller has cancelled.
      // Do not enter fetch with an already-aborted signal.
      if (controller.signal.aborted) {
        throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
      }
      const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
      const response = await fetch(url, {
        method: method.toUpperCase(),
        signal: controller.signal,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
          ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        },
        body: options.body ? (isFormData ? options.body as FormData : JSON.stringify(options.body)) : undefined,
      });
      const parsed = await parseResponse(response, options.allowEmptySuccess === true);
      // Some fetch/test adapters resolve after abort. Such a result must never
      // commit a cancelled query or mutation into the next identity's UI.
      if (controller.signal.aborted) {
        throw new PublicApiError({ code: timedOut ? 'TIMEOUT' : 'REQUEST_ABORTED', retryable: timedOut });
      }
      return parsed;
    } catch (cause) {
      if (controller.signal.aborted) {
        throw new PublicApiError({
          code: timedOut ? 'TIMEOUT' : 'REQUEST_ABORTED',
          retryable: timedOut,
          cause,
        });
      }
      if (cause instanceof PublicApiError) throw cause;
      throw new PublicApiError({ code: 'NETWORK_ERROR', retryable: true, cause });
    } finally {
      if (timer !== undefined) globalThis.clearTimeout(timer);
      options.signal?.removeEventListener('abort', abortFromCaller);
    }
}

/** Technical binary fetch (e.g. authenticated product media content) with identical abort/timeout handling. */
export async function requestBinary(url: string, token: string | undefined, options: Pick<TransportOptions, 'signal' | 'timeoutMs'> = {}): Promise<Blob> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const abortFromCaller = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) abortFromCaller();
  else options.signal?.addEventListener('abort', abortFromCaller, { once: true });
  const timer = timeoutMs > 0 ? globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs) : undefined;
  try {
    if (controller.signal.aborted) throw new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!response.ok) {
      await parseResponse(response, false);
      throw responseError('BAD_RESPONSE', response, safeRequestId(response.headers.get('x-request-id')));
    }
    const blob = await response.blob();
    if (controller.signal.aborted) {
      throw new PublicApiError({ code: timedOut ? 'TIMEOUT' : 'REQUEST_ABORTED', retryable: timedOut });
    }
    return blob;
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new PublicApiError({ code: timedOut ? 'TIMEOUT' : 'REQUEST_ABORTED', retryable: timedOut, cause });
    }
    if (cause instanceof PublicApiError) throw cause;
    throw new PublicApiError({ code: 'NETWORK_ERROR', retryable: true, cause });
  } finally {
    if (timer !== undefined) globalThis.clearTimeout(timer);
    options.signal?.removeEventListener('abort', abortFromCaller);
  }
}
