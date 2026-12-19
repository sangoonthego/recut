import type { CampaignValidationResult } from '../planning/campaign-validator';
import type { CreativeConcept } from '../planning/creative-concept';
import type { EffectiveRole } from '../planning/asset-creative-direction';
import type { RequestedRole } from '../planning/adaptive-role-policy';
import type { DesignThemeId } from '../theme-dna';

export const CREATIVE_EFFECTS_LAYER_REVISION = 'creative-effects-layer.v1';

/**
 * Extensible visual treatment families representing the artistic execution approach
 * for an asset. Independent of ThemeVisualDna, semantic role, artistic intensity, and effect mode.
 */
export type VisualTreatment =
  | 'CLEAN_COMMERCIAL'
  | 'CREATIVE_EDITORIAL'
  | 'NATURAL_LIFESTYLE'
  | 'CINEMATIC_EFFECTS'
  | 'CONCEPTUAL_ART'
  | 'MACRO_SENSORY';

export const CANONICAL_VISUAL_TREATMENTS: readonly VisualTreatment[] = Object.freeze([
  'CLEAN_COMMERCIAL',
  'CREATIVE_EDITORIAL',
  'NATURAL_LIFESTYLE',
  'CINEMATIC_EFFECTS',
  'CONCEPTUAL_ART',
  'MACRO_SENSORY',
]);

/**
 * Strength of artistic expression, explicitly decoupled from EffectMode.
 * High artistic intensity (EDITORIAL or CINEMATIC) does not require visual effects.
 */
export type ArtisticIntensity = 'CLEAN' | 'EDITORIAL' | 'CINEMATIC';

export const CANONICAL_ARTISTIC_INTENSITIES: readonly ArtisticIntensity[] = Object.freeze([
  'CLEAN',
  'EDITORIAL',
  'CINEMATIC',
]);

/**
 * Explicit activation mode for optional Creative Effects enrichment.
 * NONE represents a valid effect-free creative asset that receives zero cinematic effect blocks.
 */
export type EffectMode = 'NONE' | 'SUBTLE' | 'DOMINANT';

export const CANONICAL_EFFECT_MODES: readonly EffectMode[] = Object.freeze([
  'NONE',
  'SUBTLE',
  'DOMINANT',
]);

export type EffectFamily =
  | 'OPTICAL'
  | 'MATERIAL_DYNAMICS'
  | 'PARTICLE_ATMOSPHERIC'
  | 'BOTANICAL_ORGANIC'
  | 'SCIENTIFIC_ABSTRACTION'
  | 'GRAPHIC_SPATIAL';

export const CANONICAL_EFFECT_FAMILIES: readonly EffectFamily[] = Object.freeze([
  'OPTICAL',
  'MATERIAL_DYNAMICS',
  'PARTICLE_ATMOSPHERIC',
  'BOTANICAL_ORGANIC',
  'SCIENTIFIC_ABSTRACTION',
  'GRAPHIC_SPATIAL',
]);

export type SpatialRelationship =
  | 'SURROUNDING'
  | 'ORBITING'
  | 'FRAMING'
  | 'FLOWING_BEHIND'
  | 'BACKGROUND_PASS_THROUGH'
  | 'SURFACE_REFLECTION'
  | 'FOREGROUND_DEPTH'
  | 'BACKGROUND_ATMOSPHERE';

export type DepthPlane = 'FOREGROUND' | 'MIDGROUND_PRODUCT_PLANE' | 'BACKGROUND';

export type OcclusionRisk = 'NONE' | 'LOW' | 'MODERATE' | 'HIGH';

export type EffectRestrictionTag =
  | 'water'
  | 'botanical'
  | 'particles'
  | 'fabric'
  | 'optical'
  | 'geometric'
  | 'scientific'
  | 'formula-texture'
  | 'packaging';

export type ProductCategoryHint =
  | 'SERUM'
  | 'SUNSCREEN'
  | 'MOISTURIZER'
  | 'CLEANSER'
  | 'COSMETIC_COMPACT'
  | 'GENERAL_BEAUTY';

export interface CreativeEffectDefinition {
  readonly effectId: string;
  readonly family: EffectFamily;
  readonly label: string;
  readonly visualMechanism: string;
  readonly materialCharacteristics: string;
  readonly apparentMotion: string;
  readonly lightingInteraction: string;
  readonly defaultSpatialRelationship: SpatialRelationship;
  readonly defaultDepthPlane: DepthPlane;
  readonly occlusionRisk: OcclusionRisk;
  readonly compatibleThemes: readonly DesignThemeId[];
  readonly compatibleTreatments: readonly VisualTreatment[];
  readonly compatibleProductHints: readonly ProductCategoryHint[];
  readonly isDecorativeAbstraction: true;
  readonly restrictionTags: readonly EffectRestrictionTag[];
  readonly requiresTextureEvidence: boolean;
  readonly requiresPackagingEvidence: boolean;
  readonly allowedModes: readonly ('SUBTLE' | 'DOMINANT')[];
}

export interface CreativeEffectSpec {
  readonly effectId: string;
  readonly family: EffectFamily;
  readonly label: string;
  readonly visualMechanism: string;
  readonly materialCharacteristics: string;
  readonly apparentMotion: string;
  readonly lightingInteraction: string;
  readonly spatialRelationship: SpatialRelationship;
  readonly depthPlane: DepthPlane;
  readonly occlusionRisk: OcclusionRisk;
  readonly isDecorativeAbstraction: boolean;
  readonly restrictionTags: readonly EffectRestrictionTag[];
  readonly requiresTextureEvidence: boolean;
  readonly requiresPackagingEvidence: boolean;
}

export interface SpatialInteractionPlan {
  readonly primaryRelationship: SpatialRelationship;
  readonly productDominanceRule: string;
  readonly interactionDescription: string;
}

export interface CinematicLightingPlan {
  readonly keyLightCharacter: string;
  readonly effectLightingInteraction: string;
  readonly productKeyNeutrality: string;
}

export interface DepthCompositionPlan {
  readonly foreground: string;
  readonly midgroundProductPlane: string;
  readonly background: string;
  readonly focalHierarchy: string;
}

export interface ProductProtectionConstraints {
  readonly protectGeometry: boolean;
  readonly protectProportions: boolean;
  readonly protectColor: boolean;
  readonly protectBrandIdentity: boolean;
  readonly protectLabelReadability: boolean;
  readonly protectPackagingStructure: boolean;
  readonly protectConfirmedMaterials: boolean;
  readonly maxAllowedOcclusionRisk: 'NONE' | 'LOW';
  readonly noFabricatedClaims: boolean;
  readonly noFabricatedTexture: boolean;
  readonly explicitProtectionStatement: string;
}

export interface EffectPlanningProvenance {
  readonly plannerSource: 'BASELINE_DETERMINISTIC' | 'EXTERNAL_LLM_PROPOSAL';
  readonly layerRevision: string;
  readonly treatmentReason: string;
  readonly intensityReason: string;
  readonly effectModeReason: string;
  readonly evidenceBasis: readonly string[];
}

/**
 * Structured internal representation of optional Creative Effects for one asset.
 * When effectMode === 'NONE', primaryEffect, spatialInteraction, cinematicLighting,
 * and depthComposition are null so no cinematic instructions are injected.
 */
export interface CreativeEffectsPlan {
  readonly revision: string;
  readonly effectMode: EffectMode;
  readonly artisticIntensity: ArtisticIntensity;
  readonly visualMetaphor: string | null;
  readonly primaryEffect: CreativeEffectSpec | null;
  readonly supportingEffects: readonly CreativeEffectSpec[];
  readonly spatialInteraction: SpatialInteractionPlan | null;
  readonly cinematicLighting: CinematicLightingPlan | null;
  readonly depthComposition: DepthCompositionPlan | null;
  readonly productProtection: ProductProtectionConstraints;
  readonly provenance: EffectPlanningProvenance;
}

/**
 * Extends asset-level creative ownership cleanly without duplicating CampaignPlan.
 * Separates ThemeVisualDna, Semantic Role, CreativeConcept, VisualTreatment,
 * ArtisticIntensity, and optional CreativeEffectsPlan.
 */
export interface AssetArtDirectionPlan {
  readonly slotId: string;
  readonly requestedRole: RequestedRole;
  readonly effectiveRole: EffectiveRole;
  readonly themeId: DesignThemeId;
  readonly visualTreatment: VisualTreatment;
  readonly artisticIntensity: ArtisticIntensity;
  readonly effectMode: EffectMode;
  readonly creativeConcept: CreativeConcept;
  readonly effectsPlan: CreativeEffectsPlan;
}

export interface ExternalEffectProposal {
  readonly effectId?: string;
  readonly family: EffectFamily;
  readonly label: string;
  readonly visualMechanism: string;
  readonly materialCharacteristics: string;
  readonly apparentMotion: string;
  readonly lightingInteraction: string;
  readonly spatialRelationship: SpatialRelationship;
  readonly depthPlane: DepthPlane;
  readonly occlusionRisk: OcclusionRisk;
  readonly isDecorativeAbstraction?: boolean;
  readonly restrictionTags?: readonly EffectRestrictionTag[];
  readonly requiresTextureEvidence?: boolean;
  readonly requiresPackagingEvidence?: boolean;
}

export interface ExternalArtDirectionProposal {
  readonly slotId: string;
  readonly visualTreatment: VisualTreatment;
  readonly artisticIntensity: ArtisticIntensity;
  readonly effectMode: EffectMode;
  readonly visualMetaphor?: string | null;
  readonly primaryEffect?: ExternalEffectProposal | null;
  readonly supportingEffects?: readonly ExternalEffectProposal[];
  readonly spatialInteractionDescription?: string;
  readonly lightingInteractionDescription?: string;
  readonly depthComposition?: {
    readonly foreground?: string;
    readonly midgroundProductPlane?: string;
    readonly background?: string;
  };
  readonly productProtectionStatement?: string;
}

export interface CreativeEffectsOptions {
  /** Explicitly disabled by default; never activated silently in production. */
  readonly enabled?: boolean;
  readonly preferredTreatmentBySlot?: Readonly<Partial<Record<string, VisualTreatment>>>;
  readonly preferredIntensityBySlot?: Readonly<Partial<Record<string, ArtisticIntensity>>>;
  readonly preferredEffectModeBySlot?: Readonly<Partial<Record<string, EffectMode>>>;
  readonly allowEffects?: boolean;
  readonly externalProposals?: readonly ExternalArtDirectionProposal[];
}

export type EffectValidationCode =
  | 'EFFECT_LABEL_OCCLUSION_RISK'
  | 'EFFECT_PRODUCT_GEOMETRY_OVERRIDE'
  | 'EFFECT_PRODUCT_COLOR_OVERRIDE'
  | 'EFFECT_UNSUPPORTED_INGREDIENT_CLAIM'
  | 'EFFECT_UNSUPPORTED_EFFICACY_CLAIM'
  | 'EFFECT_FABRICATED_TEXTURE'
  | 'EFFECT_FABRICATED_PACKAGING'
  | 'EFFECT_USER_RESTRICTION_VIOLATED'
  | 'EFFECT_THEME_INCOMPATIBLE'
  | 'EFFECT_ROLE_INCOMPATIBLE'
  | 'EFFECT_MODE_NONE_HAS_EFFECTS'
  | 'EFFECT_MODE_ACTIVE_MISSING_PRIMARY'
  | 'EFFECT_CONCEPT_CONTRADICTION'
  | 'TREATMENT_EVIDENCE_UNSUPPORTED'
  | 'TREATMENT_CONCENTRATION_WARNING'
  | 'TOO_MANY_SUPPORTING_EFFECTS';

export interface EffectValidationFinding {
  readonly code: EffectValidationCode;
  readonly severity: 'HARD_FAILURE' | 'WARNING' | 'ADVISORY';
  readonly slotId: string | null;
  readonly effectId: string | null;
  readonly message: string;
  readonly repairEligible: boolean;
}

export interface ExtendedDiversityReport {
  readonly slotCount: number;
  readonly uniqueVisualTreatments: number;
  readonly uniqueEffectModes: number;
  readonly uniquePrimaryMechanisms: number;
  readonly uniqueSpatialInteractions: number;
  readonly uniqueEnvironments: number;
  readonly uniqueCompositions: number;
  readonly uniqueLightingArrangements: number;
  readonly uniqueShotScales: number;
  readonly effectFreeAssetCount: number;
  readonly effectsEnabledAssetCount: number;
  readonly hasMixedEffectModes: boolean;
  readonly themeCohesionPreserved: boolean;
  readonly intentionalConsistencyApplied: boolean;
  /**
   * Anti-double-counting planning heuristic in [0, 1] grouping correlated dimensions:
   * executionApproach(treatment+effectMode)=0.20, mechanismAndSpace(mechanism+spatial)=0.24,
   * environment=0.20, composition=0.14, lighting=0.12, shotScale=0.10.
   * Structural planning heuristic ONLY — NOT measured image diversity or visual quality.
   */
  readonly extendedDiversityScore: number;
  readonly warnings: readonly string[];
  readonly heuristicDisclaimer: string;
}

export interface ArtDirectionValidationResult {
  readonly valid: boolean;
  readonly hardFailures: readonly EffectValidationFinding[];
  readonly warnings: readonly EffectValidationFinding[];
  readonly advisories: readonly EffectValidationFinding[];
  readonly repairedSlotIds: readonly string[];
  readonly rejectedEffectIds: readonly string[];
  readonly extendedDiversity: ExtendedDiversityReport;
  readonly baseCampaignValidation: CampaignValidationResult | null;
}
