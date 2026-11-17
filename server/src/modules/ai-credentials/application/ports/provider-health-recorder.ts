import type { ProviderHealthState } from '../../domain/provider-health';
import type { AiProviderId } from '../../domain/provider-id';

export interface ProviderHealthRecorder {
  record(provider: AiProviderId, state: ProviderHealthState, at: Date): Promise<void>;
}
