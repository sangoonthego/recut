import type { components } from '../../contracts/generated/public';
import type { ExtractedProductInfo } from '../data/demoGeneration';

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
export function productProfileWorkspaceView(state: components['schemas']['ProductProfileState']): ExtractedProductInfo | undefined {
  if (!state.profile) return undefined;
  const { product, profile } = state;
  const facts = profile.facts;
  const labels = [product.productType, ...facts.benefits.slice(0, 3)].filter((value): value is string => Boolean(value));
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
    assets: [{ id: 'profile-local-preview', title: facts.name,
      src: '/mock-media/generation/nuvia-cream.jpg', selected: true, isHero: true }],
    signals: { images: 0, benefits: facts.benefits.length, claims: facts.claims.length,
      reviews: 0, ingredients: facts.ingredients.length, variants: 0 },
    preDnaSettings: { market: 'Việt Nam', language: 'Tiếng Việt', objective: 'Chuyển đổi', format: '9:16', duration: '30s' },
    sourceType: product.sourceUrl ? 'url' : 'manual',
    sourcePlatform: product.sourceUrl ? 'product_page' : 'manual',
    ...(product.sourceUrl ? { sourceUrl: product.sourceUrl } : {}),
  };
}
