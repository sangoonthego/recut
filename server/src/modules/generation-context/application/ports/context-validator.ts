export interface GenerationContextReport {
  readonly schemaValid: boolean;
  readonly semanticValid: boolean;
  readonly contractReady: boolean;
  readonly executionReady: false;
  readonly issues: readonly { readonly code: string; readonly path: string }[];
  readonly deferredChecks: readonly string[];
}

/** Frozen-contract inspection supplied by composition (the application layer cannot import contracts). */
export interface GenerationContextValidator {
  inspect(raw: unknown): GenerationContextReport;
}
