import { freeze } from '../../generation-preparation/generation-spec';
import { designDigest, validateDesign, type AssetSpec, type CompilerInput } from '../contract';
import { isCanonicalThemeId } from '../theme-dna';

type CampaignPlan = CompilerInput['plan'];
import type { CreativeContext, RequestedRole } from './adaptive-role-policy';
import { extractConceptFromAssetSpec, type CreativeConcept } from './creative-concept';
import type { ResolvedCreativeIntent } from './creative-intent';
import { evaluateCampaignDiversity, type CampaignDiversityReport } from './diversity-evaluator';
import type { DesignWireEligibility } from './eligibility-policy';

export type ValidationSeverity = 'HARD_FAILURE' | 'WARNING' | 'ADVISORY';

export type ValidationCode =
  | 'CONTRACT_SCHEMA_INVALID'
  | 'THEME_INVALID'
  | 'REQUESTED_ROLE_MISMATCH'
  | 'DUPLICATE_SLOT_ID'
  | 'INVALID_FALLBACK_ROLE'
  | 'STALE_EVIDENCE_REJECTED'
  | 'FABRICATED_PACKAGING'
  | 'FABRICATED_TEXTURE'
  | 'UNSUPPORTED_HUMAN_INTERACTION'
  | 'UNSUPPORTED_UNSEEN_GEOMETRY'
  | 'CONTRADICTORY_SCENE_DIRECTIONS'
  | 'EXACT_DUPLICATE_CONCEPT'
  | 'NEAR_DUPLICATE_CONCEPT'
  | 'REPEATED_VISUAL_MECHANISM'
  | 'USER_RESTRICTION_VIOLATED'
  | 'HARD_INTENT_CONFLICT'
  | 'PRODUCT_IDENTITY_COLOR_OVERRIDE'
  | 'UNREQUESTED_PRODUCT_DUPLICATION';

export interface CampaignValidationFinding {
  readonly code: ValidationCode;
  readonly severity: ValidationSeverity;
  readonly slotId: string | null;
  readonly message: string;
  readonly repairEligible: boolean;
  readonly evidenceConflict: boolean;
}

export interface CampaignValidationResult {
  readonly valid: boolean;
  readonly planSource: 'BASELINE' | 'EXTERNAL';
  readonly hardFailures: readonly CampaignValidationFinding[];
  readonly warnings: readonly CampaignValidationFinding[];
  readonly advisories: readonly CampaignValidationFinding[];
  readonly affectedSlots: readonly string[];
  readonly evidenceConflicts: readonly CampaignValidationFinding[];
  readonly diversityReport: CampaignDiversityReport;
  readonly repairEligible: boolean;
  readonly validationProvenance: {
    readonly validatorVersion: string;
    readonly planDigest: string;
    readonly intentConsistent: boolean;
  };
}

export interface ValidateCampaignPlanInput {
  readonly plan: CampaignPlan;
  readonly context: CreativeContext;
  readonly eligibility: DesignWireEligibility;
  readonly intent: ResolvedCreativeIntent;
  readonly concepts?: readonly CreativeConcept[];
  readonly planSource: 'BASELINE' | 'EXTERNAL';
}

const VALIDATOR_VERSION = 'design-campaign-validator.v1';
const CARTON_MENTION = /\b(?:retail carton|outer carton|packaging box|retail box|product packaging)\b/i;
const TEXTURE_SWATCH_MENTION = /\b(?:formula swatch|texture swatch|cream smear|serum swipe|cream swatch|gel swipe)\b/i;
const HUMAN_HAND_MENTION = /\b(?:held in hand|hand holding|model holding|person holding|fingers gripping|human hand)\b/i;
const HAND_FREE_MENTION = /\b(?:hand[- ]free|no hands|without hands)\b/i;
const UNSEEN_BACK_MENTION = /\b(?:rear label|back label|back view|rear ingredients panel|360-degree view)\b/i;
const COLOR_OVERRIDE_MENTION = /\b(?:recolor(?:ed)? (?:bottle|jar|tube|compact|product)|change (?:product|container|label) color|tint(?:ed)? (?:label|packaging))\b/i;
const WATER_MENTION = /\b(?:water droplets?|splash|splashing water|wet droplets?|liquid ripples?)\b/i;
const BOTANICAL_MENTION = /\b(?:botanical foliage|green leaves|flowers?|petals?|plant stems?)\b/i;

function checkStructuralCorrectness(
  plan: CampaignPlan,
  eligibility: DesignWireEligibility,
  findings: CampaignValidationFinding[],
): void {
  try {
    validateDesign<CampaignPlan>('CampaignPlan', plan);
  } catch {
    findings.push(freeze({
      code: 'CONTRACT_SCHEMA_INVALID',
      severity: 'HARD_FAILURE',
      slotId: null,
      message: 'CampaignPlan failed canonical schema validation.',
      repairEligible: false,
      evidenceConflict: false,
    }));
  }
  if (!isCanonicalThemeId(plan.theme?.themeId)) {
    findings.push(freeze({
      code: 'THEME_INVALID',
      severity: 'HARD_FAILURE',
      slotId: null,
      message: `Unsupported theme identifier: ${String(plan.theme?.themeId)}.`,
      repairEligible: false,
      evidenceConflict: false,
    }));
  }
  const seenSlots = new Set<string>();
  for (const asset of plan.assets) {
    if (seenSlots.has(asset.slotId)) {
      findings.push(freeze({
        code: 'DUPLICATE_SLOT_ID',
        severity: 'HARD_FAILURE',
        slotId: asset.slotId,
        message: `Duplicate slotId detected: ${asset.slotId}.`,
        repairEligible: false,
        evidenceConflict: false,
      }));
    }
    seenSlots.add(asset.slotId);
    const isFallback = asset.requestedRole !== asset.effectiveRole;
    if (isFallback && !(asset.requestedRole === 'packaging' && asset.effectiveRole === 'alternate-hero')) {
      findings.push(freeze({
        code: 'INVALID_FALLBACK_ROLE',
        severity: 'HARD_FAILURE',
        slotId: asset.slotId,
        message: `Unsupported role fallback ${asset.requestedRole} -> ${asset.effectiveRole}.`,
        repairEligible: false,
        evidenceConflict: false,
      }));
    }
  }
  if (plan.assets.length !== eligibility.assignments.length) {
    findings.push(freeze({
      code: 'REQUESTED_ROLE_MISMATCH',
      severity: 'HARD_FAILURE',
      slotId: null,
      message: `Plan asset count (${plan.assets.length}) does not match requested assignments (${eligibility.assignments.length}).`,
      repairEligible: false,
      evidenceConflict: false,
    }));
  }
}

function checkAssetEvidenceAndIdentity(
  asset: AssetSpec,
  intent: ResolvedCreativeIntent,
  productName: string,
  findings: CampaignValidationFinding[],
): void {
  const fullText = `${asset.scene} ${asset.framing} ${asset.lighting} ${asset.props.join(' ')}`;
  const objectNames = asset.requiredObjects.map(o => o.name).join(' ');
  const combined = `${fullText} ${objectNames}`;
  const ev = intent.evidenceConstraints;

  if (!ev.hasPackagingEvidence && asset.effectiveRole !== 'alternate-hero' && CARTON_MENTION.test(combined)) {
    findings.push(freeze({
      code: 'FABRICATED_PACKAGING',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Asset depicts retail packaging or carton without verified packaging evidence.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (!ev.hasPackagingEvidence && asset.effectiveRole === 'alternate-hero' && /\b(?:beside|with)\s+(?:its\s+)?(?:retail|outer)\s+(?:box|carton)\b/i.test(combined)) {
    findings.push(freeze({
      code: 'FABRICATED_PACKAGING',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Alternate Hero fallback must not depict a fabricated retail box or carton.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (!ev.hasTextureEvidence && TEXTURE_SWATCH_MENTION.test(combined)) {
    findings.push(freeze({
      code: 'FABRICATED_TEXTURE',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Asset depicts a formula texture swatch without verified texture evidence.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (!intent.creativeDegreesOfFreedom.allowHumanInteraction && HUMAN_HAND_MENTION.test(fullText)) {
    findings.push(freeze({
      code: 'UNSUPPORTED_HUMAN_INTERACTION',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Asset specifies human hand interaction without verified human-scale evidence or against hand-free restriction.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (ev.singleReferenceOnly && UNSEEN_BACK_MENTION.test(fullText) && !/\b(?:without|avoid|no)\b[^.]*\b(?:back|rear)\b/i.test(fullText)) {
    findings.push(freeze({
      code: 'UNSUPPORTED_UNSEEN_GEOMETRY',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Single-reference asset requests depiction of unseen rear or back label geometry.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (HAND_FREE_MENTION.test(fullText) && HUMAN_HAND_MENTION.test(fullText)) {
    findings.push(freeze({
      code: 'CONTRADICTORY_SCENE_DIRECTIONS',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Asset scene mixes hand-free instructions with explicit human hand holding.',
      repairEligible: false,
      evidenceConflict: false,
    }));
  }
  if (COLOR_OVERRIDE_MENTION.test(fullText)) {
    findings.push(freeze({
      code: 'PRODUCT_IDENTITY_COLOR_OVERRIDE',
      severity: 'HARD_FAILURE',
      slotId: asset.slotId,
      message: 'Asset scene attempts to recolor or tint confirmed product container or label.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  if (!intent.hardUserRequirements.allowMultipleProductInstances) {
    const primaryObj = asset.requiredObjects.find(obj => obj.count > 1 && obj.name.toLowerCase().includes(productName.split(' ')[0].toLowerCase()))
      ?? asset.requiredObjects.find(obj => obj.count > 1);
    if (primaryObj) {
      findings.push(freeze({
        code: 'UNREQUESTED_PRODUCT_DUPLICATION',
        severity: 'HARD_FAILURE',
        slotId: asset.slotId,
        message: `Asset duplicates object "${primaryObj.name}" (count=${primaryObj.count}) without user authorization.`,
        repairEligible: false,
        evidenceConflict: true,
      }));
    }
  }
  if (!intent.creativeDegreesOfFreedom.allowWaterOrLiquidAccents && WATER_MENTION.test(fullText)) {
    findings.push(freeze({
      code: 'USER_RESTRICTION_VIOLATED',
      severity: 'WARNING',
      slotId: asset.slotId,
      message: 'Optional scene text or props include water/liquid elements restricted by user.',
      repairEligible: true,
      evidenceConflict: false,
    }));
  }
  if (!intent.creativeDegreesOfFreedom.allowBotanicalAccents && BOTANICAL_MENTION.test(fullText)) {
    findings.push(freeze({
      code: 'USER_RESTRICTION_VIOLATED',
      severity: 'WARNING',
      slotId: asset.slotId,
      message: 'Optional scene text or props include botanical elements restricted by user.',
      repairEligible: true,
      evidenceConflict: false,
    }));
  }
}

/** Validates any Baseline or External LLM CampaignPlan against contract, evidence, identity, user intent, and diversity policies. */
export function validateCampaignPlan(input: ValidateCampaignPlanInput): CampaignValidationResult {
  const findings: CampaignValidationFinding[] = [];
  checkStructuralCorrectness(input.plan, input.eligibility, findings);

  if (input.intent.evidenceConstraints.staleEvidenceRejected) {
    findings.push(freeze({
      code: 'STALE_EVIDENCE_REJECTED',
      severity: 'HARD_FAILURE',
      slotId: null,
      message: 'Campaign relies on stale visual evidence that was rejected by input revision/digest checks.',
      repairEligible: false,
      evidenceConflict: true,
    }));
  }
  for (const conflict of input.intent.conflicts) {
    if (conflict.severity === 'HARD' && conflict.code === 'RESTRICTION_CONFLICTS_WITH_REQUIREMENT') {
      findings.push(freeze({
        code: 'HARD_INTENT_CONFLICT',
        severity: 'HARD_FAILURE',
        slotId: null,
        message: conflict.message,
        repairEligible: false,
        evidenceConflict: false,
      }));
    }
  }

  for (const asset of input.plan.assets) {
    checkAssetEvidenceAndIdentity(asset, input.intent, input.context.profile.facts.name, findings);
  }

  const concepts = input.concepts ?? input.plan.assets.map(a => extractConceptFromAssetSpec(a, input.plan.theme.themeId));
  const diversityReport = evaluateCampaignDiversity(concepts, {
    intentionalConsistency: input.intent.hardUserRequirements.intentionalConsistency,
  });

  if (!input.intent.hardUserRequirements.intentionalConsistency) {
    for (const [left, right] of diversityReport.exactDuplicatePairs) {
      findings.push(freeze({
        code: 'EXACT_DUPLICATE_CONCEPT',
        severity: 'WARNING',
        slotId: right,
        message: `Slot "${right}" duplicates the structured concept of slot "${left}".`,
        repairEligible: true,
        evidenceConflict: false,
      }));
    }
    for (const [left, right] of diversityReport.nearDuplicatePairs) {
      findings.push(freeze({
        code: 'NEAR_DUPLICATE_CONCEPT',
        severity: 'WARNING',
        slotId: right,
        message: `Slot "${right}" is a near-duplicate of slot "${left}" with superficial variation only.`,
        repairEligible: true,
        evidenceConflict: false,
      }));
    }
    if (diversityReport.slotCount > 1 && diversityReport.uniqueVisualMechanisms < diversityReport.slotCount) {
      findings.push(freeze({
        code: 'REPEATED_VISUAL_MECHANISM',
        severity: 'ADVISORY',
        slotId: null,
        message: `Repeated visual mechanisms detected (${diversityReport.uniqueVisualMechanisms}/${diversityReport.slotCount} unique).`,
        repairEligible: true,
        evidenceConflict: false,
      }));
    }
  }

  const hardFailures = findings.filter(f => f.severity === 'HARD_FAILURE');
  const warnings = findings.filter(f => f.severity === 'WARNING');
  const advisories = findings.filter(f => f.severity === 'ADVISORY');
  const evidenceConflicts = findings.filter(f => f.evidenceConflict);
  const affectedSlots = [...new Set(findings.map(f => f.slotId).filter((s): s is string => s !== null))];
  const hasRepairable = findings.some(f => f.repairEligible);

  return freeze({
    valid: hardFailures.length === 0,
    planSource: input.planSource,
    hardFailures,
    warnings,
    advisories,
    affectedSlots,
    evidenceConflicts,
    diversityReport,
    repairEligible: hardFailures.length === 0 && hasRepairable,
    validationProvenance: {
      validatorVersion: VALIDATOR_VERSION,
      planDigest: designDigest(input.plan),
      intentConsistent: input.intent.hardUserRequirements.intentionalConsistency,
    },
  });
}

export type { RequestedRole };
