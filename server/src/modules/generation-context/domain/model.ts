/** Own JSON-shaped types: domain and application never import generated transport types. */
export type JsonObject = { readonly [key: string]: unknown };

/** States already produced by the existing Creative Angle and Control Script reads. */
export interface PipelineStates {
  readonly angleState: JsonObject;
  readonly scriptState: JsonObject;
}

export interface AssemblyInput extends PipelineStates {
  readonly now: Date;
}
