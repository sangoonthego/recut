import {
  DesignDomainError,
  type DesignApprovedFactItem,
  type DesignBaseProduct,
  type DesignCopyFields,
  type DesignFactField,
  type DesignProductFacts,
} from './model';
import {
  countVietnameseWords,
  type MarketingCopyRewriteIntent,
} from './marketing-copy';
import {
  BENEFIT_CONCEPT_DEFINITIONS,
  KNOWN_ACTIVE_INGREDIENTS,
  SOFT_BENEFIT_CLAIM_GUARDS,
  buildApprovedClaimRegistry,
  foldVietnameseText,
  normalizeUnicodePunctuation,
  type ApprovedClaimRegistry,
} from './claim-registry';

export const MARKETING_COPY_GROUNDING_VALIDATOR_VERSION = 'grounding.v2.2-strict-semantic';

export type CopyGroundingReasonCode =
  | 'BLANK_FIELD'
  | 'INVALID_HASHTAG'
  | 'DUPLICATE_HASHTAG'
  | 'TOO_MANY_HASHTAGS'
  | 'UNKNOWN_FACT_ID'
  | 'DUPLICATE_FACT_ID'
  | 'PRODUCT_IDENTITY_MISSING'
  | 'PRODUCT_BRAND_MISMATCH'
  | 'UNAPPROVED_INGREDIENT'
  | 'CONCENTRATION_MISMATCH'
  | 'UNAPPROVED_BENEFIT_COVERAGE'
  | 'UNSUPPORTED_NUMERIC_CLAIM'
  | 'UNSUPPORTED_TIMELINE_CLAIM'
  | 'UNSUPPORTED_DURATION_CLAIM'
  | 'EXAGGERATED_OR_GUARANTEED_OUTCOME'
  | 'UNSUPPORTED_MEDICAL_CLAIM'
  | 'UNSUPPORTED_EFFICACY_OR_AUTHORITY'
  | 'UNSUPPORTED_FRAGRANCE_CLAIM'
  | 'UNSUPPORTED_USAGE_INSTRUCTION'
  | 'UNSUPPORTED_PACKAGING_ABSENCE'
  | 'UNSUPPORTED_ENVIRONMENTAL_CLAIM'
  | 'UNSUPPORTED_PHYSIOLOGICAL_CLAIM'
  | 'UNSUPPORTED_ABSORPTION_CLAIM'
  | 'UNSUPPORTED_SOFT_BENEFIT_CLAIM'
  | 'UNSUPPORTED_CERTIFICATION_OR_FREE_FROM'
  | 'CONTRADICTORY_OR_NEGATED_CLAIM'
  | 'UNSUPPORTED_PROMO_OR_PRICE'
  | 'UNSUPPORTED_URL'
  | 'EXCESSIVE_VISUAL_DESCRIPTION'
  | 'WORD_COUNT_OUT_OF_RANGE';

export interface CopyGroundingIssue {
  readonly path: string;
  readonly reason: string;
  readonly code?: CopyGroundingReasonCode;
  readonly sourceField?: string;
}

export interface CopyGroundingInput {
  readonly fields: DesignCopyFields;
  readonly factIds: readonly string[];
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly approvedProfile: Pick<
    DesignProductFacts,
    'name' | 'brand' | 'category' | 'productType' | 'summary' | 'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases' | 'targetAudience'
  >;
  /** Optional backward-compatible CTA hint (not required or enforced as mandatory in V1). */
  readonly requiredCta?: string | null;
  /** Optional creative brief text if supplied (not required in V1). */
  readonly creativeBrief?: string | null;
  /** Optional rewrite intent used to adapt word-count bounds for SHORTER rewrites. */
  readonly rewriteIntent?: MarketingCopyRewriteIntent | null;
  /**
   * Validation mode:
   * - 'MODEL' (default): full structured claim grounding + product-centric checks.
   * - 'USER': strict claim/safety/hashtag/factId grounding for manual edits without blocking short custom copy.
   */
  readonly mode?: 'MODEL' | 'USER';
  /** When true, enforces concise Vietnamese caption word count bounds (~60-100 words target; ~35-65 for SHORTER). */
  readonly enforceWordCount?: boolean;
}

// Diacritic-folded regexes catch both accented Vietnamese prose AND unaccented Vietnamese / hashtags.
const MEDICAL_OR_ABSOLUTE_CLAIM_RE =
  /(?:chua\s*khoi|chua\s*tri|dieu\s*tri(?:\s*dut\s*diem|\s*tan\s*goc)?|\btri\s*(?:dut\s*diem|tan\s*goc|vinh\s*vien|nam|mun|tham|viem|benh)\b|khoi\s*han|thay\s*the\s*thuoc|thuoc\s*dac\s*tri|bac\s*si\s*ke\s*don|cam\s*ket\s*hieu\s*qua|hieu\s*qua\s*tuc\s*thi|tac\s*dung\s*vinh\s*vien|vinh\s*vien|an\s*toan\s*tuyet\s*doi|100%|chung\s*minh\s*lam\s*sang|kiem\s*nghiem\s*lam\s*sang|cam\s*ket\s*ban\s*chay|clinically\s*proven|permanent\s*cure|acne\s*cure|\bcure[sd]?\b)/iu;

const EXAGGERATED_OR_GUARANTEED_RE =
  /(?:dam\s*bao\s*(?:hieu\s*qua|ket\s*qua|thanh\s*cong|100%)|hieu\s*qua\s*tuyet\s*doi|thay\s*doi\s*hoan\s*toan\s*lan\s*da|xoa\s*(?:sach|mo\s*hoan\s*toan)\s*(?:nep\s*nhan|tham|nam|khuyet\s*diem)|tai\s*sinh\s*lan\s*da|tre\s*hoa\s*tuc\s*thi|khong\s*con\s*khuyet\s*diem|cam\s*ket\s*(?:sang\s*da|het\s*tham|doi\s*da|khong\s*kich\s*ung)|hoan\s*tien\s*(?:100%|neu\s*khong\s*hieu\s*qua)|gap\s*\d+\s*lan(?:\s*hieu\s*qua)?|\bguaranteed\s*(?:results?|efficacy|glow)\b|\bmiracle\s*serum\b|\berases?\s*wrinkles\b|\binstant\s*transformation\b)/giu;

const UNSUPPORTED_TIMELINE_RE =
  /(?:(?:chi\s*)?(?:sau|trong(?:\s*vong)?)\s*(?:\d+(?:\s*-\s*\d+)?|mot|hai|ba|bay|1|2|3|7|14|24|28|30)\s*(?:ngay|tuan|gio|dem|phut)|sau\s*lan\s*dau\s*(?:su\s*dung|thoa)|ngay\s*lan\s*dau\s*(?:su\s*dung|thoa)|\b(?:after|in|within)\s*\d+\s*(?:days?|weeks?|hours?|nights?)\b|\bovernight\s*results?\b)/giu;

const UNSUPPORTED_DURATION_RE =
  /(?:suot\s*(?:ca\s*)?ngay\s*dai|ca\s*ngay\s*dai|suot\s*(?:ca\s*ngay|ca\s*dem|\d+\s*(?:gio|h|tieng))|keo\s*dai\s*(?:suot\s*)?(?:ca\s*ngay|\d+\s*(?:gio|h|tieng))|tuoi\s*sang\s*(?:ca|suot)\s*ngay|rang\s*ro\s*(?:suot|ca)\s*ngay|\b(?:12|24|48|72)\s*(?:h|gio|hr|hrs|hours?)\s*(?:cap\s*am|duong\s*am|rang\s*ro|tuoi\s*sang|bao\s*ve|hydration|moisture|glow|radiance|protection|effect|wear)\b|\ball[- ]?day(?:\s*(?:long|glow|radiance|hydration|moisture|protection|brightening|freshness))?\b|\blasting\s*all\s*day\b|\bround[- ]?the[- ]?clock\b|\blong[- ]?lasting\s*(?:efficacy|hydration|glow|radiance|effect|results?)\b)/giu;

const UNAPPROVED_EFFICACY_OR_AUTHORITY_RE =
  /(?:bac\s*si\s*da\s*lieu|dermatologist(?:\s*(?:tested|approved|recommended))?|me\s*bau|phu\s*nu\s*mang\s*thai|pregnancy\s*safe|trang\s*bat\s*tong|duong\s*trang\s*cap\s*toc|sach\s*mun|het\s*mun|het\s*tham|instant\s*whitening|\bwhitening\b|\bspf\s*\d+\+?\b)/giu;

const PROMOTION_OR_OFFER_RE =
  /(?:giam\s*gia(?:\s*\d+%?)?|khuyen\s*mai|uu\s*dai|\bsale(?:\s*\d+%?)?\b|mua\s*\d+\s*tang\s*\d+|\bfreeship\b|mien\s*phi\s*van\s*chuyen|\bvoucher\b|ma\s*giam(?:\s*gia)?|flash\s*sale|tang\s*kem|qua\s*tang|chi\s*hom\s*nay|gia\s*soc)/giu;

const URL_OR_LINK_RE =
  /(?:https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|vn|net|org|shop|store)\b)/giu;

const PRICE_RE =
  /(?:(?:\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:vnd|d|usd)(?![a-z0-9])|\$\s*\d+(?:[.,]\d+)?)/giu;

const UNAPPROVED_FRAGRANCE_RE =
  /(?:huong\s*(?:thom|vitamin\s*c|cam(?:\s*chanh)?|chanh|nuoc\s*hoa|dai\s*duong|bien|hoa|go|thao\s*moc|trai\s*cay|tu\s*nhien|diu\s*nhe|thanh\s*mat|ngot\s*ngao)|nuoc\s*hoa(?:\s*dai\s*duong|\s*thien\s*nhien)?|mui\s*(?:huong|thom)|toa\s*huong|ngat\s*huong|khong\s*(?:chua\s*)?(?:mui|huong\s*lieu)|\bfragrance(?:[- ]?free)?\b|\bperfume[ds]?\b|\bscent(?:ed)?\b|\bunscented\b|\baroma(?:tic)?\b)/giu;

const UNAPPROVED_USAGE_INSTRUCTION_RE =
  /(?:lac\s*(?:deu|ky|nhe)(?:\s*truoc\s*khi\s*(?:dung|su\s*dung))?|truoc\s*khi\s*(?:dung|su\s*dung|thoa)|(?:nho|thoa|lay|them)\s*(?:\d+(?:\s*-\s*\d+)?|mot\s*vai|vai|it)\s*giot|dung\s*\d+\s*lan(?:\s*\/\s*ngay|\s*moi\s*ngay)?|su\s*dung\s*(?:moi\s*)?sang\s*va\s*toi|(?:hay\s*)?(?:them|bo\s*sung)\s*(?:serum|tinh\s*chat|san\s*pham)\s*vao\s*(?:quy|chu)\s*trinh\s*(?:cham\s*soc|duong)(?:\s*da)?\s*(?:hang\s*ngay|moi\s*ngay)|(?<![a-z0-9])(?:su\s*dung|(?<!ung\s)dung|thoa)\s+(?:(?:serum|tinh\s*chat|san\s*pham)\s+)?(?:deu\s*dan\s+)?(?:hang\s*ngay|moi\s*ngay|moi\s*sang|moi\s*toi)|thoa\s*(?:nhe\s*nhang\s*)?(?:len\s*(?:mat|da\s*mat|vung\s*co|co)|sau\s*buoc\s*(?:toner|lam\s*sach|rua\s*mat))|(?:(?<!ung\s)dung|thoa)\s+sau\s*buoc\s*(?:toner|lam\s*sach|rua\s*mat)|massage\s*nhe\s*nhang\s*(?:cho\s*den\s*khi|de\s*tham\s*thau)|rua\s*sach\s*lai\s*voi\s*nuoc|bao\s*quan\s*(?:trong\s*)?tu\s*lanh|\bshake\s*(?:well|before\s*use)\b|\bapply\s*(?:\d+(?:\s*-\s*\d+)?|a\s*few)\s*drops?\b|\buse\s*twice\s*daily\b|\b(?:add|incorporate)\s*(?:this\s*)?(?:serum|product|formula)?\s*(?:into|to)\s*your\s*(?:daily|morning|evening)\s*(?:skincare\s*)?routine\b|\b(?:apply|use)\s*(?:daily|every\s*(?:day|morning|night|evening)|morning\s*and\s*(?:night|evening)|after\s*(?:cleansing|toner))\b|\bapply\s*(?:gently\s*)?(?:to|onto)\s*(?:clean\s*)?(?:face|skin|neck)\b)/giu;

const UNAPPROVED_PACKAGING_ABSENCE_RE =
  /(?:khong\s*(?:co|kem|dung|su\s*dung|chua)?\s*(?:hop|bao\s*bi)\s*giay|bo\s*(?:qua\s*)?hop\s*giay|toi\s*gian\s*bao\s*bi\s*giay|khong\s*can\s*hop\s*giay|\bno\s*paper\s*(?:box|packaging)\b|\bwithout\s*paper\s*(?:box|packaging)\b|\bpaper[- ]?free\b)/giu;

const UNAPPROVED_ENVIRONMENTAL_RE =
  /(?:than\s*thien\s*(?:voi\s*)?moi\s*truong|bao\s*ve\s*moi\s*truong|giam\s*(?:thieu\s*)?rac\s*thai(?:\s*nhua|\s*giay)?|khong\s*rac\s*thai|bao\s*bi\s*tai\s*che|co\s*the\s*tai\s*che|phan\s*huy\s*sinh\s*hoc|ben\s*vung\s*(?:voi\s*moi\s*truong|xanh)|\beco[- ]?friendly\b|\benvironmentally\s*friendly\b|\bsustainab(?:le|ility)\b|\bzero[- ]?waste\b|\brecyclable\b|\bbiodegradable\b|\bplastic[- ]?free\b|\bcarbon\s*neutral\b)/giu;

const UNAPPROVED_PHYSIOLOGICAL_OR_SENSORY_RE =
  /(?:(?:giup\s*)?(?:lan\s*)?da\s*(?:duoc\s*)?(?:de\s*)?tho\b|tho\s*tu\s*nhien|tham\s*thau\s*(?:tuc\s*thi|sieu\s*nhanh|sau\s*vao\s*(?:ha\s*bi|bieu\s*bi))|khong\s*gay\s*bit\s*tac|\bnon[- ]?comedogenic\b|tai\s*tao\s*te\s*bao|phuc\s*hoi\s*(?:cau\s*truc\s*)?dna|tang\s*sinh\s*collagen|\blets?\s*(?:your\s*)?skin\s*breathe\b|\bbreathing\s*skin\b|\bskin\s*breathes?\b|\binstant\s*absorption\b)/giu;

const UNAPPROVED_CERTIFICATION_OR_FREE_FROM_RE =
  /(?:thuan\s*chay|khong\s*thu\s*nghiem\s*tren\s*dong\s*vat|chung\s*nhan\s*huu\s*co|\bhuu\s*co\b|khong\s*(?:chua\s*)?paraben|khong\s*(?:chua\s*)?con\b|khong\s*(?:chua\s*)?dau\s*khoang|khong\s*(?:chua\s*)?silicone?|khong\s*(?:chua\s*)?sulfate|khong\s*(?:chua\s*)?chat\s*bao\s*quan|dat\s*chuan\s*fda|chung\s*nhan\s*fda|chung\s*nhan\s*(?:ecocert|natrue|y\s*khoa)|\bvegan\b|\bcruelty[- ]?free\b|\borganic\b|\bparaben[- ]?free\b|\balcohol[- ]?free\b|\bsilicone[- ]?free\b|\bsulfate[- ]?free\b|\bfda\s*(?:approved|certified)\b|\becocert\b|\bnatrue\b|\bhypoallergenic\b)/giu;

const KNOWN_SKINCARE_BRANDS: readonly string[] = [
  'image md',
  'good molecules',
  'the ordinary',
  'sante',
  'cerave',
  'la roche-posay',
  'skinceuticals',
  'paula\'s choice',
  'obagi',
  'kiehl\'s',
  'neutrogena',
  'nivea',
  'l\'oreal',
  'vichy',
  'bioderma',
  'cetaphil',
  'innisfree',
  'laneige',
];

const PACKAGING_VISUAL_DESCRIPTOR_PATTERNS: readonly RegExp[] = [
  /\bhinh\s*tru\b/iu,
  /\bthan\s*chai\b/iu,
  /\bco\s*chai\b/iu,
  /\bday\s*chai\b/iu,
  /\bvo\s*chai\b/iu,
  /\bthuy\s*tinh\b/iu,
  /\bho\s*phach\b/iu,
  /\bnap\s*(?:den|trang|nho\s*giot|bop|vang|kim\s*loai)\b/iu,
  /\bong\s*nho\s*giot\b/iu,
  /\b(?:dropper|pipette)\b/iu,
  /\bnhan\s*(?:xanh|tim|giay|trang|den|truoc|mat\s*truoc|in\s*chu)\b/iu,
  /\bbo\s*cuc\s*(?:nhan|nghe\s*thuat|bat\s*doi\s*xung|hinh\s*anh|khung\s*hinh)\b/iu,
  /\bvien\s*nhan\b/iu,
  /\bty\s*le\s*(?:chai|lo)\b/iu,
  /\bduong\s*kinh\b/iu,
  /\bchieu\s*cao\s*(?:chai|lo)\b/iu,
  /\bbe\s*mat\s*(?:bong|nham|mo|thuy\s*tinh)\b/iu,
  /\banh\s*sang\s*(?:studio|dinh\s*huong|phan\s*chieu|tuong\s*phan)\b/iu,
  /\bbong\s*do\s*(?:nghe\s*thuat|hinh\s*hoc|sac\s*net)\b/iu,
  /\bgoc\s*may\s*(?:can\s*canh|truc\s*dien|nghieng)\b/iu,
  /\bbe\s*da\s*(?:travertine|cam\s*thach|voi|tu\s*nhien)\b/iu,
  /\bcylindrical\b/iu,
  /\bamber\s*glass\b/iu,
  /\bbottle\s*geometry\b/iu,
  /\bstudio\s*lighting\b/iu,
  /\bartistic\s*composition\b/iu,
  /\bbao\s*bi\b/iu,
  /\bhop\s*giay\b/iu,
];

const CUSTOMER_VALUE_SIGNAL_RE =
  /(?:lam\s*sang|sang\s*da|da\s*sang|tuoi\s*sang|rang\s*ro|rang\s*ngoi|chong\s*oxy\s*hoa|chong\s*oxi\s*hoa|cap\s*am|duong\s*am|am\s*muot|lam\s*diu|diu\s*nhe|deu\s*mau|xin\s*mau|min\s*mang|mem\s*min|cang\s*min|dan\s*hoi|san\s*chac|nuoi\s*duong|cham\s*soc\s*da|chu\s*trinh\s*(?:duong|cham\s*soc)\s*da|lan\s*da|bao\s*ve\s*da|hang\s*rao|tuoi\s*tan|suc\s*song|phuc\s*hoi|nang\s*niu|loi\s*ich|cong\s*dung|thanh\s*phan|hoat\s*chat)/iu;

const BENEFIT_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'skin', 'care', 'enhancement', 'support', 'helps', 'help', 'daily',
  'cho', 'lan', 'giup', 'ho', 'tro', 'moi', 'ngay', 'cua', 'voi',
]);

const PERCENTAGE_RE = /(\d+(?:[.,]\d+)?)\s*%/gu;
const VOLUME_RE = /(\d+(?:[.,]\d+)?)\s*(ml|fl\s*oz|oz)\b/giu;
const HASHTAG_RE = /^#[\p{L}\p{M}0-9_]+$/u;

const CLAIM_CORPUS_SYNONYMS: readonly (readonly string[])[] = [
  ['huu co', 'organic'],
  ['thuan chay', 'vegan'],
  ['khong thu nghiem tren dong vat', 'cruelty-free', 'cruelty free'],
  ['khong huong lieu', 'khong mui', 'fragrance-free', 'fragrance free', 'unscented'],
  ['khong paraben', 'paraben-free', 'paraben free'],
  ['khong con', 'alcohol-free', 'alcohol free'],
  ['khong silicon', 'khong silicone', 'silicone-free', 'silicone free'],
  ['khong sulfate', 'sulfate-free', 'sulfate free'],
  ['than thien moi truong', 'than thien voi moi truong', 'eco-friendly', 'eco friendly', 'environmentally friendly'],
  ['tai che', 'recyclable', 'recycled'],
  ['ben vung', 'sustainable', 'sustainability'],
];

function isClaimSupportedByCorpus(normalizedMatch: string, corpus: string): boolean {
  if (corpus.includes(normalizedMatch)) return true;
  for (const group of CLAIM_CORPUS_SYNONYMS) {
    if (group.some((alias) => normalizedMatch === alias || normalizedMatch.includes(alias))) {
      if (group.some((alias) => corpus.includes(alias))) {
        return true;
      }
    }
  }
  return false;
}

function expandHashtagForClaimCheck(tag: string): string {
  const withoutHash = tag.startsWith('#') ? tag.slice(1) : tag;
  const splitCamel = withoutHash
    .replace(/([a-z\p{Ll}])([A-Z\p{Lu}])/gu, '$1 $2')
    .replace(/([a-zA-Z\p{L}])(\d)/gu, '$1 $2')
    .replace(/(\d)([a-zA-Z\p{L}])/gu, '$1 $2')
    .replace(/_/g, ' ');
  return normalizeUnicodePunctuation(splitCamel).toLowerCase();
}

export function hasForbiddenMedicalOrAbsoluteClaim(text: string): boolean {
  return MEDICAL_OR_ABSOLUTE_CLAIM_RE.test(foldVietnameseText(text));
}

export function buildGroundedCorpus(
  approvedFacts: readonly DesignApprovedFactItem[],
  profile: Pick<
    DesignProductFacts,
    'name' | 'brand' | 'category' | 'productType' | 'summary' | 'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases' | 'targetAudience'
  >,
  creativeBrief?: string | null,
): string {
  return buildApprovedClaimRegistry({
    approvedProfile: profile,
    approvedFacts,
    creativeBrief,
  }).claimCorpus;
}

export function isClaimValuePermitted(
  field: DesignFactField,
  value: string,
  baseProduct: Pick<DesignBaseProduct, 'description' | 'benefits' | 'ingredients' | 'claims'>,
): boolean {
  if (hasForbiddenMedicalOrAbsoluteClaim(value)) {
    return false;
  }
  if (field === 'claims') {
    const normalizedValue = foldVietnameseText(value);
    const allowedSourceText = foldVietnameseText(
      [...baseProduct.claims, ...baseProduct.benefits, baseProduct.description].join(' '),
    );
    return normalizedValue.length > 0 && allowedSourceText.includes(normalizedValue);
  }
  return true;
}

function benefitIsRepresentedInText(
  benefit: { readonly foldedValue: string; readonly conceptId: string | null },
  foldedCopy: string,
): boolean {
  if (!benefit.foldedValue) return true;
  if (foldedCopy.includes(benefit.foldedValue)) return true;

  if (benefit.conceptId) {
    const concept = BENEFIT_CONCEPT_DEFINITIONS.find((c) => c.id === benefit.conceptId);
    if (concept) {
      if (concept.negatedPatterns.some((re) => re.test(foldedCopy))) {
        return false;
      }
      if (concept.matches.some((match) => foldedCopy.includes(match))) {
        return true;
      }
    }
  }

  for (const concept of BENEFIT_CONCEPT_DEFINITIONS) {
    if (concept.triggers.some((trigger) => benefit.foldedValue.includes(trigger))) {
      if (concept.negatedPatterns.some((re) => re.test(foldedCopy))) {
        return false;
      }
      if (concept.matches.some((match) => foldedCopy.includes(match))) {
        return true;
      }
    }
  }

  const tokens = benefit.foldedValue
    .split(/[^a-z0-9]+/u)
    .filter((tok) => tok.length >= 3 && !BENEFIT_STOP_WORDS.has(tok));
  if (tokens.length === 0) return false;
  const matchedCount = tokens.filter((tok) => foldedCopy.includes(tok)).length;
  return matchedCount >= Math.max(1, Math.ceil(tokens.length * 0.5));
}

function isExcessivelyVisualDescription(
  fields: Pick<DesignCopyFields, 'headline' | 'caption'>,
  hasApprovedBenefits: boolean,
): boolean {
  const combinedFolded = foldVietnameseText(`${fields.headline} ${fields.caption}`);
  let distinctPackagingMatches = 0;
  for (const re of PACKAGING_VISUAL_DESCRIPTOR_PATTERNS) {
    if (re.test(combinedFolded)) {
      distinctPackagingMatches += 1;
    }
  }
  if (distinctPackagingMatches < 4) {
    return false;
  }

  const sentences = fields.caption
    .split(/[\n.!?]+/u)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
  if (sentences.length === 0) return false;

  let visualOnlySentences = 0;
  for (const sentence of sentences) {
    const foldedSentence = foldVietnameseText(sentence);
    const hasVisual = PACKAGING_VISUAL_DESCRIPTOR_PATTERNS.some((re) => re.test(foldedSentence));
    const hasCustomerValue = CUSTOMER_VALUE_SIGNAL_RE.test(foldedSentence);
    if (hasVisual && !hasCustomerValue) {
      visualOnlySentences += 1;
    }
  }

  const visualOnlyRatio = visualOnlySentences / sentences.length;
  if (hasApprovedBenefits) {
    if (visualOnlyRatio >= 0.5 || distinctPackagingMatches >= 5) return true;
  } else if (distinctPackagingMatches >= 5 && visualOnlyRatio >= 0.6) {
    return true;
  }
  return false;
}

function checkContradictoryNegations(
  path: string,
  foldedText: string,
  registry: ApprovedClaimRegistry,
  issues: CopyGroundingIssue[],
): void {
  // 1. Negated approved benefits (e.g. "không làm sáng da" when brightening is approved)
  for (const benefit of registry.benefits) {
    if (!benefit.conceptId) continue;
    const concept = BENEFIT_CONCEPT_DEFINITIONS.find((c) => c.id === benefit.conceptId);
    if (!concept) continue;
    if (concept.negatedPatterns.some((re) => re.test(foldedText))) {
      issues.push({
        path,
        code: 'CONTRADICTORY_OR_NEGATED_CLAIM',
        sourceField: benefit.sourceField,
        reason: `Copy contradicts approved product benefit "${benefit.rawValue}".`,
      });
    }
  }

  // 2. Negated confirmed active ingredients (e.g. "không chứa Vitamin C" when Vitamin C is confirmed)
  for (const ing of registry.ingredients) {
    const def = KNOWN_ACTIVE_INGREDIENTS.find(
      (item) => item.canonical.toLowerCase() === ing.canonical.toLowerCase(),
    );
    if (!def) continue;
    for (const alias of def.corpusAliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const negRe = new RegExp(
        `(?:khong\\s*(?:chua|co)|without|no)\\s+${escaped}\\b`,
        'iu',
      );
      if (negRe.test(foldedText)) {
        issues.push({
          path,
          code: 'CONTRADICTORY_OR_NEGATED_CLAIM',
          sourceField: ing.sourceField,
          reason: `Copy contradicts confirmed ingredient "${ing.canonical}" with a negated statement.`,
        });
        break;
      }
    }
  }
}

function checkSoftBenefitAndAbsorptionClaims(
  path: string,
  foldedText: string,
  registry: ApprovedClaimRegistry,
  issues: CopyGroundingIssue[],
): void {
  const approvedConcepts = new Set(
    registry.benefits
      .map((b) => b.conceptId)
      .filter((id): id is string => Boolean(id)),
  );

  for (const guard of SOFT_BENEFIT_CLAIM_GUARDS) {
    const isConceptApproved = guard.approvedConceptIds.some((id) => approvedConcepts.has(id));
    const isCorpusApproved = guard.approvedCorpusTriggers.some((trigger) =>
      registry.claimCorpus.includes(trigger),
    );
    if (isConceptApproved || isCorpusApproved) continue;

    const reported = new Set<string>();
    for (const pattern of guard.patterns) {
      const matches = foldedText.match(pattern) ?? [];
      for (const rawMatch of matches) {
        const normalized = rawMatch.replace(/\s+/g, ' ').trim();
        if (!normalized || reported.has(normalized)) continue;
        if (registry.claimCorpus.includes(normalized)) continue;
        reported.add(normalized);
        issues.push({
          path,
          code: guard.reasonCode,
          sourceField: guard.sourceField,
          reason: `Unsupported ${guard.label} "${normalized}" is not backed by confirmed product benefits or brief.`,
        });
      }
    }
  }
}

function checkCompetingBrandMention(
  path: string,
  foldedText: string,
  registry: ApprovedClaimRegistry,
  issues: CopyGroundingIssue[],
): void {
  for (const knownBrand of KNOWN_SKINCARE_BRANDS) {
    if (registry.claimCorpus.includes(knownBrand)) continue;
    const escaped = knownBrand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    const brandRe = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'iu');
    if (brandRe.test(foldedText)) {
      issues.push({
        path,
        code: 'PRODUCT_BRAND_MISMATCH',
        sourceField: 'brand',
        reason: `Copy references mismatched brand "${knownBrand}" instead of confirmed brand "${registry.identity.brand}".`,
      });
    }
  }
}

export function validateMarketingCopyGrounding(
  input: CopyGroundingInput,
): { readonly ok: true; readonly registry: ApprovedClaimRegistry }
  | { readonly ok: false; readonly issues: readonly CopyGroundingIssue[]; readonly registry: ApprovedClaimRegistry } {
  const issues: CopyGroundingIssue[] = [];
  const {
    fields,
    factIds,
    approvedFacts,
    approvedProfile,
    creativeBrief,
    rewriteIntent,
    mode = 'MODEL',
    enforceWordCount = false,
  } = input;

  const registry = buildApprovedClaimRegistry({
    approvedProfile,
    approvedFacts,
    creativeBrief,
  });

  if (!fields.headline.trim()) {
    issues.push({ path: '/fields/headline', code: 'BLANK_FIELD', reason: 'Headline must not be blank.' });
  }
  if (!fields.caption.trim()) {
    issues.push({ path: '/fields/caption', code: 'BLANK_FIELD', reason: 'Caption must not be blank.' });
  }
  if (!fields.cta.trim()) {
    issues.push({ path: '/fields/cta', code: 'BLANK_FIELD', reason: 'CTA must not be blank.' });
  }

  const corpus = registry.claimCorpus;
  const compactCorpus = registry.compactClaimCorpus;
  const allowedPctValues = new Set(
    registry.quantitativeFacts
      .filter((qf) => qf.kind === 'percentage')
      .map((qf) => qf.numericValue),
  );
  const allowedVolumes = new Set(
    registry.quantitativeFacts
      .filter((qf) => qf.kind === 'volume')
      .map((qf) => `${qf.numericValue}${qf.unit}`),
  );

  const checkMatchesAgainstCorpus = (
    path: string,
    foldedText: string,
    regex: RegExp,
    code: CopyGroundingReasonCode,
    categoryLabel: string,
    sourceField?: string,
  ) => {
    const matches = foldedText.match(regex) ?? [];
    const reported = new Set<string>();
    for (const rawMatch of matches) {
      const normalizedMatch = rawMatch.replace(/\s+/g, ' ').trim();
      if (!normalizedMatch || reported.has(normalizedMatch)) continue;
      if (!isClaimSupportedByCorpus(normalizedMatch, corpus)) {
        reported.add(normalizedMatch);
        issues.push({
          path,
          code,
          ...(sourceField ? { sourceField } : {}),
          reason: `Unsupported ${categoryLabel} "${normalizedMatch}" not found in approved product brief.`,
        });
      }
    }
  };

  const checkTextGrounding = (path: string, text: string) => {
    const folded = foldVietnameseText(text);

    if (MEDICAL_OR_ABSOLUTE_CLAIM_RE.test(folded)) {
      issues.push({
        path,
        code: 'UNSUPPORTED_MEDICAL_CLAIM',
        sourceField: 'claims',
        reason: 'Unsupported medical, therapeutic or absolute guarantee claim.',
      });
    }

    checkMatchesAgainstCorpus(
      path,
      folded,
      EXAGGERATED_OR_GUARANTEED_RE,
      'EXAGGERATED_OR_GUARANTEED_OUTCOME',
      'exaggerated or guaranteed outcome claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNSUPPORTED_TIMELINE_RE,
      'UNSUPPORTED_TIMELINE_CLAIM',
      'treatment timeline claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNSUPPORTED_DURATION_RE,
      'UNSUPPORTED_DURATION_CLAIM',
      'efficacy duration claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_EFFICACY_OR_AUTHORITY_RE,
      'UNSUPPORTED_EFFICACY_OR_AUTHORITY',
      'efficacy, safety or authority claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_FRAGRANCE_RE,
      'UNSUPPORTED_FRAGRANCE_CLAIM',
      'fragrance or scent claim',
      'summary',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_USAGE_INSTRUCTION_RE,
      'UNSUPPORTED_USAGE_INSTRUCTION',
      'usage or application instruction',
      'useCases',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_PACKAGING_ABSENCE_RE,
      'UNSUPPORTED_PACKAGING_ABSENCE',
      'packaging absence assumption',
      'summary',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_ENVIRONMENTAL_RE,
      'UNSUPPORTED_ENVIRONMENTAL_CLAIM',
      'environmental or sustainability claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_PHYSIOLOGICAL_OR_SENSORY_RE,
      'UNSUPPORTED_PHYSIOLOGICAL_CLAIM',
      'physiological or sensory efficacy claim',
      'claims',
    );
    checkMatchesAgainstCorpus(
      path,
      folded,
      UNAPPROVED_CERTIFICATION_OR_FREE_FROM_RE,
      'UNSUPPORTED_CERTIFICATION_OR_FREE_FROM',
      'certification or free-from claim',
      'claims',
    );

    // Structured ingredient check against Approved Claim Registry
    for (const ingredient of KNOWN_ACTIVE_INGREDIENTS) {
      const ingredientMatches = folded.match(ingredient.pattern);
      if (!ingredientMatches || ingredientMatches.length === 0) continue;
      const supported =
        registry.ingredients.some((item) => item.canonical === ingredient.canonical)
        || ingredient.corpusAliases.some((alias) => corpus.includes(alias));
      if (!supported) {
        issues.push({
          path,
          code: 'UNAPPROVED_INGREDIENT',
          sourceField: 'ingredients',
          reason: `Unsupported active ingredient "${ingredient.canonical}" not found in approved product brief.`,
        });
      }
    }

    // Percentage / concentration consistency check
    for (const match of folded.matchAll(PERCENTAGE_RE)) {
      const rawPct = match[0];
      const numericPct = Number.parseFloat(match[1]!.replace(',', '.'));
      const compactPct = rawPct.replace(/\s+/g, '');
      if (!allowedPctValues.has(numericPct) && !compactCorpus.includes(compactPct)) {
        issues.push({
          path,
          code: 'CONCENTRATION_MISMATCH',
          sourceField: 'ingredients',
          reason: `Unsupported percentage metric ${rawPct.trim()} not found in approved facts.`,
        });
      }
    }

    // Volume measurement consistency check (e.g. rejects 50 mL when only 30 mL is confirmed)
    for (const match of folded.matchAll(VOLUME_RE)) {
      const numericVal = Number.parseFloat(match[1]!.replace(',', '.'));
      const unit = match[2]!.toLowerCase().replace(/\s+/g, ' ').trim();
      const key = `${numericVal}${unit}`;
      if (!allowedVolumes.has(key) && !compactCorpus.includes(key.replace(/\s+/g, ''))) {
        issues.push({
          path,
          code: 'UNSUPPORTED_NUMERIC_CLAIM',
          sourceField: 'summary',
          reason: `Unsupported volume measurement "${match[0].trim()}" not found in confirmed product facts.`,
        });
      }
    }

    checkMatchesAgainstCorpus(
      path,
      folded,
      PROMOTION_OR_OFFER_RE,
      'UNSUPPORTED_PROMO_OR_PRICE',
      'promotion or offer',
      'claims',
    );

    const urls = folded.match(URL_OR_LINK_RE) ?? [];
    for (const rawUrl of urls) {
      const normalizedUrl = rawUrl.trim();
      if (!corpus.includes(normalizedUrl)) {
        issues.push({
          path,
          code: 'UNSUPPORTED_URL',
          reason: `Unsupported URL or external link "${normalizedUrl}" not found in approved facts.`,
        });
      }
    }

    const prices = folded.match(PRICE_RE) ?? [];
    for (const rawPrice of prices) {
      const normalizedPrice = rawPrice.replace(/\s+/g, '');
      if (!compactCorpus.includes(normalizedPrice)) {
        issues.push({
          path,
          code: 'UNSUPPORTED_PROMO_OR_PRICE',
          reason: `Unsupported price "${rawPrice.trim()}" not found in approved facts.`,
        });
      }
    }

    checkSoftBenefitAndAbsorptionClaims(path, folded, registry, issues);
    checkContradictoryNegations(path, folded, registry, issues);
    checkCompetingBrandMention(path, folded, registry, issues);
  };

  const seenHashtags = new Set<string>();
  for (const [index, tag] of fields.hashtags.entries()) {
    if (tag.length > 40 || !HASHTAG_RE.test(tag)) {
      issues.push({ path: `/fields/hashtags/${index}`, code: 'INVALID_HASHTAG', reason: 'Invalid hashtag format.' });
    }
    const lowerKey = tag.toLowerCase();
    if (seenHashtags.has(lowerKey)) {
      issues.push({ path: `/fields/hashtags/${index}`, code: 'DUPLICATE_HASHTAG', reason: 'Duplicate hashtag.' });
    }
    seenHashtags.add(lowerKey);
    checkTextGrounding(`/fields/hashtags/${index}`, expandHashtagForClaimCheck(tag));
  }
  if (fields.hashtags.length > 15) {
    issues.push({ path: '/fields/hashtags', code: 'TOO_MANY_HASHTAGS', reason: 'Too many hashtags.' });
  }

  const approvedFactIds = new Set(approvedFacts.map((fact) => fact.factId));
  const seenFactIds = new Set<string>();
  for (const [index, factId] of factIds.entries()) {
    if (!approvedFactIds.has(factId)) {
      issues.push({ path: `/factIds/${index}`, code: 'UNKNOWN_FACT_ID', reason: `Unapproved or unknown factId ${factId}.` });
    }
    if (seenFactIds.has(factId)) {
      issues.push({ path: `/factIds/${index}`, code: 'DUPLICATE_FACT_ID', reason: `Duplicate factId ${factId}.` });
    }
    seenFactIds.add(factId);
  }

  const textFields: readonly [string, string][] = [
    ['headline', fields.headline],
    ['caption', fields.caption],
    ['cta', fields.cta],
  ];

  for (const [name, text] of textFields) {
    checkTextGrounding(`/fields/${name}`, text);
  }

  // Product Brief grounding & quality checks for AI-generated marketing copy
  if (mode === 'MODEL') {
    const foldedHeadlineAndCaption = foldVietnameseText(`${fields.headline} ${fields.caption}`);
    const foldedProductName = registry.identity.foldedProductName;
    if (foldedProductName && !foldedHeadlineAndCaption.includes(foldedProductName)) {
      issues.push({
        path: '/fields/caption',
        code: 'PRODUCT_IDENTITY_MISSING',
        sourceField: 'name',
        reason: `Copy must include the full approved product name "${approvedProfile.name}".`,
      });
    }

    if (registry.benefits.length > 0) {
      const matchedBenefits = registry.benefits.filter((benefit) =>
        benefitIsRepresentedInText(benefit, foldedHeadlineAndCaption),
      );
      const minRequired = registry.benefits.length >= 3 ? 2 : 1;
      if (matchedBenefits.length < minRequired) {
        issues.push({
          path: '/fields/caption',
          code: 'UNAPPROVED_BENEFIT_COVERAGE',
          sourceField: 'benefits',
          reason: `Copy does not communicate enough approved product benefits (${matchedBenefits.length}/${minRequired} required from: ${registry.benefits.map((b) => b.rawValue).join(', ')}).`,
        });
      }
    }

    if (isExcessivelyVisualDescription(fields, registry.benefits.length > 0)) {
      issues.push({
        path: '/fields/caption',
        code: 'EXCESSIVE_VISUAL_DESCRIPTION',
        sourceField: 'benefits',
        reason:
          'Copy excessively describes packaging, geometry, lighting, or artistic composition instead of focusing on confirmed product benefits.',
      });
    }

    if (enforceWordCount) {
      const captionWordCount = countVietnameseWords(fields.caption);
      const minCaptionWords = rewriteIntent === 'SHORTER' ? 12 : 18;
      const maxCaptionWords = rewriteIntent === 'SHORTER' ? 75 : 115;
      if (captionWordCount < minCaptionWords || captionWordCount > maxCaptionWords) {
        issues.push({
          path: '/fields/caption',
          code: 'WORD_COUNT_OUT_OF_RANGE',
          reason: `Caption word count (${captionWordCount} words) is outside the grounded V1 concise range (${minCaptionWords}-${maxCaptionWords} words; target ~30-70 words).`,
        });
      }
    }
  }

  return issues.length === 0
    ? { ok: true, registry }
    : { ok: false, issues, registry };
}

export function assertMarketingCopyGrounded(input: CopyGroundingInput): void {
  const result = validateMarketingCopyGrounding(input);
  if (!result.ok) {
    throw new DesignDomainError(
      'DESIGN_FACT_NOT_PERMITTED',
      'Copy contains unsupported claims, ungrounded metrics or disallowed fact references.',
      false,
      { issues: result.issues },
    );
  }
}
