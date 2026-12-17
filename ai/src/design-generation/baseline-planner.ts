import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import { getBaselineThemeProfile } from './baseline-themes';
import { designDigest, validateDesign, type AssetSpec } from './contract';
import {
  buildAdaptiveAssetSpec,
  cleanDesignText,
  deriveProductSubject,
} from './planning/adaptive-role-policy';
import {
  evaluateBaselineEligibility,
  validateEligibilityAndFallbacks,
  type BaselineEligibilityInput,
  type BaselineEligibilityResult,
  type DesignWireEligibility,
  type DesignWireEligibilityReason,
  type DesignWireRoleAssignment,
  type RequestedRole,
} from './planning/eligibility-policy';
import {
  assessReferenceEvidence,
  type EvidenceProvenanceKind,
  type ReferenceAdvisoryCode,
  type ReferenceCoverageTier,
  type ReferenceEvidenceAssessment,
  type ReferenceQualityAdvisory,
  type ReferenceRole,
} from './planning/reference-evidence';

export type CreativeContext = components['schemas']['CreativeContext'];
export type CampaignPlan = components['schemas']['CampaignPlan'];
export type CampaignPlannerResult = components['schemas']['CampaignPlannerResult'];
export type InvocationEvidence = components['schemas']['InvocationEvidence'];

export {
  assessReferenceEvidence,
  evaluateBaselineEligibility,
  type BaselineEligibilityInput,
  type BaselineEligibilityResult,
  type DesignWireEligibility,
  type DesignWireEligibilityReason,
  type DesignWireRoleAssignment,
  type EvidenceProvenanceKind,
  type ReferenceAdvisoryCode,
  type ReferenceCoverageTier,
  type ReferenceEvidenceAssessment,
  type ReferenceQualityAdvisory,
  type ReferenceRole,
  type RequestedRole,
};

export interface BaselineCampaignPlanInput {
  context: CreativeContext;
  eligibility: BaselineEligibilityResult | DesignWireEligibility;
  acknowledgedFallbackRoles: readonly RequestedRole[];
  availableRoles?: readonly ReferenceRole[];
  evidence?: ReferenceEvidenceAssessment;
  executionId?: string;
  startedAt?: string;
}

function unwrapEligibility(input: BaselineEligibilityResult | DesignWireEligibility): {
  readonly eligibility: DesignWireEligibility;
  readonly availableRoles?: readonly ReferenceRole[];
  readonly evidence?: ReferenceEvidenceAssessment;
} {
  if ('eligibility' in input) {
    return {
      eligibility: input.eligibility,
      availableRoles: input.availableRoles,
      evidence: input.evidence,
    };
  }
  return { eligibility: input };
}

function buildBaselineProvenance(params: {
  context: CreativeContext;
  plan: CampaignPlan;
  eligibilityDigest: string;
  acknowledged: ReadonlySet<RequestedRole>;
  roleSet: ReadonlySet<ReferenceRole>;
  executionId?: string;
  startedAt?: string;
}): InvocationEvidence {
  const inputDigest = designDigest({
    generationId: params.context.generationId,
    snapshotDigest: params.context.snapshotDigest,
    themeId: params.context.settings.themeId,
    eligibilityDigest: params.eligibilityDigest,
    acknowledgedFallbackRoles: [...params.acknowledged].sort(),
    availableRoles: [...params.roleSet].sort(),
  });
  return validateDesign<InvocationEvidence>('InvocationEvidence', {
    executionId: params.executionId ?? `baseline-plan-${inputDigest.slice(0, 24)}`,
    provider: 'baseline',
    model: 'deterministic-six-theme-planner',
    modelRevision: 'baseline-planner.v1',
    adapterVersion: 'design-baseline-planner.v1',
    templateVersion: 'design-six-theme-templates.v1',
    inputDigest,
    outputDigest: designDigest(params.plan),
    startedAt: params.startedAt ?? params.context.profile.confirmedAt ?? params.context.profile.provenance.createdAt,
    latencyMs: 0,
    simulated: true,
    configurationVersion: 'design-baseline-planner.v1',
  });
}

/**
 * Deterministically builds a schema-valid CampaignPlan and honest baseline InvocationEvidence
 * interchangeable with a future LLM Campaign Planner output.
 */
export function buildBaselineCampaignPlan(input: BaselineCampaignPlanInput): CampaignPlannerResult {
  const context = validateDesign<CreativeContext>('CreativeContext', input.context);
  const theme = getBaselineThemeProfile(context.settings.themeId);
  const { eligibility, availableRoles: fromResult, evidence: fromEvidence } = unwrapEligibility(input.eligibility);
  const acknowledged = validateEligibilityAndFallbacks(
    eligibility,
    context.settings.requestedRoles,
    input.acknowledgedFallbackRoles,
  );

  const roleSet = new Set<ReferenceRole>(input.availableRoles ?? fromResult ?? ['FRONT']);
  const evidence = input.evidence ?? fromEvidence;
  const subject = deriveProductSubject(context);
  const brand = cleanDesignText(context.profile.facts.brand);
  const name = cleanDesignText(context.profile.facts.name);

  const assets: AssetSpec[] = eligibility.assignments.map(assignment => {
    if (assignment.effectiveRole === null) {
      throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, [assignment.requestedRole]);
    }
    return buildAdaptiveAssetSpec({
      requestedRole: assignment.requestedRole,
      effectiveRole: assignment.effectiveRole,
      subject,
      theme,
      availableRoles: roleSet,
      evidence,
    });
  });

  const concept = cleanDesignText(
    `${theme.conceptLead} for ${brand} ${name}, preserving authentic product appearance across ${assets.length} distinct campaign ${assets.length === 1 ? 'shot' : 'shots'}.`,
  ).slice(0, 600);

  const plan = validateDesign<CampaignPlan>('CampaignPlan', {
    generationId: context.generationId,
    concept,
    theme: structuredClone(theme.spec),
    assets,
  });

  const provenance = buildBaselineProvenance({
    context,
    plan,
    eligibilityDigest: eligibility.digest,
    acknowledged,
    roleSet,
    executionId: input.executionId,
    startedAt: input.startedAt,
  });

  return freeze(
    validateDesign<CampaignPlannerResult>('CampaignPlannerResult', structuredClone({ plan, provenance })),
  );
}
