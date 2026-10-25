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
    for (const [field, text] of Object.entries(fields)) {
      for (const match of text.matchAll(/chữa khỏi|điều trị dứt điểm|vĩnh viễn|100%|chứng minh lâm sàng/gi)) {
        if (!sources.profile.facts.claims.some(claim => claim.toLowerCase().includes(match[0].toLowerCase())))
          issue(path + '/' + field, 'Unsupported safety or clinical claim.');
      }
    }
  }
  if (previousEnd !== undefined && duration !== undefined && previousEnd !== duration)
    issue('/scenes', 'Final boundary must equal Setup duration.');
  if (!visible) issue('/scenes', 'At least one scene must show the product.');
  if (cta && !quotedCta) issue('/scenes', 'A marked CTA scene must quote the exact Setup CTA.');
  if (issues.length) throw new ScriptValidationError(issues);
}
