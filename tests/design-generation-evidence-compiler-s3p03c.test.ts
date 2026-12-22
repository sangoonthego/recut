import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ADAPTIVE_COMPILER_VERSION,
  EVIDENCE_CONDITIONED_COMPILER_VERSION,
  buildProductAttributeAnchorSpec,
  compileEvidenceConditionedPrompt,
  evaluateStructuredInteractionApplicability,
  type EvidenceAttributeInput,
} from '../server/src/modules/design-generation/index';

const C03_V3_1_PROMPT = `Sculptural Luxury skincare advertising photograph featuring Good Molecules Discoloration Correcting Serum. The exact Good Molecules Discoloration Correcting Serum shown in <ref_image_0> is the hero product; use <ref_image_1> as supporting geometry and proportion reference.

Hand interaction: Hands gently hold cap, thumb clear of label, natural anatomy. Keep front label unobstructed toward camera, realistic skin texture, natural product scale, and natural hand anatomy.

Scene (Hands dispensing serum in a ritualistic pose): Soft suede surface, hands poised over bottle from above. Placement: Cap grasped, dropper ready, label fully visible. Camera: 100mm macro f/2.5, 1/160s. Composition: Overhead view, geometric layout of hands and bottle. Lighting: Side directional light casting soft shadows.

Campaign direction (Sculptural Luxury Celebration of the serum): Warm gold and deep bronze palette, controlled key light, sculpted shadows, tactile textures. Atmosphere: Elegant, poised, tactile luxury with subtle motion.

Photography style: controlled directional studio key light, luminous specularity on silk folds; monumental hero framing, sweeping fabric movement.

Styling palette & materials: Champagne silk gold, studio sand, sculptural taupe, deep bronze contrast the label hues; materials inspired by champagne silk satin folds, matte mineral travertine stone, brushed champagne metal.

Preserve exact product identity, original silhouette, cap, and label artwork: 30 mL / 1 fl oz.

Additional preservation note: Fingers must not cover label or brand name.

Only the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks. Do not invent unverified packaging, ingredients, or product formulation texture. Luxury stone and metallic accents are environmental styling only; never alter the actual product bottle material or cap finish.`;

const B01_V3_1_PROMPT = `Sculptural Luxury skincare advertising photograph featuring Good Molecules Discoloration Correcting Serum. The exact Good Molecules Discoloration Correcting Serum shown in <ref_image_0> is the hero product; use <ref_image_1> as supporting geometry and proportion reference.

Subject restriction: product-only still life composition with zero people, models, faces, or visible hands.

Scene (Sculptural hero of the serum): Matte travertine slab with a flowing champagne-silk fold behind the bottle. Placement: Bottle centered, front label facing camera, label fully visible. Camera: 50mm lens, f/2.8, eye-level perspective. Composition: Centered, low angle to accent height, subtle depth layers. Lighting: Key light left, soft fill, rim highlight on silk, gentle shadow on stone.

Campaign direction (Sculptural Luxury Hero): Monumental centered framing, controlled key light, soft shadows, highlight label contrast. Atmosphere: Quiet, tactile luxury with refined elegance.

Photography style: controlled directional studio key light, luminous specularity on silk folds; monumental hero framing, sweeping fabric movement.

Styling palette & materials: Warm gold and deep bronze stone backdrop paired with champagne-silk sheen; materials inspired by champagne silk satin folds, matte mineral travertine stone, brushed champagne metal.

Preserve the referenced bottle silhouette, cap, material finish, proportions, and original front label artwork without redesigning the packaging.

Only the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks. Do not invent unverified packaging, ingredients, or product formulation texture. Luxury stone and metallic accents are environmental styling only; never alter the actual product bottle material or cap finish.`;

const VERIFIED_SERUM_ATTRIBUTES: readonly EvidenceAttributeInput[] = [
  {
    id: 'obs-bottle-color',
    factId: 'fact-packaging-1',
    group: 'color_identity',
    attribute: 'bottle color',
    value: 'amber bottle body',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 2,
  },
  {
    id: 'obs-dropper-bulb',
    factId: 'fact-cap-1',
    group: 'packaging_anatomy',
    attribute: 'dropper bulb',
    value: 'matte white dropper bulb',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 2,
  },
  {
    id: 'obs-collar',
    factId: 'fact-cap-2',
    group: 'packaging_anatomy',
    attribute: 'cap collar',
    value: 'matte white collar',
    status: 'OBSERVED',
    decision: 'CONFIRM',
    evidenceCount: 2,
  },
];

describe('RECUT-DG-S3-P03C — Stage A: Evidence-Conditioned Compiler Validation (CP01–CP14)', () => {
  it('CP01: supported two-hand bottle-and-dropper dispensing triggers SIR and compiles anatomical left/right prompt', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: C03_V3_1_PROMPT,
      imagePlanId: 'image-03',
      subjectType: 'HANDS',
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Overhead dispensing ritual with bottle and dropper',
      productInteraction: 'Hands gently hold cap, dropper ready above bottle',
      approvedProfileVersion: 1,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
    });

    assert.equal(res.ok, true);
    assert.equal(res.sirApplicability.status, 'APPLICABLE');
    assert.equal(res.compilerVersion, EVIDENCE_CONDITIONED_COMPILER_VERSION);
    assert.deepEqual(res.appliedInterventions, ['SIR']);
    assert.ok(res.interactionSpec !== null);
    assert.equal(res.interactionSpec!.visibleHandCount, 2);
    assert.match(res.refinedPrompt, /anatomical left hand securely holds the amber serum bottle/i);
    assert.match(res.refinedPrompt, /anatomical right hand holds the detached white dropper/i);
    assert.match(res.refinedPrompt, /directly above the bottle opening/i);
    assert.ok(res.promptBytes <= 2800);
  });

  it('CP02: one-hand closed bottle concept does not force a second hand', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: C03_V3_1_PROMPT.replace('Hands gently hold cap', 'One hand holds closed bottle'),
      imagePlanId: 'image-02',
      subjectType: 'HANDS',
      concept: 'Single hand holding closed bottle against sunlit plaster',
      creativeIntent: 'Show scale with one hand holding a closed bottle',
      productInteraction: 'One hand holding closed bottle',
      approvedProfileVersion: 1,
    });

    assert.equal(res.sirApplicability.status, 'NOT_APPLICABLE');
    assert.deepEqual(res.appliedInterventions, []);
    assert.equal(res.refinedPrompt, C03_V3_1_PROMPT.replace('Hands gently hold cap', 'One hand holds closed bottle'));
    assert.equal(res.compilerVersion, ADAPTIVE_COMPILER_VERSION);
  });

  it('CP03: PRODUCT_ONLY never introduces human participants or hands', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: B01_V3_1_PROMPT,
      imagePlanId: 'image-01',
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero packshot on travertine',
      creativeIntent: 'Highlight bottle silhouette with zero humans',
      approvedProfileVersion: 3,
    });

    assert.equal(res.sirApplicability.status, 'NOT_APPLICABLE');
    assert.deepEqual(res.appliedInterventions, []);
    assert.equal(res.refinedPrompt, B01_V3_1_PROMPT);
    assert.doesNotMatch(res.refinedPrompt, /anatomical left hand/i);
  });

  it('CP04: unsupported pump interaction safely falls back without rewriting into dropper', () => {
    const pumpPrompt = B01_V3_1_PROMPT.replace('Subject restriction:', 'Hand interaction: Hand presses pump bottle nozzle.');
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: pumpPrompt,
      imagePlanId: 'image-pump',
      subjectType: 'HANDS',
      concept: 'Hands dispensing lotion from an airless pump bottle',
      creativeIntent: 'Show lotion pump action',
      productInteraction: 'Pressing pump head with fingers',
      approvedProfileVersion: 1,
    });

    assert.equal(res.sirApplicability.status, 'NOT_APPLICABLE');
    assert.ok(res.sirApplicability.blockingSignals.includes('PUMP_DISPENSER'));
    assert.deepEqual(res.appliedInterventions, []);
    assert.equal(res.refinedPrompt, pumpPrompt);
  });

  it('CP05: unsupported jar interaction safely falls back without inventing pipette', () => {
    const jarPrompt = B01_V3_1_PROMPT.replace('Subject restriction:', 'Hand interaction: Fingers scoop cream from open jar.');
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: jarPrompt,
      imagePlanId: 'image-jar',
      subjectType: 'HANDS',
      concept: 'Hands applying moisturizer from open cream jar with spatula',
      creativeIntent: 'Highlight rich cream jar texture',
      approvedProfileVersion: 1,
    });

    assert.equal(res.sirApplicability.status, 'NOT_APPLICABLE');
    assert.ok(res.sirApplicability.blockingSignals.includes('JAR_OR_TUB'));
    assert.deepEqual(res.appliedInterventions, []);
    assert.equal(res.refinedPrompt, jarPrompt);
  });

  it('CP06: ambiguous HANDS interaction fails closed to INSUFFICIENT_EVIDENCE without inventing structure', () => {
    const ambiguous = 'Minimalist editorial photograph of a cosmetic product on warm stone.';
    const evalRes = evaluateStructuredInteractionApplicability({
      subjectType: 'HANDS',
      concept: 'Artistic tactile skincare moment',
      creativeIntent: 'Evoke calm editorial warmth',
      basePrompt: ambiguous,
    });

    assert.equal(evalRes.status, 'INSUFFICIENT_EVIDENCE');
    const compiled = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: ambiguous,
      imagePlanId: 'image-ambig',
      subjectType: 'HANDS',
      concept: 'Artistic tactile skincare moment',
      creativeIntent: 'Evoke calm editorial warmth',
      approvedProfileVersion: 1,
    });
    assert.equal(compiled.ok, true);
    assert.deepEqual(compiled.appliedInterventions, []);
    assert.equal(compiled.refinedPrompt, ambiguous);
  });

  it('CP07: verified protected product attributes are anchored early in Paragraph 1 separated from metallic styling', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'EARLY_ATTRIBUTE_ANCHORING_ONLY',
      basePrompt: B01_V3_1_PROMPT,
      imagePlanId: 'image-01',
      subjectType: 'PRODUCT_ONLY',
      concept: 'Sculptural hero of the serum',
      creativeIntent: 'Monumental hero packshot',
      approvedProfileVersion: 3,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
    });

    assert.equal(res.ok, true);
    assert.equal(res.epaaApplicability.status, 'APPLICABLE');
    assert.equal(res.compilerVersion, EVIDENCE_CONDITIONED_COMPILER_VERSION);
    assert.deepEqual(res.appliedInterventions, ['EPAA']);
    const firstParagraph = res.refinedPrompt.split('\n\n')[0]!;
    assert.match(firstParagraph, /matte white dropper bulb/i);
    assert.match(firstParagraph, /matte white collar/i);
    assert.match(firstParagraph, /Brushed champagne metal is an environmental styling material only\./i);
    assert.ok(res.refinedPrompt.indexOf('matte white dropper bulb') < 400);
    assert.deepEqual(res.sourceObservationIds, ['obs-bottle-color', 'obs-dropper-bulb', 'obs-collar']);
  });

  it('CP08: unknown or not-visible collar ribbing is strictly excluded from EPAA', () => {
    const epaa = buildProductAttributeAnchorSpec({
      basePrompt: B01_V3_1_PROMPT,
      evidenceAttributes: [
        ...VERIFIED_SERUM_ATTRIBUTES,
        {
          id: 'obs-ribbing-not-visible',
          group: 'packaging_anatomy',
          attribute: 'collar ribbing',
          value: 'ribbed white collar',
          status: 'OBSERVED',
          visible: false,
          evidenceCount: 0,
        },
        {
          id: 'obs-ribbing-unknown',
          group: 'packaging_anatomy',
          attribute: 'collar ribbing',
          value: 'UNKNOWN',
          status: 'UNKNOWN',
          evidenceCount: 0,
        },
      ],
    });

    assert.equal(epaa.applicability.status, 'APPLICABLE');
    assert.ok(epaa.spec !== null);
    assert.doesNotMatch(epaa.spec!.anchorText, /ribbed|ribbing/i);
    assert.equal(epaa.spec!.excludedAttributes.length, 2);
  });

  it('CP09: rejected, stale, unconfirmed-inferred, and unverified material/efficacy attributes are excluded', () => {
    const epaa = buildProductAttributeAnchorSpec({
      basePrompt: B01_V3_1_PROMPT,
      evidenceAttributes: [
        {
          id: 'obs-rejected',
          group: 'color_identity',
          attribute: 'cap color',
          value: 'gold metallic cap',
          status: 'OBSERVED',
          decision: 'REJECT',
          evidenceCount: 1,
        },
        {
          id: 'obs-stale',
          group: 'packaging_anatomy',
          attribute: 'bottle shape',
          value: 'square bottle',
          status: 'OBSERVED',
          stale: true,
          evidenceCount: 1,
        },
        {
          id: 'obs-inferred',
          group: 'packaging_anatomy',
          attribute: 'bulb composition',
          value: 'silicone rubber dropper bulb',
          status: 'INFERRED',
          evidenceCount: 1,
        },
        {
          id: 'obs-efficacy',
          group: 'distinctive_features',
          attribute: 'claim',
          value: 'clinically proven 100% eliminates wrinkles',
          status: 'OBSERVED',
          evidenceCount: 1,
        },
      ],
    });

    assert.equal(epaa.applicability.status, 'INSUFFICIENT_EVIDENCE');
    assert.equal(epaa.spec?.anchoredAttributes.length, 0);
    assert.equal(epaa.spec?.excludedAttributes.length, 4);
  });

  it('CP10: duplicate plural interaction clauses are safely deduplicated while preserving camera/lighting/materials', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: C03_V3_1_PROMPT,
      imagePlanId: 'image-03',
      subjectType: 'HANDS',
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Overhead dispensing ritual',
      approvedProfileVersion: 1,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
    });

    assert.equal(res.ok, true);
    const pluralHandsMatches = res.refinedPrompt.match(/\bhands\b/gi) ?? [];
    assert.equal(pluralHandsMatches.length, 2);
    assert.doesNotMatch(res.refinedPrompt, /Hands gently hold cap/i);
    assert.doesNotMatch(res.refinedPrompt, /hands poised over bottle from above/i);
    assert.match(res.refinedPrompt, /Camera: 100mm macro f\/2\.5, 1\/160s\./);
    assert.match(res.refinedPrompt, /Lighting: Side directional light casting soft shadows\./);
    assert.match(res.refinedPrompt, /Soft suede surface viewed from above\./);
    assert.equal(res.deduplicatedClauses.length, 2);
  });

  it('CP11: conflicting constraints (e.g. two people OR single hand + open dropper contradiction) fail with CONFLICTING_CONSTRAINTS', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'STRUCTURED_INTERACTION_ONLY',
      basePrompt: C03_V3_1_PROMPT,
      imagePlanId: 'image-conflict',
      subjectType: 'HANDS',
      concept: 'Two people sharing a serum dropper ritual',
      creativeIntent: 'Couple skincare moment',
      approvedProfileVersion: 1,
    });

    assert.equal(res.ok, false);
    assert.equal(res.sirApplicability.status, 'CONFLICTING_CONCEPT');
    assert.equal(res.errorCode, 'CONFLICTING_CONSTRAINTS');
    assert.equal(res.refinedPrompt, C03_V3_1_PROMPT);
  });

  it('CP12: prompt exceeding 2800 UTF-8 bytes fails safely without silently dropping protected constraints', () => {
    const paddedPrompt = `${B01_V3_1_PROMPT}\n\n${'Editorial styling detail. '.repeat(45)}`;
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'EARLY_ATTRIBUTE_ANCHORING_ONLY',
      basePrompt: paddedPrompt,
      imagePlanId: 'image-01',
      subjectType: 'PRODUCT_ONLY',
      concept: 'Hero packshot',
      creativeIntent: 'Highlight bottle',
      approvedProfileVersion: 3,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
      maxPromptBytes: 2800,
    });

    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'PROMPT_BYTE_BUDGET_EXCEEDED');
    assert.ok(res.promptBytes > 2800);
    assert.match(res.fallbackReason ?? '', /protected constraints were not dropped/i);
  });

  it('CP13: historical BASELINE_V3_1 mode preserves original prompt byte-for-byte', () => {
    const res = compileEvidenceConditionedPrompt({
      interventionMode: 'BASELINE_V3_1',
      basePrompt: C03_V3_1_PROMPT,
      imagePlanId: 'image-03',
      subjectType: 'HANDS',
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Overhead dispensing ritual',
      approvedProfileVersion: 1,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
    });

    assert.equal(res.ok, true);
    assert.equal(res.compilerVersion, ADAPTIVE_COMPILER_VERSION);
    assert.equal(res.refinedPrompt, C03_V3_1_PROMPT);
    assert.equal(res.refinedPromptHash, res.originalPromptHash);
    assert.deepEqual(res.appliedInterventions, []);
  });

  it('CP14: candidate compilation is strictly deterministic across identical invocations', () => {
    const input = {
      interventionMode: 'COMBINED_EVIDENCE_CONDITIONED' as const,
      basePrompt: C03_V3_1_PROMPT,
      imagePlanId: 'image-03',
      subjectType: 'HANDS' as const,
      concept: 'Hands dispensing serum in a ritualistic pose',
      creativeIntent: 'Overhead dispensing ritual',
      approvedProfileVersion: 1,
      evidenceAttributes: VERIFIED_SERUM_ATTRIBUTES,
    };

    const run1 = compileEvidenceConditionedPrompt(input);
    const run2 = compileEvidenceConditionedPrompt(input);
    assert.deepEqual(run1, run2);
    assert.equal(run1.ok, true);
    assert.deepEqual(run1.appliedInterventions, ['SIR', 'EPAA']);
  });
});
