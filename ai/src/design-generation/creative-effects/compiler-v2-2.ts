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
import type {
  ArtDirectionValidationResult,
  ArtisticIntensity,
  AssetArtDirectionPlan,
  EffectMode,
  VisualTreatment,
} from './types';

export const COMPILER_V2_2_EFFECTS_VERSION = 'design-image-compiler.v2.2-effects-experimental';
export const COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION = 'design-image-creative-effects.v2.2';
export const COMPILER_V2_2_EFFECTS_REVISION = 'creative-effects-layer-01.v1';

export const COMPILER_V2_2_EFFECTS_FINGERPRINT = designDigest({
  compilerVersion: COMPILER_V2_2_EFFECTS_VERSION,
  templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
  revision: COMPILER_V2_2_EFFECTS_REVISION,
  policies: {
    baseCompilerCompatibility: 'v2.1-invariants-preserved',
    visualTreatmentSeparation: 'six-dimension-independent.v1',
    noEffectsCleanliness: 'zero-cinematic-injection-on-none.v1',
    productProtection: 'mandatory-unobstructed-label-and-geometry.v1',
    primaryEffectMandatoryInvariant: 'survives-valid-compression-fails-on-overflow.v1',
  },
});

export interface CreativeEffectsCompilationTrace {
  readonly active: boolean;
  readonly compilerVersion: string;
  readonly templateVersion: string;
  readonly compilerRevision: string;
  readonly compilerImplementationFingerprint: string;
  readonly visualTreatment: VisualTreatment;
  readonly artisticIntensity: ArtisticIntensity;
  readonly effectMode: EffectMode;
  readonly visualMetaphor: string | null;
  readonly includedEffects: readonly string[];
  readonly rejectedEffects: readonly string[];
  readonly repairedEffects: readonly string[];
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

function buildEffectsPromptInstructions(
  ctx: PromptCompilationContext,
  artDirection: AssetArtDirectionPlan,
): {
  readonly instructions: readonly PromptInstruction[];
  readonly expectedMandatory: readonly ExpectedMandatoryRequirement[];
} {
  const { effectsPlan } = artDirection;
  if (artDirection.effectMode === 'NONE' || !effectsPlan.primaryEffect) {
    return { instructions: [], expectedMandatory: [] };
  }

  const primary = effectsPlan.primaryEffect;
  const boundIds = ctx.bindings.map(b => b.mediaId);
  const labelClean = sanitizeMandatoryText(primary.label, 'effectsPlan.primaryEffect.label', ctx.sanitizationTracker);
  const interactionRaw = effectsPlan.spatialInteraction?.interactionDescription ?? primary.visualMechanism;
  const interactionClean = sanitizeMandatoryText(
    interactionRaw,
    'effectsPlan.spatialInteraction.interactionDescription',
    ctx.sanitizationTracker,
  );
  const materialClean = sanitizeOptionalField(
    ctx,
    primary.materialCharacteristics,
    'effectsPlan.primaryEffect.materialCharacteristics',
  );
  const protectionClean = sanitizeMandatoryText(
    effectsPlan.productProtection.explicitProtectionStatement,
    'effectsPlan.productProtection.explicitProtectionStatement',
    ctx.sanitizationTracker,
  );

  const primaryContent = materialClean
    ? `Creative effect (${labelClean}): ${interactionClean}; crafted from ${materialClean}.`
    : `Creative effect (${labelClean}): ${interactionClean}.`;
  const primaryCompact = `Creative effect (${labelClean}): ${sanitizePromptText(primary.visualMechanism)}.`;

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
    if (lightInt) {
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
        content: `Depth planes: Foreground — ${fg}; Midground — ${mg}; Background — ${bg}.`,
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
      requiredMeaning: `Preserve primary visual effect mechanism (${labelClean}).`,
      requiredAnchors: [labelClean, sanitizePromptText(primary.visualMechanism)],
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
 * Explicitly versioned experimental Prompt Compiler v2.2 with optional Creative Effects Layer.
 * - When effectsEnabled !== true, routes directly to untouched frozen Compiler v2.1.
 * - When effectsEnabled === true and effectMode === 'NONE', injects ZERO cinematic effect blocks.
 * - When effectsEnabled === true and effectMode is 'SUBTLE' or 'DOMINANT', compiles concrete
 *   visual relationships, depth planes, lighting interactions, and mandatory product protection
 *   within the exact approved Worker UTF-8 prompt byte limit.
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
        templateVersion: base.trace.templateVersion,
        compilerRevision: base.trace.compilerRevision,
        compilerImplementationFingerprint: base.trace.compilerImplementationFingerprint,
        visualTreatment: enrichment.artDirection?.visualTreatment ?? 'CREATIVE_EDITORIAL',
        artisticIntensity: enrichment.artDirection?.artisticIntensity ?? 'EDITORIAL',
        effectMode: 'NONE',
        visualMetaphor: null,
        includedEffects: [],
        rejectedEffects: [],
        repairedEffects: [],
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
    compilerVersion: COMPILER_V2_2_EFFECTS_VERSION,
    templateVersion: COMPILER_V2_2_EFFECTS_TEMPLATE_VERSION,
    compilerRevision: COMPILER_V2_2_EFFECTS_REVISION,
    compilerImplementationFingerprint: COMPILER_V2_2_EFFECTS_FINGERPRINT,
  });

  const baseExpected = deriveExpectedMandatoryRequirements(ctx);
  const baseInstructions = buildPromptInstructions(ctx);

  const effectsActive = artDirection.effectMode !== 'NONE' && artDirection.effectsPlan.primaryEffect !== null;
  const { instructions: effectInstructions, expectedMandatory: effectExpected } = effectsActive
    ? buildEffectsPromptInstructions(ctx, artDirection)
    : { instructions: [], expectedMandatory: [] };

  const initialInstructions = freeze([...baseInstructions, ...effectInstructions]);
  const expectedRequirements = freeze([...baseExpected, ...effectExpected]);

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
    templateVersion: ctx.templateVersion,
    compilerRevision: ctx.compilerRevision,
    compilerImplementationFingerprint: ctx.compilerImplementationFingerprint,
    visualTreatment: artDirection.visualTreatment,
    artisticIntensity: artDirection.artisticIntensity,
    effectMode: artDirection.effectMode,
    visualMetaphor: effectsActive ? artDirection.effectsPlan.visualMetaphor : null,
    includedEffects,
    rejectedEffects: [...(enrichment.artDirectionValidation?.rejectedEffectIds ?? [])],
    repairedEffects: enrichment.artDirectionValidation?.repairedSlotIds.includes(asset.slotId)
      ? [asset.slotId]
      : [],
    compressedInstructions: [...budget.diagnostics.compressedInstructionIds],
    removedOptionalInstructions: [...budget.diagnostics.removedOptionalIds],
    mandatorySemanticRequirements: expectedRequirements.map(r => r.semanticKey),
    finalPromptBytes: budget.diagnostics.finalBytes,
    applicableByteLimit: budget.diagnostics.applicableByteLimit,
    remainingBudgetBytes: budget.diagnostics.remainingBudgetBytes,
  });

  return freeze({ spec, trace, effectsTrace });
}
