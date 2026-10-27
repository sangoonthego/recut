import type { components } from '../../../contracts/generated/public';

type Public = components['schemas'];
/** Internal views only. The frozen JSON Schema and semantic helper remain authoritative. */
export interface AssetDeclaration {
  id: string; role: 'hero' | 'gallery' | 'demo' | 'extra_upload'; required: boolean;
  reference: { kind: 'package-relative'; path: string } | { kind: 'backend-asset'; assetId: string };
  mediaType: string; sha256?: string;
  attribution?: { source: string; rightsStatement?: string };
}
export interface GenerationContextView {
  schemaVersion: 'generation-context-v1';
  source: { kind: 'research-fixture'; approvalBasis: 'fixture-simulation'; fixtureId: string; fixtureVersion: number }
    | { kind: 'backend-approved'; approvalBasis: 'backend-confirmation' };
  pinnedAt: string; projectId: string; productId: string;
  profile: Public['ProductProfile']; setup: Public['CreativeSetup'];
  selectedAngle: Public['CreativeAngle']; approvedScript: Public['ControlScript'];
  assets: AssetDeclaration[];
}
export interface ContextIdentity {
  projectId: string; productId: string; profileId: string; profileVersion: number;
  scriptId: string; scriptVersion: number; scriptRevision: number;
  fixtureId?: string; fixtureVersion?: number; contextSha256: string;
}
export interface ValidatedGenerationContext {
  context: GenerationContextView; identity: ContextIdentity;
  /** Internal snapshot binding, distinct from exact source bytes and the frozen schema digest. */
  contextJsonSha256: string;
  digestBasis: 'supplied-bytes' | 'json-serialization'; executionReady: false;
}
export interface Diagnostic { code: string; severity: 'info' | 'warning' | 'error'; message: string; assetId?: string }
export class LocalFoundationError extends Error {
  constructor(readonly code: string, message = code) { super(message); this.name = 'LocalFoundationError'; }
}
export interface AssetLimits { maxBytes: number; maxPixels: number; maxDimension: number }
export interface ResolvedAsset { bytes: Uint8Array; sourceReference: string }
export interface AssetResolver {
  resolve(asset: AssetDeclaration, limits: AssetLimits): Promise<ResolvedAsset | undefined>;
}
export interface ImageMetadata {
  width: number; height: number; channels: number; hasAlpha: boolean; format: string; orientation?: number;
}
export interface AlphaStatistics { min: number; max: number; transparentPixels: number; opaquePixels: number; partialPixels: number }
export interface VerifiedImageAsset {
  id: string; role: AssetDeclaration['role']; sourceReference: string;
  sha256: string; byteLength: number; mediaType: string; metadata: ImageMetadata;
  alpha: AlphaStatistics; bytes: Uint8Array;
}
export interface AssetIntakeResult {
  stage: 'S01'; status: 'PASS'; context: ContextIdentity;
  assets: VerifiedImageAsset[]; diagnostics: Diagnostic[];
}
export interface Bounds { left: number; top: number; width: number; height: number }
export interface ImagePreparationOptions { width: number; height: number; padding: number; alphaThreshold: number }
export interface TransformMetadata {
  sourceWidth: number; sourceHeight: number; orientedWidth: number; orientedHeight: number;
  foreground: Bounds; scale: number; resizedWidth: number; resizedHeight: number;
  offsetX: number; offsetY: number; outputWidth: number; outputHeight: number;
  padding: number; alphaThreshold: number; orientationApplied: boolean;
}
export interface PreparedProductImage {
  stage: 'S02'; status: 'PASS'; sourceAssetId: string; sourceSha256: string;
  width: number; height: number; referencePng: Uint8Array; maskPng: Uint8Array;
  imageSha256: string; maskSha256: string; transform: TransformMetadata;
  alpha: AlphaStatistics; diagnostics: Diagnostic[];
  tool: { name: string; version: string };
}
export type ProductAttribute = 'productName' | 'bottleColor' | 'capColor' | 'labelColor' | 'branding' | 'bottleShape';
export interface EvidenceSource {
  id: string; kind: 'user-transcribed-seller-listing' | 'official-manufacturer' | 'user-supplied-photo';
  description: string; originalBinaryAvailable: boolean; url?: string;
  independentlyVerified: boolean; limitations: string[];
}
export interface SourceAssertion {
  id: string; field: 'name' | 'ingredients' | 'benefits' | 'claims' | 'targetAudience';
  value: string; sourceStatement: string; sourceId: string;
  classification: 'identity' | 'seller-listed-ingredient' | 'seller-marketing-benefit' | 'seller-skin-type';
  verification: 'SOURCE_EXTRACTED' | 'INDEPENDENTLY_VERIFIED' | 'UNVERIFIED';
  creativeUseApproved: boolean;
}
export interface ProductResearchEvidence {
  format: 'recut-product-research-evidence-v1'; fixtureId: string; fixtureVersion: number;
  contextSha256: string; heroSha256: string; sources: EvidenceSource[]; assertions: SourceAssertion[];
  ingredientList: { completeness: 'PARTIAL' | 'COMPLETE' | 'UNKNOWN'; sourceId: string; note: string };
  formulaVersion: { status: 'UNRESOLVED' | 'VERIFIED' | 'MISMATCH'; note: string; sourceIds: string[] };
  packagingReference: { assetSha256: string; attributes: Partial<Record<ProductAttribute, string>>; observationSource: string };
  limitations: string[];
  creativeProjection?: { policy: string; angleInputDigest: string; excludedFields: string[] };
}
export interface VisualObservation {
  attribute: ProductAttribute; value: string | null;
  source: { kind: 'fixture-annotation' | 'manual-review' | 'model-observation'; id: string; assetSha256: string };
}
export interface ProductGroundingInput {
  validated: ValidatedGenerationContext; intake: AssetIntakeResult; prepared: PreparedProductImage;
  evidence?: ProductResearchEvidence;
  observations: { source: VisualObservation[]; prepared: VisualObservation[] };
}
export interface GroundingComparison {
  attribute: ProductAttribute; expected: string | null; sourceValue: string | null;
  preparedValue: string | null; status: 'MATCH' | 'CONTRADICTION' | 'UNKNOWN'; evidenceRefs: string[];
}
export interface ProductGroundingReport {
  stage: 'S03'; context: ContextIdentity; sourceImageSha256: string; preparedImageSha256: string; maskSha256: string;
  sourceFacts: Public['ProductFacts']; observations: ProductGroundingInput['observations'];
  comparisons: GroundingComparison[]; contradictions: Diagnostic[]; unknowns: Diagnostic[];
  unsupportedClaims: SourceAssertion[]; evidenceReferences: string[]; creativeUseRestrictions: string[];
  formulaVersionStatus: 'UNRESOLVED' | 'VERIFIED' | 'MISMATCH';
  readiness: 'READY' | 'NEEDS_REVIEW' | 'BLOCKED'; executionReady: false;
}
export interface LocalFoundationResult {
  context: ContextIdentity; intake: AssetIntakeResult; prepared: PreparedProductImage;
  grounding: ProductGroundingReport; technicalStatus: 'PASS';
  creativeReadiness: ProductGroundingReport['readiness']; productionExportReady: false;
}
