import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import {
  executeValidatedProductIntelligence,
  FakeProductIntelligenceProvider,
} from '../server/src/integrations/ai/product-intelligence';
import { productIntelligenceInput } from '../server/src/workflows/generate-product-profile/service';
import { productProfileWorkspaceView } from '../src/api/product-profile';
import { productIntelligenceProvider } from '../server/src/integrations/ai/provider-factory';

const product = {
  id: 'product-1', projectId: 'project-1', name: 'Nuvia Cream', brand: 'Nuvia', category: 'Skincare' as const,
  productType: 'Cream', description: 'A user-provided barrier cream brief.', benefits: ['Barrier support'],
  ingredients: ['Ceramide NP'], claims: ['Fragrance free'], targetAudience: 'Sensitive skin',
  createdAt: '2026-09-28T00:00:00.000Z', updatedAt: '2026-09-28T00:00:00.000Z',
};

test('Product Intelligence input excludes persistence fields and the fake provider is deterministic', async () => {
  const input = productIntelligenceInput('job-1', product);
  assert.equal('id' in input.input, false);
  assert.equal(input.input.ingredients?.[0], 'Ceramide NP');
  const provider = new FakeProductIntelligenceProvider();
  const first = await executeValidatedProductIntelligence(provider, input);
  const second = await executeValidatedProductIntelligence(provider, input);
  assert.deepEqual(first.facts, second.facts);
  assert.equal(first.facts.claims[0], 'Fragrance free');
  assert.equal(first.provenance.simulated, true);
});

test('runtime validation rejects malformed provider output', async () => {
  const input = productIntelligenceInput('job-2', product);
  await assert.rejects(executeValidatedProductIntelligence(new FakeProductIntelligenceProvider('invalid-output'), input),
    (error: unknown) => error instanceof ContractViolation);
});

test('public profile mapper renders only persisted facts and no fabricated reviews', () => {
  const input = productIntelligenceInput('job-3', product);
  const profileState = {
    product,
    profile: {
      id: 'profile-1', projectId: product.projectId, productId: product.id, version: 1, status: 'draft' as const,
      facts: {
        name: product.name, brand: product.brand, category: product.category, summary: product.description,
        productType: product.productType, benefits: product.benefits, usps: product.benefits,
        ingredients: product.ingredients, claims: product.claims, targetAudience: product.targetAudience,
        useCases: [], evidence: [{ field: 'summary', value: product.description, source: 'product-input' as const }],
        missingFields: [],
      },
      provenance: {
        provider: 'deterministic-local', modelVersion: '1', promptVersion: 'none', configurationVersion: 'product-profile-v1',
        inputDigest: 'digest', simulated: true, createdAt: input.input.description ? '2026-09-28T00:00:00.000Z' : '',
      },
    },
  };
  validateContract('ProductProfileState', profileState);
  const view = productProfileWorkspaceView(profileState)!;
  assert.equal(view.reviews.total, 0);
  assert.deepEqual(view.claims, ['Fragrance free']);
  assert.equal(view.price, '—');
});

test('provider selection defaults to deterministic fake and requires real-adapter credentials explicitly', () => {
  assert.equal(productIntelligenceProvider({}).descriptor.provider, 'deterministic-local');
  assert.throws(() => productIntelligenceProvider({ RECUT_AI_PROVIDER: 'openai' }), /OPENAI_API_KEY/);
  assert.throws(() => productIntelligenceProvider({ RECUT_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-only' }), /RECUT_OPENAI_MODEL/);
  const real = productIntelligenceProvider({ RECUT_AI_PROVIDER: 'openai', OPENAI_API_KEY: 'test-only', RECUT_OPENAI_MODEL: 'configured-model' });
  assert.equal(real.descriptor.provider, 'openai');
  assert.equal(real.descriptor.simulated, false);
});
