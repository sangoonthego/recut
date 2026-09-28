import type { components } from '../../../../contracts/generated/internal-ai';
import { extractProductFacts } from '../../../../ai/capabilities/product-intelligence';
import { validateContract } from '../../../../contracts/runtime';

export type ProductIntelligence = (input: components['schemas']['ProductIntelligenceInput']) => Promise<unknown>;
export const localProductIntelligence: ProductIntelligence = extractProductFacts;

export interface ProductIntelligenceProvider {
  readonly descriptor: {
    provider: string;
    model: string;
    modelVersion: string;
    promptVersion: string;
    configurationVersion: string;
    simulated: boolean;
  };
  analyze(input: components['schemas']['ProductIntelligenceInput']): Promise<unknown>;
}

export class ProductIntelligenceOutputError extends Error {}
export class ProductIntelligenceConfigurationError extends Error {}

export class FakeProductIntelligenceProvider implements ProductIntelligenceProvider {
  readonly descriptor = {
    provider: 'deterministic-local', model: 'rules', modelVersion: '1', promptVersion: 'none',
    configurationVersion: 'product-profile-v1', simulated: true,
  } as const;

  constructor(private readonly behavior: 'valid' | 'provider-error' | 'invalid-output' = 'valid') {}

  async analyze(input: components['schemas']['ProductIntelligenceInput']): Promise<unknown> {
    if (this.behavior === 'provider-error') throw new Error('Simulated provider failure.');
    if (this.behavior === 'invalid-output') return { taskId: input.taskId, facts: { invented: true } };
    return extractProductFacts(input);
  }
}

export async function validatedProductIntelligence(provider: ProductIntelligence,
  input: components['schemas']['ProductIntelligenceInput']) {
  validateContract('ProductIntelligenceInput', input);
  const output = await provider(input);
  validateContract('ProductIntelligenceResult', output);
  return output as components['schemas']['ProductIntelligenceResult'];
}

export async function executeValidatedProductIntelligence(provider: ProductIntelligenceProvider,
  input: components['schemas']['ProductIntelligenceInput']) {
  validateContract('ProductIntelligenceInput', input);
  const output = await provider.analyze(input);
  validateContract('ProductIntelligenceResult', output);
  return output as components['schemas']['ProductIntelligenceResult'];
}
