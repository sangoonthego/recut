import { PROPOSED_PILOT_ACCEPTANCE_POLICY } from '../design-generation-p05/evaluation-protocol';
import type { EvidenceReader } from './integrity';
import type { ExperimentCohort } from './types';

export const defectCodes = [
  'WRONG_PRODUCT', 'PRODUCT_GEOMETRY_CHANGED', 'PRODUCT_COLOR_CHANGED', 'FABRICATED_PACKAGING',
  'FABRICATED_FORMULA_TEXTURE', 'BRAND_IDENTITY_LOSS', 'SEVERE_LABEL_CORRUPTION', 'EXPLICIT_RESTRICTION_VIOLATION',
  'UNSUPPORTED_PRODUCT_CLAIM', 'SEVERE_PRODUCT_OCCLUSION', 'UNREQUESTED_TEXT', 'WATERMARK',
] as const;
export type DefectCode = typeof defectCodes[number];
export const severities = ['CRITICAL', 'MAJOR', 'MINOR', 'COSMETIC'] as const;
export type Severity = typeof severities[number];
export type Score = 1 | 2 | 3 | 4 | 5 | 'PASS' | 'FAIL' | 'NOT_APPLICABLE';

interface FrozenMetric { id: string; name: string; scale: '1-5' | 'PASS/FAIL'; guidance?: string }
export interface EvaluationMetric extends FrozenMetric { anchors: Record<string, string> }
export interface EvaluationRubric {
  cohort: ExperimentCohort;
  revision: string;
  image: EvaluationMetric[];
  campaign: EvaluationMetric[];
  antiEffectBiasRule: string;
  historical: object;
}

const ordinalAnchors: Record<string, [string, string, string]> = {
  'AQ-01': ['Generic arrangement without a clear idea.', 'A readable visual metaphor with familiar staging.', 'A distinct, deliberate visual metaphor carried across the image.'],
  'AQ-02': ['Mechanism feels unrelated or obscures the product.', 'Mechanism fits the category with some distraction.', 'Mechanism naturally reinforces product and theme.'],
  'AQ-03': ['Flat or contradictory spatial relationships.', 'Readable foreground, subject and background.', 'Coherent depth with deliberate separation and dimensional lighting.'],
  'AQ-04': ['Implausible material behavior or distracting interactions.', 'Mostly coherent material behavior with small inconsistencies.', 'Light and materials interact convincingly and support the subject.'],
  'AQ-05': ['Framing or hierarchy undermines the focal product.', 'Legible focal hierarchy and workable framing.', 'Deliberate framing, negative space and editorial balance.'],
  'AQ-06': ['Mood and palette conflict with the brief.', 'Theme recognizable with some inconsistent cues.', 'Theme is clear and coherent throughout the scene.'],
  'AQ-07': ['Unusable as an advertising visual.', 'Usable with limited retouching or placement.', 'Commercially ready as a key visual.'],
  'PF-01': ['Product is lost or severely obscured.', 'Product remains identifiable with some distractions.', 'Clear and dominant subject with protected visibility.'],
  'PF-02': ['Wrong or unrecognizable product.', 'Recognizable product with minor appearance drift.', 'Authentic brand, color and appearance match the reference.'],
  'PF-03': ['Wrong or materially distorted container.', 'Correct silhouette and closure with minor drift.', 'Container proportions, contours and closure are faithful.'],
  'PF-04': ['Wrong brand or seriously corrupted primary label.', 'Brand and main label are recognizable with fine-print drift.', 'Visible typography and color faithfully match the reference.'],
  'IMG-04': ['Serving a different role.', 'Fulfills the role with generic staging.', 'Role is unmistakable and intentionally staged.'],
  'IMG-05': ['Treatment contradicts the brief.', 'Treatment is readable with mixed cues.', 'Treatment is clear, coherent and appropriate.'],
  'IMG-06': ['The intended staging or mechanism is missing or contradictory.', 'The intended mechanism or effect-free staging is recognizable.', 'The intended mechanism or deliberate effect-free staging is well integrated.'],
  'IMG-07': ['Materials appear wrong or fabricated.', 'Materials are mostly plausible with small inconsistencies.', 'Reference materials are faithful and scene materials behave plausibly.'],
  'IMG-10': ['Generic or visually incoherent art direction.', 'A readable artistic concept with competent execution.', 'Distinct, refined concept with deliberate visual choices.'],
  'CMP-01': ['Nearly identical framing throughout.', 'Several clearly differentiated compositions.', 'Distinct compositions that serve each role.'],
  'CMP-02': ['Environments repeat without purpose.', 'Multiple recognizable environments within the theme.', 'Distinct, role-appropriate environments support a unified theme.'],
  'CMP-03': ['Camera angle and scale repeat across roles.', 'Some purposeful perspective or scale changes.', 'Perspective and shot scale differentiate the roles throughout.'],
  'CMP-04': ['Treatment choices are interchangeable.', 'Several treatments are visually distinct.', 'Treatment variety is clear and appropriate for each role.'],
  'CMP-05': ['Repeats the same staging or mechanism throughout.', 'Several distinct approaches are recognizable.', 'Mechanisms or effect-free staging are distinct and well integrated.'],
  'CMP-06': ['Effects distract from role or product.', 'Effects and intentionally effect-free choices mostly fit.', 'Every effects choice, including restraint, supports the role and theme.'],
  'CMP-07': ['Product changes identity materially across the set.', 'Product recognizable throughout with limited drift.', 'Brand, shape, material and color are consistent across the set.'],
  'CMP-08': ['Shots have conflicting visual language.', 'Common theme is recognizable across most shots.', 'Theme unifies distinct shots with coherent visual language.'],
  'CMP-09': ['Roles are visually interchangeable.', 'Most roles serve recognizably different purposes.', 'Each role is clearly differentiated and purposeful.'],
  'CMP-10': ['Several listed eligible roles are absent or unusable.', 'All listed eligible roles are present, some with limitations.', 'All listed eligible roles are complete and effective.'],
  'CMP-11': ['Set is unusable for the stated campaign.', 'Set is usable with targeted edits.', 'Cohesive, versatile set is commercially ready.'],
};
const sharedAnchors: Record<string, string> = { 'IMG-01': 'PF-02', 'IMG-02': 'PF-03', 'IMG-03': 'PF-04', 'IMG-08': 'AQ-05', 'IMG-09': 'AQ-03', 'IMG-11': 'AQ-06', 'IMG-13': 'AQ-07' };

function withAnchors(metric: FrozenMetric): EvaluationMetric {
  if (metric.scale === 'PASS/FAIL') return { ...metric, anchors: { PASS: 'Complies with every listed restriction and the product-evidence safeguards.', FAIL: 'Violates a listed restriction or invents product evidence. Describe the specific observation.' } };
  const anchors = ordinalAnchors[sharedAnchors[metric.id] ?? metric.id];
  if (!anchors || metric.scale !== '1-5') throw new Error('Unsupported frozen metric ' + metric.id);
  const [low, middle, high] = anchors;
  return { ...metric, anchors: { 1: low, 2: 'Some improvement over 1, with major deficiencies that prevent reaching 3.', 3: middle, 4: 'Stronger than 3, with minor limitations that prevent reaching 5.', 5: high } };
}

export function loadRubrics(reader: EvidenceReader): EvaluationRubric[] {
  const cel02 = reader.json<{ rubricId: string; antiEffectBiasRule: string; artisticQualityDimensions: FrozenMetric[]; productFidelityDimensions: FrozenMetric[] }>('cel02Run', 'evaluation/evaluation-rubric.json');
  const cel03 = reader.json<{ rubricId: string; antiEffectBiasRule: string; imageLevelDimensions: FrozenMetric[]; campaignLevelDimensions: FrozenMetric[] }>('cel03Run', 'frozen/evaluation-rubric.json');
  const anchorRevision = '+cel04-anchors.v1';
  return [
    { cohort: 'CEL02_CINEMATIC', revision: cel02.rubricId + anchorRevision, image: [...cel02.artisticQualityDimensions, ...cel02.productFidelityDimensions].map(withAnchors), campaign: [], antiEffectBiasRule: cel02.antiEffectBiasRule, historical: cel02 },
    { cohort: 'CEL03_CAMPAIGN', revision: cel03.rubricId + anchorRevision, image: cel03.imageLevelDimensions.map(withAnchors), campaign: cel03.campaignLevelDimensions.map(withAnchors), antiEffectBiasRule: cel03.antiEffectBiasRule, historical: cel03 },
  ];
}

export const p05Protocol = { revision: 'p05-blind-eval.v1', acceptancePolicy: PROPOSED_PILOT_ACCEPTANCE_POLICY };
