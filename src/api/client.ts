/// <reference types="vite/client" />
import type { paths } from '../../contracts/generated/public';
import type { AuthPort } from '../features/auth/model/auth-port';
import { getBrowserAuthPort } from '../infrastructure/auth/supabase-auth';
import { PublicApiError } from '../infrastructure/http/errors';
import { requestBinary, requestJson } from '../infrastructure/http/transport';
export { PublicApiError } from '../infrastructure/http/errors';
export type { ApiErrorDto } from '../infrastructure/http/errors';

type HttpMethod = 'get' | 'post' | 'put' | 'patch';
type PathFor<M extends HttpMethod> = { [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never }[keyof paths];
type Operation<P extends keyof paths, M extends HttpMethod> = paths[P][M];
type RequestBody<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B : never;
type ResponseBody<O> = O extends { responses: infer R } ? {
  [S in keyof R]: S extends 200 | 201 | 202 ? R[S] extends { content: { 'application/json': infer B } } ? B : never : never
}[keyof R] : never;

export interface PublicClientOptions<TBody> {
  params?: Record<string, string>;
  query?: Record<string, string | undefined>;
  body?: TBody;
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  allowEmptySuccess?: boolean;
}

export interface BackendAuthEvent {
  kind: 'accepted' | 'rejected' | 'unavailable';
  /** Provider subject captured before this request, never an access token. */
  subject: string;
  status?: number;
  code?: string;
}

const backendAuthListeners = new Set<(event: BackendAuthEvent) => void>();

export function subscribeBackendAuth(listener: (event: BackendAuthEvent) => void): () => void {
  backendAuthListeners.add(listener);
  return () => backendAuthListeners.delete(listener);
}

function publishBackendAuth(event: BackendAuthEvent) {
  for (const listener of backendAuthListeners) {
    try { listener(event); } catch { /* An observer must never change the API result. */ }
  }
}

type TokenGetter = () => string | null | undefined | Promise<string | null | undefined>;

/** Public-contract typed facade, with one technical HTTP implementation. */
export function createPublicClient(getToken: TokenGetter, baseUrl = '') {
  return async <M extends HttpMethod, P extends PathFor<M>>(method: M, path: P, options: PublicClientOptions<RequestBody<Operation<P, M>>> = {}): Promise<ResponseBody<Operation<P, M>>> => {
    const url = path.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!options.params?.[key]) throw new PublicApiError({ code: 'INTERNAL_ERROR', message: `Missing API path parameter: ${key}` });
      return encodeURIComponent(options.params[key]);
    });
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) query.set(key, value);
    }
    const suffix = query.size ? `?${query.toString()}` : '';
    const token = await getToken();
    return await requestJson(method, `${baseUrl}${url}${suffix}`, token ?? undefined, options) as ResponseBody<Operation<P, M>>;
  };
}

const devClient = createPublicClient(() => undefined);
const authorizationRequired = () => new PublicApiError({ code: 'UNAUTHORIZED', status: 401, retryable: false });
const authUnavailable = () => new PublicApiError({ code: 'AUTH_UNAVAILABLE', retryable: true });
const identityChanged = () => new PublicApiError({ code: 'REQUEST_ABORTED', retryable: false });

async function currentToken(port: AuthPort): Promise<string | null> {
  try { return await port.getAccessToken(); }
  catch { throw authUnavailable(); }
}

async function assertIdentity(port: AuthPort, subject: string): Promise<void> {
  let current: Awaited<ReturnType<AuthPort['getSession']>>;
  try { current = await port.getSession(); }
  catch { throw authUnavailable(); }
  if (current?.subject !== subject) throw identityChanged();
}

function publishResult(subject: string, error?: PublicApiError) {
  if (!error) return publishBackendAuth({ kind: 'accepted', subject });
  if (error.status === 401 || error.code === 'IDENTITY_COLLISION') {
    return publishBackendAuth({ kind: 'rejected', subject, status: error.status, code: error.code });
  }
  if (error.status === 503 || (error.status !== undefined && error.status >= 500)
    || ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_UNAVAILABLE', 'AUTH_UNAVAILABLE'].includes(error.code)) {
    return publishBackendAuth({ kind: 'unavailable', subject, status: error.status, code: error.code });
  }
  if (error.status !== undefined) publishBackendAuth({ kind: 'accepted', subject, status: error.status });
}

/** Browser client: explicit dev proxy mode or a Supabase access JWT. */
export async function publicClient<M extends HttpMethod, P extends PathFor<M>>(
  method: M,
  path: P,
  options: PublicClientOptions<RequestBody<Operation<P, M>>> = {},
): Promise<ResponseBody<Operation<P, M>>> {
  // Health is the single public Backend operation and cannot prove identity.
  if (path === '/api/v1/health') return devClient(method, path, options);
  const mode = import.meta.env.VITE_AUTH_MODE;
  if (mode === 'dev') return devClient(method, path, options);
  if (mode !== 'supabase') throw new PublicApiError({ code: 'AUTH_CONFIGURATION', retryable: false });

  let port: AuthPort;
  try { port = getBrowserAuthPort(); }
  catch { throw new PublicApiError({ code: 'AUTH_CONFIGURATION', retryable: false }); }

  let session: Awaited<ReturnType<AuthPort['getSession']>>;
  try { session = await port.getSession(); }
  catch { throw authUnavailable(); }
  if (!session) throw authorizationRequired();
  const subject = session.subject;

  const request = async () => {
    await assertIdentity(port, subject);
    const token = await currentToken(port);
    if (!token) throw authorizationRequired();
    await assertIdentity(port, subject);
    return createPublicClient(() => token)(method, path, options);
  };

  try {
    const result = await request();
    await assertIdentity(port, subject);
    publishResult(subject);
    return result;
  } catch (cause) {
    let error = cause instanceof PublicApiError ? cause : authUnavailable();
    await assertIdentity(port, subject);
    if (error.status === 401 && method === 'get' && !options.signal?.aborted) {
      try {
        const refreshed = await port.refreshSession();
        if (refreshed?.subject === subject) {
          const result = await request();
          await assertIdentity(port, subject);
          publishResult(subject);
          return result;
        }
      } catch (retryCause) {
        error = retryCause instanceof PublicApiError ? retryCause : error;
        await assertIdentity(port, subject);
      }
    }
    publishResult(subject, error);
    throw error;
  }
}

async function runAuthenticated<T>(method: string, execute: (token: string | undefined) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const mode = import.meta.env.VITE_AUTH_MODE;
  if (mode === 'dev') return execute(undefined);
  if (mode !== 'supabase') throw new PublicApiError({ code: 'AUTH_CONFIGURATION', retryable: false });

  let port: AuthPort;
  try { port = getBrowserAuthPort(); }
  catch { throw new PublicApiError({ code: 'AUTH_CONFIGURATION', retryable: false }); }

  let session: Awaited<ReturnType<AuthPort['getSession']>>;
  try { session = await port.getSession(); }
  catch { throw authUnavailable(); }
  if (!session) throw authorizationRequired();
  const subject = session.subject;

  const request = async () => {
    await assertIdentity(port, subject);
    const token = await currentToken(port);
    if (!token) throw authorizationRequired();
    await assertIdentity(port, subject);
    return execute(token);
  };

  try {
    const result = await request();
    await assertIdentity(port, subject);
    publishResult(subject);
    return result;
  } catch (cause) {
    let error = cause instanceof PublicApiError ? cause : authUnavailable();
    await assertIdentity(port, subject);
    if (error.status === 401 && method === 'get' && !signal?.aborted) {
      try {
        const refreshed = await port.refreshSession();
        if (refreshed?.subject === subject) {
          const result = await request();
          await assertIdentity(port, subject);
          publishResult(subject);
          return result;
        }
      } catch (retryCause) {
        error = retryCause instanceof PublicApiError ? retryCause : error;
        await assertIdentity(port, subject);
      }
    }
    publishResult(subject, error);
    throw error;
  }
}

/** Authenticated request for review-candidate public endpoints (e.g. product-media multipart/list). */
export async function publicRequest<TResponse>(
  method: HttpMethod | 'delete',
  urlPath: string,
  options: PublicClientOptions<unknown> = {},
): Promise<TResponse> {
  const url = urlPath.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!options.params?.[key]) throw new PublicApiError({ code: 'INTERNAL_ERROR', message: `Missing API path parameter: ${key}` });
    return encodeURIComponent(options.params[key]);
  });
  return runAuthenticated(method, token => requestJson(method, url, token, options) as Promise<TResponse>, options.signal);
}

/** Authenticated binary fetch for stored product media content. */
export async function publicBinary(urlPath: string, options: Pick<PublicClientOptions<never>, 'params' | 'signal' | 'timeoutMs'> = {}): Promise<Blob> {
  const url = urlPath.replace(/\{(\w+)\}/g, (_, key: string) => {
    if (!options.params?.[key]) throw new PublicApiError({ code: 'INTERNAL_ERROR', message: `Missing API path parameter: ${key}` });
    return encodeURIComponent(options.params[key]);
  });
  return runAuthenticated('get', token => requestBinary(url, token, options), options.signal);
}
