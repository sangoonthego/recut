import OpenAI from 'openai';
import { qwenHttpDiagnostic, safeQwenFinishReason, safeQwenRequestId,
  type QwenScriptDiagnostic } from './qwen-script-diagnostic';

export const QWEN_MODEL = 'qwen/qwen3.8-omni-flash:free';
export const QWEN_BASE_URL = 'https://api.xkiro.com/v1';
const providersInFlight = new Set<string>();

export type QwenFailure = 'configuration' | 'timeout' | 'transport' | 'incomplete';

export class QwenChatError extends Error {
  constructor(readonly kind: QwenFailure, readonly transient: boolean,
    readonly diagnostic?: QwenScriptDiagnostic) {
    super('Qwen request did not produce a complete result.');
    this.name = 'QwenChatError';
  }
}

/** Carry only an availability signal across error boundaries, never upstream response bodies. */
export function withAvailability<T extends Error>(error: T, source: unknown): T {
  if (source instanceof QwenChatError) {
    const diagnostic = source.diagnostic;
    const status = diagnostic?.httpStatus;
    if (source.kind === 'timeout' || diagnostic?.category === 'provider-transport-error' || diagnostic?.category === 'provider-busy'
      || status !== undefined && ([401, 403, 404, 408, 409, 429].includes(status) || status >= 500))
      Object.assign(error, { providerUnavailable: true });
  } else if (source instanceof Error && 'providerUnavailable' in source && source.providerUnavailable === true) {
    Object.assign(error, { providerUnavailable: true });
  }
  return error;
}

export interface QwenChatConfig {
  apiKey: string;
  transport?: 'groq' | 'max';
  routed?: boolean;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

/** Stateless capability transport. Configuration and credentials are supplied only by BE. */
export class QwenChatClient {
  readonly model: string;
  readonly provider: 'groq' | 'xkiro-qwen';
  private readonly client: OpenAI;
  private readonly secret: string;

  constructor(config: QwenChatConfig) {
    const apiKey = config.apiKey?.trim();
    const timeout = config.timeoutMs ?? 60_000;
    if (!apiKey || !Number.isFinite(timeout) || timeout <= 0) {
      throw new QwenChatError('configuration', false);
    }
    this.provider = config.transport === 'groq' ? 'groq' : 'xkiro-qwen';
    this.model = config.transport === 'groq' ? 'openai/gpt-oss-20b'
      : config.transport === 'max' ? 'qwen/qwen3.8-max:free' : QWEN_MODEL;
    this.secret = apiKey;
    this.client = new OpenAI({ apiKey, baseURL: config.transport === 'groq' ? 'https://api.groq.com/openai/v1' : QWEN_BASE_URL, timeout, maxRetries: 0,
      ...(config.fetch ? { fetch: config.fetch } : {}) });
  }

  async json(system: string, user: string, maxTokens: number): Promise<string> {
    return (await this.jsonWithMetadata(system, user, maxTokens)).content;
  }

  async jsonWithMetadata(system: string, user: string, maxTokens: number): Promise<{
    content: string; finishReason: 'stop'; requestId?: string;
  }> {
    // Do not queue here. A waiting worker could time out before its request starts.
    if (providersInFlight.has(this.provider)) throw new QwenChatError('transport', true, { category: 'provider-busy' });
    providersInFlight.add(this.provider);
    try {
      const { data: response, request_id: requestId } = await this.client.chat.completions.create({ model: this.model,
        messages: [{ role: 'system', content: `${system}\nReturn only one valid JSON object.` },
          { role: 'user', content: user }],
        response_format: { type: 'json_object' },
        ...(this.provider === 'groq' ? { max_completion_tokens: Math.max(2048, maxTokens), reasoning_effort: 'low' as const }
          : { max_tokens: maxTokens }) }).withResponse();
      if (response.choices.length !== 1 || response.choices[0].finish_reason !== 'stop'
        || typeof response.choices[0].message.content !== 'string' || !response.choices[0].message.content) {
        const finishReason = safeQwenFinishReason(response.choices[0]?.finish_reason);
        const safeRequestId = safeQwenRequestId(requestId, this.secret);
        throw new QwenChatError('incomplete', false, { category: 'incomplete',
          ...(finishReason ? { finishReason } : {}), ...(safeRequestId ? { requestId: safeRequestId } : {}) });
      }
      const safeRequestId = safeQwenRequestId(requestId, this.secret);
      return { content: response.choices[0].message.content, finishReason: 'stop',
        ...(safeRequestId ? { requestId: safeRequestId } : {}) };
    } catch (error) {
      if (error instanceof QwenChatError) throw error;
      if (error instanceof OpenAI.APIConnectionTimeoutError)
        throw new QwenChatError('timeout', true, { category: 'provider-timeout' });
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      const diagnostic = status !== undefined && error instanceof OpenAI.APIError
        ? qwenHttpDiagnostic(status, error.code, error.headers, this.secret)
        : { category: 'provider-transport-error' as const };
      if (status && status >= 400 && status < 500 && ![408, 409, 429].includes(status)) {
        throw new QwenChatError('configuration', false, diagnostic);
      }
      const transient = error instanceof OpenAI.APIConnectionError || status === 408 || status === 409
        || status === 429 || (status !== undefined && status >= 500);
      throw new QwenChatError('transport', transient, diagnostic);
    } finally {
      providersInFlight.delete(this.provider);
    }
  }
}
