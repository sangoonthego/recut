import { freeze } from '../generation-preparation/generation-spec';
import { sha256 } from '../local-foundation/context';
import { designDigest, validateDesign, type CompilerInput, type ImageSpec } from './contract';
import {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  COMPILER_V2_REVISION,
  COMPILER_V2_TEMPLATE_VERSION,
  COMPILER_V2_VERSION,
  resolvePromptCompilationContext,
  type CompilationContextMode,
  type CompilerEnrichmentOptions,
  type ConceptOrigin,
  type PromptCompilationContext,
  type ReferenceWordingMode,
} from './prompt/compilation-context';
import {
  resolveConflictsAndDeduplicate,
  type ConflictDecision,
  type DeduplicationDecision,
} from './prompt/conflict-resolution';
import {
  enforcePromptByteBudget,
  type PromptBudgetDiagnostics,
} from './prompt/prompt-budget';
import {
  buildPromptInstructions,
  type InstructionCategory,
  type InstructionOrigin,
  type MechanismClassification,
  type PromptInstruction,
} from './prompt/prompt-instructions';
import {
  buildPromptCompilationTrace,
  renderPromptInstructions,
  type InstructionDecisionRecord,
  type PromptCompilationTrace,
  type ReferenceConditioningProvenance,
  type SanitizationSummary,
} from './prompt/prompt-renderer';
import {
  deriveExpectedMandatoryRequirements,
  verifyMandatorySemanticInvariants,
  type ExpectedMandatoryRequirement,
  type MandatoryInvariantReport,
  type MandatoryRequirementOutcome,
  type MandatoryRequirementTraceRecord,
} from './prompt/semantic-invariants';

export {
  COMPILER_IMPLEMENTATION_FINGERPRINT,
  COMPILER_V2_REVISION,
  COMPILER_V2_TEMPLATE_VERSION,
  COMPILER_V2_VERSION,
  deriveExpectedMandatoryRequirements,
  verifyMandatorySemanticInvariants,
};

export type {
  CompilationContextMode,
  CompilerEnrichmentOptions,
  ConceptOrigin,
  ConflictDecision,
  DeduplicationDecision,
  ExpectedMandatoryRequirement,
  InstructionCategory,
  InstructionDecisionRecord,
  InstructionOrigin,
  MandatoryInvariantReport,
  MandatoryRequirementOutcome,
  MandatoryRequirementTraceRecord,
  MechanismClassification,
  PromptBudgetDiagnostics,
  PromptCompilationContext,
  PromptCompilationTrace,
  PromptInstruction,
  ReferenceConditioningProvenance,
  ReferenceWordingMode,
  SanitizationSummary,
};

export interface CompiledImagePromptResult {
  readonly spec: ImageSpec;
  readonly trace: PromptCompilationTrace;
}

export function compilerInputDigest(input: Omit<CompilerInput, 'inputDigest'>): string {
  return designDigest(input);
}

/**
 * Provider-neutral Prompt Compiler v2 (closure-hardened) returning both the canonical
 * schema-validated ImageGenerationSpec and an inspectable PromptCompilationTrace with
 * end-to-end verified mandatory semantic invariants.
 */
export function compileImagePromptWithTrace(
  raw: unknown,
  countTokens?: (text: string) => number,
  enrichment?: CompilerEnrichmentOptions,
): CompiledImagePromptResult {
  const ctx = resolvePromptCompilationContext(raw, enrichment);
  const expectedRequirements = deriveExpectedMandatoryRequirements(ctx);
  const initialInstructions = buildPromptInstructions(ctx);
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

  const trace = buildPromptCompilationTrace({
    ctx,
    initialInstructions,
    finalInstructions: budget.instructions,
    finalPrompt: budget.renderedPrompt,
    conflictDecisions,
    deduplicationDecisions,
    budgetDecisions: budget.diagnostics,
    mandatoryInvariants,
  });

  return freeze({ spec, trace });
}

/**
 * Backward-compatible public compiler facade returning the canonical ImageGenerationSpec.
 * Routes all baseline and external callers through shared Prompt Compiler v2.
 */
export function compileImagePrompt(
  raw: unknown,
  countTokens?: (text: string) => number,
  enrichment?: CompilerEnrichmentOptions,
): ImageSpec {
  return compileImagePromptWithTrace(raw, countTokens, enrichment).spec;
}
