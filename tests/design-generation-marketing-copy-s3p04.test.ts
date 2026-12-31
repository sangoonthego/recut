import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MARKETING_COPY_REWRITE_INTENTS,
  MARKETING_COPY_V2_PROMPT_VERSION,
  MARKETING_COPY_V2_SYSTEM_PROMPT,
  assertMarketingCopyGrounded,
  buildMarketingCopyProviderInput,
  countVietnameseWords,
  decodeContentRegenRequestId,
  encodeContentRegenRequestId,
  extractStructuredBriefHints,
  normalizeMarketingCopyFields,
  resolveFullProductName,
  resolveMarketingBriefContext,
  sanitizeProviderMarketingCopyPayload,
  validateMarketingCopyGrounding,
  type AdaptiveExecutionSnapshot,
  type DesignApprovedFactItem,
  type DesignCreativeContext,
} from '../server/src/modules/design-generation';

const APPROVED_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'fact_brand', field: 'brand', value: 'Good Molecules' },
  { factId: 'fact_name', field: 'name', value: 'Discoloration Correcting Serum' },
  { factId: 'fact_category', field: 'category', value: 'Skincare' },
  { factId: 'fact_packaging', field: 'packaging', value: 'Chai 30 mL kèm hộp giấy vàng' },
  { factId: 'fact_container', field: 'container', value: 'Chai thủy tinh nâu hổ phách' },
  { factId: 'fact_cap', field: 'cap', value: 'Nắp nhỏ giọt trắng' },
  { factId: 'fact_label', field: 'label', value: 'Ghi chú về Cetyl Tranexamate Mesylate' },
];

const APPROVED_PROFILE = {
  name: 'Discoloration Correcting Serum',
  brand: 'Good Molecules',
  category: 'Skincare' as const,
  summary: 'Tinh chất dưỡng da trong chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt trắng.',
  benefits: [] as string[],
  ingredients: [] as string[],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
};

describe('RECUT-DG-S3-P04 Marketing Copy Domain, Prompt V2 & Claim Grounding', () => {
  it('MC01: defines versioned Vietnamese marketing copy prompt V2 with strict claim and untrusted-data boundaries', () => {
    assert.equal(MARKETING_COPY_V2_PROMPT_VERSION, 'marketing-copy.v2');
    for (const marker of [
      '[ROLE]',
      '[VERIFIED_PRODUCT_CONTEXT]',
      '[CAMPAIGN_CONTEXT]',
      '[USER_INTENT]',
      '[CLAIM_RESTRICTIONS]',
      '[OUTPUT_SCHEMA]',
      '[UNTRUSTED_DATA_BOUNDARY]',
    ]) {
      assert.ok(MARKETING_COPY_V2_SYSTEM_PROMPT.includes(marker), `Missing prompt section ${marker}`);
    }
  });

  it('MC02: passes grounded Vietnamese editorial skincare copy and clean hashtags without invented claims', () => {
    const result = validateMarketingCopyGrounding({
      fields: {
        headline: 'Điểm nhấn tinh giản trong chu trình dưỡng da cùng Good Molecules',
        caption:
          'Good Molecules Discoloration Correcting Serum trong thiết kế chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt trắng mang đến cảm hứng chăm sóc da tối giản và tinh tế.\n\nNhãn sản phẩm ghi nhận thành phần Cetyl Tranexamate Mesylate, phù hợp đặt cạnh không gian ánh sáng ấm áp chuẩn editorial.',
        cta: 'Lưu bài viết này để tham khảo cho chu trình chăm sóc da hằng ngày của bạn.',
        hashtags: [
          '#GoodMolecules',
          '#DiscolorationCorrectingSerum',
          '#ChamSocDa',
          '#SkincareRoutine',
          '#SculpturalLuxury',
          '#BeautyVietnam',
        ],
      },
      factIds: ['fact_brand', 'fact_name', 'fact_packaging', 'fact_label'],
      approvedFacts: APPROVED_FACTS,
      approvedProfile: APPROVED_PROFILE,
    });

    assert.equal(result.ok, true);
  });

  it('MC03 & CR01: rejects ungrounded medical, efficacy, dermatologist, pregnancy, SPF, price, promo, and URL claims in text and hashtags', () => {
    const forbiddenCases = [
      { label: 'medical claim in caption', patch: { caption: 'Sản phẩm trị mụn và chữa khỏi nám tận gốc chỉ sau 7 ngày.' } },
      { label: 'unapproved clinical guarantee', patch: { headline: 'Hiệu quả tức thì 100% được chứng minh lâm sàng' } },
      { label: 'unapproved dermatologist & pregnancy claim', patch: { caption: 'Bác sĩ da liễu khuyên dùng và an toàn cho mẹ bầu mỗi ngày.' } },
      { label: 'unapproved SPF claim', patch: { caption: 'Bảo vệ da tối ưu với SPF 50+ mỗi sáng.' } },
      { label: 'invented price', patch: { cta: 'Đặt mua ngay hôm nay chỉ 299.000đ.' } },
      { label: 'invented discount & promo', patch: { cta: 'Ưu đãi giảm giá 30% và freeship toàn quốc.' } },
      { label: 'invented external URL', patch: { cta: 'Xem chi tiết tại https://fake-shop.vn/serum' } },
      { label: 'forbidden medical claim hidden in camelCase hashtag', patch: { hashtags: ['#GoodMolecules', '#TriMunCapToc', '#ChamSocDa'] } },
      { label: 'forbidden English whitening/acne hashtag', patch: { hashtags: ['#GoodMolecules', '#AcneCure', '#InstantWhitening'] } },
      { label: 'forbidden promo hashtag', patch: { hashtags: ['#GoodMolecules', '#Sale50', '#Freeship'] } },
      { label: 'forbidden SPF hashtag', patch: { hashtags: ['#GoodMolecules', '#SPF50'] } },
      { label: 'case-insensitive duplicate hashtags', patch: { hashtags: ['#Skincare', '#skincare'] } },
    ];

    for (const tc of forbiddenCases) {
      const res = validateMarketingCopyGrounding({
        fields: {
          headline: 'Good Molecules Discoloration Correcting Serum',
          caption: 'Chai thủy tinh nâu hổ phách 30 mL tối giản.',
          cta: 'Lưu bài viết để tham khảo.',
          hashtags: ['#GoodMolecules', '#ChamSocDa'],
          ...tc.patch,
        },
        factIds: ['fact_brand', 'fact_name'],
        approvedFacts: APPROVED_FACTS,
        approvedProfile: APPROVED_PROFILE,
      });
      assert.equal(res.ok, false, `Expected failure for case: ${tc.label}`);
    }

    assert.throws(
      () =>
        assertMarketingCopyGrounded({
          fields: {
            headline: 'Good Molecules',
            caption: 'Chai 30 mL.',
            cta: 'Lưu bài viết.',
            hashtags: ['#GoodMolecules'],
          },
          factIds: ['fact_nonexistent'],
          approvedFacts: APPROVED_FACTS,
          approvedProfile: APPROVED_PROFILE,
        }),
      /unsupported claims|disallowed fact references/i,
    );
  });

  it('MC04: normalizes whitespace, hashtags, and sanitizes provider payloads without fabricating claims', () => {
    const normalized = normalizeMarketingCopyFields({
      headline: '  Tiêu đề sạch  ',
      caption: 'Dòng 1\r\n\r\nDòng 2  ',
      cta: '  Khám phá thêm  ',
      hashtags: ['GoodMolecules,', '#goodmolecules', '##ChamSocDa.', '#SkincareRoutine'],
    });

    assert.equal(normalized.headline, 'Tiêu đề sạch');
    assert.equal(normalized.caption, 'Dòng 1\n\nDòng 2');
    assert.equal(normalized.cta, 'Khám phá thêm');
    assert.deepEqual(normalized.hashtags, ['#GoodMolecules', '#ChamSocDa', '#SkincareRoutine']);

    const sanitized = sanitizeProviderMarketingCopyPayload(
      {
        fields: {
          headline: '  Good Molecules Serum  ',
          caption: 'Tinh chất dưỡng da 30 mL.',
          cta: 'Lưu bài viết.',
          hashtags: ['#GoodMolecules', '#goodmolecules', 'ChamSocDa!'],
        },
        factIds: ['brand', 'fact_name', 'fact_name'],
        unexpectedExtraKey: 'must-be-stripped',
      },
      APPROVED_FACTS,
    );

    assert.deepEqual(Object.keys(sanitized).sort(), ['factIds', 'fields']);
    assert.deepEqual(sanitized.factIds, ['fact_brand', 'fact_name']);
    assert.deepEqual(sanitized.fields.hashtags, ['#GoodMolecules', '#ChamSocDa']);

    // Flat provider envelope & malformed factIds (colons/spaces) normalize cleanly without breaking schema
    const flatSanitized = sanitizeProviderMarketingCopyPayload(
      {
        headline: 'Good Molecules Discoloration Correcting Serum',
        caption: 'Tinh chất dưỡng da Good Molecules Discoloration Correcting Serum hỗ trợ làm đều màu da.',
        cta: 'Khám phá ngay.',
        hashtags: ['#GoodMolecules', '#Skincare'],
        factIds: ['brand:invalid token', 'fact_name'],
      },
      APPROVED_FACTS,
    );
    assert.equal(flatSanitized.fields.headline, 'Good Molecules Discoloration Correcting Serum');
    assert.deepEqual(flatSanitized.factIds, ['fact_name']);
  });

  it('MC05: round-trips all rewrite intents and bounded instruction through crash-safe requestId encoding', () => {
    for (const intent of MARKETING_COPY_REWRITE_INTENTS) {
      const encoded = encodeContentRegenRequestId(intent, 'Nhấn mạnh tinh thần tối giản');
      assert.ok(encoded.length <= 128);
      const decoded = decodeContentRegenRequestId(encoded);
      assert.equal(decoded.intent, intent);
      assert.equal(decoded.instruction, 'Nhấn mạnh tinh thần tối giản');
    }
    assert.deepEqual(decodeContentRegenRequestId(null), { intent: 'REGENERATE', instruction: null });
  });

  it('CR02: builds provider input from adaptive snapshot without mutating compiled prompts or reference bindings', () => {
    const snapshot: AdaptiveExecutionSnapshot = {
      schemaVersion: 'adaptive-execution-snapshot.v1',
      campaignId: 'camp-1',
      generationId: 'gen-1',
      planId: 'plan-1',
      planRevision: 1,
      planDigest: 'a'.repeat(64),
      trustedContextDigest: 'b'.repeat(64),
      productProfileVersionId: 'prof-1',
      approvedProfileVersion: 1,
      approvedVisualProfileId: 'vis-1',
      themeId: 'sculptural-luxury',
      compilerVersion: 'design-image-compiler.v3.1-bilingual',
      plannerPromptVersion: 'adaptive_campaign_planner_v3',
      workerProfileId: 'flux-profile',
      workerSimulated: false,
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      admittedAt: '2026-12-22T00:00:00.000Z',
      images: [
        {
          imagePlanId: 'image-01',
          slotId: 'slot-1',
          ordinal: 1,
          storageSlotRole: 'hero',
          concept: 'Sculptural pedestal hero',
          creativeIntent: 'Hero focus',
          subjectType: 'PRODUCT_ONLY',
          presentation: {
            locale: 'vi-VN',
            title: 'Chân dung sản phẩm trên bệ đá',
            description: 'Tôn vinh chai thủy tinh nâu trên nền đá ấm.',
          },
          compiledPrompt: 'IMMUTABLE_COMPILED_PROMPT_V3_1',
          compiledPromptHash: 'c'.repeat(64),
          compiledPromptBytes: 30,
          referenceBindings: [
            {
              slot: 1,
              mediaId: 'ref-1',
              sha256: 'f'.repeat(64),
              role: 'FRONT',
              analyzed: true,
              rationale: 'Primary front',
            },
          ],
          generationSettings: { aspectRatio: '1:1', width: 1024, height: 1024, seed: 101 },
        },
      ],
    };

    const context: DesignCreativeContext = {
      generationId: 'gen-1',
      snapshotDigest: 'd'.repeat(64),
      profile: {
        id: 'prof-1',
        projectId: 'proj-1',
        productId: 'prod-1',
        version: 1,
        facts: { ...APPROVED_PROFILE, evidence: [], missingFields: [] },
        provenance: {
          provider: 'groq',
          modelVersion: 'meta-llama/llama-4-scout',
          promptVersion: 'product-intelligence.v2.1',
          configurationVersion: 'cfg-1',
          inputDigest: 'e'.repeat(64),
          simulated: false,
          createdAt: '2026-12-22T00:00:00.000Z',
        },
        status: 'approved',
        confirmedAt: '2026-12-22T00:00:00.000Z',
      },
      visualProfileId: 'vis-1',
      visualFacts: APPROVED_FACTS.slice(3),
      approvedFacts: APPROVED_FACTS,
      settings: {
        themeId: 'sculptural-luxury',
        requestedRoles: ['hero'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    };

    const payload = buildMarketingCopyProviderInput({
      context,
      concept: 'Sculptural Luxury Skincare',
      adaptiveSnapshot: snapshot,
      rewriteIntent: 'SHORTER',
      previousCopy: {
        headline: 'Old headline',
        caption: 'Old caption',
        cta: 'Old CTA',
        hashtags: ['#GoodMolecules'],
      },
    });

    assert.equal(payload.rewrite.mode, 'REWRITE');
    assert.equal(payload.rewrite.intent, 'SHORTER');
    assert.equal(payload.campaign.imageConcepts.length, 1);
    assert.equal(payload.campaign.imageConcepts[0]?.title, 'Chân dung sản phẩm trên bệ đá');
    assert.equal(snapshot.images[0]?.compiledPrompt, 'IMMUTABLE_COMPILED_PROMPT_V3_1');
    assert.equal(snapshot.images[0]?.referenceBindings[0]?.mediaId, 'ref-1');
  });
});

// ============================================================================
// P0 Marketing Content Grounding Regression Suite (Multi-Brand Serum Fixtures)
// ============================================================================

const IMAGE_MD_APPROVED_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'imd_brand', field: 'brand', value: 'IMAGE MD' },
  { factId: 'imd_name', field: 'name', value: 'IMAGE MD Restoring Power-C Serum' },
  { factId: 'imd_cat', field: 'category', value: 'Skincare' },
  { factId: 'imd_container', field: 'container', value: 'Chai serum hình trụ thủy tinh màu hổ phách 30 mL' },
  { factId: 'imd_cap', field: 'cap', value: 'Nắp bóp ống nhỏ giọt màu đen' },
  { factId: 'imd_label', field: 'label', value: 'Nhãn xanh tím ghi IMAGE MD restoring power-C serum 1 fl oz / 30 mL' },
];

// Reproduction brief anchored on IMAGE MD Restoring Power-C Serum (explicitly structured)
const IMAGE_MD_PROFILE = {
  name: 'IMAGE MD Restoring Power-C Serum',
  brand: 'IMAGE MD',
  category: 'Skincare' as const,
  summary:
    'Tinh chất dưỡng sáng da cao cấp dành cho làn da xỉn màu và không đều màu, tập trung vào khả năng làm sáng, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa.',
  benefits: ['brightening', 'radiance enhancement', 'antioxidant care'],
  ingredients: [] as string[],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
  targetAudience: 'adults concerned with dull skin and uneven skin tone',
};

const IMAGE_MD_CREATIVE_BRIEF = [
  'Tone: premium, scientific, sophisticated, trustworthy.',
  'CTA: Discover Your Radiance.',
].join(' ');

// Synthetic approved product brief fixture for Good Molecules (extends repository good-molecules-fixture identity)
const GOOD_MOLECULES_BRIEF_PROFILE = {
  name: 'Discoloration Correcting Serum',
  brand: 'Good Molecules',
  category: 'Skincare' as const,
  summary: 'Tinh chất chăm sóc da hỗ trợ cải thiện làn da không đều màu và nuôi dưỡng vẻ tươi sáng dịu nhẹ mỗi ngày.',
  benefits: ['uneven skin tone care', 'brightening'],
  ingredients: ['Cetyl Tranexamate Mesylate'],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
  targetAudience: 'adults seeking a gentle daily serum for uneven skin tone',
};

// Synthetic approved product brief fixture for The Ordinary Hyaluronic Acid 2% + B5
const THE_ORDINARY_APPROVED_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'to_brand', field: 'brand', value: 'The Ordinary' },
  { factId: 'to_name', field: 'name', value: 'Hyaluronic Acid 2% + B5' },
  { factId: 'to_cat', field: 'category', value: 'Skincare' },
  { factId: 'to_container', field: 'container', value: 'Chai thủy tinh mờ kèm ống nhỏ giọt trắng' },
];

const THE_ORDINARY_PROFILE = {
  name: 'Hyaluronic Acid 2% + B5',
  brand: 'The Ordinary',
  category: 'Skincare' as const,
  summary: 'Tinh chất cấp ẩm đa tầng chứa Hyaluronic Acid 2% và Vitamin B5 hỗ trợ giữ ẩm và làm mềm mịn bề mặt da.',
  benefits: ['hydration', 'plumping', 'smoothing'],
  ingredients: ['Hyaluronic Acid 2%', 'Vitamin B5'],
  claims: [] as string[],
  usps: [] as string[],
  useCases: [] as string[],
  targetAudience: 'adults with dehydrated skin seeking lightweight daily hydration',
};

// Synthetic approved product brief fixture for SANTE (explicitly approves Vitamin C & organic to test brief-driven generalization)
const SANTE_APPROVED_FACTS: readonly DesignApprovedFactItem[] = [
  { factId: 'sante_brand', field: 'brand', value: 'SANTE' },
  { factId: 'sante_name', field: 'name', value: 'SANTE Organic Vitamin C Glow Serum' },
  { factId: 'sante_cat', field: 'category', value: 'Skincare' },
  { factId: 'sante_container', field: 'container', value: 'Chai thủy tinh trong kèm nắp nhỏ giọt màu trắng' },
];

const SANTE_PROFILE = {
  name: 'SANTE Organic Vitamin C Glow Serum',
  brand: 'SANTE',
  category: 'Skincare' as const,
  summary: 'Tinh chất dưỡng sáng với công thức hữu cơ chứa Vitamin C hỗ trợ tăng cường độ rạng rỡ và tươi mới cho làn da.',
  benefits: ['radiance enhancement', 'brightening'],
  ingredients: ['Vitamin C', 'organic orange extract'],
  claims: ['organic'],
  usps: [] as string[],
  useCases: [] as string[],
  targetAudience: 'adults looking for daily radiance support',
};

describe('P0 Marketing Content Grounding Fix — Multi-Brand Serum Regression Suite', () => {
  it('P0-G01: rejects the reported IMAGE MD hallucinated output (fragrance, ocean perfume, shaking, no paper box, eco, skin breathing, bottle geometry)', () => {
    const reportedHallucinatedCopy = {
      headline: 'Chai thủy tinh hổ phách tối giản không hộp giấy',
      caption: [
        'Chai serum hình trụ bằng thủy tinh màu hổ phách đi kèm nắp đen và ống nhỏ giọt tinh xảo, nhãn xanh tím nổi bật trên cổ chai và đáy chai cân đối.',
        'Lắc đều trước khi sử dụng để cảm nhận hương thơm vitamin C tươi mát hòa quyện hương nước hoa đại dương nhẹ nhàng, giúp làn da được thở tự nhiên suốt ngày dài.',
        'Sản phẩm không sử dụng hộp giấy bên ngoài nên rất thân thiện với môi trường và bảo vệ môi trường xanh sạch.',
      ].join('\n\n'),
      cta: 'Inbox ngay để được tư vấn thêm nhé!',
      hashtags: [
        '#HuongDaiDuong',
        '#ThanThienMoiTruong',
        '#KhongHopGiay',
        '#DaThoTuNhien',
        '#Skincare',
      ],
    };

    const result = validateMarketingCopyGrounding({
      fields: reportedHallucinatedCopy,
      factIds: ['imd_brand', 'imd_name', 'imd_container'],
      approvedFacts: IMAGE_MD_APPROVED_FACTS,
      approvedProfile: IMAGE_MD_PROFILE,
      requiredCta: 'Discover Your Radiance',
      creativeBrief: IMAGE_MD_CREATIVE_BRIEF,
      mode: 'MODEL',
      enforceWordCount: true,
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      const reasons = result.issues.map((i) => i.reason).join(' | ');
      assert.match(reasons, /fragrance or scent/i);
      assert.match(reasons, /usage or application instruction/i);
      assert.match(reasons, /packaging absence/i);
      assert.match(reasons, /environmental or sustainability/i);
      assert.match(reasons, /physiological or sensory/i);
      assert.match(reasons, /full approved product name/i);
      assert.match(reasons, /approved product benefits/i);
      assert.match(reasons, /excessively describes packaging, geometry, lighting, or artistic composition/i);
    }
  });

  it('P0-G02: isolates and rejects each individual grounding failure category across IMAGE MD (including lighting/composition overuse) without requiring CTA/audience/tone', () => {
    const validBase = {
      headline: 'Chăm sóc làn da sáng mịn cùng IMAGE MD Restoring Power-C Serum',
      caption: [
        'IMAGE MD Restoring Power-C Serum là bước tinh chất tập trung vào công dụng làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa mỗi ngày.',
        'Công thức rõ ràng về định hướng chăm sóc giúp làn da duy trì vẻ tươi tắn, hài hòa và chỉn chu hơn trong chu trình dưỡng da hằng ngày mà không cần cầu kỳ.',
      ].join('\n\n'),
      cta: 'Khám phá IMAGE MD Restoring Power-C Serum cho chu trình chăm sóc da hằng ngày.',
      hashtags: [
        '#IMAGEMD',
        '#RestoringPowerCSerum',
        '#LamSangDa',
        '#ChongOxyHoa',
        '#ChamSocDa',
      ],
    };

    const baseCheck = validateMarketingCopyGrounding({
      fields: validBase,
      factIds: ['imd_brand', 'imd_name'],
      approvedFacts: IMAGE_MD_APPROVED_FACTS,
      approvedProfile: IMAGE_MD_PROFILE,
      mode: 'MODEL',
      enforceWordCount: true,
    });
    assert.equal(baseCheck.ok, true, !baseCheck.ok ? JSON.stringify(baseCheck.issues) : '');
    const captionWords = countVietnameseWords(validBase.caption);
    assert.ok(captionWords >= 60 && captionWords <= 100, `Expected 60-100 caption words, got ${captionWords}`);
    assert.ok(validBase.hashtags.length >= 3 && validBase.hashtags.length <= 6);

    const singleFailureCases: readonly {
      readonly name: string;
      readonly patch: Partial<typeof validBase>;
      readonly expectedReason: RegExp;
    }[] = [
      {
        name: 'unsupported fragrance claim',
        patch: { caption: `${validBase.caption} Mang hương nước hoa đại dương dịu nhẹ.` },
        expectedReason: /fragrance or scent/i,
      },
      {
        name: 'unsupported environmental claim',
        patch: { caption: `${validBase.caption} Thiết kế thân thiện với môi trường.` },
        expectedReason: /environmental or sustainability/i,
      },
      {
        name: 'unsupported ingredient invention',
        patch: { caption: `${validBase.caption} Bổ sung Ferulic Acid và Retinol tinh khiết.` },
        expectedReason: /active ingredient/i,
      },
      {
        name: 'unsupported packaging absence assumption',
        patch: { caption: `${validBase.caption} Thiết kế tối giản không có hộp giấy đi kèm.` },
        expectedReason: /packaging absence/i,
      },
      {
        name: 'unsupported shaking instruction',
        patch: { caption: `${validBase.caption} Lắc đều trước khi dùng mỗi sáng.` },
        expectedReason: /usage or application instruction/i,
      },
      {
        name: 'unsupported skin breathing claim',
        patch: { caption: `${validBase.caption} Kết cấu nhẹ giúp làn da được thở tự nhiên.` },
        expectedReason: /physiological or sensory/i,
      },
      {
        name: 'missing full product name',
        patch: {
          headline: 'Đánh thức vẻ rạng rỡ mỗi ngày',
          caption:
            'Một bước tinh chất chuẩn mực tập trung vào công dụng làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa tinh tế, mang lại trải nghiệm chỉn chu và hài hòa cho chu trình chăm sóc da hằng ngày.',
          cta: 'Lưu bài viết để tham khảo cho chu trình chăm sóc da của bạn.',
        },
        expectedReason: /full approved product name/i,
      },
      {
        name: 'missing approved benefits',
        patch: {
          headline: 'IMAGE MD Restoring Power-C Serum trong chu trình hằng ngày',
          caption:
            'IMAGE MD Restoring Power-C Serum mang đến phong cách thẩm mỹ chỉn chu và tinh giản cho góc chăm sóc cá nhân của bạn.\n\nSự hiện diện đầy thanh lịch giúp không gian mỗi ngày thêm phần hài hòa và gọn gàng hơn trong nhịp sống hiện đại.',
        },
        expectedReason: /approved product benefits/i,
      },
      {
        name: 'excessive visual bottle geometry, lighting, and composition description',
        patch: {
          caption: [
            'IMAGE MD Restoring Power-C Serum sở hữu thân chai hình trụ bằng thủy tinh màu hổ phách dày dặn đặt trên bệ đá travertine dưới ánh sáng studio sắc nét.',
            'Nắp đen kết hợp ống nhỏ giọt nổi bật trong bố cục nghệ thuật cùng bóng đổ hình học và góc máy cận cảnh rõ nét.',
            'Sản phẩm đồng hành trong bước làm sáng da, tăng vẻ rạng rỡ và chăm sóc chống oxy hóa.',
          ].join('\n\n'),
        },
        expectedReason: /excessively describes packaging, geometry, lighting, or artistic composition/i,
      },
      {
        name: 'ungrounded fragrance/eco hashtag',
        patch: {
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#HuongCamChanh', '#EcoFriendly'],
        },
        expectedReason: /fragrance|environmental/i,
      },
    ];

    for (const tc of singleFailureCases) {
      const res = validateMarketingCopyGrounding({
        fields: { ...validBase, ...tc.patch },
        factIds: ['imd_brand', 'imd_name'],
        approvedFacts: IMAGE_MD_APPROVED_FACTS,
        approvedProfile: IMAGE_MD_PROFILE,
        mode: 'MODEL',
        enforceWordCount: true,
      });
      assert.equal(res.ok, false, `Expected rejection for: ${tc.name}`);
      if (!res.ok) {
        assert.match(
          res.issues.map((i) => i.reason).join(' | '),
          tc.expectedReason,
          `Unexpected issue reasons for ${tc.name}: ${JSON.stringify(res.issues)}`,
        );
      }
    }
  });

  it('P0-G03: generalizes cleanly across Good Molecules, The Ordinary, and SANTE briefs without hardcoding IMAGE MD', () => {
    // 1. Good Molecules (synthetic brief): permits approved Cetyl Tranexamate Mesylate, rejects invented Retinol
    const gmGood = validateMarketingCopyGrounding({
      fields: {
        headline: 'Chăm sóc làn da đều màu dịu nhẹ cùng Good Molecules Discoloration Correcting Serum',
        caption: [
          'Dành cho những ai đang tìm kiếm bước chăm sóc tinh gọn cho làn da không đều màu, Good Molecules Discoloration Correcting Serum mang đến sự chỉn chu trong chu trình dưỡng da hằng ngày.',
          'Công thức có sự góp mặt của Cetyl Tranexamate Mesylate hỗ trợ cải thiện sắc da không đều màu và nâng niu vẻ tươi sáng nhẹ nhàng theo phong cách tối giản.',
        ].join('\n\n'),
        cta: 'Khám phá bước dưỡng da tinh giản phù hợp với chu trình hằng ngày của bạn.',
        hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa', '#ChamSocDa'],
      },
      factIds: ['fact_brand', 'fact_name', 'fact_label'],
      approvedFacts: APPROVED_FACTS,
      approvedProfile: GOOD_MOLECULES_BRIEF_PROFILE,
      mode: 'MODEL',
      enforceWordCount: true,
    });
    assert.equal(gmGood.ok, true, !gmGood.ok ? JSON.stringify(gmGood.issues) : '');

    const gmBadIngredient = validateMarketingCopyGrounding({
      fields: {
        headline: 'Good Molecules Discoloration Correcting Serum giúp da đều màu',
        caption:
          'Good Molecules Discoloration Correcting Serum kết hợp Retinol và Niacinamide giúp cải thiện sắc da không đều màu và làm sáng da nhẹ nhàng trong chu trình dưỡng da tối giản mỗi ngày.',
        cta: 'Lưu bài viết cho chu trình dưỡng da của bạn.',
        hashtags: ['#GoodMolecules', '#ChamSocDa'],
      },
      factIds: ['fact_brand', 'fact_name'],
      approvedFacts: APPROVED_FACTS,
      approvedProfile: GOOD_MOLECULES_BRIEF_PROFILE,
      mode: 'MODEL',
    });
    assert.equal(gmBadIngredient.ok, false);

    // 2. The Ordinary (synthetic brief): permits approved Hyaluronic Acid 2% & Vitamin B5, rejects invented Vitamin C & wrong CTA
    const toGood = validateMarketingCopyGrounding({
      fields: {
        headline: 'Cấp ẩm chuẩn khoa học mỗi ngày với The Ordinary Hyaluronic Acid 2% + B5',
        caption: [
          'Làn da thiếu ẩm cần một bước chăm sóc tối giản, minh bạch và tập trung đúng nhu cầu thiết yếu.',
          'The Ordinary Hyaluronic Acid 2% + B5 kết hợp Hyaluronic Acid 2% cùng Vitamin B5 hỗ trợ cấp ẩm, giữ cho bề mặt da luôn mềm mịn và căng mọng tự nhiên trong chu trình dưỡng da hằng ngày.',
        ].join('\n\n'),
        cta: 'Hydrate With Precision — khám phá bước cấp ẩm tinh gọn cho làn da của bạn.',
        hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa', '#SkincareKhoaHoc'],
      },
      factIds: ['to_brand', 'to_name'],
      approvedFacts: THE_ORDINARY_APPROVED_FACTS,
      approvedProfile: THE_ORDINARY_PROFILE,
      requiredCta: 'Hydrate With Precision',
      mode: 'MODEL',
      enforceWordCount: true,
    });
    assert.equal(toGood.ok, true, !toGood.ok ? JSON.stringify(toGood.issues) : '');

    const toBad = validateMarketingCopyGrounding({
      fields: {
        headline: 'The Ordinary Hyaluronic Acid 2% + B5 cấp ẩm căng mọng',
        caption:
          'The Ordinary Hyaluronic Acid 2% + B5 bổ sung Vitamin C giúp cấp ẩm và làm mịn da. Lắc đều trước khi sử dụng để tăng cảm giác tươi mát.',
        cta: 'Mua ngay kẻo lỡ!',
        hashtags: ['#TheOrdinary', '#CapAmDa'],
      },
      factIds: ['to_brand', 'to_name'],
      approvedFacts: THE_ORDINARY_APPROVED_FACTS,
      approvedProfile: THE_ORDINARY_PROFILE,
      requiredCta: 'Hydrate With Precision',
      mode: 'MODEL',
    });
    assert.equal(toBad.ok, false);
    if (!toBad.ok) {
      const reasons = toBad.issues.map((i) => i.reason).join(' | ');
      assert.match(reasons, /Vitamin C/i);
      assert.match(reasons, /usage or application/i);
    }

    // 3. SANTE (synthetic brief): permits explicitly approved Vitamin C & organic, still blocks invented fragrance & eco packaging absence
    const santeGood = validateMarketingCopyGrounding({
      fields: {
        headline: 'Khơi gợi nét rạng rỡ tự nhiên cùng SANTE Organic Vitamin C Glow Serum',
        caption: [
          'Dành cho những ai yêu thích bước chăm sóc da nhẹ nhàng để nuôi dưỡng vẻ tươi sáng mỗi ngày, SANTE Organic Vitamin C Glow Serum là lựa chọn tinh tế trong chu trình dưỡng da.',
          'Công thức hữu cơ với Vitamin C hỗ trợ làm sáng và tăng cường độ rạng rỡ tự nhiên, mang lại cảm giác chăm sóc chỉn chu và hài hòa cho làn da.',
        ].join('\n\n'),
        cta: 'Khám phá bước chăm sóc rạng rỡ cùng SANTE ngay hôm nay.',
        hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa', '#RangRoTuNhien'],
      },
      factIds: ['sante_brand', 'sante_name'],
      approvedFacts: SANTE_APPROVED_FACTS,
      approvedProfile: SANTE_PROFILE,
      mode: 'MODEL',
      enforceWordCount: true,
    });
    assert.equal(santeGood.ok, true, !santeGood.ok ? JSON.stringify(santeGood.issues) : '');

    const santeBad = validateMarketingCopyGrounding({
      fields: {
        headline: 'SANTE Organic Vitamin C Glow Serum hương cam chanh tươi mát',
        caption:
          'SANTE Organic Vitamin C Glow Serum chứa Vitamin C hữu cơ giúp làm sáng và tăng vẻ rạng rỡ, không có hộp giấy nên thân thiện với môi trường.',
        cta: 'Khám phá SANTE ngay.',
        hashtags: ['#SANTE', '#EcoFriendly'],
      },
      factIds: ['sante_brand', 'sante_name'],
      approvedFacts: SANTE_APPROVED_FACTS,
      approvedProfile: SANTE_PROFILE,
      mode: 'MODEL',
    });
    assert.equal(santeBad.ok, false);
    if (!santeBad.ok) {
      const reasons = santeBad.issues.map((i) => i.reason).join(' | ');
      assert.match(reasons, /fragrance or scent/i);
      assert.match(reasons, /packaging absence/i);
      assert.match(reasons, /environmental or sustainability/i);
    }
  });

  it('P0-G04: preserves Product Brief authority, extracts Tone/CTA/Audience from creativeBrief, and avoids brand duplication in fullProductName', () => {
    assert.equal(resolveFullProductName('IMAGE MD', 'IMAGE MD Restoring Power-C Serum'), 'IMAGE MD Restoring Power-C Serum');
    assert.equal(resolveFullProductName('Good Molecules', 'Discoloration Correcting Serum'), 'Good Molecules Discoloration Correcting Serum');

    const hints = extractStructuredBriefHints(
      'Target audience: adults concerned with dull skin and uneven skin tone. Tone: premium, scientific, sophisticated, trustworthy. CTA: Discover Your Radiance.',
    );
    assert.equal(hints.targetAudience, 'adults concerned with dull skin and uneven skin tone');
    assert.equal(hints.tone, 'premium, scientific, sophisticated, trustworthy');
    assert.equal(hints.cta, 'Discover Your Radiance');

    const brief = resolveMarketingBriefContext({
      profileFacts: IMAGE_MD_PROFILE,
      objective: 'awareness',
      themeId: 'clinical-science',
      creativeBrief: IMAGE_MD_CREATIVE_BRIEF,
    });
    assert.equal(brief.fullProductName, 'IMAGE MD Restoring Power-C Serum');
    assert.deepEqual(brief.approvedBenefits, ['brightening', 'radiance enhancement', 'antioxidant care']);
    assert.equal(brief.targetAudience, 'adults concerned with dull skin and uneven skin tone');
    assert.equal(brief.brandVoice, 'premium, scientific, sophisticated, trustworthy');
    assert.equal(brief.requiredCta, 'Discover Your Radiance');

    const context: DesignCreativeContext = {
      generationId: 'gen-imd',
      snapshotDigest: 'a'.repeat(64),
      profile: {
        id: 'prof-imd',
        projectId: 'proj-imd',
        productId: 'prod-imd',
        version: 1,
        facts: { ...IMAGE_MD_PROFILE, evidence: [], missingFields: [] },
        provenance: {
          provider: 'groq',
          modelVersion: 'llama-4-scout',
          promptVersion: 'product_intelligence_v2_1',
          configurationVersion: 'cfg-1',
          inputDigest: 'b'.repeat(64),
          simulated: false,
          createdAt: '2026-12-30T00:00:00.000Z',
        },
        status: 'approved',
        confirmedAt: '2026-12-30T00:00:00.000Z',
      },
      visualProfileId: 'vis-imd',
      visualFacts: IMAGE_MD_APPROVED_FACTS.slice(3),
      approvedFacts: IMAGE_MD_APPROVED_FACTS,
      // Simulates frozenContext.settings stripped by toWireSettings (no creativeBrief on context.settings)
      settings: {
        themeId: 'clinical-science',
        requestedRoles: ['hero'],
        includeContent: true,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    };

    const payload = buildMarketingCopyProviderInput({
      context,
      concept: 'Clinical Science Radiance Campaign',
      adaptiveSnapshot: null,
      creativeBrief: IMAGE_MD_CREATIVE_BRIEF,
      validationFeedback: ['/fields/caption: Unsupported fragrance or scent claim'],
    });

    assert.equal(payload.authoritativeProductBrief.fullProductName, 'IMAGE MD Restoring Power-C Serum');
    assert.deepEqual(payload.authoritativeProductBrief.approvedBenefits, IMAGE_MD_PROFILE.benefits);
    assert.equal(payload.authoritativeProductBrief.brandVoice, 'premium, scientific, sophisticated, trustworthy');
    assert.equal(payload.authoritativeProductBrief.requiredCta, 'Discover Your Radiance');
    assert.equal(payload.visualContextPolicy.role, 'SECONDARY_ARTISTIC_SUPPORT_ONLY');
    assert.equal(payload.campaign.artDirection?.creativeBrief, IMAGE_MD_CREATIVE_BRIEF);
    assert.equal(payload.approvedFacts[0]?.field, 'brand', 'Non-visual approved facts must precede visual facts');
    assert.ok(payload.groundingRepair?.violations.length === 1);
  });

  it('V1-S01: succeeds with ONLY confirmed product name, brand, description, and key benefits (zero audience, tone, objective, CTA, or Step 2 creativeBrief)', () => {
    const productOnlyFixtures = [
      {
        label: 'IMAGE MD',
        profile: {
          name: 'IMAGE MD Restoring Power-C Serum',
          brand: 'IMAGE MD',
          category: 'Skincare' as const,
          summary: 'Tinh chất dưỡng sáng và chăm sóc chống oxy hóa mỗi ngày.',
          benefits: ['brightening', 'radiance enhancement', 'antioxidant care'],
          ingredients: [] as string[],
          claims: [] as string[],
          usps: [] as string[],
          useCases: [] as string[],
        },
        facts: IMAGE_MD_APPROVED_FACTS,
        copy: {
          headline: 'IMAGE MD Restoring Power-C Serum — Nâng niu vẻ rạng rỡ mỗi ngày',
          caption: [
            'IMAGE MD Restoring Power-C Serum tập trung vào các công dụng đã xác nhận gồm làm sáng da, tăng cường vẻ rạng rỡ và chăm sóc chống oxy hóa hằng ngày.',
            'Một bước tinh chất tinh gọn, rõ ràng về giá trị sử dụng giúp chu trình dưỡng da thêm đều đặn và hài hòa, nâng niu làn da tươi sáng tự nhiên mỗi ngày.',
          ].join('\n\n'),
          cta: 'Khám phá IMAGE MD Restoring Power-C Serum cho chu trình chăm sóc da của bạn.',
          hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#LamSangDa', '#ChongOxyHoa'],
        },
      },
      {
        label: 'The Ordinary',
        profile: {
          name: 'Hyaluronic Acid 2% + B5',
          brand: 'The Ordinary',
          category: 'Skincare' as const,
          summary: 'Tinh chất cấp ẩm và làm mịn bề mặt da chứa Hyaluronic Acid 2% và Vitamin B5.',
          benefits: ['hydration', 'plumping', 'smoothing'],
          ingredients: ['Hyaluronic Acid 2%', 'Vitamin B5'],
          claims: [] as string[],
          usps: [] as string[],
          useCases: [] as string[],
        },
        facts: THE_ORDINARY_APPROVED_FACTS,
        copy: {
          headline: 'Cấp ẩm tinh gọn cùng The Ordinary Hyaluronic Acid 2% + B5',
          caption: [
            'The Ordinary Hyaluronic Acid 2% + B5 kết hợp Hyaluronic Acid 2% cùng Vitamin B5, tập trung hỗ trợ cấp ẩm, giữ độ căng mịn và làm mềm bề mặt da.',
            'Sự tối giản trong từng bước chăm sóc giúp chu trình dưỡng da hằng ngày trở nên nhẹ nhàng, dễ duy trì và mang lại cảm giác ẩm mượt hài hòa mỗi ngày.',
          ].join('\n\n'),
          cta: 'Lưu bài viết để tham khảo The Ordinary Hyaluronic Acid 2% + B5 cho chu trình mỗi ngày.',
          hashtags: ['#TheOrdinary', '#HyaluronicAcid2B5', '#CapAmDa', '#ChamSocDa'],
        },
      },
      {
        label: 'SANTE',
        profile: {
          name: 'SANTE Organic Vitamin C Glow Serum',
          brand: 'SANTE',
          category: 'Skincare' as const,
          summary: 'Tinh chất dưỡng sáng hữu cơ với Vitamin C hỗ trợ tăng cường độ rạng rỡ.',
          benefits: ['radiance enhancement', 'brightening'],
          ingredients: ['Vitamin C'],
          claims: ['organic'],
          usps: [] as string[],
          useCases: [] as string[],
        },
        facts: SANTE_APPROVED_FACTS,
        copy: {
          headline: 'Nét tươi sáng tự nhiên cùng SANTE Organic Vitamin C Glow Serum',
          caption: [
            'SANTE Organic Vitamin C Glow Serum mang đến bước chăm sóc hữu cơ với Vitamin C, hỗ trợ làm sáng và tăng cường độ rạng rỡ tự nhiên cho làn da.',
            'Lựa chọn tinh gọn, tập trung vào giá trị cốt lõi giúp chu trình chăm sóc da hằng ngày thêm nhẹ nhàng, rõ ràng và dễ dàng duy trì lâu dài mỗi ngày.',
          ].join('\n\n'),
          cta: 'Khám phá SANTE Organic Vitamin C Glow Serum cho chu trình dưỡng da của bạn.',
          hashtags: ['#SANTE', '#OrganicVitaminCGlowSerum', '#LamSangDa', '#ChamSocDa'],
        },
      },
      {
        label: 'Good Molecules',
        profile: {
          name: 'Discoloration Correcting Serum',
          brand: 'Good Molecules',
          category: 'Skincare' as const,
          summary: 'Tinh chất chăm sóc da hỗ trợ cải thiện sắc da không đều màu và dưỡng sáng nhẹ nhàng.',
          benefits: ['uneven skin tone care', 'brightening'],
          ingredients: ['Cetyl Tranexamate Mesylate'],
          claims: [] as string[],
          usps: [] as string[],
          useCases: [] as string[],
        },
        facts: APPROVED_FACTS,
        copy: {
          headline: 'Chăm sóc sắc da đều màu cùng Good Molecules Discoloration Correcting Serum',
          caption: [
            'Good Molecules Discoloration Correcting Serum với Cetyl Tranexamate Mesylate tập trung hỗ trợ cải thiện làn da không đều màu và nuôi dưỡng vẻ tươi sáng nhẹ nhàng.',
            'Một bước dưỡng tinh gọn, tập trung đúng công dụng cốt lõi để chu trình chăm sóc da hằng ngày của bạn luôn rõ ràng, dễ áp dụng và duy trì ổn định mỗi ngày.',
          ].join('\n\n'),
          cta: 'Lưu lại Good Molecules Discoloration Correcting Serum cho chu trình dưỡng da của bạn.',
          hashtags: ['#GoodMolecules', '#DiscolorationCorrectingSerum', '#DeuMauDa', '#ChamSocDa'],
        },
      },
    ];

    for (const fx of productOnlyFixtures) {
      const brief = resolveMarketingBriefContext({
        profileFacts: fx.profile,
      });
      assert.equal(brief.targetAudience, null, `${fx.label}: targetAudience must remain null when absent`);
      assert.equal(brief.brandVoice, null, `${fx.label}: brandVoice must remain null when absent`);
      assert.equal(brief.requiredCta, null, `${fx.label}: requiredCta must remain null when absent`);
      assert.equal(brief.creativeBrief, null, `${fx.label}: creativeBrief must remain null when absent`);

      const validation = validateMarketingCopyGrounding({
        fields: fx.copy,
        factIds: [fx.facts[0]!.factId, fx.facts[1]!.factId],
        approvedFacts: fx.facts,
        approvedProfile: fx.profile,
        mode: 'MODEL',
        enforceWordCount: true,
      });
      assert.equal(
        validation.ok,
        true,
        `${fx.label} product-only V1 copy failed: ${!validation.ok ? JSON.stringify(validation.issues) : ''}`,
      );
      const captionWords = countVietnameseWords(fx.copy.caption);
      assert.ok(captionWords >= 50 && captionWords <= 105, `${fx.label} expected ~60-100 caption words, got ${captionWords}`);
      assert.ok(fx.copy.hashtags.length >= 3 && fx.copy.hashtags.length <= 6);
    }
  });
});
