import type { AiProviderId } from './provider-id';

export type ProviderHealthState =
  | 'ok'
  | 'auth_rejected'
  | 'quota_limited'
  | 'upstream_unavailable'
  | 'not_configured';

export type ProviderHealthErrorCategory = Exclude<ProviderHealthState, 'ok'>;
export type ObservedProviderHealthState = Exclude<ProviderHealthState, 'not_configured'>;

function hasGeminiInvalidApiKeyReason(body: unknown): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const error = (body as Record<string, unknown>).error;
  if (!error || typeof error !== 'object' || Array.isArray(error)) return false;
  const details = (error as Record<string, unknown>).details;
  if (!Array.isArray(details)) return false;
  return details.some(
    (item) =>
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      (item as Record<string, unknown>).reason === 'API_KEY_INVALID',
  );
}

export function classifyProviderHealthResponse(
  provider: AiProviderId,
  status: number,
  body?: unknown,
): ObservedProviderHealthState | undefined {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 401 || status === 403) return 'auth_rejected';
  if (status === 429) return 'quota_limited';
  if (status === 408 || (status >= 500 && status < 600)) return 'upstream_unavailable';
  if (provider === 'gemini' && status === 400 && hasGeminiInvalidApiKeyReason(body)) {
    return 'auth_rejected';
  }
  return undefined;
}

export function classifyProviderHealthError(error?: unknown): 'upstream_unavailable' {
  return error === undefined ? 'upstream_unavailable' : 'upstream_unavailable';
}
