import type { ContextIdentity, Diagnostic, GenerationContextView, LocalFoundationResult,
  ProductAttribute, ProductGroundingReport, ValidatedGenerationContext } from '../local-foundation/types';

/** Versioned research artifacts only; frozen GenerationContextV1 remains the source contract. */
export type PreparationReadiness = ProductGroundingReport['readiness'];
export interface StageHeader {
  stage: 'S04' | 'S05' | 'S06' | 'S07'; format: string; context: ContextIdentity;
  inputHashes: Record<string, string>; configuration: Record<string, unknown>;
  readiness: PreparationReadiness; issues: Diagnostic[]; executionReady: false;
}
export class PreparationError extends Error {
  constructor(readonly code: string, message = code) { super(message); this.name = 'PreparationError'; }
}
export interface PreparedAssetReferences {
  source: { path: string; sha256: string; mediaType: string };
  reference: { path: string; sha256: string; width: number; height: number; mediaType: 'image/png'; channels: 4 };
  mask: { path: string; sha256: string; width: number; height: number; mediaType: 'image/png'; channels: 3; meaning: 'equal-rgb-alpha-intensity' };
}
export interface ShotPlanningInput { validated: ValidatedGenerationContext; foundation: LocalFoundationResult }
export type CanonicalScene = GenerationContextView['approvedScript']['content']['scenes'][number];
export interface IdentityLock { attribute: ProductAttribute; value: string | null; evidenceRefs: string[]; status: 'MATCH' | 'UNKNOWN' }
export interface MotionPlan {
  camera: 'static' | 'gentle-push-in' | 'limited-lateral'; product: 'static';
  description: string; evaluation: string;
}
export interface CanonicalShot {
  id: string; parentSceneId: string; role: CanonicalScene['functionalRole']; order: number;
  startSeconds: number; endSeconds: number; originalScene: CanonicalScene;
  visualAction: string; productVisible: boolean; shotType: string; framing: string;
  motion: MotionPlan; background: string; lighting: string; identityLocks: IdentityLock[];
  expectedOutcome: string; audio: { voiceOver: string; onScreenText: string; handling: 'later-composition' };
  reviewFlags: string[]; provenance: { scriptId: string; version: number; revision: number; scenePointer: string };
}
export interface ResearchProbe {
  id: string; parentShotId: string; parentSceneId: string; originalDurationSeconds: number;
  generationDurationSeconds: number; rationale: string; compositionInstructions: string;
  productOnly: true; motion: MotionPlan; approvedScriptRevision: false;
}
export interface ShotManifest extends StageHeader {
  stage: 'S04'; format: 'recut-shot-manifest-v1'; scriptContentSha256: string;
  durationSeconds: number; canonicalShots: CanonicalShot[]; researchProbes: ResearchProbe[];
  assets: PreparedAssetReferences;
}
export interface ProductAnchor {
  id: string; productId: string; name: string; sourceImageSha256: string; preparedImageSha256: string;
  locks: IdentityLock[]; foreground: { referencePath: string; maskPath: string; meaning: string };
  evidenceRefs: string[]; confidence: 'source-bound-annotations' | 'incomplete'; uncertainty: string[];
  formulaVersionStatus: ProductGroundingReport['formulaVersionStatus']; claimRestrictions: string[];
}
export interface StructuredPrompt {
  id: string; shotId: string; parentSceneId: string; probeId?: string; anchorId: string;
  blocks: { subject: string; visualIdentity: string; scene: string; composition: string; motion: string;
    lighting: string; constraints: string[]; evaluationExpectations: string[] };
  positiveText: string; negativeConstraints: string[];
  negativePromptSupport: 'workflow-must-decide';
  reference: { path: string; sha256: string; maskPath: string; maskSha256: string };
  narration: string; captions: string; narrativeHandling: 'later-composition-only';
}
export interface PromptCompilationInput { input: ShotPlanningInput; shots: ShotManifest }
export interface PromptManifest extends StageHeader {
  stage: 'S05'; format: 'recut-prompt-manifest-v1'; anchor: ProductAnchor;
  prompts: StructuredPrompt[]; forbiddenSourceClaims: string[]; shotManifestSha256: string;
}
