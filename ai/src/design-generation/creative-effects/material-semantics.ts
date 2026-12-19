import { freeze } from '../../generation-preparation/generation-spec';

export type MaterialIdentityKind =
  | 'GLASS_OPTICAL'
  | 'SATIN_SILK_FABRIC'
  | 'METAL'
  | 'CERAMIC_STONE_PLASTER'
  | 'ACRYLIC_RESIN'
  | 'LIQUID_FLUID'
  | 'BOTANICAL_ORGANIC'
  | 'COMPOSITE_INTENTIONAL'
  | 'UNSPECIFIED';

export interface MaterialCompatibilityFinding {
  readonly code:
    | 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT'
    | 'MECHANICAL_PLANE_CONCATENATION'
    | 'PRODUCT_FORMULATION_CONFUSION'
    | 'PRODUCT_MATERIAL_OVERRIDE';
  readonly severity: 'CORRECTED' | 'HARD_FAILURE';
  readonly message: string;
}

export interface MaterialSemanticTrace {
  readonly originalDescription: string;
  readonly materialIdentity: MaterialIdentityKind;
  readonly requestedProperties: readonly string[];
  readonly compatibilityFindings: readonly MaterialCompatibilityFinding[];
  readonly correctedDescription: string;
  readonly correctionReason: string | null;
  readonly preservedEvidenceConstraints: readonly string[];
  readonly valid: boolean;
}

const INTENTIONAL_COMPOSITE_MODIFIER =
  /\b(?:perforated|mesh|sheer|organza|chiffon|gauze|etched|laminated|coated|composite|hybrid|layered\s+over|paired\s+with)\b/i;

const OPTICAL_PROPERTY_WORDS = [
  'transparent',
  'translucent',
  'refractive',
  'reflective',
  'lustrous',
  'matte',
  'glossy',
  'polished',
  'brushed',
  'iridescent',
  'prismatic',
  'flowing',
  'draped',
  'rigid',
  'sculptural',
] as const;

const TRANSLUCENT_METAL_PATTERN =
  /\b(?:translucent|transparent)\s+(?:(?:polished|brushed|anodized|satin|champagne|cool|warm|raw)\s+){0,3}(?:metal(?:lic)?|aluminum|aluminium|bronze|steel|chrome|gold|silver)(?:\s+accents?)?(?:\s+planes?)?\b/gi;

const TRANSLUCENT_SATIN_PATTERN =
  /\b(?:translucent|transparent)\s+(?:(?:soft|warm|draped|champagne|luminous|matte|flowing)\s+){0,3}(?:satin|silk|velvet|suede|linen)(?:\s+accents?)?(?:\s+planes?)?\b/gi;

const TRANSLUCENT_STONE_CERAMIC_PATTERN =
  /\b(?:translucent|transparent)\s+(?:(?:honed|matte|warm|cool|unbleached|raw|mineral|painted)\s+){0,3}(?:ceramic|stone|travertine|plaster|marble|concrete)(?:\s+accents?)?(?:\s+planes?)?\b/gi;

const PRODUCT_FORMULATION_CONFUSION =
  /\b(?:actual\s+(?:serum|cream|lotion|formula)\s+(?:liquid|translucent|texture|viscosity)|product\s+formula\s+droplets?|cream\s+texture\s+pouring\s+from)\b/i;

const PRODUCT_CONTAINER_MATERIAL_OVERRIDE =
  /\b(?:turn(?:ing)?\s+(?:the\s+)?(?:bottle|tube|tin|jar|container)\s+into|replace\s+(?:the\s+)?container\s+material|metallic\s+recoat\s+on\s+(?:the\s+)?(?:bottle|tube|tin|jar))\b/i;

export function classifyMaterialIdentity(description: string): MaterialIdentityKind {
  if (INTENTIONAL_COMPOSITE_MODIFIER.test(description)) return 'COMPOSITE_INTENTIONAL';
  const lower = description.toLowerCase();
  if (/\b(?:satin|silk|velvet|suede|linen|fabric|textile)\b/.test(lower)) return 'SATIN_SILK_FABRIC';
  if (/\b(?:metal|metallic|aluminum|aluminium|bronze|steel|chrome)\b/.test(lower)) return 'METAL';
  if (/\b(?:glass|crystal|prism|borosilicate|optical\s+lens)\b/.test(lower)) return 'GLASS_OPTICAL';
  if (/\b(?:acrylic|resin)\b/.test(lower)) return 'ACRYLIC_RESIN';
  if (/\b(?:ceramic|travertine|plaster|stone|marble)\b/.test(lower)) return 'CERAMIC_STONE_PLASTER';
  if (/\b(?:fluid|liquid|water|wave)\b/.test(lower)) return 'LIQUID_FLUID';
  if (/\b(?:botanical|foliage|leaf|petal|floral)\b/.test(lower)) return 'BOTANICAL_ORGANIC';
  return 'UNSPECIFIED';
}

function extractRequestedProperties(description: string): readonly string[] {
  const lower = description.toLowerCase();
  return OPTICAL_PROPERTY_WORDS.filter(word => new RegExp(`\\b${word}\\b`, 'i').test(lower));
}

function fixIndefiniteArticle(text: string): string {
  return text.replace(/\ba\s+(optical|abstract|architectural|iridescent|organic|anodized|amber)\b/gi, 'an $1');
}

/**
 * Validates and deterministically normalizes environmental material descriptions to prevent
 * physically contradictory mechanical concatenations (e.g., "translucent polished metallic
 * accents planes", "translucent soft champagne satin planes") while preserving intentionally
 * stylized, perforated, sheer, coated, or composite descriptions.
 */
export function validateAndNormalizeMaterialDescription(options: {
  readonly description: string;
  readonly preservedEvidenceConstraints?: readonly string[];
}): MaterialSemanticTrace {
  const original = options.description.replace(/\s+/gu, ' ').trim();
  const preservedEvidenceConstraints = [...(options.preservedEvidenceConstraints ?? [])];
  const materialIdentity = classifyMaterialIdentity(original);
  const requestedProperties = extractRequestedProperties(original);
  const findings: MaterialCompatibilityFinding[] = [];
  let corrected = original;
  const reasons: string[] = [];

  if (PRODUCT_FORMULATION_CONFUSION.test(original)) {
    findings.push(freeze({
      code: 'PRODUCT_FORMULATION_CONFUSION',
      severity: 'HARD_FAILURE',
      message: 'Material description confuses decorative environmental abstraction with unverified product formulation.',
    }));
  }

  if (PRODUCT_CONTAINER_MATERIAL_OVERRIDE.test(original)) {
    findings.push(freeze({
      code: 'PRODUCT_MATERIAL_OVERRIDE',
      severity: 'HARD_FAILURE',
      message: 'Material description attempts to alter confirmed product container material.',
    }));
  }

  const isIntentionalComposite = INTENTIONAL_COMPOSITE_MODIFIER.test(original);

  if (!isIntentionalComposite) {
    if (TRANSLUCENT_SATIN_PATTERN.test(corrected)) {
      TRANSLUCENT_SATIN_PATTERN.lastIndex = 0;
      corrected = corrected.replace(
        TRANSLUCENT_SATIN_PATTERN,
        'champagne satin in flowing sculptural folds with directional highlights and soft layered shadows',
      );
      findings.push(freeze({
        code: 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT',
        severity: 'CORRECTED',
        message: 'Replaced incompatible "translucent" property on satin/silk textile with lustrous flowing sculptural fold semantics.',
      }));
      reasons.push('opaque satin/silk textile normalized from mechanical translucent-plane concatenation');
    }

    if (TRANSLUCENT_METAL_PATTERN.test(corrected)) {
      TRANSLUCENT_METAL_PATTERN.lastIndex = 0;
      corrected = corrected.replace(
        TRANSLUCENT_METAL_PATTERN,
        'polished metallic reflectors with crisp specular edge highlights',
      );
      findings.push(freeze({
        code: 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT',
        severity: 'CORRECTED',
        message: 'Replaced incompatible "translucent" property on solid metal with reflective/brushed metallic semantics.',
      }));
      reasons.push('solid metal normalized from mechanical translucent-plane concatenation');
    }

    if (TRANSLUCENT_STONE_CERAMIC_PATTERN.test(corrected)) {
      TRANSLUCENT_STONE_CERAMIC_PATTERN.lastIndex = 0;
      corrected = corrected.replace(
        TRANSLUCENT_STONE_CERAMIC_PATTERN,
        'sculpted matte mineral stone and ceramic relief planes',
      );
      findings.push(freeze({
        code: 'OPAQUE_MATERIAL_MARKED_TRANSLUCENT',
        severity: 'CORRECTED',
        message: 'Replaced incompatible "translucent" property on solid ceramic/stone/plaster with matte sculptural relief semantics.',
      }));
      reasons.push('opaque ceramic/stone/plaster normalized from mechanical translucent-plane concatenation');
    }
  }

  // Catch mechanical "accents planes" grammar concatenation cleanly
  if (/\baccents?\s+planes?\b/i.test(corrected)) {
    corrected = corrected.replace(/\baccents?\s+planes?\b/gi, 'architectural planes');
    findings.push(freeze({
      code: 'MECHANICAL_PLANE_CONCATENATION',
      severity: 'CORRECTED',
      message: 'Normalized mechanical "accents planes" noun concatenation.',
    }));
    reasons.push('removed mechanical noun concatenation');
  }

  corrected = fixIndefiniteArticle(corrected).replace(/\s+/gu, ' ').trim();

  const hasHardFailure = findings.some(f => f.severity === 'HARD_FAILURE');

  return freeze({
    originalDescription: original,
    materialIdentity,
    requestedProperties,
    compatibilityFindings: findings,
    correctedDescription: corrected,
    correctionReason: reasons.length > 0 ? reasons.join('; ') : null,
    preservedEvidenceConstraints,
    valid: !hasHardFailure,
  });
}

/**
 * Checks final rendered prompt text for any surviving malformed mechanical material concatenations.
 */
export function detectMalformedMaterialInPrompt(promptText: string): readonly string[] {
  const issues: string[] = [];
  if (!INTENTIONAL_COMPOSITE_MODIFIER.test(promptText)) {
    TRANSLUCENT_SATIN_PATTERN.lastIndex = 0;
    const satinMatch = TRANSLUCENT_SATIN_PATTERN.exec(promptText);
    if (satinMatch) issues.push(`MALFORMED_SATIN:${satinMatch[0]}`);

    TRANSLUCENT_METAL_PATTERN.lastIndex = 0;
    const metalMatch = TRANSLUCENT_METAL_PATTERN.exec(promptText);
    if (metalMatch) issues.push(`MALFORMED_METAL:${metalMatch[0]}`);

    TRANSLUCENT_STONE_CERAMIC_PATTERN.lastIndex = 0;
    const stoneMatch = TRANSLUCENT_STONE_CERAMIC_PATTERN.exec(promptText);
    if (stoneMatch) issues.push(`MALFORMED_STONE:${stoneMatch[0]}`);
  }
  if (/\baccents?\s+planes?\b/i.test(promptText)) {
    issues.push('MECHANICAL_CONCAT:accents planes');
  }
  return freeze(issues);
}
