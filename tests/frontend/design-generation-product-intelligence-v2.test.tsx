/**
 * RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03
 * Frontend four-layer Review UI, Evidence Inspector, advisory progress, legacy V1 fallback,
 * theme token preservation, and live derived-consistency tests (UI-01..UI-12).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type {
  DesignCampaignDto,
  DesignDecisionDto,
  DesignProductIntelligenceDto,
} from '@/api/design-generation';
import { LiveFactReview } from '@/features/design-generation/ui/LiveFactReview';
import {
  CELR_ATTRIBUTE_DISPLAY_LABELS,
  computeReviewProgress,
  formatCelrAttributeLabel,
  formatCelrEvidenceText,
  resolveTechnicalAttributeKey,
} from '@/features/design-generation/ui/review/product-review-model';

const NOW = '2026-12-20T16:30:00.000Z';

const REFS: DesignCampaignDto['references'] = [
  {
    id: 'med_1',
    projectId: 'proj_1',
    productId: 'prod_1',
    role: 'hero',
    mediaType: 'image/jpeg',
    sizeBytes: 42000,
    sha256: 'a'.repeat(64),
    originalFilename: 'serum036.jpg',
    createdAt: NOW,
  },
  {
    id: 'med_2',
    projectId: 'proj_1',
    productId: 'prod_1',
    role: 'gallery',
    mediaType: 'image/jpeg',
    sizeBytes: 41000,
    sha256: 'b'.repeat(64),
    originalFilename: 'serum035.jpg',
    createdAt: NOW,
  },
];

const ANALYSIS: NonNullable<DesignCampaignDto['analysis']> = {
  id: 'an_v2_ui_1',
  sourceDraftRevision: 2,
  identityDigest: 'c'.repeat(64),
  facts: [
    {
      factId: 'fact_brand',
      field: 'brand',
      value: 'Good Molecules',
      origin: 'OBSERVED',
      evidence: [{ mediaId: 'med_1', observation: 'Logo Good Molecules trên nhãn vàng.' }],
    },
    {
      factId: 'fact_container',
      field: 'container',
      value: 'Chai thủy tinh trụ màu nâu hổ phách',
      origin: 'OBSERVED',
      evidence: [{ mediaId: 'med_1', observation: 'Thân chai trụ màu nâu bóng.' }],
    },
    {
      factId: 'fact_cap',
      field: 'cap',
      value: 'Nắp trắng kèm ống nhỏ giọt',
      origin: 'OBSERVED',
      evidence: [{ mediaId: 'med_2', observation: 'Đầu nhỏ giọt trắng ở góc phụ.' }],
    },
  ],
  missingFields: ['packaging'],
};

/** DETERMINISTIC TEST FIXTURE — NOT REAL VLM INFERENCE */
const INTELLIGENCE_V2: DesignProductIntelligenceDto = {
  schemaVersion: 'product-intelligence.v2',
  campaignId: 'camp_1',
  analysisId: 'an_v2_ui_1',
  productIdentity: {
    consistency: 'MATCH',
    consistencyNote: 'Nhãn ảnh khớp hoàn toàn với Good Molecules Discoloration Correcting Serum.',
    visibleLabelText: 'GOOD MOLECULES · DISCOLORATION CORRECTING SERUM',
    visibleVolume: '30 mL / 1 fl oz',
    unknownFields: ['ingredients'],
  },
  visualDna: {
    observations: [
      {
        id: 'obs_geom',
        group: 'geometry_silhouette',
        attribute: 'Hình dáng chai',
        value: 'Chai trụ gọn bo vai tròn với cổ hẹp.',
        status: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Hình khối chai trụ rõ ràng.' }],
        linkedFactId: 'fact_container',
      },
      {
        id: 'obs_cap',
        group: 'packaging_anatomy',
        attribute: 'Cụm nắp nhỏ giọt',
        value: 'Nắp vặn trắng gắn đầu bóp nhỏ giọt.',
        status: 'OBSERVED',
        evidence: [{ mediaId: 'med_2', observation: 'Đầu nhỏ giọt rõ ở ảnh phụ.' }],
        linkedFactId: 'fact_cap',
      },
    ],
    unknownAttributes: ['Kết cấu tinh chất (chỉ thấy chai đóng kín)'],
  },
  fidelityConstraints: {
    locked: [
      {
        id: 'lock_cap',
        attribute: 'Cụm nắp nhỏ giọt',
        requirement: 'Giữ nguyên cấu trúc nắp trắng và ống nhỏ giọt.',
        avoid: 'Thay bằng vòi nhấn pump.',
        reason: 'Đặc trưng nhận diện cấu trúc cốt lõi của chai serum.',
        status: 'PROPOSED',
        sourceObservationIds: ['obs_cap'],
        sourceFactIds: ['fact_cap'],
      },
    ],
    flexible: [
      {
        id: 'flex_angle',
        attribute: 'Góc đặt sản phẩm',
        guidance: 'Có thể xoay nhẹ góc chính diện khi vẫn giữ nguyên mặt nhãn.',
        condition: 'Không suy diễn mặt sau chưa thấy.',
        reason: 'Không làm thay đổi nhận diện sản phẩm.',
        status: 'PROPOSED',
        sourceObservationIds: ['obs_geom'],
        sourceFactIds: ['fact_container'],
      },
    ],
  },
  photographyIntelligence: [
    {
      id: 'photo_refl',
      aspect: 'reflection_management',
      relevantObservation: 'Thân chai bóng màu nâu dễ tạo điểm lóa dọc.',
      recommendation: 'Ưu tiên ánh sáng tán xạ mềm để kiểm soát phản xạ trên thân chai.',
      reason: 'Giữ chữ trên nhãn luôn sắc nét và dễ đọc.',
      status: 'PROPOSED',
      sourceObservationIds: ['obs_geom'],
      sourceFactIds: ['fact_container'],
    },
  ],
};

afterEach(() => cleanup());

describe('RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03 — Four-Layer Review UI (UI-01..UI-12)', () => {
  it('UI-01, UI-02, UI-05, UI-06, UI-07, UI-11: renders 4 collapsible groups, advisory photography badges, non-inflated progress, non-blocking unknowns, and theme tokens', () => {
    const onChange = vi.fn();
    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={INTELLIGENCE_V2}
        references={REFS}
        decisions={[]}
        change={onChange}
        busy={false}
        mediaStates={{
          med_1: { loading: false, objectUrl: 'blob:serum036' },
          med_2: { loading: false, objectUrl: 'blob:serum035' },
        }}
      />,
    );

    const section = screen.getByTestId('design-fact-review');
    expect(section).toHaveAttribute('data-intelligence-version', 'product-intelligence.v2');
    // UI-11: semantic theme classes preserved
    expect(section.className).toContain('bg-card');
    expect(section.className).toContain('border-border');

    // UI-01: all 4 groups rendered
    const g1 = screen.getByTestId('attribute-group-identity');
    const g2 = screen.getByTestId('attribute-group-visual');
    const g3 = screen.getByTestId('attribute-group-fidelity');
    const g4 = screen.getByTestId('attribute-group-photography');
    expect(within(g1).getByText('Nhận diện sản phẩm')).toBeInTheDocument();
    expect(within(g2).getByText('Nhận diện thị giác')).toBeInTheDocument();
    expect(within(g3).getByText('Yếu tố cần bảo toàn')).toBeInTheDocument();
    expect(within(g4).getByText('Phân tích nhiếp ảnh')).toBeInTheDocument();

    // UI-05: advisory badges clearly communicated
    expect(within(g3).getByText('Đề xuất bảo toàn')).toBeInTheDocument();
    expect(within(g4).getByText('Khuyến nghị tham khảo')).toBeInTheDocument();

    // UI-06 & UI-07: mandatory review progress counts ONLY 3 canonical facts (ignores 1 photo rec, 2 constraints, unknowns)
    expect(screen.getByTestId('product-review-progress')).toHaveTextContent('0/3 mục');
    const progressWithAllFacts = computeReviewProgress(ANALYSIS, [
      { factId: 'fact_brand', action: 'ACCEPT' },
      { factId: 'fact_container', action: 'ACCEPT' },
      { factId: 'fact_cap', action: 'ACCEPT' },
    ]);
    expect(progressWithAllFacts.complete).toBe(true);
    expect(progressWithAllFacts.total).toBe(3);

    // UI-02: collapse & re-expand photography group
    const photoTrigger = within(g4).getByRole('button', { name: /Phân tích nhiếp ảnh/i });
    expect(within(g4).getByTestId('photography-row-photo_refl')).toBeVisible();
    fireEvent.click(photoTrigger);
    expect(within(g4).queryByTestId('photography-row-photo_refl')).toBeNull();
    fireEvent.click(photoTrigger);
    expect(within(g4).getByTestId('photography-row-photo_refl')).toBeVisible();
  });

  it('UI-03 & UI-04: Evidence Inspector displays actual image for Visual DNA and supporting source observations for derived constraints & photography', () => {
    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={INTELLIGENCE_V2}
        references={REFS}
        decisions={[]}
        change={vi.fn()}
        busy={false}
        mediaStates={{
          med_1: { loading: false, objectUrl: 'blob:serum036' },
          med_2: { loading: false, objectUrl: 'blob:serum035' },
        }}
      />,
    );

    const inspector = screen.getByTestId('product-evidence-inspector');

    // UI-03: select Visual DNA observation -> shows actual image + observation evidence
    fireEvent.click(screen.getByTestId('visual-dna-select-obs_cap'));
    expect(within(inspector).getByTestId('inspector-visual-dna-state')).toBeInTheDocument();
    expect(within(inspector).getByTestId('inspector-evidence-image')).toHaveAttribute('src', 'blob:serum035');
    expect(within(inspector).getByText(/Đầu nhỏ giọt rõ ở ảnh phụ/)).toBeInTheDocument();

    // UI-04: select Fidelity Constraint -> shows derived badge + supporting observations + reference image
    fireEvent.click(screen.getByTestId('fidelity-locked-select-lock_cap'));
    expect(within(inspector).getByTestId('inspector-derived-state')).toBeInTheDocument();
    expect(within(inspector).getByTestId('inspector-provenance-badge')).toHaveTextContent('Đề xuất bảo toàn');
    expect(within(inspector).getByTestId('inspector-supporting-observations')).toHaveTextContent('Nắp vặn trắng gắn đầu bóp nhỏ giọt.');
    expect(within(inspector).getByTestId('inspector-evidence-image')).toHaveAttribute('src', 'blob:serum035');

    // UI-04: select Photography Recommendation -> shows advisory provenance + non-direct-observation disclaimer
    fireEvent.click(screen.getByTestId('photography-select-photo_refl'));
    expect(within(inspector).getByTestId('inspector-provenance-badge')).toHaveTextContent('Khuyến nghị nhiếp ảnh · Tham khảo');
    expect(within(inspector).getByText(/không phải thông số đo trực tiếp từ ảnh/i)).toBeInTheDocument();
    expect(within(inspector).getByTestId('inspector-supporting-observations')).toHaveTextContent('Chai trụ gọn bo vai tròn với cổ hẹp.');
  });

  it('UI-08: legacy V1 campaign renders compatible legacy groups without empty or fabricated V2 sections', () => {
    const legacyV1: DesignProductIntelligenceDto = {
      schemaVersion: 'product-intelligence.v1',
      campaignId: 'camp_legacy',
      analysisId: 'an_v2_ui_1',
      productIdentity: null,
      visualDna: null,
      fidelityConstraints: null,
      photographyIntelligence: null,
    };
    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={legacyV1}
        references={REFS}
        decisions={[]}
        change={vi.fn()}
        busy={false}
      />,
    );

    expect(screen.getByTestId('design-fact-review')).toHaveAttribute('data-intelligence-version', 'product-intelligence.v1');
    expect(screen.getByTestId('attribute-group-identity')).toBeInTheDocument();
    expect(screen.getByTestId('attribute-group-visual')).toBeInTheDocument();
    expect(screen.queryByTestId('attribute-group-fidelity')).toBeNull();
    expect(screen.queryByTestId('attribute-group-photography')).toBeNull();
  });

  it('UI-09, UI-10, UI-12: correcting or rejecting a source observation immediately flags dependent constraints and photography recommendations as stale/invalidated while keeping confirmation functional', () => {
    const decisions: DesignDecisionDto[] = [
      { factId: 'fact_brand', action: 'ACCEPT' },
      { factId: 'fact_container', action: 'CORRECT', value: 'Chai nhựa nâu mờ' },
      { factId: 'fact_cap', action: 'REJECT' },
    ];
    const onChange = vi.fn();

    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={INTELLIGENCE_V2}
        references={REFS}
        decisions={decisions}
        change={onChange}
        busy={false}
        mediaStates={{
          med_1: { loading: false, objectUrl: 'blob:serum036' },
          med_2: { loading: false, objectUrl: 'blob:serum035' },
        }}
      />,
    );

    // Mandatory progress still reaches 3/3 (confirmation CTA ready)
    expect(screen.getByTestId('product-review-progress')).toHaveTextContent('3/3 mục');
    expect(screen.getByTestId('product-review-progress')).toHaveTextContent('Hoàn tất');

    // Dependent locked constraint on rejected fact_cap is invalidated
    expect(screen.getByTestId('fidelity-locked-row-lock_cap')).toHaveAttribute(
      'data-consistency',
      'INVALIDATED_BY_REJECTION',
    );
    expect(screen.getByTestId('derived-warning-lock_cap')).toHaveTextContent('Không còn hiệu lực');

    // Dependent photography recommendation on corrected fact_container is stale
    expect(screen.getByTestId('photography-row-photo_refl')).toHaveAttribute(
      'data-consistency',
      'STALE_DUE_TO_CORRECTION',
    );
    expect(screen.getByTestId('derived-warning-photo_refl')).toHaveTextContent('Cần xem lại (nguồn đã sửa)');

    // Clicking the stale photography recommendation shows the warning callout inside Evidence Inspector
    fireEvent.click(screen.getByTestId('photography-select-photo_refl'));
    expect(screen.getByTestId('inspector-derived-warning')).toHaveTextContent(/đã được chỉnh sửa/i);
  });

  it('PU04–PU07: renders a synthetic V2.1 CELR-assembled four-layer fixture with unknowns, inspector dependency resolution, and derived invalidation on correction', () => {
    const celrAssembledV21: DesignProductIntelligenceDto = {
      schemaVersion: 'product-intelligence.v2',
      campaignId: 'camp_v21_celr',
      analysisId: 'an_v2_ui_1',
      productIdentity: {
        consistency: 'MATCH',
        consistencyNote:
          "Thương hiệu 'Good Molecules' và tên sản phẩm 'Discoloration Correcting Serum' hiển thị trên ảnh khớp với thông tin bạn đã nhập. Lưu ý kiểm tra dung tích trên nhãn gốc (10 ML / 1 FL OZ).",
        visibleLabelText: 'GOOD MOLECULES · DISCOLORATION CORRECTING SERUM',
        visibleVolume: '10 ML / 1 FL OZ',
        unknownFields: ['volume_unit_consistency_review'],
      },
      visualDna: {
        observations: [
          {
            id: 'o1',
            group: 'geometry_silhouette',
            attribute: 'Hình dáng & tỷ lệ chai/lọ',
            value: 'Chai trụ thấp màu hổ phách, vai bo tròn',
            status: 'OBSERVED',
            linkedFactId: 'fact_container',
            evidence: [{ mediaId: 'med_1', observation: 'Chai trụ thấp màu hổ phách, vai bo tròn' }],
          },
          {
            id: 'o3',
            group: 'packaging_anatomy',
            attribute: 'Nắp & đầu lấy sản phẩm',
            value: 'Nắp nhỏ giọt trắng đầu tròn',
            status: 'OBSERVED',
            linkedFactId: 'fact_cap',
            evidence: [{ mediaId: 'med_2', observation: 'Nắp nhỏ giọt trắng đầu tròn' }],
          },
        ],
        unknownAttributes: ['liquid_color', 'product_texture'],
      },
      fidelityConstraints: {
        locked: [
          {
            id: 'f1',
            attribute: 'Dáng chai & nắp dropper',
            requirement: 'Giữ nguyên chai trụ hổ phách và nắp dropper trắng',
            avoid: 'Đổi sang vòi pump',
            reason: 'Dựa trên đặc trưng đã quan sát (o1, o3).',
            status: 'PROPOSED',
            sourceObservationIds: ['o1', 'o3'],
            sourceFactIds: ['fact_container', 'fact_cap'],
          },
        ],
        flexible: [
          {
            id: 'f2',
            attribute: 'Nền chụp',
            guidance: 'Có thể dùng nền đá sáng trung tính',
            condition: 'Không lấn màu nhãn vàng',
            reason: 'Nền linh hoạt.',
            status: 'PROPOSED',
            sourceObservationIds: ['o1'],
            sourceFactIds: ['fact_container'],
          },
        ],
      },
      photographyIntelligence: [
        {
          id: 'p1',
          aspect: 'reflection_management',
          relevantObservation: 'Hình dáng & tỷ lệ chai/lọ: Chai trụ thấp màu hổ phách, vai bo tròn',
          recommendation: 'Dùng nguồn sáng khuếch tán tạo vệt sáng dọc gọn',
          reason: 'Hạn chế lóa trên thân chai thủy tinh cong',
          status: 'PROPOSED',
          sourceObservationIds: ['o1'],
          sourceFactIds: ['fact_container'],
        },
      ],
    };

    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={celrAssembledV21}
        references={REFS}
        decisions={[
          { factId: 'fact_brand', action: 'ACCEPT' },
          { factId: 'fact_container', action: 'CORRECT', value: 'Chai vuông' },
          { factId: 'fact_cap', action: 'ACCEPT' },
        ]}
        change={vi.fn()}
        busy={false}
        mediaStates={{
          med_1: { loading: false, objectUrl: 'blob:serum036' },
          med_2: { loading: false, objectUrl: 'blob:serum035' },
        }}
      />,
    );

    // PU04: All 4 layers render
    expect(screen.getByTestId('attribute-group-identity')).toBeInTheDocument();
    expect(screen.getByTestId('attribute-group-visual')).toBeInTheDocument();
    expect(screen.getByTestId('attribute-group-fidelity')).toBeInTheDocument();
    expect(screen.getByTestId('attribute-group-photography')).toBeInTheDocument();

    // PU05: Unknown attributes render localized Vietnamese labels honestly and do not block mandatory confirmation progress
    expect(screen.getByTestId('visual-dna-unknowns')).toHaveTextContent(
      'Màu dung dịch bên trong, Kết cấu sản phẩm',
    );
    expect(screen.getByTestId('visual-dna-unknowns').textContent ?? '').not.toContain('liquid_color');
    expect(screen.getByTestId('visual-dna-unknowns').textContent ?? '').not.toContain('product_texture');
    expect(screen.getByTestId('product-review-progress')).toHaveTextContent('3/3 mục');

    // PU06 + PU07: Evidence Inspector resolves CELR observation dependency and flags stale derived item on correction
    fireEvent.click(screen.getByTestId('fidelity-locked-select-f1'));
    const inspector = screen.getByTestId('product-evidence-inspector');
    expect(within(inspector).getByTestId('inspector-supporting-observations')).toHaveTextContent(
      'Chai trụ thấp màu hổ phách, vai bo tròn',
    );
    expect(within(inspector).getByTestId('inspector-evidence-image')).toHaveAttribute('src', 'blob:serum036');
    expect(screen.getByTestId('fidelity-locked-row-f1')).toHaveAttribute(
      'data-consistency',
      'STALE_DUE_TO_CORRECTION',
    );
    // Internal observation IDs (o1, o3) are replaced with human-readable labels in both row and inspector
    expect(screen.getByTestId('fidelity-locked-row-f1').textContent ?? '').not.toMatch(/\bo[13]\b/);
    expect(inspector.textContent ?? '').not.toMatch(/\bo[13]\b/);
  });

  it('RECUT-DG-CELR-LOCALIZATION-02: localizes all Step 1 Review Panel CELR labels, replaces/omits internal observation IDs (o2, o4, o5, o9), and preserves selection, dismissal, confirmation & evidence linkage', () => {
    // 1. Verify centralized registry & helpers directly
    expect(CELR_ATTRIBUTE_DISPLAY_LABELS.container_color).toBe('Màu sắc thân chai');
    expect(CELR_ATTRIBUTE_DISPLAY_LABELS.cap_applicator).toBe('Nắp chai và dụng cụ lấy sản phẩm');
    expect(CELR_ATTRIBUTE_DISPLAY_LABELS.label_text).toBe('Nội dung trên nhãn');
    expect(CELR_ATTRIBUTE_DISPLAY_LABELS.color_palette).toBe('Bảng màu sản phẩm');
    expect(formatCelrAttributeLabel('color_palette')).toBe('Bảng màu sản phẩm');
    expect(resolveTechnicalAttributeKey('unknown_raw_key', 'Thuộc tính sản phẩm')).toBe('Thuộc tính sản phẩm');
    expect(formatCelrAttributeLabel('viscosity', 'Đặc trưng cần bảo toàn')).toBe('Đặc trưng cần bảo toàn');

    const rawCelrIntelligence: DesignProductIntelligenceDto = {
      schemaVersion: 'product-intelligence.v2',
      campaignId: 'camp_loc_02',
      analysisId: 'an_v2_ui_1',
      productIdentity: {
        consistency: 'MATCH',
        consistencyNote: 'Nhãn ảnh khớp với IMAGE MD Restoring Power-C Serum.',
        visibleLabelText: 'IMAGE MD RESTORING POWER-C SERUM',
        visibleVolume: '30 mL',
        unknownFields: ['opacity'],
      },
      visualDna: {
        observations: [
          {
            id: 'o2',
            group: 'color_identity',
            attribute: 'container_color',
            value: 'Thân chai thủy tinh màu nâu hổ phách đậm.',
            status: 'OBSERVED',
            linkedFactId: 'fact_container',
            evidence: [{ mediaId: 'med_1', observation: 'Màu thủy tinh nâu hổ phách rõ nét.' }],
          },
          {
            id: 'o4',
            group: 'packaging_anatomy',
            attribute: 'cap_applicator',
            value: 'Nắp vặn đen kết hợp ống nhỏ giọt thủy tinh.',
            status: 'OBSERVED',
            linkedFactId: 'fact_cap',
            evidence: [{ mediaId: 'med_2', observation: 'Nắp nhỏ giọt rõ ở ảnh góc nghiêng.' }],
          },
          {
            id: 'o5',
            group: 'label_anatomy',
            attribute: 'label_text',
            value: 'Nhãn xanh cobalt in rõ IMAGE MD Restoring Power-C Serum.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_1', observation: 'Chữ in sắc nét trên mặt trước nhãn.' }],
          },
          {
            id: 'o6',
            group: 'color_identity',
            attribute: 'color_palette',
            value: 'Nâu hổ phách, xanh cobalt và chữ trắng.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_1', observation: 'Tông màu đối lập rõ giữa nhãn và chai.' }],
          },
          {
            id: 'o7',
            group: 'material_appearance',
            attribute: 'unmapped_surface_token',
            value: 'Bề mặt thủy tinh phản chiếu ánh sáng nhẹ.',
            status: 'OBSERVED',
            evidence: [{ mediaId: 'med_1', observation: 'Ánh phản xạ dọc thân chai.' }],
          },
        ],
        unknownAttributes: ['liquid_color', 'product_texture', 'opacity'],
      },
      fidelityConstraints: {
        locked: [
          {
            id: 'f_color',
            attribute: 'container_color',
            requirement: 'Giữ nguyên màu nâu hổ phách đặc trưng của thân chai.',
            avoid: 'Không chuyển sang chai trong suốt hoặc đổi tông màu.',
            reason: 'Dựa trên đặc trưng đã quan sát (o2).',
            status: 'PROPOSED',
            sourceObservationIds: ['o2'],
            sourceFactIds: ['fact_container'],
          },
          {
            id: 'f_cap',
            attribute: 'cap_applicator',
            requirement: 'Giữ nguyên cụm nắp vặn và đầu ống nhỏ giọt.',
            avoid: 'Không thay thế bằng đầu xịt hoặc vòi nhấn.',
            reason: 'Dựa trên đặc trưng đã quan sát (o4).',
            status: 'PROPOSED',
            sourceObservationIds: ['o4'],
            sourceFactIds: ['fact_cap'],
          },
          {
            id: 'f_label',
            attribute: 'label_text',
            requirement: 'Giữ đúng chữ in trên nhãn chính không sai chính tả.',
            avoid: 'Không làm mờ hoặc biến dạng tên sản phẩm.',
            reason: 'Dựa trên đặc trưng đã quan sát (o5, o9).',
            status: 'PROPOSED',
            sourceObservationIds: ['o5', 'o9'],
            sourceFactIds: [],
          },
          {
            id: 'f_palette',
            attribute: 'color_palette',
            requirement: 'Giữ cân bằng bảng màu nâu hổ phách và xanh cobalt.',
            avoid: 'Không đổi sang bảng màu pastel khác.',
            reason: 'Dựa trên đặc trưng đã quan sát (o2, o6).',
            status: 'PROPOSED',
            sourceObservationIds: ['o2', 'o6'],
            sourceFactIds: [],
          },
          {
            id: 'f_unknown',
            attribute: 'custom_internal_constraint',
            requirement: 'Giữ nguyên tỉ lệ chi tiết cổ chai.',
            avoid: 'Không làm méo cổ chai.',
            reason: 'Dựa trên đặc trưng đã quan sát (o9).',
            status: 'PROPOSED',
            sourceObservationIds: ['o9'],
            sourceFactIds: [],
          },
        ],
        flexible: [
          {
            id: 'flex_raw',
            attribute: 'unmappedFlexKey',
            guidance: 'Có thể điều chỉnh phông nền theo chủ đề chiến dịch.',
            condition: 'Không che khuất đặc trưng o5 trên mặt nhãn.',
            reason: 'Dựa trên đặc trưng đã quan sát (o5).',
            status: 'PROPOSED',
            sourceObservationIds: ['o5'],
            sourceFactIds: [],
          },
        ],
      },
      photographyIntelligence: [
        {
          id: 'photo_1',
          aspect: 'reflection_management',
          relevantObservation: 'Quan sát o2 cho thấy thân chai thủy tinh dễ phản sáng.',
          recommendation: 'Sử dụng ánh sáng mềm khuếch tán để tránh lóa.',
          reason: 'Bảo toàn chi tiết theo (o2, o5).',
          status: 'PROPOSED',
          sourceObservationIds: ['o2', 'o5'],
          sourceFactIds: ['fact_container'],
        },
      ],
    };

    expect(
      formatCelrEvidenceText(
        'Dựa trên đặc trưng đã quan sát (o2, o4, o5).',
        rawCelrIntelligence.visualDna?.observations,
        ['o2', 'o4', 'o5'],
      ),
    ).toBe(
      'Dựa trên đặc trưng đã quan sát (Màu sắc thân chai, Nắp chai và dụng cụ lấy sản phẩm, Nội dung trên nhãn).',
    );
    expect(
      formatCelrEvidenceText(
        'Dựa trên đặc trưng đã quan sát (o9).',
        rawCelrIntelligence.visualDna?.observations,
        ['o9'],
      ),
    ).toBe('Dựa trên đặc trưng đã quan sát.');

    const onChange = vi.fn();
    render(
      <LiveFactReview
        analysis={ANALYSIS}
        intelligence={rawCelrIntelligence}
        references={REFS}
        decisions={[
          { factId: 'fact_brand', action: 'ACCEPT' },
          { factId: 'fact_container', action: 'ACCEPT' },
          { factId: 'fact_cap', action: 'ACCEPT' },
        ]}
        change={onChange}
        busy={false}
        mediaStates={{
          med_1: { loading: false, objectUrl: 'blob:serum036' },
          med_2: { loading: false, objectUrl: 'blob:serum035' },
        }}
      />,
    );

    const reviewPanel = screen.getByTestId('design-fact-review');
    const fidelityGroup = screen.getByTestId('attribute-group-fidelity');
    const fidelityText = fidelityGroup.textContent ?? '';
    const fullText = reviewPanel.textContent ?? '';

    // 2. All four required labels render in Vietnamese inside "Yếu tố cần bảo toàn"
    expect(screen.getByTestId('fidelity-locked-row-f_color')).toHaveTextContent('Màu sắc thân chai');
    expect(screen.getByTestId('fidelity-locked-row-f_cap')).toHaveTextContent(
      'Nắp chai và dụng cụ lấy sản phẩm',
    );
    expect(screen.getByTestId('fidelity-locked-row-f_label')).toHaveTextContent('Nội dung trên nhãn');
    expect(screen.getByTestId('fidelity-locked-row-f_palette')).toHaveTextContent('Bảng màu sản phẩm');

    // 3. Unknown technical keys use strict Vietnamese fallbacks
    expect(screen.getByTestId('fidelity-locked-row-f_unknown')).toHaveTextContent(
      'Đặc trưng cần bảo toàn',
    );
    expect(screen.getByTestId('fidelity-flexible-row-flex_raw')).toHaveTextContent(
      'Yếu tố linh hoạt theo bối cảnh',
    );
    expect(screen.getByTestId('visual-dna-row-o7')).toHaveTextContent('Bề mặt & chất liệu');
    expect(screen.getByTestId('visual-dna-unknowns')).toHaveTextContent(
      'Màu dung dịch bên trong, Kết cấu sản phẩm, Thuộc tính chưa xác định',
    );

    // 4. Internal observation IDs replaced with human-readable descriptions or omitted cleanly
    expect(screen.getByTestId('fidelity-locked-row-f_color')).toHaveTextContent(
      'Dựa trên đặc trưng đã quan sát (Màu sắc thân chai).',
    );
    expect(screen.getByTestId('fidelity-locked-row-f_palette')).toHaveTextContent(
      'Dựa trên đặc trưng đã quan sát (Màu sắc thân chai, Bảng màu sản phẩm).',
    );
    expect(screen.getByTestId('fidelity-locked-row-f_unknown')).toHaveTextContent(
      'Dựa trên đặc trưng đã quan sát.',
    );

    // 5. ZERO raw CELR attribute identifiers or raw internal observation IDs exposed anywhere in Step 1 Review Panel
    for (const rawToken of [
      'container_color',
      'cap_applicator',
      'label_text',
      'color_palette',
      'liquid_color',
      'product_texture',
      'unmapped_surface_token',
      'custom_internal_constraint',
      'unmappedFlexKey',
      'opacity',
    ]) {
      expect(fullText).not.toContain(rawToken);
      expect(fidelityText).not.toContain(rawToken);
    }
    expect(fullText).not.toMatch(/\bo[245679]\b/);

    // 6. Constraint selection, dismissal, confirmation progress, and Evidence Inspector linkage remain intact
    fireEvent.click(screen.getByTestId('fidelity-locked-select-f_cap'));
    expect(screen.getByTestId('fidelity-locked-row-f_cap')).toHaveAttribute('data-selected', 'true');
    const inspector = screen.getByTestId('product-evidence-inspector');
    expect(inspector).toHaveTextContent('Nắp chai và dụng cụ lấy sản phẩm');
    expect(within(inspector).getByTestId('inspector-supporting-observations')).toHaveTextContent(
      'Nắp vặn đen kết hợp ống nhỏ giọt thủy tinh.',
    );
    expect(within(inspector).getByTestId('inspector-evidence-image')).toHaveAttribute(
      'src',
      'blob:serum035',
    );
    expect(inspector.textContent ?? '').not.toContain('cap_applicator');
    expect(inspector.textContent ?? '').not.toMatch(/\bo[245679]\b/);

    // Toggle dismiss on locked constraint preserves interactive behavior
    const toggleBtn = screen.getByTestId('fidelity-locked-toggle-f_cap');
    expect(toggleBtn).toHaveTextContent('Bỏ qua');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveTextContent('Giữ lại');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveTextContent('Bỏ qua');

    // Selecting a Visual DNA observation updates inspector with localized label and no raw keys
    fireEvent.click(screen.getByTestId('visual-dna-select-o6'));
    expect(inspector).toHaveTextContent('Bảng màu sản phẩm');
    expect(inspector.textContent ?? '').not.toContain('color_palette');

    // Selecting a fact and confirming decision still fires change callback with canonical factId
    fireEvent.click(screen.getByTestId('fact-accept-fact_brand'));
    expect(onChange).toHaveBeenCalled();
    expect(screen.getByTestId('product-review-progress')).toHaveTextContent('3/3 mục');
  });
});
