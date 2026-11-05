export type GenerationContextNotReadyCode =
  'ANGLE_NOT_SELECTED' | 'SCRIPT_NOT_APPROVED' | 'SCRIPT_CONTEXT_STALE' | 'UPSTREAM_INCONSISTENT';

/** A prerequisite is missing or outdated; the caller can fix it by completing the pipeline. */
export class GenerationContextNotReadyError extends Error {
  constructor(readonly code: GenerationContextNotReadyCode) {
    super('Generation context prerequisites are not ready.');
    this.name = 'GenerationContextNotReadyError';
  }
}

/** The assembled context failed the frozen schema: an internal defect, never a client error. */
export class GenerationContextAssemblyError extends Error {
  constructor(readonly code: 'GC_ASSEMBLED_SCHEMA_INVALID') {
    super('Assembled generation context failed schema validation.');
    this.name = 'GenerationContextAssemblyError';
  }
}
