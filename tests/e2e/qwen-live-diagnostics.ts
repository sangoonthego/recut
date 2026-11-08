import { ContractViolation, validateContract } from '../../contracts/runtime';
import type { ControlScriptResult } from '../../ai/capabilities/control-script-generation';
import { createScriptSnapshot } from '../../server/src/modules/control-script/application/input-snapshot';
import { validateScriptContent } from '../../server/src/modules/control-script/domain/content-validation';
import { ScriptValidationError } from '../../server/src/modules/control-script/domain/errors';

type Category = 'valid' | 'malformed' | 'incomplete' | 'schema-invalid' | 'semantic-invalid'
  | 'provider-http-error' | 'transport-error' | 'unavailable';
export type ScriptDiagnostic = { category: Category; reasons: string[]; fields?: string[] };

export function diagnoseQwenHttpFailure(status: number): ScriptDiagnostic {
  return Number.isInteger(status) && status >= 400 && status <= 599
    ? { category: 'provider-http-error', reasons: [`http-${status}`] }
    : { category: 'unavailable', reasons: [] };
}

export function diagnoseQwenTransportFailure(error: unknown): ScriptDiagnostic {
  const isAbort = error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);
  return { category: 'transport-error', reasons: [isAbort ? 'aborted-or-timeout' : 'transport-failed'] };
}

/** Inspect a clone and report only allowlisted diagnostics; leave the provider response untouched. */
export function createQwenDiagnosticTransport(transport: typeof fetch, report: (value: ScriptDiagnostic) => void): typeof fetch {
  return async (input, init) => {
    let scriptInput: string | undefined;
    try {
      const request = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      if (request.messages[0].content.includes('Return only the ControlScriptContent JSON object.'))
        scriptInput = request.messages[1].content;
    } catch { /* Only Script calls have a diagnostic. */ }
    let response: Response;
    try { response = await transport(input, init); }
    catch (error) {
      if (scriptInput !== undefined) report(diagnoseQwenTransportFailure(error));
      throw error;
    }
    if (scriptInput !== undefined) {
      try {
        report(response.ok
          ? diagnoseQwenScriptResponse(await response.clone().json(), JSON.parse(scriptInput))
          : diagnoseQwenHttpFailure(response.status));
      } catch { report({ category: 'unavailable', reasons: [] }); }
    }
    return response;
  };
}

const safeSchemaKeywords = new Set(['type', 'required', 'additionalProperties', 'enum', 'format', 'pattern',
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'minItems', 'maxItems',
  'uniqueItems', 'oneOf', 'anyOf', 'const']);
const rootFields = new Set(['title', 'language', 'durationSeconds', 'cta', 'scenes']);
const sceneFields = new Set(['id', 'order', 'startSeconds', 'endSeconds', 'functionalRole', 'voiceOver',
  'onScreenText', 'visualDirection', 'cameraDirection', 'productDirection', 'isCTA', 'evidence']);
const productDirectionFields = new Set(['visible', 'action']);
const evidenceFields = new Set(['source', 'field', 'value']);

/** Return only canonical field names from the frozen Script shape; never echo arbitrary model paths. */
function safeSchemaField(issue: unknown): string | undefined {
  if (!issue || typeof issue !== 'object') return undefined;
  const item = issue as Record<string, unknown>;
  if (item.keyword !== 'required' && item.keyword !== 'type') return undefined;
  if (typeof item.instancePath !== 'string' || item.instancePath.length > 96) return undefined;
  const parts = item.instancePath === '' ? [] : item.instancePath.startsWith('/')
    ? item.instancePath.slice(1).split('/') : [];
  if (item.instancePath !== '' && parts.length === 0) return undefined;
  if (item.keyword === 'required') {
    const params = item.params && typeof item.params === 'object' ? item.params as Record<string, unknown> : {};
    if (typeof params.missingProperty !== 'string') return undefined;
    parts.push(params.missingProperty);
  }
  if (parts.length === 1 && rootFields.has(parts[0])) return `/${parts[0]}`;
  if (parts[0] !== 'scenes' || !/^(0|[1-9][0-9]*)$/.test(parts[1] ?? '')
    || Number(parts[1]) > 19) return undefined;
  if (parts.length === 2) return '/scenes/*';
  if (!sceneFields.has(parts[2])) return undefined;
  if (parts.length === 3) return `/scenes/*/${parts[2]}`;
  if (parts[2] === 'productDirection' && parts.length === 4
    && productDirectionFields.has(parts[3])) return `/scenes/*/productDirection/${parts[3]}`;
  if (parts[2] === 'evidence' && /^(0|[1-9][0-9]*)$/.test(parts[3] ?? '')
    && Number(parts[3]) <= 7) {
    if (parts.length === 4) return '/scenes/*/evidence/*';
    if (parts.length === 5 && evidenceFields.has(parts[4]))
      return `/scenes/*/evidence/*/${parts[4]}`;
  }
  return undefined;
}
const safeSemanticReasons = new Map([
  ['Must match Setup.', 'setup-mismatch'],
  ['Expected nonnegative integer-millisecond precision.', 'timing-precision'],
  ['Expected 1 to 20 scenes.', 'scene-count'],
  ['Must equal the scene index.', 'scene-order'],
  ['Scene IDs must be unique.', 'duplicate-scene-id'],
  ['Must equal the preceding boundary, starting at zero.', 'timeline-gap'],
  ['Must be after the start.', 'timeline-order'],
  ['Must be nonblank.', 'blank-visual-direction'],
  ['Setup has no CTA.', 'unexpected-cta'],
  ['CTA role requires the CTA marker.', 'cta-marker'],
  ['Role requires grounded evidence.', 'missing-evidence'],
  ['Evidence must resolve to an exact source value.', 'evidence-mismatch'],
  ['Unsupported safety or clinical claim.', 'unsupported-claim'],
  ['Final boundary must equal Setup duration.', 'timeline-duration'],
  ['At least one scene must show the product.', 'product-not-visible'],
  ['A marked CTA scene must quote the exact Setup CTA.', 'cta-mismatch'],
]);

/** Never return model text, input data, arbitrary paths, provider messages or credentials. */
export function diagnoseQwenScriptResponse(response: unknown, input: unknown): ScriptDiagnostic {
  const record = response && typeof response === 'object' ? response as Record<string, unknown> : {};
  const choices = Array.isArray(record.choices) ? record.choices : [];
  const choice = choices.length === 1 && choices[0] && typeof choices[0] === 'object'
    ? choices[0] as Record<string, unknown> : {};
  const message = choice.message && typeof choice.message === 'object' ? choice.message as Record<string, unknown> : {};
  if (choice.finish_reason !== 'stop' || typeof message.content !== 'string') return { category: 'incomplete', reasons: [] };
  let content: unknown;
  try { content = JSON.parse(message.content); } catch { return { category: 'malformed', reasons: [] }; }
  try { validateContract('ControlScriptContent', content); }
  catch (error) {
    if (!(error instanceof ContractViolation)) return { category: 'unavailable', reasons: [] };
    const issues = Array.isArray(error.issues) ? error.issues : [];
    const reasons = issues.map(issue => issue && typeof issue === 'object' && 'keyword' in issue ? issue.keyword : undefined)
      .filter((keyword): keyword is string => typeof keyword === 'string' && safeSchemaKeywords.has(keyword));
    const fields = issues.map(safeSchemaField).filter((field): field is string => Boolean(field));
    return { category: 'schema-invalid', reasons: [...new Set(reasons)].sort(),
      fields: [...new Set(fields)].sort().slice(0, 12) };
  }
  try {
    validateContract('ControlScriptGenerationInput', input);
    const snapshot = createScriptSnapshot(input).snapshot;
    validateScriptContent(content as ControlScriptResult['content'], snapshot.setup, snapshot);
  } catch (error) {
    if (!(error instanceof ScriptValidationError)) return { category: 'unavailable', reasons: [] };
    const reasons = error.issues.map(issue => safeSemanticReasons.get(issue.reason) ?? 'other-semantic');
    return { category: 'semantic-invalid', reasons: [...new Set(reasons)].sort() };
  }
  const script = content as ControlScriptResult['content'];
  if (Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title: script.title, scenes: script.scenes })) > 65536)
    return { category: 'semantic-invalid', reasons: ['edit-projection-size'] };
  return { category: 'valid', reasons: [] };
}
