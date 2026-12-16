import {
  DesignDomainError,
  type DesignEligibility,
  type DesignEligibilityReason,
  type DesignEffectiveRole,
  type DesignRequestedRole,
  type DesignRoleAssignment,
  type DesignSettings,
  type PrivateReferenceMetadata,
} from './model';
import { eligibilityDigest, type EligibilityDigestPolicy } from './digests';

export interface WorkerEligibilityPolicy {
  readonly available: boolean;
  readonly supportedRoles?: readonly DesignEffectiveRole[];
  readonly maxReferences?: number;
  readonly requireTextureRef?: boolean;
  readonly requireScaleRef?: boolean;
}

export interface ComputeEligibilityInput {
  readonly draftRevision: number;
  readonly identityDigest: string;
  readonly confirmed: boolean;
  readonly analysisId: string | null;
  readonly visualProfileId: string | null;
  readonly settings: DesignSettings;
  readonly selectedReferenceCount: number;
  readonly analyzedReferences: readonly PrivateReferenceMetadata[] | null;
  readonly workerPolicy?: WorkerEligibilityPolicy;
}

const DEFAULT_SUPPORTED_ROLES: readonly DesignEffectiveRole[] = [
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
  'alternate-hero',
];

function ineligible(
  requestedRole: DesignRequestedRole,
  reason: DesignEligibilityReason,
): DesignRoleAssignment {
  return {
    requestedRole,
    effectiveRole: null,
    status: 'INELIGIBLE',
    reason,
  };
}

function hasUsableIdentityReference(
  analyzedReferences: readonly PrivateReferenceMetadata[],
): boolean {
  return analyzedReferences.some(
    (ref) => ref.quality !== 'UNUSABLE' && ref.identityMatch !== 'MISMATCH',
  );
}

function collectUsableRoles(
  analyzedReferences: readonly PrivateReferenceMetadata[],
): Set<string> {
  const roles = new Set<string>();
  for (const ref of analyzedReferences) {
    if (ref.quality === 'UNUSABLE' || ref.identityMatch === 'MISMATCH') continue;
    for (const role of ref.roles) {
      roles.add(role);
    }
  }
  return roles;
}

/**
 * Computes deterministic role eligibility and its bound digest.
 * MVP permits FALLBACK exclusively for `packaging -> alternate-hero` with `MISSING_PACKAGING`.
 */
export function computeDesignEligibility(input: ComputeEligibilityInput): DesignEligibility {
  const supportedRoles = input.workerPolicy?.supportedRoles ?? DEFAULT_SUPPORTED_ROLES;
  const supportedSet = new Set<DesignEffectiveRole>(supportedRoles);
  const policy: EligibilityDigestPolicy = {
    available: input.workerPolicy?.available ?? true,
    supportedRoles: [...supportedRoles].sort(),
    maxReferences: input.workerPolicy?.maxReferences ?? 2,
    requireTextureRef: input.workerPolicy?.requireTextureRef ?? true,
    requireScaleRef: input.workerPolicy?.requireScaleRef ?? false,
  };

  const assignments: DesignRoleAssignment[] = input.settings.requestedRoles.map((requestedRole) => {
    if (input.selectedReferenceCount === 0) {
      return ineligible(requestedRole, 'NO_IDENTITY_REFERENCE');
    }
    if (!input.confirmed || input.analyzedReferences === null) {
      return ineligible(requestedRole, 'PREVIEW_PENDING');
    }
    if (!hasUsableIdentityReference(input.analyzedReferences)) {
      return ineligible(requestedRole, 'NO_IDENTITY_REFERENCE');
    }
    if (!policy.available) {
      return ineligible(requestedRole, 'WORKER_CAPABILITY');
    }

    const usableRoles = collectUsableRoles(input.analyzedReferences);

    if (requestedRole === 'packaging') {
      if (usableRoles.has('PACKAGING')) {
        return supportedSet.has('packaging')
          ? { requestedRole: 'packaging', effectiveRole: 'packaging', status: 'ELIGIBLE' }
          : ineligible('packaging', 'WORKER_CAPABILITY');
      }
      return supportedSet.has('alternate-hero')
        ? {
          requestedRole: 'packaging',
          effectiveRole: 'alternate-hero',
          status: 'FALLBACK',
          reason: 'MISSING_PACKAGING',
        }
        : ineligible('packaging', 'WORKER_CAPABILITY');
    }

    if (requestedRole === 'texture' && policy.requireTextureRef && !usableRoles.has('TEXTURE')) {
      return ineligible('texture', 'MISSING_TEXTURE');
    }

    if (requestedRole === 'lifestyle' && policy.requireScaleRef && !usableRoles.has('HUMAN_SCALE')) {
      return ineligible('lifestyle', 'MISSING_SCALE');
    }

    if (!supportedSet.has(requestedRole)) {
      return ineligible(requestedRole, 'WORKER_CAPABILITY');
    }

    return {
      requestedRole,
      effectiveRole: requestedRole,
      status: 'ELIGIBLE',
    };
  });

  const digest = eligibilityDigest({
    draftRevision: input.draftRevision,
    identityDigest: input.identityDigest,
    analysisId: input.analysisId,
    visualProfileId: input.visualProfileId,
    settings: input.settings,
    workerPolicy: policy,
    assignments,
  });

  return { digest, assignments };
}

export interface AdmitGenerationRequest {
  readonly expectedRevision: number;
  readonly eligibilityDigest: string;
  readonly acceptedFallbackRoles: readonly DesignRequestedRole[];
}

export interface AdmittedSlotAssignment {
  readonly ordinal: number;
  readonly requestedRole: DesignRequestedRole;
  readonly effectiveRole: DesignEffectiveRole;
}

/**
 * Validates that generation admission matches current draft state, eligibility digest,
 * reference prerequisites, and explicit fallback acknowledgments.
 */
export function validateGenerationAdmission(input: {
  readonly draftRevision: number;
  readonly draftState: 'DRAFT' | 'READY';
  readonly eligibility: DesignEligibility;
  readonly request: AdmitGenerationRequest;
}): readonly AdmittedSlotAssignment[] {
  if (input.request.expectedRevision !== input.draftRevision) {
    throw new DesignDomainError(
      'DESIGN_REVISION_CONFLICT',
      'Draft revision does not match the current revision.',
    );
  }
  if (input.draftState !== 'READY') {
    throw new DesignDomainError(
      'DESIGN_CONFIRMATION_INCOMPLETE',
      'Confirm product information and analysis before generating.',
    );
  }
  if (input.request.eligibilityDigest !== input.eligibility.digest) {
    throw new DesignDomainError(
      'DESIGN_ELIGIBILITY_CHANGED',
      'Campaign eligibility changed since it was last read.',
    );
  }

  const fallbackRoles = new Set<DesignRequestedRole>();
  const admitted: AdmittedSlotAssignment[] = [];

  for (const [index, assignment] of input.eligibility.assignments.entries()) {
    if (assignment.status === 'INELIGIBLE') {
      if (assignment.reason === 'WORKER_CAPABILITY') {
        throw new DesignDomainError(
          'DESIGN_WORKER_UNAVAILABLE',
          `Image worker does not support role ${assignment.requestedRole}.`,
          true,
        );
      }
      if (assignment.reason === 'PREVIEW_PENDING') {
        throw new DesignDomainError(
          'DESIGN_ANALYSIS_STALE',
          'Product analysis must be current and confirmed before generating.',
        );
      }
      throw new DesignDomainError(
        'DESIGN_REFERENCE_REQUIRED',
        `Required reference missing for role ${assignment.requestedRole} (${assignment.reason}).`,
      );
    }
    if (assignment.status === 'FALLBACK') {
      fallbackRoles.add(assignment.requestedRole);
    }
    admitted.push({
      ordinal: index + 1,
      requestedRole: assignment.requestedRole,
      effectiveRole: assignment.effectiveRole,
    });
  }

  const accepted = new Set(input.request.acceptedFallbackRoles);
  if (accepted.size !== input.request.acceptedFallbackRoles.length) {
    throw new DesignDomainError(
      'DESIGN_FALLBACK_NOT_ACKNOWLEDGED',
      'Duplicate fallback role acknowledgments are not permitted.',
    );
  }
  if (accepted.size !== fallbackRoles.size) {
    throw new DesignDomainError(
      'DESIGN_FALLBACK_NOT_ACKNOWLEDGED',
      'Acknowledge every proposed role fallback before generating.',
    );
  }
  for (const role of fallbackRoles) {
    if (!accepted.has(role)) {
      throw new DesignDomainError(
        'DESIGN_FALLBACK_NOT_ACKNOWLEDGED',
        `Fallback acknowledgment required for role ${role}.`,
      );
    }
  }

  return admitted;
}
