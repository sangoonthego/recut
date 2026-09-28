import type { paths, components } from '../../contracts/generated/public';

export type ApiErrorDto = components['schemas']['Error'];
export class PublicApiError extends Error {
  constructor(public readonly status: number, public readonly payload: ApiErrorDto) { super(payload.message); }
}
type HttpMethod = 'get' | 'post' | 'put' | 'patch';
type PathFor<M extends HttpMethod> = { [P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never }[keyof paths];
type Operation<P extends keyof paths, M extends HttpMethod> = paths[P][M];
type RequestBody<O> = O extends { requestBody: { content: { 'application/json': infer B } } } ? B : never;
type ResponseBody<O> = O extends { responses: infer R } ? {
  [S in keyof R]: S extends 200 | 201 | 202 ? R[S] extends { content: { 'application/json': infer B } } ? B : never : never
}[keyof R] : never;

/** Opt-in data layer. Offline UI is not silently switched to live state. Tokens remain in memory. */
export function createPublicClient(getToken: () => string | undefined, baseUrl = '') {
  return async <M extends HttpMethod, P extends PathFor<M>>(method: M, path: P, options: {
    params?: Record<string, string>; body?: RequestBody<Operation<P, M>>; idempotencyKey?: string; signal?: AbortSignal;
  } = {}): Promise<ResponseBody<Operation<P, M>>> => {
    const url = path.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!options.params?.[key]) throw new Error(`Missing path parameter: ${key}`);
      return encodeURIComponent(options.params[key]);
    });
    const token = getToken();
    const response = await fetch(`${baseUrl}${url}`, {
      method: method.toUpperCase(), signal: options.signal,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}) },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const result: unknown = await response.json();
    if (!response.ok) throw new PublicApiError(response.status, result as ApiErrorDto);
    return result as ResponseBody<Operation<P, M>>;
  };
}

/** Browser client. Development authentication is injected by Vite's server-side proxy. */
export const publicClient = createPublicClient(() => {
  if (typeof window === 'undefined') return undefined;
  return window.sessionStorage.getItem('recut.devToken') ?? undefined;
});
