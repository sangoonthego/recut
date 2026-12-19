import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import {
  sanitizePromptText,
  type PromptCompilationContext,
} from './compilation-context';
import type { ConflictDecision, DeduplicationDecision } from './conflict-resolution';
import type { PromptBudgetDiagnostics } from './prompt-budget';
import { REFERENCE_ROLE_LABEL, type PromptInstruction } from './prompt-instructions';
import { ALIGNED_PRESERVATION_VOCABULARY } from './semantic-alignment';

export type MandatoryRequirementOutcome =
  | 'PRESERVED'
  | 'COMPRESSED_EQUIVALENT'
  | 'MERGED_EQUIVALENT'
  | 'REJECTED_CONFLICT'
  | 'REJECTED_OVERFLOW';

export interface ExpectedMandatoryRequirement {
  readonly requirementId: string;
  readonly semanticKey: string;
  readonly upstreamSource: string;
  readonly requiredMeaning: string;
  readonly requiredAnchors: readonly string[];
}

export interface MandatoryRequirementTraceRecord {
  readonly requirementId: string;
  readonly semanticKey: string;
  readonly upstreamSource: string;
  readonly requiredMeaning: string;
  readonly instructionId: string | null;
  readonly conflictOutcome: 'NONE' | 'RESOLVED_PRESERVED' | 'REJECTED_CONFLICT';
  readonly dedupOutcome: 'NONE' | 'MERGED_EQUIVALENT' | 'INVALID_DEDUP';
  readonly budgetOutcome: 'UNTOUCHED' | 'COMPRESSED_EQUIVALENT' | 'REMOVED_INVALID' | 'REJECTED_OVERFLOW';
  readonly renderOutcome: 'RENDERED' | 'MISSING_FROM_RENDER';
  readonly finalOutcome: MandatoryRequirementOutcome;
  readonly survivingContent: string | null;
}

export interface MandatoryInvariantReport {
  readonly passed: boolean;
  readonly totalMandatory: number;
  readonly preservedCount: number;
  readonly compressedEquivalentCount: number;
  readonly mergedEquivalentCount: number;
  readonly records: readonly MandatoryRequirementTraceRecord[];
  readonly violations: readonly string[];
}

function normalizeForAnchorCheck(value: string): string {
  return value.toLowerCase().replace(/\s+/gu, ' ').trim();
}

function hasAllAnchors(text: string, anchors: readonly string[]): boolean {
  const norm = normalizeForAnchorCheck(text);
  return anchors.every(anchor => {
    const normAnchor = normalizeForAnchorCheck(anchor);
    return normAnchor.length === 0 || norm.includes(normAnchor);
  });
}

/**
 * Independently derives the full list of mandatory semantic requirements directly from
 * upstream PromptCompilationContext (never solely from the final compiler output).
 */
export function deriveExpectedMandatoryRequirements(
  ctx: PromptCompilationContext,
): readonly ExpectedMandatoryRequirement[] {
  const facts = ctx.input.context.profile.facts;
  const brand = sanitizePromptText(facts.brand);
  const name = sanitizePromptText(facts.name);
  const reqs: ExpectedMandatoryRequirement[] = [
    freeze({
      requirementId: 'req.product.identity.core',
      semanticKey: 'product.identity.core',
      upstreamSource: 'context.profile.facts',
      requiredMeaning: `Preserve product identity for ${brand} ${name}${ctx.singleReferenceMode ? ' without inventing unseen sides' : ''}.`,
      requiredAnchors: [
        brand,
        name,
        ...(ctx.singleReferenceMode ? ['without inventing unseen sides'] : []),
      ],
    }),
    freeze({
      requirementId: 'req.product.identity.object_counts',
      semanticKey: 'product.identity.object_counts',
      upstreamSource: 'asset.requiredObjects',
      requiredMeaning: 'Preserve exact requested object names and counts.',
      requiredAnchors: ctx.asset.requiredObjects.map(o => `${o.count} × ${sanitizePromptText(o.name)}`),
    }),
  ];

  for (const vf of ctx.confirmedVisualFacts) {
    const cleanVal = sanitizePromptText(vf.value);
    if (!cleanVal) continue;
    reqs.push(freeze({
      requirementId: `req.product.confirmed_fact.${vf.field}`,
      semanticKey: `product.confirmed_fact.${vf.field}`,
      upstreamSource: `context.visualFacts.${vf.field}`,
      requiredMeaning: `Preserve confirmed ${vf.field}: ${cleanVal}.`,
      requiredAnchors: [vf.field, cleanVal],
    }));
  }

  reqs.push(
    freeze({
      requirementId: 'req.direction.scene',
      semanticKey: 'direction.scene',
      upstreamSource: 'asset.scene',
      requiredMeaning: `Preserve effective role (${ctx.asset.effectiveRole}) scene direction.`,
      requiredAnchors: [ctx.asset.effectiveRole, sanitizePromptText(ctx.asset.scene)],
    }),
    freeze({
      requirementId: 'req.direction.framing',
      semanticKey: 'direction.framing',
      upstreamSource: 'asset.framing',
      requiredMeaning: 'Preserve asset framing specification.',
      requiredAnchors: [sanitizePromptText(ctx.asset.framing)],
    }),
    freeze({
      requirementId: 'req.direction.lighting',
      semanticKey: 'direction.lighting',
      upstreamSource: 'asset.lighting',
      requiredMeaning: 'Preserve asset lighting specification.',
      requiredAnchors: [sanitizePromptText(ctx.asset.lighting)],
    }),
  );

  if (ctx.hasDefiningVisualMechanism) {
    const mech = sanitizePromptText(ctx.validatedConcept.visualMechanism.replace(/-/g, ' '));
    reqs.push(freeze({
      requirementId: 'req.direction.core_visual_mechanism',
      semanticKey: 'direction.core_visual_mechanism',
      upstreamSource: 'validatedConcept.visualMechanism',
      requiredMeaning: `Preserve defining visual mechanism: ${mech}.`,
      requiredAnchors: [mech],
    }));
  }

  reqs.push(
    freeze({
      requirementId: 'req.theme.cohesion.palette_and_mood',
      semanticKey: 'theme.cohesion.palette_and_mood',
      upstreamSource: 'plan.theme',
      requiredMeaning: `Preserve theme ${ctx.input.plan.theme.themeId} environment-scoped palette.`,
      requiredAnchors: [ctx.input.plan.theme.themeId, 'keep confirmed product colors unchanged'],
    }),
    freeze({
      requirementId: 'req.reference.conditioning.bindings',
      semanticKey: 'reference.conditioning.bindings',
      upstreamSource: 'bindings',
      requiredMeaning: 'Preserve verified reference conditioning role coverage.',
      requiredAnchors: ctx.bindings.map(b => REFERENCE_ROLE_LABEL[b.role]),
    }),
  );

  const restrictions = ctx.resolvedCreativeIntent.hardUserRequirements.explicitRestrictions
    .map(sanitizePromptText)
    .filter(Boolean);
  if (restrictions.length > 0) {
    reqs.push(freeze({
      requirementId: 'req.user_intent.restrictions',
      semanticKey: 'user_intent.restrictions',
      upstreamSource: 'resolvedCreativeIntent.hardUserRequirements.explicitRestrictions',
      requiredMeaning: `Preserve explicit hard user restrictions: ${restrictions.join('; ')}.`,
      requiredAnchors: restrictions,
    }));
  }

  if (ctx.resolvedCreativeIntent.hardUserRequirements.intentionalConsistency) {
    const cue = ctx.resolvedCreativeIntent.hardUserRequirements.consistentEnvironmentCue
      ? sanitizePromptText(ctx.resolvedCreativeIntent.hardUserRequirements.consistentEnvironmentCue)
      : 'consistent campaign stage';
    reqs.push(freeze({
      requirementId: 'req.user_intent.intentional_consistency',
      semanticKey: 'user_intent.intentional_consistency',
      upstreamSource: 'resolvedCreativeIntent.hardUserRequirements.intentionalConsistency',
      requiredMeaning: `Preserve intentional scene consistency: ${cue}.`,
      requiredAnchors: [cue],
    }));
  }

  const presAnchors: string[] = [ALIGNED_PRESERVATION_VOCABULARY.noOverlays];
  if (ctx.hasVerifiedPackaging && ctx.asset.effectiveRole === 'packaging') {
    presAnchors.push('Preserve verified packaging graphics');
  }
  if (ctx.hasVerifiedTexture && ctx.asset.effectiveRole === 'texture') {
    presAnchors.push('Preserve verified formula texture appearance');
  }
  reqs.push(freeze({
    requirementId: 'req.preservation.hard_constraints',
    semanticKey: 'preservation.hard_constraints',
    upstreamSource: 'preservation.policy',
    requiredMeaning: 'Preserve clean single product photograph, object counts, and no overlays.',
    requiredAnchors: presAnchors,
  }));

  return freeze(reqs);
}

/**
 * End-to-end invariant verifier validating that every expected mandatory semantic requirement
 * survives conflict resolution, deduplication, budget reduction, and final rendering without
 * silent removal, meaning-changing compression/dedup, or trace-vs-render divergence.
 */
export function verifyMandatorySemanticInvariants(options: {
  readonly expectedRequirements: readonly ExpectedMandatoryRequirement[];
  readonly initialInstructions: readonly PromptInstruction[];
  readonly finalInstructions: readonly PromptInstruction[];
  readonly renderedPrompt: string;
  readonly conflictDecisions: readonly ConflictDecision[];
  readonly deduplicationDecisions: readonly DeduplicationDecision[];
  readonly budgetDecisions: PromptBudgetDiagnostics;
}): MandatoryInvariantReport {
  const removedConflict = new Set(options.conflictDecisions.flatMap(d => d.removedInstructionIds));
  const removedBudget = new Set(options.budgetDecisions.removedOptionalIds);
  const compressed = new Set(options.budgetDecisions.compressedInstructionIds);
  const dedupMap = new Map(options.deduplicationDecisions.map(d => [d.removedInstructionId, d.keptInstructionId]));
  const finalById = new Map(options.finalInstructions.map(i => [i.instructionId, i]));
  const finalByKey = new Map(options.finalInstructions.map(i => [i.semanticKey, i]));
  const initialByKey = new Map<string, PromptInstruction[]>();
  for (const inst of options.initialInstructions) {
    const arr = initialByKey.get(inst.semanticKey) ?? [];
    arr.push(inst);
    initialByKey.set(inst.semanticKey, arr);
  }

  const violations: string[] = [];
  const records: MandatoryRequirementTraceRecord[] = [];
  let preservedCount = 0;
  let compressedEquivalentCount = 0;
  let mergedEquivalentCount = 0;

  for (const req of options.expectedRequirements) {
    const initList = initialByKey.get(req.semanticKey) ?? [];
    const initInst = initList[0];
    const dedupedInit = initList.find(inst => dedupMap.has(inst.instructionId));
    const mergedTargetId = dedupedInit ? dedupMap.get(dedupedInit.instructionId) : undefined;
    const mergedFinal = mergedTargetId ? finalById.get(mergedTargetId) : undefined;
    const directFinal = initList.map(i => finalById.get(i.instructionId)).find((x): x is PromptInstruction => Boolean(x))
      ?? finalByKey.get(req.semanticKey);
    const surviving = mergedFinal ?? directFinal ?? null;

    if (initList.some(i => removedBudget.has(i.instructionId))) {
      violations.push(`MANDATORY_REMOVED_AS_OPTIONAL:${req.semanticKey}`);
    }
    if (initList.some(i => removedConflict.has(i.instructionId))) {
      violations.push(`MANDATORY_DROPPED_BY_CONFLICT:${req.semanticKey}`);
    }

    let dedupOutcome: MandatoryRequirementTraceRecord['dedupOutcome'] = 'NONE';
    if (mergedTargetId) {
      if (mergedFinal && hasAllAnchors(mergedFinal.content, req.requiredAnchors)) {
        dedupOutcome = 'MERGED_EQUIVALENT';
      } else {
        dedupOutcome = 'INVALID_DEDUP';
        violations.push(`MEANING_CHANGING_DEDUP:${req.semanticKey}`);
      }
    }

    let budgetOutcome: MandatoryRequirementTraceRecord['budgetOutcome'] = 'UNTOUCHED';
    if (!surviving) {
      budgetOutcome = 'REMOVED_INVALID';
      violations.push(`MANDATORY_MISSING:${req.semanticKey}`);
    } else if (compressed.has(surviving.instructionId)) {
      if (hasAllAnchors(surviving.content, req.requiredAnchors)) {
        budgetOutcome = 'COMPRESSED_EQUIVALENT';
      } else {
        budgetOutcome = 'REMOVED_INVALID';
        violations.push(`MEANING_CHANGING_COMPRESSION:${req.semanticKey}`);
      }
    } else if (!hasAllAnchors(surviving.content, req.requiredAnchors)) {
      violations.push(`MANDATORY_CONTENT_ALTERED:${req.semanticKey}`);
    }

    const inRender =
      surviving !== null
      && normalizeForAnchorCheck(options.renderedPrompt).includes(normalizeForAnchorCheck(surviving.content))
      && hasAllAnchors(options.renderedPrompt, req.requiredAnchors);

    if (!inRender) {
      violations.push(`TRACE_RENDER_MISMATCH:${req.semanticKey}`);
    }

    let finalOutcome: MandatoryRequirementOutcome = 'PRESERVED';
    if (dedupOutcome === 'MERGED_EQUIVALENT') {
      finalOutcome = 'MERGED_EQUIVALENT';
      mergedEquivalentCount += 1;
    } else if (budgetOutcome === 'COMPRESSED_EQUIVALENT') {
      finalOutcome = 'COMPRESSED_EQUIVALENT';
      compressedEquivalentCount += 1;
    } else {
      preservedCount += 1;
    }

    records.push(freeze({
      requirementId: req.requirementId,
      semanticKey: req.semanticKey,
      upstreamSource: req.upstreamSource,
      requiredMeaning: req.requiredMeaning,
      instructionId: surviving?.instructionId ?? initInst?.instructionId ?? null,
      conflictOutcome: options.conflictDecisions.length > 0 ? 'RESOLVED_PRESERVED' : 'NONE',
      dedupOutcome,
      budgetOutcome,
      renderOutcome: inRender ? 'RENDERED' : 'MISSING_FROM_RENDER',
      finalOutcome,
      survivingContent: surviving?.content ?? null,
    }));
  }

  // Also ensure no required instruction from initialInstructions was dropped in removedOptionalIds
  for (const inst of options.initialInstructions) {
    if (inst.required && removedBudget.has(inst.instructionId) && !violations.includes(`MANDATORY_REMOVED_AS_OPTIONAL:${inst.semanticKey}`)) {
      violations.push(`MANDATORY_REMOVED_AS_OPTIONAL:${inst.semanticKey}`);
    }
  }

  const report: MandatoryInvariantReport = freeze({
    passed: violations.length === 0,
    totalMandatory: options.expectedRequirements.length,
    preservedCount,
    compressedEquivalentCount,
    mergedEquivalentCount,
    records,
    violations,
  });

  if (!report.passed) {
    throw new GenerationError('DESIGN_PROMPT_INVARIANT_VIOLATION', false, violations);
  }
  return report;
}
