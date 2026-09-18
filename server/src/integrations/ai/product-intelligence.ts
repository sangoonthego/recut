import type { components } from '../../../../contracts/generated/internal-ai';
import { extractProductFacts } from '../../../../ai/capabilities/product-intelligence';
import { validateContract } from '../../../../contracts/runtime';

export type ProductIntelligence = (input: components['schemas']['ProductIntelligenceInput']) => Promise<unknown>;
export const localProductIntelligence: ProductIntelligence = extractProductFacts;

export async function validatedProductIntelligence(provider: ProductIntelligence,
  input: components['schemas']['ProductIntelligenceInput']) {
  validateContract('ProductIntelligenceInput', input);
  const output = await provider(input);
  validateContract('ProductIntelligenceResult', output);
  return output as components['schemas']['ProductIntelligenceResult'];
}
