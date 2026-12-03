/** Private Script attempt metadata. This type is never part of the public Job DTO. */
export interface ScriptFailureDiagnostic {
  category: 'provider-http-error' | 'provider-timeout' | 'provider-transport-error'
    | 'incomplete' | 'malformed' | 'schema-invalid' | 'semantic-invalid' | 'timeout' | 'provider-busy';
  httpStatus?: number;
  providerCode?: string;
  requestId?: string;
  retryAfterSeconds?: number;
  finishReason?: 'stop' | 'length' | 'content_filter' | 'tool_calls' | 'function_call';
  fields?: string[];
  reasons?: string[];
}

export type ScriptResponseMetadata = Pick<ScriptFailureDiagnostic, 'requestId' | 'finishReason'>;

const categories = new Set<ScriptFailureDiagnostic['category']>([
  'provider-http-error', 'provider-timeout', 'provider-transport-error',
  'incomplete', 'malformed', 'schema-invalid', 'semantic-invalid', 'timeout', 'provider-busy',
]);
const codes = new Set(['rate_limit_exceeded', 'service_unavailable', 'internal_error',
  'bad_gateway', 'overloaded', 'timeout', 'authentication_error', 'permission_denied',
  'not_found', 'invalid_request', 'insufficient_quota']);
const finishes = new Set(['stop', 'length', 'content_filter', 'tool_calls', 'function_call']);
const rootFields = new Set(['title', 'language', 'durationSeconds', 'cta', 'scenes']);
const sceneFields = new Set(['id', 'order', 'startSeconds', 'endSeconds', 'functionalRole',
  'voiceOver', 'onScreenText', 'visualDirection', 'cameraDirection', 'productDirection', 'isCTA', 'evidence']);
const evidenceFields = new Set(['source', 'field', 'value']);
const semantic = new Map<string, string>([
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
  ['Product visibility contradicts visual or camera direction.', 'visibility-contradiction'],
  ['Unsupported unverified liquid color or appearance.', 'unsupported-liquid-color'],
]);
const semanticCodes = new Set([...semantic.values(), 'other-semantic']);

function safeField(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parts = value.split('/');
  if (parts[0] !== '' || parts.length < 2) return false;
  if (parts.length === 2) return rootFields.has(parts[1]);
  if (parts[1] !== 'scenes' || parts[2] !== '*') return false;
  if (parts.length === 3) return true;
  if (!sceneFields.has(parts[3])) return false;
  if (parts.length === 4) return true;
  if (parts[3] === 'productDirection' && parts.length === 5)
    return ['visible', 'action'].includes(parts[4]);
  if (parts[3] === 'evidence' && parts[4] === '*')
    return parts.length === 5 || parts.length === 6 && evidenceFields.has(parts[5]);
  return false;
}

/** Re-sanitize every incoming provider diagnostic before it can reach JSONB. */
export function safeScriptFailureDiagnostic(raw: unknown): ScriptFailureDiagnostic | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  if (typeof input.category !== 'string' || !categories.has(input.category as ScriptFailureDiagnostic['category']))
    return undefined;
  const result: ScriptFailureDiagnostic = { category: input.category as ScriptFailureDiagnostic['category'] };
  if (input.category === 'provider-http-error') {
    if (typeof input.httpStatus === 'number' && Number.isInteger(input.httpStatus)
      && input.httpStatus >= 400 && input.httpStatus <= 599) result.httpStatus = input.httpStatus;
    if (typeof input.providerCode === 'string' && codes.has(input.providerCode))
      result.providerCode = input.providerCode;
    if (typeof input.retryAfterSeconds === 'number' && Number.isInteger(input.retryAfterSeconds)
      && input.retryAfterSeconds >= 0 && input.retryAfterSeconds <= 604800)
      result.retryAfterSeconds = input.retryAfterSeconds;
  }
  if (typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)
    && !/^sk[-_]/i.test(input.requestId)) result.requestId = input.requestId;
  if (['incomplete', 'malformed', 'schema-invalid', 'semantic-invalid'].includes(input.category)
    && typeof input.finishReason === 'string' && finishes.has(input.finishReason))
    result.finishReason = input.finishReason as ScriptFailureDiagnostic['finishReason'];
  if (input.category === 'schema-invalid') {
    result.fields = Array.isArray(input.fields)
      ? [...new Set(input.fields.filter(safeField))].sort().slice(0, 12) : [];
    result.reasons = Array.isArray(input.reasons)
      ? [...new Set(input.reasons.filter((value): value is string => value === 'required' || value === 'type'))].sort() : [];
  }
  if (input.category === 'semantic-invalid') {
    result.reasons = Array.isArray(input.reasons)
      ? [...new Set(input.reasons.filter((value): value is string => typeof value === 'string' && semanticCodes.has(value)))].sort().slice(0, 12)
      : [];
  }
  return result;
}

export function safeScriptResponseMetadata(raw: unknown): ScriptResponseMetadata | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const input = raw as Record<string, unknown>;
  const metadata: ScriptResponseMetadata = {};
  if (typeof input.requestId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(input.requestId)
    && !/^sk[-_]/i.test(input.requestId)) metadata.requestId = input.requestId;
  if (typeof input.finishReason === 'string' && finishes.has(input.finishReason))
    metadata.finishReason = input.finishReason as ScriptResponseMetadata['finishReason'];
  return Object.keys(metadata).length ? metadata : undefined;
}

export function scriptSemanticDiagnostic(issues: readonly { reason: string }[]): ScriptFailureDiagnostic {
  return { category: 'semantic-invalid',
    reasons: [...new Set(issues.map(issue => semantic.get(issue.reason) ?? 'other-semantic'))].sort().slice(0, 12) };
}
