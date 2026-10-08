import OpenAI from 'openai';
import foundation from '../../contracts/schemas/foundation.json';
import { validateContract } from '../../contracts/runtime';
import { ControlScriptError, controlScriptProvenance, validateControlScriptInput,
  type ControlScriptInput, type ControlScriptProvider, type ControlScriptResult } from '../capabilities/control-script-generation';
import { CONTROL_SCRIPT_PROMPT_VERSION, CONTROL_SCRIPT_SYSTEM_PROMPT, controlScriptContext } from '../prompts/control-script';

// A private vendor projection derived from the frozen schema. Every optional property is
// required here (including cameraDirection), choosing a valid, narrower wire subset.
// Canonical Ajv still validates the complete result. This is not a second storyboard DTO.
function strictProjection(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strictProjection);
  if (!value || typeof value !== 'object') return value;
  const node = value as Record<string, unknown>;
  if (typeof node.$ref === 'string') {
    const name = node.$ref.split('/').at(-1) as keyof typeof foundation.$defs;
    return strictProjection(foundation.$defs[name]);
  }
  const projected = Object.fromEntries(Object.entries(node).map(([key, child]) => [key, strictProjection(child)]));
  if (!node.type && Array.isArray(node.enum) && node.enum.every(v => typeof v === 'string')) projected.type = 'string';
  if (node.type === 'object') projected.required = Object.keys(node.properties as object);
  // Responses supports minimum; canonical exclusiveMinimum is checked after generation.
  if ('exclusiveMinimum' in projected) {
    projected.minimum = projected.exclusiveMinimum; delete projected.exclusiveMinimum;
  }
  return projected;
}

export const controlScriptOpenAiSchema = strictProjection(foundation.$defs.ControlScriptContent) as Record<string, unknown>;

export interface OpenAiControlScriptConfig {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  /** Offline transport injection for evaluation; omitted for normal SDK execution. */
  fetch?: typeof globalThis.fetch;
}

export class OpenAiControlScriptProvider implements ControlScriptProvider {
  private readonly client: OpenAI;
  readonly descriptor: ControlScriptProvider['descriptor'];
  constructor(config: OpenAiControlScriptConfig, private readonly now: () => Date = () => new Date()) {
    const apiKey = config.apiKey?.trim(), model = config.model?.trim();
    const timeoutMs = config.timeoutMs ?? 30_000;
    if (!apiKey || !model || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new ControlScriptError('provider-configuration', 'OpenAI requires explicit credentials, model and positive timeout.');
    }
    this.client = new OpenAI({ apiKey, timeout: timeoutMs, maxRetries: 0, ...(config.fetch ? { fetch: config.fetch } : {}) });
    this.descriptor = Object.freeze({ provider: 'openai', model, modelVersion: model,
      promptVersion: CONTROL_SCRIPT_PROMPT_VERSION, configurationVersion: 'control-script-responses-v1', simulated: false });
  }

  async generate(input: ControlScriptInput): Promise<ControlScriptResult> {
    validateControlScriptInput(input);
    // Capture digest before network await; callers cannot alter the accepted context mid-call.
    const provenance = controlScriptProvenance(input, this.descriptor, this.now);
    let outputText: string;
    try {
      const response = await this.client.responses.create({ model: this.descriptor.model, store: false,
        input: [{ role: 'system', content: CONTROL_SCRIPT_SYSTEM_PROMPT }, { role: 'user', content: controlScriptContext(input) }],
        text: { format: { type: 'json_schema', name: 'recut_control_script', strict: true, schema: controlScriptOpenAiSchema } } });
      if (response.status !== 'completed') throw new ControlScriptError('invalid-output', 'OpenAI generation was not complete.');
      outputText = response.output_text;
    } catch (error) {
      if (error instanceof ControlScriptError) throw error;
      if (error instanceof OpenAI.APIConnectionTimeoutError) {
        throw new ControlScriptError('provider-timeout', 'OpenAI Control Script request timed out.', true);
      }
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      if (status && status >= 400 && status < 500 && ![408, 409, 429].includes(status)) {
        throw new ControlScriptError('provider-configuration', 'OpenAI rejected the configured request.');
      }
      const transient = error instanceof OpenAI.APIConnectionError || status === 408 || status === 409 || status === 429
        || (status !== undefined && status >= 500);
      throw new ControlScriptError('provider-error', 'OpenAI Control Script request failed.', transient);
    }
    let content: unknown;
    try {
      if (!outputText) throw new Error('empty output');
      content = JSON.parse(outputText);
    } catch { throw new ControlScriptError('malformed-output', 'OpenAI returned malformed structured content.'); }
    try { validateContract('ControlScriptContent', content); }
    catch { throw new ControlScriptError('invalid-output', 'OpenAI content violates the frozen schema.'); }
    const result: ControlScriptResult = { schemaVersion: input.schemaVersion, taskId: input.taskId,
      content: content as ControlScriptResult['content'], provenance };
    validateContract('ControlScriptGenerationResult', result);
    return result;
  }
}
