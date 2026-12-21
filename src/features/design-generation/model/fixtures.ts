import type {
  AssetFixtureOrigin,
  CampaignSpec,
  CreativeThemeId,
  DesignCampaignDraft,
  DesignProductProfile,
  MarketingContent,
  ProductReference,
  SemanticAssetRoleId,
} from './types';
import { DEFAULT_CREATIVE_THEME_ID } from './theme-registry';

/**
 * Centralized deterministic demonstration fixtures for Design Generation.
 *
 * Asset provenance:
 * - Product references: `public/mock-media/design-generation/good-molecules/refs/serum031..037.jpg`
 * - Offline campaign study outputs: `public/mock-media/design-generation/good-molecules/botanical-editorial/01_hero..05_texture.png`
 *   (ReCut offline experiment Cell 13 — Campaign ID `7103a042274d`).
 *
 * All user-facing product copy and marketing content are localized in natural Vietnamese
 * grounded strictly in confirmed Good Molecules Discoloration Correcting Serum facts.
 */

export const BOTANICAL_EXPERIMENT_ID = '7103a042274d';

export const DEMO_PRODUCT_PROFILE: DesignProductProfile = {
  name: 'Discoloration Correcting Serum',
  brand: 'Good Molecules',
  category: 'Serum',
  description:
    'Tinh chất dưỡng da hàng ngày kết cấu mỏng nhẹ (30 mL / 1 fl oz), hỗ trợ cải thiện vùng da sạm màu, vết thâm và giúp tổng thể làn da trông đều màu hơn. Phù hợp cho chu trình skincare sáng và tối.',
  benefits: [
    'Hỗ trợ cải thiện vùng da sạm màu và vết thâm',
    'Giúp tổng thể làn da trông đều màu, rạng rỡ hơn',
    'Kết cấu mỏng nhẹ, phù hợp cho chu trình skincare sáng và tối',
    'Thấm nhanh trước các bước kem dưỡng và dầu dưỡng',
  ],
  visualAttributes: [
    'Chai thủy tinh nâu hổ phách',
    'Nắp ống nhỏ giọt màu trắng',
    'Nhãn vàng phối họa tiết đa sắc',
    'Hộp giấy bán lẻ màu vàng đồng bộ',
  ],
  colorPalette: [
    { name: 'Vàng đặc trưng', hex: '#E6E22E' },
    { name: 'Hồng cánh sen', hex: '#C81D8C' },
    { name: 'Xanh nhãn chai', hex: '#1577C6' },
    { name: 'Thủy tinh hổ phách', hex: '#6B280B' },
    { name: 'Trắng ống nhỏ giọt', hex: '#F6F5F2' },
  ],
  confirmed: false,
  analysisSource: 'demo-fixture',
};

/**
 * Seven visually audited Good Molecules Discoloration Correcting Serum photos
 * acquired from the ReCut `phase5b/inputs/serum/03/` research reference library.
 */
export const DEMO_PRODUCT_REFERENCES: ProductReference[] = [
  {
    id: 'ref-gm-front',
    name: 'Chai sản phẩm mặt trước',
    role: 'front',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum031.jpg',
    isPrimary: true,
    source: 'demo',
    fileName: 'serum031.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:00:00.000Z',
  },
  {
    id: 'ref-gm-alternate',
    name: 'Chai sản phẩm góc nghiêng',
    role: 'alternate',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum035.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum035.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:01:00.000Z',
  },
  {
    id: 'ref-gm-packaging',
    name: 'Sản phẩm và hộp giấy',
    role: 'packaging',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum036.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum036.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:02:00.000Z',
  },
  {
    id: 'ref-gm-applicator',
    name: 'Chai mở nắp và ống nhỏ giọt',
    role: 'applicator',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum032.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum032.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:03:00.000Z',
  },
  {
    id: 'ref-gm-texture',
    name: 'Giọt serum cận cảnh',
    role: 'texture',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum033.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum033.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:04:00.000Z',
  },
  {
    id: 'ref-gm-human',
    name: 'Thử kết cấu trên da',
    role: 'human-scale',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum037.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum037.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:05:00.000Z',
  },
  {
    id: 'ref-gm-rear',
    name: 'Mặt sau nhãn sản phẩm',
    role: 'rear',
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum034.jpg',
    isPrimary: false,
    source: 'demo',
    fileName: 'serum034.jpg',
    mimeType: 'image/jpeg',
    addedAt: '2026-12-15T06:06:00.000Z',
  },
];

export const DEFAULT_CAMPAIGN_SPEC: CampaignSpec = {
  collectionSize: 5,
  imageCount: 5,
  aspectRatio: '1:1',
  dimensions: {
    width: 1024,
    height: 1024,
  },
  humanPresence: 'AUTO',
  creativeBrief: '',
  includeMarketingContent: true,
  customRoleIds: null,
};

export interface MockAssetFixtureSpec {
  imageUrl: string;
  fixtureOrigin: AssetFixtureOrigin;
  campaignExperimentId?: string;
  placeholderNote: string;
  format: 'PNG' | 'JPEG' | 'SVG';
}

/**
 * Approved offline experiment outputs (Cell 13 · Campaign 7103a042274d)
 * for Good Molecules Discoloration Correcting Serum.
 */
export const MOCK_CAMPAIGN_ASSET_FIXTURES: Record<
  SemanticAssetRoleId,
  MockAssetFixtureSpec
> = {
  hero: {
    imageUrl:
      '/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Ảnh từ bộ nghiên cứu ngoại tuyến (Cell 13 · 7103a042274d). Hiển thị ở Chế độ Demo — chưa kết nối tạo ảnh AI trực tiếp.',
    format: 'PNG',
  },
  packaging: {
    imageUrl:
      '/mock-media/design-generation/good-molecules/botanical-editorial/02_packaging.png',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Ảnh từ bộ nghiên cứu ngoại tuyến (Cell 13 · 7103a042274d). Hiển thị ở Chế độ Demo — chưa kết nối tạo ảnh AI trực tiếp.',
    format: 'PNG',
  },
  lifestyle: {
    imageUrl:
      '/mock-media/design-generation/good-molecules/botanical-editorial/03_human_cameo.png',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Ảnh từ bộ nghiên cứu ngoại tuyến (Cell 13 · 7103a042274d). Hiển thị ở Chế độ Demo — chưa kết nối tạo ảnh AI trực tiếp.',
    format: 'PNG',
  },
  artistic: {
    imageUrl:
      '/mock-media/design-generation/good-molecules/botanical-editorial/04_artistic.png',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Ảnh từ bộ nghiên cứu ngoại tuyến (Cell 13 · 7103a042274d). Hiển thị ở Chế độ Demo — chưa kết nối tạo ảnh AI trực tiếp.',
    format: 'PNG',
  },
  texture: {
    imageUrl:
      '/mock-media/design-generation/good-molecules/botanical-editorial/05_texture.png',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Ảnh từ bộ nghiên cứu ngoại tuyến (Cell 13 · 7103a042274d). Hiển thị ở Chế độ Demo — chưa kết nối tạo ảnh AI trực tiếp.',
    format: 'PNG',
  },
  'alternate-hero': {
    imageUrl: '/mock-media/design-generation/good-molecules/refs/serum035.jpg',
    fixtureOrigin: 'experiment-botanical-editorial',
    campaignExperimentId: BOTANICAL_EXPERIMENT_ID,
    placeholderNote:
      'Sử dụng góc chụp thay thế vì chưa có ảnh hộp bao bì trong bộ ảnh đầu vào.',
    format: 'JPEG',
  },
};

export const DEMO_MARKETING_CONTENT: MarketingContent = {
  headline: 'Làn da đều màu, rạng rỡ trong ánh nắng mai.',
  caption:
    'Khám phá Good Molecules Discoloration Correcting Serum — tinh chất dưỡng da kết cấu mỏng nhẹ dùng hàng ngày cho chu trình skincare sáng và tối, hỗ trợ cải thiện vùng da sạm màu, vết thâm và giúp làn da trông đều màu hơn.',
  cta: 'Khám phá ngay Discoloration Correcting Serum',
  hashtags: [
    '#GoodMolecules',
    '#DiscolorationCorrectingSerum',
    '#SkincareHangNgay',
    '#CamHungThienNhien',
    '#SerumDuongDa',
  ],
  version: 1,
  isMockDefault: true,
};

export const THEME_COPY_OPENERS: Record<CreativeThemeId, readonly string[]> = {
  'botanical-editorial': [
    'Làn da đều màu, rạng rỡ trong ánh nắng mai.',
    'Ánh sáng dịu nhẹ đồng hành cùng bước dưỡng da mỗi ngày.',
    'Tinh giản, gần gũi cho chu trình skincare sáng và tối.',
  ],
  'sculptural-luxury': [
    'Nâng tầm chu trình skincare với vẻ đẹp thanh lịch.',
    'Tinh tế trong từng giọt tinh chất dưỡng da hàng ngày.',
    'Khung hình sang trọng tôn vinh thiết kế sản phẩm chủ đạo.',
  ],
  'optical-art': [
    'Độ trong trẻo rõ nét cho làn da trông đều màu hơn.',
    'Ánh sáng chuẩn xác, chăm sóc làn da mỗi ngày.',
    'Góc nhìn hiện đại và tinh gọn cho câu chuyện skincare.',
  ],
  'abstract-liquid': [
    'Kết cấu mỏng nhẹ, thấm nhanh cho bước dưỡng mỗi ngày.',
    'Cảm giác ẩm mượt nhẹ tênh cho chu trình sáng và tối.',
    'Tinh chất trong mượt lan tỏa sức sống trên làn da.',
  ],
  'clinical-science': [
    'Công thức tinh giản, rõ ràng cho chu trình dưỡng da đều đặn.',
    'Chăm sóc da chuẩn mực, tập trung vào vẻ đều màu tự nhiên.',
    'Lựa chọn gọn gàng cho bước serum sáng và tối mỗi ngày.',
  ],
  'modern-bold': [
    'Sắc màu nổi bật, thu hút mọi ánh nhìn trên bảng tin.',
    'Năng lượng hiện đại cho chai serum quen thuộc mỗi ngày.',
    'Phong cách phá cách giúp sản phẩm tỏa sáng ngay khung hình đầu tiên.',
  ],
};

export function createInitialDesignDraft(): DesignCampaignDraft {
  return {
    customCampaignTitle: null,
    product: {
      ...DEMO_PRODUCT_PROFILE,
      benefits: [...DEMO_PRODUCT_PROFILE.benefits],
      visualAttributes: [...DEMO_PRODUCT_PROFILE.visualAttributes],
      colorPalette: DEMO_PRODUCT_PROFILE.colorPalette.map((item) => ({ ...item })),
    },
    references: DEMO_PRODUCT_REFERENCES.map((ref) => ({ ...ref })),
    selectedThemeId: DEFAULT_CREATIVE_THEME_ID,
    spec: {
      ...DEFAULT_CAMPAIGN_SPEC,
      dimensions: { ...DEFAULT_CAMPAIGN_SPEC.dimensions },
    },
    snapshot: null,
    generationStatus: 'idle',
    assets: [],
    marketingContent: {
      ...DEMO_MARKETING_CONTENT,
      hashtags: [...DEMO_MARKETING_CONTENT.hashtags],
    },
    simulatedFailureRole: null,
  };
}
