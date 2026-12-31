import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type {
  DesignCampaignDto,
  DesignProductIntelligenceDto,
  ProductProfileDto,
} from '@/api/design-generation';

vi.mock('@/app/providers/AppProviders', async () => {
  const actual = await vi.importActual<typeof import('@/app/providers/AppProviders')>(
    '@/app/providers/AppProviders',
  );
  return {
    ...actual,
    useAuth: () => ({
      subject: 'owner-1',
      role: 'user',
      authenticated: true,
      ready: true,
      signIn: vi.fn(),
      signOut: vi.fn(),
      refreshSession: vi.fn(),
    }),
  };
});
import { ProductProfileDrawer } from '@/features/design-generation/ui/ProductProfileDrawer';
import { buildProductProfileViewModel } from '@/features/design-generation/ui/product-profile-view-model';
import {
  formatCelrAttributeLabel,
  resolveTechnicalAttributeKey,
} from '@/features/design-generation/ui/review/product-review-model';
import { DesignGenerationPage } from '@/features/design-generation/pages/DesignGenerationPage';
import { PublicApiError } from '@/api/client';
import { setDesignGenerationModeOverrideForTest } from '@/features/design-generation/services/live/mode-config';
import type { DesignProductProfile, ProductReference } from '@/features/design-generation/model/types';

vi.mock('@/api/design-generation', async () => {
  const actual = await vi.importActual<typeof import('@/api/design-generation')>(
    '@/api/design-generation',
  );
  return {
    ...actual,
    readDesignCampaign: vi.fn(),
    readDesignProduct: vi.fn(),
    readDesignProductProfile: vi.fn(),
    readDesignProductIntelligence: vi.fn(),
    readDesignConfirmedProductIntelligence: vi.fn(),
    readDesignAdaptiveConfiguration: vi.fn(),
    readDesignAdaptivePlan: vi.fn(),
    readDesignAdaptiveGenerationExecution: vi.fn(),
    listDesignContentVersions: vi.fn(),
    fetchProductMediaBlob: vi.fn(),
    analyzeDesignProduct: vi.fn(),
    generateDesignCampaign: vi.fn(),
    generateDesignAdaptiveCampaign: vi.fn(),
  };
});

import * as designApi from '@/api/design-generation';

function makeProduct(overrides: Partial<DesignProductProfile> = {}): DesignProductProfile {
  return {
    name: 'Discoloration Correcting Serum',
    brand: 'Good Molecules',
    category: 'Skincare',
    description: 'Serum hỗ trợ làm đều màu da và làm mờ thâm sạm.',
    benefits: ['Làm đều màu da', 'Hỗ trợ mờ thâm'],
    visualAttributes: [],
    colorPalette: [
      { name: 'Vàng chanh', hex: '#F6E25A' },
      { name: 'Nâu hổ phách', hex: '#4A2511' },
    ],
    confirmed: true,
    confirmedAt: '2026-12-20T10:00:00.000Z',
    analysisSource: 'ai-mock',
    ...overrides,
  };
}

function makeReferences(): ProductReference[] {
  return [
    {
      id: 'ref-front-01',
      fileName: 'serum-front.jpg',
      imageUrl: 'blob:http://localhost/serum-front',
      role: 'front',
      isPrimary: true,
      source: 'uploaded',
    },
    {
      id: 'ref-box-02',
      fileName: 'serum-box.jpg',
      imageUrl: 'blob:http://localhost/serum-box',
      role: 'packaging',
      isPrimary: false,
      source: 'uploaded',
    },
    {
      id: 'ref-texture-03',
      fileName: 'serum-texture.jpg',
      imageUrl: 'blob:http://localhost/serum-texture',
      role: 'texture',
      isPrimary: false,
      source: 'uploaded',
    },
  ];
}

function makeCelrIntelligence(overrides: Partial<DesignProductIntelligenceDto> = {}): DesignProductIntelligenceDto {
  return {
    schemaVersion: 'product-intelligence.v2',
    campaignId: 'camp-internal-uuid-999',
    analysisId: 'analysis-internal-uuid-888',
    productIdentity: {
      consistency: 'MATCH',
      consistencyNote: 'Thông tin sản phẩm khớp với nhãn hiển thị trên chai.',
      visibleLabelText: 'GOOD MOLECULES DISCOLORATION CORRECTING SERUM',
      visibleVolume: '30 ml / 1 fl oz',
      unknownFields: ['ingredients'],
    },
    visualDna: {
      observations: [
        {
          id: 'obs-geom-1',
          group: 'geometry_silhouette',
          attribute: 'Dáng chai',
          value: 'Chai hình trụ đứng, vai tròn cổ hẹp gắn ống nhỏ giọt trắng.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-feat-1',
          group: 'distinctive_features',
          attribute: 'Đặc trưng nhận diện',
          value: 'Nhãn vàng chanh nổi bật bao quanh thân chai thủy tinh nâu hổ phách.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-mat-1',
          group: 'material_appearance',
          attribute: 'Chất liệu thân chai',
          value: 'Thủy tinh nâu hổ phách bán trong suốt, bóng nhẹ.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-tex-1',
          group: 'product_texture',
          attribute: 'Kết cấu tinh chất',
          value: 'Dạng lỏng nhẹ hơi sệt, màu trắng đục ánh ngà.',
          status: 'INFERRED',
          evidence: [],
        },
        {
          id: 'obs-color-1',
          group: 'color_identity',
          attribute: 'Màu nhãn chủ đạo',
          value: 'Vàng chanh tươi #F6E25A kết hợp chữ xanh cobalt #1D4ED8.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-label-1',
          group: 'label_anatomy',
          attribute: 'Bố cục nhãn chính',
          value: 'Logo Good Molecules in đậm phía trên, tên sản phẩm căn trái màu xanh đậm.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-pack-1',
          group: 'packaging_anatomy',
          attribute: 'Nắp và ống nhỏ giọt',
          value: 'Nắp vặn trắng có vòng khía và đầu bóp cao su trắng.',
          status: 'OBSERVED',
          evidence: [],
        },
        {
          id: 'obs-unknown-1',
          group: 'packaging_anatomy',
          attribute: 'Đáy hộp giấy',
          value: '',
          status: 'UNKNOWN',
          evidence: [],
        },
      ],
      unknownAttributes: ['Mặt sau hộp giấy', 'Số lô sản xuất'],
    },
    fidelityConstraints: {
      locked: [
        {
          id: 'lock-1',
          attribute: 'Logo và tên sản phẩm trên nhãn',
          requirement: 'Giữ nguyên chữ GOOD MOLECULES và nền nhãn vàng chanh đúng vị trí.',
          avoid: 'Không làm méo chữ hoặc đổi màu nhãn sang tone khác.',
          reason: 'Bảo toàn nhận diện thương hiệu gốc.',
          status: 'PROPOSED',
          sourceObservationIds: ['obs-label-1'],
          sourceFactIds: [],
        },
      ],
      flexible: [
        {
          id: 'flex-1',
          attribute: 'Đạo cụ bối cảnh xung quanh',
          guidance: 'Có thể đặt trên đá travertine hoặc nền satin ấm tùy phong cách.',
          condition: 'Không che khuất nhãn chính.',
          reason: 'Tăng tính thẩm mỹ chiến dịch.',
          status: 'PROPOSED',
          sourceObservationIds: ['obs-geom-1'],
          sourceFactIds: [],
        },
      ],
    },
    photographyIntelligence: null,
    ...overrides,
  };
}

function makeApprovedProfile(version = 2): ProductProfileDto {
  return {
    id: `profile-internal-uuid-v${version}`,
    projectId: 'proj-01',
    productId: 'prod-01',
    version,
    status: 'approved',
    confirmedAt: '2026-12-20T10:00:00.000Z',
    facts: {
      name: version === 2 ? 'Discoloration Correcting Serum V2' : 'Discoloration Correcting Serum V1',
      brand: 'Good Molecules',
      category: 'Skincare',
      summary: `Mô tả đã xác nhận phiên bản ${version}.`,
      productType: 'Serum',
      benefits: ['Làm đều màu da', 'Giảm thâm sau mụn'],
      usps: [],
      ingredients: [],
      claims: [],
      useCases: [],
      evidence: [],
      missingFields: ['targetAudience'],
    },
    provenance: {
      provider: 'secret-qwen-provider-internal',
      modelVersion: 'qwen-vl-max-internal-001',
      promptVersion: 'celr-prompt-v2.1',
      configurationVersion: 'cfg-1',
      inputDigest: 'sha256-internal-digest',
      simulated: false,
      createdAt: '2026-12-20T09:55:00.000Z',
    },
  };
}

function makeBackendCampaign(overrides: {
  campaignId?: string;
  analysisId?: string;
  profileVersion?: number;
  profileId?: string;
  generationId?: string;
} = {}): DesignCampaignDto {
  const campaignId = overrides.campaignId ?? 'camp-01';
  const analysisId = overrides.analysisId ?? 'analysis-v2';
  const profileVersion = overrides.profileVersion ?? 2;
  const profileId = overrides.profileId ?? `profile-internal-uuid-v${profileVersion}`;

  return {
    draft: {
      id: campaignId,
      projectId: 'proj-01',
      productId: 'prod-01',
      revision: 3,
      state: 'READY',
      title: 'Chiến dịch Serum Sáng Da',
      referenceIds: ['ref-front-01', 'ref-box-02'],
      primaryMediaId: 'ref-front-01',
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'packaging'],
        aspectRatio: '1:1',
        includeContent: true,
      },
      profile: {
        id: profileId,
        version: profileVersion,
        visualProfileId: 'vp-internal-01',
        confirmedAt: '2026-12-20T10:00:00.000Z',
      },
    },
    references: [
      {
        id: 'ref-front-01',
        projectId: 'proj-01',
        fileName: 'serum-front.jpg',
        mime: 'image/jpeg',
        sizeBytes: 102400,
        sha256: 'sha-1',
        width: 1024,
        height: 1024,
        status: 'READY',
        createdAt: '2026-12-20T09:00:00.000Z',
      },
      {
        id: 'ref-box-02',
        projectId: 'proj-01',
        fileName: 'serum-box.jpg',
        mime: 'image/jpeg',
        sizeBytes: 98200,
        sha256: 'sha-2',
        width: 1024,
        height: 1024,
        status: 'READY',
        createdAt: '2026-12-20T09:01:00.000Z',
      },
    ],
    analysis: {
      id: analysisId,
      sourceDraftRevision: 2,
      identityDigest: 'digest-1',
      facts: [],
      missingFields: ['targetAudience'],
    },
    analysisJobId: null,
    eligibility: {
      digest: 'digest-1',
      assignments: [],
    },
    activeJobIds: [],
    generation: overrides.generationId
      ? {
          id: overrides.generationId,
          campaignId,
          outcome: 'COMPLETED',
          title: 'Chiến dịch Serum Sáng Da',
          settings: {
            themeId: 'botanical-editorial',
            requestedRoles: ['hero', 'packaging'],
            aspectRatio: '1:1',
            includeContent: true,
          },
          createdAt: '2026-12-20T10:10:00.000Z',
          assets: [],
          content: null,
        } as never
      : null,
  };
}

function renderLiveRoute(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/app/design-generation/:step" element={<DesignGenerationPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('RECUT Product Profile Viewer (CELR V2.1)', () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    setDesignGenerationModeOverrideForTest('backend');
  });

  it('renders all 6 CELR V2.1 sections, multiple reference images, color swatches, unknowns, and leaks zero internal metadata', () => {
    const onOpenChange = vi.fn();
    render(
      <ProductProfileDrawer
        open
        onOpenChange={onOpenChange}
        product={makeProduct()}
        references={makeReferences()}
        intelligence={makeCelrIntelligence()}
        analysis={{
          id: 'analysis-internal-uuid-888',
          sourceDraftRevision: 2,
          identityDigest: 'digest-abc',
          facts: [],
          missingFields: ['claims'],
        }}
        approvedProfile={makeApprovedProfile(2)}
        confirmedProfileMeta={{
          profileId: 'profile-internal-uuid-v2',
          version: 2,
          confirmedAt: '2026-12-20T10:00:00.000Z',
          canonicalCategory: 'Skincare',
          productType: 'Serum',
        }}
        isBackendMode
      />,
    );

    const drawer = screen.getByTestId('product-profile-drawer');
    expect(drawer).toBeInTheDocument();

    // All 6 required Vietnamese sections rendered
    expect(screen.getByTestId('drawer-section-overview')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-identity')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-materials-colors')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-label-packaging')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-preservation')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-unknowns')).toBeInTheDocument();

    // Multiple reference images + primary indicator
    expect(screen.getByTestId('drawer-ref-ref-front-01')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-ref-ref-box-02')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-ref-ref-texture-03')).toBeInTheDocument();
    expect(screen.getByText('Ảnh chính')).toBeInTheDocument();

    // Persisted confirmed profile version & values
    expect(screen.getByTestId('drawer-profile-version-badge')).toHaveTextContent('Phiên bản v2');
    expect(screen.getByTestId('drawer-product-name')).toHaveTextContent('Discoloration Correcting Serum V2');
    expect(screen.getByTestId('drawer-product-brand')).toHaveTextContent('Good Molecules');

    // Swatches extracted from CELR hex codes & palette
    const swatches = screen.getByTestId('drawer-color-swatches');
    expect(swatches).toHaveTextContent('#F6E25A');
    expect(swatches).toHaveTextContent('#1D4ED8');

    // Preservation constraints
    expect(screen.getByTestId('drawer-section-preservation')).toHaveTextContent(
      'Logo và tên sản phẩm trên nhãn',
    );
    expect(screen.getByTestId('drawer-section-preservation')).toHaveTextContent(
      'Đạo cụ bối cảnh xung quanh',
    );

    // Unknowns aggregated cleanly in Vietnamese
    const unknowns = screen.getByTestId('drawer-section-unknowns');
    expect(unknowns).toHaveTextContent('Mặt sau hộp giấy');
    expect(unknowns).toHaveTextContent('Đáy hộp giấy');
    expect(unknowns).toHaveTextContent('Thành phần');
    expect(unknowns).toHaveTextContent('Công bố');
    expect(unknowns).toHaveTextContent('Đối tượng');

    // Provenance badges distinguish confirmed, observed, inferred
    expect(screen.getAllByText('Đã xác nhận').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AI quan sát').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Suy luận').length).toBeGreaterThan(0);

    // Zero internal IDs, provider names, or schema versions leaked
    const text = drawer.textContent ?? '';
    expect(text).not.toContain('camp-internal-uuid-999');
    expect(text).not.toContain('analysis-internal-uuid-888');
    expect(text).not.toContain('profile-internal-uuid-v2');
    expect(text).not.toContain('secret-qwen-provider-internal');
    expect(text).not.toContain('qwen-vl-max-internal-001');
    expect(text).not.toContain('product-intelligence.v2');
  });

  it('renders loading, error (with read-only retry), and empty states cleanly', () => {
    const onRetry = vi.fn();
    const baseProps = {
      open: true,
      onOpenChange: vi.fn(),
      product: makeProduct({ confirmed: false, visualAttributes: [], colorPalette: [] }),
      references: [],
      intelligence: null,
      analysis: null,
      approvedProfile: null,
      confirmedProfileMeta: null,
      isBackendMode: true,
    };

    const { rerender } = render(<ProductProfileDrawer {...baseProps} isLoading />);
    expect(screen.getByTestId('product-profile-drawer-loading')).toBeInTheDocument();

    rerender(<ProductProfileDrawer {...baseProps} isError onRetry={onRetry} />);
    expect(screen.getByTestId('product-profile-drawer-error')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('product-profile-drawer-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<ProductProfileDrawer {...baseProps} />);
    expect(screen.getByTestId('product-profile-drawer-empty')).toBeInTheDocument();
  });

  it('handles missing/unknown attributes without fabricating values', () => {
    const vm = buildProductProfileViewModel({
      product: makeProduct({ name: 'Bare Serum', brand: 'Minimal Lab', visualAttributes: [], colorPalette: [] }),
      intelligence: {
        schemaVersion: 'product-intelligence.v2',
        campaignId: 'c1',
        analysisId: 'a1',
        productIdentity: {
          consistency: 'INSUFFICIENT_EVIDENCE',
          consistencyNote: 'Ảnh chưa đủ rõ để xác minh dung tích.',
          unknownFields: ['label', 'packaging'],
        },
        visualDna: {
          observations: [
            {
              id: 'o1',
              group: 'geometry_silhouette',
              attribute: 'Chiều cao thân chai',
              value: '',
              status: 'UNKNOWN',
              evidence: [],
            },
          ],
          unknownAttributes: ['Mặt sau sản phẩm'],
        },
        fidelityConstraints: { locked: [], flexible: [] },
        photographyIntelligence: null,
      },
      analysis: null,
      approvedProfile: null,
      confirmedProfileMeta: null,
    });

    expect(vm.identityAttributes).toHaveLength(0);
    expect(vm.colorSwatches).toHaveLength(0);
    expect(vm.unknownItems).toContain('Chiều cao thân chai');
    expect(vm.unknownItems).toContain('Mặt sau sản phẩm');
    expect(vm.unknownItems).toContain('Nhãn');
    expect(vm.unknownItems).toContain('Bao bì');
  });

  it('opens and closes the same reusable drawer from Step 1, Step 2, and Step 3, isolates profile version, preserves state, and triggers ZERO VLM or image generation calls', async () => {
    const campaign = makeBackendCampaign({
      campaignId: 'camp-01',
      analysisId: 'analysis-confirmed-v2',
      profileVersion: 2,
      profileId: 'profile-internal-uuid-v2',
      generationId: 'gen-01',
    });
    const profileV2 = makeApprovedProfile(2);
    const intelV2 = makeCelrIntelligence({
      campaignId: 'camp-01',
      analysisId: 'analysis-confirmed-v2',
    });

    vi.mocked(designApi.readDesignCampaign).mockResolvedValue(campaign);
    vi.mocked(designApi.readDesignProduct).mockResolvedValue({
      id: 'prod-01',
      projectId: 'proj-01',
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      description: 'Mô tả gốc',
      benefits: ['Làm đều màu da'],
      ingredients: [],
      claims: [],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
    });
    vi.mocked(designApi.readDesignProductProfile).mockResolvedValue(profileV2);
    vi.mocked(designApi.readDesignProductIntelligence).mockResolvedValue(intelV2);
    vi.mocked(designApi.readDesignConfirmedProductIntelligence).mockResolvedValue(intelV2);
    vi.mocked(designApi.fetchProductMediaBlob).mockResolvedValue(
      new Blob(['img'], { type: 'image/jpeg' }),
    );
    vi.mocked(designApi.readDesignAdaptiveConfiguration).mockResolvedValue({
      campaignId: 'camp-01',
      draftRevision: 3,
      state: 'CONFIGURATION_READY',
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'botanical-editorial',
      imageCount: 3,
      aspectRatio: '1:1',
      supportedAspectRatios: ['1:1'],
      pendingAspectRatios: ['4:5', '9:16'],
      humanPresence: 'AUTO',
      creativeBrief: 'Giữ nguyên ghi chú sáng tạo chưa lưu',
      includeContent: true,
      approvedProductProfileId: 'profile-internal-uuid-v2',
      profileBindingStatus: 'CURRENT',
      planningStatus: 'PENDING_S2_P02_PLANNER',
      persisted: true,
      configuredAt: '2026-12-20T10:05:00.000Z',
    });
    vi.mocked(designApi.readDesignAdaptivePlan).mockResolvedValue({
      campaignId: 'camp-01',
      draftRevision: 3,
      status: 'PLAN_CONFIRMED',
      compatibilityStatus: 'CURRENT',
      staleReasons: [],
      planId: 'plan-01',
      planRevision: 1,
      planDigest: 'digest-plan-01',
      trustedContextVersion: 'v2',
      plannerPromptVersion: 'p1',
      compilerVersion: 'c1',
      configurationSnapshot: { themeId: 'botanical-editorial' },
      artDirection: null,
      imagePlans: [
        {
          id: 'img-1',
          concept: 'Hero Bottle',
          creativeIntent: 'Highlight serum bottle',
          subjectType: 'PRODUCT_ONLY',
          scene: 'Stone pedestal',
          productPlacement: 'Center',
          camera: '50mm',
          composition: 'Centered',
          lighting: 'Soft daylight',
          referenceIntent: 'front',
        },
      ],
      compiledPrompts: [],
      referenceRankings: [],
      createdAt: '2026-12-20T10:06:00.000Z',
      confirmedAt: '2026-12-20T10:07:00.000Z',
    } as never);
    vi.mocked(designApi.readDesignAdaptiveGenerationExecution).mockResolvedValue({
      schemaVersion: 'adaptive-execution-view.v1',
      campaignId: 'camp-01',
      generationId: 'gen-01',
      jobId: 'job-01',
      planId: 'plan-01',
      planRevision: 1,
      planDigest: 'digest-plan-01',
      themeId: 'botanical-editorial',
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      admittedAt: '2026-12-20T10:10:00.000Z',
      jobState: 'SUCCEEDED',
      jobStage: null,
      simulated: false,
      progress: { total: 0, completed: 0, failed: 0, cancelled: 0, pending: 0 },
      items: [],
    });
    vi.mocked(designApi.listDesignContentVersions).mockResolvedValue({
      generationId: 'gen-01',
      contentStatus: 'NOT_GENERATED',
      activeVersionId: null,
      latestVersionNumber: 0,
      versions: [],
    } as never);

    // 1. Step 1 entry point
    renderLiveRoute('/app/design-generation/product?projectId=proj-01');
    const step1Btn = await screen.findByTestId('step1-open-profile-viewer');
    fireEvent.click(step1Btn);

    expect(await screen.findByTestId('product-profile-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-profile-version-badge')).toHaveTextContent('Phiên bản v2');
    expect(screen.getByTestId('drawer-product-name')).toHaveTextContent('Discoloration Correcting Serum V2');

    // Verified: confirmed viewer queries authoritative visualProfileId linkage (NOT latestAnalysis)
    expect(designApi.readDesignConfirmedProductIntelligence).toHaveBeenCalledWith(
      'camp-01',
      'vp-internal-01',
      expect.anything(),
    );

    // Close via Escape
    fireEvent.keyDown(screen.getByTestId('product-profile-drawer'), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('product-profile-drawer')).not.toBeInTheDocument();
    });

    // 2. Step 2 entry point (beside "Chỉnh sửa" in product summary card)
    cleanup();
    renderLiveRoute('/app/design-generation/direction?projectId=proj-01');
    const step2Btn = await screen.findByTestId('step2-open-profile-viewer');
    expect(screen.getByTestId('edit-product-step-link')).toBeInTheDocument();
    fireEvent.click(step2Btn);
    expect(await screen.findByTestId('product-profile-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-preservation')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('product-profile-drawer'), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('product-profile-drawer')).not.toBeInTheDocument();
    });
    // Step 2 state preserved (summary card still mounted)
    expect(screen.getByTestId('adaptive-product-summary')).toBeInTheDocument();

    // 3. Step 3 entry point (campaign header)
    cleanup();
    renderLiveRoute('/app/design-generation/campaign?projectId=proj-01&generationId=gen-01');
    const step3Btn = await screen.findByTestId('step3-open-profile-viewer');
    fireEvent.click(step3Btn);
    expect(await screen.findByTestId('product-profile-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-section-label-packaging')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByTestId('product-profile-drawer'), { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByTestId('product-profile-drawer')).not.toBeInTheDocument();
    });
    // Step 3 workspace preserved
    expect(screen.getByTestId('adaptive-step3-workspace')).toBeInTheDocument();

    // ZERO VLM analysis or image generation calls triggered by opening/closing the viewer
    expect(designApi.analyzeDesignProduct).not.toHaveBeenCalled();
    expect(designApi.generateDesignCampaign).not.toHaveBeenCalled();
    expect(designApi.generateDesignAdaptiveCampaign).not.toHaveBeenCalled();
  });

  it('isolates Product Profile Viewer state across distinct campaigns and profile versions without triggering VLM/GPU calls', async () => {
    const campA = makeBackendCampaign({
      campaignId: 'camp-A',
      analysisId: 'analysis-A-v1',
      profileVersion: 1,
      profileId: 'profile-internal-uuid-v1',
    });
    const campB = makeBackendCampaign({
      campaignId: 'camp-B',
      analysisId: 'analysis-B-v2',
      profileVersion: 2,
      profileId: 'profile-internal-uuid-v2',
    });
    campB.draft.projectId = 'proj-02';

    const profileA = makeApprovedProfile(1);
    profileA.projectId = 'proj-01';
    const profileB = makeApprovedProfile(2);
    profileB.projectId = 'proj-02';
    profileB.facts.brand = 'IMAGE MD';
    profileB.facts.name = 'IMAGE MD Restoring Power-C Serum';

    const intelA = makeCelrIntelligence({
      campaignId: 'camp-A',
      analysisId: 'analysis-A-v1',
    });
    const intelB = makeCelrIntelligence({
      campaignId: 'camp-B',
      analysisId: 'analysis-B-v2',
      productIdentity: {
        consistency: 'MATCH',
        consistencyNote: 'Nhãn khớp hoàn toàn với IMAGE MD Restoring Power-C Serum.',
        visibleLabelText: 'IMAGE MD RESTORING POWER-C SERUM',
        visibleVolume: '30 mL',
        unknownFields: [],
      },
    });

    vi.mocked(designApi.readDesignCampaign).mockImplementation(async (projectId) =>
      projectId === 'proj-02' ? campB : campA,
    );
    vi.mocked(designApi.readDesignProduct).mockImplementation(async (projectId) => ({
      id: projectId === 'proj-02' ? 'prod-02' : 'prod-01',
      projectId,
      name: projectId === 'proj-02' ? 'IMAGE MD Restoring Power-C Serum' : 'Discoloration Correcting Serum V1',
      brand: projectId === 'proj-02' ? 'IMAGE MD' : 'Good Molecules',
      category: 'Skincare',
      description: 'Mô tả sản phẩm',
      benefits: ['Brightening'],
      ingredients: [],
      claims: [],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
    }));
    vi.mocked(designApi.readDesignProductProfile).mockImplementation(async (profileId) =>
      profileId === 'profile-internal-uuid-v2' ? profileB : profileA,
    );
    vi.mocked(designApi.readDesignProductIntelligence).mockImplementation(async (campaignId) =>
      campaignId === 'camp-B' ? intelB : intelA,
    );
    vi.mocked(designApi.readDesignConfirmedProductIntelligence).mockImplementation(async (campaignId) =>
      campaignId === 'camp-B' ? intelB : intelA,
    );
    vi.mocked(designApi.readDesignAdaptiveConfiguration).mockResolvedValue(null as never);
    vi.mocked(designApi.fetchProductMediaBlob).mockResolvedValue(new Blob(['img'], { type: 'image/jpeg' }));

    // Open Campaign A (profile v1)
    renderLiveRoute('/app/design-generation/product?projectId=proj-01');
    fireEvent.click(await screen.findByTestId('step1-open-profile-viewer'));
    expect(await screen.findByTestId('product-profile-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-profile-version-badge')).toHaveTextContent('Phiên bản v1');
    expect(screen.getByTestId('drawer-product-brand')).toHaveTextContent('Good Molecules');
    expect(designApi.readDesignProductIntelligence).toHaveBeenCalledWith('camp-A', 'analysis-A-v1', expect.anything());

    // Switch to Campaign B (profile v2) -> must display Campaign B's persisted CELR profile with zero v1 leakage
    cleanup();
    renderLiveRoute('/app/design-generation/product?projectId=proj-02');
    fireEvent.click(await screen.findByTestId('step1-open-profile-viewer'));
    expect(await screen.findByTestId('product-profile-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('drawer-profile-version-badge')).toHaveTextContent('Phiên bản v2');
    expect(screen.getByTestId('drawer-product-brand')).toHaveTextContent('IMAGE MD');
    expect(screen.getByTestId('drawer-product-name')).toHaveTextContent('IMAGE MD Restoring Power-C Serum');
    expect(designApi.readDesignProductIntelligence).toHaveBeenCalledWith('camp-B', 'analysis-B-v2', expect.anything());

    expect(designApi.analyzeDesignProduct).not.toHaveBeenCalled();
    expect(designApi.generateDesignCampaign).not.toHaveBeenCalled();
    expect(designApi.generateDesignAdaptiveCampaign).not.toHaveBeenCalled();
  });

  it('never mixes confirmed profile V1 with unconfirmed newer draft analysis A2, and shows explicit unavailable state when confirmed linkage is missing (404)', async () => {
    const campaignWithDraftA2 = makeBackendCampaign({
      campaignId: 'camp-v1',
      analysisId: 'analysis-draft-A2',
      profileVersion: 1,
      profileId: 'profile-internal-uuid-v1',
    });
    const profileV1 = makeApprovedProfile(1);
    const intelA1 = makeCelrIntelligence({
      campaignId: 'camp-v1',
      analysisId: 'analysis-confirmed-A1',
      visualDna: {
        observations: [
          {
            id: 'obs-a1-1',
            group: 'geometry_silhouette',
            attribute: 'Dáng chai A1',
            value: 'Chai thủy tinh nâu A1 đã xác nhận.',
            status: 'OBSERVED',
            evidence: [],
          },
        ],
        unknownAttributes: ['Chi tiết A1 chưa rõ'],
      },
    });
    const intelA2 = makeCelrIntelligence({
      campaignId: 'camp-v1',
      analysisId: 'analysis-draft-A2',
      visualDna: {
        observations: [
          {
            id: 'obs-a2-1',
            group: 'geometry_silhouette',
            attribute: 'Dáng chai A2 NHÁP',
            value: 'Hũ kem nhựa A2 CHƯA XÁC NHẬN — KHÔNG ĐƯỢC LẪN VÀO V1.',
            status: 'OBSERVED',
            evidence: [],
          },
        ],
        unknownAttributes: ['Chi tiết A2 nháp'],
      },
    });

    vi.mocked(designApi.readDesignCampaign).mockResolvedValue(campaignWithDraftA2);
    vi.mocked(designApi.readDesignProduct).mockResolvedValue({
      id: 'prod-01',
      projectId: 'proj-01',
      name: 'Discoloration Correcting Serum',
      brand: 'Good Molecules',
      category: 'Skincare',
      description: 'Mô tả gốc',
      benefits: ['Làm đều màu da'],
      ingredients: [],
      claims: [],
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-20T09:00:00.000Z',
    });
    vi.mocked(designApi.readDesignProductProfile).mockResolvedValue(profileV1);
    vi.mocked(designApi.readDesignProductIntelligence).mockResolvedValue(intelA2);
    vi.mocked(designApi.readDesignConfirmedProductIntelligence).mockResolvedValue(intelA1);
    vi.mocked(designApi.fetchProductMediaBlob).mockResolvedValue(
      new Blob(['img'], { type: 'image/jpeg' }),
    );
    vi.mocked(designApi.readDesignAdaptiveConfiguration).mockResolvedValue({
      campaignId: 'camp-v1',
      draftRevision: 3,
      state: 'CONFIGURATION_READY',
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'botanical-editorial',
      imageCount: 3,
      aspectRatio: '1:1',
      supportedAspectRatios: ['1:1'],
      pendingAspectRatios: ['4:5', '9:16'],
      humanPresence: 'AUTO',
      creativeBrief: '',
      includeContent: true,
      approvedProductProfileId: 'profile-internal-uuid-v1',
      profileBindingStatus: 'CURRENT',
      planningStatus: 'PENDING_S2_P02_PLANNER',
      persisted: true,
      configuredAt: '2026-12-20T10:05:00.000Z',
    });
    vi.mocked(designApi.readDesignAdaptivePlan).mockResolvedValue({
      campaignId: 'camp-v1',
      draftRevision: 3,
      status: 'NOT_PLANNED',
      compatibilityStatus: 'NOT_APPLICABLE',
      staleReasons: [],
      planId: null,
      planRevision: null,
      planDigest: null,
      trustedContextVersion: null,
      plannerPromptVersion: null,
      compilerVersion: null,
      configurationSnapshot: null,
      artDirection: null,
      imagePlans: [],
      compiledPrompts: [],
      referenceRankings: [],
      createdAt: null,
      confirmedAt: null,
    } as never);

    // Open viewer on Step 2 while campaign.analysis = A2 (unconfirmed) and profile = V1 (confirmed with A1)
    renderLiveRoute('/app/design-generation/direction?projectId=proj-01');
    const step2Btn = await screen.findByTestId('step2-open-profile-viewer');
    fireEvent.click(step2Btn);

    const drawer = await screen.findByTestId('product-profile-drawer');
    expect(drawer).toHaveAttribute('data-viewer-mode', 'confirmed');
    expect(screen.getByTestId('drawer-profile-version-badge')).toHaveTextContent('Phiên bản v1');
    expect(drawer.textContent).toContain('Chai thủy tinh nâu A1 đã xác nhận.');
    // STRICT ISOLATION: A2 draft content MUST NOT leak into confirmed V1 viewer
    expect(drawer.textContent).not.toContain('Hũ kem nhựa A2 CHƯA XÁC NHẬN');
    expect(drawer.textContent).not.toContain('Chi tiết A2 nháp');

    // Simulate missing confirmed analysis linkage (404 from confirmed intelligence endpoint)
    cleanup();
    vi.mocked(designApi.readDesignConfirmedProductIntelligence).mockRejectedValue(
      new PublicApiError({ code: 'NOT_FOUND', status: 404, message: 'Resource not found.' }),
    );
    renderLiveRoute('/app/design-generation/direction?projectId=proj-01');
    const step2BtnMissing = await screen.findByTestId('step2-open-profile-viewer');
    fireEvent.click(step2BtnMissing);

    expect(await screen.findByTestId('drawer-confirmed-analysis-unavailable')).toBeInTheDocument();
    const drawerMissing = screen.getByTestId('product-profile-drawer');
    expect(drawerMissing.textContent).not.toContain('Hũ kem nhựa A2 CHƯA XÁC NHẬN');
  });

  it('strictly isolates draft mode from older confirmed profile facts and ignores mismatched analysis in confirmed mode', () => {
    const draftVm = buildProductProfileViewModel({
      product: makeProduct({ name: 'Draft Name', brand: 'Draft Brand', confirmed: false }),
      intelligence: makeCelrIntelligence({ analysisId: 'analysis-draft-A2' }),
      analysis: {
        id: 'analysis-draft-A2',
        sourceDraftRevision: 4,
        identityDigest: 'd-2',
        facts: [],
        missingFields: ['claims'],
      },
      approvedProfile: makeApprovedProfile(1),
      confirmedProfileMeta: {
        profileId: 'profile-internal-uuid-v1',
        version: 1,
        confirmedAt: '2026-12-20T10:00:00.000Z',
        canonicalCategory: 'Skincare',
        productType: 'Serum',
      },
      viewerMode: 'draft',
    });

    expect(draftVm.viewerMode).toBe('draft');
    expect(draftVm.profileVersion).toBeNull();
    expect(draftVm.name).toBe('Draft Name');
    expect(draftVm.name).not.toContain('V1');

    const confirmedVm = buildProductProfileViewModel({
      product: makeProduct(),
      intelligence: makeCelrIntelligence({ analysisId: 'analysis-A1' }),
      analysis: {
        id: 'analysis-A2-mismatched',
        sourceDraftRevision: 5,
        identityDigest: 'd-5',
        facts: [],
        missingFields: ['claims'],
      },
      approvedProfile: makeApprovedProfile(1),
      confirmedProfileMeta: null,
      viewerMode: 'confirmed',
    });
    expect(confirmedVm.unknownItems).not.toContain('Công bố');
  });

  it('localizes all raw CELR V2.1 attribute keys in locked/flexible constraints, observations, and unknowns with safe fallback for unknown keys', () => {
    expect(formatCelrAttributeLabel('container_color')).toBe('Màu sắc thân chai');
    expect(formatCelrAttributeLabel('label_text')).toBe('Nội dung trên nhãn');
    expect(formatCelrAttributeLabel('cap_applicator')).toBe('Nắp chai và dụng cụ lấy sản phẩm');
    expect(formatCelrAttributeLabel('color_palette')).toBe('Bảng màu sản phẩm');
    expect(formatCelrAttributeLabel('container_geometry')).toBe('Hình dáng và tỷ lệ chai');
    expect(formatCelrAttributeLabel('container_material')).toBe('Chất liệu thân chai');
    expect(formatCelrAttributeLabel('packaging_outer')).toBe('Bao bì và hộp ngoài');
    expect(formatCelrAttributeLabel('label_layout')).toBe('Bố cục nhãn và đồ họa');
    expect(formatCelrAttributeLabel('surface_finish')).toBe('Độ bóng và hoàn thiện bề mặt');
    expect(formatCelrAttributeLabel('liquid_color')).toBe('Màu dung dịch bên trong');
    expect(formatCelrAttributeLabel('product_texture')).toBe('Kết cấu sản phẩm');
    expect(formatCelrAttributeLabel('distinctive_features')).toBe('Đặc trưng nhận diện nổi bật');
    expect(formatCelrAttributeLabel('unmapped_custom_key', 'Đặc trưng cần bảo toàn')).toBe(
      'Đặc trưng cần bảo toàn',
    );
    expect(formatCelrAttributeLabel('unmappedCamelKey', 'Thuộc tính sản phẩm')).toBe(
      'Thuộc tính sản phẩm',
    );

    render(
      <ProductProfileDrawer
        open
        onOpenChange={vi.fn()}
        product={makeProduct()}
        references={makeReferences()}
        intelligence={makeCelrIntelligence({
          visualDna: {
            observations: [
              {
                id: 'o-raw-1',
                group: 'geometry_silhouette',
                attribute: 'container_geometry',
                value: 'Chai hình trụ đứng cân đối.',
                status: 'OBSERVED',
                evidence: [],
              },
              {
                id: 'o-raw-2',
                group: 'color_identity',
                attribute: 'container_color',
                value: 'Thủy tinh nâu hổ phách #4A2511.',
                status: 'OBSERVED',
                evidence: [],
              },
              {
                id: 'o-raw-3',
                group: 'packaging_anatomy',
                attribute: 'cap_applicator',
                value: 'Nắp vặn trắng có ống nhỏ giọt.',
                status: 'OBSERVED',
                evidence: [],
              },
            ],
            unknownAttributes: ['back_label', 'unmapped_secret_field'],
          },
          fidelityConstraints: {
            locked: [
              {
                id: 'l-1',
                attribute: 'container_color',
                requirement: 'Giữ nguyên màu nâu hổ phách của thân chai.',
                avoid: 'Không chuyển sang chai trong suốt.',
                reason: 'Bảo toàn nhận diện sản phẩm.',
                status: 'PROPOSED',
                sourceObservationIds: ['o-raw-2'],
                sourceFactIds: [],
              },
              {
                id: 'l-2',
                attribute: 'label_text',
                requirement: 'Giữ chính xác chữ in trên nhãn chính.',
                avoid: 'Không làm mờ hoặc sai chính tả tên sản phẩm.',
                reason: 'Đảm bảo độ chính xác thương hiệu.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
              {
                id: 'l-3',
                attribute: 'cap_applicator',
                requirement: 'Giữ đúng đầu ống nhỏ giọt trắng.',
                avoid: 'Không thay bằng vòi bơm.',
                reason: 'Giữ đúng cấu trúc đóng mở.',
                status: 'PROPOSED',
                sourceObservationIds: ['o-raw-3'],
                sourceFactIds: [],
              },
              {
                id: 'l-4',
                attribute: 'custom_internal_token',
                requirement: 'Giữ nguyên tỷ lệ chi tiết dập nổi.',
                avoid: 'Không xóa chi tiết dập nổi.',
                reason: 'Bảo toàn chi tiết thực tế.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
            ],
            flexible: [
              {
                id: 'f-1',
                attribute: 'background',
                guidance: 'Có thể đổi nền theo phong cách chiến dịch.',
                condition: 'Không làm chìm sản phẩm.',
                reason: 'Tăng tính sáng tạo.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
              {
                id: 'f-2',
                attribute: 'unknown_flex_prop',
                guidance: 'Điều chỉnh góc phản sáng nhẹ.',
                condition: 'Giữ nhãn rõ chữ.',
                reason: 'Tối ưu thẩm mỹ.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
            ],
          },
        })}
        analysis={null}
        approvedProfile={makeApprovedProfile(2)}
        confirmedProfileMeta={null}
        viewerMode="confirmed"
        isBackendMode
      />,
    );

    const drawer = screen.getByTestId('product-profile-drawer');
    const text = drawer.textContent ?? '';

    // Natural Vietnamese labels rendered
    expect(text).toContain('Màu sắc thân chai');
    expect(text).toContain('Nội dung trên nhãn');
    expect(text).toContain('Nắp chai và dụng cụ lấy sản phẩm');
    expect(text).toContain('Hình dáng và tỷ lệ chai');
    expect(text).toContain('Phông nền');
    expect(text).toContain('Mặt sau nhãn');
    expect(text).toContain('Đặc trưng cần bảo toàn');
    expect(text).toContain('Yếu tố linh hoạt theo bối cảnh');
    expect(text).toContain('Thuộc tính chưa xác định');

    // ZERO raw snake_case technical labels leaked anywhere in rendered UI
    expect(text).not.toContain('container_color');
    expect(text).not.toContain('label_text');
    expect(text).not.toContain('cap_applicator');
    expect(text).not.toContain('container_geometry');
    expect(text).not.toContain('back_label');
    expect(text).not.toContain('unmapped_secret_field');
    expect(text).not.toContain('custom_internal_token');
    expect(text).not.toContain('unknown_flex_prop');
  });

  it('uses strict allowlist fallback for unmapped single-word technical keys while preserving legitimate human-readable display text', () => {
    // Unmapped single-word technical keys must return Vietnamese fallback
    expect(resolveTechnicalAttributeKey('opacity', 'Đặc trưng cần bảo toàn')).toBe(
      'Đặc trưng cần bảo toàn',
    );
    expect(resolveTechnicalAttributeKey('viscosity', 'Thuộc tính chưa xác định')).toBe(
      'Thuộc tính chưa xác định',
    );
    expect(formatCelrAttributeLabel('opacity', 'Đặc trưng cần bảo toàn')).toBe(
      'Đặc trưng cần bảo toàn',
    );
    expect(formatCelrAttributeLabel('viscosity', 'Yếu tố linh hoạt theo bối cảnh')).toBe(
      'Yếu tố linh hoạt theo bối cảnh',
    );
    // Known single-word technical keys resolve via allowlist
    expect(resolveTechnicalAttributeKey('reflectivity')).toBe('Độ phản xạ bề mặt');
    expect(resolveTechnicalAttributeKey('ingredients')).toBe('Thành phần');
    // Legitimate Vietnamese display text is preserved verbatim
    expect(formatCelrAttributeLabel('Logo và tên sản phẩm trên nhãn')).toBe(
      'Logo và tên sản phẩm trên nhãn',
    );
    expect(formatCelrAttributeLabel('Mặt sau hộp giấy')).toBe('Mặt sau hộp giấy');

    // Verify rendered drawer never leaks unmapped single-word keys while preserving descriptions & product names
    render(
      <ProductProfileDrawer
        open
        onOpenChange={vi.fn()}
        product={makeProduct({ name: 'Discoloration Correcting Serum', brand: 'Good Molecules' })}
        references={makeReferences()}
        intelligence={makeCelrIntelligence({
          productIdentity: {
            consistency: 'MATCH',
            consistencyNote: 'Khớp nhận diện sản phẩm.',
            unknownFields: ['opacity', 'viscosity'],
          },
          visualDna: {
            observations: [
              {
                id: 'obs-human-1',
                group: 'geometry_silhouette',
                attribute: 'Dáng chai thủy tinh cổ điển',
                value: 'Chai trụ đứng vai bo tròn.',
                status: 'OBSERVED',
                evidence: [],
              },
            ],
            unknownAttributes: ['Mặt sau hộp giấy', 'translucency'],
          },
          fidelityConstraints: {
            locked: [
              {
                id: 'lock-sw-1',
                attribute: 'opacity',
                requirement: 'Giữ độ mờ đục tự nhiên của thủy tinh.',
                avoid: 'Không làm trong suốt hoàn toàn.',
                reason: 'Bảo toàn chất liệu.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
            ],
            flexible: [
              {
                id: 'flex-sw-1',
                attribute: 'viscosity',
                guidance: 'Có thể thể hiện giọt serum rơi nhẹ.',
                condition: 'Không làm sai màu chất lỏng.',
                reason: 'Tăng tính trực quan.',
                status: 'PROPOSED',
                sourceObservationIds: [],
                sourceFactIds: [],
              },
            ],
          },
        })}
        analysis={null}
        approvedProfile={makeApprovedProfile(2)}
        confirmedProfileMeta={null}
        viewerMode="confirmed"
        isBackendMode
      />,
    );

    const text = screen.getByTestId('product-profile-drawer').textContent ?? '';
    expect(text).toContain('Dáng chai thủy tinh cổ điển');
    expect(text).toContain('Mặt sau hộp giấy');
    expect(text).toContain('Giữ độ mờ đục tự nhiên của thủy tinh.');
    expect(text).toContain('Discoloration Correcting Serum V2');
    expect(text).not.toContain('opacity');
    expect(text).not.toContain('viscosity');
    expect(text).not.toContain('translucency');
  });
});
