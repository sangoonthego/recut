/// <reference types="vite/client" />
import type { paths } from '../../contracts/generated/public';
import type { AuthPort } from '../features/auth/model/auth-port';
import { getBrowserAuthPort } from '../infrastructure/auth/supabase-auth';
import { PublicApiError } from '../infrastructure/http/errors';
import { requestJson } from '../infrastructure/http/transport';
export { PublicApiError } from '../infrastructure/http/errors';
export type { ApiErrorDto } from '../infrastructure/http/errors';

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
type PathFor<M extends HttpMethod> = { [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never }[keyof paths];
type Operation<P extends keyof paths, M extends HttpMethod> = paths[P][M];
type RequestBody<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B
  : O extends { requestBody: { content: { 'multipart/form-data': unknown } } } ? FormData : never;
type ResponseType = 'json' | 'blob';
type ResponseBody<O, T extends ResponseType = 'json'> = T extends 'blob' ? Blob : O extends { responses: infer R } ? {
  [S in keyof R]: S extends 200 | 201 | 202 ? R[S] extends { content: { 'application/json': infer B } } ? B : never : never
}[keyof R] : never;

export interface PublicClientOptions<TBody, T extends ResponseType = 'json'> {
  params?: Record<string, string>;
  query?: Record<string, string | undefined>;
  body?: TBody;
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  allowEmptySuccess?: boolean;
  responseType?: T;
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
  return async <M extends HttpMethod, P extends PathFor<M>, T extends ResponseType = 'json'>(method: M, path: P, options: PublicClientOptions<RequestBody<Operation<P, M>>, T> = {}): Promise<ResponseBody<Operation<P, M>, T>> => {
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
    return await requestJson(method, `${baseUrl}${url}${suffix}`, token ?? undefined, options) as ResponseBody<Operation<P, M>, T>;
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
export async function publicClient<M extends HttpMethod, P extends PathFor<M>, T extends ResponseType = 'json'>(
  method: M,
  path: P,
  options: PublicClientOptions<RequestBody<Operation<P, M>>, T> = {},
): Promise<ResponseBody<Operation<P, M>, T>> {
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
  let sentToken: string | null = null;

  const request = async () => {
    await assertIdentity(port, subject);
    const token = await currentToken(port);
    if (!token) throw authorizationRequired();
    await assertIdentity(port, subject);
    sentToken = token;
    return createPublicClient(() => token)(method, path, options);
  };

  try {
    const result = await request();
    await assertIdentity(port, subject);
    publishResult(subject);
    return result;
  } catch (cause) {
    let error = cause instanceof PublicApiError ? cause : authUnavailable();
    if (options.signal?.aborted || error.code === 'REQUEST_ABORTED') throw error;
    try {
      await assertIdentity(port, subject);
      if (error.status === 401 && method === 'get' && sentToken && !options.signal?.aborted) {
        const token = await currentToken(port);
        // A background refresh or another request may already have replaced the rejected token.
        const refreshed = token === sentToken && !options.signal?.aborted ? await port.refreshSession().catch(async () => {
          // A definitive refresh failure can remove the provider session and sign the user out.
          await assertIdentity(port, subject);
          throw authUnavailable();
        }) : null;
        if ((token && token !== sentToken) || refreshed?.subject === subject) {
          const result = await request();
          await assertIdentity(port, subject);
          publishResult(subject);
          return result;
        }
      }
    } catch (retryCause) {
      error = retryCause instanceof PublicApiError ? retryCause : authUnavailable();
    }
    if (options.signal?.aborted || error.code === 'REQUEST_ABORTED') throw error;
    if (error.code !== 'AUTH_UNAVAILABLE') await assertIdentity(port, subject);
    // Design configuration and Design Generation feature/job failures (5xx, 503, timeouts,
    // transient provider/network errors) must stay isolated inside the Design Generation workspace
    // so an already-authenticated user never loses their loaded campaign, generated images, or profile.
    const designConfigUnavailable = error.status === 503 && error.code === 'DESIGN_CONFIG_UNAVAILABLE'
      && (path === '/api/v1/admin/ai-projects/{projectId}/design-config'
        || path === '/api/v1/admin/ai-model-selections/{selectionId}/design-tests');
    const defaultsUnavailable = error.status === 503
      && (path === '/api/v1/admin/ai-defaults/video' || path === '/api/v1/admin/ai-defaults/design')
      && ['AI_DEFAULTS_UNAVAILABLE', 'CREDENTIAL_STORE_DISABLED', 'DESIGN_CONFIG_UNAVAILABLE'].includes(error.code);
    const isDesignFeatureEndpoint =
      path.startsWith('/api/v1/design-campaigns/')
      || path.startsWith('/api/v1/design-jobs/')
      || path === '/api/v1/projects/{projectId}/design-campaign';
    const isAuthRejection = error.status === 401 || error.code === 'IDENTITY_COLLISION';
    const designFeatureLocalFailure = isDesignFeatureEndpoint && !isAuthRejection
      && ((error.status !== undefined && error.status >= 500)
        || ['NETWORK_ERROR', 'TIMEOUT', 'SERVER_UNAVAILABLE', 'SERVICE_UNAVAILABLE',
          'DESIGN_WORKER_UNAVAILABLE', 'DESIGN_BUDGET_EXHAUSTED', 'AI_PROVIDER_UNAVAILABLE',
          'AI_UPSTREAM_UNAVAILABLE', 'AI_QUOTA_LIMITED', 'AI_TIMEOUT',
          'DESIGN_CAPABILITY_INVALID_OUTPUT', 'INTERNAL_ERROR'].includes(error.code));
    const featureNotImplemented = error.status === 501 && error.code === 'DESIGN_NOT_IMPLEMENTED';
    if (!designConfigUnavailable && !defaultsUnavailable && !designFeatureLocalFailure && !featureNotImplemented) {
      publishResult(subject, error);
    }
    throw error;
  }
}
