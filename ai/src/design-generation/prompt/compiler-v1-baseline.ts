import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import { sha256 } from '../../local-foundation/context';
import { designDigest, validateDesign, type Binding, type CompilerInput, type ImageSpec } from '../contract';
import { checkRolePair } from '../references';

const V1_LABEL: Record<Binding['role'], string> = {
  FRONT: 'front packaging and label',
  ALTERNATE: 'product shape and materials',
  PACKAGING: 'verified retail carton',
  HUMAN_SCALE: 'relative product scale',
  APPLICATOR: 'applicator appearance',
  TEXTURE: 'verified product texture',
  UNCLASSIFIED: 'visible product identity only',
};

const cleanV1 = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim();

function buildV1PromptBlocks(options: {
  asset: CompilerInput['plan']['assets'][number];
  plan: CompilerInput['plan'];
  context: CompilerInput['context'];
  bindings: readonly Binding[];
  includeProps: boolean;
}): string {
  const { asset, plan, context, bindings, includeProps } = options;
  const { theme } = plan;
  const facts = context.profile.facts;
  const visual = context.visualFacts.filter(
    fact =>
      ['container', 'label', 'packaging', 'cap', 'materials', 'colors'].includes(fact.field)
      && (fact.field !== 'packaging' || asset.effectiveRole === 'packaging'),
  );
  const objects = asset.requiredObjects.map(object => `${object.count} × ${cleanV1(object.name)}`).join(', ');
  const preservationLine = bindings.length === 1
    ? `Product: ${cleanV1(facts.brand)} ${cleanV1(facts.name)}. Use image 1 as the primary identity reference; preserve visible container shape, colors, existing label and branding without inventing unseen sides.`
    : `Product: ${cleanV1(facts.brand)} ${cleanV1(facts.name)}. Preserve the original shape, colors, existing label and branding.`;
  return [
    `Shot (${asset.effectiveRole}): ${cleanV1(asset.scene)} Framing: ${cleanV1(asset.framing)}. Lighting: ${cleanV1(asset.lighting)}. Objects: ${objects}.`
      + (includeProps && asset.props.length ? ` Props: ${asset.props.map(cleanV1).join(', ')}.` : ''),
    `Art direction (${theme.themeId}): ${cleanV1(plan.concept)} Mood: ${cleanV1(theme.mood)}. Palette: ${theme.palette.join(', ')} (apply to environment and lighting only; keep confirmed product colors unchanged).`
      + ` Materials: ${theme.materials.map(cleanV1).join(', ')}. ${cleanV1(theme.lighting)}. ${cleanV1(theme.composition)}.`,
    preservationLine
      + (visual.length ? ` Confirmed appearance: ${visual.map(fact => `${fact.field}: ${cleanV1(fact.value)}`).join('; ')}.` : ''),
    `References: ${bindings.map(binding => `image ${binding.slot} for ${V1_LABEL[binding.role]}`).join('; ')}.`,
    'Create one clean product photograph. Preserve requested object counts. Add no slogans, claims, captions, watermarks or invented retail packaging.',
  ].join('\n');
}

/**
 * Frozen pre-P04 Compiler v1 implementation preserved strictly for deterministic
 * Condition A vs Condition B offline compiler-only benchmarking and P05 handoff.
 */
export function compileImagePromptV1(raw: unknown, countTokens?: (text: string) => number): ImageSpec {
  const input = validateDesign<CompilerInput>('CompilerInput', raw);
  const { inputDigest, ...payload } = input;
  if (designDigest(payload) !== inputDigest) throw new GenerationError('DESIGN_INPUT_DIGEST_MISMATCH');
  const { context, plan, bindings, limits, inference, modelProfileId, modelDigest, workflowDigest } = input;
  const asset = plan.assets.find(item => item.slotId === input.slotId);
  if (
    !asset
    || plan.generationId !== context.generationId
    || plan.theme.themeId !== context.settings.themeId
    || plan.assets.length !== context.settings.requestedRoles.length
    || new Set(plan.assets.map(item => item.slotId)).size !== plan.assets.length
    || plan.assets.some((item, index) => item.requestedRole !== context.settings.requestedRoles[index])
  ) {
    throw new GenerationError('DESIGN_PLAN_MISMATCH');
  }
  for (const slot of plan.assets) checkRolePair(slot);
  const requiredRoles = new Set(asset.requiredReferences);
  if (asset.effectiveRole === 'packaging') requiredRoles.add('PACKAGING');
  if (asset.effectiveRole === 'texture') requiredRoles.add('TEXTURE');
  if (
    bindings.some((binding, index) => binding.slot !== index + 1)
    || new Set(bindings.map(binding => binding.sha256)).size !== bindings.length
    || new Set(bindings.map(binding => binding.mediaId)).size !== bindings.length
    || new Set(bindings.map(binding => binding.derivativeAssetId)).size !== bindings.length
    || [...requiredRoles].some(role => !bindings.some(binding => binding.role === role))
    || (asset.effectiveRole === 'alternate-hero' && bindings.some(binding => binding.role === 'PACKAGING'))
  ) {
    throw new GenerationError('DESIGN_REFERENCE_BINDINGS_INVALID');
  }
  const fits = (text: string) => {
    const bytes = Buffer.byteLength(text, 'utf8');
    const tokens = countTokens?.(text) ?? bytes;
    return bytes <= limits.maxPromptBytes && Number.isSafeInteger(tokens) && tokens > 0 && tokens <= limits.maxPromptTokens;
  };
  const preferred = buildV1PromptBlocks({ asset, plan, context, bindings, includeProps: true });
  const text = fits(preferred) ? preferred : buildV1PromptBlocks({ asset, plan, context, bindings, includeProps: false });
  if (!fits(text)) throw new GenerationError('DESIGN_PROMPT_LIMIT');
  const spec: Omit<ImageSpec, 'specDigest'> = {
    generationId: plan.generationId,
    slotId: asset.slotId,
    requestedRole: asset.requestedRole,
    effectiveRole: asset.effectiveRole,
    modelProfileId,
    modelDigest,
    workflowDigest,
    inference,
    bindings,
    prompt: {
      text,
      compilerVersion: 'design-image-compiler.v1',
      templateVersion: 'design-image-blocks.v1',
      constraintsVersion: limits.constraintsVersion,
      inputDigest,
      textDigest: sha256(text),
    },
  };
  return freeze(validateDesign<ImageSpec>('ImageGenerationSpec', structuredClone({ ...spec, specDigest: designDigest(spec) })));
}
