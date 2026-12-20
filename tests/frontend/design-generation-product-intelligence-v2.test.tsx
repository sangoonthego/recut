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
import { computeReviewProgress } from '@/features/design-generation/ui/review/product-review-model';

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

    // PU05: Unknown attributes render honestly and do not block mandatory confirmation progress
    expect(screen.getByTestId('visual-dna-unknowns')).toHaveTextContent('liquid_color, product_texture');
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
  });
});
