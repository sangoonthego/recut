import { createHash } from 'node:crypto';
import type { ErrorObject } from 'ajv';
import type { components } from './generated/public';
import { ContractViolation, validateContract } from './runtime';

type Public = components['schemas'];
export type GenerationContextIssueCode = 'GC_UNSUPPORTED_VERSION' | 'GC_SCHEMA_INVALID'
  | 'GC_SOURCE_MISSING' | 'GC_NOT_APPROVED' | 'GC_RELATIONSHIP_MISMATCH'
  | 'GC_TIMELINE_INVALID' | 'GC_SCRIPT_CONTENT_INVALID'
  | 'GC_ASSET_REFERENCE_INVALID' | 'GC_ASSET_NOT_READY';
export interface GenerationContextValidation {
  schemaValid: boolean;
  semanticValid: boolean;
  contractReady: boolean;
  /** Always false here: no DB/auth, asset-byte or visual/claim verification is performed. */
  executionReady: false;
  issues: { code: GenerationContextIssueCode; path: string }[];
  deferredChecks: ('asset-bytes-and-resolution' | 'claim-and-visual-grounding'
    | 'backend-authorization-and-freshness' | 'backend-asset-resolver')[];
}

// Boundary JSON must not execute getters/toJSON or hide non-JSON data in open voiceConfig.
function jsonData(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  const array = Array.isArray(value), prototype = Object.getPrototypeOf(value);
  if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key === 'symbol') || array && keys.length !== value.length + 1) return false;
  if (array && keys.some(key => key !== 'length' && (typeof key !== 'string'
    || !/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length))) return false;
  ancestors.add(value);
  const valid = keys.every(key => {
    if (array && key === 'length') return true;
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    return descriptor.enumerable && Object.hasOwn(descriptor, 'value') && jsonData(descriptor.value, ancestors);
  });
  ancestors.delete(value);
  return valid;
}

function milliseconds(seconds: number): number | undefined {
  // Same canonical tolerance as Control Script domain/content-validation.ts; no retiming.
  const scaled = seconds * 1000, rounded = Math.round(scaled);
  return Number.isFinite(seconds) && seconds >= 0 && Number.isSafeInteger(rounded)
    && Math.abs(scaled - rounded) <= 1e-6 ? rounded : undefined;
}

function evidenceMatches(root: unknown, pointer: string, expected: string): boolean {
  if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) return false;
  let value = root;
  for (const token of pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return false;
    if (Array.isArray(value) && (!/^(0|[1-9][0-9]*)$/.test(key)
      || !Number.isSafeInteger(Number(key)) || Number(key) >= value.length)) return false;
    value = (value as Record<string, unknown>)[key];
  }
  return expected === (typeof value === 'string' ? value : JSON.stringify(value));
}

/** Validates supplied declarations only; never exports, approves, resolves, repairs or mutates. */
export function inspectGenerationContext(raw: unknown): GenerationContextValidation {
  const result: GenerationContextValidation = { schemaValid: false, semanticValid: false,
    contractReady: false, executionReady: false, issues: [],
    deferredChecks: ['asset-bytes-and-resolution', 'claim-and-visual-grounding'] };
  const issue = (code: GenerationContextIssueCode, path: string) => {
    if (!result.issues.some(existing => existing.code === code && existing.path === path)) result.issues.push({ code, path });
  };
  if (!jsonData(raw)) { issue('GC_SCHEMA_INVALID', '/'); return result; }
  try { validateContract('GenerationContextV1', raw); }
  catch (error) {
    if (!(error instanceof ContractViolation)) throw error;
    for (const errorItem of error.issues as ErrorObject[]) {
      const path = errorItem.instancePath || '/';
      const code = path === '/schemaVersion' ? 'GC_UNSUPPORTED_VERSION'
        : path.startsWith('/assets/') ? 'GC_ASSET_REFERENCE_INVALID'
          : path === '/source/approvalBasis' ? 'GC_NOT_APPROVED'
            : errorItem.keyword === 'required' ? 'GC_SOURCE_MISSING' : 'GC_SCHEMA_INVALID';
      issue(code, path);
    }
    return result;
  }
  result.schemaValid = true;
  // Wire objects remain schema-owned. Only existing generated canonical resource types are reused.
  const context = raw as Record<string, unknown>;
  const source = context.source as Record<string, unknown>;
  const profile = context.profile as Public['ProductProfile'];
  const setup = context.setup as Public['CreativeSetup'];
  const angle = context.selectedAngle as Public['CreativeAngle'];
  const script = context.approvedScript as Public['ControlScript'];
  const assets = context.assets as Record<string, unknown>[];
  const pinnedTime = Date.parse(context.pinnedAt as string);
  if (!Number.isFinite(pinnedTime)) issue('GC_RELATIONSHIP_MISMATCH', '/pinnedAt');
  if (source.kind === 'backend-approved') result.deferredChecks.push('backend-authorization-and-freshness');
  for (const [key, artifact, status] of [
    ['profile', profile, 'approved'], ['setup', setup, 'approved'],
    ['selectedAngle', angle, 'selected'], ['approvedScript', script, 'approved'],
  ] as const) {
    if (artifact.status !== status || !artifact.confirmedAt || !Number.isFinite(Date.parse(artifact.confirmedAt)))
      issue('GC_NOT_APPROVED', '/' + key);
    else if (pinnedTime < Date.parse(artifact.confirmedAt))
      issue('GC_RELATIONSHIP_MISMATCH', '/pinnedAt');
    if (artifact.projectId !== context.projectId) issue('GC_RELATIONSHIP_MISMATCH', '/' + key + '/projectId');
  }
  if (profile.productId !== context.productId) issue('GC_RELATIONSHIP_MISMATCH', '/productId');
  if (angle.profileId !== profile.id || angle.setupId !== setup.id) issue('GC_RELATIONSHIP_MISMATCH', '/selectedAngle');
  const expected = { profileId: profile.id, profileVersion: profile.version,
    setupId: setup.id, setupVersion: setup.version, angleId: angle.id,
    angleBatch: angle.batch, angleGenerationId: angle.generationId };
  for (const key of Object.keys(expected) as (keyof typeof expected)[])
    if (script.context[key] !== expected[key]) issue('GC_RELATIONSHIP_MISMATCH', '/approvedScript/context/' + key);
  // Preserve the frozen identity tuple. This is not full JSON/content/asset integrity.
  const digest = createHash('sha256').update(JSON.stringify(['control-script-v1', context.projectId,
    profile.id, profile.version, setup.id, setup.version, angle.id, angle.batch, angle.generationId])).digest('hex');
  if (script.context.contextDigest !== digest) issue('GC_RELATIONSHIP_MISMATCH', '/approvedScript/context/contextDigest');
  const content = script.content;
  if (content.durationSeconds !== setup.durationSeconds) issue('GC_TIMELINE_INVALID', '/approvedScript/content/durationSeconds');
  if (content.language !== setup.language || content.cta !== (setup.cta ?? '')) issue('GC_SCRIPT_CONTENT_INVALID', '/approvedScript/content');
  let previousEnd: number | undefined = 0;
  const ids = new Set<string>();
  for (const [index, scene] of content.scenes.entries()) {
    const path = '/approvedScript/content/scenes/' + index;
    const start = milliseconds(scene.startSeconds), end = milliseconds(scene.endSeconds);
    if (start === undefined || end === undefined || start !== previousEnd || end <= start
      || scene.order !== index || ids.has(scene.id)) issue('GC_TIMELINE_INVALID', path);
    ids.add(scene.id); previousEnd = end;
    if (!scene.visualDirection.trim() || scene.functionalRole === 'CTA' && !scene.isCTA
      || !content.cta && (scene.isCTA || scene.functionalRole === 'CTA')
      || ['PROOF', 'OFFER'].includes(scene.functionalRole) && scene.evidence.length === 0)
      issue('GC_SCRIPT_CONTENT_INVALID', path);
    for (const ref of scene.evidence) {
      const root = ref.source === 'product-profile' ? profile : ref.source === 'creative-setup' ? setup : angle;
      if (!evidenceMatches(root, ref.field, ref.value)) issue('GC_SCRIPT_CONTENT_INVALID', path + '/evidence');
    }
    // Preserve the existing deterministic Script rejection; this is not full claim/clinical proof.
    for (const text of [scene.voiceOver, scene.onScreenText, scene.visualDirection,
      scene.cameraDirection ?? '', scene.productDirection.action])
      if (/chữa khỏi|điều trị dứt điểm|vĩnh viễn|100%|chứng minh lâm sàng/i.test(text))
        issue('GC_SCRIPT_CONTENT_INVALID', path);
  }
  if (previousEnd !== milliseconds(setup.durationSeconds)) issue('GC_TIMELINE_INVALID', '/approvedScript/content/scenes');
  if (!content.scenes.some(scene => scene.productDirection.visible)
    || content.cta && !content.scenes.some(scene => scene.isCTA
      && (scene.voiceOver.includes(content.cta) || scene.onScreenText.includes(content.cta))))
    issue('GC_SCRIPT_CONTENT_INVALID', '/approvedScript/content/scenes');
  const assetIds = new Set<unknown>();
  const heroes = assets.filter(asset => asset.role === 'hero');
  if (heroes.length !== 1 || heroes[0].required !== true || !(heroes[0].mediaType as string).startsWith('image/'))
    issue('GC_ASSET_NOT_READY', '/assets');
  for (const [index, asset] of assets.entries()) {
    const path = '/assets/' + index;
    if (assetIds.has(asset.id)) issue('GC_ASSET_REFERENCE_INVALID', path + '/id');
    assetIds.add(asset.id);
    if (asset.required && !asset.sha256) issue('GC_ASSET_NOT_READY', path + '/sha256');
    const ref = asset.reference as Record<string, unknown>;
    if (ref.kind === 'backend-asset') {
      if (!result.deferredChecks.includes('backend-asset-resolver')) result.deferredChecks.push('backend-asset-resolver');
      if (ref.assetId !== asset.id) issue('GC_ASSET_REFERENCE_INVALID', path + '/reference/assetId');
    } else if ((ref.path as string).split('/').some(segment => segment.endsWith('.')
      || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)))
      issue('GC_ASSET_REFERENCE_INVALID', path + '/reference/path');
  }
  result.semanticValid = result.issues.length === 0;
  result.contractReady = result.semanticValid;
  return result;
}
