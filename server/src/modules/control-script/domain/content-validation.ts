import { ScriptValidationError } from './errors';
import type { ScriptContent, ScriptSetupSnapshot, ScriptSources } from './model';

export function toMilliseconds(seconds: number): number {
  const scaled = seconds * 1000;
  const rounded = Math.round(scaled);
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isSafeInteger(rounded)
    || Math.abs(scaled - rounded) > 1e-6) {
    throw new ScriptValidationError([{ path: '/', reason: 'Expected nonnegative integer-millisecond precision.' }]);
  }
  return rounded;
}

function resolvePointer(root: unknown, pointer: string): { found: boolean; value?: unknown } {
  if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) return { found: false };
  let current = root;
  for (const token of pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return { found: false };
    if (Array.isArray(current) && (!/^(0|[1-9][0-9]*)$/.test(key)
      || !Number.isSafeInteger(Number(key)) || Number(key) >= current.length)) return { found: false };
    current = (current as Record<string, unknown>)[key];
  }
  return { found: true, value: current };
}

const NEGATED_PRODUCT_CUE = /(?:không|chưa|chưa có|không có|không hiện|chưa hiện|không thấy|chưa thấy|ngoài khung hình|ẩn)[^.,;!?]{0,28}(?:sản phẩm|chai|lọ|ống nhỏ giọt|nắp|nhãn|logo|bao bì|tuýp)|(?:without|no|hide|hidden|absent|off[- ]?screen)[^.,;!?]{0,28}(?:product|bottle|dropper|cap|label|logo|packaging|tube)|(?:product|bottle|packaging)[^.,;!?]{0,20}(?:not visible|hidden|off[- ]?screen|absent)/gi;
const POSITIVE_PRODUCT_DEPICTION = /(?:^|[^\p{L}\p{N}])(?:chai|lọ|ống nhỏ giọt|nắp ống|nhãn chai|nhãn sản phẩm|logo|bao bì|tuýp|bottle|dropper|pipette|packaging|product label|product shot)(?=$|[^\p{L}\p{N}])/iu;
const LIQUID_COLOR_HALLUCINATION = /(?:màu sắc\s+trong suốt|(?:chất lỏng|giọt(?:\s+serum)?|tinh chất|dung dịch|dòng chảy|liquid|drop(?:let)?s?|fluid)[^.,;!?]{0,36}(?:trong suốt|vàng nhạt|vàng óng|trắng đục|hồng nhạt|màu vàng|clear|transparent|milky|golden|amber[- ]tinted|yellowish)|(?:trong suốt|trắng đục|vàng óng|clear|transparent|milky)\s+(?:chất lỏng|tinh chất|dung dịch|serum|liquid|fluid|drop(?:let)?s?))/i;

function isLiquidColorSupported(sources: ScriptSources, matched: string): boolean {
  const facts = (sources.profile as { facts?: { summary?: string; benefits?: string[]; claims?: string[] } } | undefined)?.facts;
  const setup = sources.setup as { notes?: string; creativeConstraints?: string[] } | undefined;
  const supplied = [facts?.summary ?? '', ...(facts?.benefits ?? []), ...(facts?.claims ?? []),
    setup?.notes ?? '', ...(setup?.creativeConstraints ?? [])].join(' ').toLowerCase();
  const token = matched.toLowerCase().match(/trong suốt|vàng nhạt|vàng óng|trắng đục|hồng nhạt|màu vàng|clear|transparent|milky|golden|yellowish/)?.[0];
  return Boolean(token && supplied.includes(token));
}

function contradictsProductHidden(visualDirection: string, cameraDirection: string, action: string): boolean {
  if (action.trim().length > 0) return true;
  const cleaned = `${visualDirection}. ${cameraDirection}`.replace(NEGATED_PRODUCT_CUE, ' ');
  return POSITIVE_PRODUCT_DEPICTION.test(cleaned);
}

export function validateScriptContent(content: ScriptContent, setup: ScriptSetupSnapshot, sources: ScriptSources): void {
  const issues: { path: string; reason: string }[] = [];
  const issue = (path: string, reason: string) => { issues.push({ path, reason }); };
  const milliseconds = (value: number, path: string): number | undefined => {
    try { return toMilliseconds(value); }
    catch (error) {
      if (!(error instanceof ScriptValidationError)) throw error;
      issue(path, 'Expected nonnegative integer-millisecond precision.');
      return undefined;
    }
  };
  const duration = milliseconds(setup.durationSeconds, '/setup/durationSeconds');
  if (milliseconds(content.durationSeconds, '/durationSeconds') !== duration) issue('/durationSeconds', 'Must match Setup.');
  if (content.language !== setup.language) issue('/language', 'Must match Setup.');
  const cta = setup.cta ?? '';
  if (content.cta !== cta) issue('/cta', 'Must match Setup.');
  if (content.scenes.length < 1 || content.scenes.length > 20) issue('/scenes', 'Expected 1 to 20 scenes.');

  const ids = new Set<string>();
  let previousEnd: number | undefined = 0;
  let visible = false;
  let quotedCta = false;
  for (const [index, scene] of content.scenes.entries()) {
    const path = '/scenes/' + index;
    if (scene.order !== index) issue(path + '/order', 'Must equal the scene index.');
    if (ids.has(scene.id)) issue(path + '/id', 'Scene IDs must be unique.');
    ids.add(scene.id);
    const start = milliseconds(scene.startSeconds, path + '/startSeconds');
    const end = milliseconds(scene.endSeconds, path + '/endSeconds');
    if (start !== undefined && previousEnd !== undefined && start !== previousEnd)
      issue(path + '/startSeconds', 'Must equal the preceding boundary, starting at zero.');
    if (start !== undefined && end !== undefined && end <= start)
      issue(path + '/endSeconds', 'Must be after the start.');
    previousEnd = end;
    if (!scene.visualDirection.trim()) issue(path + '/visualDirection', 'Must be nonblank.');
    if (!scene.productDirection.visible
      && contradictsProductHidden(scene.visualDirection, scene.cameraDirection ?? '', scene.productDirection.action)) {
      issue(path + '/productDirection/visible', 'Product visibility contradicts visual or camera direction.');
    }
    visible ||= scene.productDirection.visible;
    if (!cta && (scene.isCTA || scene.functionalRole === 'CTA')) issue(path + '/isCTA', 'Setup has no CTA.');
    if (cta && scene.functionalRole === 'CTA' && !scene.isCTA) issue(path + '/isCTA', 'CTA role requires the CTA marker.');
    quotedCta ||= scene.isCTA && (scene.voiceOver.includes(cta) || scene.onScreenText.includes(cta));
    if ((scene.functionalRole === 'PROOF' || scene.functionalRole === 'OFFER') && !scene.evidence.length)
      issue(path + '/evidence', 'Role requires grounded evidence.');
    for (const [referenceIndex, reference] of scene.evidence.entries()) {
      const root = reference.source === 'product-profile' ? sources.profile
        : reference.source === 'creative-setup' ? sources.setup
          : reference.source === 'creative-angle' ? sources.angle : undefined;
      const resolved = resolvePointer(root, reference.field);
      if (!resolved.found || reference.value !== (typeof resolved.value === 'string'
        ? resolved.value : JSON.stringify(resolved.value)))
        issue(path + '/evidence/' + referenceIndex, 'Evidence must resolve to an exact source value.');
    }
    const fields = {
      voiceOver: scene.voiceOver, onScreenText: scene.onScreenText, visualDirection: scene.visualDirection,
      cameraDirection: scene.cameraDirection ?? '', 'productDirection/action': scene.productDirection.action,
    };
    // Declared Profile claims are unverified input, never clinical or performance proof.
    for (const [field, text] of Object.entries(fields)) {
      if (/chữa khỏi|điều trị dứt điểm|vĩnh viễn|100%|chứng minh lâm sàng/i.test(text))
        issue(path + '/' + field, 'Unsupported safety or clinical claim.');
      const colorMatch = LIQUID_COLOR_HALLUCINATION.exec(text);
      if (colorMatch && !isLiquidColorSupported(sources, colorMatch[0]))
        issue(path + '/' + field, 'Unsupported unverified liquid color or appearance.');
    }
  }
  if (previousEnd !== undefined && duration !== undefined && previousEnd !== duration)
    issue('/scenes', 'Final boundary must equal Setup duration.');
  if (!visible) issue('/scenes', 'At least one scene must show the product.');
  if (cta && !quotedCta) issue('/scenes', 'A marked CTA scene must quote the exact Setup CTA.');
  if (issues.length) throw new ScriptValidationError(issues);
}
