import type { paths } from '../../contracts/generated/public';
import {
  type ApiErrorDto,
  isApiErrorDto,
  PublicApiError,
  publicApiErrorFromDto,
} from './errors';

export { PublicApiError } from './errors';
export type { ApiErrorDto } from './errors';

type HttpMethod = 'get' | 'post' | 'put' | 'patch';
type PathFor<M extends HttpMethod> = { [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never }[keyof paths];
type Operation<P extends keyof paths, M extends HttpMethod> = paths[P][M];
type RequestBody<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B : never;
type ResponseBody<O> = O extends { responses: infer R } ? {
  [S in keyof R]: S extends 200 | 201 | 202 ? R[S] extends { content: { 'application/json': infer B } } ? B : never : never
}[keyof R] : never;

export interface PublicClientOptions<TBody> {
  params?: Record<string, string>;
  body?: TBody;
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

/** Opt-in data layer. Offline UI is not silently switched to live state. Tokens remain in memory. */
export function createPublicClient(getToken: () => string | undefined, baseUrl = '') {
  return async <M extends HttpMethod, P extends PathFor<M>>(method: M, path: P, options: PublicClientOptions<
    RequestBody<Operation<P, M>>
  > = {}): Promise<ResponseBody<Operation<P, M>>> => {
    const url = path.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!options.params?.[key]) {
        throw new PublicApiError({ code: 'INTERNAL_ERROR', message: `Missing API path parameter: ${key}` });
      }
      return encodeURIComponent(options.params[key]);
    });
    const token = getToken();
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
      const response = await fetch(`${baseUrl}${url}`, {
        method: method.toUpperCase(),
        signal: controller.signal,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      return await parseResponse(response, options.allowEmptySuccess === true) as ResponseBody<Operation<P, M>>;
    } catch (cause) {
      if (cause instanceof PublicApiError) throw cause;
      if (controller.signal.aborted) {
        throw new PublicApiError({
          code: timedOut ? 'TIMEOUT' : 'REQUEST_ABORTED',
          retryable: timedOut,
          cause,
        });
      }
      throw new PublicApiError({ code: 'NETWORK_ERROR', retryable: true, cause });
    } finally {
      if (timer !== undefined) globalThis.clearTimeout(timer);
      options.signal?.removeEventListener('abort', abortFromCaller);
    }
  };
}

/** Browser client. Development authentication is injected by Vite's server-side proxy. */
export const publicClient = createPublicClient(() => {
  if (typeof window === 'undefined') return undefined;
  return window.sessionStorage.getItem('recut.devToken') ?? undefined;
});
