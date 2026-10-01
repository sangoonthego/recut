import assert from 'node:assert/strict';
import { extractProductFacts } from '../capabilities/product-intelligence';
import { planControlledVariant } from '../capabilities/variant-planning';
import { generateCreativeAngles } from '../capabilities/creative-angle-generation';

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
const angles = await generateCreativeAngles({ taskId: 'angle-smoke', projectId: 'project',
  profile: { id: 'profile', version: 1, facts: product.facts },
  setup: { id: 'setup', projectId: 'project', version: 1, status: 'approved', platform: 'TikTok',
    objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16', language: 'vi', tone: 'Tự nhiên', createdAt: new Date().toISOString() },
});
assert.equal(angles.candidates.length, 3);
assert.equal(new Set(angles.candidates.map(c => c.angleType)).size, 3);
console.log('AI capability import/structured-output smoke passed (simulation only)');
