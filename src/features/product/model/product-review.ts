export interface ProductReviewView {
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

export const blankReview: ProductReviewView = {
  name: '', brand: '', category: '', price: '—', description: '', benefits: [], ingredients: [], claims: [],
  targetAudience: '', reviews: { total: 0, positivePercent: 0, quotes: [] }, aiTags: [], assets: [],
  signals: { images: 0, benefits: 0, claims: 0, reviews: 0, ingredients: 0, variants: 0 },
  preDnaSettings: { market: 'Việt Nam', language: 'Tiếng Việt', objective: 'Chuyển đổi', format: '9:16', duration: '30s' },
  sourceType: 'manual', sourcePlatform: 'manual',
};
export const reviewForm = (data: ProductReviewView) => ({ name: data.name, brand: data.brand, category: data.category,
  price: data.price, description: data.description });
