import { classifyProviderHealthResponse } from '../../../domain/provider-health';
import type { AiProviderId } from '../../../domain/provider-id';
import type { KeyProbe, KeyProbeOutcome, ProbeResult } from '../../../application/ports/key-probe';

const DEFAULT_PROBE_TIMEOUT_MS = 10_000;

interface ProbeTarget {
  readonly url: string;
  headers(apiKey: string): Record<string, string>;
}

const PROBE_TARGETS: Readonly<Record<AiProviderId, ProbeTarget>> = {
  xkiro: {
    url: 'https://api.xkiro.com/v1/models',
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/models',
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  },
  openai: {
    url: 'https://api.openai.com/v1/models',
    headers: (apiKey) => ({ Authorization: `Bearer ${apiKey}` }),
  },
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    headers: (apiKey) => ({ 'x-goog-api-key': apiKey }),
  },
};

export class HttpKeyProbe implements KeyProbe {
  constructor(
    private readonly baseFetch?: typeof globalThis.fetch,
    private readonly timeoutMs: number = DEFAULT_PROBE_TIMEOUT_MS,
  ) {}

  async probe(provider: AiProviderId, apiKey: string): Promise<ProbeResult> {
    const target = PROBE_TARGETS[provider];
    const transport = this.baseFetch ?? globalThis.fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await transport(target.url, {
        method: 'GET',
        headers: target.headers(apiKey),
        signal: controller.signal,
      });

      let body: unknown;
      if (provider === 'gemini' && response.status === 400) {
        try {
          body = await response.json();
        } catch {
          body = undefined;
        }
      }

      const classified: KeyProbeOutcome =
        classifyProviderHealthResponse(provider, response.status, body) ?? 'upstream_unavailable';
      return { result: classified };
    } catch {
      return { result: 'upstream_unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }
}
