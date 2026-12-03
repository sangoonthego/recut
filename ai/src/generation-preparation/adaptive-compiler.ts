import { isDeepStrictEqual } from 'node:util';
import { assertVisualSafety, normalizeAdaptiveContext, type AdaptiveContext, type CompilationOptions } from './adaptive-context';
import { digest, freeze, GenerationError, generationSpecSchema, parse, promptDraftSchema, providerDescriptorSchema,
  type GenerationProviderDescriptor, type GenerationSpec } from './generation-spec';

export interface GenerationPromptProvider {
  readonly descriptor: GenerationProviderDescriptor;
  compile(context: AdaptiveContext): Promise<unknown>;
}
function conflictingMotion(instruction: string, generated: string): boolean {
  const kinds = [
    /\b(?:static|locked.off|stationary)\b|cố định|góc tĩnh|máy tĩnh/i,
    /\b(?:dolly|push.in|pull.out)\b|đẩy máy|tiến máy|lùi máy/i,
    /\borbit\b|xoay\s*\d*°?|vòng quanh/i,
    /\bpan(?:ning)?\b|lia\s*(?:máy|ngang)|quét ngang/i,
    /\btilt(?:ing)?\b|nghiêng máy/i,
    /\bzoom\b|phóng to|thu nhỏ/i,
    /\btrack(?:ing)?\b|đi theo|theo sát/i,
    /\bhandheld\b|cầm tay/i,
  ];
  const approved = kinds.map((re, i) => re.test(instruction) ? i : -1).filter(i => i !== -1);
  if (approved.length && kinds.some((re, i) => re.test(generated) && !approved.includes(i))) return true;
  return [['left', 'right'], ['up', 'down'], ['push.in', 'pull.out']].some(([a, b]) =>
    new RegExp(`\\b${a}\\b`, 'i').test(instruction) && new RegExp(`\\b${b}\\b`, 'i').test(generated)
    && !new RegExp(`\\b${b}\\b`, 'i').test(instruction)
    || new RegExp(`\\b${b}\\b`, 'i').test(instruction) && new RegExp(`\\b${a}\\b`, 'i').test(generated)
    && !new RegExp(`\\b${a}\\b`, 'i').test(instruction));
}

function acceptDraft(context: AdaptiveContext, raw: unknown) {
  const draft = parse(promptDraftSchema, raw, 'GEN_DRAFT_INVALID');
  const scenes = context.source.approvedScript.content.scenes;
  if (draft.shots.length !== scenes.length || draft.shots.some((s, i) => s.sceneId !== scenes[i].id))
    throw new GenerationError('GEN_STORYBOARD_CHANGED');
  draft.shots.forEach((shot, i) => {
    const visual = [shot.visualPrompt, shot.cameraMotion, shot.subjectMotion, shot.pacing].join(' ');
    assertVisualSafety(visual, context.source, context.anatomy.kind);
    // Subject stillness is independent of camera movement (e.g. a stationary bottle filmed handheld).
    const subjectStillness = /\b(?:(?:static|stationary)\s+(?:product|bottle|tube|subject)|(?:product|bottle|tube|subject)\s+(?:is|remains|stays)\s+(?:static|stationary))\b/gi;
    const cameraClauses = [shot.subjectMotion, shot.pacing].flatMap(value => value.split(/[.!?;]/)
      .filter(clause => /\bcamera\b|\b(?:dolly|pan(?:ning)?|tilt(?:ing)?|zoom|orbit|tracking|push.in|pull.out)\b/i.test(clause)));
    const cameraText = [shot.cameraMotion, shot.visualPrompt, ...cameraClauses].map(value => value.replace(subjectStillness, '')).join(' ');
    if (conflictingMotion(context.shots[i].camera.instruction, cameraText)) throw new GenerationError('GEN_CAMERA_CONFLICT');
    if (shot.negativePrompt && shot.negativePrompt.split(/[,;\n]/).some(part =>
      !['blur', 'artifacts', 'flicker', 'distortion', 'watermark', 'text'].includes(part.trim().toLowerCase())))
      throw new GenerationError('GEN_NEGATIVE_UNSUPPORTED');
    const scene = scenes[i], approved = [scene.visualDirection, scene.productDirection.action, context.shots[i].camera.instruction, context.source.setup.tone,
      context.source.setup.notes ?? '', ...context.source.setup.creativeConstraints ?? [],
      ...Object.values(context.source.selectedAngle.candidate).filter(v => typeof v === 'string')].join(' ');
    if (!scene.productDirection.visible && /\b(product|bottle|tube|dropper|packaging|brand)\b/i.test(visual
      .replace(/\b(?:no|without)(?: the)? product(?: visible)?\b/gi, '')))
      throw new GenerationError('GEN_VISIBILITY_CONFLICT');
    const styleAliases: ReadonlyArray<[string, RegExp]> = [
      ['slow motion', /\bslow motion\b|quay chậm|chuyển động chậm/i],
      ['splash', /\bsplash\b|bắn nước|tóe nước/i],
      ['lens flare', /\blens flare\b|lóe sáng ống kính/i],
      ['luxury', /\bluxury\b|cao cấp|sang trọng/i],
      ['product rotation', /\bproduct rotation\b|xoay\s+(?:chai|sản phẩm)/i],
      ['handheld', /\bhandheld\b|cầm tay/i],
      ['studio', /\bstudio\b|phòng chụp/i],
    ];
    for (const [injected, allowedPattern] of styleAliases)
      if (visual.toLowerCase().includes(injected) && !allowedPattern.test(approved)) throw new GenerationError('GEN_STYLE_INJECTION');
  });
  return draft;
}

/** Revalidates both wire shape and authoritative source bindings; hashes alone are not safety proof. */
export function validateGenerationSpec(raw: unknown, context: AdaptiveContext): GenerationSpec {
  const spec = parse(generationSpecSchema, raw, 'GEN_SPEC_INVALID');
  const c = normalizeAdaptiveContext(context.source, context.options);
  const source = c.source, script = source.approvedScript;
  const expectedContext = { projectId: source.projectId, productId: source.productId, scriptId: script.id,
    scriptVersion: script.version, scriptRevision: script.revision, contextDigest: script.context.contextDigest, inputDigest: c.inputDigest };
  if (!isDeepStrictEqual(spec.context, expectedContext) || spec.provenance.compilerInputDigest !== c.inputDigest
    || spec.provenance.configurationFingerprint !== digest(c.options) || spec.targetCapabilityId !== c.options.targetCapabilityId
    || !isDeepStrictEqual(spec.output, { durationSeconds: source.setup.durationSeconds, aspectRatio: source.setup.aspectRatio,
      language: source.setup.language, promptLanguage: 'en', audioHandling: 'later-composition' })
    || !isDeepStrictEqual(spec.limitations, c.limitations)) throw new GenerationError('GEN_SPEC_SOURCE_MISMATCH');
  acceptDraft(c, { shots: spec.shots.map(s => ({ sceneId: s.sceneId, visualPrompt: s.visualPrompt,
    cameraMotion: s.cameraMotion, subjectMotion: s.subjectMotion, pacing: s.pacing, negativePrompt: s.negativePrompt })) });
  spec.shots.forEach((shot, i) => {
    const scene = script.content.scenes[i];
    const expected = { sceneId: scene.id, order: scene.order, role: scene.functionalRole,
      startSeconds: scene.startSeconds, endSeconds: scene.endSeconds, targetDurationSeconds: scene.endSeconds - scene.startSeconds,
      approvedVisualDirection: scene.visualDirection, productVisible: scene.productDirection.visible,
      approvedProductAction: scene.productDirection.action, camera: c.shots[i].camera, referenceAssetIds: c.shots[i].referenceAssetIds,
      voiceOver: scene.voiceOver, onScreenText: scene.onScreenText,
      lockedAttributes: ['product-identity', 'brand', 'approved-creative-direction', 'storyboard-order', 'timeline', 'approved-copy'], allowedChanges: [] };
    const actual = Object.fromEntries(Object.entries(shot).filter(([key]) =>
      !['visualPrompt', 'cameraMotion', 'subjectMotion', 'pacing', 'negativePrompt'].includes(key)));
    if (!isDeepStrictEqual(actual, expected)) throw new GenerationError('GEN_SPEC_SOURCE_MISMATCH');
  });
  return freeze(spec);
}

/** Revalidate a captured provider draft with its preserved descriptor; never invent a second provider call. */
export function validateAdaptiveGenerationDraft(raw: unknown, options: CompilationOptions, providerDescriptor: GenerationProviderDescriptor,
  rawDraft: unknown, createdAt = new Date().toISOString()): GenerationSpec {
  const context = normalizeAdaptiveContext(raw, options);
  const descriptor = parse(providerDescriptorSchema, structuredClone(providerDescriptor), 'GEN_PROVIDER_INVALID');
  const draft = acceptDraft(context, rawDraft);
  const source = context.source, script = source.approvedScript;
  return validateGenerationSpec({ format: 'recut-generation-spec-v1', compilerVersion: 'adaptive-v1', mode: 'control',
    targetCapabilityId: context.options.targetCapabilityId,
    context: { projectId: source.projectId, productId: source.productId, scriptId: script.id, scriptVersion: script.version,
      scriptRevision: script.revision, contextDigest: script.context.contextDigest, inputDigest: context.inputDigest },
    output: { durationSeconds: source.setup.durationSeconds, aspectRatio: source.setup.aspectRatio, language: source.setup.language,
      promptLanguage: 'en', audioHandling: 'later-composition' },
    shots: script.content.scenes.map((scene, i) => ({ ...draft.shots[i], order: scene.order, role: scene.functionalRole,
      startSeconds: scene.startSeconds, endSeconds: scene.endSeconds, targetDurationSeconds: scene.endSeconds - scene.startSeconds,
      approvedVisualDirection: scene.visualDirection, productVisible: scene.productDirection.visible,
      approvedProductAction: scene.productDirection.action, camera: context.shots[i].camera, referenceAssetIds: context.shots[i].referenceAssetIds,
      voiceOver: scene.voiceOver, onScreenText: scene.onScreenText,
      lockedAttributes: ['product-identity', 'brand', 'approved-creative-direction', 'storyboard-order', 'timeline', 'approved-copy'], allowedChanges: [] })),
    provenance: { ...descriptor, createdAt, compilerInputDigest: context.inputDigest, configurationFingerprint: digest(context.options), providerCalls: 1 },
    limitations: context.limitations, reviewRequired: true, executionReady: false }, context);
}

export async function compileAdaptiveGeneration(raw: unknown, options: CompilationOptions, provider: GenerationPromptProvider,
  now: () => Date = () => new Date()): Promise<GenerationSpec> {
  const context = normalizeAdaptiveContext(raw, options);
  const descriptor = parse(providerDescriptorSchema, structuredClone(provider.descriptor), 'GEN_PROVIDER_INVALID');
  const createdAt = now().toISOString();
  return validateAdaptiveGenerationDraft(context.source, context.options, descriptor, await provider.compile(context), createdAt);
}
