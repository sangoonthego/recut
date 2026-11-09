import type { ScriptFailureDiagnostic } from './failure-diagnostic';

export class ScriptValidationError extends Error {
  readonly issues: readonly { path: string; reason: string }[];
  constructor(issues: readonly { path: string; reason: string }[]) {
    super('Control Script validation failed.');
    this.name = 'ScriptValidationError';
    this.issues = Object.freeze(issues.map(issue => Object.freeze({ ...issue })));
  }
}

export class ScriptBoundaryError extends Error {
  constructor(readonly code: 'AI_SCHEMA_INVALID' | 'AI_IDENTITY_MISMATCH'
    | 'AI_PROVENANCE_MISMATCH' | 'AI_SCRIPT_OUTPUT_INVALID',
    readonly diagnostic?: ScriptFailureDiagnostic) {
    super('Control Script provider output was rejected.');
    this.name = 'ScriptBoundaryError';
  }
}

export class ScriptLifecycleError extends Error {
  constructor(readonly code: 'NOT_FOUND' | 'IDEMPOTENCY_CONFLICT' | 'PROFILE_NOT_CONFIRMED'
    | 'CREATIVE_SETUP_NOT_CONFIRMED' | 'CREATIVE_ANGLE_NOT_CONFIRMED' | 'SCRIPT_GENERATION_ACTIVE'
    | 'SCRIPT_CONTEXT_STALE' | 'SCRIPT_NOT_EDITABLE' | 'SCRIPT_NOT_CONFIRMABLE'
    | 'SCRIPT_REVISION_CONFLICT' | 'JOB_NOT_RETRYABLE' | 'JOB_NOT_CANCELLABLE') {
    super('Control Script state does not allow this operation.');
    this.name = 'ScriptLifecycleError';
  }
}

export class ScriptIdempotencyKeyError extends Error {
  constructor() {
    super('Supply a valid Idempotency-Key.');
    this.name = 'ScriptIdempotencyKeyError';
  }
}
