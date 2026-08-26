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

export const defaultCreativeSettings: CreativeSettings = {
  tone: 'Luxury',
  language: 'Tiếng Việt',
  duration: '30s',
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
