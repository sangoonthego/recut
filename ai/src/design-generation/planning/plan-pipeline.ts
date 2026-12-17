import { GenerationError } from '../../generation-preparation/generation-spec';
import {
  planDiverseBaselineCampaign,
  type BaselineEligibilityResult,
  type CampaignDiversityReport,
  type CampaignPlan,
  type CreativeConcept,
  type CreativeContext,
  type InvocationEvidence,
  type RequestedRole,
  type ResolvedCreativeIntent,
  type UserCreativePreferences,
} from '../baseline-planner';
import { validateDesign, type WorkerProfile } from '../contract';
import type { ValidatedProductEvidencePool } from '../evidence/evidence-pool';
import { getThemeVisualDna } from '../theme-dna';
import { validateCampaignPlan, type CampaignValidationResult } from './campaign-validator';
import { extractConceptFromAssetSpec } from './creative-concept';
import { resolveCreativeIntent } from './creative-intent';
import { repairCampaignPlan, type PlanRepairResult } from './plan-repair';

export interface ResolveAndValidatePlanInput {
  readonly context: CreativeContext;
  readonly plan?: CampaignPlan;
  readonly profile: WorkerProfile;
  readonly eligibilityResult: BaselineEligibilityResult;
  readonly acknowledgedFallbackRoles: readonly RequestedRole[];
  readonly evidencePool?: ValidatedProductEvidencePool;
  readonly userIntent?: UserCreativePreferences;
  readonly enableBoundedRepair?: boolean;
  readonly executionId?: string;
  readonly startedAt?: string;
}

export interface ResolvedValidatedPlanBundle {
  readonly plan: CampaignPlan;
  readonly planningProvenance: InvocationEvidence | null;
  readonly creativeIntent: ResolvedCreativeIntent;
  readonly selectedConcepts: readonly CreativeConcept[];
  readonly diversityReport: CampaignDiversityReport;
  readonly campaignValidation: CampaignValidationResult;
  readonly repairReport: PlanRepairResult;
}

/**
 * Shared baseline/external plan resolution, P03 campaign validation, and bounded repair pipeline.
 * Extracted cleanly from prepare-campaign.ts to preserve single-responsibility maintainability.
 */
export function resolveAndValidateCampaignPlan(
  options: ResolveAndValidatePlanInput,
): ResolvedValidatedPlanBundle {
  const { context, profile, eligibilityResult, acknowledgedFallbackRoles } = options;
  const themeDna = getThemeVisualDna(context.settings.themeId);
  const roleSet = new Set(eligibilityResult.availableRoles);
  const planSource: 'BASELINE' | 'EXTERNAL' = options.plan === undefined ? 'BASELINE' : 'EXTERNAL';

  let plan: CampaignPlan;
  let planningProvenance: InvocationEvidence | null;
  let creativeIntent: ResolvedCreativeIntent;
  let concepts: readonly CreativeConcept[];

  if (options.plan === undefined) {
    const bundle = planDiverseBaselineCampaign({
      context,
      eligibility: eligibilityResult,
      acknowledgedFallbackRoles,
      evidencePool: options.evidencePool,
      profile,
      userIntent: options.userIntent,
      executionId: options.executionId,
      startedAt: options.startedAt,
    });
    plan = bundle.plan;
    planningProvenance = bundle.provenance;
    creativeIntent = bundle.intent;
    concepts = bundle.selectedConcepts;
  } else {
    plan = validateDesign<CampaignPlan>('CampaignPlan', structuredClone(options.plan));
    if (eligibilityResult.hasIneligible) {
      const reasons = eligibilityResult.eligibility.assignments
        .filter(entry => entry.status === 'INELIGIBLE')
        .map(entry => `${entry.requestedRole}:${entry.reason}`);
      throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, reasons);
    }
    const planMatchesEligibility =
      plan.assets.length === eligibilityResult.eligibility.assignments.length
      && plan.assets.every((asset, index) => {
        const assigned = eligibilityResult.eligibility.assignments[index];
        return asset.requestedRole === assigned.requestedRole && asset.effectiveRole === assigned.effectiveRole;
      });
    if (!planMatchesEligibility) throw new GenerationError('DESIGN_PLAN_MISMATCH');
    creativeIntent = resolveCreativeIntent({
      context,
      theme: themeDna,
      availableRoles: roleSet,
      acknowledgedFallbackRoles,
      evidence: eligibilityResult.evidence,
      evidencePool: options.evidencePool,
      profile,
      userIntent: options.userIntent,
    });
    concepts = plan.assets.map(asset => extractConceptFromAssetSpec(asset, plan.theme.themeId));
    planningProvenance = null;
  }

  const initialValidation = validateCampaignPlan({
    plan,
    context,
    eligibility: eligibilityResult.eligibility,
    intent: creativeIntent,
    concepts,
    planSource,
  });

  if (!initialValidation.valid) {
    throw new GenerationError(
      'DESIGN_CAMPAIGN_VALIDATION_FAILED',
      false,
      initialValidation.hardFailures.map(f => `${f.slotId ?? 'campaign'}:${f.code}`),
    );
  }

  const repairReport = (options.enableBoundedRepair ?? true) && initialValidation.repairEligible
    ? repairCampaignPlan({
      plan,
      context,
      eligibility: eligibilityResult.eligibility,
      intent: creativeIntent,
      theme: themeDna,
      availableRoles: roleSet,
      planSource,
      concepts,
      initialValidation,
    })
    : {
      repaired: false,
      attemptsUsed: 0,
      originalPlan: plan,
      finalPlan: plan,
      finalConcepts: concepts,
      actions: [],
      initialValidation,
      finalValidation: initialValidation,
    };

  if (!repairReport.finalValidation.valid) {
    throw new GenerationError(
      'DESIGN_CAMPAIGN_VALIDATION_FAILED',
      false,
      repairReport.finalValidation.hardFailures.map(f => `${f.slotId ?? 'campaign'}:${f.code}`),
    );
  }

  return {
    plan: repairReport.finalPlan,
    planningProvenance,
    creativeIntent,
    selectedConcepts: repairReport.finalConcepts,
    diversityReport: repairReport.finalValidation.diversityReport,
    campaignValidation: repairReport.finalValidation,
    repairReport,
  };
}
