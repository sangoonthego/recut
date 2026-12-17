export type Protocol = 'openai_chat_completions' | 'openai_responses';
export type Capability = 'product_profile' | 'creative_angle' | 'control_script';
export const capabilities: readonly Capability[] = ['product_profile', 'creative_angle', 'control_script'];
export const ADAPTER_VERSION = 'managed-openai-v1';
export class ConnectionError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code); this.name = 'ConnectionError';
  }
}

export const designCapabilities = ['product_understanding', 'campaign_planner', 'marketing_content'] as const;
export type DesignCapability = typeof designCapabilities[number];
export const DESIGN_ADAPTER_VERSION = 'managed-design-v1';
