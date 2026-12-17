import { freeze } from '../generation-preparation/generation-spec';
import { sha256 } from '../local-foundation/context';
import { designDigest, validateDesign, type CompilerInput, type ImageSpec } from './contract';
import {
  resolvePromptCompilationContext,
  type CompilerEnrichmentOptions,
  type PromptCompilationContext,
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
  type PromptInstruction,
} from './prompt/prompt-instructions';
import {
  buildPromptCompilationTrace,
  renderPromptInstructions,
  type InstructionDecisionRecord,
  type PromptCompilationTrace,
} from './prompt/prompt-renderer';

export type {
  CompilerEnrichmentOptions,
  ConflictDecision,
  DeduplicationDecision,
  InstructionCategory,
  InstructionDecisionRecord,
  InstructionOrigin,
  PromptBudgetDiagnostics,
  PromptCompilationContext,
  PromptCompilationTrace,
  PromptInstruction,
};

export interface CompiledImagePromptResult {
  readonly spec: ImageSpec;
  readonly trace: PromptCompilationTrace;
}

export function compilerInputDigest(input: Omit<CompilerInput, 'inputDigest'>): string {
  return designDigest(input);
}

/**
 * Provider-neutral Prompt Compiler v2 returning both the canonical schema-validated
 * ImageGenerationSpec and an inspectable PromptCompilationTrace.
 */
export function compileImagePromptWithTrace(
  raw: unknown,
  countTokens?: (text: string) => number,
  enrichment?: CompilerEnrichmentOptions,
): CompiledImagePromptResult {
  const ctx = resolvePromptCompilationContext(raw, enrichment);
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
