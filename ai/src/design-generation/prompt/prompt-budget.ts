import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import type { PromptInstruction } from './prompt-instructions';

export interface PromptBudgetDiagnostics {
  readonly applicableByteLimit: number;
  readonly applicableTokenLimit: number;
  readonly initialBytes: number;
  readonly finalBytes: number;
  readonly bytesRemoved: number;
  readonly remainingBudgetBytes: number;
  readonly removedOptionalIds: readonly string[];
  readonly compressedInstructionIds: readonly string[];
  readonly requiredInstructionsPreserved: number;
  readonly status: 'WITHIN_BUDGET' | 'REDUCED_OPTIONAL' | 'COMPRESSED_WITHIN_BUDGET';
  readonly tokenizerTokenCount: number | 'NOT_MEASURED';
}

export interface BudgetEnforcementResult {
  readonly instructions: readonly PromptInstruction[];
  readonly renderedPrompt: string;
  readonly diagnostics: PromptBudgetDiagnostics;
}

export function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

function fitsLimits(
  text: string,
  maxBytes: number,
  maxTokens: number,
  countTokens?: (text: string) => number,
): { readonly ok: boolean; readonly bytes: number; readonly tokens: number | 'NOT_MEASURED' } {
  const bytes = utf8ByteLength(text);
  const measuredTokens = countTokens ? countTokens(text) : 'NOT_MEASURED';
  const effectiveTokens = measuredTokens === 'NOT_MEASURED' ? bytes : measuredTokens;
  const ok =
    bytes <= maxBytes
    && Number.isSafeInteger(effectiveTokens)
    && effectiveTokens > 0
    && effectiveTokens <= maxTokens;
  return { ok, bytes, tokens: measuredTokens };
}

/**
 * Enforces actual UTF-8 byte limits without ever blindly truncating strings mid-sentence or dropping
 * mandatory identity, evidence, role, or hard user-restriction instructions.
 */
export function enforcePromptByteBudget(options: {
  readonly instructions: readonly PromptInstruction[];
  readonly render: (instructions: readonly PromptInstruction[]) => string;
  readonly maxPromptBytes: number;
  readonly maxPromptTokens: number;
  readonly countTokens?: (text: string) => number;
}): BudgetEnforcementResult {
  const { render, maxPromptBytes, maxPromptTokens, countTokens } = options;
  let working = [...options.instructions];
  const initialText = render(working);
  const initialCheck = fitsLimits(initialText, maxPromptBytes, maxPromptTokens, countTokens);

  const requiredCount = working.filter(i => i.required).length;
  if (initialCheck.ok) {
    return freeze({
      instructions: working,
      renderedPrompt: initialText,
      diagnostics: {
        applicableByteLimit: maxPromptBytes,
        applicableTokenLimit: maxPromptTokens,
        initialBytes: initialCheck.bytes,
        finalBytes: initialCheck.bytes,
        bytesRemoved: 0,
        remainingBudgetBytes: maxPromptBytes - initialCheck.bytes,
        removedOptionalIds: [],
        compressedInstructionIds: [],
        requiredInstructionsPreserved: requiredCount,
        status: 'WITHIN_BUDGET',
        tokenizerTokenCount: initialCheck.tokens,
      },
    });
  }

  // Step 1: Deterministically remove optional instructions in ascending (priority, instructionId) order
  const removedOptionalIds: string[] = [];
  const droppable = working
    .filter(i => !i.required)
    .sort((a, b) => a.priority - b.priority || a.instructionId.localeCompare(b.instructionId));

  for (const candidate of droppable) {
    working = working.filter(i => i.instructionId !== candidate.instructionId);
    removedOptionalIds.push(candidate.instructionId);
    const rendered = render(working);
    const check = fitsLimits(rendered, maxPromptBytes, maxPromptTokens, countTokens);
    if (check.ok) {
      return freeze({
        instructions: working,
        renderedPrompt: rendered,
        diagnostics: {
          applicableByteLimit: maxPromptBytes,
          applicableTokenLimit: maxPromptTokens,
          initialBytes: initialCheck.bytes,
          finalBytes: check.bytes,
          bytesRemoved: Math.max(0, initialCheck.bytes - check.bytes),
          remainingBudgetBytes: maxPromptBytes - check.bytes,
          removedOptionalIds,
          compressedInstructionIds: [],
          requiredInstructionsPreserved: requiredCount,
          status: 'REDUCED_OPTIONAL',
          tokenizerTokenCount: check.tokens,
        },
      });
    }
  }

  // Step 2: Apply meaning-preserving compactContent on verbose required instructions (no blind slicing!)
  const compressedInstructionIds: string[] = [];
  const compressible = working
    .filter(i => Boolean(i.compactContent) && i.compactContent !== i.content)
    .sort((a, b) => a.priority - b.priority || a.instructionId.localeCompare(b.instructionId));

  for (const candidate of compressible) {
    working = working.map(item =>
      item.instructionId === candidate.instructionId
        ? freeze({ ...item, content: candidate.compactContent! })
        : item,
    );
    compressedInstructionIds.push(candidate.instructionId);
    const rendered = render(working);
    const check = fitsLimits(rendered, maxPromptBytes, maxPromptTokens, countTokens);
    if (check.ok) {
      return freeze({
        instructions: working,
        renderedPrompt: rendered,
        diagnostics: {
          applicableByteLimit: maxPromptBytes,
          applicableTokenLimit: maxPromptTokens,
          initialBytes: initialCheck.bytes,
          finalBytes: check.bytes,
          bytesRemoved: Math.max(0, initialCheck.bytes - check.bytes),
          remainingBudgetBytes: maxPromptBytes - check.bytes,
          removedOptionalIds,
          compressedInstructionIds,
          requiredInstructionsPreserved: requiredCount,
          status: 'COMPRESSED_WITHIN_BUDGET',
          tokenizerTokenCount: check.tokens,
        },
      });
    }
  }

  // Step 3: Mandatory instructions alone exceed applicable Worker byte/token budget -> fail explicitly
  throw new GenerationError('DESIGN_PROMPT_LIMIT', false, [
    `mandatory_bytes:${utf8ByteLength(render(working))}>limit:${maxPromptBytes}`,
  ]);
}
