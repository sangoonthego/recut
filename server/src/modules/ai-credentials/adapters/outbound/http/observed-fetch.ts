import {
  classifyProviderHealthError,
  classifyProviderHealthResponse,
} from '../../../domain/provider-health';
import type { AiProviderId } from '../../../domain/provider-id';
import type { ProviderHealthRecorder } from '../../../application/ports/provider-health-recorder';

async function safeRecord(
  recorder: ProviderHealthRecorder,
  provider: AiProviderId,
  state: 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable',
  at: Date,
): Promise<void> {
  try {
    await recorder.record(provider, state, at);
  } catch {
    // Health recording is best-effort and must never fail or alter upstream responses (E4).
  }
}

export function createObservedFetch(
  provider: AiProviderId,
  recorder: ProviderHealthRecorder,
  baseFetch?: typeof globalThis.fetch,
  clock: () => Date = () => new Date(),
): typeof globalThis.fetch {
  return async (input, init) => {
    // Resolve globalThis.fetch at call time so test mocks installed after construction still work (R11).
    const transport = baseFetch ?? globalThis.fetch;
    let response: Response;
    try {
      response = await transport(input, init);
    } catch (error) {
      await safeRecord(recorder, provider, classifyProviderHealthError(error), clock());
      throw error;
    }

    let body: unknown;
    if (provider === 'gemini' && response.status === 400) {
      try {
        body = await response.clone().json();
      } catch {
        body = undefined;
      }
    }

    const classified = classifyProviderHealthResponse(provider, response.status, body);
    if (classified) {
      await safeRecord(recorder, provider, classified, clock());
    }
    return response;
  };
}
