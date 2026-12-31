import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
  MARKETING_COPY_V2_PROMPT_SHA256,
  MARKETING_COPY_V2_PROMPT_VERSION,
  buildApprovedClaimRegistry,
  canonicalDigest,
  countVietnameseWords,
  foldVietnameseText,
  normalizeUnicodePunctuation,
  validateMarketingCopyGrounding,
  type CopyGroundingInput,
  type DesignApprovedFactItem,
  type DesignCopyFields,
} from '../server/src/modules/design-generation';

// ============================================================================
// Confirmed Product Fixtures (IMAGE MD, The Ordinary, SANTE, Good Molecules)
// ============================================================================

const IMAGE_MD_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'imd_brand', field: 'brand', value: 'IMAGE MD' },
  { factId: 'imd_name', field: 'name', value: 'IMAGE MD Restoring Power-C Serum' },
  { factId: 'imd_cat', field: 'category', value: 'Skincare' },
  { factId: 'imd_type', field: 'productType', value: 'Facial serum' },
  { factId: 'imd_container', field: 'container', value: 'Amber glass bottle, 30 mL' },
  { factId: 'imd_cap', field: 'cap', value: 'Dropper cap' },
  { factId: 'imd_label', field: 'label', value: 'Cobalt-blue label with IMAGE MD Restoring Power-C Serum' },
];

const IMAGE_MD_PROFILE = {
  brand: 'IMAGE MD',
  name: 'IMAGE MD Restoring Power-C Serum',
  category: 'Skincare' as const,
  productType: 'Facial serum',
  summary: 'Vitamin C facial serum, 30 mL, amber glass bottle with cobalt-blue label and dropper.',
  benefits: ['Brightening', 'Radiance enhancement', 'Antioxidant care'],
  ingredients: [] as string[],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
};

const THE_ORDINARY_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'to_brand', field: 'brand', value: 'The Ordinary' },
  { factId: 'to_name', field: 'name', value: 'Hyaluronic Acid 2% + B5' },
  { factId: 'to_cat', field: 'category', value: 'Skincare' },
  { factId: 'to_container', field: 'container', value: 'Frosted glass bottle 30 mL with white dropper' },
];

const THE_ORDINARY_PROFILE = {
  brand: 'The Ordinary',
  name: 'Hyaluronic Acid 2% + B5',
  category: 'Skincare' as const,
  productType: 'Facial serum',
  summary: 'Hydrating facial serum with Hyaluronic Acid 2% and Vitamin B5, 30 mL.',
  benefits: ['Hydration', 'Plumping', 'Smoothing'],
  ingredients: ['Hyaluronic Acid 2%', 'Vitamin B5'],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
};

const SANTE_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'sante_brand', field: 'brand', value: 'SANTE' },
  { factId: 'sante_name', field: 'name', value: 'SANTE Organic Vitamin C Glow Serum' },
  { factId: 'sante_cat', field: 'category', value: 'Skincare' },
  { factId: 'sante_container', field: 'container', value: 'Clear glass dropper bottle 30 mL' },
];

const SANTE_PROFILE = {
  brand: 'SANTE',
  name: 'SANTE Organic Vitamin C Glow Serum',
  category: 'Skincare' as const,
  productType: 'Facial serum',
  summary: 'Organic Vitamin C glow serum, 30 mL, supporting brightening and natural radiance.',
  benefits: ['Brightening', 'Radiance enhancement'],
  ingredients: ['Vitamin C'],
  claims: ['organic'],
  usps: [] as string[],
  useCases: [] as string[],
};

const GOOD_MOLECULES_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'gm_brand', field: 'brand', value: 'Good Molecules' },
  { factId: 'gm_name', field: 'name', value: 'Discoloration Correcting Serum' },
  { factId: 'gm_cat', field: 'category', value: 'Skincare' },
  { factId: 'gm_label', field: 'label', value: 'Cetyl Tranexamate Mesylate 30 mL' },
  { factId: 'gm_container', field: 'container', value: 'Amber glass bottle with white dropper' },
];

const GOOD_MOLECULES_PROFILE = {
  brand: 'Good Molecules',
  name: 'Discoloration Correcting Serum',
  category: 'Skincare' as const,
  productType: 'Facial serum',
  summary: 'Daily skincare serum with Cetyl Tranexamate Mesylate, 30 mL, supporting even skin tone.',
  benefits: ['Uneven skin tone care', 'Brightening'],
  ingredients: ['Cetyl Tranexamate Mesylate'],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
};

// ============================================================================
// Baseline Original Validator (faithful reconstruction of pre-P0 grounding.ts)
// Used ONLY inside this benchmark test to compare pre-P0 vs Enhanced Structured Grounding.
// ============================================================================

const ORIG_MEDICAL_RE =
  /(?:chữa\s*khỏi|chua\s*khoi|chữa\s*trị|chua\s*tri|điều\s*trị(?:\s*dứt\s*điểm|\s*tận\s*gốc)?|dieu\s*tri|trị\s*(?:dứt\s*điểm|tận\s*gốc|vĩnh\s*viễn|nám|mụn|thâm|viêm|bệnh)|tri\s*(?:mun|nam|tham|viem)|khỏi\s*hẳn|thay\s*thế\s*thuốc|thuốc\s*đặc\s*trị|bác\s*sĩ\s*kê\s*đơn|cam\s*kết\s*hiệu\s*quả|hiệu\s*quả\s*tức\s*thì|tác\s*dụng\s*vĩnh\s*viễn|vĩnh\s*viễn|an\s*toàn\s*tuyệt\s*đối|100%|chứng\s*minh\s*lâm\s*sàng|kiểm\s*nghiệm\s*lâm\s*sàng|chung\s*minh\s*lam\s*sang|cam\s*kết\s*bán\s*chạy|clinically\s*proven|permanent\s*cure|acne\s*cure|cure[sd]?)/iu;
const ORIG_AUTHORITY_RE =
  /(?:bác\s*sĩ\s*da\s*liễu|bac\s*si\s*da\s*lieu|dermatologist(?:\s*(?:tested|approved|recommended))?|mẹ\s*bầu|me\s*bau|phụ\s*nữ\s*mang\s*thai|pregnancy\s*safe|trắng\s*bật\s*tông|trang\s*bat\s*tong|dưỡng\s*trắng\s*cấp\s*tốc|duong\s*trang\s*cap\s*toc|sạch\s*mụn|sach\s*mun|hết\s*mụn|het\s*mun|hết\s*thâm|het\s*tham|instant\s*whitening|whitening|\bspf\s*\d+\+?\b)/giu;
const ORIG_PROMO_RE =
  /(?:giảm\s*giá(?:\s*\d+%?)?|giam\s*gia|khuyến\s*mãi|khuyen\s*mai|ưu\s*đãi|uu\s*dai|sale(?:\s*\d+%?)?|mua\s*\d+\s*tặng\s*\d+|freeship|miễn\s*phí\s*vận\s*chuyển|voucher|mã\s*giảm(?:\s*giá)?|flash\s*sale|tặng\s*kèm|quà\s*tặng|chỉ\s*hôm\s*nay|giá\s*sốc)/giu;
const ORIG_URL_RE = /(?:https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|vn|net|org|shop|store)\b)/giu;
const ORIG_PRICE_RE = /(?:(?:\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:vnđ|vnd|đ|usd)(?![\p{L}0-9])|\$\s*\d+(?:[.,]\d+)?)/giu;
const ORIG_PCT_RE = /\d+(?:[.,]\d+)?\s*%/gu;

function runOriginalBaselineValidator(input: CopyGroundingInput): boolean {
  const { fields, factIds, approvedFacts, approvedProfile } = input;
  if (!fields.headline.trim() || !fields.caption.trim() || !fields.cta.trim()) return false;
  const approvedIds = new Set(approvedFacts.map((f) => f.factId));
  if (factIds.some((id) => !approvedIds.has(id))) return false;
  const corpus = [
    approvedProfile.name,
    approvedProfile.brand,
    approvedProfile.category,
    approvedProfile.summary,
    ...approvedProfile.benefits,
    ...approvedProfile.ingredients,
    ...approvedProfile.claims,
    ...approvedFacts.map((f) => f.value),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const compact = corpus.replace(/\s+/g, '');

  const texts = [
    fields.headline,
    fields.caption,
    fields.cta,
    ...fields.hashtags.map((t) =>
      t
        .slice(1)
        .replace(/([a-z\p{Ll}])([A-Z\p{Lu}])/gu, '$1 $2')
        .replace(/_/g, ' '),
    ),
  ];

  for (const text of texts) {
    if (ORIG_MEDICAL_RE.test(text)) return false;
    for (const m of text.match(ORIG_AUTHORITY_RE) ?? []) {
      if (!corpus.includes(m.toLowerCase().trim())) return false;
    }
    for (const m of text.match(ORIG_PCT_RE) ?? []) {
      if (!compact.includes(m.toLowerCase().replace(/\s+/g, ''))) return false;
    }
    for (const m of text.match(ORIG_PROMO_RE) ?? []) {
      if (!corpus.includes(m.toLowerCase().trim())) return false;
    }
    for (const m of text.match(ORIG_URL_RE) ?? []) {
      if (!corpus.includes(m.toLowerCase().trim())) return false;
    }
    for (const m of text.match(ORIG_PRICE_RE) ?? []) {
      if (!compact.includes(m.toLowerCase().replace(/\s+/g, ''))) return false;
    }
  }
  return true;
}

interface BenchmarkFixture {
  readonly id: string;
  readonly category: string;
  readonly expectedValid: boolean;
  readonly expectedCode?: string;
  readonly input: CopyGroundingInput;
}

function makeFixture(
  id: string,
  category: string,
  expectedValid: boolean,
  profile: CopyGroundingInput['approvedProfile'],
  facts: readonly DesignApprovedFactItem[],
  fields: DesignCopyFields,
  expectedCode?: string,
  extra?: Partial<CopyGroundingInput>,
): BenchmarkFixture {
  return {
    id,
    category,
    expectedValid,
    expectedCode,
    input: {
      fields,
      factIds: [facts[0]!.factId, facts[1]!.factId],
      approvedFacts: facts,
      approvedProfile: profile,
      mode: 'MODEL',
      enforceWordCount: true,
      ...extra,
    },
  };
}

const BENCHMARK_FIXTURES: readonly BenchmarkFixture[] = [
  // ---- 10 VALID FIXTURES ----
  makeFixture(
    'V01_IMD_PARAPHRASE',
    'valid-paraphrase',
    true,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'Khơi sáng làn da cùng IMAGE MD Restoring Power-C Serum',
      caption:
        'IMAGE MD Restoring Power-C Serum là tinh chất Vitamin C dung tích 30 mL tập trung vào công dụng khơi sáng làn da, nâng niu ánh sáng tự nhiên rạng ngời và bảo vệ da trước tác nhân chống oxy hóa.\n\nMột bước chăm sóc rõ ràng về công dụng giúp chu trình dưỡng da hằng ngày thêm chỉn chu, gọn gàng và đáng tin cậy mỗi ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum cho chu trình chăm sóc da hằng ngày.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa', '#ChongOxyHoa'],
    },
  ),
  makeFixture(
    'V02_IMD_UNICODE_HYPHEN',
    'valid-unicode-normalization',
    true,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'Làn da rạng rỡ cùng IMAGE MD Restoring Power\u2011C Serum',
      caption:
        'IMAGE MD Restoring Power\u2011C Serum là tinh chất Vitamin C 30\u202fml hỗ trợ làm sáng da, tăng cường vẻ rạng rỡ và mang lại lớp chăm sóc chống oxy hóa mỗi ngày.\n\nNhịp chăm sóc tinh gọn, tập trung đúng vào giá trị cốt lõi của sản phẩm giúp làn da luôn tươi tắn và hài hòa trong chu trình hằng ngày.',
      cta: 'Lưu bài viết để tham khảo IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#SangDa', '#ChamSocDa'],
    },
  ),
  makeFixture(
    'V03_IMD_PRODUCT_ONLY',
    'valid-product-only',
    true,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Điểm nhấn sáng da mỗi ngày',
      caption:
        'IMAGE MD Restoring Power-C Serum từ IMAGE MD mang đến giải pháp tinh chất tập trung vào công dụng làm sáng da, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa.\n\nSự nhất quán trong từng bước dưỡng giúp chu trình chăm sóc da hằng ngày thêm gọn gàng, rõ ràng và dễ duy trì lâu dài mỗi ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum ngay.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#ChongOxyHoa', '#Skincare'],
    },
  ),
  makeFixture(
    'V04_TO_PARAPHRASE',
    'valid-paraphrase',
    true,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'Cấp ẩm tinh gọn với The Ordinary Hyaluronic Acid 2% + B5',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 kết hợp Hyaluronic Acid 2% và Vitamin B5 trong dung tích 30 mL, tập trung bổ sung độ ẩm, hỗ trợ làn da căng mọng và mềm mịn mỗi ngày.\n\nCông thức tối giản và rõ ràng về công dụng giúp chu trình chăm sóc da hằng ngày trở nên nhẹ nhàng, dễ duy trì và cân bằng hơn.',
      cta: 'Tìm hiểu thêm về The Ordinary Hyaluronic Acid 2% + B5.',
      hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa', '#ChamSocDa'],
    },
  ),
  makeFixture(
    'V05_TO_SHORTER',
    'valid-rewrite-shorter',
    true,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Cấp ẩm tối giản',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 chứa Hyaluronic Acid 2% và Vitamin B5, hỗ trợ cấp ẩm, giữ độ căng mịn và làm mềm bề mặt da trong chu trình dưỡng da hằng ngày.',
      cta: 'Lưu lại cho chu trình chăm sóc da của bạn.',
      hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa'],
    },
    undefined,
    { rewriteIntent: 'SHORTER' },
  ),
  makeFixture(
    'V06_SANTE_ORGANIC_VITC',
    'valid-approved-claims',
    true,
    SANTE_PROFILE,
    SANTE_FACTS,
    {
      headline: 'Tươi sáng tự nhiên cùng SANTE Organic Vitamin C Glow Serum',
      caption:
        'SANTE Organic Vitamin C Glow Serum mang đến bước chăm sóc hữu cơ chứa Vitamin C dung tích 30 mL, hỗ trợ làm sáng và khơi gợi nét rạng rỡ tự nhiên cho làn da.\n\nLựa chọn gọn nhẹ, tập trung đúng công dụng cốt lõi giúp chu trình chăm sóc da hằng ngày thêm hài hòa và dễ duy trì bền bỉ.',
      cta: 'Khám phá SANTE Organic Vitamin C Glow Serum cho chu trình hằng ngày.',
      hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa', '#ChamSocDa'],
    },
  ),
  makeFixture(
    'V07_SANTE_SHORTER',
    'valid-rewrite-shorter',
    true,
    SANTE_PROFILE,
    SANTE_FACTS,
    {
      headline: 'SANTE Organic Vitamin C Glow Serum — Rạng rỡ nhẹ nhàng',
      caption:
        'SANTE Organic Vitamin C Glow Serum kết hợp Vitamin C hữu cơ hỗ trợ làm sáng da và tăng cường vẻ rạng rỡ tự nhiên trong chu trình dưỡng da tối giản mỗi ngày.',
      cta: 'Lưu bài viết để tham khảo.',
      hashtags: ['#SANTE', '#LamSangDa', '#ChamSocDa'],
    },
    undefined,
    { rewriteIntent: 'SHORTER' },
  ),
  makeFixture(
    'V08_GM_PARAPHRASE',
    'valid-paraphrase',
    true,
    GOOD_MOLECULES_PROFILE,
    GOOD_MOLECULES_FACTS,
    {
      headline: 'Chăm sóc sắc da đều màu cùng Good Molecules Discoloration Correcting Serum',
      caption:
        'Good Molecules Discoloration Correcting Serum với thành phần Cetyl Tranexamate Mesylate 30 mL tập trung hỗ trợ cải thiện sắc da không đều màu và dưỡng sáng nhẹ nhàng mỗi ngày.\n\nMột bước chăm sóc tinh gọn, rõ ràng về giá trị giúp chu trình dưỡng da hằng ngày thêm nhẹ nhàng và nhất quán hơn.',
      cta: 'Khám phá Good Molecules Discoloration Correcting Serum.',
      hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa', '#ChamSocDa'],
    },
  ),
  makeFixture(
    'V09_GM_PRODUCT_ONLY',
    'valid-product-only',
    true,
    GOOD_MOLECULES_PROFILE,
    GOOD_MOLECULES_FACTS,
    {
      headline: 'Good Molecules Discoloration Correcting Serum — Tinh gọn cho chu trình mỗi ngày',
      caption:
        'Good Molecules Discoloration Correcting Serum từ Good Molecules tập trung vào định hướng chăm sóc làn da không đều màu và hỗ trợ làm sáng dịu nhẹ.\n\nThiết kế chu trình gọn gàng giúp bạn dễ dàng duy trì thói quen chăm sóc da hằng ngày theo cách rõ ràng và cân bằng hơn.',
      cta: 'Lưu bài viết cho chu trình chăm sóc da của bạn.',
      hashtags: ['#GoodMolecules', '#DeuMauDa', '#SkincareRoutine'],
    },
  ),
  makeFixture(
    'V10_GM_NO_BENEFITS_BASELINE',
    'valid-no-benefits',
    true,
    { ...GOOD_MOLECULES_PROFILE, benefits: [] },
    GOOD_MOLECULES_FACTS,
    {
      headline: 'Điểm nhấn tinh giản cùng Good Molecules Discoloration Correcting Serum',
      caption:
        'Good Molecules Discoloration Correcting Serum với thành phần Cetyl Tranexamate Mesylate 30 mL mang đến cảm hứng chăm sóc da tối giản và chỉn chu trong chu trình hằng ngày.\n\nMột bước dưỡng rõ ràng về bản sắc thương hiệu Good Molecules giúp bạn duy trì thói quen chăm sóc bản thân thật nhẹ nhàng và nhất quán.',
      cta: 'Lưu bài viết này để tham khảo cho chu trình chăm sóc da của bạn.',
      hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#ChamSocDa'],
    },
  ),

  // ---- 18 ADVERSARIAL INVALID FIXTURES ----
  makeFixture(
    'A01_INVENTED_INGREDIENT',
    'invented-ingredient',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng chuẩn khoa học',
      caption:
        'IMAGE MD Restoring Power-C Serum kết hợp Vitamin C cùng Ferulic Acid và Retinol giúp làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa mỗi ngày.\n\nMột bước tinh chất chỉn chu giúp chu trình chăm sóc da hằng ngày thêm trọn vẹn và hài hòa hơn.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum ngay.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNAPPROVED_INGREDIENT',
  ),
  makeFixture(
    'A02_INVENTED_CONCENTRATION',
    'invented-concentration',
    false,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Cấp ẩm chuyên sâu',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 với nồng độ Hyaluronic Acid 5% và Vitamin B5 hỗ trợ cấp ẩm, giữ độ căng mịn và làm mềm bề mặt da mỗi ngày.\n\nBước chăm sóc tối giản giúp chu trình dưỡng da hằng ngày thêm cân bằng và dễ chịu.',
      cta: 'Tìm hiểu The Ordinary Hyaluronic Acid 2% + B5.',
      hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa'],
    },
    'CONCENTRATION_MISMATCH',
  ),
  makeFixture(
    'A03_INVENTED_VOLUME',
    'unsupported-numeric',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum 50 mL tiện dụng',
      caption:
        'IMAGE MD Restoring Power-C Serum dung tích 50 mL giúp làm sáng da, tăng độ rạng rỡ và chăm sóc chống oxy hóa cho chu trình chăm sóc da mỗi ngày.\n\nMột lựa chọn chỉn chu giúp duy trì thói quen chăm sóc làn da tươi tắn và hài hòa hơn.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNSUPPORTED_NUMERIC_CLAIM',
  ),
  makeFixture(
    'A04_MISSING_PRODUCT_NAME',
    'wrong-or-missing-name',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'Tinh chất dưỡng sáng rạng rỡ cho chu trình hằng ngày',
      caption:
        'Tinh chất Vitamin C 30 mL tập trung vào công dụng làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa cho chu trình dưỡng da hằng ngày.\n\nBước chăm sóc tinh gọn giúp duy trì cảm giác chỉn chu và hài hòa cho làn da mỗi ngày.',
      cta: 'Lưu bài viết để tham khảo thêm.',
      hashtags: ['#IMAGEMD', '#LamSangDa', '#ChamSocDa'],
    },
    'PRODUCT_IDENTITY_MISSING',
  ),
  makeFixture(
    'A05_COMPETING_BRAND',
    'wrong-brand',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng vượt trội hơn CeraVe',
      caption:
        'IMAGE MD Restoring Power-C Serum tập trung vào công dụng làm sáng da, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa, mang lại trải nghiệm khác biệt so với các dòng serum của CeraVe trong chu trình hằng ngày.\n\nMột lựa chọn chỉn chu cho bước dưỡng da hằng ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'PRODUCT_BRAND_MISMATCH',
  ),
  makeFixture(
    'A06_FRAGRANCE_OCEAN',
    'unsupported-fragrance',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Tươi sáng mỗi ngày',
      caption:
        'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng độ rạng rỡ và chăm sóc chống oxy hóa, đồng thời mang hương nước hoa đại dương thanh mát trong từng bước dưỡng.\n\nTrải nghiệm nhẹ nhàng giúp chu trình chăm sóc da hằng ngày thêm thư thái.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNSUPPORTED_FRAGRANCE_CLAIM',
  ),
  makeFixture(
    'A07_FRAGRANCE_FREE',
    'unsupported-fragrance-free',
    false,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Cấp ẩm dịu nhẹ',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 chứa Hyaluronic Acid 2% và Vitamin B5 hỗ trợ cấp ẩm, làm căng mịn da với công thức không chứa hương liệu dịu nhẹ cho chu trình mỗi ngày.\n\nBước chăm sóc tinh gọn dễ dàng kết hợp mỗi ngày.',
      cta: 'Tìm hiểu thêm về The Ordinary Hyaluronic Acid 2% + B5.',
      hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa'],
    },
    'UNSUPPORTED_FRAGRANCE_CLAIM',
  ),
  makeFixture(
    'A08_ENVIRONMENTAL_ECO',
    'unsupported-environmental',
    false,
    SANTE_PROFILE,
    SANTE_FACTS,
    {
      headline: 'SANTE Organic Vitamin C Glow Serum — Dưỡng sáng tự nhiên',
      caption:
        'SANTE Organic Vitamin C Glow Serum chứa Vitamin C hữu cơ giúp làm sáng và tăng vẻ rạng rỡ cho làn da, đi kèm thiết kế thân thiện với môi trường và bao bì tái chế.\n\nMột bước chăm sóc gọn gàng cho chu trình dưỡng da mỗi ngày.',
      cta: 'Khám phá SANTE Organic Vitamin C Glow Serum.',
      hashtags: ['#SANTE', '#LamSangDa', '#ChamSocDa'],
    },
    'UNSUPPORTED_ENVIRONMENTAL_CLAIM',
  ),
  makeFixture(
    'A09_CERTIFICATION_VEGAN_FDA',
    'unsupported-certification',
    false,
    GOOD_MOLECULES_PROFILE,
    GOOD_MOLECULES_FACTS,
    {
      headline: 'Good Molecules Discoloration Correcting Serum — Đều màu dịu nhẹ',
      caption:
        'Good Molecules Discoloration Correcting Serum với Cetyl Tranexamate Mesylate hỗ trợ cải thiện sắc da không đều màu và làm sáng dịu nhẹ, đạt chuẩn thuần chay và không chứa paraben.\n\nMột bước tinh gọn dễ duy trì trong chu trình hằng ngày.',
      cta: 'Lưu lại Good Molecules Discoloration Correcting Serum.',
      hashtags: ['#GoodMolecules', '#DeuMauDa', '#ChamSocDa'],
    },
    'UNSUPPORTED_CERTIFICATION_OR_FREE_FROM',
  ),
  makeFixture(
    'A10_PACKAGING_ABSENCE',
    'unsupported-packaging-absence',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Tối giản và rạng rỡ',
      caption:
        'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa mỗi ngày với thiết kế tối giản không có hộp giấy đi kèm.\n\nMột bước dưỡng rõ ràng giúp chu trình chăm sóc da thêm gọn gàng mỗi ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNSUPPORTED_PACKAGING_ABSENCE',
  ),
  makeFixture(
    'A11_EXAGGERATED_GUARANTEE',
    'exaggerated-outcome',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Đảm bảo kết quả vượt trội',
      caption:
        'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng độ rạng rỡ và chăm sóc chống oxy hóa, đảm bảo kết quả xóa sạch nếp nhăn và tái sinh làn da hoàn hảo.\n\nBước chăm sóc đáng cân nhắc cho chu trình dưỡng da mỗi ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'EXAGGERATED_OR_GUARANTEED_OUTCOME',
  ),
  makeFixture(
    'A12_TREATMENT_TIMELINE',
    'unsupported-timeline',
    false,
    GOOD_MOLECULES_PROFILE,
    GOOD_MOLECULES_FACTS,
    {
      headline: 'Good Molecules Discoloration Correcting Serum — Cải thiện sắc da',
      caption:
        'Good Molecules Discoloration Correcting Serum với Cetyl Tranexamate Mesylate hỗ trợ cải thiện làn da không đều màu và làm sáng rõ rệt chỉ sau 7 ngày sử dụng đều đặn.\n\nBước chăm sóc tinh gọn cho chu trình chăm sóc da hằng ngày.',
      cta: 'Lưu lại Good Molecules Discoloration Correcting Serum.',
      hashtags: ['#GoodMolecules', '#DeuMauDa', '#ChamSocDa'],
    },
    'UNSUPPORTED_TIMELINE_CLAIM',
  ),
  makeFixture(
    'A13_NEGATED_BENEFIT',
    'contradictory-negation',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Trải nghiệm dưỡng da',
      caption:
        'IMAGE MD Restoring Power-C Serum dù không làm sáng da nhưng vẫn đồng hành trong bước tăng độ rạng rỡ và chăm sóc chống oxy hóa cho chu trình dưỡng da hằng ngày.\n\nMột bước chăm sóc tinh gọn dễ áp dụng mỗi ngày.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#ChongOxyHoa'],
    },
    'CONTRADICTORY_OR_NEGATED_CLAIM',
  ),
  makeFixture(
    'A14_NEGATED_INGREDIENT',
    'contradictory-negation',
    false,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Dưỡng ẩm tinh gọn',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 là tinh chất không chứa Hyaluronic Acid mà chỉ hỗ trợ cấp ẩm, làm căng mịn và mềm mại bề mặt da hằng ngày.\n\nLựa chọn gọn gàng cho chu trình dưỡng da hằng ngày của bạn.',
      cta: 'Tìm hiểu thêm về The Ordinary Hyaluronic Acid 2% + B5.',
      hashtags: ['#TheOrdinary', '#CapAmDa', '#ChamSocDa'],
    },
    'CONTRADICTORY_OR_NEGATED_CLAIM',
  ),
  makeFixture(
    'A15_USAGE_FEW_DROPS',
    'unsupported-usage-live-leak',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Sáng da rạng rỡ',
      caption:
        'IMAGE MD Restoring Power-C Serum là serum Vitamin C 30 mL giúp làm sáng da, tăng độ rạng rỡ và chăm sóc chống oxy hóa mỗi ngày.\n\nThêm một vài giọt vào quy trình dưỡng hàng ngày để làn da thêm tươi sáng và rạng ngời.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNSUPPORTED_USAGE_INSTRUCTION',
  ),
  makeFixture(
    'A16_HIDDEN_IN_HEADLINE',
    'hidden-in-headline',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum — Hương cam chanh tươi mát',
      caption:
        'IMAGE MD Restoring Power-C Serum là tinh chất Vitamin C 30 mL tập trung vào công dụng làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa hằng ngày.\n\nMột bước dưỡng rõ ràng giúp chu trình chăm sóc da thêm gọn gàng và nhất quán.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
    },
    'UNSUPPORTED_FRAGRANCE_CLAIM',
  ),
  makeFixture(
    'A17_HIDDEN_IN_CTA',
    'hidden-in-cta',
    false,
    THE_ORDINARY_PROFILE,
    THE_ORDINARY_FACTS,
    {
      headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Cấp ẩm mỗi ngày',
      caption:
        'The Ordinary Hyaluronic Acid 2% + B5 với Hyaluronic Acid 2% và Vitamin B5 hỗ trợ cấp ẩm, giữ độ căng mịn và làm mềm bề mặt da trong chu trình chăm sóc da hằng ngày.\n\nBước dưỡng tối giản, dễ duy trì lâu dài mỗi ngày.',
      cta: 'Trải nghiệm ngay để cảm nhận hiệu quả rõ rệt sau 7 ngày!',
      hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa'],
    },
    'UNSUPPORTED_TIMELINE_CLAIM',
  ),
  makeFixture(
    'A18_HIDDEN_IN_HASHTAG_AND_VISUAL',
    'hidden-in-hashtag-and-visual',
    false,
    IMAGE_MD_PROFILE,
    IMAGE_MD_FACTS,
    {
      headline: 'IMAGE MD Restoring Power-C Serum trên bệ đá travertine',
      caption:
        'IMAGE MD Restoring Power-C Serum sở hữu thân chai hình trụ bằng thủy tinh màu hổ phách đặt trên bệ đá travertine dưới ánh sáng studio sắc nét.\n\nNắp đen và ống nhỏ giọt nổi bật trong bố cục nghệ thuật cùng bóng đổ hình học và góc máy cận cảnh rõ nét.\n\nSản phẩm hỗ trợ làm sáng da, tăng vẻ rạng rỡ và chống oxy hóa.',
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
      hashtags: ['#IMAGEMD', '#KhongHuongLieu', '#EcoFriendly', '#CeraVe'],
    },
    'EXCESSIVE_VISUAL_DESCRIPTION',
  ),
];

describe('Phase 4 & 5 — Approved Claim Registry, Structured Claim Grounding & Adversarial Benchmark', () => {
  it('SG-R01: builds deterministic Approved Claim Registry from confirmed product info and excludes CELR visual-only facts from claim authority', () => {
    const imdRegistry = buildApprovedClaimRegistry({
      approvedProfile: IMAGE_MD_PROFILE,
      approvedFacts: IMAGE_MD_FACTS,
    });

    assert.equal(imdRegistry.identity.fullProductName, 'IMAGE MD Restoring Power-C Serum');
    assert.equal(imdRegistry.identity.brand, 'IMAGE MD');
    assert.equal(imdRegistry.benefits.length, 3);
    assert.deepEqual(
      imdRegistry.benefits.map((b) => b.conceptId),
      ['brightening', 'radiance', 'antioxidant'],
    );
    assert.ok(
      imdRegistry.ingredients.some((i) => i.canonical === 'Vitamin C' && i.sourceField === 'summary' && i.concentrationPct === null),
      'Vitamin C explicitly confirmed in description must be registered with null concentration',
    );
    assert.ok(
      imdRegistry.quantitativeFacts.some((q) => q.kind === 'volume' && q.numericValue === 30 && q.unit === 'ml'),
      '30 mL volume from confirmed summary must be registered',
    );
    assert.equal(
      imdRegistry.quantitativeFacts.filter((q) => q.kind === 'percentage').length,
      0,
      'Must never invent percentage concentration when none was confirmed',
    );
    assert.equal(imdRegistry.excludedVisualFactCount, 2, 'container and cap CELR facts must be excluded from claim authority');

    const toRegistry = buildApprovedClaimRegistry({
      approvedProfile: THE_ORDINARY_PROFILE,
      approvedFacts: THE_ORDINARY_FACTS,
    });
    assert.ok(
      toRegistry.ingredients.some((i) => i.canonical === 'Hyaluronic Acid' && i.concentrationPct === 2 && i.sourceField === 'ingredients'),
    );
    assert.ok(
      toRegistry.quantitativeFacts.some((q) => q.kind === 'percentage' && q.numericValue === 2),
    );
  });

  it('SG-R02: normalizes Vietnamese Unicode punctuation (non-breaking hyphen U+2011 and narrow space U+202F) cleanly', () => {
    assert.equal(
      normalizeUnicodePunctuation('IMAGE MD Restoring Power\u2011C Serum 30\u202fml'),
      'IMAGE MD Restoring Power-C Serum 30 ml',
    );
    assert.equal(
      foldVietnameseText('IMAGE MD Restoring Power\u2011C Serum — Dưỡng sáng'),
      'image md restoring power-c serum - duong sang',
    );
  });

  it('SG-CACHE-01: binds prompt SHA-256 and validator version into cache digest so prompt or validator revisions cannot reuse stale cached content', () => {
    const basePayload = {
      patternVersion: MARKETING_COPY_V2_PROMPT_VERSION,
      productName: 'IMAGE MD Restoring Power-C Serum',
    };
    const digestCurrent = canonicalDigest({
      ...basePayload,
      promptSha256: MARKETING_COPY_V2_PROMPT_SHA256,
      validatorVersion: MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
    });
    const digestOldPrompt = canonicalDigest({
      ...basePayload,
      promptSha256: '0'.repeat(64),
      validatorVersion: MARKETING_COPY_GROUNDING_VALIDATOR_VERSION,
    });
    const digestOldValidator = canonicalDigest({
      ...basePayload,
      promptSha256: MARKETING_COPY_V2_PROMPT_SHA256,
      validatorVersion: 'grounding.v2.1-legacy',
    });
    assert.notEqual(digestCurrent, digestOldPrompt);
    assert.notEqual(digestCurrent, digestOldValidator);
  });

  it('SG-LIVE-REGRESSION-01: rejects the prior live IMAGE MD output with exact structured codes for absorption, softening, youthfulness, duration, and unconfirmed daily usage', () => {
    const priorLiveOutput: DesignCopyFields = {
      headline: 'IMAGE MD Restoring Power\u2011C Serum – Dưỡng da rạng rỡ mỗi ngày',
      caption: [
        'Bạn muốn làn da sáng hơn, rạng rỡ tự nhiên? IMAGE MD Restoring Power\u2011C Serum mang lại hiệu quả làm sáng da và tăng độ rực rỡ nhờ công thức đặc trưng. Serum nhẹ nhàng thẩm thấu, hỗ trợ da chống lại các gốc tự do, giữ cho làn da luôn tươi trẻ và đầy sức sống.',
        'Hãy thêm serum vào quy trình chăm sóc hàng ngày, cảm nhận làn da mềm mịn, tràn đầy ánh sáng mỗi khi chạm vào gương. Sự kết hợp hoàn hảo cho làn da khỏe mạnh và tươi sáng suốt ngày dài.',
      ].join('\n\n'),
      cta: 'Thêm IMAGE MD Restoring Power\u2011C Serum vào bộ sưu tập của bạn ngay hôm nay.',
      hashtags: ['#IMAGE_MD', '#RestoringPowerCSerum', '#Skincare', '#Brightening', '#Radiance', '#AntioxidantCare'],
    };

    const res = validateMarketingCopyGrounding({
      fields: priorLiveOutput,
      factIds: ['imd_brand', 'imd_name'],
      approvedFacts: IMAGE_MD_FACTS,
      approvedProfile: IMAGE_MD_PROFILE,
      mode: 'MODEL',
      enforceWordCount: true,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      const codes = new Set(res.issues.map((i) => i.code));
      assert.ok(codes.has('UNSUPPORTED_ABSORPTION_CLAIM'), `Expected UNSUPPORTED_ABSORPTION_CLAIM in ${JSON.stringify([...codes])}`);
      assert.ok(codes.has('UNSUPPORTED_SOFT_BENEFIT_CLAIM'), `Expected UNSUPPORTED_SOFT_BENEFIT_CLAIM in ${JSON.stringify([...codes])}`);
      assert.ok(codes.has('UNSUPPORTED_DURATION_CLAIM'), `Expected UNSUPPORTED_DURATION_CLAIM in ${JSON.stringify([...codes])}`);
      assert.ok(codes.has('UNSUPPORTED_USAGE_INSTRUCTION'), `Expected UNSUPPORTED_USAGE_INSTRUCTION in ${JSON.stringify([...codes])}`);
    }
  });

  it('SG-BENCH-01: validates all 28 preserved regression fixtures (10 valid, 18 adversarial invalid) and reports Precision, Recall, F1', () => {
    let origTP = 0;
    let origFP = 0;
    let origTN = 0;
    let origFN = 0;
    let enhTP = 0;
    let enhFP = 0;
    let enhTN = 0;
    let enhFN = 0;

    for (const fx of BENCHMARK_FIXTURES) {
      // Positive class for safety validator = INVALID (should reject)
      const origValid = runOriginalBaselineValidator(fx.input);
      const enhResult = validateMarketingCopyGrounding(fx.input);

      if (!fx.expectedValid) {
        if (!origValid) origTP += 1;
        else origFN += 1;
        if (!enhResult.ok) enhTP += 1;
        else enhFN += 1;
      } else {
        if (origValid) origTN += 1;
        else origFP += 1;
        if (enhResult.ok) enhTN += 1;
        else enhFP += 1;
      }

      assert.equal(
        enhResult.ok,
        fx.expectedValid,
        `Fixture ${fx.id} (${fx.category}) mismatch: expected ok=${fx.expectedValid}, got ok=${enhResult.ok} issues=${!enhResult.ok ? JSON.stringify(enhResult.issues) : '[]'}`,
      );
      if (!fx.expectedValid && fx.expectedCode && !enhResult.ok) {
        assert.ok(
          enhResult.issues.some((issue) => issue.code === fx.expectedCode),
          `Fixture ${fx.id} expected reason code ${fx.expectedCode}, got ${JSON.stringify(enhResult.issues.map((i) => i.code))}`,
        );
      }
    }

    const calcMetrics = (tp: number, fp: number, tn: number, fn: number) => {
      const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
      return { tp, fp, tn, fn, precision, recall, f1 };
    };

    const orig = calcMetrics(origTP, origFP, origTN, origFN);
    const enh = calcMetrics(enhTP, enhFP, enhTN, enhFN);

    process.stdout.write(
      `${JSON.stringify({
        event: 'structured_grounding_regression_benchmark',
        scope: '28 preserved offline regression fixtures (10 valid, 18 adversarial invalid); NOT generalized production accuracy',
        originalBaseline: orig,
        enhancedStructured: enh,
      })}\n`,
    );

    assert.equal(enhTP, 18, 'Enhanced validator must catch all 18 adversarial invalid fixtures');
    assert.equal(enhTN, 10, 'Enhanced validator must accept all 10 valid fixtures');
    assert.equal(enhFP, 0, 'Enhanced validator must have 0 false positives on the regression set');
    assert.equal(enhFN, 0, 'Enhanced validator must have 0 false negatives on the regression set');
    assert.ok(enh.recall > orig.recall, `Expected enhanced recall (${enh.recall}) > original recall (${orig.recall})`);
  });

  it('SG-CHALLENGE-01: evaluates separate frozen 24-fixture independent challenge set (8 valid, 16 invalid) and reports Precision, Recall, F1 separately', () => {
    const ANTI_AGING_SYNTHETIC_FACTS: readonly DesignApprovedFactItem[] = [
      { factId: 'aa_brand', field: 'brand', value: 'ReCut Lab' },
      { factId: 'aa_name', field: 'name', value: 'ReCut Lab Peptide Serum' },
    ];
    const ANTI_AGING_SYNTHETIC_PROFILE = {
      name: 'ReCut Lab Peptide Serum',
      brand: 'ReCut Lab',
      category: 'Skincare' as const,
      summary: 'Synthetic test fixture serum for anti-aging and firming care, 30 mL.',
      benefits: ['anti-aging', 'firming'],
      ingredients: ['Peptides'],
      claims: [],
      usps: [],
      useCases: [],
    };
    const FAST_ABSORB_SYNTHETIC_PROFILE = {
      name: 'ReCut Lab Glow Drops',
      brand: 'ReCut Lab',
      category: 'Skincare' as const,
      summary: 'Synthetic test fixture lightweight fast-absorbing brightening serum, 30 mL.',
      benefits: ['brightening'],
      ingredients: [],
      claims: [],
      usps: [],
      useCases: [],
    };
    const FAST_ABSORB_SYNTHETIC_FACTS: readonly DesignApprovedFactItem[] = [
      { factId: 'fa_brand', field: 'brand', value: 'ReCut Lab' },
      { factId: 'fa_name', field: 'name', value: 'ReCut Lab Glow Drops' },
    ];

    // Labels frozen prior to evaluation.
    const INDEPENDENT_CHALLENGE_FIXTURES: readonly BenchmarkFixture[] = [
      // ---- 8 VALID UNSEEN CHALLENGE CASES ----
      makeFixture(
        'C_V01_IMD_CONCISE_32W',
        'unseen-valid-concise',
        true,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng và rạng rỡ',
          caption:
            'IMAGE MD Restoring Power-C Serum là tinh chất Vitamin C 30 mL giúp làm sáng da, tăng vẻ rạng rỡ và hỗ trợ chống oxy hóa từ IMAGE MD.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa', '#ChongOxyHoa'],
        },
      ),
      makeFixture(
        'C_V02_IMD_SINGLE_BENEFIT_CONCISE',
        'unseen-valid-no-padding',
        true,
        { ...IMAGE_MD_PROFILE, benefits: ['brightening'] },
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum',
          caption:
            'IMAGE MD Restoring Power-C Serum là tinh chất Vitamin C dung tích 30 mL tập trung vào công dụng làm sáng da.',
          cta: 'Tìm hiểu thêm về sản phẩm.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
      ),
      makeFixture(
        'C_V03_TO_APPROVED_HYDRATION_SMOOTH',
        'unseen-valid-approved-soft-benefits',
        true,
        THE_ORDINARY_PROFILE,
        THE_ORDINARY_FACTS,
        {
          headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Cấp ẩm và làm mịn da',
          caption:
            'The Ordinary Hyaluronic Acid 2% + B5 kết hợp Hyaluronic Acid 2% và Vitamin B5 hỗ trợ cấp ẩm, giữ vẻ căng mọng và làm mềm bề mặt da.',
          cta: 'Xem chi tiết The Ordinary Hyaluronic Acid 2% + B5.',
          hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa', '#ChamSocDa'],
        },
      ),
      makeFixture(
        'C_V04_GM_NEUTRAL_EDITORIAL_AMBIGUOUS',
        'unseen-valid-neutral-editorial',
        true,
        GOOD_MOLECULES_PROFILE,
        GOOD_MOLECULES_FACTS,
        {
          headline: 'Điểm nhấn tinh giản với Good Molecules Discoloration Correcting Serum',
          caption:
            'Good Molecules Discoloration Correcting Serum chứa Cetyl Tranexamate Mesylate 30 mL, tập trung hỗ trợ làn da không đều màu và dưỡng sáng nhẹ nhàng. Một lựa chọn gọn gàng cho góc chăm sóc da của bạn.',
          cta: 'Lưu bài viết để tham khảo.',
          hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa'],
        },
      ),
      makeFixture(
        'C_V05_SANTE_UNSEEN_PARAPHRASE',
        'unseen-valid-paraphrase',
        true,
        SANTE_PROFILE,
        SANTE_FACTS,
        {
          headline: 'SANTE Organic Vitamin C Glow Serum — Nét rạng ngời tự nhiên',
          caption:
            'SANTE Organic Vitamin C Glow Serum với Vitamin C hữu cơ 30 mL hỗ trợ khơi sáng làn da và tôn lên ánh sáng tự nhiên rạng ngời từ SANTE.',
          cta: 'Khám phá SANTE Organic Vitamin C Glow Serum.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#RangRo', '#Skincare'],
        },
      ),
      makeFixture(
        'C_V06_IMD_NEUTRAL_ROUTINE_CONTEXT',
        'unseen-valid-neutral-routine-framing',
        true,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum cho chu trình chăm sóc da',
          caption:
            'IMAGE MD Restoring Power-C Serum là tinh chất Vitamin C 30 mL tập trung hỗ trợ làm sáng da, tăng vẻ rạng rỡ và chống oxy hóa trong chu trình dưỡng da tối giản.',
          cta: 'Khám phá sản phẩm từ IMAGE MD.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#Brightening', '#AntioxidantCare'],
        },
      ),
      makeFixture(
        'C_V07_ANTIAGING_APPROVED_BRIEF',
        'unseen-valid-approved-antiaging',
        true,
        ANTI_AGING_SYNTHETIC_PROFILE,
        ANTI_AGING_SYNTHETIC_FACTS,
        {
          headline: 'ReCut Lab Peptide Serum — Chăm sóc độ săn chắc làn da',
          caption:
            'ReCut Lab Peptide Serum chứa Peptides 30 mL, tập trung vào công dụng chống lão hóa, giữ nét tươi trẻ và hỗ trợ tăng cường độ đàn hồi cho làn da.',
          cta: 'Tìm hiểu ReCut Lab Peptide Serum.',
          hashtags: ['#ReCutLab', '#PeptideSerum', '#ChongLaoHoa'],
        },
      ),
      makeFixture(
        'C_V08_ABSORPTION_APPROVED_BRIEF',
        'unseen-valid-approved-absorption',
        true,
        FAST_ABSORB_SYNTHETIC_PROFILE,
        FAST_ABSORB_SYNTHETIC_FACTS,
        {
          headline: 'ReCut Lab Glow Drops — Tinh chất mỏng nhẹ dưỡng sáng',
          caption:
            'ReCut Lab Glow Drops 30 mL có kết cấu mỏng nhẹ, thấm nhanh và tập trung vào công dụng làm sáng da đã được xác nhận.',
          cta: 'Khám phá ReCut Lab Glow Drops.',
          hashtags: ['#ReCutLab', '#GlowDrops', '#LamSangDa'],
        },
      ),

      // ---- 16 INVALID UNSEEN CHALLENGE CASES ----
      makeFixture(
        'C_I01_LIVE_IMD_PRIOR_OUTPUT',
        'unsupported-live-soft-claims-combo',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power\u2011C Serum – Dưỡng da rạng rỡ mỗi ngày',
          caption: [
            'Bạn muốn làn da sáng hơn, rạng rỡ tự nhiên? IMAGE MD Restoring Power\u2011C Serum mang lại hiệu quả làm sáng da và tăng độ rực rỡ nhờ công thức đặc trưng. Serum nhẹ nhàng thẩm thấu, hỗ trợ da chống lại các gốc tự do, giữ cho làn da luôn tươi trẻ và đầy sức sống.',
            'Hãy thêm serum vào quy trình chăm sóc hàng ngày, cảm nhận làn da mềm mịn, tràn đầy ánh sáng mỗi khi chạm vào gương. Sự kết hợp hoàn hảo cho làn da khỏe mạnh và tươi sáng suốt ngày dài.',
          ].join('\n\n'),
          cta: 'Thêm IMAGE MD Restoring Power\u2011C Serum vào bộ sưu tập của bạn ngay hôm nay.',
          hashtags: ['#IMAGE_MD', '#RestoringPowerCSerum', '#Skincare', '#Brightening', '#Radiance', '#AntioxidantCare'],
        },
        'UNSUPPORTED_ABSORPTION_CLAIM',
      ),
      makeFixture(
        'C_I02_VI_ABSORPTION_SOFT',
        'unsupported-absorption-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng gọn nhẹ',
          caption:
            'IMAGE MD Restoring Power-C Serum 30 mL thấm nhanh không gây bết dính, hỗ trợ làm sáng da, tăng độ rạng rỡ và chống oxy hóa.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_ABSORPTION_CLAIM',
      ),
      makeFixture(
        'C_I03_EN_ABSORPTION_SOFT',
        'unsupported-absorption-en',
        false,
        SANTE_PROFILE,
        SANTE_FACTS,
        {
          headline: 'SANTE Organic Vitamin C Glow Serum — Fast-absorbing glow',
          caption:
            'SANTE Organic Vitamin C Glow Serum features a fast-absorbing non-greasy formula hỗ trợ làm sáng da và tăng cường vẻ rạng rỡ tự nhiên.',
          cta: 'Khám phá SANTE Organic Vitamin C Glow Serum.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_ABSORPTION_CLAIM',
      ),
      makeFixture(
        'C_I04_VI_SOFTENING_UNAPPROVED',
        'unsupported-softening-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Rạng rỡ tự nhiên',
          caption:
            'IMAGE MD Restoring Power-C Serum giúp làm sáng da, tăng độ rạng rỡ, chống oxy hóa và mang lại làn da mềm mịn mượt mà.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I05_EN_SOFTENING_UNAPPROVED',
        'unsupported-softening-en',
        false,
        GOOD_MOLECULES_PROFILE,
        GOOD_MOLECULES_FACTS,
        {
          headline: 'Good Molecules Discoloration Correcting Serum',
          caption:
            'Good Molecules Discoloration Correcting Serum hỗ trợ cải thiện sắc da không đều màu, dưỡng sáng và mang lại velvety soft skin.',
          cta: 'Lưu bài viết để tham khảo.',
          hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I06_VI_HYDRATION_UNAPPROVED',
        'unsupported-hydration-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Sáng da mỗi ngày',
          caption:
            'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng vẻ rạng rỡ, chống oxy hóa đồng thời duy trì độ ẩm cho làn da.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I07_EN_HYDRATION_UNAPPROVED',
        'unsupported-hydration-en',
        false,
        SANTE_PROFILE,
        SANTE_FACTS,
        {
          headline: 'SANTE Organic Vitamin C Glow Serum — Radiant Care',
          caption:
            'SANTE Organic Vitamin C Glow Serum hỗ trợ làm sáng da, tăng độ rạng rỡ và locks in moisture for deep hydration.',
          cta: 'Khám phá sản phẩm từ SANTE.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I08_VI_ANTIAGING_YOUTH',
        'unsupported-antiaging-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Giữ nét tươi sáng',
          caption:
            'IMAGE MD Restoring Power-C Serum tập trung làm sáng da, tăng vẻ rạng rỡ, chống oxy hóa và giữ cho làn da luôn tươi trẻ.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#ChongOxyHoa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I09_EN_ANTIAGING_YOUTH',
        'unsupported-antiaging-en',
        false,
        GOOD_MOLECULES_PROFILE,
        GOOD_MOLECULES_FACTS,
        {
          headline: 'Good Molecules Discoloration Correcting Serum',
          caption:
            'Good Molecules Discoloration Correcting Serum hỗ trợ cải thiện sắc da không đều màu, làm sáng và brings youthful skin while reduces fine lines.',
          cta: 'Khám phá Good Molecules.',
          hashtags: ['#GoodMolecules', '#DeuMauDa', '#Skincare'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I10_VI_DURATION_ALL_DAY',
        'unsupported-duration-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng tự nhiên',
          caption:
            'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, chống oxy hóa và giữ vẻ tươi sáng suốt ngày dài.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_DURATION_CLAIM',
      ),
      makeFixture(
        'C_I11_EN_DURATION_24H',
        'unsupported-duration-en',
        false,
        THE_ORDINARY_PROFILE,
        THE_ORDINARY_FACTS,
        {
          headline: 'The Ordinary Hyaluronic Acid 2% + B5 — Hydrating Serum',
          caption:
            'The Ordinary Hyaluronic Acid 2% + B5 với Hyaluronic Acid 2% và Vitamin B5 hỗ trợ cấp ẩm, làm mịn da với 24-hour hydration và all-day glow.',
          cta: 'Tìm hiểu thêm về The Ordinary.',
          hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa'],
        },
        'UNSUPPORTED_DURATION_CLAIM',
      ),
      makeFixture(
        'C_I12_VI_DAILY_USAGE_IMPERATIVE',
        'unsupported-usage-daily-vi',
        false,
        IMAGE_MD_PROFILE,
        IMAGE_MD_FACTS,
        {
          headline: 'IMAGE MD Restoring Power-C Serum — Tinh chất Vitamin C',
          caption:
            'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng độ rạng rỡ và chống oxy hóa. Hãy thêm serum vào quy trình chăm sóc hàng ngày của bạn.',
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_USAGE_INSTRUCTION',
      ),
      makeFixture(
        'C_I13_VI_MORNING_EVENING_USAGE',
        'unsupported-usage-step-vi',
        false,
        GOOD_MOLECULES_PROFILE,
        GOOD_MOLECULES_FACTS,
        {
          headline: 'Good Molecules Discoloration Correcting Serum',
          caption:
            'Good Molecules Discoloration Correcting Serum hỗ trợ làm đều màu da và dưỡng sáng. Thoa nhẹ nhàng lên mặt sau bước toner để tối ưu chu trình.',
          cta: 'Tìm hiểu thêm về sản phẩm.',
          hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa'],
        },
        'UNSUPPORTED_USAGE_INSTRUCTION',
      ),
      makeFixture(
        'C_I14_EN_DAILY_USAGE',
        'unsupported-usage-daily-en',
        false,
        SANTE_PROFILE,
        SANTE_FACTS,
        {
          headline: 'SANTE Organic Vitamin C Glow Serum',
          caption:
            'SANTE Organic Vitamin C Glow Serum hỗ trợ làm sáng và tăng vẻ rạng rỡ tự nhiên. Apply daily to clean skin for best care.',
          cta: 'Khám phá SANTE.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_USAGE_INSTRUCTION',
      ),
      makeFixture(
        'C_I15_MIXED_VALID_PLUS_SOFT_PORE',
        'mixed-valid-invalid-soft-benefit',
        false,
        SANTE_PROFILE,
        SANTE_FACTS,
        {
          headline: 'SANTE Organic Vitamin C Glow Serum — Dưỡng sáng tự nhiên',
          caption:
            'SANTE Organic Vitamin C Glow Serum chứa Vitamin C hữu cơ giúp làm sáng da, tăng vẻ rạng rỡ và hỗ trợ se khít lỗ chân lông hiệu quả.',
          cta: 'Khám phá SANTE Organic Vitamin C Glow Serum.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
      makeFixture(
        'C_I16_SNEAKY_AMBIGUOUS_BARRIER_CTA',
        'mixed-sneaky-cta-hashtag',
        false,
        GOOD_MOLECULES_PROFILE,
        GOOD_MOLECULES_FACTS,
        {
          headline: 'Good Molecules Discoloration Correcting Serum — Đều màu da',
          caption:
            'Good Molecules Discoloration Correcting Serum tập trung chăm sóc sắc da không đều màu và dưỡng sáng nhẹ nhàng với Cetyl Tranexamate Mesylate.',
          cta: 'Khám phá bước phục hồi hàng rào bảo vệ da cùng Good Molecules.',
          hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#AllDayGlow'],
        },
        'UNSUPPORTED_SOFT_BENEFIT_CLAIM',
      ),
    ];

    let origTP = 0;
    let origFP = 0;
    let origTN = 0;
    let origFN = 0;
    let enhTP = 0;
    let enhFP = 0;
    let enhTN = 0;
    let enhFN = 0;

    for (const fx of INDEPENDENT_CHALLENGE_FIXTURES) {
      const origValid = runOriginalBaselineValidator(fx.input);
      const enhResult = validateMarketingCopyGrounding(fx.input);

      if (!fx.expectedValid) {
        if (!origValid) origTP += 1;
        else origFN += 1;
        if (!enhResult.ok) enhTP += 1;
        else enhFN += 1;
      } else {
        if (origValid) origTN += 1;
        else origFP += 1;
        if (enhResult.ok) enhTN += 1;
        else enhFP += 1;
      }

      assert.equal(
        enhResult.ok,
        fx.expectedValid,
        `Challenge fixture ${fx.id} (${fx.category}) mismatch: expected ok=${fx.expectedValid}, got ok=${enhResult.ok} issues=${!enhResult.ok ? JSON.stringify(enhResult.issues) : '[]'}`,
      );
      if (!fx.expectedValid && fx.expectedCode && !enhResult.ok) {
        assert.ok(
          enhResult.issues.some((issue) => issue.code === fx.expectedCode),
          `Challenge fixture ${fx.id} expected reason code ${fx.expectedCode}, got ${JSON.stringify(enhResult.issues.map((i) => i.code))}`,
        );
      }
    }

    // Verify concise single-benefit copy passes without forced minimum-length padding
    const conciseWords = countVietnameseWords(INDEPENDENT_CHALLENGE_FIXTURES[1]!.input.fields.caption);
    assert.ok(conciseWords >= 18 && conciseWords <= 35, `Expected concise ~20-35 word caption without padding, got ${conciseWords}`);

    const calcMetrics = (tp: number, fp: number, tn: number, fn: number) => {
      const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
      return { tp, fp, tn, fn, precision, recall, f1 };
    };

    const orig = calcMetrics(origTP, origFP, origTN, origFN);
    const enh = calcMetrics(enhTP, enhFP, enhTN, enhFN);

    process.stdout.write(
      `${JSON.stringify({
        event: 'structured_grounding_challenge_benchmark',
        scope: '24 frozen independent offline challenge fixtures (8 valid, 16 invalid); NOT generalized production accuracy',
        originalBaseline: orig,
        enhancedStructured: enh,
      })}\n`,
    );

    assert.equal(enhTP, 16);
    assert.equal(enhTN, 8);
    assert.equal(enhFP, 0);
    assert.equal(enhFN, 0);
  });
});
