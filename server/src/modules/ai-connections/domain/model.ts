export type Protocol = 'openai_chat_completions' | 'openai_responses';
export type Capability = 'product_profile' | 'creative_angle' | 'control_script';
export const capabilities: readonly Capability[] = ['product_profile', 'creative_angle', 'control_script'];
export const ADAPTER_VERSION = 'managed-openai-v1';
export interface ProviderThrottle {
  readonly status: 429;
  readonly category: 'provider_rate_limit' | 'provider_quota' | 'provider_http_429';
  readonly providerCode?: string;
  readonly providerType?: string;
  readonly retryAfterMs?: number;
  readonly rateLimit?: Readonly<Record<string, string>>;
}
export type ProviderFailureClassification =
  | 'provider_rate_limit'
  | 'provider_quota'
  | 'provider_http_429'
  | 'local_budget'
  | 'output_truncation'
  | 'malformed_json'
  | 'invalid_structured_contract'
  | 'invalid_evidence_dependency'
  | 'semantic_validation_failed'
  | 'compilation_failed'
  | 'upstream_unavailable'
  | 'auth_rejected'
  | 'protocol_unsupported';

export interface ProviderResponseMeta {
  readonly httpStatus?: number;
  readonly finishReason?: string | null;
  readonly usage?: {
    readonly inputTokens?: number;
    readonly outputTokens?: number;
    readonly reasoningTokens?: number;
    readonly totalTokens?: number;
  };
  readonly providerRequestId?: string;
  readonly model?: string;
  readonly maxTokens?: number;
  readonly failureClassification?: ProviderFailureClassification;
}

export class ConnectionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly throttle?: ProviderThrottle,
    readonly detail?: string,
    readonly providerMeta?: ProviderResponseMeta,
  ) {
    super(detail ? `${code}: ${detail}` : code); this.name = 'ConnectionError';
  }
}

export const designCapabilities = ['product_understanding', 'campaign_planner', 'marketing_content'] as const;
export type DesignCapability = typeof designCapabilities[number];
export const DESIGN_ADAPTER_VERSION = 'managed-design-v1';
