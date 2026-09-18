import assert from 'node:assert/strict';
import { extractProductFacts } from '../capabilities/product-intelligence';
import { planControlledVariant } from '../capabilities/variant-planning';

const product = await extractProductFacts({ taskId: 'smoke', input: {
  name: 'Local skincare input', brand: 'Demo', category: 'Skincare', description: 'User-supplied brief',
} });
assert.equal(product.provenance.simulated, true);
const plan = await planControlledVariant({ taskId: 'plan', experimentId: 'exp',
  control: { scriptVersionId: 'script-v1', durationSeconds: 15, attributes: { hook: 'original', offer: 'fixed' } },
  intervention: { id: 'int', hypothesisId: 'hyp', targetRegion: { startSeconds: 0, endSeconds: 3 }, changedVariable: 'hook' },
  lockedVariables: ['offer'], targetValue: 'alternative',
});
assert.equal(plan.attributes.offer, 'fixed');
console.log('AI capability import/structured-output smoke passed (simulation only)');
