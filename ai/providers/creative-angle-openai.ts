import OpenAI from 'openai';
import foundation from '../../contracts/schemas/foundation.json';
import { CreativeAngleError, creativeAngleProvenance, validateCreativeAngleInput, validateCreativeAngleResult,
  type CreativeAngleInput, type CreativeAngleProvider, type CreativeAngleResult } from '../capabilities/creative-angle-real';
import { CREATIVE_ANGLE_PROMPT_VERSION, CREATIVE_ANGLE_SYSTEM_PROMPT, creativeAngleContext } from '../prompts/creative-angle';

function inlineSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inlineSchema);
  if (!value || typeof value !== 'object') return value;
  const node = value as Record<string, unknown>;
  if (typeof node.$ref === 'string') return inlineSchema(foundation.$defs[node.$ref.split('/').at(-1) as keyof typeof foundation.$defs]);
  const copy = Object.fromEntries(Object.entries(node).map(([key, child]) => [key, inlineSchema(child)]));
  if (!node.type && Array.isArray(node.enum) && node.enum.every(v => typeof v === 'string')) copy.type = 'string';
  return copy;
}

/** Private content projection of canonical Result; no second candidate DTO or schema authority. */
export const creativeAngleOpenAiSchema = { type: 'object', additionalProperties: false,
  properties: { candidates: inlineSchema(foundation.$defs.CreativeAngleGenerationResult.properties.candidates) }, required: ['candidates'] };

export interface OpenAiCreativeAngleConfig {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  /** Injected SDK transport for offline evaluation; normal calls use the SDK fetch. */
  fetch?: typeof globalThis.fetch;
}

export class OpenAiCreativeAngleProvider implements CreativeAngleProvider {
  private readonly client: OpenAI;
  readonly descriptor: CreativeAngleProvider['descriptor'];
  constructor(config: OpenAiCreativeAngleConfig, private readonly now: () => Date = () => new Date()) {
    const apiKey = config.apiKey?.trim(), model = config.model?.trim(), timeout = config.timeoutMs ?? 30_000;
    if (!apiKey || !model || !Number.isFinite(timeout) || timeout <= 0) {
      throw new CreativeAngleError('provider-configuration', 'OpenAI requires explicit credentials, model and positive timeout.');
    }
    this.client = new OpenAI({ apiKey, timeout, maxRetries: 0, ...(config.fetch ? { fetch: config.fetch } : {}) });
    this.descriptor = Object.freeze({ provider: 'openai', model, modelVersion: model,
      promptVersion: CREATIVE_ANGLE_PROMPT_VERSION, configurationVersion: 'creative-angle-responses-quality-v1', simulated: false });
  }

  async generate(input: CreativeAngleInput): Promise<CreativeAngleResult> {
    validateCreativeAngleInput(input);
    const snapshot: CreativeAngleInput = JSON.parse(JSON.stringify(input));
    const provenance = creativeAngleProvenance(snapshot, this.descriptor, this.now);
    let outputText: string;
    try {
      const response = await this.client.responses.create({ model: this.descriptor.model, store: false,
        input: [{ role: 'system', content: CREATIVE_ANGLE_SYSTEM_PROMPT }, { role: 'user', content: creativeAngleContext(snapshot) }],
        text: { format: { type: 'json_schema', name: 'recut_creative_angles', strict: true, schema: creativeAngleOpenAiSchema } } });
      if (response.status !== 'completed') throw new CreativeAngleError('invalid-output', 'OpenAI angle generation was not complete.');
      outputText = response.output_text;
    } catch (error) {
      if (error instanceof CreativeAngleError) throw error;
      if (error instanceof OpenAI.APIConnectionTimeoutError) throw new CreativeAngleError('provider-timeout', 'OpenAI angle request timed out.', true);
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      if (status && status >= 400 && status < 500 && ![408, 409, 429].includes(status)) {
        throw new CreativeAngleError('provider-configuration', 'OpenAI rejected the configured request.');
      }
      const transient = error instanceof OpenAI.APIConnectionError || status === 408 || status === 409 || status === 429
        || (status !== undefined && status >= 500);
      throw new CreativeAngleError('provider-error', 'OpenAI angle request failed.', transient);
    }
    let parsed: unknown;
    try {
      if (!outputText) throw new Error('empty output');
      parsed = JSON.parse(outputText);
    } catch { throw new CreativeAngleError('malformed-output', 'OpenAI returned malformed structured candidates.'); }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || Object.keys(parsed).length !== 1 || !Object.hasOwn(parsed, 'candidates')) {
      throw new CreativeAngleError('invalid-output', 'OpenAI returned an unexpected candidate envelope.');
    }
    return validateCreativeAngleResult(snapshot, { taskId: snapshot.taskId,
      candidates: (parsed as Record<string, unknown>).candidates, provenance }, this.descriptor);
  }
}
