import { freeze } from '../../generation-preparation/generation-spec';

export type SemanticAlignmentRole = 'PRESERVE' | 'TRANSFORM';

export interface SemanticCrosswalkEntry {
  readonly trainingField: string;
  readonly inferenceCategory: string;
  readonly alignmentRole: SemanticAlignmentRole;
  readonly alignedPhrase: string;
  readonly status: 'ALIGNED' | 'PARTIAL';
  readonly note: string;
}

/**
 * Inference-owned preservation vocabulary aligned with TrainingInstructionCompiler v3.0.0
 * (ai/data-pipeline/recut_dataset/annotation/prompt_compiler.py) without importing the dataset
 * pipeline at runtime.
 */
export const ALIGNED_PRESERVATION_VOCABULARY = freeze({
  containerGeometry: 'original container geometry',
  printedLabel: 'printed product label and layout wherever visible',
  materialFinish: 'material finish',
  productIdentity: 'product identity',
  noOverlays: 'no slogans, claims, captions, watermarks or invented retail packaging',
} as const);

export const TRAINING_INFERENCE_CROSSWALK: readonly SemanticCrosswalkEntry[] = freeze([
  {
    trainingField: 'pair_annotation.identity_constraints',
    inferenceCategory: 'PRODUCT_IDENTITY / PRESERVATION_CONSTRAINT',
    alignmentRole: 'PRESERVE',
    alignedPhrase: ALIGNED_PRESERVATION_VOCABULARY.containerGeometry,
    status: 'ALIGNED',
    note: 'Both pipelines lock container geometry, printed label layout, material finish, and product identity.',
  },
  {
    trainingField: 'product_profile.category + container_type',
    inferenceCategory: 'PRODUCT_IDENTITY',
    alignmentRole: 'PRESERVE',
    alignedPhrase: 'confirmed product category and container form',
    status: 'ALIGNED',
    note: 'Derived strictly from confirmed facts or reference preservation without fabricating attributes.',
  },
  {
    trainingField: 'target_annotation.product_count + box_count + applicator_count',
    inferenceCategory: 'PRESERVATION_CONSTRAINT',
    alignmentRole: 'PRESERVE',
    alignedPhrase: 'exact requested object counts',
    status: 'ALIGNED',
    note: 'Prevents unrequested product duplication or fabricated retail cartons.',
  },
  {
    trainingField: 'target_annotation.visual_attributes.background + materials + props',
    inferenceCategory: 'ASSET_CREATIVE_DIRECTION / THEME_COHESION',
    alignmentRole: 'TRANSFORM',
    alignedPhrase: 'creative scene environment and supporting materials',
    status: 'ALIGNED',
    note: 'Strictly scoped to surrounding scene so product identity remains unchanged.',
  },
  {
    trainingField: 'target_annotation.visual_attributes.lighting + composition + camera_angle',
    inferenceCategory: 'ASSET_CREATIVE_DIRECTION',
    alignmentRole: 'TRANSFORM',
    alignedPhrase: 'role-specific framing, camera perspective, and lighting arrangement',
    status: 'ALIGNED',
    note: 'Drives cross-role visual diversity across Hero, Packaging, Lifestyle, Artistic, Texture, and Alternate Hero.',
  },
  {
    trainingField: 'target_annotation.visual_attributes.visual_effects',
    inferenceCategory: 'ASSET_CREATIVE_DIRECTION / OPTIONAL_CREATIVE_DETAIL',
    alignmentRole: 'TRANSFORM',
    alignedPhrase: 'decorative visual mechanism distinct from product formula',
    status: 'ALIGNED',
    note: 'Separates decorative light/material effects from verified formula texture swatches.',
  },
  {
    trainingField: 'target_annotation.primary_role (HUMAN_CAMEO) vs inference (lifestyle)',
    inferenceCategory: 'ASSET_CREATIVE_DIRECTION',
    alignmentRole: 'TRANSFORM',
    alignedPhrase: 'contextual lifestyle setting (hand-free unless verified human-scale)',
    status: 'PARTIAL',
    note: 'Training uses HUMAN_CAMEO; inference supports hand-free lifestyle and alternate-hero fallback.',
  },
]);

export interface SemanticAlignmentSummary {
  readonly alignmentVersion: string;
  readonly trainingObjectiveReference: string;
  readonly runtimeDatasetDependency: false;
  readonly preservedSemanticDimensions: readonly string[];
  readonly transformedSemanticDimensions: readonly string[];
}

export function buildSemanticAlignmentSummary(options: {
  readonly hasVerifiedPackaging: boolean;
  readonly hasVerifiedTexture: boolean;
  readonly hasHumanScale: boolean;
}): SemanticAlignmentSummary {
  const preserved = [
    ALIGNED_PRESERVATION_VOCABULARY.containerGeometry,
    ALIGNED_PRESERVATION_VOCABULARY.printedLabel,
    ALIGNED_PRESERVATION_VOCABULARY.materialFinish,
    ALIGNED_PRESERVATION_VOCABULARY.productIdentity,
    ...(options.hasVerifiedPackaging ? ['verified retail packaging graphics'] : []),
    ...(options.hasVerifiedTexture ? ['verified formula texture appearance'] : []),
  ];
  const transformed = [
    'scene environment and background',
    'composition and camera perspective',
    'lighting arrangement',
    'supporting decorative materials',
    ...(options.hasHumanScale ? ['scale-accurate daily routine interaction'] : []),
  ];
  return freeze({
    alignmentVersion: 'training-inference-alignment.v1',
    trainingObjectiveReference: 'reference-conditioned-flux-klein-instruction.v3',
    runtimeDatasetDependency: false,
    preservedSemanticDimensions: preserved,
    transformedSemanticDimensions: transformed,
  });
}
