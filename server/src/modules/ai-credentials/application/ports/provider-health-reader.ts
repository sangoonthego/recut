import type { ProviderHealthState } from '../../domain/provider-health';
import type { AiProviderId } from '../../domain/provider-id';

export interface ProviderHealthSnapshot {
  readonly provider: AiProviderId;
  readonly state: ProviderHealthState;
  readonly lastOkAt: Date | null;
  readonly lastErrorAt: Date | null;
  readonly lastErrorCategory: ProviderHealthState | null;
}

export interface ProviderHealthReader {
  list(): Promise<readonly ProviderHealthSnapshot[]>;
  get(provider: AiProviderId): Promise<ProviderHealthSnapshot | undefined>;
}
