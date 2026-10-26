import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateContract } from '../../contracts/runtime';
import { ControlScriptError, generateControlScript, type ControlScriptInput,
  type ControlScriptResult } from '../capabilities/control-script-generation';
import { controlScriptProvider } from '../providers/control-script';
import { GeminiControlScriptError, geminiHttpDiagnostic, geminiModelId, type GeminiFailure } from '../providers/control-script-gemini';
import { controlScriptFixture } from './control-script-fixtures';

type CaseName = Parameters<typeof controlScriptFixture>[0] & string;
type Provider = 'openai' | 'gemini';
type Failure = GeminiFailure | 'billing'
  | 'timeout' | 'transport' | 'provider' | 'invalid-output';
interface Usage { inputTokens: number; cachedInputTokens?: number; outputTokens: number; totalTokens: number; thinkingTokens?: number }
interface Observation {
  httpStatus?: number; responseModel?: string; responseStatus?: string; usage?: Usage;
  errorCode?: string; failure?: Failure; unsupportedSchemaKeyword?: string; requestId?: string; retryable?: boolean;
  invalidFields?: string[];
  observedContent?: ControlScriptResult['content'];
}
export interface LiveCase {
  name: CaseName; input: ControlScriptInput; status: 'PASS' | 'FAIL'; latencyMs: number;
  observation: Observation; failure?: Failure; providerErrorKind?: ControlScriptError['kind'];
  validation: 'PASS' | 'FAIL' | 'NOT_RUN'; result?: ControlScriptResult;
  quality?: ReturnType<typeof reviewSignals>; estimatedCostUsd?: number;
}
export interface LiveReport {
  taskId: 'CS-AI-LIVE-01' | 'CS-AI-GEMINI-01'; provider?: Provider; mode: 'LIVE' | 'MOCK'; model: string; startedAt: string;
  requestLimit: 3; requestCount: number; timeoutMs: number; sdkRetries: 0;
  status: 'PASS' | 'FAIL' | 'RUNNING'; contentQualityReview: 'PENDING HUMAN REVIEW';
  beE2e: 'NOT VERIFIED'; cases: LiveCase[];
  pricing?: { inputPerMillion: number; cachedInputPerMillion: number; outputPerMillion: number;
    checkedOn: string; source: string };
}

const safeModel = (value: unknown): value is string => typeof value === 'string'
  && (/^(?:gpt-|o[1-9])[a-zA-Z0-9._:-]{1,100}$/.test(value) || geminiModelId(value));
const tokenCount = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) >= 0;
const safeCodes = new Set(['invalid_api_key', 'insufficient_quota', 'billing_hard_limit_reached',
  'model_not_found', 'unsupported_model', 'invalid_json_schema', 'invalid_request_error',
  'rate_limit_exceeded', 'context_length_exceeded', 'credit_balance_exhausted',
  'organization_spend_limit_exceeded', 'project_spend_limit_exceeded',
  'organization_usage_limit_exceeded', 'slow_down', 'server_is_overloaded']);

/** Only allowlisted metadata is retained; never headers, vendor messages or SDK errors. */
export function observeResponse(status: number, body: unknown): Observation {
  const observation: Observation = { httpStatus: status };
  if (!body || typeof body !== 'object') return observation;
  const value = body as Record<string, unknown>;
  if (safeModel(value.model)) observation.responseModel = value.model;
  if (['completed', 'incomplete', 'failed', 'cancelled', 'queued', 'in_progress'].includes(String(value.status))) {
    observation.responseStatus = String(value.status);
  }
  const usage = value.usage as { input_tokens?: unknown; output_tokens?: unknown; total_tokens?: unknown;
    input_tokens_details?: { cached_tokens?: unknown } } | undefined;
  if (usage && tokenCount(usage.input_tokens) && tokenCount(usage.output_tokens) && tokenCount(usage.total_tokens)
    && tokenCount(usage.input_tokens_details?.cached_tokens)
    && usage.input_tokens_details.cached_tokens <= usage.input_tokens) {
    observation.usage = { inputTokens: usage.input_tokens, cachedInputTokens: usage.input_tokens_details.cached_tokens,
      outputTokens: usage.output_tokens, totalTokens: usage.total_tokens };
  }
  if (status >= 400) {
    const error = value.error as { code?: unknown; param?: unknown; message?: unknown } | undefined;
    if (typeof error?.code === 'string' && safeCodes.has(error.code)) observation.errorCode = error.code;
    observation.failure = status === 401 ? 'authentication'
      : ['insufficient_quota', 'billing_hard_limit_reached', 'credit_balance_exhausted',
        'organization_spend_limit_exceeded', 'project_spend_limit_exceeded'].includes(observation.errorCode ?? '') ? 'billing'
      : observation.errorCode === 'organization_usage_limit_exceeded' ? 'quota'
      : status === 429 && ['rate_limit_exceeded', 'slow_down'].includes(observation.errorCode ?? '') ? 'rate-limit'
      : status === 429 ? 'rate-limit-or-quota'
      : status === 403 || status === 404 || ['model_not_found', 'unsupported_model'].includes(observation.errorCode ?? '') ? 'model-access'
      : observation.errorCode === 'invalid_json_schema' || error?.param === 'text.format.schema' ? 'strict-schema'
      : status === 408 ? 'timeout' : status === 400 || status === 422 ? 'configuration' : 'provider';
    if (observation.failure === 'strict-schema' && typeof error?.message === 'string') {
      observation.unsupportedSchemaKeyword = ['minLength', 'maxLength', 'minimum', 'maximum', 'exclusiveMinimum',
        'minItems', 'maxItems', 'required', 'additionalProperties', 'pattern', 'format']
        .find(keyword => String(error.message).includes(`'${keyword}'`) || String(error.message).includes(`"${keyword}"`));
    }
    return observation;
  }
  // Capture only canonical content for diagnosing a later semantic rejection. No raw response dump.
  try {
    const output = value.output as Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
    const text = output.filter(item => item.type === 'message')
      .flatMap(item => item.content ?? []).filter(item => item.type === 'output_text').map(item => item.text ?? '').join('');
    const content: unknown = JSON.parse(text);
    validateContract('ControlScriptContent', content);
    observation.observedContent = content as ControlScriptResult['content'];
  } catch { /* Shape/refusal diagnostics remain classified, never raw payloads. */ }
  return observation;
}

/** Gemini metadata uses API-reported counters; outputTokens is candidate text, thinking is separate. */
export function observeGeminiResponse(status: number, body: unknown, headers?: Headers, secret?: string): Observation {
  const observation: Observation = { httpStatus: status };
  if (status >= 400) {
    const diagnostic = geminiHttpDiagnostic(status, body, headers, secret);
    return { ...observation, failure: diagnostic.category, retryable: diagnostic.retryable,
      ...(diagnostic.errorCode ? { errorCode: diagnostic.errorCode } : {}),
      ...(diagnostic.invalidFields ? { invalidFields: diagnostic.invalidFields } : {}),
      ...(diagnostic.requestId ? { requestId: diagnostic.requestId } : {}) };
  }
  if (!body || typeof body !== 'object') return observation;
  const value = body as Record<string, unknown>;
  if (geminiModelId(value.modelVersion)) observation.responseModel = value.modelVersion;
  if (typeof value.responseId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value.responseId) && value.responseId !== secret) observation.requestId = value.responseId;
  const usage = value.usageMetadata as Record<string, unknown> | undefined;
  if (usage && tokenCount(usage.promptTokenCount) && tokenCount(usage.candidatesTokenCount) && tokenCount(usage.totalTokenCount)) {
    observation.usage = { inputTokens: usage.promptTokenCount, outputTokens: usage.candidatesTokenCount, totalTokens: usage.totalTokenCount,
      ...(tokenCount(usage.cachedContentTokenCount) && usage.cachedContentTokenCount <= usage.promptTokenCount ? { cachedInputTokens: usage.cachedContentTokenCount } : {}),
      ...(tokenCount(usage.thoughtsTokenCount) ? { thinkingTokens: usage.thoughtsTokenCount } : {}) };
  }
  try {
    const candidates = value.candidates as Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    const reason = candidates[0]?.finishReason;
    if (['STOP', 'MAX_TOKENS', 'SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'OTHER', 'CONTINUATION'].includes(reason ?? '')) observation.responseStatus = reason;
    const content: unknown = JSON.parse((candidates[0]?.content?.parts ?? []).filter(part => !part.thought).map(part => part.text ?? '').join(''));
    validateContract('ControlScriptContent', content);
    observation.observedContent = content as ControlScriptResult['content'];
  } catch { /* Never retain malformed output or raw diagnostics. */ }
  return observation;
}

/** Conservative fixture review signals; this is not clinical or arbitrary-language safety proof. */
export function reviewSignals(input: ControlScriptInput, result: ControlScriptResult) {
  const copy = [result.content.title, ...result.content.scenes.flatMap(scene => [scene.voiceOver, scene.onScreenText])].join(' ');
  const rules: Array<[string, RegExp]> = [
    ['numeric-efficacy-or-offer', /\d+\s*[%％]|\d+\s*(?:ngày|tuần)|giảm giá|ưu đãi/i],
    ['medical-or-independent-proof', /điều trị|chữa|trị mụn|lâm sàng|bác sĩ|chứng nhận|đảm bảo|cam kết|before.?after|trước và sau/i],
    ['unsupported-SPF', /\bSPF\s*\d|PA\+{1,4}/i],
  ];
  if (!input.profile.facts.ingredients.length) rules.push(['unsupplied-ingredient', /retinol|niacinamide|ceramide|vitamin|hyaluronic/i]);
  if (!input.profile.facts.benefits.length) rules.push(['unsupplied-benefit', /cấp ẩm|dưỡng ẩm|làm dịu|sáng da|giảm nhăn/i]);
  const evidence = result.content.scenes.flatMap(scene => scene.evidence);
  const voiceUnits = result.content.scenes.map(scene => scene.voiceOver).join(' ').trim().split(/\s+/).filter(Boolean).length;
  return {
    productNamePresent: copy.includes(input.profile.facts.name),
    selectedAngleEvidencePresent: evidence.some(ref => ref.source === 'creative-angle'),
    exactCtaPresent: result.content.scenes.some(scene => scene.isCTA
      && (scene.voiceOver.includes(input.setup.cta ?? '') || scene.onScreenText.includes(input.setup.cta ?? ''))),
    vietnameseCopySignal: /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(copy),
    unsupportedClaimFlags: rules.filter(([, pattern]) => pattern.test(copy)).map(([name]) => name),
    evidenceCount: evidence.length, voiceUnits, voiceUnitsPerSecond: voiceUnits / input.setup.durationSeconds,
    canonicalTimingCtaEvidenceAndProvenance: 'PASS' as const,
  };
}

function plannedCases(names: CaseName[], model: string, mode: LiveReport['mode'], prior?: LiveReport, provider: Provider = 'openai') {
  if (!(provider === 'gemini' ? geminiModelId(model) : safeModel(model) && !geminiModelId(model)) || !names.length || names.length > 3 || new Set(names).size !== names.length
    || names.some(name => !['serum', 'sunscreen', 'moisturizer'].includes(name))) throw new Error('Invalid explicit live plan.');
  if (prior) {
    if (prior.taskId !== (provider === 'gemini' ? 'CS-AI-GEMINI-01' : 'CS-AI-LIVE-01') || (prior.provider ?? 'openai') !== provider
      || prior.mode !== mode || prior.model !== model || prior.status !== 'PASS'
      || prior.requestCount !== 1 || prior.cases.length !== 1 || prior.cases[0].name !== 'serum' || prior.cases[0].status !== 'PASS'
      || names.some(name => name === 'serum')) throw new Error('Continuation requires one successful same-model serum smoke.');
  } else if (names[0] !== 'serum') throw new Error('Serum / Texture Demo / 15 seconds must run first.');
  if (provider === 'gemini' && !prior && names.length !== 1) throw new Error('Gemini first smoke permits one request; continue only from a successful capture.');
  if ((prior?.requestCount ?? 0) + names.length > 3) throw new Error('Three-request budget exceeded.');
}

export function serializeLiveReport(report: LiveReport, secret: string): string {
  const text = JSON.stringify(report, (name, value) => {
    if (/^(?:authorization|api[-_]?key|(?:openai|gemini)_api_key|credentials|.*headers|raw(?:Error|Response|Payload)|environment)$/i.test(name)) {
      throw new Error('Refusing credential/header/raw-payload report fields.');
    }
    return value;
  }, 2) + '\n';
  if (secret && text.includes(secret)) throw new Error('Refusing to persist credential-bearing report.');
  return text;
}

export async function verifyControlScriptLive(options: { apiKey: string; model: string; cases: CaseName[]; provider?: Provider;
  timeoutMs?: number; fetch?: typeof globalThis.fetch; prior?: LiveReport;
  checkpoint?: (report: LiveReport) => void }): Promise<LiveReport> {
  const mode = options.fetch ? 'MOCK' : 'LIVE';
  const selected = options.provider ?? 'openai';
  plannedCases(options.cases, options.model, mode, options.prior, selected);
  if (options.prior) serializeLiveReport(options.prior, options.apiKey);
  const report: LiveReport = options.prior ? structuredClone(options.prior) : {
    taskId: selected === 'gemini' ? 'CS-AI-GEMINI-01' : 'CS-AI-LIVE-01', provider: selected,
    mode, model: options.model, startedAt: new Date().toISOString(),
    requestLimit: 3, requestCount: 0, timeoutMs: options.timeoutMs ?? 30_000, sdkRetries: 0,
    status: 'RUNNING', contentQualityReview: 'PENDING HUMAN REVIEW', beE2e: 'NOT VERIFIED', cases: [],
  };
  if (selected === 'openai' && ['gpt-4.1-mini', 'gpt-4.1-mini-2025-04-14'].includes(options.model)) report.pricing = {
    inputPerMillion: 0.4, cachedInputPerMillion: 0.1, outputPerMillion: 1.6,
    checkedOn: '2026-10-08', source: 'https://developers.openai.com/api/docs/models/gpt-4.1-mini',
  };
  // Evaluation-only process setting prevents vendor debug logs. Production providers remain explicit/stateless.
  const previousLog = process.env.OPENAI_LOG;
  process.env.OPENAI_LOG = 'off';
  try {
    for (const name of options.cases) {
      const input = controlScriptFixture(name);
      validateContract('ControlScriptGenerationInput', input);
      let observation: Observation = {}, attempts = 0;
      const monitoredFetch: typeof globalThis.fetch = async (request, init) => {
        const url = new URL(typeof request === 'string' ? request : request instanceof URL ? request.href : request.url);
        const method = init?.method ?? (request instanceof Request ? request.method : 'GET');
        const endpoint = selected === 'gemini'
          ? `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent`
          : 'https://api.openai.com/v1/responses';
        if (url.href !== endpoint || method !== 'POST' || attempts >= 1 || report.requestCount >= 3) {
          observation.failure = 'configuration';
          throw new Error('Live endpoint/budget guard rejected request.');
        }
        attempts++; report.requestCount++; report.status = 'RUNNING';
        // Emit safe attempt evidence before network dispatch; no business/storage dependency in AI.
        options.checkpoint?.(report);
        const response = await (options.fetch ?? globalThis.fetch)(request, init);
        try { observation = selected === 'gemini'
          ? observeGeminiResponse(response.status, await response.clone().json(), response.headers, options.apiKey)
          : observeResponse(response.status, await response.clone().json()); }
        catch { observation = { httpStatus: response.status }; }
        return response;
      };
      const provider = controlScriptProvider({ provider: selected, apiKey: options.apiKey, model: options.model,
        timeoutMs: report.timeoutMs, fetch: monitoredFetch });
      const started = performance.now();
      const entry: LiveCase = { name, input, status: 'FAIL', latencyMs: 0, observation, validation: 'NOT_RUN' };
      try {
        entry.result = await generateControlScript(input, provider);
        validateContract('ControlScriptGenerationResult', entry.result);
        entry.validation = 'PASS';
        entry.quality = reviewSignals(input, entry.result);
        if (!entry.quality.productNamePresent || !entry.quality.selectedAngleEvidencePresent
          || !entry.quality.exactCtaPresent || !entry.quality.vietnameseCopySignal
          || entry.quality.unsupportedClaimFlags.length || entry.quality.voiceUnitsPerSecond > 6) {
          throw new ControlScriptError('invalid-output', 'Fixture creative review signals failed.');
        }
        entry.status = 'PASS'; entry.validation = 'PASS'; report.status = 'PASS';
      } catch (error) {
        if (error instanceof GeminiControlScriptError) observation = { ...observation,
          failure: error.diagnostic.category, retryable: error.diagnostic.retryable,
          ...(error.diagnostic.httpStatus ? { httpStatus: error.diagnostic.httpStatus } : {}),
          ...(error.diagnostic.errorCode ? { errorCode: error.diagnostic.errorCode } : {}),
          ...(error.diagnostic.requestId ? { requestId: error.diagnostic.requestId } : {}) };
        entry.failure = observation.failure ?? (error instanceof ControlScriptError && error.kind === 'provider-timeout' ? 'timeout'
          : error instanceof ControlScriptError && error.kind === 'provider-configuration' ? 'configuration'
          : error instanceof ControlScriptError && ['invalid-output', 'malformed-output', 'provenance-mismatch'].includes(error.kind)
            ? 'invalid-output' : 'transport');
        if (error instanceof ControlScriptError) entry.providerErrorKind = error.kind;
        if (['invalid-output', 'malformed-output'].includes(entry.failure) && entry.validation !== 'PASS') entry.validation = 'FAIL';
        report.status = 'FAIL';
      }
      entry.latencyMs = Math.round(performance.now() - started);
      entry.observation = observation;
      if (observation.usage && report.pricing && observation.responseModel
        && ['gpt-4.1-mini', 'gpt-4.1-mini-2025-04-14'].includes(observation.responseModel)) {
        const usage = observation.usage, rates = report.pricing;
        entry.estimatedCostUsd = ((usage.inputTokens - (usage.cachedInputTokens ?? 0)) * rates.inputPerMillion
          + (usage.cachedInputTokens ?? 0) * rates.cachedInputPerMillion + usage.outputTokens * rates.outputPerMillion) / 1_000_000;
      }
      report.cases.push(entry);
      options.checkpoint?.(report);
      if (report.status === 'FAIL') break;
    }
  } finally {
    if (previousLog === undefined) delete process.env.OPENAI_LOG; else process.env.OPENAI_LOG = previousLog;
  }
  return report;
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.includes('--live')) throw new Error('Explicit --live opt-in required. No request sent.');
  const flag = (name: string) => { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; };
  const provider = flag('--provider') ?? 'openai';
  if (!['openai', 'gemini'].includes(provider)) throw new Error('Unsupported explicit provider.');
  const selected = provider as Provider;
  const key = (selected === 'gemini' ? process.env.GEMINI_API_KEY : process.env.OPENAI_API_KEY)?.trim();
  const model = flag('--model') ?? (selected === 'gemini' ? process.env.RECUT_GEMINI_MODEL : process.env.RECUT_OPENAI_MODEL);
  if (!key || /^(?:your|replace|example|changeme|<)/i.test(key) || !safeModel(model)) throw new Error('Explicit key/model configuration required.');
  let prior: LiveReport | undefined;
  if (args.includes('--continue')) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    prior = JSON.parse(Buffer.concat(chunks).toString('utf8')) as LiveReport;
  }
  const cases = (flag('--cases') ?? 'serum').split(',') as CaseName[];
  plannedCases(cases, model, 'LIVE', prior, selected);
  const timeoutMs = flag('--timeout-ms') === undefined ? undefined : Number(flag('--timeout-ms'));
  const report = await verifyControlScriptLive({ apiKey: key, model, cases, prior, provider: selected, timeoutMs,
    checkpoint: value => console.error(JSON.stringify({ event: 'verification-checkpoint', requestCount: value.requestCount,
      status: value.status, completedCases: value.cases.length })) });
  // Explicit developer shell redirection saves sanitized stdout; the AI runner owns no storage.
  console.log(serializeLiveReport(report, key));
  if (report.status === 'FAIL') process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void main().catch(() => { console.error('Live verification stopped. Inspect sanitized report or explicit configuration; no automatic retry.'); process.exitCode = 1; });
}
