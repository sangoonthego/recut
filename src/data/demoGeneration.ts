export interface ExtractedProductInfo {
  name: string;
  brand: string;
  category: string;
  price: string;
  description: string;
  benefits: string[];
  claims: string[];
  ingredients: string[];
  reviews: {
    total: number;
    positivePercent: number;
    quotes: string[];
  };
  aiTags: Array<{
    id: string;
    label: string;
    icon: 'cream' | 'hydrating' | 'barrier' | 'sensitive';
  }>;
  assets: Array<{
    id: string;
    title: string;
    src: string;
    selected: boolean;
    isHero?: boolean;
  }>;
  signals: {
    images: number;
    benefits: number;
    claims: number;
    reviews: number;
    ingredients: number;
    variants: number;
  };
  preDnaSettings: {
    market: string;
    language: string;
    objective: string;
    format: string;
    duration: string;
  };
  sourceType?: 'url' | 'manual';
  sourcePlatform?: 'tiktok_shop' | 'shopee' | 'amazon' | 'product_page' | 'manual' | 'unknown';
  sourceUrl?: string;
  targetAudience?: string;
}

export interface DemoProductDraft {
  name: string;
  brand: string;
  category: string;
  family: 'Skincare' | 'Cosmetics';
  price: string;
  targetAudience: string;
  description: string;
  benefits: string[];
  ingredients: string[];
  claims: string[];
  selectedImage: string;
  customImageUrl: string;
}

export const emptyDemoProductDraft: DemoProductDraft = {
  name: '',
  brand: '',
  category: '',
  family: 'Skincare',
  price: '',
  targetAudience: '',
  description: '',
  benefits: [],
  ingredients: [],
  claims: [],
  selectedImage: '/mock-media/generation/nuvia-cream.jpg',
  customImageUrl: '',
};

export function createEmptyManualForm(demo: boolean): DemoProductDraft {
  return {
    ...emptyDemoProductDraft,
    benefits: [],
    ingredients: [],
    claims: [],
    selectedImage: demo ? emptyDemoProductDraft.selectedImage : '',
  };
}

export interface CreativeSettings {
  tone: 'Chuyên nghiệp' | 'Luxury' | 'Thân thiện' | 'Clinical' | 'Năng động' | 'Tối giản';
  language: string;
  duration: '15s' | '30s' | '45s';
  format: '9:16' | '1:1' | '16:9';
  objective: 'Chuyển đổi' | 'Nhận biết' | 'Click';
  platform: 'TikTok' | 'Meta Reels' | 'YouTube Shorts';
}

export interface ContentAngle {
  id: string;
  rank: number;
  title: string;
  suitability: number;
  description: string;
  image: string;
  imageOverlayBadge?: string;
  reasons: string[];
  sources: string[];
  isLimited?: boolean;
  limitedReason?: string;
}

export const demoNuviaProductAnalysis: ExtractedProductInfo = {
  name: 'Nuvia Ceramide Barrier Cream',
  brand: 'Nuvia',
  category: 'Skincare / Cream',
  price: '349.000đ',
  sourceType: 'url',
  sourcePlatform: 'product_page',
  sourceUrl: 'https://nuvia.com/products/ceramide-cream',
  targetAudience: 'Nữ 22-35 tuổi, da nhạy cảm hoặc đang phục hồi',
  description: 'Kem dưỡng phục hồi hàng rào da với Ceramide, Panthenol và Squalane giúp cấp ẩm sâu, làm dịu da và giảm khô rát. Phù hợp cho da nhạy cảm.',
  benefits: [
    'Phục hồi hàng rào da',
    'Cấp ẩm',
    'Làm dịu da',
  ],
  claims: [
    'Phục hồi hàng rào da',
    'Giảm khô rát',
    'Dưỡng ẩm sâu',
  ],
  ingredients: [
    'Ceramide',
    'Panthenol',
    'Squalane',
    'Niacinamide',
  ],
  reviews: {
    total: 128,
    positivePercent: 84,
    quotes: [
      '“Dùng 1 tuần thấy da ẩm hơn, bớt khô rát hẳn.”',
      '“Kem mỏng nhẹ, thấm nhanh, da nhạy cảm dùng OK.”',
      '“Phục hồi da sau treatment rất tốt, sẽ mua lại.”',
    ],
  },
  aiTags: [
    { id: 'tag-1', label: 'Cream', icon: 'cream' },
    { id: 'tag-2', label: 'Hydrating', icon: 'hydrating' },
    { id: 'tag-3', label: 'Barrier repair', icon: 'barrier' },
    { id: 'tag-4', label: 'Sensitive skin', icon: 'sensitive' },
  ],
  assets: [
    {
      id: 'asset-1',
      title: 'Ảnh chính trên nền đá tự nhiên',
      src: '/mock-media/generation/nuvia-cream.jpg',
      selected: true,
      isHero: true,
    },
    {
      id: 'asset-2',
      title: 'Ảnh cận tuýp kem đứng',
      src: '/mock-media/projects/nuvia-cream-creator.jpg',
      selected: true,
    },
    {
      id: 'asset-3',
      title: 'Texture kem mỏng nhẹ trên đá',
      src: '/mock/mock-15.jpg',
      selected: false,
    },
    {
      id: 'asset-4',
      title: 'Hộp sản phẩm và bao bì',
      src: '/mock/mock-16.jpg',
      selected: false,
    },
    {
      id: 'asset-5',
      title: 'Hạt nước dưỡng ẩm',
      src: '/mock/mock-17.jpg',
      selected: false,
    },
  ],
  signals: {
    images: 4,
    benefits: 6,
    claims: 3,
    reviews: 128,
    ingredients: 7,
    variants: 2,
  },
  preDnaSettings: {
    market: 'Việt Nam',
    language: 'Tiếng Việt',
    objective: 'Chuyển đổi',
    format: '9:16',
    duration: '30s',
  },
};

export function buildDemoProductProfile(draft: DemoProductDraft): ExtractedProductInfo {
  const hasDraftContent = Boolean(
    draft.name.trim()
      || draft.brand.trim()
      || draft.category.trim()
      || draft.price.trim()
      || draft.targetAudience.trim()
      || draft.description.trim()
      || draft.benefits.length > 0
      || draft.ingredients.length > 0
      || draft.claims.length > 0
      || draft.customImageUrl.trim(),
  );

  if (!hasDraftContent) {
    return {
      ...demoNuviaProductAnalysis,
      benefits: [...demoNuviaProductAnalysis.benefits],
      claims: [...demoNuviaProductAnalysis.claims],
      ingredients: [...demoNuviaProductAnalysis.ingredients],
      assets: demoNuviaProductAnalysis.assets.map((a) => ({ ...a })),
    };
  }

  const name = draft.name.trim() || demoNuviaProductAnalysis.name;
  const brand = draft.brand.trim() || demoNuviaProductAnalysis.brand;
  const category = draft.category.trim() || demoNuviaProductAnalysis.category;
  const price = draft.price.trim() || demoNuviaProductAnalysis.price;
  const targetAudience = draft.targetAudience.trim() || demoNuviaProductAnalysis.targetAudience;
  const description = draft.description.trim() || demoNuviaProductAnalysis.description;
  const benefits = draft.benefits.length > 0 ? [...draft.benefits] : [...demoNuviaProductAnalysis.benefits];
  const ingredients = draft.ingredients.length > 0 ? [...draft.ingredients] : [...demoNuviaProductAnalysis.ingredients];
  const claims = draft.claims.length > 0 ? [...draft.claims] : [...demoNuviaProductAnalysis.claims];
  const heroSrc = draft.customImageUrl.trim() || draft.selectedImage || demoNuviaProductAnalysis.assets[0].src;
  const existingHero = demoNuviaProductAnalysis.assets.find((a) => a.src === heroSrc);
  const assets = existingHero
    ? demoNuviaProductAnalysis.assets.map((a) => ({
        ...a,
        isHero: a.src === heroSrc,
        selected: a.selected || a.src === heroSrc,
      }))
    : [
        { id: 'asset-user-hero', title: name, src: heroSrc, selected: true, isHero: true },
        ...demoNuviaProductAnalysis.assets.map((a) => ({ ...a, isHero: false })),
      ];

  return {
    ...demoNuviaProductAnalysis,
    name,
    brand,
    category,
    price,
    targetAudience,
    description,
    benefits,
    ingredients,
    claims,
    assets,
    signals: {
      ...demoNuviaProductAnalysis.signals,
      images: assets.length,
      benefits: benefits.length,
      claims: claims.length,
      ingredients: ingredients.length,
    },
    sourceType: 'manual',
    sourcePlatform: 'manual',
    sourceUrl: undefined,
  };
}

export const defaultCreativeSettings: CreativeSettings = {
  tone: 'Luxury',
  language: 'Tiếng Việt',
  duration: '15s',
  format: '9:16',
  objective: 'Chuyển đổi',
  platform: 'TikTok',
};

export const demoProductDnaSummary = {
  productName: 'Nuvia Ceramide Barrier Cream',
  price: '349.000đ',
  image: '/mock-media/generation/nuvia-cream.jpg',
  benefit: 'phục hồi hàng rào da',
  proof: 'Ceramide + 128 review',
  suggestedTone: 'trustworthy / clean',
  audienceCue: 'Nữ 18–35',
  recutSuggestions: [
    'Ưu tiên demo trực quan',
    'Mở đầu bằng pain nhẹ',
    'Hợp với style proof-first',
  ],
};

export const demoContentAngles: ContentAngle[] = [
  {
    id: 'angle-1',
    rank: 1,
    title: 'Proof-first Demo',
    suitability: 82,
    description: 'Mở bằng bằng chứng trực quan và texture sản phẩm.',
    image: '/mock/mock-15.jpg',
    imageOverlayBadge: '60H tăng cường hàng rào da',
    reasons: [
      'Ceramide là proof mạnh',
      '128 review tích cực',
      'Hợp video skincare demo',
    ],
    sources: ['Phân tích sản phẩm', 'Review', 'Pattern Memory'],
  },
  {
    id: 'angle-2',
    rank: 2,
    title: 'Benefit-first Hook',
    suitability: 76,
    description: 'Đặt lợi ích chính lên đầu để mở hook nhanh.',
    image: '/mock-media/projects/nuvia-cream-creator.jpg',
    imageOverlayBadge: 'Phục hồi hàng rào da chỉ sau 7 ngày',
    reasons: [
      'Benefit rõ ràng',
      'Phù hợp người xem mới',
    ],
    sources: ['Product Analysis', 'Claim'],
  },
  {
    id: 'angle-3',
    rank: 3,
    title: 'Problem → Solution',
    suitability: 74,
    description: 'Nêu pain point rồi reveal giải pháp ngắn gọn.',
    image: '/mock/mock-1.jpg',
    imageOverlayBadge: 'Da yếu, dễ kích ứng? Hàng rào da suy yếu?',
    reasons: [
      'Pain về hàng rào da rõ',
      'Hợp storytelling ngắn',
    ],
    sources: ['Review', 'Benefit'],
  },
  {
    id: 'angle-4',
    rank: 4,
    title: 'Review-led UGC',
    suitability: 69,
    description: 'Dùng social proof và review để tăng độ tin cậy.',
    image: '/mock/mock-22.jpg',
    imageOverlayBadge: 'Review thật từ khách hàng',
    reasons: [
      'Social proof từ 128 review',
      'Tăng độ tin cậy cho brand mới',
    ],
    sources: ['Review'],
    isLimited: true,
    limitedReason: 'Cần thêm footage creator / testimonial',
  },
];

export interface ScriptSegment {
  timeRange: string;
  role: 'HOOK' | 'REVEAL' | 'DEMO' | 'CTA';
  text: string;
  durationSeconds: number;
  visualPrompt?: string;
}

export interface DemoScript {
  id: string;
  number: string;
  title: string;
  duration: string;
  durationSeconds: number;
  hookType: string;
  summary: string;
  isAiRecommended?: boolean;
  angleId?: string;
  segments: ScriptSegment[];
  whySuitable: string[];
  sources: string[];
  recutInsight: string;
  timelineStructure: Array<{
    role: string;
    range: string;
    startSec: number;
    endSec: number;
    color: string;
    legendColor: string;
    label: string;
    percentage: number;
  }>;
}

export const demoScripts: DemoScript[] = [
  {
    id: 'script-1',
    number: '01',
    title: 'Proof Preview Hook',
    duration: '15 giây',
    durationSeconds: 15,
    hookType: 'Proof-first Demo',
    summary: 'Mở bằng bằng chứng (ceramide + texture) để tạo niềm tin ngay từ 3 giây đầu.',
    isAiRecommended: true,
    angleId: 'angle-1',
    segments: [
      {
        timeRange: '0s – 3s',
        role: 'HOOK',
        text: 'Kem dưỡng không chỉ cấp ẩm — mà còn giúp hàng rào da phục hồi tốt hơn?',
        durationSeconds: 3,
        visualPrompt: 'Cận cảnh texture kem thẩm thấu tức thì trên nền da khô, phóng to phân tử màng ẩm.',
      },
      {
        timeRange: '3s – 6s',
        role: 'REVEAL',
        text: 'Đây là Nuvia Ceramide Barrier Cream.',
        durationSeconds: 3,
        visualPrompt: 'Chuyển cảnh tuýp kem Nuvia xoay 3D với ánh sáng studio tinh tế trên nền đá tự nhiên.',
      },
      {
        timeRange: '6s – 11s',
        role: 'DEMO',
        text: 'Chất kem mịn, thấm nhanh, dễ tán và không bí da. Phù hợp dùng mỗi ngày, kể cả da nhạy cảm.',
        durationSeconds: 5,
        visualPrompt: 'Thoa kem lên mu bàn tay và má người mẫu, da căng bóng tự nhiên không bóng dầu.',
      },
      {
        timeRange: '11s – 15s',
        role: 'CTA',
        text: 'Nếu bạn cần một routine phục hồi đơn giản, đây là lựa chọn đáng thử.',
        durationSeconds: 4,
        visualPrompt: 'Bộ sản phẩm kèm badge cam kết chính hãng và nút Mua ngay trên TikTok Shop.',
      },
    ],
    whySuitable: [
      'Ceramide là proof mạnh nhất của sản phẩm.',
      'Có 128 review tích cực liên quan đến phục hồi da.',
      'Phù hợp góc nội dung Proof-first Demo và tone Luxury.',
    ],
    sources: ['Product Analysis', 'Ingredients', 'Review Data', 'Pattern Memory'],
    recutInsight: 'Kịch bản này tập trung vào bằng chứng và trải nghiệm sản phẩm, phù hợp để tạo niềm tin nhanh trong 3 giây đầu.',
    timelineStructure: [
      { role: 'HOOK', range: '0–3s', startSec: 0, endSec: 3, color: 'bg-primary', legendColor: 'bg-primary', label: 'Hook (0–3s)', percentage: 20 },
      { role: 'REVEAL', range: '3–6s', startSec: 3, endSec: 6, color: 'bg-[#404040]', legendColor: 'bg-[#404040]', label: 'Reveal (3–6s)', percentage: 20 },
      { role: 'DEMO', range: '6–11s', startSec: 6, endSec: 11, color: 'bg-[#666666]', legendColor: 'bg-[#666666]', label: 'Demo (6–11s)', percentage: 33.33 },
      { role: 'CTA', range: '11–15s', startSec: 11, endSec: 15, color: 'bg-[#888888]', legendColor: 'bg-[#888888]', label: 'CTA (11–15s)', percentage: 26.67 },
    ],
  },
  {
    id: 'script-2',
    number: '02',
    title: 'Problem → Solution',
    duration: '15 giây',
    durationSeconds: 15,
    hookType: 'Problem Hook',
    summary: 'Nêu vấn đề da khô, hàng rào da yếu rồi đưa ra giải pháp với sản phẩm.',
    isAiRecommended: false,
    angleId: 'angle-3',
    segments: [
      {
        timeRange: '0s – 3s',
        role: 'HOOK',
        text: 'Da khô căng, bong tróc và dễ kích ứng dù đã cấp ẩm nhiều bước?',
        durationSeconds: 3,
        visualPrompt: 'Biểu cảm khó chịu của creator khi chạm vào vùng da khô rát, nền mờ tối nhẹ.',
      },
      {
        timeRange: '3s – 6s',
        role: 'REVEAL',
        text: 'Vấn đề nằm ở hàng rào bảo vệ da bị suy yếu — cần giải pháp phục hồi chuyên sâu.',
        durationSeconds: 3,
        visualPrompt: 'Đồ họa mô phỏng lớp sừng bị nứt nẻ và phân tử ceramide lấp đầy khoảng trống.',
      },
      {
        timeRange: '6s – 11s',
        role: 'DEMO',
        text: 'Nuvia Ceramide Cream bổ sung trực tiếp 3 loại Ceramide thiết yếu, củng cố màng ẩm tức thì.',
        durationSeconds: 5,
        visualPrompt: 'Creator apply kem, làn da lập tức mịn màng, làm dịu vùng đỏ rát nhanh chóng.',
      },
      {
        timeRange: '11s – 15s',
        role: 'CTA',
        text: 'Trải nghiệm làn da khỏe mịn ngay hôm nay cùng Nuvia.',
        durationSeconds: 4,
        visualPrompt: 'Logo Nuvia và ưu đãi voucher độc quyền hôm nay.',
      },
    ],
    whySuitable: [
      'Đánh trúng pain point phổ biến của người dùng da khô nhạy cảm.',
      'Dẫn dắt giải pháp tự nhiên và tạo độ tin cậy khoa học cao.',
      'Tỷ lệ giữ chân người xem tốt trong 3s đầu nhờ câu hỏi đồng cảm.',
    ],
    sources: ['Product Analysis', 'Review Data', 'Pattern Memory'],
    recutInsight: 'Kịch bản khai thác nỗi đau da suy yếu để tạo sự đồng cảm trước khi đưa ra sản phẩm như một giải pháp phục hồi tối ưu.',
    timelineStructure: [
      { role: 'HOOK', range: '0–3s', startSec: 0, endSec: 3, color: 'bg-primary', legendColor: 'bg-primary', label: 'Hook (0–3s)', percentage: 20 },
      { role: 'REVEAL', range: '3–6s', startSec: 3, endSec: 6, color: 'bg-[#404040]', legendColor: 'bg-[#404040]', label: 'Reveal (3–6s)', percentage: 20 },
      { role: 'DEMO', range: '6–11s', startSec: 6, endSec: 11, color: 'bg-[#666666]', legendColor: 'bg-[#666666]', label: 'Demo (6–11s)', percentage: 33.33 },
      { role: 'CTA', range: '11–15s', startSec: 11, endSec: 15, color: 'bg-[#888888]', legendColor: 'bg-[#888888]', label: 'CTA (11–15s)', percentage: 26.67 },
    ],
  },
  {
    id: 'script-3',
    number: '03',
    title: 'Benefit-first Hook',
    duration: '12 giây',
    durationSeconds: 12,
    hookType: 'Benefit-first',
    summary: 'Mở bằng lợi ích nổi bật để thu hút người xem mới nhanh & nhẹ nhàng.',
    isAiRecommended: false,
    angleId: 'angle-2',
    segments: [
      {
        timeRange: '0s – 3s',
        role: 'HOOK',
        text: 'Khóa ẩm 60H và phục hồi da nhạy cảm chỉ với 1 bước kem dưỡng!',
        durationSeconds: 3,
        visualPrompt: 'Chữ động 60H LOCK MOISTURE bật sáng cùng hình ảnh giọt nước căng mọng.',
      },
      {
        timeRange: '3s – 5s',
        role: 'REVEAL',
        text: 'Nuvia Ceramide Barrier Cream — giải pháp tinh gọn mỗi sáng tối.',
        durationSeconds: 2,
        visualPrompt: 'Sản phẩm xuất hiện rạng rỡ giữa không gian tươi sáng, tự nhiên.',
      },
      {
        timeRange: '5s – 9s',
        role: 'DEMO',
        text: 'Chất kem tan nhanh, màng ẩm nhẹ tênh không bóng nhờn.',
        durationSeconds: 4,
        visualPrompt: 'Thử nghiệm thấm dầu sau khi thoa kem — giấy thấm dầu hoàn toàn sạch bóng.',
      },
      {
        timeRange: '9s – 12s',
        role: 'CTA',
        text: 'Nâng niu hàng rào da khỏe mạnh cùng Nuvia ngay hôm nay.',
        durationSeconds: 3,
        visualPrompt: 'Call-to-action click giỏ hàng góc trái màn hình.',
      },
    ],
    whySuitable: [
      'Thông điệp súc tích, ngắn gọn 12 giây, tối ưu chi phí phân phối video.',
      'Nhấn mạnh trực tiếp vào kết quả khóa ẩm 60H đã kiểm chứng.',
      'Dễ tiếp cận nhóm khách hàng bận rộn thích routine tối giản.',
    ],
    sources: ['Product Analysis', 'Claim', 'Pattern Memory'],
    recutInsight: 'Kịch bản ngắn gọn, phù hợp chạy chiến dịch reach rộng với thông điệp lợi ích trực diện và nhịp độ nhanh.',
    timelineStructure: [
      { role: 'HOOK', range: '0–3s', startSec: 0, endSec: 3, color: 'bg-primary', legendColor: 'bg-primary', label: 'Hook (0–3s)', percentage: 25 },
      { role: 'REVEAL', range: '3–5s', startSec: 3, endSec: 5, color: 'bg-[#404040]', legendColor: 'bg-[#404040]', label: 'Reveal (3–5s)', percentage: 16.67 },
      { role: 'DEMO', range: '5–9s', startSec: 5, endSec: 9, color: 'bg-[#666666]', legendColor: 'bg-[#666666]', label: 'Demo (5–9s)', percentage: 33.33 },
      { role: 'CTA', range: '9–12s', startSec: 9, endSec: 12, color: 'bg-[#888888]', legendColor: 'bg-[#888888]', label: 'CTA (9–12s)', percentage: 25 },
    ],
  },
];

export interface GenerationVariant {
  id: string;
  letter: 'A' | 'B' | 'C';
  title: string;
  tag: string;
  approvedScriptId: string;
  approvedScriptVersion: number;
  strategyId: string;
  variationAxis: 'hook_execution';
  changedRegion: '0-3s';
  changeDescription: string;
  voiceoverQuote: string;
  onScreenText: string;
  openingVisual: string;
  videoDuration: string;
  thumbnailSrc: string;
  lockedProperties: {
    scriptBody: string;
    contentAngle: string;
    proofClaim: string;
    ctaOffer: string;
    duration: string;
    format: string;
  };
  comparisonData: {
    hookType: string;
    hookColor: string;
    angle: string;
    proof: string;
    cta: string;
    duration: string;
  };
  insight: string;
  defaultSelected: boolean;
}

export const demoGenerationVariants: GenerationVariant[] = [
  {
    id: 'var-a',
    letter: 'A',
    title: 'Outcome Hook',
    tag: 'Hook execution',
    approvedScriptId: 'script-1',
    approvedScriptVersion: 1,
    strategyId: 'strat-hook-execution',
    variationAxis: 'hook_execution',
    changedRegion: '0-3s',
    changeDescription: '0–3s · Mở bằng outcome preview',
    voiceoverQuote: 'Sau 7 ngày, da mình đỡ khô căng rõ rệt.',
    onScreenText: 'SAU 7 NGÀY, DA MÌNH ĐỠ KHÔ CĂNG RÕ RỆT.',
    openingVisual: 'Creator + result/outcome preview',
    videoDuration: '15s',
    thumbnailSrc: '/mock/mock-1.jpg',
    lockedProperties: {
      scriptBody: 'Kịch bản: Giống nhau',
      contentAngle: 'Góc nội dung: Giống nhau',
      proofClaim: 'Ceramide + review',
      ctaOffer: 'CTA mua ngay',
      duration: '15s',
      format: '9:16',
    },
    comparisonData: {
      hookType: 'Outcome',
      hookColor: 'text-primary font-bold',
      angle: 'Giống nhau',
      proof: 'Giống nhau',
      cta: 'Giống nhau',
      duration: '15s',
    },
    insight: 'mạnh về outcome nhanh',
    defaultSelected: true,
  },
  {
    id: 'var-b',
    letter: 'B',
    title: 'Question Hook',
    tag: 'Hook execution',
    approvedScriptId: 'script-1',
    approvedScriptVersion: 1,
    strategyId: 'strat-hook-execution',
    variationAxis: 'hook_execution',
    changedRegion: '0-3s',
    changeDescription: '0–3s · Mở bằng câu hỏi trực diện',
    voiceoverQuote: 'Da vẫn khô căng dù đã dùng kem dưỡng?',
    onScreenText: 'DA VẪN KHÔ CĂNG DÙ ĐÃ DÙNG KEM DƯỠNG?',
    openingVisual: 'Creator + pain point',
    videoDuration: '15s',
    thumbnailSrc: '/mock-media/projects/nuvia-cream-creator.jpg',
    lockedProperties: {
      scriptBody: 'Kịch bản: Giống nhau',
      contentAngle: 'Góc nội dung: Giống nhau',
      proofClaim: 'Ceramide + review',
      ctaOffer: 'CTA mua ngay',
      duration: '15s',
      format: '9:16',
    },
    comparisonData: {
      hookType: 'Question',
      hookColor: 'text-primary font-bold',
      angle: 'Giống nhau',
      proof: 'Giống nhau',
      cta: 'Giống nhau',
      duration: '15s',
    },
    insight: 'nhấn pain point rõ hơn',
    defaultSelected: true,
  },
  {
    id: 'var-c',
    letter: 'C',
    title: 'Proof Preview',
    tag: 'Hook execution',
    approvedScriptId: 'script-1',
    approvedScriptVersion: 1,
    strategyId: 'strat-hook-execution',
    variationAxis: 'hook_execution',
    changedRegion: '0-3s',
    changeDescription: '0–3s · Mở bằng bằng chứng sản phẩm',
    voiceoverQuote: 'Ceramide có thực sự giúp phục hồi hàng rào da?',
    onScreenText: 'CERAMIDE CÓ THỰC SỰ GIÚP PHỤC HỒI HÀNG RÀO DA?',
    openingVisual: 'Product + ingredient / texture',
    videoDuration: '15s',
    thumbnailSrc: '/mock-media/generation/nuvia-cream.jpg',
    lockedProperties: {
      scriptBody: 'Kịch bản: Giống nhau',
      contentAngle: 'Góc nội dung: Giống nhau',
      proofClaim: 'Ceramide + review',
      ctaOffer: 'CTA mua ngay',
      duration: '15s',
      format: '9:16',
    },
    comparisonData: {
      hookType: 'Proof preview',
      hookColor: 'text-primary font-bold',
      angle: 'Giống nhau',
      proof: 'Giống nhau',
      cta: 'Giống nhau',
      duration: '15s',
    },
    insight: 'thiên về educational/proof',
    defaultSelected: false,
  },
];


