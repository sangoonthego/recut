import type { components } from '../../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { components as publicTypes } from '../../../../contracts/generated/public';
import { freeze, GenerationError } from '../../generation-preparation/generation-spec';
import { designDigest, validateDesign, type WorkerProfile } from '../contract';
import type { AvailableReference } from '../references';
import {
  assessReferenceEvidence,
  validateAvailableReferences,
  type ReferenceEvidenceAssessment,
  type ReferenceQualityAdvisory,
  type ReferenceRole,
} from './reference-evidence';

export type RequestedRole = components['schemas']['DesignWireRequestedRole'];
export type DesignWireEligibility = publicTypes['schemas']['DesignWireEligibility'];
export type DesignWireRoleAssignment = publicTypes['schemas']['DesignWireRoleAssignment'];
export type DesignWireEligibilityReason = publicTypes['schemas']['DesignWireEligibilityReason'];

export interface BaselineEligibilityInput {
  requestedRoles: readonly RequestedRole[];
  references: readonly AvailableReference[];
  primaryMediaId: string;
  profile: WorkerProfile;
  requestedSize?: { width: number; height: number };
}

export interface BaselineEligibilityResult {
  readonly eligibility: DesignWireEligibility;
  readonly primaryMediaId: string | null;
  readonly usableReferenceCount: number;
  readonly availableRoles: readonly ReferenceRole[];
  readonly hasIneligible: boolean;
  readonly requiredFallbackRoles: readonly RequestedRole[];
  readonly allEligibleOrFallback: boolean;
  readonly evidence: ReferenceEvidenceAssessment;
  readonly advisories: readonly ReferenceQualityAdvisory[];
}

const VALID_REQUESTED_ROLES = new Set<RequestedRole>([
  'hero', 'packaging', 'lifestyle', 'artistic', 'texture',
]);
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

function validateRequestedRoles(roles: readonly RequestedRole[]): readonly RequestedRole[] {
  if (
    !Array.isArray(roles)
    || roles.length < 1
    || roles.length > 5
    || new Set(roles).size !== roles.length
    || roles.some(role => !VALID_REQUESTED_ROLES.has(role))
  ) {
    throw new GenerationError('DESIGN_ROLES_INVALID');
  }
  return roles;
}

function ineligibleAll(
  requestedRoles: readonly RequestedRole[],
  reason: DesignWireEligibilityReason,
  evidence: ReferenceEvidenceAssessment,
): BaselineEligibilityResult {
  const assignments: DesignWireRoleAssignment[] = requestedRoles.map(requestedRole => ({
    requestedRole, effectiveRole: null, status: 'INELIGIBLE', reason,
  }));
  return freeze({
    eligibility: { digest: designDigest(assignments), assignments },
    primaryMediaId: null,
    usableReferenceCount: 0,
    availableRoles: [],
    hasIneligible: true,
    requiredFallbackRoles: [],
    allEligibleOrFallback: false,
    evidence,
    advisories: evidence.advisories,
  });
}

function resolveRoleAssignment(
  requestedRole: RequestedRole,
  canBindRole: (role: ReferenceRole) => boolean,
  hasUnboundedRole: (role: ReferenceRole) => boolean,
): DesignWireRoleAssignment {
  if (requestedRole === 'hero' || requestedRole === 'lifestyle' || requestedRole === 'artistic') {
    return { requestedRole, effectiveRole: requestedRole, status: 'ELIGIBLE' };
  }
  if (requestedRole === 'packaging') {
    if (canBindRole('PACKAGING')) return { requestedRole: 'packaging', effectiveRole: 'packaging', status: 'ELIGIBLE' };
    if (hasUnboundedRole('PACKAGING')) {
      return { requestedRole: 'packaging', effectiveRole: null, status: 'INELIGIBLE', reason: 'WORKER_CAPABILITY' };
    }
    return { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' };
  }
  if (canBindRole('TEXTURE')) return { requestedRole: 'texture', effectiveRole: 'texture', status: 'ELIGIBLE' };
  return {
    requestedRole: 'texture',
    effectiveRole: null,
    status: 'INELIGIBLE',
    reason: hasUnboundedRole('TEXTURE') ? 'WORKER_CAPABILITY' : 'MISSING_TEXTURE',
  };
}

/**
 * Evaluates hard eligibility constraints, explicit fallback requirements,
 * qualitative evidence coverage, and non-blocking quality advisories.
 */
export function evaluateBaselineEligibility(input: BaselineEligibilityInput): BaselineEligibilityResult {
  const requestedRoles = validateRequestedRoles(input.requestedRoles);
  const profile = validateDesign<WorkerProfile>('Profile', input.profile, 'worker');
  validateAvailableReferences(input.references);
  if (typeof input.primaryMediaId !== 'string' || !ID_PATTERN.test(input.primaryMediaId)) {
    throw new GenerationError('DESIGN_REFERENCE_INTEGRITY');
  }
  const pool = assessReferenceEvidence({
    references: input.references, primaryMediaId: input.primaryMediaId, profile,
  });
  const sizeSupported = input.requestedSize
    ? profile.sizes.some(s => s.width === input.requestedSize!.width && s.height === input.requestedSize!.height)
    : profile.sizes.length > 0;
  if (!sizeSupported || profile.maxReferences < 1 || profile.maxPromptBytes < 1) {
    return ineligibleAll(requestedRoles, 'WORKER_CAPABILITY', pool.assessment);
  }
  if (!pool.primary) {
    const reason = pool.primaryExceedsTotalBudget || pool.anyIdentityMatchIgnoringSize
      ? 'WORKER_CAPABILITY'
      : 'NO_IDENTITY_REFERENCE';
    return ineligibleAll(requestedRoles, reason, pool.assessment);
  }
  const assignments = requestedRoles.map(role => resolveRoleAssignment(role, pool.canBindRole, pool.hasUnboundedRole));
  const requiredFallbackRoles = assignments
    .filter((entry): entry is Extract<DesignWireRoleAssignment, { status: 'FALLBACK' }> => entry.status === 'FALLBACK')
    .map(entry => entry.requestedRole);
  const hasIneligible = assignments.some(entry => entry.status === 'INELIGIBLE');
  return freeze({
    eligibility: { digest: designDigest(assignments), assignments },
    primaryMediaId: pool.primary.metadata.mediaId,
    usableReferenceCount: pool.usable.length,
    availableRoles: pool.availableRoles,
    hasIneligible,
    requiredFallbackRoles,
    allEligibleOrFallback: !hasIneligible,
    evidence: pool.assessment,
    advisories: pool.assessment.advisories,
  });
}

export function validateEligibilityAndFallbacks(
  eligibility: DesignWireEligibility,
  requested: readonly RequestedRole[],
  acknowledgedFallbackRoles: readonly RequestedRole[],
): ReadonlySet<RequestedRole> {
  if (!eligibility || !Array.isArray(eligibility.assignments) || eligibility.digest !== designDigest(eligibility.assignments)) {
    throw new GenerationError('DESIGN_ELIGIBILITY_DIGEST_MISMATCH');
  }
  if (
    eligibility.assignments.length !== requested.length
    || eligibility.assignments.some((entry, index) => entry.requestedRole !== requested[index])
  ) {
    throw new GenerationError('DESIGN_ELIGIBILITY_MISMATCH');
  }
  const ineligible = eligibility.assignments.filter(entry => entry.status === 'INELIGIBLE');
  if (ineligible.length > 0) {
    throw new GenerationError('DESIGN_ROLE_INELIGIBLE', false, ineligible.map(e => `${e.requestedRole}:${e.reason}`));
  }
  const acknowledged = new Set<RequestedRole>(acknowledgedFallbackRoles);
  const fallbackRoles = new Set<RequestedRole>();
  for (const assignment of eligibility.assignments) {
    if (assignment.status === 'FALLBACK') {
      fallbackRoles.add(assignment.requestedRole);
      if (!acknowledged.has(assignment.requestedRole)) {
        throw new GenerationError('DESIGN_FALLBACK_NOT_ACKNOWLEDGED', false, [assignment.requestedRole]);
      }
    }
  }
  for (const ack of acknowledged) {
    if (!fallbackRoles.has(ack)) throw new GenerationError('DESIGN_FALLBACK_NOT_ELIGIBLE', false, [ack]);
  }
  return acknowledged;
}
