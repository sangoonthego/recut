export interface ProviderResponse { status: number; body: unknown }
export interface ConnectionTransport {
  request(baseUrl: string, apiKey: string, suffix: '/models' | '/responses' | '/chat/completions',
    body?: unknown, signal?: AbortSignal, payloadKind?: 'design-images'): Promise<ProviderResponse>;
}
