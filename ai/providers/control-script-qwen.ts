import { ContractViolation, validateContract } from '../../contracts/runtime';
import { ControlScriptError, controlScriptProvenance, validateControlScriptInput,
  type ControlScriptErrorKind, type ControlScriptInput, type ControlScriptProvider,
  type ControlScriptResult } from '../capabilities/control-script-generation';
import { CONTROL_SCRIPT_PROMPT_VERSION, CONTROL_SCRIPT_SYSTEM_PROMPT, controlScriptContext } from '../prompts/control-script';
import { QwenChatClient, QwenChatError, withAvailability, type QwenChatConfig } from './qwen-chat';
import { qwenSchemaDiagnostic, type QwenScriptDiagnostic } from './qwen-script-diagnostic';
import { controlScriptOpenAiSchema } from './control-script-openai';

type ScriptContent = ControlScriptResult['content'];
type Source = ScriptContent['scenes'][number]['evidence'][number]['source'];
const sourceSlot = '{{source.value}}';
const ctaSlot = '{{setup.cta}}';

function groqSourceValues(input: ControlScriptInput) {
  const values = new Map<string, string>();
  function collect(source: Source, prefix: string, fields: object) {
    for (const [key, field] of Object.entries(fields)) {
      const path = prefix + '/' + key;
      const add = (value: unknown, pointer: string) => {
        if (typeof value === 'string' && value.length > 0 && value.length <= 1000)
          values.set(source + ':' + pointer, value);
      };
      if (Array.isArray(field)) field.forEach((value, index) => add(value, path + '/' + index));
      else add(field, path);
    }
  }
  collect('product-profile', '/facts', input.profile.facts);
  collect('creative-angle', '/candidate', input.angle.candidate);
  collect('creative-setup', '', { cta: input.setup.cta, tone: input.setup.tone, objective: input.setup.objective,
    platform: input.setup.platform, creativeConstraints: input.setup.creativeConstraints });
  return values;
}

function resolveGroqSlots(content: ScriptContent, values: Map<string, string>, cta: string) {
  for (const scene of content.scenes) {
    if (scene.onScreenText === ctaSlot) {
      if (!cta || !scene.isCTA) throw new ControlScriptError('invalid-output', 'Unexpected Script CTA slot.');
      scene.onScreenText = cta;
    }
    for (const reference of scene.evidence) {
      if (reference.value !== sourceSlot) continue;
      const value = values.get(reference.source + ':' + reference.field);
      if (value === undefined) throw new ControlScriptError('invalid-output', 'Unknown Script evidence reference.');
      reference.value = value;
    }
  }
}

export class QwenControlScriptError extends ControlScriptError {
  constructor(kind: ControlScriptErrorKind, message: string, transient: boolean,
    readonly diagnostic: QwenScriptDiagnostic) {
    super(kind, message, transient);
  }
}

export class QwenControlScriptProvider implements ControlScriptProvider {
  private readonly chat: QwenChatClient;
  private readonly sourceSlots: boolean;
  private readonly resultDiagnostics = new WeakMap<object, QwenScriptDiagnostic>();
  readonly descriptor: ControlScriptProvider['descriptor'];

  constructor(config: QwenChatConfig, private readonly now: () => Date = () => new Date()) {
    try { this.chat = new QwenChatClient(config); }
    catch { throw new ControlScriptError('provider-configuration', 'Qwen configuration is invalid.'); }
    this.sourceSlots = Boolean(config.routed || this.chat.provider === 'groq');
    this.descriptor = Object.freeze({ provider: this.chat.provider, model: this.chat.model,
      modelVersion: this.chat.model, promptVersion: this.sourceSlots
        ? CONTROL_SCRIPT_PROMPT_VERSION + '+source-slots-v2' : CONTROL_SCRIPT_PROMPT_VERSION,
      configurationVersion: 'control-script-qwen-chat-v3', simulated: false });
  }

  async generate(input: ControlScriptInput): Promise<ControlScriptResult> {
    validateControlScriptInput(input);
    const snapshot: ControlScriptInput = structuredClone(input);
    const provenance = controlScriptProvenance(snapshot, this.descriptor, this.now);
    const values = this.sourceSlots ? groqSourceValues(snapshot) : undefined;
    const slots = values ? `For evidence, choose only relevant source:field pairs from this list: ${JSON.stringify([...values.keys()])}.
Split the pair at the colon into source and field, and use exactly "${sourceSlot}" as value. The adapter inserts the original value.
If setup.cta is nonempty, copy it to top-level cta and use exactly "${ctaSlot}" as the entire onScreenText of the final marked CTA scene. The adapter inserts the approved wording.` : '';
    let reply: Awaited<ReturnType<QwenChatClient['jsonWithMetadata']>>;
    try {
      reply = await this.chat.jsonWithMetadata(`${CONTROL_SCRIPT_SYSTEM_PROMPT}
Return only the ControlScriptContent JSON object. Do not return expectedRevision, scriptId, provenance, taskId or an edit request.
The output MUST match this JSON Schema exactly: ${JSON.stringify(controlScriptOpenAiSchema)}${slots ? '\n' + slots : ''}
${values ? 'For a short ad use a few meaningful scenes. End the last scene at setup.durationSeconds. Use only supported roles relevant to this angle. Without supporting evidence omit offers, testimonials and proof scenes.' : ''}`,
        controlScriptContext(snapshot), 12000);
    } catch (error) {
      if (error instanceof QwenChatError) {
        const kind = error.kind === 'timeout' ? 'provider-timeout' : error.kind === 'configuration'
          ? 'provider-configuration' : error.kind === 'incomplete' ? 'invalid-output' : 'provider-error';
        throw withAvailability(new QwenControlScriptError(kind, 'Control Script generation failed.', error.transient,
          error.diagnostic ?? { category: 'provider-transport-error' }), error);
      }
      throw new QwenControlScriptError('provider-error', 'Qwen Control Script generation failed.', true,
        { category: 'provider-transport-error' });
    }
    const metadata = { finishReason: reply.finishReason, ...(reply.requestId ? { requestId: reply.requestId } : {}) };
    let content: unknown;
    try { content = JSON.parse(reply.content); }
    catch { throw new QwenControlScriptError('malformed-output', 'Qwen returned malformed Script content.', false,
      { category: 'malformed', ...metadata }); }
    try { validateContract('ControlScriptContent', content); }
    catch (error) { throw new QwenControlScriptError('schema-invalid-output',
      'Qwen content violates the frozen schema.', false,
      qwenSchemaDiagnostic(error instanceof ContractViolation ? error.issues : [], metadata)); }
    const parsed = content as ControlScriptResult['content'];
    if (values) resolveGroqSlots(parsed, values, snapshot.setup.cta ?? '');
    // A complete 1..N sequence describes the same array order; other mismatches remain invalid.
    const canonical = parsed.scenes.every((scene, index) => scene.order === index + 1)
      ? { ...parsed, scenes: parsed.scenes.map((scene, index) => ({ ...scene, order: index })) }
      : parsed;
    try { validateContract('ControlScriptContent', canonical); }
    catch (error) { throw new QwenControlScriptError('schema-invalid-output',
      'Qwen content violates the frozen schema.', false,
      qwenSchemaDiagnostic(error instanceof ContractViolation ? error.issues : [], metadata)); }
    const result: ControlScriptResult = { schemaVersion: snapshot.schemaVersion, taskId: snapshot.taskId,
      content: canonical, provenance };
    try { validateContract('ControlScriptGenerationResult', result); }
    catch (error) { throw new QwenControlScriptError('schema-invalid-output',
      'Qwen result violates the frozen schema.', false,
      qwenSchemaDiagnostic(error instanceof ContractViolation ? error.issues : [], metadata)); }
    this.resultDiagnostics.set(result, { category: 'provider-response', ...metadata });
    return result;
  }

  /** Metadata is keyed by the exact returned object, so overlapping requests cannot cross-contaminate. */
  diagnosticFor(output: unknown): QwenScriptDiagnostic | undefined {
    return output !== null && typeof output === 'object' ? this.resultDiagnostics.get(output) : undefined;
  }
}
