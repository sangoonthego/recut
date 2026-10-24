import type { components } from '../../../../contracts/generated/public';
import type { ProductDraft } from '../model/product-draft';

/** Only explicitly supplied facts; media previews/price are not supported by this DTO. */
export function productInputFromDraft(draft: ProductDraft, sourceUrl?: string): components['schemas']['ProductInput'] {
  return {
    name: draft.name.trim(), brand: draft.brand.trim(), category: draft.family ?? 'Skincare', description: draft.description.trim(),
    benefits: draft.benefits.map(value => value.trim()), ingredients: draft.ingredients.map(value => value.trim()),
    claims: draft.claims.map(value => value.trim()),
    ...(draft.category.trim() ? { productType: draft.category.trim() } : {}),
    ...(draft.targetAudience.trim() ? { targetAudience: draft.targetAudience.trim() } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
  };
}
