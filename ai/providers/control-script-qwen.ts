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

function compactSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(compactSchema);
  if (!node || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === 'description' || k === '$comment' || k === 'title') continue;
    out[k] = compactSchema(v);
  }
  return out;
}
const compactControlScriptSchema = JSON.stringify(compactSchema(controlScriptOpenAiSchema));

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
    platform: input.setup.platform, notes: input.setup.notes,
    creativeConstraints: input.setup.creativeConstraints, claimSafetyConstraints: input.setup.claimSafetyConstraints });
  return values;
}

const NEGATED_PRODUCT_CUE = /(?:không|chưa|không hiện|chưa hiện|không thấy|chưa thấy|ngoài khung hình|ẩn)[^.,;!?]{0,28}(?:sản phẩm|chai|lọ|ống nhỏ giọt|nắp|nhãn|logo|bao bì|tuýp)|(?:without|no|hide|hidden|absent|off[- ]?screen)[^.,;!?]{0,28}(?:product|bottle|dropper|cap|label|logo|packaging|tube)/gi;
const POSITIVE_PRODUCT_DEPICTION = /(?:^|[^\p{L}\p{N}])(?:chai|lọ|ống nhỏ giọt|nắp ống|nhãn chai|nhãn sản phẩm|logo|bao bì|tuýp|bottle|dropper|pipette|packaging)(?=$|[^\p{L}\p{N}])/iu;
const LIQUID_COLOR_CUE = /(?:màu sắc\s+trong suốt|(?:chất lỏng|giọt(?:\s+serum)?|tinh chất|dung dịch|dòng chảy|liquid|drop(?:let)?s?|fluid)[^.,;!?]{0,36}(?:trong suốt|vàng nhạt|vàng óng|trắng đục|hồng nhạt|màu vàng|clear|transparent|milky|golden|yellowish)|(?:trong suốt|trắng đục|vàng óng|clear|transparent|milky)\s+(?:chất lỏng|tinh chất|dung dịch|serum|liquid|fluid|drop(?:let)?s?))/i;
const UI_WIDGET_CUE = /nút liên kết|nút bấm|clickable button|link button|nút mua ngay/i;

function resolveSnapshotValue(snapshot: ControlScriptInput, source: Source, field: string): string | undefined {
  const root = source === 'product-profile' ? snapshot.profile : source === 'creative-setup' ? snapshot.setup : snapshot.angle;
  if (!field.startsWith('/')) return undefined;
  let cur: unknown = root;
  for (const token of field.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, key)) return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return typeof cur === 'string' ? cur : JSON.stringify(cur);
}

function findRecoverableScriptIssues(content: ScriptContent, snapshot: ControlScriptInput): string[] {
  const issues: string[] = [];
  const suppliedText = [snapshot.profile.facts.summary, ...snapshot.profile.facts.benefits,
    snapshot.setup.notes ?? '', ...(snapshot.setup.creativeConstraints ?? [])].join(' ').toLowerCase();
  const isVi = /^vi(?:[-_]|$)/i.test(snapshot.setup.language);
  const expectedCta = snapshot.setup.cta ?? '';
  if (content.durationSeconds !== snapshot.setup.durationSeconds) {
    issues.push(`/durationSeconds must equal ${snapshot.setup.durationSeconds}`);
  }
  if (content.language !== snapshot.setup.language) {
    issues.push(`/language must equal "${snapshot.setup.language}"`);
  }
  if (content.cta !== expectedCta) {
    issues.push(`/cta must equal "${expectedCta}"`);
  }
  let prevEnd = 0;
  let anyVisible = false;
  let hasQuotedCta = false;
  const seenIds = new Set<string>();
  content.scenes.forEach((scene, index) => {
    const p = `/scenes/${index}`;
    if (scene.order !== index) issues.push(`${p}/order must equal ${index}`);
    if (seenIds.has(scene.id)) issues.push(`${p}/id must be unique`);
    seenIds.add(scene.id);
    if (Math.abs(scene.startSeconds - prevEnd) > 1e-6) {
      issues.push(`${p}/startSeconds must equal ${prevEnd} with no gaps or overlaps`);
    }
    if (scene.endSeconds <= scene.startSeconds) {
      issues.push(`${p}/endSeconds must be greater than startSeconds`);
    }
    prevEnd = scene.endSeconds;
    const cleanedVisual = `${scene.visualDirection}. ${scene.cameraDirection ?? ''}`.replace(NEGATED_PRODUCT_CUE, ' ');
    if (!scene.productDirection.visible && (scene.productDirection.action.trim().length > 0 || POSITIVE_PRODUCT_DEPICTION.test(cleanedVisual))) {
      issues.push(`${p}/productDirection/visible must be true when showing bottle, cap, dropper, label or logo`);
    }
    if (scene.productDirection.visible && !scene.productDirection.action.trim()) {
      issues.push(`${p}/productDirection/action must be nonempty when visible=true`);
    }
    anyVisible ||= scene.productDirection.visible;
    if (!expectedCta && (scene.isCTA || scene.functionalRole === 'CTA')) {
      issues.push(`${p}/isCTA must be false when setup.cta is empty`);
    }
    if (expectedCta && scene.functionalRole === 'CTA' && !scene.isCTA) {
      issues.push(`${p}/isCTA must be true when functionalRole is CTA`);
    }
    if (expectedCta && scene.isCTA && (scene.voiceOver.includes(expectedCta) || scene.onScreenText.includes(expectedCta))) {
      hasQuotedCta = true;
    }
    if ((scene.functionalRole === 'PROOF' || scene.functionalRole === 'OFFER') && scene.evidence.length === 0) {
      issues.push(`${p}/evidence required for ${scene.functionalRole} role (or use DEMO/PRODUCT_REVEAL instead)`);
    }
    scene.evidence.forEach((ref, rIdx) => {
      const exact = resolveSnapshotValue(snapshot, ref.source, ref.field);
      if (exact === undefined || ref.value !== exact) {
        issues.push(`${p}/evidence/${rIdx} must use a valid source:field pair from the allowed list with value "${sourceSlot}"`);
      }
    });
    const vo = scene.voiceOver.trim();
    const ost = scene.onScreenText.trim();
    if (!scene.isCTA && vo.length > 40 && ost === vo) {
      issues.push(`${p}/onScreenText must be concise overlay copy (<=8 words), not a verbatim copy of long voiceOver`);
    }
    for (const [field, text] of [
      ['voiceOver', scene.voiceOver], ['onScreenText', scene.onScreenText],
      ['visualDirection', scene.visualDirection], ['cameraDirection', scene.cameraDirection ?? ''],
      ['productDirection/action', scene.productDirection.action],
    ] as const) {
      if (/chữa khỏi|điều trị dứt điểm|vĩnh viễn|100%|chứng minh lâm sàng/i.test(text)) {
        issues.push(`${p}/${field} contains unsupported safety or clinical claim`);
      }
      const m = LIQUID_COLOR_CUE.exec(text);
      if (m) {
        const tok = m[0].toLowerCase().match(/trong suốt|vàng nhạt|vàng óng|trắng đục|hồng nhạt|màu vàng|clear|transparent|milky|golden|yellowish/)?.[0];
        if (!tok || !suppliedText.includes(tok)) {
          issues.push(`${p}/${field} invents unverified liquid color`);
        }
      }
    }
    if (UI_WIDGET_CUE.test(scene.visualDirection) || UI_WIDGET_CUE.test(scene.cameraDirection ?? '')) {
      issues.push(`${p}/visualDirection must not ask the video model to render clickable UI buttons`);
    }
    if (isVi && /^\s*(?:show bottle|hold bottle|pour serum|display product)\s*$/i.test(scene.productDirection.action)) {
      issues.push(`${p}/productDirection/action must be written in Vietnamese matching setup.language`);
    }
  });
  if (Math.abs(prevEnd - snapshot.setup.durationSeconds) > 1e-6) {
    issues.push(`/scenes final endSeconds must equal ${snapshot.setup.durationSeconds}`);
  }
  if (!anyVisible) issues.push('/scenes at least one scene must have productDirection.visible=true');
  if (expectedCta && !hasQuotedCta) issues.push(`/scenes a CTA scene with isCTA=true must include exact CTA "${expectedCta}"`);
  return issues;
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
    const slots = values ? `For evidence, choose only relevant source:field pairs from this exact list: ${JSON.stringify([...values.keys()])}.
Split each pair at ":" into "source" and "field", and set "value" to the LITERAL placeholder "${sourceSlot}" — do NOT write the text yourself; the adapter inserts the exact original value. Example: {"source":"product-profile","field":"/facts/name","value":"${sourceSlot}"}.
If setup.cta is nonempty, copy it to top-level cta and use the LITERAL placeholder "${ctaSlot}" as the entire onScreenText of the final isCTA=true scene. The adapter inserts the approved wording.
VISIBILITY RULE: Set productDirection.visible=true and nonempty productDirection.action (in setup.language) on EVERY scene showing the bottle, cap, dropper, label, or logo. Only use visible=false with action="" when NO product appears.` : '';
    const systemPrompt = `${CONTROL_SCRIPT_SYSTEM_PROMPT}
Return ONLY the ControlScriptContent JSON object matching this schema: ${compactControlScriptSchema}
${slots}
${values ? 'Use 3–4 contiguous scenes from 0 to setup.durationSeconds (keep each scene 2.5–6s; final CTA scene 2.5–3.5s). Omit PROOF/OFFER/TESTIMONIAL scenes when unsupported.' : ''}`;
    const userPayload = controlScriptContext(snapshot);

    const requestAndParse = async (prompt: string, messageContent: string) => {
      let reply: Awaited<ReturnType<QwenChatClient['jsonWithMetadata']>>;
      try {
        reply = await this.chat.jsonWithMetadata(prompt, messageContent, 12000);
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
      return { canonical, metadata };
    };

    let canonical!: ScriptContent;
    let metadata!: Pick<QwenScriptDiagnostic, 'finishReason' | 'requestId'>;
    let repairedOnce = false;
    try {
      ({ canonical, metadata } = await requestAndParse(systemPrompt, userPayload));
    } catch (firstErr) {
      if (!values || !(firstErr instanceof QwenControlScriptError) || firstErr.transient
        || !['schema-invalid-output', 'invalid-output'].includes(firstErr.kind)) {
        throw firstErr;
      }
      repairedOnce = true;
      const repairPrompt = `${systemPrompt}
PREVIOUS ATTEMPT FAILED SCHEMA/SLOT VALIDATION (${firstErr.kind}: ${firstErr.message}).
Use ONLY valid functionalRole values: HOOK, PROBLEM, PRODUCT_REVEAL, BENEFIT, DEMO, PROOF, TESTIMONIAL, OFFER, CTA, TRANSITION.
For evidence, use ONLY allowed source:field pairs from the provided list and set value to "${sourceSlot}".`;
      ({ canonical, metadata } = await requestAndParse(repairPrompt, userPayload));
    }
    if (values && !repairedOnce) {
      const semanticIssues = findRecoverableScriptIssues(canonical, snapshot);
      if (semanticIssues.length > 0) {
        const repairPrompt = `Fix the ControlScriptContent JSON in previousDraft so EVERY issue in issuesToFix is resolved. Return ONLY the complete fixed ControlScriptContent JSON matching: ${compactControlScriptSchema}
Rules:
- Keep contiguous timings from 0 to ${snapshot.setup.durationSeconds}s, language="${snapshot.setup.language}", cta="${snapshot.setup.cta ?? ''}".
- Every scene showing bottle/cap/dropper/label/logo MUST have productDirection.visible=true and nonempty action in ${snapshot.setup.language}.
- Every evidence item MUST split an entry from allowedEvidenceKeys at ":" into "source" and "field" and use the LITERAL string "${sourceSlot}" as "value" (example: {"source":"product-profile","field":"/facts/name","value":"${sourceSlot}"}); the adapter replaces "${sourceSlot}" automatically.
- onScreenText on non-CTA scenes must be short (3–7 words), not a long copy of voiceOver; CTA scene uses "${ctaSlot}".
- Never invent liquid color (e.g. "trong suốt", "clear") or clickable UI buttons.`;
        const repairPayload = JSON.stringify({
          previousDraft: canonical,
          issuesToFix: semanticIssues,
          allowedEvidenceKeys: [...values.keys()],
        });
        try {
          ({ canonical, metadata } = await requestAndParse(repairPrompt, repairPayload));
        } catch {
          // Preserve original schema-valid draft if the single bounded repair attempt fails; backend boundary still validates.
        }
      }
    }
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
