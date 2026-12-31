/**
 * Pure domain Approved Claim Registry derived deterministically in-memory from
 * confirmed ProductProfile fields and non-visual approved facts.
 *
 * Security & grounding invariant:
 * - Never invents missing product attributes, ingredients, concentrations, or claims.
 * - Never treats CELR visual-only observations (`container`, `cap`, `packaging`,
 *   `materials`, `colors`) as evidence for ingredients, fragrance, efficacy,
 *   certifications, or environmental claims.
 * - No framework, persistence, or provider imports allowed.
 */

import {
  VISUAL_FACT_FIELDS,
  type DesignApprovedFactItem,
  type DesignProductFacts,
} from './model';
import { resolveFullProductName } from './marketing-copy';

const VISUAL_ONLY_FIELDS = new Set<string>(VISUAL_FACT_FIELDS);

export type ClaimProvenanceField =
  | 'brand'
  | 'name'
  | 'category'
  | 'productType'
  | 'summary'
  | 'benefits'
  | 'ingredients'
  | 'claims'
  | 'usps'
  | 'useCases'
  | 'targetAudience'
  | 'label'
  | 'creativeBrief';

export interface ActiveIngredientDefinition {
  readonly canonical: string;
  readonly pattern: RegExp;
  readonly corpusAliases: readonly string[];
}

export const KNOWN_ACTIVE_INGREDIENTS: readonly ActiveIngredientDefinition[] = [
  { canonical: 'Vitamin C', pattern: /\b(?:vitamin\s*c|ascorbic\s*acid|l-ascorbic|tetrahexyldecyl\s*ascorbate)\b/giu, corpusAliases: ['vitamin c', 'ascorbic', 'tetrahexyldecyl ascorbate'] },
  { canonical: 'Niacinamide', pattern: /\b(?:niacinamide|vitamin\s*b3)\b/giu, corpusAliases: ['niacinamide', 'vitamin b3', 'b3'] },
  { canonical: 'Retinol', pattern: /\b(?:retinol|retinaldehyde|retinoid)\b/giu, corpusAliases: ['retinol', 'retinal', 'retinoid'] },
  { canonical: 'Bakuchiol', pattern: /\bbakuchiol\b/giu, corpusAliases: ['bakuchiol'] },
  { canonical: 'Hyaluronic Acid', pattern: /\b(?:hyaluronic\s*acid|sodium\s*hyaluronate)\b/giu, corpusAliases: ['hyaluronic acid', 'hyaluronic', 'hyaluronate'] },
  { canonical: 'Salicylic Acid / BHA', pattern: /\b(?:salicylic\s*acid|bha)\b/giu, corpusAliases: ['salicylic', 'bha'] },
  { canonical: 'Glycolic / Lactic Acid / AHA', pattern: /\b(?:glycolic\s*acid|lactic\s*acid|mandelic\s*acid|aha)\b/giu, corpusAliases: ['glycolic', 'lactic', 'mandelic', 'aha'] },
  { canonical: 'Azelaic Acid', pattern: /\bazelaic\s*acid\b/giu, corpusAliases: ['azelaic'] },
  { canonical: 'Tranexamic Acid', pattern: /\btranexamic\s*acid\b/giu, corpusAliases: ['tranexamic', 'tranexamate'] },
  { canonical: 'Ferulic Acid', pattern: /\bferulic\s*acid\b/giu, corpusAliases: ['ferulic'] },
  { canonical: 'Vitamin E', pattern: /\b(?:vitamin\s*e|tocopherol)\b/giu, corpusAliases: ['vitamin e', 'tocopherol'] },
  { canonical: 'Vitamin B5 / Panthenol', pattern: /\b(?:vitamin\s*b5|panthenol|\bb5\b)\b/giu, corpusAliases: ['vitamin b5', 'panthenol', 'b5'] },
  { canonical: 'Peptides', pattern: /\bpeptides?\b/giu, corpusAliases: ['peptide'] },
  { canonical: 'Ceramides', pattern: /\bceramides?\b/giu, corpusAliases: ['ceramide'] },
  { canonical: 'Collagen', pattern: /\bcollagen\b/giu, corpusAliases: ['collagen'] },
  { canonical: 'Squalane', pattern: /\bsqualane\b/giu, corpusAliases: ['squalane'] },
  { canonical: 'Arbutin', pattern: /\b(?:alpha\s*)?arbutin\b/giu, corpusAliases: ['arbutin'] },
  { canonical: 'Kojic Acid', pattern: /\bkojic\s*acid\b/giu, corpusAliases: ['kojic'] },
  { canonical: 'Zinc PCA', pattern: /\bzinc\s*pca\b/giu, corpusAliases: ['zinc pca', 'zinc'] },
  { canonical: 'Centella / Rau ma', pattern: /\b(?:centella(?:\s*asiatica)?|rau\s*ma)\b/giu, corpusAliases: ['centella', 'rau ma', 'cica'] },
  { canonical: 'Tea Tree', pattern: /\b(?:tea\s*tree|tram\s*tra)\b/giu, corpusAliases: ['tea tree', 'tram tra'] },
  { canonical: 'Green Tea', pattern: /\b(?:green\s*tea|tra\s*xanh)\b/giu, corpusAliases: ['green tea', 'tra xanh'] },
  { canonical: 'Snail Mucin', pattern: /\b(?:snail\s*mucin|dich\s*nhay\s*oc\s*sen|oc\s*sen)\b/giu, corpusAliases: ['snail', 'oc sen'] },
  { canonical: 'Glutathione', pattern: /\bglutathione\b/giu, corpusAliases: ['glutathione'] },
  { canonical: 'Resveratrol', pattern: /\bresveratrol\b/giu, corpusAliases: ['resveratrol'] },
];

export interface BenefitConceptDefinition {
  readonly id: string;
  readonly triggers: readonly string[];
  readonly matches: readonly string[];
  readonly negatedPatterns: readonly RegExp[];
}

export const BENEFIT_CONCEPT_DEFINITIONS: readonly BenefitConceptDefinition[] = [
  {
    id: 'brightening',
    triggers: ['brightening', 'brighten', 'bright', 'lam sang', 'sang da', 'tuoi sang'],
    matches: ['lam sang', 'sang da', 'da sang', 'tuoi sang', 'sang min', 'khoi sang', 'brightening'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?(?:lam\s*)?sang\s*da\b/iu, /\bkhong\s*lam\s*sang\b/iu],
  },
  {
    id: 'radiance',
    triggers: ['radiance', 'radiant', 'glow', 'luminosity', 'luminous', 'rang ro', 'rang ngoi'],
    matches: ['rang ro', 'rang ngoi', 'tuoi tan', 'anh sang tu nhien', 'toa sang', 'rang sang', 'radiance', 'glow'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?(?:mang\s*lai\s*)?(?:ve\s*)?rang\s*ro\b/iu],
  },
  {
    id: 'antioxidant',
    triggers: ['antioxidant', 'anti-oxidant', 'chong oxy hoa', 'chong oxi hoa'],
    matches: ['chong oxy hoa', 'chong oxi hoa', 'goc tu do', 'bao ve da truoc tac nhan', 'antioxidant'],
    negatedPatterns: [/\bkhong\s*(?:co\s*kha\s*nang\s*)?chong\s*ox[yi]\s*hoa\b/iu],
  },
  {
    id: 'hydration',
    triggers: ['hydrating', 'hydration', 'hydrate', 'moisturizing', 'moisturize', 'moisture', 'cap am', 'duong am'],
    matches: ['cap am', 'duong am', 'am muot', 'giu am', 'duy tri do am', 'bo sung do am', 'ngam nuoc', 'mem am', 'hydrat'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?(?:cap|duong|giu)\s*am\b/iu],
  },
  {
    id: 'plumping',
    triggers: ['plumping', 'plump', 'cang mong', 'cang min', 'dan hoi'],
    matches: ['cang mong', 'cang min', 'dan hoi', 'day dan', 'plump'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?cang\s*(?:mong|min)\b/iu],
  },
  {
    id: 'soothing',
    triggers: ['soothing', 'soothe', 'calming', 'calm', 'gentle', 'lam diu', 'diu nhe'],
    matches: ['lam diu', 'diu nhe', 'em diu', 'sooth', 'calm'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?lam\s*diu\b/iu],
  },
  {
    id: 'even_tone',
    triggers: ['discoloration', 'uneven skin tone', 'uneven tone', 'even tone', 'dull skin', 'deu mau', 'xin mau'],
    matches: ['deu mau', 'cai thien sac da', 'xin mau', 'tuoi deu mau', 'khong deu mau', 'even tone'],
    negatedPatterns: [/\bkhong\s*(?:giup|lam|ho\s*tro|mang\s*lai)\s*(?:lan\s*da\s*)?deu\s*mau\b/iu],
  },
  {
    id: 'smoothing',
    triggers: ['smoothing', 'smooth', 'min mang', 'mem min'],
    matches: ['min mang', 'mem min', 'muot ma', 'lam min', 'smooth'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?(?:lam\s*)?min\b/iu],
  },
  {
    id: 'barrier',
    triggers: ['barrier', 'hang rao', 'phuc hoi'],
    matches: ['hang rao', 'bao ve da', 'phuc hoi', 'barrier'],
    negatedPatterns: [/\bkhong\s*(?:ho\s*tro\s*)?phuc\s*hoi\b/iu],
  },
  {
    id: 'firming',
    triggers: ['firming', 'firm', 'elasticity', 'san chac'],
    matches: ['san chac', 'dan hoi', 'firm'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?san\s*chac\b/iu],
  },
  {
    id: 'nourishing',
    triggers: ['nourishing', 'nourish', 'nuoi duong'],
    matches: ['nuoi duong', 'duong chat', 'nourish'],
    negatedPatterns: [],
  },
  {
    id: 'revitalizing',
    triggers: ['revitalizing', 'refreshing', 'restoring', 'phuc hoi suc song', 'tuoi moi'],
    matches: ['tuoi moi', 'suc song', 'phuc hoi', 'tai tao nang luong', 'revitaliz'],
    negatedPatterns: [],
  },
  {
    id: 'anti_aging',
    triggers: ['anti-aging', 'anti aging', 'antiaging', 'wrinkle', 'fine lines', 'youthful', 'chong lao hoa', 'lao hoa', 'nep nhan', 'tuoi tre', 'tre hoa'],
    matches: ['chong lao hoa', 'giam nep nhan', 'tuoi tre', 'tre hoa', 'anti-aging', 'youthful'],
    negatedPatterns: [/\bkhong\s*(?:giup\s*)?chong\s*lao\s*hoa\b/iu],
  },
];

export interface SoftBenefitClaimGuard {
  readonly id: string;
  readonly label: string;
  readonly reasonCode: 'UNSUPPORTED_ABSORPTION_CLAIM' | 'UNSUPPORTED_SOFT_BENEFIT_CLAIM';
  readonly sourceField: 'benefits' | 'claims' | 'summary';
  readonly approvedConceptIds: readonly string[];
  readonly approvedCorpusTriggers: readonly string[];
  readonly patterns: readonly RegExp[];
}

/**
 * Concept-level bilingual (VI + EN) guards distinguishing neutral editorial copy from
 * unconfirmed product efficacy, absorption, hydration, softening/smoothing, anti-aging,
 * firming, soothing, barrier-repair, and pore/oil-control claims.
 * Every guard is checked dynamically against the confirmed ApprovedClaimRegistry.
 */
export const SOFT_BENEFIT_CLAIM_GUARDS: readonly SoftBenefitClaimGuard[] = [
  {
    id: 'absorption',
    label: 'absorption or texture-penetration claim',
    reasonCode: 'UNSUPPORTED_ABSORPTION_CLAIM',
    sourceField: 'summary',
    approvedConceptIds: [],
    approvedCorpusTriggers: [
      'tham thau',
      'tham nhanh',
      'absorb',
      'penetra',
      'non-greasy',
      'non greasy',
      'khong bet dinh',
      'khong nhon rit',
      'lightweight',
      'mong nhe',
    ],
    patterns: [
      /(?:nhe\s*nhang\s*)?tham\s*thau(?:\s*(?:nhanh|sau|nhe|de\s*dang|tuc\s*thi|vao\s*(?:lan\s*)?da))?/giu,
      /\btham\s*(?:nhanh|sau)(?:\s*vao\s*(?:lan\s*)?da)?\b/giu,
      /\bde\s*tham\s*(?:thau|nhanh|vao\s*(?:lan\s*)?da)\b/giu,
      /\bkhong\s*(?:gay\s*)?(?:bet\s*dinh|nhon\s*rit|nang\s*mat)\b/giu,
      /\bket\s*cau\s*mong\s*nhe\b/giu,
      /\b(?:fast|quick(?:ly)?|rapid(?:ly)?|gently?|easily|deeply|effortlessly)\s*absorb(?:s|ing|ed|tion)?\b/giu,
      /\babsorbs?\s*(?:quickly|rapidly|gently|easily|effortlessly|into\s*(?:the\s*)?skin)\b/giu,
      /\b(?:deep|rapid)\s*penetration\b/giu,
      /\bnon[- ]?greasy\b/giu,
      /\bweightless\s*(?:texture|absorption|finish)\b/giu,
    ],
  },
  {
    id: 'smoothing_softening',
    label: 'softening or smoothing efficacy claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['smoothing'],
    approvedCorpusTriggers: [
      'smoothing',
      'smooth',
      'soften',
      'softening',
      'supple',
      'silky',
      'velvety',
      'min mang',
      'mem min',
      'lam min',
      'lam mem',
      'mem mai',
      'muot ma',
    ],
    patterns: [
      /(?:(?:lan\s*)?da|be\s*mat\s*da)\s*(?:luon\s*|them\s*|tro\s*nen\s*)?(?:mem\s*min|min\s*mang|muot\s*ma|mem\s*mai|cang\s*min)\b/giu,
      /\bcam\s*nhan\s*(?:su\s*)?(?:mem\s*mai|mem\s*min|min\s*mang)\b/giu,
      /\blam\s*(?:mem|min)\s*(?:be\s*mat\s*)?(?:lan\s*)?da\b/giu,
      /\b(?:soft|smooth|silky|velvety|supple)\s*skin\b/giu,
      /\b(?:softens?|smooths?)\s*(?:and\s*(?:softens?|smooths?)\s*)?(?:the\s*)?skin\b/giu,
      /\bsmoother\s*(?:skin|texture)\b/giu,
      /\brefines?\s*skin\s*texture\b/giu,
    ],
  },
  {
    id: 'hydration_moisture',
    label: 'hydration or moisturizing efficacy claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['hydration'],
    approvedCorpusTriggers: [
      'hydrat',
      'moistur',
      'moisture',
      'cap am',
      'duong am',
      'giu am',
      'do am',
      'am muot',
      'ngam nuoc',
    ],
    patterns: [
      /\b(?:cap|duong|giu|khoa)\s*am\b/giu,
      /\b(?:duy\s*tri|bo\s*sung|tang\s*cuong)\s*do\s*am\b/giu,
      /\b(?:lan\s*)?da\s*(?:luon\s*)?(?:am\s*muot|ngam\s*nuoc|mem\s*am)\b/giu,
      /\bchong\s*kho\s*da\b/giu,
      /\b(?:deep(?:ly)?\s*)?hydrat(?:es?|ing|ion)\b/giu,
      /\bmoisturiz(?:es?|ing|er)\b/giu,
      /\blocks?\s*in\s*moisture\b/giu,
      /\bmoisture\s*(?:retention|boost|lock)\b/giu,
    ],
  },
  {
    id: 'anti_aging_youth',
    label: 'anti-aging or youthfulness efficacy claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['anti_aging'],
    approvedCorpusTriggers: [
      'anti-aging',
      'anti aging',
      'antiaging',
      'age-defying',
      'wrinkle',
      'fine line',
      'youthful',
      'younger',
      'chong lao hoa',
      'lao hoa',
      'nep nhan',
      'tuoi tre',
      'tre hoa',
    ],
    patterns: [
      /\btuoi\s*tre\b/giu,
      /\b(?:lan\s*)?da\s*(?:luon\s*)?tre\s*trung\b/giu,
      /\b(?:chong|ngan\s*ngua|lam\s*cham)\s*lao\s*hoa\b/giu,
      /\btre\s*hoa(?:\s*(?:lan\s*)?da)?\b/giu,
      /\b(?:giam|mo|xoa)\s*(?:nep\s*nhan|ranh\s*nhan|vet\s*chan\s*chim)\b/giu,
      /\banti[- ]?ag(?:e|ing)\b/giu,
      /\bage[- ]?defying\b/giu,
      /\byouthful(?:\s*(?:skin|glow|look|radiance|appearance))?\b/giu,
      /\byounger[- ]?looking\b/giu,
      /\breduces?\s*(?:fine\s*lines?|wrinkles?)\b/giu,
      /\bwrinkle[- ]?(?:reducing|smoothing|fighting)\b/giu,
    ],
  },
  {
    id: 'firming_elasticity',
    label: 'firming or elasticity efficacy claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['firming', 'plumping'],
    approvedCorpusTriggers: [
      'firm',
      'elastic',
      'plump',
      'lifting',
      'san chac',
      'dan hoi',
      'cang mong',
      'nang co',
    ],
    patterns: [
      /\btang\s*(?:cuong\s*)?(?:do\s*)?dan\s*hoi\b/giu,
      /\b(?:lam\s*)?san\s*chac(?:\s*(?:lan\s*)?da)?\b/giu,
      /\b(?:lan\s*)?da\s*(?:them\s*)?san\s*chac\b/giu,
      /\bnang\s*co\b/giu,
      /\bfirm(?:s|er|ing)\s*skin\b/giu,
      /\bboosts?\s*(?:skin\s*)?elasticity\b/giu,
      /\bskin\s*lifting\b/giu,
    ],
  },
  {
    id: 'soothing_calming',
    label: 'soothing or anti-redness efficacy claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['soothing'],
    approvedCorpusTriggers: [
      'sooth',
      'calm',
      'redness',
      'sensitiv',
      'lam diu',
      'diu da',
      'man do',
      'kich ung',
    ],
    patterns: [
      /\blam\s*diu\s*(?:lan\s*)?da\b/giu,
      /\b(?:giam|lam\s*diu)\s*(?:kich\s*ung|man\s*do)\b/giu,
      /\b(?:soothes?|calms?)\s*(?:irritated\s*|sensitive\s*)?(?:skin|redness|irritation)\b/giu,
      /\breduces?\s*(?:redness|irritation|sensitivity)\b/giu,
    ],
  },
  {
    id: 'barrier_repair',
    label: 'skin barrier repair claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: ['barrier'],
    approvedCorpusTriggers: [
      'barrier',
      'hang rao',
    ],
    patterns: [
      /\b(?:phuc\s*hoi|cung\s*co|tang\s*cuong|bao\s*ve)\s*hang\s*rao\s*(?:bao\s*ve\s*)?da\b/giu,
      /\b(?:repairs?|strengthens?|restores?)\s*(?:the\s*)?skin\s*barrier\b/giu,
      /\bbarrier\s*(?:repair|strengthening|recovery)\b/giu,
    ],
  },
  {
    id: 'pore_oil_control',
    label: 'pore-minimizing or oil-control claim',
    reasonCode: 'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
    sourceField: 'benefits',
    approvedConceptIds: [],
    approvedCorpusTriggers: [
      'pore',
      'oil control',
      'sebum',
      'mattif',
      'lo chan long',
      'kiem dau',
      'ba nhon',
    ],
    patterns: [
      /\b(?:se\s*khit|thu\s*nho)\s*lo\s*chan\s*long\b/giu,
      /\b(?:kiem\s*dau|kiem\s*soat\s*(?:dau|ba\s*nhon))\b/giu,
      /\b(?:minimizes?|tightens?|shrinks?)\s*pores?\b/giu,
      /\b(?:oil\s*control|controls?\s*(?:excess\s*)?(?:oil|sebum)|mattifying)\b/giu,
    ],
  },
];

export interface ApprovedIngredientClaim {
  readonly canonical: string;
  readonly rawValue: string;
  readonly concentrationPct: number | null;
  readonly sourceField: ClaimProvenanceField;
  readonly factId?: string;
}

export interface ApprovedBenefitClaim {
  readonly rawValue: string;
  readonly foldedValue: string;
  readonly conceptId: string | null;
  readonly sourceField: ClaimProvenanceField;
  readonly factId?: string;
}

export interface ApprovedQuantitativeFact {
  readonly kind: 'percentage' | 'volume' | 'weight';
  readonly numericValue: number;
  readonly unit: string;
  readonly normalizedKey: string;
  readonly rawText: string;
  readonly sourceField: ClaimProvenanceField;
}

export interface ApprovedTextClaim {
  readonly value: string;
  readonly foldedValue: string;
  readonly sourceField: ClaimProvenanceField;
  readonly factId?: string;
}

export interface ApprovedClaimRegistry {
  readonly identity: {
    readonly brand: string;
    readonly foldedBrand: string;
    readonly productName: string;
    readonly foldedProductName: string;
    readonly fullProductName: string;
    readonly foldedFullProductName: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly productType?: string;
    readonly summary: string;
  };
  readonly ingredients: readonly ApprovedIngredientClaim[];
  readonly benefits: readonly ApprovedBenefitClaim[];
  readonly quantitativeFacts: readonly ApprovedQuantitativeFact[];
  readonly permittedClaims: readonly ApprovedTextClaim[];
  readonly claimCorpus: string;
  readonly compactClaimCorpus: string;
  readonly excludedVisualFactCount: number;
}

const UNICODE_DASH_RE = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/gu;
const UNICODE_SPACE_RE = /[\u00A0\u1680\u2000-\u200B\u202F\u205F\u3000]+/gu;
const SMART_SINGLE_QUOTE_RE = /[\u2018\u2019\u201A\u201B]/gu;
const SMART_DOUBLE_QUOTE_RE = /[\u201C\u201D\u201E\u201F]/gu;

/**
 * Normalizes Unicode punctuation (non-breaking hyphens, narrow no-break spaces,
 * smart quotes) and NFC form before Vietnamese diacritic folding so typography
 * variants from LLMs (e.g. "Power-C" with U+2011 or "30 ml" with U+202F) never
 * cause false mismatches.
 */
export function normalizeUnicodePunctuation(value: string): string {
  return value
    .normalize('NFC')
    .replace(UNICODE_DASH_RE, '-')
    .replace(UNICODE_SPACE_RE, ' ')
    .replace(SMART_SINGLE_QUOTE_RE, "'")
    .replace(SMART_DOUBLE_QUOTE_RE, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function foldVietnameseText(value: string): string {
  return normalizeUnicodePunctuation(value)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const PCT_EXTRACT_RE = /(\d+(?:[.,]\d+)?)\s*%/gu;
const VOLUME_EXTRACT_RE = /(\d+(?:[.,]\d+)?)\s*(ml|fl\s*oz|oz)\b/giu;
const WEIGHT_EXTRACT_RE = /(\d+(?:[.,]\d+)?)\s*(mg|g|gr)\b/giu;

function parseNumberToken(raw: string): number {
  return Number.parseFloat(raw.replace(',', '.'));
}

function normalizeUnit(rawUnit: string): string {
  const lower = rawUnit.toLowerCase().replace(/\s+/g, ' ').trim();
  if (lower === 'gr') return 'g';
  return lower;
}

function extractQuantitativeFactsFromText(
  text: string,
  sourceField: ClaimProvenanceField,
): ApprovedQuantitativeFact[] {
  const folded = foldVietnameseText(text);
  const out: ApprovedQuantitativeFact[] = [];

  for (const m of folded.matchAll(PCT_EXTRACT_RE)) {
    const numericValue = parseNumberToken(m[1]!);
    if (!Number.isFinite(numericValue)) continue;
    out.push({
      kind: 'percentage',
      numericValue,
      unit: '%',
      normalizedKey: `percentage:${numericValue}%`,
      rawText: m[0],
      sourceField,
    });
  }
  for (const m of folded.matchAll(VOLUME_EXTRACT_RE)) {
    const numericValue = parseNumberToken(m[1]!);
    if (!Number.isFinite(numericValue)) continue;
    const unit = normalizeUnit(m[2]!);
    out.push({
      kind: 'volume',
      numericValue,
      unit,
      normalizedKey: `volume:${numericValue}${unit}`,
      rawText: m[0],
      sourceField,
    });
  }
  for (const m of folded.matchAll(WEIGHT_EXTRACT_RE)) {
    const numericValue = parseNumberToken(m[1]!);
    if (!Number.isFinite(numericValue)) continue;
    const unit = normalizeUnit(m[2]!);
    out.push({
      kind: 'weight',
      numericValue,
      unit,
      normalizedKey: `weight:${numericValue}${unit}`,
      rawText: m[0],
      sourceField,
    });
  }
  return out;
}

function extractNearConcentrationPct(foldedText: string, alias: string): number | null {
  const idx = foldedText.indexOf(alias);
  if (idx < 0) return null;
  const windowStart = Math.max(0, idx - 16);
  const windowEnd = Math.min(foldedText.length, idx + alias.length + 18);
  const slice = foldedText.slice(windowStart, windowEnd);
  const match = /(\d+(?:[.,]\d+)?)\s*%/u.exec(slice);
  if (!match) return null;
  const parsed = parseNumberToken(match[1]!);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveBenefitConceptId(foldedBenefit: string): string | null {
  for (const concept of BENEFIT_CONCEPT_DEFINITIONS) {
    if (concept.triggers.some((trigger) => foldedBenefit.includes(trigger))) {
      return concept.id;
    }
  }
  return null;
}

export function buildApprovedClaimRegistry(input: {
  readonly approvedProfile: Pick<
    DesignProductFacts,
    'name' | 'brand' | 'category' | 'productType' | 'summary' | 'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases' | 'targetAudience'
  >;
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly creativeBrief?: string | null;
}): ApprovedClaimRegistry {
  const { approvedProfile, approvedFacts, creativeBrief } = input;
  const brand = approvedProfile.brand.trim();
  const productName = approvedProfile.name.trim();
  const fullProductName = resolveFullProductName(brand, productName);

  const permittedClaims: ApprovedTextClaim[] = [];
  const pushClaim = (value: string | undefined, sourceField: ClaimProvenanceField, factId?: string) => {
    const trimmed = value?.trim();
    if (!trimmed) return;
    permittedClaims.push({
      value: trimmed,
      foldedValue: foldVietnameseText(trimmed),
      sourceField,
      ...(factId ? { factId } : {}),
    });
  };

  pushClaim(brand, 'brand');
  pushClaim(productName, 'name');
  pushClaim(approvedProfile.category, 'category');
  pushClaim(approvedProfile.productType, 'productType');
  pushClaim(approvedProfile.summary, 'summary');
  for (const b of approvedProfile.benefits) pushClaim(b, 'benefits');
  for (const i of approvedProfile.ingredients) pushClaim(i, 'ingredients');
  for (const c of approvedProfile.claims) pushClaim(c, 'claims');
  for (const u of approvedProfile.usps) pushClaim(u, 'usps');
  for (const u of approvedProfile.useCases) pushClaim(u, 'useCases');
  pushClaim(approvedProfile.targetAudience, 'targetAudience');
  pushClaim(creativeBrief ?? undefined, 'creativeBrief');

  // Exclude CELR visual-only facts (container, cap, packaging, materials, colors) from claim authority;
  // allow confirmed literal `label` facts only for label-printed identity/ingredient/volume strings.
  let excludedVisualFactCount = 0;
  for (const fact of approvedFacts) {
    if (VISUAL_ONLY_FIELDS.has(fact.field) && fact.field !== 'label') {
      excludedVisualFactCount += 1;
      continue;
    }
    const sourceField: ClaimProvenanceField =
      fact.field === 'label' ? 'label' : (fact.field as ClaimProvenanceField);
    pushClaim(fact.value, sourceField, fact.factId);
  }

  // Build approved benefits list with provenance
  const benefits: ApprovedBenefitClaim[] = [];
  const seenBenefits = new Set<string>();
  const addBenefit = (raw: string, sourceField: ClaimProvenanceField, factId?: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const folded = foldVietnameseText(trimmed);
    if (!folded || seenBenefits.has(folded)) return;
    seenBenefits.add(folded);
    benefits.push({
      rawValue: trimmed,
      foldedValue: folded,
      conceptId: resolveBenefitConceptId(folded),
      sourceField,
      ...(factId ? { factId } : {}),
    });
  };
  for (const b of approvedProfile.benefits) addBenefit(b, 'benefits');
  for (const fact of approvedFacts) {
    if (fact.field === 'benefits') addBenefit(fact.value, 'benefits', fact.factId);
  }

  // Build approved ingredients list (strictly from explicit ingredients, name, summary, claims, and confirmed label facts)
  const ingredients: ApprovedIngredientClaim[] = [];
  const seenIngredientKeys = new Set<string>();
  const ingredientSources: readonly { readonly text: string; readonly sourceField: ClaimProvenanceField; readonly factId?: string }[] = [
    ...approvedProfile.ingredients.map((text) => ({ text, sourceField: 'ingredients' as const })),
    { text: productName, sourceField: 'name' as const },
    { text: approvedProfile.summary, sourceField: 'summary' as const },
    ...approvedProfile.claims.map((text) => ({ text, sourceField: 'claims' as const })),
    ...approvedFacts
      .filter((f) => f.field === 'ingredients' || f.field === 'label')
      .map((f) => ({
        text: f.value,
        sourceField: f.field === 'label' ? ('label' as const) : ('ingredients' as const),
        factId: f.factId,
      })),
  ];

  for (const source of ingredientSources) {
    const folded = foldVietnameseText(source.text);
    if (!folded) continue;
    if (source.sourceField === 'ingredients') {
      const pctMatch = /(\d+(?:[.,]\d+)?)\s*%/u.exec(folded);
      const rawKey = `raw:${folded}`;
      if (!seenIngredientKeys.has(rawKey)) {
        seenIngredientKeys.add(rawKey);
        ingredients.push({
          canonical: source.text.trim(),
          rawValue: source.text.trim(),
          concentrationPct: pctMatch ? parseNumberToken(pctMatch[1]!) : null,
          sourceField: source.sourceField,
          ...(source.factId ? { factId: source.factId } : {}),
        });
      }
    }
    for (const def of KNOWN_ACTIVE_INGREDIENTS) {
      const matchedAlias = def.corpusAliases.find((alias) => folded.includes(alias));
      if (!matchedAlias) continue;
      const pct = extractNearConcentrationPct(folded, matchedAlias);
      const key = `${def.canonical.toLowerCase()}::${pct ?? 'none'}`;
      if (seenIngredientKeys.has(key)) continue;
      seenIngredientKeys.add(key);
      ingredients.push({
        canonical: def.canonical,
        rawValue: source.text.trim(),
        concentrationPct: pct,
        sourceField: source.sourceField,
        ...(source.factId ? { factId: source.factId } : {}),
      });
    }
  }

  // Extract confirmed quantitative facts (percentages, volumes, weights) strictly from permitted claim sources
  const quantitativeFacts: ApprovedQuantitativeFact[] = [];
  const seenQuant = new Set<string>();
  for (const claim of permittedClaims) {
    for (const qf of extractQuantitativeFactsFromText(claim.value, claim.sourceField)) {
      if (seenQuant.has(qf.normalizedKey)) continue;
      seenQuant.add(qf.normalizedKey);
      quantitativeFacts.push(qf);
    }
  }

  const claimCorpus = foldVietnameseText(permittedClaims.map((c) => c.value).join(' '));
  const compactClaimCorpus = claimCorpus.replace(/\s+/g, '');

  return {
    identity: {
      brand,
      foldedBrand: foldVietnameseText(brand),
      productName,
      foldedProductName: foldVietnameseText(productName),
      fullProductName,
      foldedFullProductName: foldVietnameseText(fullProductName),
      category: approvedProfile.category,
      ...(approvedProfile.productType?.trim() ? { productType: approvedProfile.productType.trim() } : {}),
      summary: approvedProfile.summary.trim(),
    },
    ingredients,
    benefits,
    quantitativeFacts,
    permittedClaims,
    claimCorpus,
    compactClaimCorpus,
    excludedVisualFactCount,
  };
}
