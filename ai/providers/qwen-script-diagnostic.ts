/** Private, bounded metadata only. Never include a response body, prompt or field value. */
export interface QwenScriptDiagnostic {
  category: 'provider-http-error' | 'provider-timeout' | 'provider-transport-error'
    | 'incomplete' | 'malformed' | 'schema-invalid' | 'provider-response' | 'provider-busy';
  httpStatus?: number;
  providerCode?: string;
  requestId?: string;
  retryAfterSeconds?: number;
  finishReason?: 'stop' | 'length' | 'content_filter' | 'tool_calls' | 'function_call';
  fields?: string[];
  reasons?: string[];
}

const providerCodes = new Set(['rate_limit_exceeded', 'service_unavailable', 'internal_error',
  'bad_gateway', 'overloaded', 'timeout', 'authentication_error', 'permission_denied',
  'not_found', 'invalid_request', 'insufficient_quota']);
const finishReasons = new Set(['stop', 'length', 'content_filter', 'tool_calls', 'function_call']);
const rootFields = new Set(['title', 'language', 'durationSeconds', 'cta', 'scenes']);
const sceneFields = new Set(['id', 'order', 'startSeconds', 'endSeconds', 'functionalRole',
  'voiceOver', 'onScreenText', 'visualDirection', 'cameraDirection', 'productDirection', 'isCTA', 'evidence']);
const productDirectionFields = new Set(['visible', 'action']);
const evidenceFields = new Set(['source', 'field', 'value']);

export function safeQwenFinishReason(value: unknown): QwenScriptDiagnostic['finishReason'] | undefined {
  return typeof value === 'string' && finishReasons.has(value) ? value as QwenScriptDiagnostic['finishReason'] : undefined;
}

export function safeQwenRequestId(value: unknown, secret?: string): string | undefined {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value)
    && !/^sk[-_]/i.test(value) && value !== secret ? value : undefined;
}

export function safeRetryAfterSeconds(value: unknown, nowMs = Date.now()): number | undefined {
  if (typeof value !== 'string' || value.length > 80) return undefined;
  let seconds: number;
  if (/^\d{1,7}$/.test(value)) seconds = Number(value);
  else if (/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value)) {
    seconds = Math.max(0, Math.ceil((Date.parse(value) - nowMs) / 1000));
  } else return undefined;
  return Number.isInteger(seconds) && seconds >= 0 && seconds <= 604800 ? seconds : undefined;
}

export function qwenHttpDiagnostic(status: unknown, code: unknown, headers: Headers | undefined,
  secret?: string): QwenScriptDiagnostic {
  const diagnostic: QwenScriptDiagnostic = { category: 'provider-http-error' };
  if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599)
    diagnostic.httpStatus = status;
  if (typeof code === 'string' && providerCodes.has(code)) diagnostic.providerCode = code;
  const requestId = safeQwenRequestId(headers?.get('x-request-id'), secret);
  if (requestId) diagnostic.requestId = requestId;
  const retryAfterSeconds = safeRetryAfterSeconds(headers?.get('retry-after'));
  if (retryAfterSeconds !== undefined) diagnostic.retryAfterSeconds = retryAfterSeconds;
  return diagnostic;
}

function safeField(issue: unknown): string | undefined {
  if (!issue || typeof issue !== 'object') return undefined;
  const entry = issue as Record<string, unknown>;
  if (entry.keyword !== 'required' && entry.keyword !== 'type'
    || typeof entry.instancePath !== 'string' || entry.instancePath.length > 96) return undefined;
  const parts = entry.instancePath === '' ? [] : entry.instancePath.startsWith('/')
    ? entry.instancePath.slice(1).split('/') : [];
  if (entry.instancePath !== '' && parts.length === 0) return undefined;
  if (entry.keyword === 'required') {
    const params = entry.params && typeof entry.params === 'object' ? entry.params as Record<string, unknown> : {};
    if (typeof params.missingProperty !== 'string') return undefined;
    parts.push(params.missingProperty);
  }
  if (parts.length === 1 && rootFields.has(parts[0])) return `/${parts[0]}`;
  if (parts[0] !== 'scenes' || !/^(0|[1-9][0-9]*)$/.test(parts[1] ?? '') || Number(parts[1]) > 19)
    return undefined;
  if (parts.length === 2) return '/scenes/*';
  if (!sceneFields.has(parts[2])) return undefined;
  if (parts.length === 3) return `/scenes/*/${parts[2]}`;
  if (parts[2] === 'productDirection' && parts.length === 4 && productDirectionFields.has(parts[3]))
    return `/scenes/*/productDirection/${parts[3]}`;
  if (parts[2] === 'evidence' && /^(0|[1-9][0-9]*)$/.test(parts[3] ?? '') && Number(parts[3]) <= 7) {
    if (parts.length === 4) return '/scenes/*/evidence/*';
    if (parts.length === 5 && evidenceFields.has(parts[4])) return `/scenes/*/evidence/*/${parts[4]}`;
  }
  return undefined;
}

export function qwenSchemaDiagnostic(issues: unknown, metadata: Pick<QwenScriptDiagnostic, 'finishReason' | 'requestId'>)
  : QwenScriptDiagnostic {
  const entries = Array.isArray(issues) ? issues : [];
  const fields = entries.map(safeField).filter((field): field is string => Boolean(field));
  const reasons = entries.map(issue => issue && typeof issue === 'object' && 'keyword' in issue
    ? (issue as { keyword: unknown }).keyword : undefined)
    .filter((keyword): keyword is 'required' | 'type' => keyword === 'required' || keyword === 'type');
  return { category: 'schema-invalid', ...metadata, fields: [...new Set(fields)].sort().slice(0, 12),
    reasons: [...new Set(reasons)].sort() };
}
