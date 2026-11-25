import OpenAI from 'openai';
import { GENERATION_PROMPT_VERSION, GENERATION_SYSTEM_PROMPT, generationResponseSchema } from '../prompts/generation';
import { normalizeAdaptiveContext, type AdaptiveContext } from '../src/generation-preparation/adaptive-context';
import type { GenerationPromptProvider } from '../src/generation-preparation/adaptive-compiler';
import { digest, freeze, GenerationError, parse, promptDraftSchema } from '../src/generation-preparation/generation-spec';

export const GROQ_GENERATION_MODEL = 'openai/gpt-oss-120b';
export const GROQ_GENERATION_ENDPOINT = 'https://api.groq.com/openai/v1';

/** Explicit private projection: model-authored shot text only. Trusted source/timing/provenance
 * fields are assembled by the existing compiler, then the unchanged canonical spec is validated. */
export const groqGenerationResponseSchema = freeze(structuredClone(generationResponseSchema));
export function validateGroqGenerationSchema(raw: unknown): void {
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new GenerationError('GEN_GROQ_SCHEMA_INCOMPATIBLE');
    const schema = value as Record<string, unknown>;
    if (!['object', 'array', 'string'].includes(String(schema.type))) throw new GenerationError('GEN_GROQ_SCHEMA_INCOMPATIBLE');
    if (schema.type === 'object') {
      const props = schema.properties;
      if (!props || typeof props !== 'object' || Array.isArray(props) || schema.additionalProperties !== false
        || !Array.isArray(schema.required) || new Set(schema.required).size !== Object.keys(props).length
        || schema.required.length !== Object.keys(props).length || !Object.keys(props).every(k => (schema.required as unknown[]).includes(k)))
        throw new GenerationError('GEN_GROQ_SCHEMA_INCOMPATIBLE');
      Object.values(props).forEach(visit);
    } else if (schema.type === 'array') visit(schema.items);
  };
  visit(raw);
}
export interface GroqGenerationConfig {
  apiKey: string; model?: string; timeoutMs?: number; maxCompletionTokens?: number; fetch?: typeof globalThis.fetch;
}
export class GroqGenerationProvider implements GenerationPromptProvider {
  readonly descriptor;
  private readonly client: OpenAI;
  private readonly maxCompletionTokens: number;
  constructor(config: GroqGenerationConfig) {
    const key = config.apiKey?.trim(), model = config.model ?? GROQ_GENERATION_MODEL;
    const timeout = config.timeoutMs ?? 30_000;
    this.maxCompletionTokens = config.maxCompletionTokens ?? 4096;
    if (!key) throw new GenerationError('GEN_GROQ_KEY_MISSING');
    if (model !== GROQ_GENERATION_MODEL) throw new GenerationError('GEN_GROQ_MODEL_UNSUPPORTED');
    if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 120_000 || !Number.isInteger(this.maxCompletionTokens)
      || this.maxCompletionTokens < 256 || this.maxCompletionTokens > 8192) throw new GenerationError('GEN_GROQ_CONFIGURATION');
    validateGroqGenerationSchema(groqGenerationResponseSchema);
    this.client = new OpenAI({ apiKey: key, baseURL: GROQ_GENERATION_ENDPOINT, timeout, maxRetries: 0,
      ...(config.fetch ? { fetch: config.fetch } : {}) });
    this.descriptor = freeze({ provider: 'groq', model, promptVersion: GENERATION_PROMPT_VERSION,
      configurationVersion: `generation-groq-strict-v1:timeout-${timeout}:tokens-${this.maxCompletionTokens}:retries-0:schema-${digest(groqGenerationResponseSchema)}`,
      simulated: false });
  }
  async compile(input: AdaptiveContext): Promise<unknown> {
    const context = normalizeAdaptiveContext(input.source, input.options);
    try {
      const result = await this.client.chat.completions.create({ model: this.descriptor.model,
        messages: [{ role: 'system', content: GENERATION_SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ approvedContext: context.source, anatomy: context.anatomy, shots: context.shots }) }],
        response_format: { type: 'json_schema', json_schema: { name: 'recut_generation_spec_v1', strict: true, schema: groqGenerationResponseSchema } },
        max_completion_tokens: this.maxCompletionTokens, reasoning_effort: 'low', stream: false });
      if (result.model !== this.descriptor.model) throw new GenerationError('GEN_GROQ_MODEL_MISMATCH');
      if (result.choices.length !== 1) throw new GenerationError('GEN_GROQ_INCOMPLETE');
      const choice = result.choices[0];
      if (choice.message.refusal || choice.finish_reason === 'content_filter') throw new GenerationError('GEN_GROQ_REFUSAL');
      if (choice.finish_reason !== 'stop' || choice.message.tool_calls?.length) throw new GenerationError('GEN_GROQ_INCOMPLETE');
      const text = choice.message.content;
      if (typeof text !== 'string' || !text.trim()) throw new GenerationError('GEN_GROQ_EMPTY_OUTPUT');
      let draft: unknown;
      try { draft = JSON.parse(text); } catch { throw new GenerationError('GEN_GROQ_MALFORMED_OUTPUT'); }
      return parse(promptDraftSchema, draft, 'GEN_DRAFT_INVALID');
    } catch (error) {
      if (error instanceof GenerationError) throw error;
      if (error instanceof OpenAI.APIConnectionTimeoutError) throw new GenerationError('GEN_GROQ_TIMEOUT', true);
      if (error instanceof OpenAI.APIError) {
        const status = error.status;
        if (status === 400) throw new GenerationError(['invalid_json_schema', 'json_schema_invalid'].includes(error.code ?? '')
          ? 'GEN_GROQ_SCHEMA_UNSUPPORTED' : 'GEN_GROQ_REQUEST_INVALID');
        if (status === 401) throw new GenerationError('GEN_GROQ_AUTHENTICATION');
        if (status === 403) throw new GenerationError('GEN_GROQ_PERMISSION');
        if (status === 404) throw new GenerationError('GEN_GROQ_MODEL_ACCESS');
        if (status === 429) throw new GenerationError('GEN_GROQ_RATE_LIMIT', true);
        if (status !== undefined && status >= 500) throw new GenerationError('GEN_GROQ_PROVIDER_ERROR', true);
        if (status !== undefined) throw new GenerationError('GEN_GROQ_HTTP_ERROR');
      }
      throw new GenerationError('GEN_GROQ_TRANSPORT', error instanceof OpenAI.APIConnectionError);
    }
  }
}
