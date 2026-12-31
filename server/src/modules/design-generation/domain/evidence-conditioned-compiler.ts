/**
 * Pure domain module for RECUT-DG-S3-P03C:
 * Versioned Evidence-Conditioned Prompt Compilation
 * - Structured Interaction Representation (SIR) Builder & Applicability Guard
 * - Early Product Attribute Anchoring (EPAA) Builder
 * - Semantic Deduplication & Deterministic Prompt Assembly
 *
 * Pure functions only: zero DB, HTTP, provider, filesystem, or generated-transport imports.
 * Historical Prompt Compiler V3.1 remains unchanged and default unless explicitly invoked.
 */

import { sha256Hex } from './digests';
import {
  ADAPTIVE_COMPILER_VERSION,
  VERIFIED_FLUX_WORKER_LIMITS,
  type AdaptiveSubjectType,
} from './adaptive-planning';
import type { StructuredFeedbackCorrection } from './feedback-correction';

export const EVIDENCE_CONDITIONED_COMPILER_VERSION =
  'design-image-compiler.v4-evidence-conditioned' as const;
export const INTERACTION_SPEC_VERSION = 'interaction-spec.v1' as const;
export const PRODUCT_ATTRIBUTE_ANCHOR_VERSION = 'product-attribute-anchor.v1' as const;
export const PROMPT_REFINEMENT_SPEC_VERSION = 'prompt-refinement-spec.v1' as const;

export type EvidenceCompilerInterventionMode =
  | 'BASELINE_V3_1'
  | 'STRUCTURED_INTERACTION_ONLY'
  | 'EARLY_ATTRIBUTE_ANCHORING_ONLY'
  | 'COMBINED_EVIDENCE_CONDITIONED'
  | 'FEEDBACK_GUIDED_ONLY';

export type RefinementApplicabilityStatus =
  | 'APPLICABLE'
  | 'NOT_APPLICABLE'
  | 'INSUFFICIENT_EVIDENCE'
  | 'CONFLICTING_CONCEPT';

export interface StructuredInteractionHandSpec {
  readonly anatomicalSide: 'LEFT' | 'RIGHT';
  readonly action: 'HOLD';
  readonly object: 'SERUM_BOTTLE' | 'DROPPER';
  readonly objectLabel: string;
  readonly contact: 'SECURE_BOTTLE_GRIP' | 'NATURAL_DROPPER_GRIP';
}

export interface StructuredInteractionSpec {
  readonly schemaVersion: typeof INTERACTION_SPEC_VERSION;
  readonly participantCount: 1;
  readonly participantType: 'ADULT';
  readonly visibleHandCount: 2;
  readonly hands: readonly [StructuredInteractionHandSpec, StructuredInteractionHandSpec];
  readonly spatialRelations: readonly [
    {
      readonly subject: 'DROPPER_TIP';
      readonly relation: 'DIRECTLY_ABOVE';
      readonly object: 'BOTTLE_OPENING';
    },
  ];
  readonly productVisibility: {
    readonly preserveFrontLabel: true;
    readonly avoidFingerOcclusion: true;
  };
}

export interface ApplicabilityDecision {
  readonly status: RefinementApplicabilityStatus;
  readonly reason: string;
  readonly matchedSignals: readonly string[];
  readonly blockingSignals: readonly string[];
}

export interface EvidenceAttributeInput {
  readonly id: string;
  readonly factId?: string;
  readonly group:
    | 'geometry_silhouette'
    | 'packaging_anatomy'
    | 'label_anatomy'
    | 'color_identity'
    | 'material_appearance'
    | 'product_texture'
    | 'distinctive_features';
  readonly attribute: string;
  readonly value: string;
  readonly status: 'OBSERVED' | 'INFERRED' | 'UNKNOWN';
  readonly decision?: 'CONFIRM' | 'EDIT' | 'REJECT';
  readonly stale?: boolean;
  readonly visible?: boolean;
  readonly evidenceCount: number;
}

export interface AnchoredProductAttribute {
  readonly sourceObservationId: string;
  readonly sourceFactId?: string;
  readonly group: EvidenceAttributeInput['group'];
  readonly attribute: string;
  readonly phrasedConstraint: string;
}

export interface ProductAttributeAnchorSpec {
  readonly schemaVersion: typeof PRODUCT_ATTRIBUTE_ANCHOR_VERSION;
  readonly anchoredAttributes: readonly AnchoredProductAttribute[];
  readonly excludedAttributes: readonly {
    readonly id: string;
    readonly attribute: string;
    readonly exclusionReason: string;
  }[];
  readonly environmentalMaterialCue: string | null;
  readonly anchorText: string;
}

export interface EvidenceConditionedCompileInput {
  readonly interventionMode: EvidenceCompilerInterventionMode;
  readonly basePrompt: string;
  readonly baseCompilerVersion?: string;
  readonly imagePlanId: string;
  readonly subjectType: AdaptiveSubjectType;
  readonly concept: string;
  readonly creativeIntent: string;
  readonly productInteraction?: string;
  readonly scene?: string;
  readonly composition?: string;
  readonly approvedProfileVersion: number;
  readonly evidenceAttributes?: readonly EvidenceAttributeInput[];
  readonly feedbackCorrection?: StructuredFeedbackCorrection | null;
  readonly maxPromptBytes?: number;
}

export interface EvidenceConditionedCompileResult {
  readonly schemaVersion: typeof PROMPT_REFINEMENT_SPEC_VERSION;
  readonly ok: boolean;
  readonly compilerVersion: string;
  readonly interventionMode: EvidenceCompilerInterventionMode;
  readonly appliedInterventions: readonly ('SIR' | 'EPAA' | 'FEEDBACK')[];
  readonly sirApplicability: ApplicabilityDecision;
  readonly epaaApplicability: ApplicabilityDecision;
  readonly interactionSpec: StructuredInteractionSpec | null;
  readonly attributeAnchorSpec: ProductAttributeAnchorSpec | null;
  readonly feedbackCorrection: StructuredFeedbackCorrection | null;
  readonly sourceConceptId: string;
  readonly approvedProfileVersion: number;
  readonly sourceObservationIds: readonly string[];
  readonly sourceFactIds: readonly string[];
  readonly originalPromptHash: string;
  readonly refinedPrompt: string;
  readonly refinedPromptHash: string;
  readonly promptBytes: number;
  readonly maxPromptBytes: number;
  readonly preservedConstraints: readonly string[];
  readonly deduplicatedClauses: readonly string[];
  readonly fallbackReason: string | null;
  readonly errorCode: 'PROMPT_BYTE_BUDGET_EXCEEDED' | 'CONFLICTING_CONSTRAINTS' | null;
}

const UNSUPPORTED_CONTAINER_PATTERNS: readonly { readonly code: string; readonly re: RegExp }[] = [
  { code: 'PUMP_DISPENSER', re: /\b(?:pump|pumping|pump\s+bottle|pump\s+head|pump\s+nozzle|airless\s+pump)\b/i },
  { code: 'JAR_OR_TUB', re: /\b(?:jar|cream\s+jar|tub|pot|spatula|scoop(?:ing)?)\b/i },
  { code: 'SQUEEZE_TUBE', re: /\b(?:squeeze\s+tube|tube\s+dispens|squeezing\s+(?:the\s+)?tube)\b/i },
  { code: 'SPRAY_MIST', re: /\b(?:spray|mist\s+bottle|atomizer)\b/i },
];

const SINGLE_HAND_OR_CLOSED_PATTERNS: readonly { readonly code: string; readonly re: RegExp }[] = [
  { code: 'SINGLE_HAND_CONCEPT', re: /\b(?:one\s+hand|single\s+hand|a\s+hand\s+holding|one-hand(?:ed)?)\b/i },
  { code: 'CLOSED_BOTTLE_CONCEPT', re: /\b(?:closed\s+bottle|sealed\s+bottle|cap\s+closed|unopened\s+bottle)\b/i },
];

const MULTI_PERSON_PATTERN = /\b(?:two\s+people|two\s+models|couple|friends|multiple\s+people|four\s+hands)\b/i;
const DROPPER_DISPENSING_PATTERN =
  /\b(?:dropper|pipette|dispens(?:e|ing)\s+(?:serum|drops?|liquid)|cap\s+grasped|open\s+neck|detached\s+(?:white\s+)?dropper)\b/i;
const BOTTLE_PATTERN = /\b(?:bottle|serum|flacon)\b/i;
const TWO_HAND_RITUAL_PATTERN =
  /\b(?:hands|two\s+hands|both\s+hands|ritual|poised\s+over\s+bottle|dropper\s+ready)\b/i;

const UNSUPPORTED_EFFICACY_PATTERN =
  /\b(?:clinically\s+proven|100%|guaranteed|cures?|heals?|eliminates?\s+wrinkles?|miracle|dermatologist\s+tested)\b/i;

const UNVERIFIED_MATERIAL_WORDS =
  /\b(?:rubber|silicone|plastic|polypropylene|glass|aluminum|aluminium|metal|metallic|ceramic)\b/i;

const ENVIRONMENTAL_METAL_CUE_PATTERN =
  /\b(brushed\s+champagne\s+metal|champagne\s+metal|brushed\s+gold\s+metal|chrome\s+accent|silver\s+metal)\b/i;

/**
 * Evaluates whether the Structured Interaction Representation (SIR) applies to a confirmed concept.
 * Fails closed for unsupported containers, single-hand holds, non-HANDS concepts, or ambiguous prompts.
 */
export function evaluateStructuredInteractionApplicability(input: {
  readonly subjectType: AdaptiveSubjectType;
  readonly concept: string;
  readonly creativeIntent: string;
  readonly productInteraction?: string;
  readonly scene?: string;
  readonly composition?: string;
  readonly basePrompt: string;
}): ApplicabilityDecision {
  if (input.subjectType === 'PRODUCT_ONLY') {
    return {
      status: 'NOT_APPLICABLE',
      reason: 'PRODUCT_ONLY concepts must never introduce human hands or participants.',
      matchedSignals: [],
      blockingSignals: ['SUBJECT_PRODUCT_ONLY'],
    };
  }
  if (input.subjectType === 'HUMAN_MODEL') {
    return {
      status: 'NOT_APPLICABLE',
      reason: 'HUMAN_MODEL portraits are outside the two-hand bottle-and-dropper SIR scope.',
      matchedSignals: [],
      blockingSignals: ['SUBJECT_HUMAN_MODEL'],
    };
  }

  const conceptCorpus = [
    input.concept,
    input.creativeIntent,
    input.productInteraction ?? '',
    input.scene ?? '',
    input.composition ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const fullCorpus = `${conceptCorpus} ${input.basePrompt}`;

  if (MULTI_PERSON_PATTERN.test(fullCorpus)) {
    return {
      status: 'CONFLICTING_CONCEPT',
      reason: 'Multi-person interaction conflicts with single-adult two-hand SIR.',
      matchedSignals: [],
      blockingSignals: ['MULTI_PERSON_CONCEPT'],
    };
  }

  const unsupportedMatches = UNSUPPORTED_CONTAINER_PATTERNS.filter((p) => p.re.test(conceptCorpus)).map(
    (p) => p.code,
  );
  if (unsupportedMatches.length > 0) {
    return {
      status: 'NOT_APPLICABLE',
      reason: `Unsupported container/dispenser interaction (${unsupportedMatches.join(', ')}) cannot be rewritten into a bottle-and-dropper interaction.`,
      matchedSignals: [],
      blockingSignals: unsupportedMatches,
    };
  }

  const hasDropperInConcept = DROPPER_DISPENSING_PATTERN.test(conceptCorpus);
  const hasDropperDispensing = hasDropperInConcept
    || DROPPER_DISPENSING_PATTERN.test(input.basePrompt);
  const singleHandBlocks = SINGLE_HAND_OR_CLOSED_PATTERNS.filter((p) => p.re.test(conceptCorpus)).map(
    (p) => p.code,
  );
  if (singleHandBlocks.length > 0) {
    return {
      status: hasDropperInConcept ? 'CONFLICTING_CONCEPT' : 'NOT_APPLICABLE',
      reason: `Confirmed concept specifies ${singleHandBlocks.join(', ')}; SIR will not force a second hand or open dropper.`,
      matchedSignals: hasDropperInConcept ? ['DROPPER_MENTIONED'] : [],
      blockingSignals: singleHandBlocks,
    };
  }

  const matchedSignals: string[] = [];
  if (BOTTLE_PATTERN.test(fullCorpus)) matchedSignals.push('SERUM_BOTTLE');
  if (hasDropperDispensing) matchedSignals.push('DROPPER_DISPENSING');
  if (TWO_HAND_RITUAL_PATTERN.test(fullCorpus)) matchedSignals.push('TWO_HAND_INTERACTION');

  if (
    !matchedSignals.includes('SERUM_BOTTLE')
    || !matchedSignals.includes('DROPPER_DISPENSING')
    || !matchedSignals.includes('TWO_HAND_INTERACTION')
  ) {
    return {
      status: 'INSUFFICIENT_EVIDENCE',
      reason: 'Confirmed concept does not unambiguously establish a single-person two-hand bottle-and-dropper interaction.',
      matchedSignals,
      blockingSignals: ['AMBIGUOUS_OR_INCOMPLETE_INTERACTION_CONCEPT'],
    };
  }

  return {
    status: 'APPLICABLE',
    reason: 'Confirmed HANDS concept unambiguously describes a single-person two-hand serum bottle-and-dropper dispensing interaction.',
    matchedSignals,
    blockingSignals: [],
  };
}

function resolveGroundedBottleAndDropperLabels(
  evidenceAttributes: readonly EvidenceAttributeInput[] | undefined,
): { readonly bottleLabel: string; readonly dropperLabel: string } {
  const verified = (evidenceAttributes ?? []).filter(
    (a) =>
      a.status === 'OBSERVED'
      && a.decision !== 'REJECT'
      && !a.stale
      && a.visible !== false
      && a.evidenceCount > 0,
  );
  const joined = verified.map((v) => `${v.attribute} ${v.value}`).join(' ').toLowerCase();
  const hasAmber = /\bamber\b/.test(joined);
  const hasWhiteCap = /\bwhite\b[\s\w]{0,20}\b(?:cap|dropper|bulb|collar)\b|\b(?:cap|dropper|bulb|collar)\b[\s\w]{0,20}\bwhite\b/.test(joined);

  return {
    bottleLabel: hasAmber ? 'amber serum bottle' : 'serum bottle',
    dropperLabel: hasWhiteCap ? 'detached white dropper' : 'detached dropper',
  };
}

export function buildStructuredInteractionSpec(input: {
  readonly evidenceAttributes?: readonly EvidenceAttributeInput[];
}): StructuredInteractionSpec {
  const labels = resolveGroundedBottleAndDropperLabels(input.evidenceAttributes);
  return {
    schemaVersion: INTERACTION_SPEC_VERSION,
    participantCount: 1,
    participantType: 'ADULT',
    visibleHandCount: 2,
    hands: [
      {
        anatomicalSide: 'LEFT',
        action: 'HOLD',
        object: 'SERUM_BOTTLE',
        objectLabel: labels.bottleLabel,
        contact: 'SECURE_BOTTLE_GRIP',
      },
      {
        anatomicalSide: 'RIGHT',
        action: 'HOLD',
        object: 'DROPPER',
        objectLabel: labels.dropperLabel,
        contact: 'NATURAL_DROPPER_GRIP',
      },
    ],
    spatialRelations: [
      {
        subject: 'DROPPER_TIP',
        relation: 'DIRECTLY_ABOVE',
        object: 'BOTTLE_OPENING',
      },
    ],
    productVisibility: {
      preserveFrontLabel: true,
      avoidFingerOcclusion: true,
    },
  };
}

/**
 * Extracts only verified, evidence-linked, non-stale, non-rejected visual attributes for EPAA.
 * Excludes unknown/unvisible attributes (such as unverified collar ribbing), unverified material
 * composition claims, and unsupported marketing efficacy claims.
 */
export function buildProductAttributeAnchorSpec(input: {
  readonly evidenceAttributes?: readonly EvidenceAttributeInput[];
  readonly basePrompt: string;
}): {
  readonly applicability: ApplicabilityDecision;
  readonly spec: ProductAttributeAnchorSpec | null;
} {
  const attrs = input.evidenceAttributes ?? [];
  if (attrs.length === 0) {
    return {
      applicability: {
        status: 'INSUFFICIENT_EVIDENCE',
        reason: 'No approved evidence-linked product attributes were supplied for early anchoring.',
        matchedSignals: [],
        blockingSignals: ['NO_EVIDENCE_ATTRIBUTES'],
      },
      spec: null,
    };
  }

  const anchored: AnchoredProductAttribute[] = [];
  const excluded: { readonly id: string; readonly attribute: string; readonly exclusionReason: string }[] = [];
  const seenNormalized = new Set<string>();

  for (const attr of attrs) {
    const cleanValue = attr.value.trim();
    const cleanAttr = attr.attribute.trim();
    if (attr.decision === 'REJECT') {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'REJECTED_BY_USER' });
      continue;
    }
    if (attr.stale) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'STALE_DERIVED_INTELLIGENCE' });
      continue;
    }
    if (attr.visible === false) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'ATTRIBUTE_NOT_VISIBLE' });
      continue;
    }
    if (attr.status === 'UNKNOWN' || !cleanValue || /^unknown$/i.test(cleanValue) || /^not[_\s-]?visible$/i.test(cleanValue)) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'UNKNOWN_OR_UNOBSERVED' });
      continue;
    }
    if (attr.status === 'INFERRED' && attr.decision !== 'CONFIRM' && attr.decision !== 'EDIT') {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'UNCONFIRMED_INFERENCE' });
      continue;
    }
    if (attr.evidenceCount < 1 && attr.decision !== 'EDIT') {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'MISSING_VISUAL_EVIDENCE' });
      continue;
    }
    if (UNSUPPORTED_EFFICACY_PATTERN.test(cleanValue)) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'UNSUPPORTED_EFFICACY_CLAIM' });
      continue;
    }
    // Prevent asserting physical material composition unless grounded in material_appearance group
    if (
      attr.group !== 'material_appearance'
      && UNVERIFIED_MATERIAL_WORDS.test(cleanValue)
      && /\b(?:rubber|silicone|polypropylene|aluminum|aluminium)\b/i.test(cleanValue)
    ) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'UNVERIFIED_MATERIAL_COMPOSITION' });
      continue;
    }
    // Guard against unverified collar ribbing (S3-P03B.2 audit finding)
    if (/\bribbed|ribbing\b/i.test(`${cleanAttr} ${cleanValue}`) && (attr.status !== 'OBSERVED' || attr.evidenceCount < 1)) {
      excluded.push({ id: attr.id, attribute: cleanAttr, exclusionReason: 'UNVERIFIED_COLLAR_RIBBING' });
      continue;
    }

    const normKey = `${cleanAttr.toLowerCase()}::${cleanValue.toLowerCase()}`;
    if (seenNormalized.has(normKey)) continue;
    seenNormalized.add(normKey);

    // Keep observable phrasing concise and faithful
    const phrasedConstraint = cleanValue.toLowerCase().includes(cleanAttr.toLowerCase())
      ? cleanValue
      : `${cleanAttr}: ${cleanValue}`;

    anchored.push({
      sourceObservationId: attr.id,
      ...(attr.factId ? { sourceFactId: attr.factId } : {}),
      group: attr.group,
      attribute: cleanAttr,
      phrasedConstraint,
    });
  }

  if (anchored.length === 0) {
    return {
      applicability: {
        status: 'INSUFFICIENT_EVIDENCE',
        reason: 'All candidate product attributes were excluded as unverified, rejected, stale, or not visible.',
        matchedSignals: [],
        blockingSignals: excluded.map((e) => e.exclusionReason),
      },
      spec: {
        schemaVersion: PRODUCT_ATTRIBUTE_ANCHOR_VERSION,
        anchoredAttributes: [],
        excludedAttributes: excluded,
        environmentalMaterialCue: null,
        anchorText: '',
      },
    };
  }

  // Cap at top 4 concise verified attributes to stay crisp and well within worker byte budget
  const selected = anchored.slice(0, 4);
  const envMatch = input.basePrompt.match(ENVIRONMENTAL_METAL_CUE_PATTERN);
  const environmentalMaterialCue = envMatch ? envMatch[1]! : null;
  const formattedList = selected.map((item) => item.phrasedConstraint).join('; ');
  const separationClause = environmentalMaterialCue
    ? ` ${environmentalMaterialCue.charAt(0).toUpperCase()}${environmentalMaterialCue.slice(1)} is an environmental styling material only.`
    : '';
  const anchorText = `Preserve the original ${formattedList} exactly as shown in the product references.${separationClause}`;

  return {
    applicability: {
      status: 'APPLICABLE',
      reason: `Anchored ${selected.length} verified product attribute(s) early in the primary subject description.`,
      matchedSignals: selected.map((a) => a.sourceObservationId),
      blockingSignals: [],
    },
    spec: {
      schemaVersion: PRODUCT_ATTRIBUTE_ANCHOR_VERSION,
      anchoredAttributes: selected,
      excludedAttributes: excluded,
      environmentalMaterialCue,
      anchorText,
    },
  };
}

function applyStructuredInteractionToPrompt(
  basePrompt: string,
  spec: StructuredInteractionSpec,
): {
  readonly ok: boolean;
  readonly prompt: string;
  readonly deduplicatedClauses: readonly string[];
  readonly preservedConstraints: readonly string[];
  readonly fallbackReason: string | null;
} {
  const paragraphs = basePrompt.split('\n\n');
  const handIdx = paragraphs.findIndex((p) => /^Hand interaction:/i.test(p.trim()));
  const sceneIdx = paragraphs.findIndex((p) => /^Scene\s*\(/i.test(p.trim()));

  if (handIdx === -1 || sceneIdx === -1) {
    return {
      ok: false,
      prompt: basePrompt,
      deduplicatedClauses: [],
      preservedConstraints: [],
      fallbackReason: 'SAFE_SEMANTIC_REPLACEMENT_UNAVAILABLE',
    };
  }

  const leftHand = spec.hands.find((h) => h.anatomicalSide === 'LEFT')!;
  const rightHand = spec.hands.find((h) => h.anatomicalSide === 'RIGHT')!;

  const compiledHandParagraph =
    `Hand interaction: A single adult person's two hands perform one coherent skincare dispensing ritual. ` +
    `The person's anatomical left hand securely holds the ${leftHand.objectLabel} with the front label unobstructed toward the camera and fingers clear of the label. ` +
    `Their anatomical right hand holds the ${rightHand.objectLabel}, with its tip positioned directly above the bottle opening. ` +
    `Both hands have natural anatomy, realistic skin texture, natural product scale, and physically plausible contact with the objects.`;

  // Safely parse & deduplicate ONLY redundant hand-pose clauses inside the Scene paragraph,
  // preserving camera, lighting, surface, overhead view, and geometric layout verbatim.
  const originalScene = paragraphs[sceneIdx]!;
  const cameraMatch = originalScene.match(/Camera:\s*.+?\.(?=\s|$)/i);
  const lightingMatch = originalScene.match(/Lighting:\s*.+?\.(?=\s|$)/i);
  const surfaceMatch = originalScene.match(/\):\s*([^.,]+(?:surface|stone|slab|silk|backdrop|linen|table)?)/i);
  const hasOverhead = /\boverhead\b/i.test(originalScene);
  const hasGeometric = /\bgeometric\s+layout\b/i.test(originalScene);

  const surfaceText = surfaceMatch ? surfaceMatch[1]!.trim() : 'Clean editorial surface';
  const cameraText = cameraMatch ? ` ${cameraMatch[0]}` : '';
  const lightingText = lightingMatch ? ` ${lightingMatch[0]}` : '';
  const compositionLead = hasOverhead
    ? hasGeometric
      ? 'Overhead view, balanced geometric layout framing the single-person two-hand bottle-and-dropper interaction.'
      : 'Overhead view framing the single-person two-hand bottle-and-dropper interaction.'
    : 'Balanced editorial composition framing the single-person two-hand bottle-and-dropper interaction.';

  const compiledSceneParagraph =
    `Scene (Skincare serum dispensing ritual): ${surfaceText}${hasOverhead ? ' viewed from above' : ''}. ` +
    `Placement: Bottle held upright with label fully visible and dropper poised directly above the open neck.${cameraText} ` +
    `Composition: ${compositionLead}${lightingText}`;

  const updated = [...paragraphs];
  updated[handIdx] = compiledHandParagraph;
  updated[sceneIdx] = compiledSceneParagraph;

  const deduplicatedClauses: string[] = [
    paragraphs[handIdx]!,
    originalScene,
  ];
  const preservedConstraints: string[] = [
    'hero_product_identity',
    'campaign_art_direction',
    'photography_style',
    'styling_palette_and_materials',
    'safety_and_overlay_guards',
    ...(cameraMatch ? ['camera_settings'] : []),
    ...(lightingMatch ? ['lighting_setup'] : []),
    ...(hasOverhead ? ['overhead_view'] : []),
  ];

  return {
    ok: true,
    prompt: updated.join('\n\n'),
    deduplicatedClauses,
    preservedConstraints,
    fallbackReason: null,
  };
}

function applyEarlyAttributeAnchorToPrompt(
  prompt: string,
  anchorText: string,
): { readonly prompt: string; readonly preservedConstraints: readonly string[] } {
  const paragraphs = prompt.split('\n\n');
  if (paragraphs.length === 0) {
    return { prompt: anchorText, preservedConstraints: ['early_product_attribute_anchor'] };
  }
  const updated = [...paragraphs];
  // Avoid duplicating the exact anchor if it is already present in paragraph 0
  if (!updated[0]!.includes(anchorText)) {
    updated[0] = `${updated[0]!} ${anchorText}`;
  }
  return {
    prompt: updated.join('\n\n'),
    preservedConstraints: ['early_product_attribute_anchor', 'environmental_material_separation'],
  };
}

const FEEDBACK_CLAUSE_PREFIX_PATTERN =
  /^(?:Single-assembly integrity|Strict object count|Color and material fidelity|Hand anatomy refinement|Label clarity and unobstructed framing|Background restraint):/i;

const TRAILING_GUARD_PARAGRAPH_PATTERN =
  /^(?:Safety|Negative|Avoid|Constraints|Guardrails|Restrictions|Keep the):/i;

function applyFeedbackCorrectionToPrompt(
  basePrompt: string,
  correction: StructuredFeedbackCorrection,
): {
  readonly prompt: string;
  readonly deduplicatedClauses: readonly string[];
  readonly preservedConstraints: readonly string[];
} {
  const rawParagraphs = basePrompt.split('\n\n');
  const deduplicatedClauses: string[] = [];
  const preservedConstraints: string[] = [
    'feedback_guided_controlled_intervention',
    `feedback_category_${correction.category.toLowerCase()}`,
  ];

  // Determine the prefix of the incoming corrective clause so re-applying on V2 -> V3
  // replaces any earlier paragraph for the same category cleanly instead of bloating.
  const incomingPrefixMatch = correction.correctiveClauseEn.match(/^([^:]+:)/);
  const incomingPrefix = incomingPrefixMatch ? incomingPrefixMatch[1]!.toLowerCase() : null;

  const filteredParagraphs: string[] = [];
  for (const para of rawParagraphs) {
    const trimmed = para.trim();
    if (
      incomingPrefix
      && FEEDBACK_CLAUSE_PREFIX_PATTERN.test(trimmed)
      && trimmed.toLowerCase().startsWith(incomingPrefix)
    ) {
      deduplicatedClauses.push(para);
      continue;
    }

    let nextPara = para;
    if (!TRAILING_GUARD_PARAGRAPH_PATTERN.test(trimmed)) {
      if (correction.conflictPatternsToResolve.includes('CLOSED_CAP_CONFLICT')) {
        const replaced = nextPara
          .replace(/\b(?:closed|sealed|unopened)\s+(?:serum\s+)?bottle\b/gi, 'open serum bottle')
          .replace(/\bcap\s+(?:firmly\s+)?closed\b/gi, 'open neck with single detached dropper')
          .replace(
            /\bwith\s+the\s+cap\s+(?:firmly\s+)?(?:on|closed|attached)\b/gi,
            'with the single dropper detached for open use',
          );
        if (replaced !== nextPara) {
          deduplicatedClauses.push(nextPara);
          nextPara = replaced;
          preservedConstraints.push('resolved_closed_cap_conflict');
        }
      }

      if (correction.conflictPatternsToResolve.includes('DETACHED_DROPPER_CONFLICT')) {
        const replaced = nextPara
          .replace(/\bdetached\s+(?:white\s+)?dropper\b/gi, 'single intact closed dropper cap')
          .replace(
            /\bdropper\s+(?:tip\s+)?poised\s+(?:directly\s+)?above\s+(?:the\s+)?(?:open\s+)?(?:bottle\s+)?(?:neck|opening)\b/gi,
            'single intact dropper cap properly fitted on the bottle',
          )
          .replace(/\bopen\s+neck\b/gi, 'closed bottle neck');
        if (replaced !== nextPara) {
          deduplicatedClauses.push(nextPara);
          nextPara = replaced;
          preservedConstraints.push('resolved_detached_dropper_conflict');
        }
      }
    }

    filteredParagraphs.push(nextPara);
  }

  if (filteredParagraphs.length === 0) {
    filteredParagraphs.push(basePrompt);
  }

  // Anchor concise high-priority constraint into paragraph 0 without duplicating it.
  if (correction.anchorParagraph0En && !filteredParagraphs[0]!.includes(correction.anchorParagraph0En)) {
    filteredParagraphs[0] = `${filteredParagraphs[0]!} ${correction.anchorParagraph0En}`;
    preservedConstraints.push('early_feedback_anchor');
  }

  // Insert structured corrective clause right before trailing guard paragraph (or append).
  const guardIdx = filteredParagraphs.findIndex(
    (p, idx) => idx > 0 && TRAILING_GUARD_PARAGRAPH_PATTERN.test(p.trim()),
  );
  if (guardIdx !== -1) {
    filteredParagraphs.splice(guardIdx, 0, correction.correctiveClauseEn);
  } else {
    filteredParagraphs.push(correction.correctiveClauseEn);
  }

  return {
    prompt: filteredParagraphs.join('\n\n'),
    deduplicatedClauses,
    preservedConstraints,
  };
}

/**
 * Deterministic versioned candidate compiler (`design-image-compiler.v4-evidence-conditioned`).
 * Supports BASELINE_V3_1, STRUCTURED_INTERACTION_ONLY, EARLY_ATTRIBUTE_ANCHORING_ONLY,
 * COMBINED_EVIDENCE_CONDITIONED, and FEEDBACK_GUIDED_ONLY independently with fail-closed
 * applicability guards and strict UTF-8 byte-limit validation.
 */
export function compileEvidenceConditionedPrompt(
  input: EvidenceConditionedCompileInput,
): EvidenceConditionedCompileResult {
  const maxPromptBytes = input.maxPromptBytes ?? VERIFIED_FLUX_WORKER_LIMITS.maxPromptBytes;
  const originalPromptHash = sha256Hex(input.basePrompt);
  const baseCompiler = input.baseCompilerVersion ?? ADAPTIVE_COMPILER_VERSION;

  const sirApplicability = evaluateStructuredInteractionApplicability({
    subjectType: input.subjectType,
    concept: input.concept,
    creativeIntent: input.creativeIntent,
    productInteraction: input.productInteraction,
    scene: input.scene,
    composition: input.composition,
    basePrompt: input.basePrompt,
  });

  const epaaEval = buildProductAttributeAnchorSpec({
    evidenceAttributes: input.evidenceAttributes,
    basePrompt: input.basePrompt,
  });

  if (input.interventionMode === 'BASELINE_V3_1') {
    const promptBytes = Buffer.byteLength(input.basePrompt, 'utf8');
    return {
      schemaVersion: PROMPT_REFINEMENT_SPEC_VERSION,
      ok: promptBytes <= maxPromptBytes,
      compilerVersion: baseCompiler,
      interventionMode: 'BASELINE_V3_1',
      appliedInterventions: [],
      sirApplicability,
      epaaApplicability: epaaEval.applicability,
      interactionSpec: null,
      attributeAnchorSpec: null,
      feedbackCorrection: null,
      sourceConceptId: input.imagePlanId,
      approvedProfileVersion: input.approvedProfileVersion,
      sourceObservationIds: [],
      sourceFactIds: [],
      originalPromptHash,
      refinedPrompt: input.basePrompt,
      refinedPromptHash: originalPromptHash,
      promptBytes,
      maxPromptBytes,
      preservedConstraints: ['baseline_v3_1_unchanged'],
      deduplicatedClauses: [],
      fallbackReason: null,
      errorCode: promptBytes <= maxPromptBytes ? null : 'PROMPT_BYTE_BUDGET_EXCEEDED',
    };
  }

  let workingPrompt = input.basePrompt;
  const appliedInterventions: ('SIR' | 'EPAA' | 'FEEDBACK')[] = [];
  const preservedConstraints = new Set<string>(['original_product_identity', 'original_art_direction']);
  const deduplicatedClauses: string[] = [];
  let interactionSpec: StructuredInteractionSpec | null = null;
  let attributeAnchorSpec: ProductAttributeAnchorSpec | null = null;
  let appliedFeedbackCorrection: StructuredFeedbackCorrection | null = null;
  let fallbackReason: string | null = null;

  if (input.interventionMode === 'FEEDBACK_GUIDED_ONLY') {
    const correction = input.feedbackCorrection ?? null;
    if (!correction || !correction.correctiveClauseEn.trim()) {
      const promptBytes = Buffer.byteLength(input.basePrompt, 'utf8');
      return {
        schemaVersion: PROMPT_REFINEMENT_SPEC_VERSION,
        ok: false,
        compilerVersion: baseCompiler,
        interventionMode: 'FEEDBACK_GUIDED_ONLY',
        appliedInterventions: [],
        sirApplicability,
        epaaApplicability: epaaEval.applicability,
        interactionSpec: null,
        attributeAnchorSpec: null,
        feedbackCorrection: null,
        sourceConceptId: input.imagePlanId,
        approvedProfileVersion: input.approvedProfileVersion,
        sourceObservationIds: [],
        sourceFactIds: [],
        originalPromptHash,
        refinedPrompt: input.basePrompt,
        refinedPromptHash: originalPromptHash,
        promptBytes,
        maxPromptBytes,
        preservedConstraints: [...preservedConstraints],
        deduplicatedClauses: [],
        fallbackReason: 'Missing structured feedback correction specification.',
        errorCode: 'CONFLICTING_CONSTRAINTS',
      };
    }

    const patched = applyFeedbackCorrectionToPrompt(workingPrompt, correction);
    workingPrompt = patched.prompt;
    appliedFeedbackCorrection = correction;
    appliedInterventions.push('FEEDBACK');
    deduplicatedClauses.push(...patched.deduplicatedClauses);
    for (const c of patched.preservedConstraints) preservedConstraints.add(c);
  }

  const wantSir =
    input.interventionMode === 'STRUCTURED_INTERACTION_ONLY'
    || input.interventionMode === 'COMBINED_EVIDENCE_CONDITIONED';
  const wantEpaa =
    input.interventionMode === 'EARLY_ATTRIBUTE_ANCHORING_ONLY'
    || input.interventionMode === 'COMBINED_EVIDENCE_CONDITIONED';

  if (wantSir) {
    if (sirApplicability.status === 'CONFLICTING_CONCEPT') {
      const promptBytes = Buffer.byteLength(input.basePrompt, 'utf8');
      return {
        schemaVersion: PROMPT_REFINEMENT_SPEC_VERSION,
        ok: false,
        compilerVersion: baseCompiler,
        interventionMode: input.interventionMode,
        appliedInterventions: [],
        sirApplicability,
        epaaApplicability: epaaEval.applicability,
        interactionSpec: null,
        attributeAnchorSpec: null,
        feedbackCorrection: null,
        sourceConceptId: input.imagePlanId,
        approvedProfileVersion: input.approvedProfileVersion,
        sourceObservationIds: [],
        sourceFactIds: [],
        originalPromptHash,
        refinedPrompt: input.basePrompt,
        refinedPromptHash: originalPromptHash,
        promptBytes,
        maxPromptBytes,
        preservedConstraints: [...preservedConstraints],
        deduplicatedClauses: [],
        fallbackReason: sirApplicability.reason,
        errorCode: 'CONFLICTING_CONSTRAINTS',
      };
    }

    if (sirApplicability.status === 'APPLICABLE') {
      const builtSpec = buildStructuredInteractionSpec({
        evidenceAttributes: input.evidenceAttributes,
      });
      const sirApplied = applyStructuredInteractionToPrompt(workingPrompt, builtSpec);
      if (sirApplied.ok) {
        workingPrompt = sirApplied.prompt;
        interactionSpec = builtSpec;
        appliedInterventions.push('SIR');
        deduplicatedClauses.push(...sirApplied.deduplicatedClauses);
        for (const c of sirApplied.preservedConstraints) preservedConstraints.add(c);
      } else {
        fallbackReason = sirApplied.fallbackReason;
      }
    } else {
      fallbackReason = sirApplicability.reason;
    }
  }

  if (wantEpaa) {
    if (epaaEval.applicability.status === 'APPLICABLE' && epaaEval.spec && epaaEval.spec.anchorText.length > 0) {
      const anchored = applyEarlyAttributeAnchorToPrompt(workingPrompt, epaaEval.spec.anchorText);
      workingPrompt = anchored.prompt;
      attributeAnchorSpec = epaaEval.spec;
      appliedInterventions.push('EPAA');
      for (const c of anchored.preservedConstraints) preservedConstraints.add(c);
    } else if (!fallbackReason) {
      fallbackReason = epaaEval.applicability.reason;
    }
  }

  const combinedSourceObservationIds = Array.from(
    new Set([
      ...(attributeAnchorSpec?.anchoredAttributes.map((a) => a.sourceObservationId) ?? []),
      ...(appliedFeedbackCorrection?.sourceObservationIds ?? []),
    ]),
  );
  const combinedSourceFactIds = Array.from(
    new Set([
      ...(attributeAnchorSpec?.anchoredAttributes
        .map((a) => a.sourceFactId)
        .filter((id): id is string => Boolean(id)) ?? []),
      ...(appliedFeedbackCorrection?.sourceFactIds ?? []),
    ]),
  );

  const finalBytes = Buffer.byteLength(workingPrompt, 'utf8');
  if (finalBytes > maxPromptBytes) {
    // Never silently drop a protected constraint to fit the byte limit.
    return {
      schemaVersion: PROMPT_REFINEMENT_SPEC_VERSION,
      ok: false,
      compilerVersion: baseCompiler,
      interventionMode: input.interventionMode,
      appliedInterventions: [],
      sirApplicability,
      epaaApplicability: epaaEval.applicability,
      interactionSpec,
      attributeAnchorSpec,
      feedbackCorrection: appliedFeedbackCorrection,
      sourceConceptId: input.imagePlanId,
      approvedProfileVersion: input.approvedProfileVersion,
      sourceObservationIds: combinedSourceObservationIds,
      sourceFactIds: combinedSourceFactIds,
      originalPromptHash,
      refinedPrompt: input.basePrompt,
      refinedPromptHash: originalPromptHash,
      promptBytes: finalBytes,
      maxPromptBytes,
      preservedConstraints: [...preservedConstraints],
      deduplicatedClauses: [],
      fallbackReason: `Refined prompt (${finalBytes} UTF-8 bytes) exceeds worker limit (${maxPromptBytes} bytes); protected constraints were not dropped.`,
      errorCode: 'PROMPT_BYTE_BUDGET_EXCEEDED',
    };
  }

  const refinedPromptHash = sha256Hex(workingPrompt);
  const usedV4 = appliedInterventions.length > 0;

  return {
    schemaVersion: PROMPT_REFINEMENT_SPEC_VERSION,
    ok: true,
    compilerVersion: usedV4 ? EVIDENCE_CONDITIONED_COMPILER_VERSION : baseCompiler,
    interventionMode: input.interventionMode,
    appliedInterventions,
    sirApplicability,
    epaaApplicability: epaaEval.applicability,
    interactionSpec,
    attributeAnchorSpec,
    feedbackCorrection: appliedFeedbackCorrection,
    sourceConceptId: input.imagePlanId,
    approvedProfileVersion: input.approvedProfileVersion,
    sourceObservationIds: combinedSourceObservationIds,
    sourceFactIds: combinedSourceFactIds,
    originalPromptHash,
    refinedPrompt: workingPrompt,
    refinedPromptHash,
    promptBytes: finalBytes,
    maxPromptBytes,
    preservedConstraints: [...preservedConstraints],
    deduplicatedClauses,
    fallbackReason: usedV4 ? null : (fallbackReason ?? 'Intervention not applicable; retained V3.1 prompt.'),
    errorCode: null,
  };
}
