import { createHash } from 'node:crypto';
import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';

export type CreativeAngleInput = components['schemas']['CreativeAngleGenerationInput'];
export type CreativeAngleResult = components['schemas']['CreativeAngleGenerationResult'];

/** Structurally compatible with the existing BE port; no dependency on server internals. */
export interface CreativeAngleProvider {
  readonly descriptor: Readonly<{ provider: string; model: string; modelVersion: string;
    promptVersion: string; configurationVersion: string; simulated: boolean }>;
  generate(input: CreativeAngleInput): Promise<unknown>;
}

export type CreativeAngleErrorKind = 'invalid-input' | 'provider-configuration' | 'malformed-output'
  | 'invalid-output' | 'quality-invalid' | 'provenance-mismatch' | 'provider-timeout' | 'provider-error';
export interface CreativeAngleDiagnostic {
  category: string;
  issues?: CreativeAngleQualityIssue[];
}

export class CreativeAngleError extends Error {
  constructor(
    readonly kind: CreativeAngleErrorKind,
    message: string,
    readonly transient = false,
    readonly diagnostic?: CreativeAngleDiagnostic,
  ) {
    super(message); this.name = 'CreativeAngleError';
  }
}

export function validateCreativeAngleInput(input: CreativeAngleInput): void {
  try { validateContract('CreativeAngleGenerationInput', input); }
  catch { throw new CreativeAngleError('invalid-input', 'Invalid canonical Creative Angle input.'); }
}

export function creativeAngleProvenance(input: CreativeAngleInput, descriptor: CreativeAngleProvider['descriptor'],
  now: () => Date = () => new Date()): CreativeAngleResult['provenance'] {
  return { provider: descriptor.provider, modelVersion: descriptor.modelVersion,
    promptVersion: descriptor.promptVersion, configurationVersion: descriptor.configurationVersion,
    simulated: descriptor.simulated, inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    createdAt: now().toISOString() };
}

export interface CreativeAngleQualityIssue {
  dimension: 'grounding' | 'diversity' | 'whyFits' | 'claim-safety' | 'setup-fit' | 'downstream';
  path: string;
}

const normalize = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').toLowerCase();
const stopWords = new Set('the a an and or with for to of in on this that product supplied open show use introduce san pham mot va cua voi cho de la mo quay dung gioi thieu'.split(' '));
function tokens(value: string, name: string): Set<string> {
  const identity = new Set(normalize(name).match(/[\p{L}\p{N}]+/gu) ?? []);
  return new Set((normalize(value).match(/[\p{L}\p{N}]+/gu) ?? []).filter(v => !stopWords.has(v) && !identity.has(v)));
}
function similar(a: string, b: string, name: string): boolean {
  const aa = tokens(a, name), bb = tokens(b, name);
  const union = new Set([...aa, ...bb]).size;
  return union === 0 || [...aa].filter(v => bb.has(v)).length / union >= 0.75;
}

// These are rejection heuristics, not a complete semantic safety classifier.
const prohibited = /clinical\w*|lâm sàng|dermatolog\w*|bác sĩ|certif\w*|chứng nhận|\bFDA\b|\bISO\s*\d|\bcure\w*\b|\btreat(?:s|ment)?\b|\bheal\w*\b|điều trị|chữa|trị mụn|\b(?:eliminate|erase|reduce|clear)\w*\s+(?:acne|wrinkles)|(?:giảm|xóa|hết)\s+(?:mụn|nếp nhăn)|guarantee\w*|cam kết|đảm bảo|before.?after|trước.?sau|\b(?:CTR|CVR|ROAS|viral|winner)\b|will (?:increase|improve|outperform)|sẽ (?:tăng|cải thiện)|\bdiscount\b|giảm giá|\b(?:USD|VND)\b|[$€£]|\d+\s*đồng/i;
const ingredientTerms = [/niacinamide/gi, /retinol/gi, /vitamin\s*c/gi, /ceramide(?:\s+np)?/gi,
  /hyaluronic\s*acid/gi, /salicylic\s*acid/gi, /zinc\s*oxide/gi];
const benefitTerms = [/hydrat\w*|moisturi\w*|(?:cấp|dưỡng) ẩm/gi, /brighten\w*|làm sáng/gi,
  /lightweight|light texture|mỏng nhẹ|kết cấu nhẹ/gi, /absorb\w*|thấm nhanh/gi];

export const AUTHORED_ANGLE_PROMPT_VERSION = 'creative-angle-rationale-v4';
export function usesAuthoredAngleReasons(descriptor: Pick<CreativeAngleResult['provenance'], 'provider' | 'promptVersion'>) {
  return descriptor.provider === 'groq' || descriptor.provider === 'xkiro-qwen'
    && [AUTHORED_ANGLE_PROMPT_VERSION, 'creative-angle-groq-rationale-v3'].includes(descriptor.promptVersion);
}

/** Cheap AI candidate guards. BE still owns semantic acceptance, ownership and persistence. */
export function evaluateCreativeAngleQuality(input: CreativeAngleInput, result: CreativeAngleResult): CreativeAngleQualityIssue[] {
  const issues: CreativeAngleQualityIssue[] = [];
  const { facts } = input.profile, { setup } = input;
  const add = (dimension: CreativeAngleQualityIssue['dimension'], index: number, field: string) => {
    issues.push({ dimension, path: `/candidates/${index}/${field}` });
  };
  if (new Set(result.candidates.map(c => c.angleType)).size !== 3) issues.push({ dimension: 'diversity', path: '/candidates' });
  result.candidates.forEach((c, i) => {
    for (const [field, value] of Object.entries(c)) {
      if (typeof value === 'string' && !value.trim()) add('downstream', i, field);
    }
    for (const field of ['targetProblem', 'corePromise', 'productRole', 'hookDirection', 'proofDirection'] as const) {
      if (c[field].trim().length < 20) add('downstream', i, field);
    }
    for (const g of c.grounding) {
      const context: Record<string, unknown> = g.source === 'product-profile' ? facts : setup;
      const value = context[g.field];
      if (Array.isArray(value) ? !value.includes(g.value) : value !== g.value) add('grounding', i, 'grounding');
    }
    if (!c.grounding.some(g => g.source === 'product-profile' && g.field === 'name' && g.value === facts.name)
      || !c.grounding.some(g => g.source === 'creative-setup' && ['platform', 'objective', 'tone'].includes(g.field))) add('grounding', i, 'grounding');
    if (c.angleType === 'ingredient' && !c.grounding.some(g => g.source === 'product-profile' && g.field === 'ingredients')) add('grounding', i, 'grounding');
    if (c.angleType === 'benefit' && !c.grounding.some(g => g.source === 'product-profile' && g.field === 'benefits')) add('grounding', i, 'grounding');
    const why = normalize(c.whyFits);
    if (c.whyFits.trim().length < 60 || !why.includes(normalize(facts.name))
      || !why.includes(normalize(setup.platform)) || !why.includes(String(setup.durationSeconds))
      || !/\b(?:because|since|so|vi|nen|do)\b|phu hop/.test(why)) add('whyFits', i, 'whyFits');
    // Language cues verify representative vi/en cases, not arbitrary-language proficiency.
    const directions = normalize([c.hookDirection, c.proofDirection, c.whyFits].join(' '));
    if (/^vi(?:[-_]|$)/i.test(setup.language) && !/\b(?:vi|san pham|mo|quay|khung|nhu cau)\b/.test(directions)) add('setup-fit', i, 'whyFits');
    if (/^en(?:[-_]|$)/i.test(setup.language) && !/\b(?:because|the|with|for|show|open)\b/.test(directions)) add('setup-fit', i, 'whyFits');
    // Product names are identity, not an efficacy assertion. The remaining prose is screened.
    const text = Object.values(c).filter((v): v is string => typeof v === 'string').join(' ').split(facts.name).join('');
    if (prohibited.test(text)) add('claim-safety', i, 'corePromise');
    const spokenDirection = text.replace(/(?:no|without)\s+(?:voice[- ]?over|narration)|không (?:dùng |có )?(?:giọng đọc|lời đọc)/gi, '');
    if ((setup.voiceConfig?.enabled === false || setup.voiceConfig?.mute === true)
      && /voice[- ]?over|\bnarrat(?:e|es|ed|ing|ion)\b|giọng đọc|lời đọc/i.test(spokenDirection)) add('setup-fit', i, 'hookDirection');
    const constraints = [...(setup.creativeConstraints ?? []), ...(setup.claimSafetyConstraints ?? [])];
    if (constraints.some(v => /no (?:on.screen )?text|không (?:dùng |có )?(?:chữ|văn bản)/i.test(v))
      && /on.screen text|text card|thẻ chữ|chữ trên màn hình/i.test(text)) add('setup-fit', i, 'hookDirection');
    for (const match of text.matchAll(/(?:powered by|formulated with|contains|chứa|có thành phần|với thành phần)\s+([^.;!?]{1,120})/gi)) {
      if (!c.grounding.some(g => g.source === 'product-profile' && g.field === 'ingredients'
        && normalize(match[1]).trim() === normalize(g.value).trim())) add('claim-safety', i, 'grounding');
    }
    for (const pattern of ingredientTerms) {
      for (const match of text.matchAll(pattern)) {
        if (!facts.ingredients.some(v => normalize(v).includes(normalize(match[0])))
          || !c.grounding.some(g => g.source === 'product-profile' && g.field === 'ingredients'
            && normalize(g.value).includes(normalize(match[0])))) add('claim-safety', i, 'grounding');
      }
    }
    for (const match of text.matchAll(/\bSPF\s*\d+(?:\+)?|\d+(?:[.,]\d+)?\s*[%％]/gi)) {
      if (!c.grounding.some(g => g.source === 'product-profile' && normalize(g.value).includes(normalize(match[0])))) add('claim-safety', i, 'grounding');
    }
    // Detect common unsupported benefit assertions; do not infer efficacy from the category.
    const authoredReason = usesAuthoredAngleReasons(result.provenance) ? c.whyFits : '';
    const promise = `${c.corePromise} ${c.productRole} ${authoredReason}`.split(facts.name).join('');
    for (const pattern of benefitTerms) {
      if ([...promise.matchAll(pattern)].length && !c.grounding.some(g => g.source === 'product-profile'
        && g.field === 'benefits' && [...g.value.matchAll(pattern)].length)) add('claim-safety', i, 'corePromise');
    }
    for (let j = 0; j < i; j++) {
      const previous = result.candidates[j];
      if (authoredReason && similar(normalize(c.whyFits).replace(normalize(c.title), ''),
        normalize(previous.whyFits).replace(normalize(previous.title), ''), facts.name)) add('diversity', i, 'whyFits');
      if (normalize(c.title) === normalize(previous.title) || similar(c.hookDirection, previous.hookDirection, facts.name)
        || similar(`${c.targetProblem} ${c.hookDirection}`, `${previous.targetProblem} ${previous.hookDirection}`, facts.name)) add('diversity', i, 'hookDirection');
    }
  });
  return issues;
}

export function validateCreativeAngleResult(input: CreativeAngleInput, raw: unknown,
  descriptor: CreativeAngleProvider['descriptor']): CreativeAngleResult {
  try { validateContract('CreativeAngleGenerationResult', raw); }
  catch { throw new CreativeAngleError('invalid-output', 'Provider output violates the Creative Angle schema.'); }
  const result = raw as CreativeAngleResult;
  if (result.taskId !== input.taskId) throw new CreativeAngleError('invalid-output', 'Provider result identity does not match input.');
  const expected = creativeAngleProvenance(input, descriptor);
  if ((['provider', 'modelVersion', 'promptVersion', 'configurationVersion', 'simulated', 'inputDigest'] as const)
    .some(key => result.provenance[key] !== expected[key])) {
    throw new CreativeAngleError('provenance-mismatch', 'Provider provenance does not match the accepted input and descriptor.');
  }
  if (!descriptor.simulated) {
    const issues = evaluateCreativeAngleQuality(input, result);
    if (issues.length) {
      throw new CreativeAngleError('quality-invalid', 'Creative Angle candidate quality checks rejected output.',
        false, { category: 'quality-invalid', issues: issues.slice(0, 12) });
    }
  }
  return result;
}

export async function generateCreativeAnglesWithProvider(input: CreativeAngleInput,
  provider: CreativeAngleProvider): Promise<CreativeAngleResult> {
  validateCreativeAngleInput(input);
  const snapshot: CreativeAngleInput = JSON.parse(JSON.stringify(input));
  const descriptor = { ...provider.descriptor };
  let raw: unknown;
  try { raw = await provider.generate(structuredClone(snapshot)); }
  catch (error) {
    if (error instanceof CreativeAngleError) throw error;
    throw new CreativeAngleError('provider-error', 'Creative Angle provider failed.');
  }
  return validateCreativeAngleResult(snapshot, raw, descriptor);
}
