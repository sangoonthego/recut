import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MARKETING_COPY_REWRITE_INTENTS,
  MARKETING_COPY_V2_PROMPT_VERSION,
  MARKETING_COPY_V2_SYSTEM_PROMPT,
  assertMarketingCopyGrounded,
  buildMarketingCopyProviderInput,
  decodeContentRegenRequestId,
  encodeContentRegenRequestId,
  normalizeMarketingCopyFields,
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
