import assert from 'node:assert/strict';
import { extractProductFacts } from '../capabilities/product-intelligence';
import { planControlledVariant } from '../capabilities/variant-planning';
import { generateCreativeAngles } from '../capabilities/creative-angle-generation';
import { generateControlScript } from '../capabilities/control-script-generation';
import { controlScriptFixture } from './control-script-fixtures';
import { generateCreativeAnglesWithProvider } from '../capabilities/creative-angle-real';
import { creativeAngleProvider } from '../providers/creative-angle';
import { realAngleFixture } from './creative-angle-real-fixtures';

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
const script = await generateControlScript(controlScriptFixture());
assert.equal(script.provenance.simulated, true);
assert.equal(script.content.scenes[0].startSeconds, 0);
assert.equal(script.content.scenes.at(-1)?.endSeconds, 15);
assert.ok(script.content.scenes.some(s => s.functionalRole === 'DEMO'));
const configuredAngles = await generateCreativeAnglesWithProvider(realAngleFixture().input, creativeAngleProvider());
assert.equal(configuredAngles.candidates.length, 3);
assert.equal(configuredAngles.provenance.simulated, true);
console.log('AI capability import/structured-output smoke passed (simulation only)');
