import { freeze } from '../../generation-preparation/generation-spec';
import type { Binding } from '../contract';
import {
  sanitizePromptText,
  type PromptCompilationContext,
} from './compilation-context';
import { ALIGNED_PRESERVATION_VOCABULARY } from './semantic-alignment';

export type InstructionCategory =
  | 'PRODUCT_IDENTITY'
  | 'ASSET_CREATIVE_DIRECTION'
  | 'USER_INTENT'
  | 'REFERENCE_CONDITIONING'
  | 'THEME_COHESION'
  | 'PRESERVATION_CONSTRAINT'
  | 'OPTIONAL_CREATIVE_DETAIL';

export type InstructionOrigin =
  | 'USER_INPUT'
  | 'CONFIRMED_PRODUCT_FACT'
  | 'VALIDATED_VISUAL_EVIDENCE'
  | 'THEME_DNA'
  | 'CREATIVE_CONCEPT'
  | 'REFERENCE_SELECTION'
  | 'PRESERVATION_POLICY'
  | 'COMPILER_DEFAULT';

export interface PromptInstruction {
  readonly instructionId: string;
  readonly semanticKey: string;
  readonly category: InstructionCategory;
  readonly content: string;
  readonly compactContent?: string;
  readonly priority: number;
  readonly required: boolean;
  readonly source: InstructionOrigin;
  readonly sourceField: string;
  readonly evidenceReferences: readonly string[];
  readonly conflictGroup?: string;
}

const REFERENCE_ROLE_LABEL: Readonly<Record<Binding['role'], string>> = {
  FRONT: 'front packaging and label',
  ALTERNATE: 'product shape and materials',
  PACKAGING: 'verified retail carton',
  HUMAN_SCALE: 'relative product scale',
  APPLICATOR: 'applicator appearance',
  TEXTURE: 'verified product texture',
  UNCLASSIFIED: 'visible product identity only',
};

function buildProductIdentityBlock(ctx: PromptCompilationContext): PromptInstruction[] {
  const facts = ctx.input.context.profile.facts;
  const brand = sanitizePromptText(facts.brand);
  const name = sanitizePromptText(facts.name);
  const boundIds = ctx.bindings.map(b => b.mediaId);
  const objects = ctx.asset.requiredObjects
    .map(obj => `${obj.count} × ${sanitizePromptText(obj.name)}`)
    .join(', ');

  const preservationCore = ctx.singleReferenceMode
    ? `Product: ${brand} ${name}. Use image 1 as the primary identity reference; preserve ${ALIGNED_PRESERVATION_VOCABULARY.containerGeometry}, colors, ${ALIGNED_PRESERVATION_VOCABULARY.printedLabel}, and ${ALIGNED_PRESERVATION_VOCABULARY.materialFinish} without inventing unseen sides.`
    : `Product: ${brand} ${name}. Preserve ${ALIGNED_PRESERVATION_VOCABULARY.containerGeometry}, colors, ${ALIGNED_PRESERVATION_VOCABULARY.printedLabel}, and ${ALIGNED_PRESERVATION_VOCABULARY.materialFinish}.`;

  const compactPreservation = ctx.singleReferenceMode
    ? `Product: ${brand} ${name}. Use image 1 as the primary identity reference; preserve shape, colors, label without inventing unseen sides.`
    : `Product: ${brand} ${name}. Preserve original shape, colors, and label.`;

  const list: PromptInstruction[] = [
    freeze({
      instructionId: 'id_product_core',
      semanticKey: 'product.identity.core',
      category: 'PRODUCT_IDENTITY',
      content: preservationCore,
      compactContent: compactPreservation,
      priority: 100,
      required: true,
      source: 'CONFIRMED_PRODUCT_FACT',
      sourceField: 'context.profile.facts',
      evidenceReferences: boundIds,
      conflictGroup: 'product_identity',
    }),
    freeze({
      instructionId: 'id_object_counts',
      semanticKey: 'product.identity.object_counts',
      category: 'PRODUCT_IDENTITY',
      content: `Objects: ${objects}.`,
      priority: 95,
      required: true,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'asset.requiredObjects',
      evidenceReferences: boundIds,
      conflictGroup: 'object_counts',
    }),
  ];

  for (const vf of ctx.confirmedVisualFacts) {
    const cleanVal = sanitizePromptText(vf.value);
    if (!cleanVal) continue;
    list.push(freeze({
      instructionId: `id_visual_${vf.factId}`,
      semanticKey: `product.confirmed_fact.${vf.field}`,
      category: 'PRODUCT_IDENTITY',
      content: `Confirmed ${vf.field}: ${cleanVal}.`,
      priority: 92,
      required: true,
      source: 'CONFIRMED_PRODUCT_FACT',
      sourceField: `context.visualFacts.${vf.field}`,
      evidenceReferences: boundIds,
      conflictGroup: vf.field === 'colors' ? 'product_color' : `product_${vf.field}`,
    }));
  }

  for (const tf of ctx.unselectedTextualFacts) {
    if (!tf.value || ctx.confirmedVisualFacts.some(vf => vf.field === tf.field)) continue;
    list.push(freeze({
      instructionId: `id_unselected_fact_${tf.factId}`,
      semanticKey: `product.textual_evidence.${tf.field}`,
      category: 'PRODUCT_IDENTITY',
      content: `Verified product ${tf.field} (textual evidence): ${tf.value}.`,
      priority: 74,
      required: false,
      source: 'VALIDATED_VISUAL_EVIDENCE',
      sourceField: `evidencePool.factRecords.${tf.field}`,
      evidenceReferences: tf.evidenceMediaIds,
    }));
  }

  return list;
}

function buildAssetDirectionBlock(ctx: PromptCompilationContext): PromptInstruction[] {
  const scene = sanitizePromptText(ctx.asset.scene);
  const framing = sanitizePromptText(ctx.asset.framing);
  const lighting = sanitizePromptText(ctx.asset.lighting);
  const boundIds = ctx.bindings.map(b => b.mediaId);

  const list: PromptInstruction[] = [
    freeze({
      instructionId: 'dir_scene',
      semanticKey: 'direction.scene',
      category: 'ASSET_CREATIVE_DIRECTION',
      content: `Shot (${ctx.asset.effectiveRole}): ${scene}`,
      priority: 96,
      required: true,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'asset.scene',
      evidenceReferences: boundIds,
      conflictGroup: 'scene_environment',
    }),
    freeze({
      instructionId: 'dir_framing',
      semanticKey: 'direction.framing',
      category: 'ASSET_CREATIVE_DIRECTION',
      content: `Framing: ${framing}.`,
      priority: 90,
      required: true,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'asset.framing',
      evidenceReferences: boundIds,
      conflictGroup: 'framing',
    }),
    freeze({
      instructionId: 'dir_lighting',
      semanticKey: 'direction.lighting',
      category: 'ASSET_CREATIVE_DIRECTION',
      content: `Lighting: ${lighting}.`,
      priority: 88,
      required: true,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'asset.lighting',
      evidenceReferences: boundIds,
      conflictGroup: 'lighting',
    }),
  ];

  list.push(freeze({
    instructionId: 'dir_mechanism',
    semanticKey: 'direction.visual_mechanism',
    category: 'ASSET_CREATIVE_DIRECTION',
    content: `Visual mechanism: ${ctx.validatedConcept.visualMechanism.replace(/-/g, ' ')}.`,
    priority: 72,
    required: false,
    source: 'CREATIVE_CONCEPT',
    sourceField: 'validatedConcept.visualMechanism',
    evidenceReferences: boundIds,
  }));

  return list;
}

function buildThemeCohesionBlock(ctx: PromptCompilationContext): PromptInstruction[] {
  const { theme } = ctx.input.plan;
  const palette = theme.palette.join(', ');
  const mood = sanitizePromptText(theme.mood);
  const cleanMaterials = theme.materials.map(sanitizePromptText).filter(Boolean);

  const list: PromptInstruction[] = [
    freeze({
      instructionId: 'theme_core',
      semanticKey: 'theme.cohesion.palette_and_mood',
      category: 'THEME_COHESION',
      content: `Art direction (${theme.themeId}): Mood: ${mood}. Palette: ${palette} (apply to environment and lighting only; keep confirmed product colors unchanged).`,
      compactContent: `Art direction (${theme.themeId}): Palette ${palette} (apply to environment and lighting only; keep confirmed product colors unchanged).`,
      priority: 84,
      required: true,
      source: 'THEME_DNA',
      sourceField: 'plan.theme',
      evidenceReferences: [],
      conflictGroup: 'theme_palette',
    }),
  ];

  if (cleanMaterials.length > 0) {
    list.push(freeze({
      instructionId: 'theme_materials',
      semanticKey: 'theme.cohesion.materials',
      category: 'THEME_COHESION',
      content: `Theme material language: ${cleanMaterials.join(', ')}.`,
      priority: 52,
      required: false,
      source: 'THEME_DNA',
      sourceField: 'plan.theme.materials',
      evidenceReferences: [],
      conflictGroup: 'theme_materials',
    }));
  }

  return list;
}

function buildReferenceConditioningBlock(ctx: PromptCompilationContext): PromptInstruction[] {
  const refParts = ctx.bindings.map(binding => `image ${binding.slot} for ${REFERENCE_ROLE_LABEL[binding.role]}`);
  return [
    freeze({
      instructionId: 'ref_bindings',
      semanticKey: 'reference.conditioning.bindings',
      category: 'REFERENCE_CONDITIONING',
      content: `References: ${refParts.join('; ')}.`,
      priority: 94,
      required: true,
      source: 'REFERENCE_SELECTION',
      sourceField: 'bindings',
      evidenceReferences: ctx.bindings.map(b => b.mediaId),
      conflictGroup: 'references',
    }),
  ];
}

function buildUserIntentBlock(ctx: PromptCompilationContext): PromptInstruction[] {
  const list: PromptInstruction[] = [];
  const restrictions = ctx.resolvedCreativeIntent.hardUserRequirements.explicitRestrictions
    .map(sanitizePromptText)
    .filter(Boolean);
  if (restrictions.length > 0) {
    list.push(freeze({
      instructionId: 'intent_restrictions',
      semanticKey: 'user_intent.restrictions',
      category: 'USER_INTENT',
      content: `User restrictions: ${restrictions.join('; ')}.`,
      priority: 97,
      required: true,
      source: 'USER_INPUT',
      sourceField: 'resolvedCreativeIntent.hardUserRequirements.explicitRestrictions',
      evidenceReferences: [],
      conflictGroup: 'user_restrictions',
    }));
  }
  const reqs = ctx.resolvedCreativeIntent.userPreferences.creativeRequirements
    .map(sanitizePromptText)
    .filter(Boolean);
  if (reqs.length > 0) {
    list.push(freeze({
      instructionId: 'intent_preferences',
      semanticKey: 'user_intent.preferences',
      category: 'USER_INTENT',
      content: `Creative focus: ${reqs.join('; ')}.`,
      priority: 68,
      required: false,
      source: 'USER_INPUT',
      sourceField: 'resolvedCreativeIntent.userPreferences.creativeRequirements',
      evidenceReferences: [],
    }));
  }
  if (ctx.resolvedCreativeIntent.hardUserRequirements.intentionalConsistency) {
    const cue = ctx.resolvedCreativeIntent.hardUserRequirements.consistentEnvironmentCue
      ? sanitizePromptText(ctx.resolvedCreativeIntent.hardUserRequirements.consistentEnvironmentCue)
      : 'consistent campaign stage';
    list.push(freeze({
      instructionId: 'intent_consistency',
      semanticKey: 'user_intent.intentional_consistency',
      category: 'USER_INTENT',
      content: `Maintain intentional scene consistency: ${cue}.`,
      priority: 86,
      required: true,
      source: 'USER_INPUT',
      sourceField: 'resolvedCreativeIntent.hardUserRequirements.intentionalConsistency',
      evidenceReferences: [],
    }));
  }
  return list;
}

function buildPreservationAndOptionalBlocks(ctx: PromptCompilationContext): PromptInstruction[] {
  const extraClauses: string[] = [];
  if (ctx.hasVerifiedPackaging && ctx.asset.effectiveRole === 'packaging') {
    extraClauses.push('Preserve verified packaging graphics.');
  }
  if (ctx.hasVerifiedTexture && ctx.asset.effectiveRole === 'texture') {
    extraClauses.push('Preserve verified formula texture appearance.');
  } else {
    extraClauses.push('Add no invented formula swatch.');
  }

  const list: PromptInstruction[] = [
    freeze({
      instructionId: 'pres_hard_constraints',
      semanticKey: 'preservation.hard_constraints',
      category: 'PRESERVATION_CONSTRAINT',
      content: [
        'Create one clean product photograph. Preserve requested object counts.',
        ...extraClauses,
        `Add ${ALIGNED_PRESERVATION_VOCABULARY.noOverlays}.`,
      ].join(' '),
      compactContent: `One clean product photograph. Preserve object counts. Add ${ALIGNED_PRESERVATION_VOCABULARY.noOverlays}.`,
      priority: 98,
      required: true,
      source: 'PRESERVATION_POLICY',
      sourceField: 'preservation.policy',
      evidenceReferences: [],
      conflictGroup: 'preservation',
    }),
  ];

  const cleanProps = ctx.asset.props.map(sanitizePromptText).filter(Boolean);
  for (let i = 0; i < cleanProps.length; i += 1) {
    list.push(freeze({
      instructionId: `opt_prop_${i}`,
      semanticKey: `optional.prop.${cleanProps[i].toLowerCase()}`,
      category: 'OPTIONAL_CREATIVE_DETAIL',
      content: `Supporting prop: ${cleanProps[i].replace(/\.+$/, '')}.`,
      priority: 40 - i,
      required: false,
      source: 'CREATIVE_CONCEPT',
      sourceField: `asset.props[${i}]`,
      evidenceReferences: [],
      conflictGroup: 'optional_prop',
    }));
  }

  const conceptLead = sanitizePromptText(ctx.input.plan.concept).replace(/\.+$/, '');
  if (conceptLead) {
    list.push(freeze({
      instructionId: 'opt_campaign_concept',
      semanticKey: 'optional.campaign_concept_summary',
      category: 'OPTIONAL_CREATIVE_DETAIL',
      content: `Campaign context: ${conceptLead}.`,
      priority: 30,
      required: false,
      source: 'CREATIVE_CONCEPT',
      sourceField: 'plan.concept',
      evidenceReferences: [],
    }));
  }

  return list;
}

/** Builds structured, prioritized, source-attributed PromptInstructions from PromptCompilationContext. */
export function buildPromptInstructions(ctx: PromptCompilationContext): readonly PromptInstruction[] {
  return freeze([
    ...buildAssetDirectionBlock(ctx),
    ...buildThemeCohesionBlock(ctx),
    ...buildProductIdentityBlock(ctx),
    ...buildReferenceConditioningBlock(ctx),
    ...buildUserIntentBlock(ctx),
    ...buildPreservationAndOptionalBlocks(ctx),
  ]);
}
