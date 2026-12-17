import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import { sha256 } from '../local-foundation/context';
import { designDigest, validateDesign, type Binding, type CompilerInput, type ImageSpec } from './contract';
import { checkRolePair } from './references';

const label: Record<Binding['role'], string> = {
  FRONT: 'front packaging and label', ALTERNATE: 'product shape and materials',
  PACKAGING: 'verified retail carton', HUMAN_SCALE: 'relative product scale',
  APPLICATOR: 'applicator appearance', TEXTURE: 'verified product texture',
  UNCLASSIFIED: 'visible product identity only',
};
const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();

export function compilerInputDigest(input: Omit<CompilerInput, 'inputDigest'>) {
  return designDigest(input);
}

function buildPromptBlocks(options: {
  asset: CompilerInput['plan']['assets'][number];
  plan: CompilerInput['plan'];
  context: CompilerInput['context'];
  bindings: readonly Binding[];
  includeProps: boolean;
}): string {
  const { asset, plan, context, bindings, includeProps } = options;
  const { theme } = plan;
  const facts = context.profile.facts;
  const visual = context.visualFacts.filter(fact => [
    'container', 'label', 'packaging', 'cap', 'materials', 'colors',
  ].includes(fact.field) && (fact.field !== 'packaging' || asset.effectiveRole === 'packaging'));
  const objects = asset.requiredObjects.map(object => `${object.count} × ${clean(object.name)}`).join(', ');
  const preservationLine = bindings.length === 1
    ? `Product: ${clean(facts.brand)} ${clean(facts.name)}. Use image 1 as the primary identity reference; preserve visible container shape, colors, existing label and branding without inventing unseen sides.`
    : `Product: ${clean(facts.brand)} ${clean(facts.name)}. Preserve the original shape, colors, existing label and branding.`;
  return [
    `Shot (${asset.effectiveRole}): ${clean(asset.scene)} Framing: ${clean(asset.framing)}. Lighting: ${clean(asset.lighting)}. Objects: ${objects}.`
      + (includeProps && asset.props.length ? ` Props: ${asset.props.map(clean).join(', ')}.` : ''),
    `Art direction (${theme.themeId}): ${clean(plan.concept)} Mood: ${clean(theme.mood)}. Palette: ${theme.palette.join(', ')}.`
      + ` Materials: ${theme.materials.map(clean).join(', ')}. ${clean(theme.lighting)}. ${clean(theme.composition)}.`,
    preservationLine
      + (visual.length ? ` Confirmed appearance: ${visual.map(fact => `${fact.field}: ${clean(fact.value)}`).join('; ')}.` : ''),
    `References: ${bindings.map(binding => `image ${binding.slot} for ${label[binding.role]}`).join('; ')}.`,
    'Create one clean product photograph. Preserve requested object counts. Add no slogans, claims, captions, watermarks or invented retail packaging.',
  ].join('\n');
}

/** The optional counter must come from the selected tokenizer. Byte count is the conservative local budget. */
export function compileImagePrompt(raw: unknown, countTokens?: (text: string) => number): ImageSpec {
  const input = validateDesign<CompilerInput>('CompilerInput', raw);
  const { inputDigest, ...payload } = input;
  if (compilerInputDigest(payload) !== inputDigest) throw new GenerationError('DESIGN_INPUT_DIGEST_MISMATCH');
  const { context, plan, bindings, limits, inference, modelProfileId, modelDigest, workflowDigest } = input;
  const asset = plan.assets.find(item => item.slotId === input.slotId);
  if (!asset || plan.generationId !== context.generationId || plan.theme.themeId !== context.settings.themeId
    || plan.assets.length !== context.settings.requestedRoles.length
    || new Set(plan.assets.map(item => item.slotId)).size !== plan.assets.length
    || plan.assets.some((item, index) => item.requestedRole !== context.settings.requestedRoles[index])) {
    throw new GenerationError('DESIGN_PLAN_MISMATCH');
  }
  for (const slot of plan.assets) checkRolePair(slot);
  const requiredRoles = new Set(asset.requiredReferences);
  if (asset.effectiveRole === 'packaging') requiredRoles.add('PACKAGING');
  if (asset.effectiveRole === 'texture') requiredRoles.add('TEXTURE');
  if (bindings.some((binding, index) => binding.slot !== index + 1)
    || new Set(bindings.map(binding => binding.sha256)).size !== bindings.length
    || new Set(bindings.map(binding => binding.mediaId)).size !== bindings.length
    || new Set(bindings.map(binding => binding.derivativeAssetId)).size !== bindings.length
    || [...requiredRoles].some(role => !bindings.some(binding => binding.role === role))
    || (asset.effectiveRole === 'alternate-hero' && bindings.some(binding => binding.role === 'PACKAGING'))) {
    throw new GenerationError('DESIGN_REFERENCE_BINDINGS_INVALID');
  }
  const fits = (text: string) => {
    const bytes = Buffer.byteLength(text);
    const tokens = countTokens?.(text) ?? bytes;
    return bytes <= limits.maxPromptBytes && Number.isSafeInteger(tokens) && tokens > 0 && tokens <= limits.maxPromptTokens;
  };
  const preferred = buildPromptBlocks({ asset, plan, context, bindings, includeProps: true });
  const text = fits(preferred) ? preferred : buildPromptBlocks({ asset, plan, context, bindings, includeProps: false });
  if (!fits(text)) throw new GenerationError('DESIGN_PROMPT_LIMIT');
  const spec: Omit<ImageSpec, 'specDigest'> = {
    generationId: plan.generationId, slotId: asset.slotId, requestedRole: asset.requestedRole,
    effectiveRole: asset.effectiveRole, modelProfileId, modelDigest, workflowDigest,
    inference, bindings,
    prompt: { text, compilerVersion: 'design-image-compiler.v1', templateVersion: 'design-image-blocks.v1',
      constraintsVersion: limits.constraintsVersion, inputDigest, textDigest: sha256(text) },
  };
  return freeze(validateDesign<ImageSpec>('ImageGenerationSpec', structuredClone({ ...spec, specDigest: designDigest(spec) })));
}
