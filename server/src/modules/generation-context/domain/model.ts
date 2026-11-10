/** Own JSON-shaped types: domain and application never import generated transport types. */
export type JsonObject = { readonly [key: string]: unknown };

/** Plain product image descriptor supplied by the ProductImageSource port. */
export interface ProductImageAsset {
  readonly assetId: string;
  readonly role: string;
  readonly mediaType: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly sortOrder: number;
  readonly createdAt: Date | string;
}

/** States already produced by the existing Creative Angle and Control Script reads. */
export interface PipelineStates {
  readonly angleState: JsonObject;
  readonly scriptState: JsonObject;
}

export interface AssemblyInput extends PipelineStates {
  readonly now: Date;
  readonly images?: readonly ProductImageAsset[];
}
