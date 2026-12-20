/**
 * RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03
 * Deterministic contract, normalization, evidence integrity, provider integration, and V1 baseline tests.
 * Covers PI-01..PI-14 and VI-01..VI-08 using clearly labeled deterministic fixtures (no live VLM calls).
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import {
  PRODUCT_INTELLIGENCE_V2_SYSTEM_PROMPT,
  withManagedDesign,
} from '../server/src/app/composition/managed-design-ai';
import {
  buildV1ProductUnderstandingUserPayload,
  DesignCapabilityError,
  DesignDomainError,
  detectProductIntelligenceLanguageDrift,
  evaluateDerivedIntelligenceConsistency,
  MockDesignAiCapabilities,
  normalizeAndValidateProductIntelligenceV2,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
  PRODUCT_UNDERSTANDING_V1_BASELINE,
  PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT,
  sha256Hex,
  type ProductUnderstandingInput,
} from '../server/src/modules/design-generation';
import { ConnectionError, type ConnectionTransport } from '../server/src/modules/ai-connections';

const NOW = '2026-12-20T16:30:00.000Z';

function makeServiceStub(modelId = 'qwen/qwen3.8-27b') {
  return {
    async designExecution() {
      return {
        configId: 'cfg_pi_v2',
        key: 'sk-redacted-test-key',
        selection: {
          id: 'sel_pi_v2',
          name: 'Groq Vision',
          connectionVersionId: 'ver_1',
          catalogId: 'cat_1',
          modelId,
          createdBy: 'u1',
          createdAt: NOW,
        },
        version: {
          id: 'ver_1',
          connectionId: 'conn_groq',
          revision: 1,
          protocol: 'openai_chat_completions' as const,
          baseUrl: 'https://api.groq.com/openai/v1',
          last4: '1234',
          ciphertext: new Uint8Array(),
          iv: new Uint8Array(),
          authTag: new Uint8Array(),
          keyVersion: 1,
          createdBy: 'u1',
          createdAt: NOW,
        },
      };
    },
  };
}

async function makeSyntheticJpeg(seed: number): Promise<Uint8Array> {
  const buf = await sharp({
    create: {
      width: 128,
      height: 128,
      channels: 3,
      background: { r: (seed * 41) % 255, g: (seed * 73) % 255, b: (seed * 19) % 255 },
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
  return new Uint8Array(buf);
}

function makeUnderstandingInput(mediaIds: readonly string[], bytesList: readonly Uint8Array[]): ProductUnderstandingInput {
  return {
    analysisId: 'an_pi_v2_01',
    inputDigest: 'a'.repeat(64),
    locale: 'vi-VN',
    product: {
      id: 'prod_1',
      projectId: 'proj_1',
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      description: 'Tinh chất dưỡng sáng giúp cải thiện tình trạng da không đều màu 30 mL.',
      benefits: [],
      ingredients: [],
      claims: [],
      createdAt: NOW,
      updatedAt: NOW,
    },
    primaryMediaId: mediaIds[0]!,
    references: mediaIds.map((mediaId, idx) => ({
      mediaId,
      attachmentId: `att_${idx + 1}`,
      sha256: sha256Hex(bytesList[idx]!),
      mime: 'image/jpeg',
      width: 128,
      height: 128,
      sizeBytes: bytesList[idx]!.byteLength,
    })),
  };
}

/** DETERMINISTIC TEST FIXTURE — NOT REAL VLM INFERENCE */
function makeMultiRefV2ProviderPayload() {
  return {
    facts: [
      {
        factId: 'fact_001',
        field: 'brand',
        value: 'Good Molecules',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'IMG_1', observation: 'Logo Good Molecules in rõ trên nhãn chai màu vàng.' }],
      },
      {
        factId: 'fact_002',
        field: 'name',
        value: 'Discoloration Correcting Serum',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'IMG_1', observation: 'Tên sản phẩm in chữ xanh lục đậm trên nhãn chính.' }],
      },
      {
        factId: 'fact_003',
        field: 'category',
        value: 'Skincare',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'IMG_1', observation: 'Chai serum chăm sóc da mặt có ống nhỏ giọt.' }],
      },
      {
        factId: 'fact_004',
        field: 'container',
        value: 'Chai thủy tinh trụ tròn màu nâu hổ phách',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'IMG_1', observation: 'Thân chai hình trụ bo vai tròn, màu nâu hổ phách bóng.' }],
      },
      {
        factId: 'fact_005',
        field: 'cap',
        value: 'Nắp trắng kèm ống nhỏ giọt',
        origin: 'OBSERVED',
        evidence: [
          { mediaId: 'IMG_1', observation: 'Đầu bóp trắng và cổ vặn trắng trên miệng chai.' },
          { mediaId: 'IMG_2', observation: 'Ống nhỏ giọt nhìn rõ ở góc chụp phụ.' },
        ],
      },
      {
        factId: 'fact_006',
        field: 'colors',
        value: 'Nâu hổ phách, vàng nhãn, trắng nắp, chữ xanh lục đậm',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'IMG_1', observation: 'Các mảng màu chính trên chai và nhãn.' }],
      },
    ],
    references: [
      {
        mediaId: 'IMG_1',
        roles: ['FRONT'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: 'IMG_1', observation: 'Ảnh chính diện rõ dáng chai và nhãn sản phẩm.' }],
      },
      {
        mediaId: 'IMG_2',
        roles: ['ALTERNATE', 'APPLICATOR'],
        identityMatch: 'MATCH',
        quality: 'USABLE',
        evidence: [{ mediaId: 'IMG_2', observation: 'Ảnh góc phụ thấy rõ đầu ống nhỏ giọt.' }],
      },
    ],
    missingFields: ['packaging', 'materials'],
    intelligence: {
      schemaVersion: 'product-intelligence.v2',
      productIdentity: {
        consistency: 'MATCH',
        consistencyNote: 'Nhãn trên ảnh hiển thị Good Molecules Discoloration Correcting Serum, khớp thông tin đã nhập.',
        visibleLabelText: 'GOOD MOLECULES · DISCOLORATION CORRECTING SERUM · 30 mL / 1 fl oz',
        visibleVolume: '30 mL / 1 fl oz',
        unknownFields: ['ingredients'],
      },
      visualDna: {
        observations: [
          {
            id: 'obs_geom_01',
            group: 'geometry_silhouette',
            attribute: 'Hình dáng chai',
            value: 'Chai trụ tròn gọn, vai bo tròn, cổ hẹp kết hợp cụm nắp nhỏ giọt màu trắng.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'IMG_1', observation: 'Thấy rõ tỷ lệ thân trụ và cụm nắp nhỏ giọt.' }],
            linkedFactId: 'fact_004',
          },
          {
            id: 'obs_cap_01',
            group: 'packaging_anatomy',
            attribute: 'Cơ chế đóng nắp',
            value: 'Nắp vặn trắng gắn bầu bóp cao su và ống nhỏ giọt.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'IMG_2', observation: 'Góc phụ thể hiện rõ cụm nắp nhỏ giọt.' }],
            linkedFactId: 'fact_005',
          },
          {
            id: 'obs_label_01',
            group: 'label_anatomy',
            attribute: 'Bố cục nhãn chính',
            value: 'Nhãn nền vàng nổi bật với tên sản phẩm màu xanh đậm và dải họa tiết đa sắc ở chân nhãn.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'IMG_1', observation: 'Mặt trước nhãn vàng có dải màu dưới đáy.' }],
          },
          {
            id: 'obs_mat_01',
            group: 'material_appearance',
            attribute: 'Bề mặt vật chứa',
            value: 'Thân chai trông giống thủy tinh bóng màu nâu hổ phách có độ phản xạ nhẹ.',
            status: 'INFERRED',
            evidence: [{ mediaId: 'IMG_1', observation: 'Xuất hiện dải sáng phản chiếu dọc thân chai nâu.' }],
            linkedFactId: 'fact_004',
          },
          {
            id: 'obs_tex_unknown',
            group: 'product_texture',
            attribute: 'Kết cấu tinh chất',
            value: '',
            status: 'UNKNOWN',
            evidence: [],
          },
        ],
        unknownAttributes: ['Kết cấu tinh chất (chỉ thấy chai đóng kín)', 'Bao bì hộp giấy ngoài'],
      },
      fidelityConstraints: {
        locked: [
          {
            id: 'lock_01',
            attribute: 'Cụm nắp nhỏ giọt',
            requirement: 'Giữ nguyên nắp trắng có đầu bóp và tỷ lệ gắn với cổ chai hẹp.',
            avoid: 'Thay thế ống nhỏ giọt bằng vòi nhấn pump hoặc nắp bật.',
            reason: 'Cụm nhỏ giọt là đặc điểm nhận diện cấu trúc cốt lõi của chai serum.',
            status: 'PROPOSED',
            sourceObservationIds: ['obs_cap_01', 'obs_geom_01'],
            sourceFactIds: ['fact_005'],
          },
          {
            id: 'lock_02',
            attribute: 'Bố cục và màu nhãn vàng',
            requirement: 'Giữ nguyên nền nhãn vàng, tên sản phẩm Good Molecules và dải màu phía dưới.',
            avoid: 'Đổi màu nền nhãn hoặc xóa dải họa tiết nhận diện.',
            reason: 'Nhãn vàng và bố cục chữ tạo điểm nhận diện thương hiệu trực tiếp.',
            status: 'PROPOSED',
            sourceObservationIds: ['obs_label_01'],
            sourceFactIds: ['fact_001', 'fact_002'],
          },
        ],
        flexible: [
          {
            id: 'flex_01',
            attribute: 'Góc đặt và phông nền',
            guidance: 'Có thể điều chỉnh nhẹ góc nhìn chính diện hoặc lệch nhẹ và thay đổi phông nền tối giản.',
            condition: 'Chỉ áp dụng khi mặt nhãn chính và dáng chai vẫn giữ nguyên, không suy diễn mặt sau chưa thấy.',
            reason: 'Các yếu tố trình bày bên ngoài không làm biến đổi danh tính vật lý của sản phẩm.',
            status: 'PROPOSED',
            sourceObservationIds: ['obs_geom_01'],
            sourceFactIds: ['fact_004'],
          },
        ],
      },
      photographyIntelligence: [
        {
          id: 'photo_01',
          aspect: 'reflection_management',
          relevantObservation: 'Thân chai trông giống thủy tinh bóng màu nâu hổ phách dễ tạo điểm lóa dọc.',
          recommendation: 'Cân nhắc sử dụng nguồn sáng tán xạ rộng, dịu để kiểm soát dải phản chiếu trên thân chai.',
          reason: 'Giúp giảm điểm chói gắt che khuất nhãn vàng và giữ rõ đường viền chai.',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_mat_01'],
          sourceFactIds: ['fact_004'],
        },
        {
          id: 'photo_02',
          aspect: 'contrast_readability',
          relevantObservation: 'Nắp màu trắng và nhãn nền vàng sáng cần độ tách nền rõ ràng.',
          recommendation: 'Đảm bảo vùng nền quanh nắp trắng có độ tương phản đủ rõ để không bị hòa lẫn viền nắp.',
          reason: 'Giữ ranh giới cụm nhỏ giọt và phần chữ trên nhãn luôn dễ đọc.',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_cap_01', 'obs_label_01'],
          sourceFactIds: ['fact_005', 'fact_006'],
        },
      ],
    },
  };
}

describe('RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03 — Baseline, Contract & Normalization (PI-01..PI-14)', () => {
  it('preserves reproducible V1 baseline prompt, SHA-256 fingerprint, config, and user-payload builder', () => {
    assert.equal(PRODUCT_UNDERSTANDING_V1_BASELINE.version, 'product-understanding.v1');
    assert.equal(
      PRODUCT_UNDERSTANDING_V1_BASELINE.systemPromptSha256,
      sha256Hex(PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT),
    );
    assert.equal(PRODUCT_UNDERSTANDING_V1_BASELINE.providerConfig.maxSelectedImages, 2);
    assert.equal(PRODUCT_UNDERSTANDING_V1_BASELINE.providerConfig.maxOutputTokens, 2800);
    assert.ok(PRODUCT_UNDERSTANDING_V1_BASELINE.historicalHostedMeasurements.length >= 4);

    const v1Payload = buildV1ProductUnderstandingUserPayload({
      product: {
        name: 'Discoloration Correcting Serum',
        brand: 'Good Molecules',
        category: 'Skincare',
        description: 'Serum 30 mL',
      },
      primaryMediaId: 'med_a',
      references: [{ mediaId: 'med_a' }, { mediaId: 'med_b' }],
    });
    assert.deepEqual(v1Payload.mediaIds, ['IMG_1', 'IMG_2']);
    assert.equal(v1Payload.primaryMediaId, 'IMG_1');
  });

  it('PI-01, PI-02, PI-05, PI-07, PI-08, PI-10, PI-11: validates 4-layer V2 payload, preserves unknown optional fields, and never fabricates texture or packaging', () => {
    const fixture = makeMultiRefV2ProviderPayload();
    const aliasMap = new Map([
      ['img_1', 'med_1'],
      ['img_2', 'med_2'],
    ]);
    const normalized = normalizeAndValidateProductIntelligenceV2({
      raw: fixture.intelligence,
      allowedMediaIds: ['med_1', 'med_2'],
      aliasMap,
      canonicalFacts: fixture.facts.map((f) => ({
        factId: f.factId,
        field: f.field as 'brand',
        origin: f.origin as 'OBSERVED',
      })),
    });

    assert.equal(normalized.schemaVersion, PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION);
    assert.equal(normalized.productIdentity.consistency, 'MATCH');
    assert.equal(normalized.productIdentity.visibleVolume, '30 mL / 1 fl oz');

    // Only supported observations kept (UNKNOWN texture moved to unknownAttributes, never fabricated)
    assert.equal(normalized.visualDna.observations.length, 4);
    assert.ok(normalized.visualDna.observations.every((o) => o.group !== 'product_texture'));
    assert.ok(normalized.visualDna.observations.every((o) => o.evidence.every((e) => e.mediaId === 'med_1' || e.mediaId === 'med_2')));
    assert.ok(normalized.visualDna.unknownAttributes.some((a) => a.includes('Kết cấu tinh chất')));
    assert.ok(normalized.visualDna.unknownAttributes.some((a) => a.includes('Bao bì hộp giấy ngoài')));

    // Fidelity constraints & photography recommendations cite valid observations/facts
    assert.equal(normalized.fidelityConstraints.locked.length, 2);
    assert.equal(normalized.fidelityConstraints.flexible.length, 1);
    assert.equal(normalized.photographyIntelligence.length, 2);
    assert.equal(normalized.diagnostics?.omittedDerivedCount, 0);
    assert.equal(normalized.diagnostics?.languageDriftDetected, false);
  });

  it('PI-03 & PI-04: represents identity mismatch explicitly without silently overwriting user identity', () => {
    const raw = {
      schemaVersion: 'product-intelligence.v2',
      productIdentity: {
        consistency: 'CONFLICT',
        consistencyNote: 'Ảnh hiển thị thương hiệu khác với tên thương hiệu người dùng đã nhập.',
        visibleLabelText: 'OTHER BRAND · HYALURONIC SERUM',
        mismatchDetails: 'Nhãn ảnh ghi OTHER BRAND thay vì Good Molecules.',
        unknownFields: [],
      },
      visualDna: { observations: [], unknownAttributes: ['Kết cấu sản phẩm'] },
      fidelityConstraints: { locked: [], flexible: [] },
      photographyIntelligence: [],
    };
    const normalized = normalizeAndValidateProductIntelligenceV2({
      raw,
      allowedMediaIds: ['med_1'],
      canonicalFacts: [],
      userProduct: { brand: 'Good Molecules', name: 'Discoloration Correcting Serum', category: 'Skincare' },
    });

    assert.equal(normalized.productIdentity.consistency, 'CONFLICT');
    assert.match(normalized.productIdentity.mismatchDetails ?? '', /OTHER BRAND/);
  });

  it('PI-06: rejects invalid or unselected mediaIds in Visual DNA evidence without fabricating provenance', () => {
    const raw = {
      schemaVersion: 'product-intelligence.v2',
      productIdentity: { consistency: 'MATCH', consistencyNote: 'Khớp.', unknownFields: [] },
      visualDna: {
        observations: [
          {
            id: 'obs_bad',
            group: 'geometry_silhouette',
            attribute: 'Hình dáng',
            value: 'Chai thủy tinh tròn',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_unselected_999', observation: 'Từ ảnh chưa gửi VLM.' }],
          },
        ],
        unknownAttributes: [],
      },
      fidelityConstraints: { locked: [], flexible: [] },
      photographyIntelligence: [],
    };

    assert.throws(
      () =>
        normalizeAndValidateProductIntelligenceV2({
          raw,
          allowedMediaIds: ['med_1', 'med_2'],
          canonicalFacts: [],
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_CAPABILITY_INVALID_OUTPUT',
    );
  });

  it('PI-09 & PI-12: safely omits orphan or UNKNOWN-backed derived items and strips unexpected noncanonical properties', () => {
    const raw = {
      schemaVersion: 'product-intelligence.v2',
      extraBenignMetadata: 'ignored',
      productIdentity: { consistency: 'MATCH', consistencyNote: 'Khớp.', unknownFields: [] },
      visualDna: {
        observations: [
          {
            id: 'obs_valid',
            group: 'geometry_silhouette',
            attribute: 'Dáng chai',
            value: 'Chai trụ tròn',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_1', observation: 'Chai trụ tròn rõ ràng.' }],
          },
          {
            id: 'obs_unknown_tex',
            group: 'product_texture',
            attribute: 'Kết cấu',
            value: '',
            status: 'UNKNOWN',
            evidence: [],
          },
        ],
        unknownAttributes: [],
      },
      fidelityConstraints: {
        locked: [
          {
            id: 'lock_valid',
            attribute: 'Dáng chai',
            requirement: 'Giữ dáng trụ tròn.',
            avoid: 'Đổi sang chai vuông.',
            reason: 'Duy trì nhận diện hình khối.',
            status: 'PROPOSED',
            sourceObservationIds: ['obs_valid'],
            sourceFactIds: [],
          },
          {
            id: 'lock_orphan',
            attribute: 'Hộp giấy tưởng tượng',
            requirement: 'Giữ hộp giấy đỏ.',
            avoid: 'Đổi màu hộp.',
            reason: 'Không có quan sát hỗ trợ.',
            status: 'PROPOSED',
            sourceObservationIds: ['obs_nonexistent', 'obs_unknown_tex'],
            sourceFactIds: ['fact_unknown'],
          },
        ],
        flexible: [],
      },
      photographyIntelligence: [
        {
          id: 'photo_orphan',
          aspect: 'lighting',
          relevantObservation: 'Bề mặt kim loại.',
          recommendation: 'Dùng đèn vòng.',
          reason: 'Tham chiếu sai.',
          status: 'PROPOSED',
          sourceObservationIds: ['obs_nonexistent'],
          sourceFactIds: [],
        },
      ],
    };

    const normalized = normalizeAndValidateProductIntelligenceV2({
      raw,
      allowedMediaIds: ['med_1'],
      canonicalFacts: [],
    });

    assert.equal(normalized.fidelityConstraints.locked.length, 1);
    assert.equal(normalized.fidelityConstraints.locked[0]!.id, 'lock_valid');
    assert.equal(normalized.photographyIntelligence.length, 0);
    assert.equal(normalized.diagnostics?.omittedDerivedCount, 2);
    assert.equal('extraBenignMetadata' in normalized, false);
  });

  it('PI-13: strictly rejects forbidden 5th-layer / Art Direction / campaign-generation keys', () => {
    const forbiddenCases = [
      { creativeOpportunities: ['Editorial botanical'] },
      { artDirection: { theme: 'botanical-editorial' } },
      { themeRecommendations: ['sculptural-luxury'] },
      { slogans: ['Glow every day'] },
    ];
    for (const extra of forbiddenCases) {
      assert.throws(
        () =>
          normalizeAndValidateProductIntelligenceV2({
            raw: {
              schemaVersion: 'product-intelligence.v2',
              productIdentity: { consistency: 'MATCH', consistencyNote: 'Khớp.', unknownFields: [] },
              visualDna: { observations: [], unknownAttributes: [] },
              fidelityConstraints: { locked: [], flexible: [] },
              photographyIntelligence: [],
              ...extra,
            },
            allowedMediaIds: ['med_1'],
            canonicalFacts: [],
          }),
        (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_CAPABILITY_INVALID_OUTPUT',
      );
    }
  });

  it('PI-14: actual V2 VLM prompt enforces Vietnamese output, untrusted-image-text safety, and detects French drift', () => {
    assert.match(PRODUCT_INTELLIGENCE_V2_SYSTEM_PROMPT, /Vietnamese/i);
    assert.match(PRODUCT_INTELLIGENCE_V2_SYSTEM_PROMPT, /untrusted product content/i);
    assert.match(PRODUCT_INTELLIGENCE_V2_SYSTEM_PROMPT, /STRICTLY EXCLUDE any 5th layer/i);

    const drift = detectProductIntelligenceLanguageDrift({
      schemaVersion: 'product-intelligence.v2',
      productIdentity: { consistency: 'MATCH', consistencyNote: 'Khớp.', unknownFields: [] },
      visualDna: {
        observations: [
          {
            id: 'obs_fr',
            group: 'packaging_anatomy',
            attribute: 'Chai',
            value: 'Bouteille en verre ambré avec compte-gouttes blanc',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_1', observation: 'test' }],
          },
        ],
        unknownAttributes: [],
      },
      fidelityConstraints: { locked: [], flexible: [] },
      photographyIntelligence: [],
    });
    assert.equal(drift.detected, true);
    assert.equal(drift.samples.length, 1);
  });

  it('evaluates derived consistency when source facts are corrected or rejected', () => {
    const fixture = makeMultiRefV2ProviderPayload();
    const aliasMap = new Map([
      ['img_1', 'med_1'],
      ['img_2', 'med_2'],
    ]);
    const intel = normalizeAndValidateProductIntelligenceV2({
      raw: fixture.intelligence,
      allowedMediaIds: ['med_1', 'med_2'],
      aliasMap,
      canonicalFacts: fixture.facts.map((f) => ({
        factId: f.factId,
        field: f.field as 'brand',
        origin: f.origin as 'OBSERVED',
      })),
    });

    const report = evaluateDerivedIntelligenceConsistency(
      intel,
      fixture.facts.map((f) => ({ factId: f.factId, field: f.field as 'brand' })),
      [
        { factId: 'fact_004', action: 'CORRECT', value: 'Chai nhựa mờ màu nâu' },
        { factId: 'fact_005', action: 'REJECT' },
      ],
    );

    assert.equal(report.hasAffectedItems, true);
    const lock1 = report.locked.find((c) => c.itemId === 'lock_01');
    assert.equal(lock1?.status, 'INVALIDATED_BY_REJECTION');
    const photo1 = report.photography.find((p) => p.itemId === 'photo_01');
    assert.equal(photo1?.status, 'STALE_DUE_TO_CORRECTION');
    const lock2 = report.locked.find((c) => c.itemId === 'lock_02');
    assert.equal(lock2?.status, 'VALID');
  });
});

describe('RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03 — Managed Provider Integration (VI-01..VI-08)', () => {
  it('VI-01, VI-04, VI-06, VI-08: 1 reference transmits 1 image in 1 request with max_tokens=2800 and returns validated V2 intelligence', async () => {
    const bytes1 = await makeSyntheticJpeg(1);
    const calls: { imageCount: number; maxTokens: number; model: string }[] = [];

    const transport: ConnectionTransport = {
      async request(_baseUrl, _key, _path, reqBody) {
        const body = reqBody as {
          model: string;
          max_tokens: number;
          messages: { content: unknown }[];
        };
        const userParts = Array.isArray(body.messages[1]?.content) ? body.messages[1]!.content : [];
        const imageCount = userParts.filter(
          (p: unknown) => Boolean(p && typeof p === 'object' && (p as Record<string, unknown>).type === 'image_url'),
        ).length;
        calls.push({ imageCount, maxTokens: body.max_tokens, model: body.model });

        const singlePayload = {
          facts: [
            {
              factId: 'fact_001',
              field: 'brand',
              value: 'Good Molecules',
              origin: 'OBSERVED',
              evidence: [{ mediaId: 'IMG_1', observation: 'Logo rõ trên nhãn.' }],
            },
            {
              factId: 'fact_002',
              field: 'container',
              value: 'Chai thủy tinh nâu hổ phách',
              origin: 'OBSERVED',
              evidence: [{ mediaId: 'IMG_1', observation: 'Thân chai trụ màu nâu.' }],
            },
          ],
          references: [
            {
              mediaId: 'IMG_1',
              roles: ['FRONT'],
              identityMatch: 'MATCH',
              quality: 'USABLE',
              evidence: [{ mediaId: 'IMG_1', observation: 'Ảnh chính diện rõ nét.' }],
            },
          ],
          missingFields: ['packaging'],
          intelligence: {
            schemaVersion: 'product-intelligence.v2',
            productIdentity: { consistency: 'MATCH', consistencyNote: 'Khớp thông tin đã nhập.', unknownFields: [] },
            visualDna: {
              observations: [
                {
                  id: 'obs_1',
                  group: 'geometry_silhouette',
                  attribute: 'Dáng chai',
                  value: 'Chai trụ gọn bo vai tròn.',
                  status: 'OBSERVED',
                  evidence: [{ mediaId: 'IMG_1', observation: 'Dáng chai trụ tròn.' }],
                  linkedFactId: 'fact_002',
                },
              ],
              unknownAttributes: ['Kết cấu sản phẩm'],
            },
            fidelityConstraints: {
              locked: [
                {
                  id: 'lock_1',
                  attribute: 'Dáng chai trụ',
                  requirement: 'Giữ nguyên dáng chai trụ tròn màu nâu.',
                  avoid: 'Đổi sang chai vuông.',
                  reason: 'Bảo toàn nhận diện sản phẩm.',
                  status: 'PROPOSED',
                  sourceObservationIds: ['obs_1'],
                  sourceFactIds: ['fact_002'],
                },
              ],
              flexible: [],
            },
            photographyIntelligence: [
              {
                id: 'photo_1',
                aspect: 'lighting',
                relevantObservation: 'Thân chai thủy tinh bóng dễ tạo điểm chói.',
                recommendation: 'Ưu tiên ánh sáng tán xạ mềm để giữ rõ nhãn.',
                reason: 'Tránh lóa trên nhãn mặt trước.',
                status: 'PROPOSED',
                sourceObservationIds: ['obs_1'],
                sourceFactIds: ['fact_002'],
              },
            ],
          },
        };

        return {
          status: 200,
          body: {
            id: 'chatcmpl-v2-single',
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(singlePayload) } }],
            usage: { prompt_tokens: 1580, completion_tokens: 920 },
          },
        };
      },
    };

    const managed = withManagedDesign(new MockDesignAiCapabilities(), makeServiceStub(), transport);
    const input = makeUnderstandingInput(['med_single_1'], [bytes1]);
    const res = await managed.understandProduct(
      input,
      [{ attachmentId: 'att_1', mime: 'image/jpeg', sha256: input.references[0]!.sha256, bytes: bytes1 }],
      { jobId: 'job_v2_1', ownerScope: 'proj_1' },
    );

    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.imageCount, 1);
    assert.equal(calls[0]!.maxTokens, 2800);
    assert.equal(calls[0]!.model, 'qwen/qwen3.8-27b');
    assert.equal(res.intelligence?.schemaVersion, 'product-intelligence.v2');
    assert.equal(res.intelligence?.visualDna.observations[0]!.evidence[0]!.mediaId, 'med_single_1');
  });

  it('VI-02, VI-04, VI-06: 2 references transmit 2 images in 1 request and remap IMG_1/IMG_2 aliases cleanly', async () => {
    const b1 = await makeSyntheticJpeg(2);
    const b2 = await makeSyntheticJpeg(3);
    let imageCount = 0;
    let requestCount = 0;

    const transport: ConnectionTransport = {
      async request(_baseUrl, _key, _path, reqBody) {
        requestCount += 1;
        const body = reqBody as { messages: { content: unknown }[] };
        const userParts = Array.isArray(body.messages[1]?.content) ? body.messages[1]!.content : [];
        imageCount = userParts.filter(
          (p: unknown) => Boolean(p && typeof p === 'object' && (p as Record<string, unknown>).type === 'image_url'),
        ).length;
        return {
          status: 200,
          body: {
            id: 'chatcmpl-v2-two',
            choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(makeMultiRefV2ProviderPayload()) } }],
            usage: { prompt_tokens: 2910, completion_tokens: 1410 },
          },
        };
      },
    };

    const managed = withManagedDesign(new MockDesignAiCapabilities(), makeServiceStub(), transport);
    const input = makeUnderstandingInput(['med_1', 'med_2'], [b1, b2]);
    const res = await managed.understandProduct(
      input,
      [
        { attachmentId: 'att_1', mime: 'image/jpeg', sha256: input.references[0]!.sha256, bytes: b1 },
        { attachmentId: 'att_2', mime: 'image/jpeg', sha256: input.references[1]!.sha256, bytes: b2 },
      ],
      { jobId: 'job_v2_2', ownerScope: 'proj_1' },
    );

    assert.equal(requestCount, 1);
    assert.equal(imageCount, 2);
    assert.equal(res.intelligence?.schemaVersion, 'product-intelligence.v2');
    assert.equal(res.intelligence?.visualDna.observations[0]!.evidence[0]!.mediaId, 'med_1');
    assert.equal(res.intelligence?.visualDna.observations[1]!.evidence[0]!.mediaId, 'med_2');
  });

  it('VI-05 & VI-07: preserves retryable HTTP 429 classification and rejects invalid V2 structured output without fabricating success', async () => {
    const b1 = await makeSyntheticJpeg(4);
    const input = makeUnderstandingInput(['med_1'], [b1]);
    const bins = [{ attachmentId: 'att_1', mime: 'image/jpeg' as const, sha256: input.references[0]!.sha256, bytes: b1 }];

    // VI-05: Retryable 429 preserved
    const rateLimitTransport: ConnectionTransport = {
      async request() {
        return {
          status: 429,
          headers: { 'x-ratelimit-limit-tokens': '8000', 'x-ratelimit-remaining-tokens': '0' },
          body: { error: { code: 'rate_limit_exceeded', message: 'Rate limit reached' } },
        };
      },
    };
    const managedRateLimited = withManagedDesign(new MockDesignAiCapabilities(), makeServiceStub(), rateLimitTransport);
    await assert.rejects(
      () => managedRateLimited.understandProduct(input, bins, { jobId: 'job_429', ownerScope: 'proj_1' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'RATE_LIMIT' && err.retryable === true,
    );

    // VI-07: Invalid V2 payload with forbidden Art Direction field rejected cleanly
    const badOutputTransport: ConnectionTransport = {
      async request() {
        return {
          status: 200,
          body: {
            id: 'chatcmpl-v2-invalid',
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    facts: [],
                    references: [
                      {
                        mediaId: 'IMG_1',
                        roles: ['FRONT'],
                        identityMatch: 'MATCH',
                        quality: 'USABLE',
                        evidence: [{ mediaId: 'IMG_1', observation: 'ok' }],
                      },
                    ],
                    missingFields: [],
                    intelligence: {
                      schemaVersion: 'product-intelligence.v2',
                      artDirection: { theme: 'botanical-editorial' },
                    },
                  }),
                },
              },
            ],
          },
        };
      },
    };
    const managedInvalid = withManagedDesign(new MockDesignAiCapabilities(), makeServiceStub(), badOutputTransport);
    await assert.rejects(
      () => managedInvalid.understandProduct(input, bins, { jobId: 'job_bad', ownerScope: 'proj_1' }),
      (err: unknown) => err instanceof DesignCapabilityError && err.category === 'BAD_OUTPUT' && err.retryable === false,
    );
  });
});
