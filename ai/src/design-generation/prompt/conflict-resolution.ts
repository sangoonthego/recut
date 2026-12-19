import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import type { PromptCompilationContext } from './compilation-context';
import type { PromptInstruction } from './prompt-instructions';

export type ConflictCode =
  | 'PRODUCT_COLOR_VS_THEME_PALETTE'
  | 'USER_RESTRICTION_VS_OPTIONAL_PROP'
  | 'USER_RESTRICTION_VS_THEME_MATERIAL'
  | 'CONTRADICTORY_MANDATORY_REQUIREMENTS'
  | 'UNSUPPORTED_PACKAGING_CLAIM'
  | 'UNSUPPORTED_TEXTURE_CLAIM'
  | 'UNSUPPORTED_TEXT_OVERLAY'
  | 'SINGLE_REF_UNSEEN_GEOMETRY'
  | 'CONTRADICTORY_CREATIVE_DIRECTION';

export interface ConflictDecision {
  readonly code: ConflictCode;
  readonly severity: 'HARD' | 'RESOLVED_OPTIONAL';
  readonly sourceA: string;
  readonly sourceB: string;
  readonly resolution: string;
  readonly removedInstructionIds: readonly string[];
}

export interface DeduplicationDecision {
  readonly keptInstructionId: string;
  readonly removedInstructionId: string;
  readonly reason: 'EXACT_DUPLICATE' | 'SEMANTIC_KEY_DUPLICATE' | 'NORMALIZED_EQUIVALENT';
}

export interface ConflictAndDedupResult {
  readonly instructions: readonly PromptInstruction[];
  readonly conflictDecisions: readonly ConflictDecision[];
  readonly deduplicationDecisions: readonly DeduplicationDecision[];
}

const RESTRICTED_WATER = /\b(?:water|liquid|droplets?|splash|wet|ripples?)\b/i;
const RESTRICTED_BOTANICAL = /\b(?:botanical|foliage|leaf|leaves|plants?|flowers?|petals?)\b/i;
const RESTRICTED_HANDS = /\b(?:held in hand|hand holding|model holding|person holding|human hand)\b/i;
const OVERLAY_DEMAND = /\b(?:add (?:bold |promotional )?(?:text overlay|slogan|headline|price tag|watermark|sale banner)|render text overlay)\b/i;
const CARTON_DEMAND = /\b(?:beside (?:its )?(?:retail|outer) (?:carton|box)|with retail carton|with outer carton)\b/i;
const SWATCH_DEMAND = /\b(?:formula swatch|cream smear|serum swipe|texture swatch)\b/i;
const UNSEEN_REAR_DEMAND = /\b(?:rear label|back label|rear ingredients panel|360-degree view)\b/i;
const CONTRADICTORY_SHOT = /\b(?:tight macro close-up)\b.*\b(?:wide panoramic|full-body wide)\b|\b(?:wide panoramic)\b.*\b(?:tight macro close-up)\b/i;
const CONTRADICTORY_LIGHT = /\b(?:pitch dark moody)\b.*\b(?:bright high-key white)\b|\b(?:bright high-key white)\b.*\b(?:pitch dark moody)\b/i;

function normalizePhrase(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function checkHardMandatoryConflicts(ctx: PromptCompilationContext, instructions: readonly PromptInstruction[]): void {
  const requiredDirectionText = instructions
    .filter(i => i.required && (i.category === 'ASSET_CREATIVE_DIRECTION' || i.category === 'USER_INTENT'))
    .map(i => i.content)
    .join(' ');
  const sceneText = ctx.asset.scene;

  if (ctx.resolvedCreativeIntent.conflicts.some(c => c.severity === 'HARD')) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['CONTRADICTORY_MANDATORY_REQUIREMENTS']);
  }
  if (OVERLAY_DEMAND.test(requiredDirectionText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['UNSUPPORTED_TEXT_OVERLAY']);
  }
  if (!ctx.hasVerifiedPackaging && CARTON_DEMAND.test(sceneText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['UNSUPPORTED_PACKAGING_CLAIM']);
  }
  if (!ctx.hasVerifiedTexture && SWATCH_DEMAND.test(sceneText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['UNSUPPORTED_TEXTURE_CLAIM']);
  }
  if (ctx.singleReferenceMode && UNSEEN_REAR_DEMAND.test(sceneText) && !/\b(?:without|avoid|no)\b[^.]*\b(?:back|rear)\b/i.test(sceneText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['SINGLE_REF_UNSEEN_GEOMETRY']);
  }
  if (CONTRADICTORY_SHOT.test(requiredDirectionText) || CONTRADICTORY_LIGHT.test(requiredDirectionText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['CONTRADICTORY_CREATIVE_DIRECTION']);
  }
  if (!ctx.resolvedCreativeIntent.creativeDegreesOfFreedom.allowHumanInteraction && RESTRICTED_HANDS.test(sceneText)) {
    throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, ['CONTRADICTORY_MANDATORY_REQUIREMENTS']);
  }
}

function resolveOptionalConflicts(
  ctx: PromptCompilationContext,
  instructions: readonly PromptInstruction[],
): { readonly kept: PromptInstruction[]; readonly decisions: ConflictDecision[] } {
  const kept: PromptInstruction[] = [];
  const decisions: ConflictDecision[] = [];
  const dof = ctx.resolvedCreativeIntent.creativeDegreesOfFreedom;
  const hasConfirmedColor = ctx.confirmedVisualFacts.some(f => f.field === 'colors');

  if (hasConfirmedColor) {
    decisions.push(freeze({
      code: 'PRODUCT_COLOR_VS_THEME_PALETTE',
      severity: 'RESOLVED_OPTIONAL',
      sourceA: 'context.visualFacts.colors',
      sourceB: 'plan.theme.palette',
      resolution: 'Confirmed product color takes precedence; theme palette explicitly scoped to surrounding environment and lighting only.',
      removedInstructionIds: [],
    }));
  }

  for (const inst of instructions) {
    const isOptionalPropOrMat =
      !inst.required
      && (inst.category === 'OPTIONAL_CREATIVE_DETAIL' || inst.conflictGroup === 'theme_materials' || inst.category === 'USER_INTENT');

    if (isOptionalPropOrMat && !dof.allowWaterOrLiquidAccents && RESTRICTED_WATER.test(inst.content)) {
      decisions.push(freeze({
        code: inst.conflictGroup === 'theme_materials' ? 'USER_RESTRICTION_VS_THEME_MATERIAL' : 'USER_RESTRICTION_VS_OPTIONAL_PROP',
        severity: 'RESOLVED_OPTIONAL',
        sourceA: 'resolvedCreativeIntent.hardUserRequirements.explicitRestrictions',
        sourceB: inst.sourceField,
        resolution: `Removed optional instruction "${inst.instructionId}" conflicting with water/liquid restriction.`,
        removedInstructionIds: [inst.instructionId],
      }));
      continue;
    }
    if (isOptionalPropOrMat && !dof.allowBotanicalAccents && RESTRICTED_BOTANICAL.test(inst.content)) {
      decisions.push(freeze({
        code: inst.conflictGroup === 'theme_materials' ? 'USER_RESTRICTION_VS_THEME_MATERIAL' : 'USER_RESTRICTION_VS_OPTIONAL_PROP',
        severity: 'RESOLVED_OPTIONAL',
        sourceA: 'resolvedCreativeIntent.hardUserRequirements.explicitRestrictions',
        sourceB: inst.sourceField,
        resolution: `Removed optional instruction "${inst.instructionId}" conflicting with botanical/plant restriction.`,
        removedInstructionIds: [inst.instructionId],
      }));
      continue;
    }
    kept.push(inst);
  }
  return { kept, decisions };
}

function deduplicateInstructions(
  instructions: readonly PromptInstruction[],
): { readonly unique: PromptInstruction[]; readonly decisions: DeduplicationDecision[] } {
  const orderedByPriority = [...instructions].sort(
    (a, b) => Number(b.required) - Number(a.required) || b.priority - a.priority || a.instructionId.localeCompare(b.instructionId),
  );
  const byId = new Map(instructions.map(i => [i.instructionId, i]));
  const keptIds = new Set<string>();
  const seenSemanticKey = new Map<string, PromptInstruction>();
  const seenNormalizedByScope = new Map<string, PromptInstruction>();
  const decisions: DeduplicationDecision[] = [];

  for (const inst of orderedByPriority) {
    const normContent = normalizePhrase(inst.content);
    const prevByKey = seenSemanticKey.get(inst.semanticKey);
    if (prevByKey) {
      // Never silently drop a mandatory instruction whose meaning differs from the existing mandatory instruction!
      if (inst.required && normalizePhrase(prevByKey.content) !== normContent) {
        throw new GenerationError('DESIGN_PROMPT_CONFLICT', false, [
          `CONTRADICTORY_MANDATORY_REQUIREMENTS:${inst.semanticKey}`,
        ]);
      }
      decisions.push(freeze({
        keptInstructionId: prevByKey.instructionId,
        removedInstructionId: inst.instructionId,
        reason: 'SEMANTIC_KEY_DUPLICATE',
      }));
      continue;
    }
    // Preserve distinct semantic meanings (e.g., product color vs background/theme color) by scoping normalized dedup
    const scope = inst.category === 'PRODUCT_IDENTITY' ? 'PRODUCT_IDENTITY' : 'NON_PRODUCT';
    const normKey = `${scope}::${normContent}`;
    const prevByNorm = seenNormalizedByScope.get(normKey);
    if (prevByNorm) {
      // Two distinct mandatory semantic keys must never be collapsed unless normalized meaning is identical
      if (inst.required && prevByNorm.semanticKey !== inst.semanticKey && prevByNorm.category !== inst.category) {
        seenSemanticKey.set(inst.semanticKey, inst);
        keptIds.add(inst.instructionId);
        continue;
      }
      decisions.push(freeze({
        keptInstructionId: prevByNorm.instructionId,
        removedInstructionId: inst.instructionId,
        reason: inst.content === byId.get(prevByNorm.instructionId)?.content
          ? 'EXACT_DUPLICATE'
          : 'NORMALIZED_EQUIVALENT',
      }));
      continue;
    }
    seenSemanticKey.set(inst.semanticKey, inst);
    seenNormalizedByScope.set(normKey, inst);
    keptIds.add(inst.instructionId);
  }

  const unique = instructions.filter(i => keptIds.has(i.instructionId));
  return { unique, decisions };
}

/**
 * Resolves conflicts according to strict precedence and performs meaning-preserving semantic deduplication.
 * Mandatory contradictions fail closed; mandatory instructions are never silently dropped as non-equivalent duplicates.
 */
export function resolveConflictsAndDeduplicate(
  ctx: PromptCompilationContext,
  instructions: readonly PromptInstruction[],
): ConflictAndDedupResult {
  checkHardMandatoryConflicts(ctx, instructions);
  const { kept, decisions: conflictDecisions } = resolveOptionalConflicts(ctx, instructions);
  const { unique, decisions: deduplicationDecisions } = deduplicateInstructions(kept);
  return freeze({
    instructions: unique,
    conflictDecisions,
    deduplicationDecisions,
  });
}
