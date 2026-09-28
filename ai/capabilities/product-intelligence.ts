import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';
import { provenance } from '../providers/deterministic';

type Input = components['schemas']['ProductIntelligenceInput'];
type Output = components['schemas']['ProductIntelligenceResult'];

export async function extractProductFacts(input: Input): Promise<Output> {
  validateContract('ProductIntelligenceInput', input);
  const suppliedBenefits = input.input.benefits ?? [];
  const suppliedIngredients = input.input.ingredients ?? [];
  const suppliedClaims = input.input.claims ?? [];
  const missingFields = [
    !input.input.productType && 'productType',
    suppliedBenefits.length === 0 && 'benefits',
    suppliedIngredients.length === 0 && 'ingredients',
    suppliedClaims.length === 0 && 'claims',
    !input.input.targetAudience && 'targetAudience',
  ].filter((field): field is string => Boolean(field));
  // Source URLs remain evidence metadata. This capability never fetches them or invents claims.
  const result: Output = {
    taskId: input.taskId,
    facts: {
      name: input.input.name,
      brand: input.input.brand,
      category: input.input.category,
      summary: input.input.description,
      ...(input.input.productType ? { productType: input.input.productType } : {}),
      benefits: suppliedBenefits,
      usps: suppliedBenefits.slice(0, 3),
      ingredients: suppliedIngredients,
      claims: suppliedClaims,
      ...(input.input.targetAudience ? { targetAudience: input.input.targetAudience } : {}),
      useCases: [],
      evidence: [
        { field: 'name', value: input.input.name, source: 'product-input' },
        { field: 'brand', value: input.input.brand, source: 'product-input' },
        { field: 'summary', value: input.input.description, source: 'product-input' },
        ...suppliedBenefits.map(value => ({ field: 'benefit', value, source: 'product-input' as const })),
        ...suppliedIngredients.map(value => ({ field: 'ingredient', value, source: 'product-input' as const })),
        ...suppliedClaims.map(value => ({ field: 'claim', value, source: 'user-claim' as const })),
        ...(input.input.sourceUrl ? [{ field: 'sourceUrl', value: input.input.sourceUrl, source: 'source-url' as const }] : []),
      ],
      missingFields,
    },
    provenance: provenance(input),
  };
  validateContract('ProductIntelligenceResult', result);
  return result;
}
