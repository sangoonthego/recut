import type { ProviderThrottle } from '../../domain/model';

export interface ProviderResponse { status: number; body: unknown; throttle?: ProviderThrottle }
export interface ConnectionTransport {
  request(baseUrl: string, apiKey: string, suffix: '/models' | '/responses' | '/chat/completions',
    body?: unknown, signal?: AbortSignal, payloadKind?: 'design-images'): Promise<ProviderResponse>;
}
