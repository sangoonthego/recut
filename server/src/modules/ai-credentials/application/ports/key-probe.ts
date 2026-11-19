import type { AiProviderId } from '../../domain/provider-id';

export type KeyProbeOutcome = 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable';

export interface ProbeResult {
  readonly result: KeyProbeOutcome;
}

export interface KeyProbe {
  probe(provider: AiProviderId, apiKey: string): Promise<ProbeResult>;
}
