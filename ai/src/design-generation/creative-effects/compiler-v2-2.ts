import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import { sha256 } from '../../local-foundation/context';
import {
  compileImagePromptWithTrace,
  type CompiledImagePromptResult,
  type CompilerEnrichmentOptions,
  type ExpectedMandatoryRequirement,
  type PromptCompilationContext,
  type PromptCompilationTrace,
  type PromptInstruction,
} from '../compiler';
import { designDigest, validateDesign, type ImageSpec } from '../contract';
import {
  resolvePromptCompilationContext,
  sanitizeMandatoryText,
  sanitizePromptText,
  sanitizePromptTextWithStats,
} from '../prompt/compilation-context';
import { resolveConflictsAndDeduplicate } from '../prompt/conflict-resolution';
import { enforcePromptByteBudget, utf8ByteLength } from '../prompt/prompt-budget';
import { buildPromptInstructions } from '../prompt/prompt-instructions';
import { buildPromptCompilationTrace, renderPromptInstructions } from '../prompt/prompt-renderer';
import {
  deriveExpectedMandatoryRequirements,
  verifyMandatorySemanticInvariants,
} from '../prompt/semantic-invariants';
import {
  detectMalformedMaterialInPrompt,
  validateAndNormalizeMaterialDescription,
  type MaterialSemanticTrace,
} from './material-semantics';
import {
  resolveCreativeMechanism,
  type MechanismResolutionTrace,
} from './mechanism-resolution';
import type {
  ArtDirectionValidationResult,
  ArtisticIntensity,
  AssetArtDirectionPlan,
  EffectMode,
  VisualTreatment,
} from './types';

export const COMPILER_V2_2_PREVIOUS_VERSION = 'design-image-compiler.v2.2-effects-experimental';
export const COMPILER_V2_2_1_EFFECTS_VERSION = 'design-image-compiler.v2.2.1-effects-experimental';
export const COMPILER_V2_2_EFFECTS_VERSION = COMPILER_V2_2_1_EFFECTS_VERSION;
export const COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION = 'design-image-creative-effects.v2.2.1';
export const COMPILER_V2_2_EFFECTS_REVISION = 'cel-01-closure.v1';

export const COMPILER_V2_2_EFFECTS_FINGERPRINT = designDigest({
  compilerVersion: COMPILER_V2_2_1_EFFECTS_VERSION,
  templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
  revision: COMPILER_V2_2_EFFECTS_REVISION,
  policies: {
    baseCompilerCompatibility: 'v2.1-invariants-preserved',
    visualTreatmentSeparation: 'six-dimension-independent.v1',
    noEffectsCleanliness: 'zero-cinematic-injection-on-none.v1',
    unifiedMechanismResolution: 'preserve-complement-replace-reject.v1',
    materialSemanticConsistency: 'structured-normalization-and-post-render-guard.v1',
    redundancyPruning: 'no-duplicate-lighting-or-material-triplication.v1',
    productProtection: 'mandatory-unobstructed-label-and-geometry.v1',
    primaryEffectMandatoryInvariant: 'survives-valid-compression-fails-on-overflow.v1',
  },
});

export interface CreativeEffectsCompilationTrace {
  readonly active: boolean;
  readonly compilerVersion: string;
  readonly previousExperimentalVersion: string;
  readonly templateVersion: string;
  readonly compilerRevision: string;
  readonly compilerImplementationFingerprint: string;
  readonly visualTreatment: VisualTreatment;
  readonly artisticIntensity: ArtisticIntensity;
  readonly effectMode: EffectMode;
  readonly visualMetaphor: string | null;
  readonly mechanismResolution: MechanismResolutionTrace | null;
  readonly materialTraces: readonly MaterialSemanticTrace[];
  readonly includedEffects: readonly string[];
  readonly rejectedEffects: readonly string[];
  readonly repairedEffects: readonly string[];
  readonly removedRedundantInstructions: readonly string[];
  readonly compressedInstructions: readonly string[];
  readonly removedOptionalInstructions: readonly string[];
  readonly mandatorySemanticRequirements: readonly string[];
  readonly finalPromptBytes: number;
  readonly applicableByteLimit: number;
  readonly remainingBudgetBytes: number;
}

export interface CompiledEffectsImagePromptResult extends CompiledImagePromptResult {
  readonly effectsTrace: CreativeEffectsCompilationTrace;
}

export interface CompileV22EffectsEnrichment extends CompilerEnrichmentOptions {
  readonly artDirection?: AssetArtDirectionPlan;
  readonly artDirectionValidation?: ArtDirectionValidationResult;
  readonly effectsEnabled?: boolean;
}

function sanitizeOptionalField(
  ctx: PromptCompilationContext,
  value: string,
  fieldName: string,
): string {
  const { text, strippedCount } = sanitizePromptTextWithStats(value);
  ctx.sanitizationTracker.record(fieldName, false, strippedCount);
  return text;
}

function normalizeAndCleanInstruction(options: {
  readonly inst: PromptInstruction;
  readonly mechanismResolution: MechanismResolutionTrace;
  readonly materialTraces: MaterialSemanticTrace[];
  readonly evidenceConstraints: readonly string[];
}): PromptInstruction {
  const { inst, mechanismResolution, materialTraces, evidenceConstraints } = options;
  if (inst.instructionId !== 'dir_scene' && inst.instructionId !== 'dir_framing' && inst.instructionId !== 'dir_lighting') {
    return inst;
  }

  let content = inst.content;
  if (mechanismResolution.outcome === 'REPLACE') {
    for (const stale of mechanismResolution.staleLegacyTokensToClean) {
      if (stale === 'refractive light') {
        content = content.replace(/\bagainst\s+refractive\s+light\b/gi, 'against sculpted directional studio light');
      } else if (stale === 'prismatic edge caustics') {
        content = content.replace(/\bsubtle\s+prismatic\s+edge\s+caustics\b/gi, 'refined directional shadow accents');
      } else if (stale === 'abstract decorative materials') {
        content = content.replace(/\bcontrasted\s+against\s+abstract\s+decorative\s+materials\b/gi, 'staged cleanly as the focal hero');
      }
    }
  }

  const matTrace = validateAndNormalizeMaterialDescription({
    description: content,
    preservedEvidenceConstraints: evidenceConstraints,
  });
  if (!matTrace.valid) {
    throw new GenerationError(
      'DESIGN_MATERIAL_SEMANTIC_VIOLATION',
      false,
      matTrace.compatibilityFindings.map(f => f.code),
    );
  }
  if (matTrace.correctionReason !== null || matTrace.compatibilityFindings.length > 0) {
    materialTraces.push(matTrace);
  }
  if (matTrace.correctedDescription === inst.content) {
    return inst;
  }
  return freeze({
    ...inst,
    content: matTrace.correctedDescription,
  });
}

function buildEffectsPromptInstructions(options: {
  readonly ctx: PromptCompilationContext;
  readonly artDirection: AssetArtDirectionPlan;
  readonly existingLightingContent: string;
  readonly materialTraces: MaterialSemanticTrace[];
  readonly removedRedundantInstructions: string[];
}): {
  readonly instructions: readonly PromptInstruction[];
  readonly expectedMandatory: readonly ExpectedMandatoryRequirement[];
} {
  const { ctx, artDirection, existingLightingContent, materialTraces, removedRedundantInstructions } = options;
  const { effectsPlan } = artDirection;
  if (artDirection.effectMode === 'NONE' || !effectsPlan.primaryEffect) {
    return { instructions: [], expectedMandatory: [] };
  }

  const primary = effectsPlan.primaryEffect;
  const boundIds = ctx.bindings.map(b => b.mediaId);
  const labelClean = sanitizeMandatoryText(primary.label, 'effectsPlan.primaryEffect.label', ctx.sanitizationTracker);
  const interactionRaw = effectsPlan.spatialInteraction?.interactionDescription ?? primary.visualMechanism;
  const interactionMat = validateAndNormalizeMaterialDescription({
    description: interactionRaw,
    preservedEvidenceConstraints: effectsPlan.provenance.evidenceBasis,
  });
  const materialMat = validateAndNormalizeMaterialDescription({
    description: primary.materialCharacteristics,
    preservedEvidenceConstraints: effectsPlan.provenance.evidenceBasis,
  });
  if (!interactionMat.valid || !materialMat.valid) {
    throw new GenerationError('DESIGN_MATERIAL_SEMANTIC_VIOLATION', false, [
      ...interactionMat.compatibilityFindings.map(f => f.code),
      ...materialMat.compatibilityFindings.map(f => f.code),
    ]);
  }
  materialTraces.push(materialMat);
  if (interactionMat.correctionReason !== null) materialTraces.push(interactionMat);

  const interactionClean = sanitizeMandatoryText(
    interactionMat.correctedDescription,
    'effectsPlan.spatialInteraction.interactionDescription',
    ctx.sanitizationTracker,
  );
  const materialClean = sanitizeOptionalField(
    ctx,
    materialMat.correctedDescription,
    'effectsPlan.primaryEffect.materialCharacteristics',
  );
  const protectionClean = sanitizeMandatoryText(
    effectsPlan.productProtection.explicitProtectionStatement,
    'effectsPlan.productProtection.explicitProtectionStatement',
    ctx.sanitizationTracker,
  );

  // Avoid repeating materialCharacteristics if interactionClean already incorporates the core phrase
  const normInt = interactionClean.toLowerCase();
  const normMat = materialClean.toLowerCase();
  const primaryCoreClause = interactionClean.split(',')[0].trim();
  const primaryContent = materialClean && !normInt.includes(normMat)
    ? `Creative effect (${labelClean}): ${interactionClean}; crafted from ${materialClean}.`
    : `Creative effect (${labelClean}): ${interactionClean}.`;
  const primaryCompact = `Creative effect (${labelClean}): ${primaryCoreClause}.`;

  const list: PromptInstruction[] = [
    freeze({
      instructionId: 'eff_primary_mechanism',
      semanticKey: 'direction.creative_effect_primary',
      category: 'ASSET_CREATIVE_DIRECTION',
      content: primaryContent,
      compactContent: primaryCompact,
      priority: 91,
      required: true,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'effectsPlan.primaryEffect',
      evidenceReferences: boundIds,
      conflictGroup: 'creative_effect_primary',
      mechanismClassification: 'CORE_VISUAL_MECHANISM',
    }),
    freeze({
      instructionId: 'eff_product_protection',
      semanticKey: 'preservation.effect_product_protection',
      category: 'PRESERVATION_CONSTRAINT',
      content: `Product protection: ${protectionClean}`,
      compactContent: `Product protection: ${protectionClean}`,
      priority: 98,
      required: true,
      source: 'PRESERVATION_POLICY',
      sourceField: 'effectsPlan.productProtection',
      evidenceReferences: boundIds,
      conflictGroup: 'effect_product_protection',
    }),
  ];

  // Prune redundant eff_cinematic_lighting when dir_lighting already includes the effect lighting interaction
  if (effectsPlan.cinematicLighting) {
    const lightInt = sanitizeOptionalField(
      ctx,
      effectsPlan.cinematicLighting.effectLightingInteraction,
      'effectsPlan.cinematicLighting.effectLightingInteraction',
    );
    const neutralKey = sanitizeOptionalField(
      ctx,
      effectsPlan.cinematicLighting.productKeyNeutrality,
      'effectsPlan.cinematicLighting.productKeyNeutrality',
    );
    const alreadyInBaseLighting =
      lightInt.length > 16
      && existingLightingContent.toLowerCase().includes(lightInt.toLowerCase().slice(0, Math.min(40, lightInt.length)));

    if (alreadyInBaseLighting) {
      removedRedundantInstructions.push('eff_cinematic_lighting:duplicate_of_dir_lighting');
    } else if (lightInt) {
      list.push(freeze({
        instructionId: 'eff_cinematic_lighting',
        semanticKey: 'direction.creative_effect_lighting',
        category: 'ASSET_CREATIVE_DIRECTION',
        content: `Effect lighting: ${lightInt}. ${neutralKey}`.trim(),
        priority: 76,
        required: false,
        source: 'CREATIVE_CONCEPT',
        sourceField: 'effectsPlan.cinematicLighting',
        evidenceReferences: [],
        conflictGroup: 'creative_effect_lighting',
        mechanismClassification: 'OPTIONAL_VISUAL_EFFECT',
      }));
    }
  }

  if (effectsPlan.depthComposition) {
    const fg = sanitizeOptionalField(ctx, effectsPlan.depthComposition.foreground, 'effectsPlan.depthComposition.foreground');
    const mg = sanitizeOptionalField(ctx, effectsPlan.depthComposition.midgroundProductPlane, 'effectsPlan.depthComposition.midgroundProductPlane');
    const bg = sanitizeOptionalField(ctx, effectsPlan.depthComposition.background, 'effectsPlan.depthComposition.background');
    if (fg || mg || bg) {
      list.push(freeze({
        instructionId: 'eff_depth_composition',
        semanticKey: 'direction.creative_effect_depth',
        category: 'ASSET_CREATIVE_DIRECTION',
        content: `Depth planes: Foreground - ${fg}; Midground - ${mg}; Background - ${bg}.`,
        priority: 64,
        required: false,
        source: 'CREATIVE_CONCEPT',
        sourceField: 'effectsPlan.depthComposition',
        evidenceReferences: [],
        conflictGroup: 'creative_effect_depth',
        mechanismClassification: 'OPTIONAL_VISUAL_EFFECT',
      }));
    }
  }

  effectsPlan.supportingEffects.forEach((sup, idx) => {
    const supLabel = sanitizeOptionalField(ctx, sup.label, `effectsPlan.supportingEffects[${idx}].label`);
    const supMech = sanitizeOptionalField(ctx, sup.visualMechanism, `effectsPlan.supportingEffects[${idx}].visualMechanism`);
    if (supLabel && supMech) {
      list.push(freeze({
        instructionId: `eff_supporting_${idx}`,
        semanticKey: `optional.creative_effect_supporting.${sup.effectId}`,
        category: 'OPTIONAL_CREATIVE_DETAIL',
        content: `Supporting accent (${supLabel}): ${supMech}.`,
        priority: 45 - idx,
        required: false,
        source: 'CREATIVE_CONCEPT',
        sourceField: `effectsPlan.supportingEffects[${idx}]`,
        evidenceReferences: [],
        conflictGroup: 'optional_supporting_effect',
        mechanismClassification: 'OPTIONAL_VISUAL_EFFECT',
      }));
    }
  });

  const expectedMandatory: ExpectedMandatoryRequirement[] = [
    freeze({
      requirementId: 'req.direction.creative_effect_primary',
      semanticKey: 'direction.creative_effect_primary',
      upstreamSource: 'effectsPlan.primaryEffect',
      requiredMeaning: `Preserve resolved dominant creative mechanism (${labelClean}).`,
      requiredAnchors: [labelClean, sanitizePromptText(primaryCoreClause)],
    }),
    freeze({
      requirementId: 'req.preservation.effect_product_protection',
      semanticKey: 'preservation.effect_product_protection',
      upstreamSource: 'effectsPlan.productProtection',
      requiredMeaning: `Preserve unobstructed product protection: ${protectionClean}`,
      requiredAnchors: [protectionClean],
    }),
  ];

  return { instructions: freeze(list), expectedMandatory: freeze(expectedMandatory) };
}

/**
 * Explicitly versioned experimental Prompt Compiler v2.2.1 (CEL-01-CLOSURE) with:
 * - Unified creative mechanism resolution (PRESERVE / COMPLEMENT / REPLACE / REJECT)
 * - Structured material semantic compatibility normalization & post-render guard
 * - Redundancy pruning for clean UTF-8 prompt headroom within maxPromptBytes=2800
 * - Zero mutations to frozen Compiler v1 / v2.1 source files or behavior when disabled.
 */
export function compileImagePromptV22WithEffects(
  raw: unknown,
  countTokens?: (text: string) => number,
  enrichment: CompileV22EffectsEnrichment = {},
): CompiledEffectsImagePromptResult {
  if (enrichment.effectsEnabled !== true || !enrichment.artDirection) {
    const base = compileImagePromptWithTrace(raw, countTokens, enrichment);
    const bytes = utf8ByteLength(base.spec.prompt.text);
    const limit = base.trace.budgetDecisions.applicableByteLimit;
    return freeze({
      ...base,
      effectsTrace: {
        active: false,
        compilerVersion: base.trace.compilerVersion,
        previousExperimentalVersion: COMPILER_V2_2_PREVIOUS_VERSION,
        templateVersion: base.trace.templateVersion,
        compilerRevision: base.trace.compilerRevision,
        compilerImplementationFingerprint: base.trace.compilerImplementationFingerprint,
        visualTreatment: enrichment.artDirection?.visualTreatment ?? 'CREATIVE_EDITORIAL',
        artisticIntensity: enrichment.artDirection?.artisticIntensity ?? 'EDITORIAL',
        effectMode: 'NONE',
        visualMetaphor: null,
        mechanismResolution: null,
        materialTraces: [],
        includedEffects: [],
        rejectedEffects: [],
        repairedEffects: [],
        removedRedundantInstructions: [],
        compressedInstructions: [...base.trace.budgetDecisions.compressedInstructionIds],
        removedOptionalInstructions: [...base.trace.budgetDecisions.removedOptionalIds],
        mandatorySemanticRequirements: base.trace.mandatoryInvariants.records.map(r => r.semanticKey),
        finalPromptBytes: bytes,
        applicableByteLimit: limit,
        remainingBudgetBytes: limit - bytes,
      },
    });
  }

  const artDirection = enrichment.artDirection;
  if (enrichment.artDirectionValidation && !enrichment.artDirectionValidation.valid) {
    throw new GenerationError(
      'DESIGN_CREATIVE_EFFECTS_VALIDATION_FAILED',
      false,
      enrichment.artDirectionValidation.hardFailures.map(f => `${f.slotId ?? 'campaign'}:${f.code}`),
    );
  }

  const baseCtx = resolvePromptCompilationContext(raw, enrichment);
  const ctx: PromptCompilationContext = freeze({
    ...baseCtx,
    compilerVersion: COMPILER_V2_2_1_EFFECTS_VERSION,
    templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
    compilerRevision: COMPILER_V2_2_EFFECTS_REVISION,
    compilerImplementationFingerprint: COMPILER_V2_2_EFFECTS_FINGERPRINT,
  });

  // CL01: Unified Creative Mechanism Resolution (PRESERVE | COMPLEMENT | REPLACE | REJECT)
  const mechanismResolution = resolveCreativeMechanism({
    legacyConcept: ctx.validatedConcept,
    artDirection,
    intent: ctx.resolvedCreativeIntent,
  });

  const materialTraces: MaterialSemanticTrace[] = [];
  const removedRedundantInstructions: string[] = [];

  const effectsActive = artDirection.effectMode !== 'NONE' && artDirection.effectsPlan.primaryEffect !== null;
  const rawBaseInstructions = buildPromptInstructions(ctx);
  const filteredBaseInstructions = rawBaseInstructions
    .filter(inst => {
      if (!mechanismResolution.keepLegacyMechanismInstruction && inst.instructionId === 'dir_mechanism') {
        removedRedundantInstructions.push(`dir_mechanism:${mechanismResolution.outcome.toLowerCase()}_by_eff_primary`);
        return false;
      }
      if (effectsActive && inst.instructionId === 'theme_materials') {
        removedRedundantInstructions.push('theme_materials:superseded_by_effect_materials');
        return false;
      }
      if (effectsActive && inst.instructionId === 'opt_campaign_concept') {
        removedRedundantInstructions.push('opt_campaign_concept:redundant_theme_summary');
        return false;
      }
      return true;
    })
    .map(inst => normalizeAndCleanInstruction({
      inst,
      mechanismResolution,
      materialTraces,
      evidenceConstraints: artDirection.effectsPlan.provenance.evidenceBasis,
    }));

  const normalizedSceneInst = filteredBaseInstructions.find(i => i.instructionId === 'dir_scene');
  const normalizedFramingInst = filteredBaseInstructions.find(i => i.instructionId === 'dir_framing');
  const normalizedLightingInst = filteredBaseInstructions.find(i => i.instructionId === 'dir_lighting');

  // Derive independent expected mandatory requirements from resolved upstream semantics
  const rawBaseExpected = deriveExpectedMandatoryRequirements(ctx);
  const resolvedBaseExpected: ExpectedMandatoryRequirement[] = rawBaseExpected
    .filter(req => mechanismResolution.keepLegacyMechanismInstruction || req.semanticKey !== 'direction.core_visual_mechanism')
    .map(req => {
      if (req.semanticKey === 'direction.scene' && normalizedSceneInst) {
        return freeze({
          ...req,
          requiredAnchors: [ctx.asset.effectiveRole, normalizedSceneInst.content.replace(/^Shot \([^)]+\):\s*/i, '')],
        });
      }
      if (req.semanticKey === 'direction.framing' && normalizedFramingInst) {
        return freeze({
          ...req,
          requiredAnchors: [normalizedFramingInst.content.replace(/^Framing:\s*/i, '').replace(/\.$/, '')],
        });
      }
      if (req.semanticKey === 'direction.lighting' && normalizedLightingInst) {
        return freeze({
          ...req,
          requiredAnchors: [normalizedLightingInst.content.replace(/^Lighting:\s*/i, '').replace(/\.$/, '')],
        });
      }
      return req;
    });

  const { instructions: effectInstructions, expectedMandatory: effectExpected } = effectsActive
    ? buildEffectsPromptInstructions({
      ctx,
      artDirection,
      existingLightingContent: normalizedLightingInst?.content ?? '',
      materialTraces,
      removedRedundantInstructions,
    })
    : { instructions: [], expectedMandatory: [] };

  const initialInstructions = freeze([...filteredBaseInstructions, ...effectInstructions]);
  const expectedRequirements = freeze([...resolvedBaseExpected, ...effectExpected]);

  const { instructions: resolved, conflictDecisions, deduplicationDecisions } =
    resolveConflictsAndDeduplicate(ctx, initialInstructions);

  const budget = enforcePromptByteBudget({
    instructions: resolved,
    render: renderPromptInstructions,
    maxPromptBytes: ctx.maxPromptBytes,
    maxPromptTokens: ctx.maxPromptTokens,
    countTokens,
  });

  const mandatoryInvariants = verifyMandatorySemanticInvariants({
    expectedRequirements,
    initialInstructions,
    finalInstructions: budget.instructions,
    renderedPrompt: budget.renderedPrompt,
    conflictDecisions,
    deduplicationDecisions,
    budgetDecisions: budget.diagnostics,
  });

  // Post-render CL01/CL02/CL03 semantic guards (independent of instruction builder)
  const postRenderViolations: string[] = [];
  if (!mechanismResolution.keepLegacyMechanismInstruction && /\bVisual mechanism:\s/i.test(budget.renderedPrompt)) {
    postRenderViolations.push('STALE_LEGACY_MECHANISM_RENDERED');
  }
  if (!effectsActive && /(?:Creative effect \(|Effect lighting:|Depth planes:|Supporting accent \()/i.test(budget.renderedPrompt)) {
    postRenderViolations.push('HIDDEN_EFFECT_IN_NO_EFFECTS_ASSET');
  }
  const malformedMaterials = detectMalformedMaterialInPrompt(budget.renderedPrompt);
  for (const mm of malformedMaterials) {
    postRenderViolations.push(mm);
  }
  if (postRenderViolations.length > 0) {
    throw new GenerationError('DESIGN_PROMPT_INVARIANT_VIOLATION', false, postRenderViolations);
  }

  const { input, asset } = ctx;
  const specPayload: Omit<ImageSpec, 'specDigest'> = {
    generationId: input.plan.generationId,
    slotId: asset.slotId,
    requestedRole: asset.requestedRole,
    effectiveRole: asset.effectiveRole,
    modelProfileId: input.modelProfileId,
    modelDigest: input.modelDigest,
    workflowDigest: input.workflowDigest,
    inference: input.inference,
    bindings: input.bindings,
    prompt: {
      text: budget.renderedPrompt,
      compilerVersion: ctx.compilerVersion,
      templateVersion: ctx.templateVersion,
      constraintsVersion: input.limits.constraintsVersion,
      inputDigest: input.inputDigest,
      textDigest: sha256(budget.renderedPrompt),
    },
  };

  const spec = freeze(
    validateDesign<ImageSpec>('ImageGenerationSpec', structuredClone({
      ...specPayload,
      specDigest: designDigest(specPayload),
    })),
  );

  const trace: PromptCompilationTrace = buildPromptCompilationTrace({
    ctx,
    initialInstructions,
    finalInstructions: budget.instructions,
    finalPrompt: budget.renderedPrompt,
    conflictDecisions,
    deduplicationDecisions,
    budgetDecisions: budget.diagnostics,
    mandatoryInvariants,
  });

  const keptIds = new Set(budget.instructions.map(i => i.instructionId));
  const includedEffects: string[] = [];
  if (effectsActive && artDirection.effectsPlan.primaryEffect && keptIds.has('eff_primary_mechanism')) {
    includedEffects.push(artDirection.effectsPlan.primaryEffect.effectId);
  }
  artDirection.effectsPlan.supportingEffects.forEach((sup, idx) => {
    if (keptIds.has(`eff_supporting_${idx}`)) {
      includedEffects.push(sup.effectId);
    }
  });

  const effectsTrace: CreativeEffectsCompilationTrace = freeze({
    active: effectsActive,
    compilerVersion: ctx.compilerVersion,
    previousExperimentalVersion: COMPILER_V2_2_PREVIOUS_VERSION,
    templateVersion: ctx.templateVersion,
    compilerRevision: ctx.compilerRevision,
    compilerImplementationFingerprint: ctx.compilerImplementationFingerprint,
    visualTreatment: artDirection.visualTreatment,
    artisticIntensity: artDirection.artisticIntensity,
    effectMode: artDirection.effectMode,
    visualMetaphor: effectsActive ? artDirection.effectsPlan.visualMetaphor : null,
    mechanismResolution,
    materialTraces,
    includedEffects,
    rejectedEffects: [...(enrichment.artDirectionValidation?.rejectedEffectIds ?? [])],
    repairedEffects: enrichment.artDirectionValidation?.repairedSlotIds.includes(asset.slotId)
      ? [asset.slotId]
      : [],
    removedRedundantInstructions,
    compressedInstructions: [...budget.diagnostics.compressedInstructionIds],
    removedOptionalInstructions: [...budget.diagnostics.removedOptionalIds],
    mandatorySemanticRequirements: expectedRequirements.map(r => r.semanticKey),
    finalPromptBytes: budget.diagnostics.finalBytes,
    applicableByteLimit: budget.diagnostics.applicableByteLimit,
    remainingBudgetBytes: budget.diagnostics.remainingBudgetBytes,
  });

  return freeze({ spec, trace, effectsTrace });
}
