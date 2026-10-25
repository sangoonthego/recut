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
    | 'AI_PROVENANCE_MISMATCH' | 'AI_SCRIPT_OUTPUT_INVALID') {
    super('Control Script provider output was rejected.');
    this.name = 'ScriptBoundaryError';
  }
}
