import {
  DesignDomainError,
  type DesignContentStatus,
  type DesignJobOperation,
  type DesignJobStage,
  type DesignJobState,
  type DesignOutcome,
  type DesignProgress,
  type DesignSlotState,
} from './model';

export const ALLOWED_PARENT_JOB_TRANSITIONS: Record<DesignJobState, readonly DesignJobState[]> = {
  QUEUED: ['RUNNING', 'CANCELLED'],
  RUNNING: ['SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCEL_PENDING'],
  CANCEL_PENDING: ['CANCELLED'],
  FAILED_RETRYABLE: ['QUEUED', 'CANCELLED'],
  SUCCEEDED: [],
  FAILED_FINAL: [],
  CANCELLED: [],
};

export const ALLOWED_SLOT_TRANSITIONS: Record<DesignSlotState, readonly DesignSlotState[]> = {
  QUEUED: ['RUNNING', 'CANCELLED'],
  RUNNING: ['VERIFYING', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'],
  VERIFYING: ['READY', 'REVIEW_REQUIRED', 'FAILED_FINAL', 'CANCELLED'],
  FAILED_RETRYABLE: ['QUEUED', 'FAILED_FINAL', 'CANCELLED'],
  REVIEW_REQUIRED: ['READY', 'FAILED_FINAL'],
  READY: [],
  FAILED_FINAL: [],
  CANCELLED: [],
};

export const REGENERABLE_SLOT_STATES: readonly DesignSlotState[] = [
  'READY',
  'REVIEW_REQUIRED',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
];

export const ALLOWED_COPY_TRANSITIONS: Record<DesignContentStatus, readonly DesignContentStatus[]> = {
  DISABLED: [],
  QUEUED: ['RUNNING', 'CANCELLED'],
  RUNNING: ['READY', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'],
  FAILED_RETRYABLE: ['QUEUED', 'FAILED_FINAL', 'CANCELLED'],
  READY: [],
  FAILED_FINAL: [],
  CANCELLED: [],
};

export const REGENERABLE_COPY_STATUSES: readonly DesignContentStatus[] = [
  'READY',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'CANCELLED',
];

export function isActiveParentJobState(state: DesignJobState): boolean {
  return state === 'QUEUED' || state === 'RUNNING' || state === 'CANCEL_PENDING';
}

export function isTerminalParentJobState(state: DesignJobState): boolean {
  return state === 'SUCCEEDED' || state === 'FAILED_FINAL' || state === 'CANCELLED';
}

export function canTransitionParentJob(from: DesignJobState, to: DesignJobState): boolean {
  return ALLOWED_PARENT_JOB_TRANSITIONS[from].includes(to);
}

export function assertParentJobTransition(from: DesignJobState, to: DesignJobState): void {
  if (!canTransitionParentJob(from, to)) {
    throw new DesignDomainError(
      'DESIGN_JOB_NOT_RETRYABLE',
      `Invalid parent job transition from ${from} to ${to}.`,
    );
  }
}

export function canTransitionSlot(
  from: DesignSlotState,
  to: DesignSlotState,
  options: { readonly allowRegenerate?: boolean } = {},
): boolean {
  if (options.allowRegenerate && to === 'QUEUED' && REGENERABLE_SLOT_STATES.includes(from)) {
    return true;
  }
  return ALLOWED_SLOT_TRANSITIONS[from].includes(to);
}

export function assertSlotTransition(
  from: DesignSlotState,
  to: DesignSlotState,
  options: { readonly allowRegenerate?: boolean } = {},
): void {
  if (!canTransitionSlot(from, to, options)) {
    throw new DesignDomainError(
      'DESIGN_JOB_ACTIVE',
      `Invalid slot state transition from ${from} to ${to}.`,
    );
  }
}

export function canTransitionCopy(
  from: DesignContentStatus,
  to: DesignContentStatus,
  options: { readonly allowRegenerate?: boolean } = {},
): boolean {
  if (options.allowRegenerate && to === 'QUEUED' && REGENERABLE_COPY_STATUSES.includes(from)) {
    return true;
  }
  return ALLOWED_COPY_TRANSITIONS[from].includes(to);
}

export function assertCopyTransition(
  from: DesignContentStatus,
  to: DesignContentStatus,
  options: { readonly allowRegenerate?: boolean } = {},
): void {
  if (!canTransitionCopy(from, to, options)) {
    throw new DesignDomainError(
      'DESIGN_JOB_ACTIVE',
      `Invalid copy status transition from ${from} to ${to}.`,
    );
  }
}

export function computeProgress(slotStates: readonly DesignSlotState[]): DesignProgress {
  let ready = 0;
  let reviewRequired = 0;
  let failed = 0;
  let cancelled = 0;
  let pending = 0;

  for (const state of slotStates) {
    switch (state) {
      case 'READY':
        ready += 1;
        break;
      case 'REVIEW_REQUIRED':
        reviewRequired += 1;
        break;
      case 'FAILED_FINAL':
        failed += 1;
        break;
      case 'CANCELLED':
        cancelled += 1;
        break;
      case 'QUEUED':
      case 'RUNNING':
      case 'VERIFYING':
      case 'FAILED_RETRYABLE':
        pending += 1;
        break;
    }
  }

  return {
    total: slotStates.length,
    ready,
    reviewRequired,
    failed,
    cancelled,
    pending,
  };
}

export interface DeriveStageInput {
  readonly operation: DesignJobOperation;
  readonly state: DesignJobState;
  readonly planPersisted?: boolean;
  readonly hasPendingCompile?: boolean;
  readonly slotStates?: readonly DesignSlotState[];
  readonly contentStatus?: DesignContentStatus;
}

/**
 * Derives parent stage per DesignWireJob schema and §15 lifecycle rules.
 * QUEUED and terminal/retryable states must emit null.
 */
export function deriveParentStage(input: DeriveStageInput): DesignJobStage | null {
  if (input.state !== 'RUNNING' && input.state !== 'CANCEL_PENDING') {
    return null;
  }

  switch (input.operation) {
    case 'ANALYSIS':
      return 'ANALYZING';
    case 'CONTENT_REGEN':
      return 'WRITING';
    case 'ASSET_REGEN': {
      if (input.hasPendingCompile) return 'COMPILING';
      if (input.slotStates?.some((s) => s === 'VERIFYING')) return 'VERIFYING';
      return 'GENERATING';
    }
    case 'CAMPAIGN': {
      if (!input.planPersisted) return 'PLANNING';
      if (input.hasPendingCompile) return 'COMPILING';
      const slots = input.slotStates ?? [];
      if (slots.some((s) => s === 'QUEUED' || s === 'RUNNING' || s === 'FAILED_RETRYABLE')) {
        return 'GENERATING';
      }
      if (slots.some((s) => s === 'VERIFYING')) {
        return 'VERIFYING';
      }
      if (
        input.contentStatus === 'QUEUED'
        || input.contentStatus === 'RUNNING'
        || input.contentStatus === 'FAILED_RETRYABLE'
      ) {
        return 'WRITING';
      }
      return 'WRITING';
    }
  }
}

export interface AggregateOutcomeInput {
  readonly cancelledRun?: boolean;
  readonly slots: readonly {
    readonly jobState: DesignSlotState;
    readonly hasApprovedVersion?: boolean;
  }[];
  readonly contentStatus: DesignContentStatus;
}

function isSlotPending(state: DesignSlotState): boolean {
  return state === 'QUEUED' || state === 'RUNNING' || state === 'VERIFYING' || state === 'FAILED_RETRYABLE';
}

function isContentPending(status: DesignContentStatus): boolean {
  return status === 'QUEUED' || status === 'RUNNING' || status === 'FAILED_RETRYABLE';
}

/**
 * Aggregates campaign outcome once slots and copy settle.
 * Returns null while work is still pending unless the run was explicitly cancelled.
 */
export function aggregateCampaignOutcome(input: AggregateOutcomeInput): DesignOutcome | null {
  const anySlotPending = input.slots.some((slot) => isSlotPending(slot.jobState));
  const contentPending = isContentPending(input.contentStatus);

  if (anySlotPending || contentPending) {
    return null;
  }

  if (input.cancelledRun) {
    return 'CANCELLED';
  }

  if (input.slots.some((slot) => slot.jobState === 'REVIEW_REQUIRED')) {
    return 'REVIEW_REQUIRED';
  }

  const allSlotsReady = input.slots.length > 0 && input.slots.every((slot) => slot.jobState === 'READY');
  const contentOk = input.contentStatus === 'DISABLED' || input.contentStatus === 'READY';
  if (allSlotsReady && contentOk) {
    return 'COMPLETED';
  }

  const anySlotDeliverable = input.slots.some(
    (slot) => slot.jobState === 'READY' || slot.hasApprovedVersion === true,
  );
  const contentDeliverable = input.contentStatus === 'READY';
  if (anySlotDeliverable || contentDeliverable) {
    return 'PARTIALLY_COMPLETED';
  }

  return 'FAILED';
}
