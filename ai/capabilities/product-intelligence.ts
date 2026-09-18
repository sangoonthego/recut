import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';
import { provenance } from '../providers/deterministic';

type Input = components['schemas']['ProductIntelligenceInput'];
type Output = components['schemas']['ProductIntelligenceResult'];

export async function extractProductFacts(input: Input): Promise<Output> {
  validateContract('ProductIntelligenceInput', input);
  // Source URLs are metadata only. Do not fetch untrusted URLs or invent claims.
  const result: Output = {
    taskId: input.taskId,
    facts: {
      name: input.input.name,
      brand: input.input.brand,
      category: input.input.category,
      summary: input.input.description,
      claims: [],
    },
    provenance: provenance(input),
  };
  validateContract('ProductIntelligenceResult', result);
  return result;
}
