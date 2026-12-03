import type { components } from '../../../../contracts/generated/public';
import type { ProductMediaItem } from '../../../api/product-media';
import type { ProductReviewView } from '../model/product-review';

/** Server DTO → view data. Never fabricate the demo model's price, reviews or AI tags. */
export function productProfileView(profile: components['schemas']['ProductProfile']) {
  return {
    id: profile.id,
    heading: `${profile.facts.brand} · ${profile.facts.name}`,
    description: profile.facts.summary,
    category: profile.facts.category,
    claims: profile.facts.claims,
    revisionLabel: `Phiên bản ${profile.version}`,
    isSimulation: profile.provenance.simulated,
  };
}

/** Authoritative Profile DTO -> existing Product Profile workspace view model. */
export function productProfileWorkspaceView(
  state: components['schemas']['ProductProfileState'],
  mediaItems: readonly ProductMediaItem[] = [],
  mediaUrls: Readonly<Record<string, string>> = {},
): ProductReviewView | undefined {
  if (!state.profile) return undefined;
  const { product, profile } = state;
  const facts = profile.facts;
  const labels = [product.productType, ...facts.benefits.slice(0, 3)].filter((value): value is string => Boolean(value));
  const orderedMedia = [...mediaItems].sort((a, b) => (a.role === 'hero' ? -1 : b.role === 'hero' ? 1 : 0));
  const assets = orderedMedia.length > 0
    ? orderedMedia.map((item) => ({
        id: item.id,
        title: item.originalFilename || facts.name,
        src: mediaUrls[item.id] ?? `/api/v1/product-media/${encodeURIComponent(item.id)}/content`,
        selected: true,
        isHero: item.role === 'hero',
      }))
    : [{ id: 'profile-local-preview', title: facts.name,
        src: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"%3E%3Crect width="300" height="300" fill="%23e7e5e4"/%3E%3Cpath d="M100 80h100v140H100z" fill="%23a8a29e"/%3E%3C/svg%3E', selected: true, isHero: true }];
  return {
    name: facts.name,
    brand: facts.brand,
    category: product.productType ?? facts.category,
    price: '—',
    description: facts.summary,
    benefits: facts.benefits,
    claims: facts.claims,
    ingredients: facts.ingredients,
    targetAudience: facts.targetAudience ?? 'Chưa có dữ liệu',
    reviews: { total: 0, positivePercent: 0, quotes: [] },
    aiTags: labels.map((label, index) => ({ id: `profile-${index}`, label, icon: index === 0 ? 'cream' : 'hydrating' })),
    assets,
    signals: { images: orderedMedia.length, benefits: facts.benefits.length, claims: facts.claims.length,
      reviews: 0, ingredients: facts.ingredients.length, variants: 0 },
    preDnaSettings: { market: 'Việt Nam', language: 'Tiếng Việt', objective: 'Chuyển đổi', format: '9:16', duration: '30s' },
    sourceType: product.sourceUrl ? 'url' : 'manual',
    sourcePlatform: product.sourceUrl ? 'product_page' : 'manual',
    ...(product.sourceUrl ? { sourceUrl: product.sourceUrl } : {}),
  };
}

export const persistedForm = (product: components['schemas']['Product']) => ({ name: product.name, brand: product.brand,
  category: product.productType ?? '', price: '—', description: product.description });
