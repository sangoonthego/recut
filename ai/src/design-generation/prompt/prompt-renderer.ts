import { freeze } from '../../generation-preparation/generation-spec';
import { sha256 } from '../../local-foundation/context';
import type { Binding } from '../contract';
import {
  SANITIZATION_LIMITATIONS_NOTE,
  type CompilationContextMode,
  type ConceptOrigin,
  type PromptCompilationContext,
  type ReferenceWordingMode,
  type SanitizationAuditEvent,
} from './compilation-context';
import type { ConflictDecision, DeduplicationDecision } from './conflict-resolution';
import type { PromptBudgetDiagnostics } from './prompt-budget';
import type {
  InstructionCategory,
  InstructionOrigin,
  MechanismClassification,
  PromptInstruction,
} from './prompt-instructions';
import {
  buildSemanticAlignmentSummary,
  type SemanticAlignmentSummary,
} from './semantic-alignment';
import type { MandatoryInvariantReport } from './semantic-invariants';

export interface InstructionDecisionRecord {
  readonly instructionId: string;
  readonly semanticKey: string;
  readonly category: InstructionCategory;
  readonly required: boolean;
  readonly mechanismClassification?: MechanismClassification;
  readonly source: InstructionOrigin;
  readonly sourceField: string;
  readonly evidenceReferences: readonly string[];
  readonly decision: 'INCLUDED' | 'COMPRESSED' | 'REMOVED_CONFLICT' | 'REMOVED_DUPLICATE' | 'REMOVED_BUDGET';
}

export interface ReferenceBindingProvenanceEntry {
  readonly slot: number;
  readonly workerInputKey: 'images.image0' | 'images.image1';
  readonly mediaId: string;
  readonly derivativeAssetId: string;
  readonly intendedSemanticRole: Binding['role'];
}

export interface ReferenceConditioningProvenance {
  readonly wordingMode: ReferenceWordingMode;
  readonly verifiedWorkerNode: 'ReferenceMultiLatent';
  readonly verifiedBindingOrder: readonly ReferenceBindingProvenanceEntry[];
  readonly modelLevelIndexInterpretation: 'TODO_VERIFY';
  readonly actualVisualAdherence: 'NOT_MEASURED';
  readonly perReferenceWeightsOrMasksSupported: false;
  readonly unselectedTextualEvidenceMediaIds: readonly string[];
}

export interface SanitizationSummary {
  readonly applied: boolean;
  readonly totalRedactedPatterns: number;
  readonly events: readonly SanitizationAuditEvent[];
  readonly limitations: string;
}

export interface PromptCompilationTrace {
  readonly compilerVersion: string;
  readonly templateVersion: string;
  readonly compilerRevision: string;
  readonly compilerImplementationFingerprint: string;
  readonly contextMode: CompilationContextMode;
  readonly conceptOrigin: ConceptOrigin;
  readonly missingEnrichmentFields: readonly string[];
  readonly contextLimitations: readonly string[];
  readonly slotId: string;
  readonly inputDigest: string;
  readonly finalPromptDigest: string;
  readonly instructionDecisions: readonly InstructionDecisionRecord[];
  readonly conflictDecisions: readonly ConflictDecision[];
  readonly deduplicationDecisions: readonly DeduplicationDecision[];
  readonly budgetDecisions: PromptBudgetDiagnostics;
  readonly mandatoryInvariants: MandatoryInvariantReport;
  readonly referenceConditioning: ReferenceConditioningProvenance;
  readonly sanitization: SanitizationSummary;
  readonly alignmentSummary: SemanticAlignmentSummary;
}

const CATEGORY_RENDER_ORDER: readonly InstructionCategory[] = [
  'ASSET_CREATIVE_DIRECTION',
  'THEME_COHESION',
  'PRODUCT_IDENTITY',
  'REFERENCE_CONDITIONING',
  'USER_INTENT',
  'PRESERVATION_CONSTRAINT',
  'OPTIONAL_CREATIVE_DETAIL',
];

/**
 * Deterministic multi-line block renderer matching the single positive CLIPTextEncode
 * channel of the verified FLUX.3 Klein ReferenceMultiLatent workflow.
 * Internal IDs, digests, paths, and raw JSON are excluded from model output.
 */
export function renderPromptInstructions(instructions: readonly PromptInstruction[]): string {
  const byCategory = new Map<InstructionCategory, PromptInstruction[]>();
  for (const inst of instructions) {
    const list = byCategory.get(inst.category) ?? [];
    list.push(inst);
    byCategory.set(inst.category, list);
  }

  const lines: string[] = [];
  for (const category of CATEGORY_RENDER_ORDER) {
    const group = byCategory.get(category);
    if (!group || group.length === 0) continue;
    const line = group
      .map(item => item.content.trim())
      .filter(Boolean)
      .join(' ');
    if (line.length > 0) lines.push(line);
  }
  return lines.join('\n');
}

export function buildPromptCompilationTrace(options: {
  readonly ctx: PromptCompilationContext;
  readonly initialInstructions: readonly PromptInstruction[];
  readonly finalInstructions: readonly PromptInstruction[];
  readonly finalPrompt: string;
  readonly conflictDecisions: readonly ConflictDecision[];
  readonly deduplicationDecisions: readonly DeduplicationDecision[];
  readonly budgetDecisions: PromptBudgetDiagnostics;
  readonly mandatoryInvariants: MandatoryInvariantReport;
}): PromptCompilationTrace {
  const removedConflict = new Set(options.conflictDecisions.flatMap(d => d.removedInstructionIds));
  const removedDedup = new Set(options.deduplicationDecisions.map(d => d.removedInstructionId));
  const removedBudget = new Set(options.budgetDecisions.removedOptionalIds);
  const compressed = new Set(options.budgetDecisions.compressedInstructionIds);
  const kept = new Set(options.finalInstructions.map(i => i.instructionId));

  const instructionDecisions: InstructionDecisionRecord[] = options.initialInstructions.map(inst => {
    let decision: InstructionDecisionRecord['decision'] = 'INCLUDED';
    if (removedConflict.has(inst.instructionId)) decision = 'REMOVED_CONFLICT';
    else if (removedDedup.has(inst.instructionId)) decision = 'REMOVED_DUPLICATE';
    else if (removedBudget.has(inst.instructionId)) decision = 'REMOVED_BUDGET';
    else if (compressed.has(inst.instructionId)) decision = 'COMPRESSED';
    else if (!kept.has(inst.instructionId)) decision = 'REMOVED_BUDGET';

    return freeze({
      instructionId: inst.instructionId,
      semanticKey: inst.semanticKey,
      category: inst.category,
      required: inst.required,
      ...(inst.mechanismClassification ? { mechanismClassification: inst.mechanismClassification } : {}),
      source: inst.source,
      sourceField: inst.sourceField,
      evidenceReferences: inst.evidenceReferences,
      decision,
    });
  });

  const alignmentSummary = buildSemanticAlignmentSummary({
    hasVerifiedPackaging: options.ctx.hasVerifiedPackaging,
    hasVerifiedTexture: options.ctx.hasVerifiedTexture,
    hasHumanScale: options.ctx.hasHumanScale,
  });

  const verifiedBindingOrder: ReferenceBindingProvenanceEntry[] = options.ctx.bindings.map((b, idx) =>
    freeze({
      slot: b.slot,
      workerInputKey: idx === 0 ? 'images.image0' : 'images.image1',
      mediaId: b.mediaId,
      derivativeAssetId: b.derivativeAssetId,
      intendedSemanticRole: b.role,
    }),
  );

  const unselectedMediaIds = [
    ...new Set(options.ctx.unselectedTextualFacts.flatMap(f => f.evidenceMediaIds)),
  ];

  const events = options.ctx.sanitizationTracker.getEvents();
  const totalRedactedPatterns = events.reduce((acc, ev) => acc + ev.redactedPatternCount, 0);

  return freeze({
    compilerVersion: options.ctx.compilerVersion,
    templateVersion: options.ctx.templateVersion,
    compilerRevision: options.ctx.compilerRevision,
    compilerImplementationFingerprint: options.ctx.compilerImplementationFingerprint,
    contextMode: options.ctx.contextMode,
    conceptOrigin: options.ctx.conceptOrigin,
    missingEnrichmentFields: options.ctx.missingEnrichmentFields,
    contextLimitations: options.ctx.contextLimitations,
    slotId: options.ctx.asset.slotId,
    inputDigest: options.ctx.input.inputDigest,
    finalPromptDigest: sha256(options.finalPrompt),
    instructionDecisions,
    conflictDecisions: options.conflictDecisions,
    deduplicationDecisions: options.deduplicationDecisions,
    budgetDecisions: options.budgetDecisions,
    mandatoryInvariants: options.mandatoryInvariants,
    referenceConditioning: {
      wordingMode: options.ctx.referenceWordingMode,
      verifiedWorkerNode: 'ReferenceMultiLatent',
      verifiedBindingOrder,
      modelLevelIndexInterpretation: 'TODO_VERIFY',
      actualVisualAdherence: 'NOT_MEASURED',
      perReferenceWeightsOrMasksSupported: false,
      unselectedTextualEvidenceMediaIds: unselectedMediaIds,
    },
    sanitization: {
      applied: totalRedactedPatterns > 0,
      totalRedactedPatterns,
      events,
      limitations: SANITIZATION_LIMITATIONS_NOTE,
    },
    alignmentSummary,
  });
}
