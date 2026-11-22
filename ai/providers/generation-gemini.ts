import { ApiError, GoogleGenAI } from '@google/genai';
import { geminiHttpDiagnostic, geminiModelId, type GeminiControlScriptConfig } from './control-script-gemini';
import { GENERATION_PROMPT_VERSION, GENERATION_SYSTEM_PROMPT, generationResponseSchema } from '../prompts/generation';
import { normalizeAdaptiveContext, type AdaptiveContext } from '../src/generation-preparation/adaptive-context';
import type { GenerationPromptProvider } from '../src/generation-preparation/adaptive-compiler';
import { freeze, GenerationError, parse, promptDraftSchema } from '../src/generation-preparation/generation-spec';

/** Reuses installed SDK, existing injected key/model config and sanitized diagnostics. No env access or Script behavior changes. */
export class GeminiGenerationProvider implements GenerationPromptProvider {
  readonly descriptor;
  private readonly client: GoogleGenAI;
  private readonly timeoutMs: number;
  private readonly transport: typeof globalThis.fetch;
  constructor(config: Pick<GeminiControlScriptConfig, 'apiKey' | 'model' | 'timeoutMs' | 'fetch'>) {
    const key = config.apiKey?.trim(), model = config.model?.trim();
    this.timeoutMs = config.timeoutMs ?? 30_000;
    if (!key || !geminiModelId(model) || !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0 || this.timeoutMs > 120_000)
      throw new GenerationError('GEN_GEMINI_CONFIGURATION');
    this.client = new GoogleGenAI({ apiKey: key, enterprise: false, apiVersion: 'v1beta',
      httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com', timeout: this.timeoutMs, retryOptions: { attempts: 1 } } });
    this.transport = config.fetch ?? globalThis.fetch;
    this.descriptor = freeze({ provider: 'gemini', model, promptVersion: GENERATION_PROMPT_VERSION,
      configurationVersion: `generation-gemini-json-v1:timeout-${this.timeoutMs}:attempts-1`, simulated: false });
  }
  async compile(input: AdaptiveContext): Promise<unknown> {
    const context = normalizeAdaptiveContext(input.source, input.options);
    let httpFailure: GenerationError | undefined;
    const transport: typeof globalThis.fetch = async (request, init) => {
      const response = await this.transport(request, init);
      if (!response.ok) {
        // Status-only diagnostics intentionally discard vendor bodies and credential-bearing details.
        const diagnostic = geminiHttpDiagnostic(response.status, {});
        httpFailure = new GenerationError(`GEN_GEMINI_${diagnostic.category.toUpperCase().replaceAll('-', '_')}`, diagnostic.retryable);
      }
      return response;
    };
    try {
      const result = await this.client.models.generateContent({ model: this.descriptor.model,
        contents: JSON.stringify({ approvedContext: context.source, anatomy: context.anatomy, shots: context.shots }),
        config: { systemInstruction: GENERATION_SYSTEM_PROMPT, responseMimeType: 'application/json',
          responseJsonSchema: generationResponseSchema, maxOutputTokens: 8192,
          httpOptions: { fetch: transport, timeout: this.timeoutMs, retryOptions: { attempts: 1 } } } });
      if (result.promptFeedback?.blockReason && !['BLOCK_REASON_UNSPECIFIED', 'BLOCKED_REASON_UNSPECIFIED'].includes(result.promptFeedback.blockReason))
        throw new GenerationError('GEN_GEMINI_SAFETY_BLOCKED');
      if (result.candidates?.length !== 1 || result.candidates[0].finishReason !== 'STOP')
        throw new GenerationError('GEN_GEMINI_INCOMPLETE');
      const parts = result.candidates[0].content?.parts?.filter(p => !p.thought) ?? [];
      if (!parts.length || parts.some(p => typeof p.text !== 'string')) throw new GenerationError('GEN_GEMINI_INVALID_OUTPUT');
      let parsed: unknown;
      try { parsed = JSON.parse(parts.map(p => p.text).join('')); }
      catch { throw new GenerationError('GEN_GEMINI_MALFORMED_OUTPUT'); }
      return parse(promptDraftSchema, parsed, 'GEN_DRAFT_INVALID');
    } catch (error) {
      if (httpFailure) throw httpFailure;
      if (error instanceof GenerationError) throw error;
      if (error instanceof ApiError) {
        const diagnostic = geminiHttpDiagnostic(error.status, {});
        throw new GenerationError(`GEN_GEMINI_${diagnostic.category.toUpperCase().replaceAll('-', '_')}`, diagnostic.retryable);
      }
      const timeout = error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);
      throw new GenerationError(timeout ? 'GEN_GEMINI_TIMEOUT' : 'GEN_GEMINI_TRANSPORT', timeout);
    }
  }
}
