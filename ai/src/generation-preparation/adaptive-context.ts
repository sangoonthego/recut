import { z } from 'zod';
import { validateGenerationContext } from '../local-foundation/context';
import type { GenerationContextView } from '../local-foundation/types';
import { digest, freeze, GenerationError, parse } from './generation-spec';

const optionsSchema = z.object({
  targetCapabilityId: z.string().trim().min(1).max(200),
  shotAssets: z.record(z.array(z.string().min(1)).max(64)).default({}),
}).strict();
export type CompilationOptions = z.input<typeof optionsSchema>;
export interface AdaptiveContext {
  source: GenerationContextView;
  options: z.output<typeof optionsSchema>;
  inputDigest: string;
  anatomy: { kind: 'dropper-bottle' | 'squeeze-tube' | 'unknown'; source: string; origin: 'EXPLICIT' | 'DEFAULTED' };
  shots: { sceneId: string; camera: { instruction: string; origin: 'EXPLICIT' | 'DEFAULTED' }; referenceAssetIds: string[] }[];
  limitations: string[];
}
// Conservative screening, never a semantic or clinical certification. Copy stays in approved metadata.
const forbiddenClaim = /\b(cure[sd]?|guaranteed|clinically proven|FDA.approved|SPF\s*\d+|anti.?aging|whiten\w*|wrinkle\w*|acne treatment)\b|\d+\s*%|chữa khỏi|điều trị dứt điểm|vĩnh viễn|chứng minh lâm sàng/i;
const ingredient = /\b(niacinamide|retinol|retinal|tretinoin|hyaluronic acid|salicylic acid|ceramide[s]?|vitamin [ace]|peptide[s]?)\b/gi;
export function assertVisualSafety(value: string, source: GenerationContextView, anatomy: AdaptiveContext['anatomy']['kind']): void {
  if (forbiddenClaim.test(value)) throw new GenerationError('GEN_UNSUPPORTED_CLAIM');
  if (/\b(?:replace|swap|substitute)\b.{0,100}\b(?:product|brand|packaging|label)\b|\b(?:different|another)\s+(?:brand|product)\b|\b(?:change|alter)\s+(?:the\s+)?(?:brand|product identity|label|packaging)\b/i.test(value))
    throw new GenerationError('GEN_IDENTITY_CONFLICT');
  const ingredients = source.profile.facts.ingredients.map(s => s.toLowerCase().trim());
  for (const match of value.matchAll(ingredient)) if (!ingredients.includes(match[0].toLowerCase()))
    throw new GenerationError('GEN_UNGROUNDED_INGREDIENT');
  if (anatomy === 'squeeze-tube' && /\b(dropper|pipette|glass bottle)\b/i.test(value)
    || anatomy === 'dropper-bottle' && /\b(squeeze (?:the )?(?:bottle|tube)|squeeze.tube|cream dispensing)\b/i.test(value))
    throw new GenerationError('GEN_ANATOMY_CONFLICT');
  if (anatomy === 'unknown' && /\b(dropper|pipette|squeez\w*|dispens\w*)\b/i.test(value))
    throw new GenerationError('GEN_ANATOMY_UNKNOWN');
}

/** Uses canonical approval/identity/timeline checks; no URL fetch, category-based style or business approval. */
export function normalizeAdaptiveContext(raw: unknown, options: CompilationOptions): AdaptiveContext {
  let source: GenerationContextView;
  try { source = validateGenerationContext(raw).context; }
  catch { throw new GenerationError('GEN_CONTEXT_INVALID'); }
  const configuration = parse(optionsSchema, options, 'GEN_OPTIONS_INVALID');
  const packaging = [source.profile.facts.summary, source.profile.facts.productType ?? '',
    ...source.profile.facts.evidence.filter(e => /packag|structure|physical/i.test(e.field)).map(e => e.value)].join(' ');
  const dropper = /\b(dropper|pipette)\b|ống nhỏ giọt/i.test(packaging), tube = /\b(squeeze.tube|flexible tube)\b|tuýp bóp|tuýp mềm/i.test(packaging);
  if (dropper && tube) throw new GenerationError('GEN_ANATOMY_CONFLICT');
  const kind = dropper ? 'dropper-bottle' : tube ? 'squeeze-tube' : 'unknown';
  const anatomy: AdaptiveContext['anatomy'] = { kind, source: packaging, origin: kind === 'unknown' ? 'DEFAULTED' : 'EXPLICIT' };
  const sceneIds = source.approvedScript.content.scenes.map(s => s.id);
  if (Object.keys(configuration.shotAssets).some(id => !sceneIds.includes(id))) throw new GenerationError('GEN_UNKNOWN_SCENE');
  const hero = source.assets.find(a => a.role === 'hero')!;
  const shots = source.approvedScript.content.scenes.map(scene => {
    for (const text of [scene.visualDirection, scene.productDirection.action, scene.cameraDirection ?? '', scene.voiceOver, scene.onScreenText])
      assertVisualSafety(text, source, kind);
    const referenceAssetIds = configuration.shotAssets[scene.id] ?? (scene.productDirection.visible ? [hero.id] : []);
    if (new Set(referenceAssetIds).size !== referenceAssetIds.length || scene.productDirection.visible && !referenceAssetIds.length)
      throw new GenerationError('GEN_ASSET_MISSING', false, [scene.id]);
    for (const id of referenceAssetIds) {
      const asset = source.assets.find(a => a.id === id);
      if (!asset || !asset.mediaType.startsWith('image/') || !asset.sha256) throw new GenerationError('GEN_ASSET_MISSING', false, [scene.id]);
    }
    return { sceneId: scene.id, referenceAssetIds: [...referenceAssetIds], camera: {
      instruction: scene.cameraDirection ?? 'Static camera.', origin: scene.cameraDirection ? 'EXPLICIT' as const : 'DEFAULTED' as const } };
  });
  return freeze({ source, options: configuration, anatomy, shots, inputDigest: digest({ source, options: configuration }),
    limitations: ['Approved declarations do not verify media bytes, visual anatomy, rights, ownership or snapshot freshness.',
      'Lexical guards do not prove semantic intent, translation, claim safety or perceptual identity; human review is required.',
      'Reference coverage for complex interactions must be reviewed; a hero image alone does not establish motion feasibility.',
      'Audio, captions, transitions and exact timing require downstream composition; no video or quality outcome is asserted.',
      ...(kind === 'unknown' ? ['Product anatomy is unknown; packaging interactions require additional approved evidence.'] : [])] });
}
