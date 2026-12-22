import {
  DesignDomainError,
  type DesignApprovedFactItem,
  type DesignBaseProduct,
  type DesignCopyFields,
  type DesignFactField,
  type DesignProductFacts,
} from './model';

export interface CopyGroundingIssue {
  readonly path: string;
  readonly reason: string;
}

export interface CopyGroundingInput {
  readonly fields: DesignCopyFields;
  readonly factIds: readonly string[];
  readonly approvedFacts: readonly DesignApprovedFactItem[];
  readonly approvedProfile: Pick<
    DesignProductFacts,
    'name' | 'brand' | 'category' | 'summary' | 'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases' | 'targetAudience'
  >;
}

const MEDICAL_OR_ABSOLUTE_CLAIM_RE =
  /(?:chữa\s*khỏi|chua\s*khoi|chữa\s*trị|chua\s*tri|điều\s*trị(?:\s*dứt\s*điểm|\s*tận\s*gốc)?|dieu\s*tri|trị\s*(?:dứt\s*điểm|tận\s*gốc|vĩnh\s*viễn|nám|mụn|thâm|viêm|bệnh)|tri\s*(?:mun|nam|tham|viem)|khỏi\s*hẳn|thay\s*thế\s*thuốc|thuốc\s*đặc\s*trị|bác\s*sĩ\s*kê\s*đơn|cam\s*kết\s*hiệu\s*quả|hiệu\s*quả\s*tức\s*thì|tác\s*dụng\s*vĩnh\s*viễn|vĩnh\s*viễn|an\s*toàn\s*tuyệt\s*đối|100%|chứng\s*minh\s*lâm\s*sàng|kiểm\s*nghiệm\s*lâm\s*sàng|chung\s*minh\s*lam\s*sang|cam\s*kết\s*bán\s*chạy|clinically\s*proven|permanent\s*cure|acne\s*cure|cure[sd]?)/iu;

const UNAPPROVED_EFFICACY_OR_AUTHORITY_RE =
  /(?:bác\s*sĩ\s*da\s*liễu|bac\s*si\s*da\s*lieu|dermatologist(?:\s*(?:tested|approved|recommended))?|mẹ\s*bầu|me\s*bau|phụ\s*nữ\s*mang\s*thai|pregnancy\s*safe|trắng\s*bật\s*tông|trang\s*bat\s*tong|dưỡng\s*trắng\s*cấp\s*tốc|duong\s*trang\s*cap\s*toc|sạch\s*mụn|sach\s*mun|hết\s*mụn|het\s*mun|hết\s*thâm|het\s*tham|instant\s*whitening|whitening|\bspf\s*\d+\+?\b)/giu;

const PROMOTION_OR_OFFER_RE =
  /(?:giảm\s*giá(?:\s*\d+%?)?|giam\s*gia|khuyến\s*mãi|khuyen\s*mai|ưu\s*đãi|uu\s*dai|sale(?:\s*\d+%?)?|mua\s*\d+\s*tặng\s*\d+|freeship|miễn\s*phí\s*vận\s*chuyển|voucher|mã\s*giảm(?:\s*giá)?|flash\s*sale|tặng\s*kèm|quà\s*tặng|chỉ\s*hôm\s*nay|giá\s*sốc)/giu;

const URL_OR_LINK_RE =
  /(?:https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|vn|net|org|shop|store)\b)/giu;

const PRICE_RE =
  /(?:(?:\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:vnđ|vnd|đ|usd)(?![\p{L}0-9])|\$\s*\d+(?:[.,]\d+)?)/giu;

const PERCENTAGE_RE = /\d+(?:[.,]\d+)?\s*%/gu;
const HASHTAG_RE = /^#[\p{L}\p{M}0-9_]+$/u;

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function expandHashtagForClaimCheck(tag: string): string {
  const withoutHash = tag.startsWith('#') ? tag.slice(1) : tag;
  const splitCamel = withoutHash
    .replace(/([a-z\p{Ll}])([A-Z\p{Lu}])/gu, '$1 $2')
    .replace(/([a-zA-Z\p{L}])(\d)/gu, '$1 $2')
    .replace(/(\d)([a-zA-Z\p{L}])/gu, '$1 $2')
    .replace(/_/g, ' ');
  return normalizeText(splitCamel);
}

export function hasForbiddenMedicalOrAbsoluteClaim(text: string): boolean {
  return MEDICAL_OR_ABSOLUTE_CLAIM_RE.test(text);
}

export function buildGroundedCorpus(
  approvedFacts: readonly DesignApprovedFactItem[],
  profile: Pick<
    DesignProductFacts,
    'name' | 'brand' | 'category' | 'summary' | 'benefits' | 'ingredients' | 'claims' | 'usps' | 'useCases' | 'targetAudience'
  >,
): string {
  const parts: string[] = [
    profile.name,
    profile.brand,
    profile.category,
    profile.summary,
    ...profile.benefits,
    ...profile.ingredients,
    ...profile.claims,
    ...profile.usps,
    ...profile.useCases,
    profile.targetAudience ?? '',
    ...approvedFacts.map((fact) => fact.value),
  ];
  return normalizeText(parts.filter(Boolean).join(' '));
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
    const normalizedValue = normalizeText(value);
    const allowedSourceText = normalizeText(
      [...baseProduct.claims, ...baseProduct.benefits, baseProduct.description].join(' '),
    );
    return normalizedValue.length > 0 && allowedSourceText.includes(normalizedValue);
  }
  return true;
}

export function validateMarketingCopyGrounding(
  input: CopyGroundingInput,
): { readonly ok: true } | { readonly ok: false; readonly issues: readonly CopyGroundingIssue[] } {
  const issues: CopyGroundingIssue[] = [];
  const { fields, factIds, approvedFacts, approvedProfile } = input;

  if (!fields.headline.trim()) {
    issues.push({ path: '/fields/headline', reason: 'Headline must not be blank.' });
  }
  if (!fields.caption.trim()) {
    issues.push({ path: '/fields/caption', reason: 'Caption must not be blank.' });
  }
  if (!fields.cta.trim()) {
    issues.push({ path: '/fields/cta', reason: 'CTA must not be blank.' });
  }

  const corpus = buildGroundedCorpus(approvedFacts, approvedProfile);
  const compactCorpus = corpus.replace(/\s+/g, '');

  const checkTextGrounding = (path: string, text: string) => {
    if (hasForbiddenMedicalOrAbsoluteClaim(text)) {
      issues.push({
        path,
        reason: 'Unsupported medical, therapeutic or absolute guarantee claim.',
      });
    }

    const efficacyMatches = text.match(UNAPPROVED_EFFICACY_OR_AUTHORITY_RE) ?? [];
    for (const rawMatch of efficacyMatches) {
      const normalizedMatch = normalizeText(rawMatch);
      if (!corpus.includes(normalizedMatch)) {
        issues.push({
          path,
          reason: `Unsupported efficacy, safety or authority claim "${rawMatch.trim()}" not found in approved facts.`,
        });
      }
    }

    const percentages = text.match(PERCENTAGE_RE) ?? [];
    for (const rawPct of percentages) {
      const normalizedPct = normalizeText(rawPct).replace(/\s+/g, '');
      if (!compactCorpus.includes(normalizedPct)) {
        issues.push({
          path,
          reason: `Unsupported percentage metric ${rawPct.trim()} not found in approved facts.`,
        });
      }
    }

    const promos = text.match(PROMOTION_OR_OFFER_RE) ?? [];
    for (const rawPromo of promos) {
      const normalizedPromo = normalizeText(rawPromo);
      if (!corpus.includes(normalizedPromo)) {
        issues.push({
          path,
          reason: `Unsupported promotion or offer "${rawPromo.trim()}" not found in approved facts.`,
        });
      }
    }

    const urls = text.match(URL_OR_LINK_RE) ?? [];
    for (const rawUrl of urls) {
      const normalizedUrl = normalizeText(rawUrl);
      if (!corpus.includes(normalizedUrl)) {
        issues.push({
          path,
          reason: `Unsupported URL or external link "${rawUrl.trim()}" not found in approved facts.`,
        });
      }
    }

    const prices = text.match(PRICE_RE) ?? [];
    for (const rawPrice of prices) {
      const normalizedPrice = normalizeText(rawPrice).replace(/\s+/g, '');
      if (!compactCorpus.includes(normalizedPrice)) {
        issues.push({
          path,
          reason: `Unsupported price "${rawPrice.trim()}" not found in approved facts.`,
        });
      }
    }
  };

  const seenHashtags = new Set<string>();
  for (const [index, tag] of fields.hashtags.entries()) {
    if (tag.length > 40 || !HASHTAG_RE.test(tag)) {
      issues.push({ path: `/fields/hashtags/${index}`, reason: 'Invalid hashtag format.' });
    }
    const lowerKey = tag.toLowerCase();
    if (seenHashtags.has(lowerKey)) {
      issues.push({ path: `/fields/hashtags/${index}`, reason: 'Duplicate hashtag.' });
    }
    seenHashtags.add(lowerKey);
    checkTextGrounding(`/fields/hashtags/${index}`, expandHashtagForClaimCheck(tag));
  }
  if (fields.hashtags.length > 15) {
    issues.push({ path: '/fields/hashtags', reason: 'Too many hashtags.' });
  }

  const approvedFactIds = new Set(approvedFacts.map((fact) => fact.factId));
  const seenFactIds = new Set<string>();
  for (const [index, factId] of factIds.entries()) {
    if (!approvedFactIds.has(factId)) {
      issues.push({ path: `/factIds/${index}`, reason: `Unapproved or unknown factId ${factId}.` });
    }
    if (seenFactIds.has(factId)) {
      issues.push({ path: `/factIds/${index}`, reason: `Duplicate factId ${factId}.` });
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

  return issues.length === 0 ? { ok: true } : { ok: false, issues };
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
