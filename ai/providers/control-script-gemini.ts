import { ApiError, GoogleGenAI } from '@google/genai';
import foundation from '../../contracts/schemas/foundation.json';
import { validateContract } from '../../contracts/runtime';
import { ControlScriptError, controlScriptProvenance, validateControlScriptInput,
  type ControlScriptInput, type ControlScriptProvider, type ControlScriptResult } from '../capabilities/control-script-generation';
import { CONTROL_SCRIPT_PROMPT_VERSION, CONTROL_SCRIPT_SYSTEM_PROMPT, controlScriptContext } from '../prompts/control-script';
import { CONTROL_SCRIPT_GEMINI_PROMPT_JSON, CONTROL_SCRIPT_GEMINI_PROMPT_JSON_VERSION } from '../prompts/control-script-gemini';

// Same prompt/context, with an explicit units clarification; the composite is versioned honestly.
export const CONTROL_SCRIPT_GEMINI_PROMPT_VERSION = `${CONTROL_SCRIPT_PROMPT_VERSION}+gemini-seconds-v1`;
export const CONTROL_SCRIPT_GEMINI_PROMPT = `${CONTROL_SCRIPT_SYSTEM_PROMPT}
startSeconds and endSeconds are measured in SECONDS, never milliseconds. For a 15-second video, the final endSeconds is 15, not 15000.`;

// Private acyclic vendor subset, derived from the canonical Content schema, never a second DTO.
// String lengths/pattern/exclusiveMinimum remain canonical Ajv obligations after generation.
const supported = new Set(['type', 'title', 'description', 'format', 'enum', 'properties', 'required',
  'additionalProperties', 'items', 'minItems', 'maxItems', 'minimum', 'maximum']);
function project(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid canonical schema node.');
  const node = value as Record<string, unknown>;
  if (typeof node.$ref === 'string') {
    if (!/^#\/\$defs\/[^/]+$/.test(node.$ref)) throw new Error('Unsupported canonical reference.');
    const name = node.$ref.split('/').at(-1) as keyof typeof foundation.$defs;
    return project(foundation.$defs[name]);
  }
  const output: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(node)) {
    if (!supported.has(key)) continue;
    output[key] = key === 'properties'
      ? Object.fromEntries(Object.entries(child as Record<string, unknown>).map(([name, schema]) => [name, project(schema)]))
      : key === 'items' ? project(child) : structuredClone(child);
  }
  if (!node.type && Array.isArray(node.enum) && node.enum.every(item => typeof item === 'string')) output.type = 'string';
  return output;
}
export const controlScriptGeminiSchema = project(foundation.$defs.ControlScriptContent) as Record<string, unknown>;

export type GeminiFailure = 'configuration' | 'authentication' | 'permission' | 'model-access' | 'quota'
  | 'rate-limit' | 'rate-limit-or-quota' | 'strict-schema' | 'timeout' | 'transport' | 'provider'
  | 'malformed-output' | 'empty-output' | 'incomplete-output' | 'safety-blocked' | 'invalid-output';
export interface GeminiDiagnostic {
  provider: 'gemini'; category: GeminiFailure; retryable: boolean;
  httpStatus?: number; errorCode?: string; requestId?: string;
  invalidFields?: string[];
}
const codes = new Set(['INVALID_ARGUMENT', 'UNAUTHENTICATED', 'PERMISSION_DENIED', 'NOT_FOUND',
  'RESOURCE_EXHAUSTED', 'DEADLINE_EXCEEDED', 'INTERNAL', 'UNAVAILABLE', 'FAILED_PRECONDITION']);
// Exact request identifiers only; never arbitrary provider paths or schema property names.
// Google RPC reports proto field paths, so the snake_case spellings map to the same canonical names.
const diagnosticFields = new Map<string, string>([
  ['model', 'model'], ['contents', 'contents'],
  ['systemInstruction', 'systemInstruction'], ['system_instruction', 'systemInstruction'],
  ['generationConfig.responseJsonSchema', 'generationConfig.responseJsonSchema'],
  ['generation_config.response_json_schema', 'generationConfig.responseJsonSchema'],
  ['generationConfig.responseMimeType', 'generationConfig.responseMimeType'],
  ['generation_config.response_mime_type', 'generationConfig.responseMimeType'],
  ['generationConfig.maxOutputTokens', 'generationConfig.maxOutputTokens'],
  ['generation_config.max_output_tokens', 'generationConfig.maxOutputTokens'],
]);
const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object'
  && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const geminiModelId = (value: unknown): value is string => typeof value === 'string'
  && /^gemini-[a-zA-Z0-9._-]{1,100}$/.test(value);
const safeId = (value: unknown, secret?: string): value is string => typeof value === 'string'
  && /^[A-Za-z0-9_-]{1,128}$/.test(value) && value !== secret;

/** Retain bounded allowlisted metadata, never messages/headers/raw details or arbitrary field paths. */
export function geminiHttpDiagnostic(status: number, body: unknown, headers?: Headers, secret?: string): GeminiDiagnostic {
  const error = record(record(body).error);
  const details = Array.isArray(error.details) ? error.details.map(record) : [];
  const reasons = details.filter(item => item['@type'] === 'type.googleapis.com/google.rpc.ErrorInfo').map(item => item.reason);
  const violations = details.filter(item => item['@type'] === 'type.googleapis.com/google.rpc.QuotaFailure')
    .flatMap(item => Array.isArray(item.violations) ? item.violations.map(record) : []);
  const dailyOrZeroQuota = violations.some(item => item.quotaValue === '0' || item.quotaValue === 0
    || /per.?day|daily|per.?month/i.test(String(item.quotaId ?? '') + String(item.quotaMetric ?? '')));
  const shortWindow = violations.some(item => /per.?minute|per.?second/i.test(String(item.quotaId ?? '') + String(item.quotaMetric ?? '')));
  const message = typeof error.message === 'string' ? error.message : '';
  const category: GeminiFailure = status === 401 || reasons.some(reason => ['API_KEY_INVALID', 'API_KEY_EXPIRED', 'CREDENTIALS_MISSING'].includes(String(reason))) ? 'authentication'
    : status === 403 ? 'permission' : status === 404 ? 'model-access'
    : status === 429 && (dailyOrZeroQuota || reasons.includes('QUOTA_EXCEEDED')) ? 'quota'
    : status === 429 && (shortWindow || reasons.includes('RATE_LIMIT_EXCEEDED')) ? 'rate-limit'
    : status === 429 ? 'rate-limit-or-quota'
    : status === 408 || status === 504 ? 'timeout'
    : status === 400 && /response[_ ]?json[_ ]?schema|response[_ ]?schema|responseSchema|responseJsonSchema/i.test(message) ? 'strict-schema'
    : status === 400 || status === 422 ? 'configuration' : 'provider';
  const diagnostic: GeminiDiagnostic = { provider: 'gemini', category,
    retryable: category === 'rate-limit' || category === 'timeout' || (category === 'provider' && status >= 500), httpStatus: status };
  if (typeof error.status === 'string' && codes.has(error.status)) diagnostic.errorCode = error.status;
  const requestId = headers?.get('x-request-id') ?? headers?.get('x-goog-request-id');
  if (safeId(requestId, secret)) diagnostic.requestId = requestId;
  if (status === 400) {
    const invalidFields = [...new Set(details.filter(item => item['@type'] === 'type.googleapis.com/google.rpc.BadRequest')
      .flatMap(item => Array.isArray(item.fieldViolations) ? item.fieldViolations.map(record) : [])
      .map(item => item.field).filter((field): field is string => typeof field === 'string' && field !== secret)
      .map(field => diagnosticFields.get(field)).filter((field): field is string => field !== undefined))];
    if (invalidFields.length) diagnostic.invalidFields = invalidFields;
  }
  return diagnostic;
}

export class GeminiControlScriptError extends ControlScriptError {
  constructor(readonly diagnostic: GeminiDiagnostic) {
    super(diagnostic.category === 'timeout' ? 'provider-timeout'
      : diagnostic.category === 'malformed-output' ? 'malformed-output'
      : ['invalid-output', 'empty-output', 'incomplete-output', 'safety-blocked'].includes(diagnostic.category) ? 'invalid-output'
      : ['configuration', 'authentication', 'permission', 'model-access', 'strict-schema'].includes(diagnostic.category) ? 'provider-configuration'
      : 'provider-error', `Gemini Control Script failed: ${diagnostic.category}.`, diagnostic.retryable);
  }
}

export interface GeminiControlScriptConfig {
  apiKey: string; model: string; timeoutMs?: number;
  outputMode?: 'schema' | 'prompt';
  /** Official SDK transport injection for offline evaluation; omitted for real execution. */
  fetch?: typeof globalThis.fetch;
}

export class GeminiControlScriptProvider implements ControlScriptProvider {
  private readonly client: GoogleGenAI;
  private readonly fetch: typeof globalThis.fetch;
  private readonly timeoutMs: number;
  private readonly secret: string;
  private readonly outputMode: 'schema' | 'prompt';
  readonly descriptor: ControlScriptProvider['descriptor'];
  constructor(config: GeminiControlScriptConfig, private readonly now: () => Date = () => new Date()) {
    const key = config.apiKey?.trim(), model = config.model?.trim();
    const outputMode = config.outputMode === undefined ? 'schema' : config.outputMode;
    this.timeoutMs = config.timeoutMs ?? 30_000;
    if (!key || !geminiModelId(model) || !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0
      || !['schema', 'prompt'].includes(outputMode)) {
      throw new GeminiControlScriptError({ provider: 'gemini', category: 'configuration', retryable: false });
    }
    this.secret = key; this.fetch = config.fetch ?? globalThis.fetch;
    this.outputMode = outputMode;
    this.client = new GoogleGenAI({ apiKey: key, enterprise: false, apiVersion: 'v1beta',
      httpOptions: { baseUrl: 'https://generativelanguage.googleapis.com', timeout: this.timeoutMs, retryOptions: { attempts: 1 } } });
    this.descriptor = Object.freeze({ provider: 'gemini', model, modelVersion: model,
      promptVersion: outputMode === 'prompt' ? CONTROL_SCRIPT_GEMINI_PROMPT_JSON_VERSION : CONTROL_SCRIPT_GEMINI_PROMPT_VERSION,
      configurationVersion: outputMode === 'prompt' ? 'control-script-gemini-prompt-json-v1' : 'control-script-gemini-generate-content-v1', simulated: false });
  }

  async generate(input: ControlScriptInput): Promise<ControlScriptResult> {
    validateControlScriptInput(input);
    const snapshot = structuredClone(input);
    const provenance = controlScriptProvenance(snapshot, this.descriptor, this.now);
    let failure: GeminiDiagnostic | undefined;
    let attempted = false;
    const transport: typeof globalThis.fetch = async (request, init) => {
      attempted = true;
      const response = await this.fetch(request, init);
      if (!response.ok) {
        let body: unknown;
        try { body = await response.clone().json(); } catch { /* Status-only safe classification. */ }
        failure = geminiHttpDiagnostic(response.status, body, response.headers, this.secret);
      }
      return response;
    };
    const reject = (category: GeminiFailure): never => { throw new GeminiControlScriptError({ provider: 'gemini', category, retryable: false }); };
    let content: unknown;
    try {
      const response = await this.client.models.generateContent({ model: this.descriptor.model,
        contents: controlScriptContext(snapshot), config: {
          systemInstruction: this.outputMode === 'prompt' ? CONTROL_SCRIPT_GEMINI_PROMPT_JSON : CONTROL_SCRIPT_GEMINI_PROMPT,
          responseMimeType: 'application/json', ...(this.outputMode === 'schema' ? { responseJsonSchema: controlScriptGeminiSchema } : {}), maxOutputTokens: 8192,
          httpOptions: { fetch: transport, timeout: this.timeoutMs, retryOptions: { attempts: 1 } } } });
      if (response.promptFeedback?.blockReason && !['BLOCKED_REASON_UNSPECIFIED', 'BLOCK_REASON_UNSPECIFIED'].includes(response.promptFeedback.blockReason)) reject('safety-blocked');
      const candidates = response.candidates ?? [];
      if (!candidates.length) reject('empty-output');
      if (candidates.length !== 1) reject('incomplete-output');
      const candidate = candidates[0];
      if (['SAFETY', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'RECITATION', 'IMAGE_SAFETY'].includes(candidate.finishReason ?? '')) reject('safety-blocked');
      if (candidate.finishReason !== 'STOP') reject('incomplete-output');
      // Avoid the SDK text getter's warning logs and reject tool/media output rather than dropping it.
      const parts = candidate.content?.parts?.filter(part => !part.thought) ?? [];
      if (parts.some(part => typeof part.text !== 'string')) reject('invalid-output');
      const text = parts.map(part => part.text).join('');
      if (!text.trim()) reject('empty-output');
      try { content = JSON.parse(text); } catch { reject('malformed-output'); }
    } catch (error) {
      if (error instanceof ControlScriptError) throw error;
      if (failure) throw new GeminiControlScriptError(failure);
      if (error instanceof ApiError) throw new GeminiControlScriptError(geminiHttpDiagnostic(error.status, {}));
      if (attempted && error instanceof SyntaxError) reject('malformed-output');
      const timeout = error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name);
      throw new GeminiControlScriptError({ provider: 'gemini', category: timeout ? 'timeout' : attempted ? 'transport' : 'configuration',
        retryable: timeout || (attempted && error instanceof TypeError && /fetch failed|network|connection/i.test(error.message)) });
    }
    try { validateContract('ControlScriptContent', content); } catch { reject('invalid-output'); }
    const result: ControlScriptResult = { schemaVersion: snapshot.schemaVersion, taskId: snapshot.taskId,
      content: content as ControlScriptResult['content'], provenance };
    validateContract('ControlScriptGenerationResult', result);
    return result;
  }
}
