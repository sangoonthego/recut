import { freeze } from '../../generation-preparation/generation-spec';
import type { AssetSpec, CompilerInput } from '../contract';
import type { ThemeVisualDna } from '../theme-dna';

type CampaignPlan = CompilerInput['plan'];
import { deriveProductSubject, type CreativeContext } from './adaptive-role-policy';
import {
  validateCampaignPlan,
  type CampaignValidationResult,
  type ValidationCode,
} from './campaign-validator';
import {
  buildConceptCandidatesForRole,
  extractConceptFromAssetSpec,
  projectConceptToAssetSpec,
  type CreativeConcept,
} from './creative-concept';
import type { ResolvedCreativeIntent } from './creative-intent';
import { computePairwiseConceptDistance } from './diversity-evaluator';
import type { DesignWireEligibility } from './eligibility-policy';
import type { ReferenceRole } from './reference-evidence';

export const MAX_PLAN_REPAIR_ATTEMPTS = 2;

export interface PlanRepairAction {
  readonly attempt: number;
  readonly slotId: string;
  readonly reasonCode: ValidationCode;
  readonly description: string;
}

export interface PlanRepairResult {
  readonly repaired: boolean;
  readonly attemptsUsed: number;
  readonly originalPlan: CampaignPlan;
  readonly finalPlan: CampaignPlan;
  readonly finalConcepts: readonly CreativeConcept[];
  readonly actions: readonly PlanRepairAction[];
  readonly initialValidation: CampaignValidationResult;
  readonly finalValidation: CampaignValidationResult;
}

export interface RepairCampaignPlanInput {
  readonly plan: CampaignPlan;
  readonly context: CreativeContext;
  readonly eligibility: DesignWireEligibility;
  readonly intent: ResolvedCreativeIntent;
  readonly theme: ThemeVisualDna;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
  readonly planSource: 'BASELINE' | 'EXTERNAL';
  readonly concepts?: readonly CreativeConcept[];
  readonly initialValidation?: CampaignValidationResult;
}

const RESTRICTED_WATER_PHRASE = /\b(?:water droplets?|splashing water|wet droplets?|liquid ripples?|splash)\b/gi;
const RESTRICTED_BOTANICAL_PHRASE = /\b(?:botanical foliage|green leaves|flowers?|petals?|plant stems?)\b/gi;

function stripRestrictedDecorativeElements(asset: AssetSpec, intent: ResolvedCreativeIntent): AssetSpec {
  let scene = asset.scene;
  let props = [...asset.props];
  if (!intent.creativeDegreesOfFreedom.allowWaterOrLiquidAccents) {
    scene = scene.replace(RESTRICTED_WATER_PHRASE, 'clean dry studio stone');
    props = props.filter(p => !RESTRICTED_WATER_PHRASE.test(p));
  }
  if (!intent.creativeDegreesOfFreedom.allowBotanicalAccents) {
    scene = scene.replace(RESTRICTED_BOTANICAL_PHRASE, 'clean architectural plane');
    props = props.filter(p => !RESTRICTED_BOTANICAL_PHRASE.test(p));
  }
  return { ...asset, scene: scene.replace(/\s+/g, ' ').trim().slice(0, 400), props };
}

function diversifyDuplicatedSlot(options: {
  readonly asset: AssetSpec;
  readonly slotIndex: number;
  readonly currentConcepts: readonly CreativeConcept[];
  readonly context: CreativeContext;
  readonly theme: ThemeVisualDna;
  readonly intent: ResolvedCreativeIntent;
  readonly availableRoles: ReadonlySet<ReferenceRole>;
}): { readonly asset: AssetSpec; readonly concept: CreativeConcept } | null {
  const subject = deriveProductSubject(options.context);
  const candidates = buildConceptCandidatesForRole({
    requestedRole: options.asset.requestedRole,
    effectiveRole: options.asset.effectiveRole,
    subject,
    theme: options.theme,
    intent: options.intent,
    availableRoles: options.availableRoles,
  });
  const others = options.currentConcepts.filter((_, idx) => idx !== options.slotIndex);
  if (candidates.length === 0) return null;

  const best = [...candidates].sort((left, right) => {
    const leftMin = others.length === 0 ? 1 : Math.min(...others.map(o => computePairwiseConceptDistance(o, left).normalizedDistance));
    const rightMin = others.length === 0 ? 1 : Math.min(...others.map(o => computePairwiseConceptDistance(o, right).normalizedDistance));
    if (Math.abs(rightMin - leftMin) > 1e-6) return rightMin - leftMin;
    return left.conceptId.localeCompare(right.conceptId);
  })[0];

  const projected = projectConceptToAssetSpec(
    { ...best, slotId: options.asset.slotId },
    subject,
    options.intent.evidenceConstraints.packagingInsidePrimaryOnly,
  );
  return { asset: projected, concept: { ...best, slotId: options.asset.slotId } };
}

/**
 * Deterministically applies bounded repair (max 2 attempts) ONLY for safely repairable
 * creative duplication or optional restricted decorative elements, then revalidates the entire campaign.
 * Hard identity, evidence, fallback, or contradictory user-intent failures are NEVER silently repaired.
 */
export function repairCampaignPlan(input: RepairCampaignPlanInput): PlanRepairResult {
  const initialValidation =
    input.initialValidation
    ?? validateCampaignPlan({
      plan: input.plan,
      context: input.context,
      eligibility: input.eligibility,
      intent: input.intent,
      concepts: input.concepts,
      planSource: input.planSource,
    });

  const initialConcepts = input.concepts
    ?? input.plan.assets.map(a => extractConceptFromAssetSpec(a, input.plan.theme.themeId));

  // Hard failures (identity mismatch, fabricated packaging/texture, stale evidence, hard conflicts) are NEVER auto-repaired.
  if (!initialValidation.repairEligible || initialValidation.hardFailures.length > 0) {
    return freeze({
      repaired: false,
      attemptsUsed: 0,
      originalPlan: input.plan,
      finalPlan: input.plan,
      finalConcepts: initialConcepts,
      actions: [],
      initialValidation,
      finalValidation: initialValidation,
    });
  }

  const workingPlan: CampaignPlan = structuredClone(input.plan);
  const workingConcepts: CreativeConcept[] = [...initialConcepts];
  let currentValidation = initialValidation;
  const actions: PlanRepairAction[] = [];
  let attemptsUsed = 0;

  while (attemptsUsed < MAX_PLAN_REPAIR_ATTEMPTS && currentValidation.repairEligible) {
    attemptsUsed += 1;
    let mutated = false;

    for (const warning of currentValidation.warnings) {
      if (!warning.repairEligible || !warning.slotId) continue;
      const slotIdx = workingPlan.assets.findIndex(a => a.slotId === warning.slotId);
      if (slotIdx < 0) continue;

      if (warning.code === 'USER_RESTRICTION_VIOLATED') {
        const cleaned = stripRestrictedDecorativeElements(workingPlan.assets[slotIdx], input.intent);
        workingPlan.assets[slotIdx] = cleaned;
        workingConcepts[slotIdx] = extractConceptFromAssetSpec(cleaned, workingPlan.theme.themeId);
        actions.push(freeze({
          attempt: attemptsUsed,
          slotId: cleaned.slotId,
          reasonCode: warning.code,
          description: 'Removed optional decorative element violating explicit user restriction.',
        }));
        mutated = true;
      } else if (warning.code === 'EXACT_DUPLICATE_CONCEPT' || warning.code === 'NEAR_DUPLICATE_CONCEPT') {
        const replacement = diversifyDuplicatedSlot({
          asset: workingPlan.assets[slotIdx],
          slotIndex: slotIdx,
          currentConcepts: workingConcepts,
          context: input.context,
          theme: input.theme,
          intent: input.intent,
          availableRoles: input.availableRoles,
        });
        if (replacement) {
          workingPlan.assets[slotIdx] = replacement.asset;
          workingConcepts[slotIdx] = replacement.concept;
          actions.push(freeze({
            attempt: attemptsUsed,
            slotId: replacement.asset.slotId,
            reasonCode: warning.code,
            description: `Replaced duplicated concept with distinct evidence-compatible candidate (${replacement.concept.visualMechanism}).`,
          }));
          mutated = true;
        }
      }
    }

    if (!mutated) break;

    currentValidation = validateCampaignPlan({
      plan: workingPlan,
      context: input.context,
      eligibility: input.eligibility,
      intent: input.intent,
      concepts: workingConcepts,
      planSource: input.planSource,
    });
  }

  return freeze({
    repaired: actions.length > 0,
    attemptsUsed,
    originalPlan: input.plan,
    finalPlan: workingPlan,
    finalConcepts: workingConcepts,
    actions,
    initialValidation,
    finalValidation: currentValidation,
  });
}
