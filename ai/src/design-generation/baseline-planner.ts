import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import { freeze, GenerationError } from '../generation-preparation/generation-spec';
import { getBaselineThemeProfile } from './baseline-themes';
import { designDigest, validateDesign, type AssetSpec, type WorkerProfile } from './contract';
import type { ValidatedProductEvidencePool } from './evidence/evidence-pool';
import {
  resolveAssetCreativeDirection,
  type AssetCreativeDirection,
} from './planning/asset-creative-direction';
import {
  cleanDesignText,
  deriveProductSubject,
} from './planning/adaptive-role-policy';
import {
  buildConceptCandidatesForRole,
  projectConceptToAssetSpec,
  type CreativeConcept,
} from './planning/creative-concept';
import {
  resolveCreativeIntent,
  type ResolvedCreativeIntent,
  type UserCreativePreferences,
} from './planning/creative-intent';
import {
  selectDiverseCampaignConcepts,
  type CampaignDiversityReport,
} from './planning/diversity-evaluator';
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
  resolveAssetCreativeDirection,
  type AssetCreativeDirection,
  type BaselineEligibilityInput,
  type BaselineEligibilityResult,
  type CampaignDiversityReport,
  type CreativeConcept,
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
  type ResolvedCreativeIntent,
  type UserCreativePreferences,
};

export interface BaselineCampaignPlanInput {
  context: CreativeContext;
  eligibility: BaselineEligibilityResult | DesignWireEligibility;
  acknowledgedFallbackRoles: readonly RequestedRole[];
  availableRoles?: readonly ReferenceRole[];
  evidence?: ReferenceEvidenceAssessment;
  evidencePool?: ValidatedProductEvidencePool;
  profile?: WorkerProfile;
  userIntent?: UserCreativePreferences;
  executionId?: string;
  startedAt?: string;
}

export interface DiverseBaselinePlanBundle {
  readonly plan: CampaignPlan;
  readonly provenance: InvocationEvidence;
  readonly intent: ResolvedCreativeIntent;
  readonly selectedConcepts: readonly CreativeConcept[];
  readonly diversityReport: CampaignDiversityReport;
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
  userIntent?: UserCreativePreferences;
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
    ...(params.userIntent ? { userIntent: params.userIntent } : {}),
  });
  return validateDesign<InvocationEvidence>('InvocationEvidence', {
    executionId: params.executionId ?? `baseline-plan-${inputDigest.slice(0, 24)}`,
    provider: 'baseline',
    model: 'deterministic-six-theme-planner',
    modelRevision: 'baseline-planner.v2',
    adapterVersion: 'design-baseline-planner.v2',
    templateVersion: 'design-six-theme-diverse-concepts.v2',
    inputDigest,
    outputDigest: designDigest(params.plan),
    startedAt: params.startedAt ?? params.context.profile.confirmedAt ?? params.context.profile.provenance.createdAt,
    latencyMs: 0,
    simulated: true,
    configurationVersion: 'design-baseline-planner.v2',
  });
}

/**
 * Full P03 diversity-aware baseline planning returning the validated CampaignPlan,
 * InvocationEvidence, ResolvedCreativeIntent, selected CreativeConcepts, and CampaignDiversityReport.
 */
export function planDiverseBaselineCampaign(input: BaselineCampaignPlanInput): DiverseBaselinePlanBundle {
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
  const intent = resolveCreativeIntent({
    context,
    theme: theme.dna,
    availableRoles: roleSet,
    acknowledgedFallbackRoles: input.acknowledgedFallbackRoles,
    evidence,
    evidencePool: input.evidencePool,
    profile: input.profile,
    userIntent: input.userIntent,
  });

  const subject = deriveProductSubject(context);
  const brand = cleanDesignText(context.profile.facts.brand);
  const name = cleanDesignText(context.profile.facts.name);

  const candidatesBySlot = eligibility.assignments.map(assignment => {
    if (assignment.effectiveRole === null) {
      throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, [assignment.requestedRole]);
    }
    return buildConceptCandidatesForRole({
      requestedRole: assignment.requestedRole,
      effectiveRole: assignment.effectiveRole,
      subject,
      theme: theme.dna,
      intent,
      availableRoles: roleSet,
    });
  });

  const { selected, diversityReport } = selectDiverseCampaignConcepts({ candidatesBySlot, intent });
  const assets: AssetSpec[] = selected.map(concept =>
    projectConceptToAssetSpec(concept, subject, intent.evidenceConstraints.packagingInsidePrimaryOnly),
  );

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
    userIntent: input.userIntent,
    executionId: input.executionId,
    startedAt: input.startedAt,
  });

  return freeze({
    plan: structuredClone(plan),
    provenance: structuredClone(provenance),
    intent,
    selectedConcepts: selected,
    diversityReport,
  });
}

/**
 * Backward-compatible contract-validated entrypoint returning CampaignPlannerResult ({ plan, provenance })
 * interchangeable with a future external LLM Campaign Planner.
 */
export function buildBaselineCampaignPlan(input: BaselineCampaignPlanInput): CampaignPlannerResult {
  const bundle = planDiverseBaselineCampaign(input);
  return freeze(
    validateDesign<CampaignPlannerResult>('CampaignPlannerResult', structuredClone({
      plan: bundle.plan,
      provenance: bundle.provenance,
    })),
  );
}
