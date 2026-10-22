import type { paths } from '../../contracts/generated/public';
import { PublicApiError } from '../infrastructure/http/errors';
import { requestJson } from '../infrastructure/http/transport';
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
  body?: TBody;
  idempotencyKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  allowEmptySuccess?: boolean;
}

/** Public-contract typed facade, with one technical HTTP implementation. */
export function createPublicClient(getToken: () => string | undefined, baseUrl = '') {
  return async <M extends HttpMethod, P extends PathFor<M>>(method: M, path: P, options: PublicClientOptions<RequestBody<Operation<P, M>>> = {}): Promise<ResponseBody<Operation<P, M>>> => {
    const url = path.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!options.params?.[key]) throw new PublicApiError({ code: 'INTERNAL_ERROR', message: `Missing API path parameter: ${key}` });
      return encodeURIComponent(options.params[key]);
    });
    return await requestJson(method, `${baseUrl}${url}`, getToken(), options) as ResponseBody<Operation<P, M>>;
  };
}
/** Browser client. Development authentication is injected by Vite's server-side proxy. */
export const publicClient = createPublicClient(() => {
  if (typeof window === 'undefined') return undefined;
  return window.sessionStorage.getItem('recut.devToken') ?? undefined;
});
