import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import { FakeCreativeAngleProvider, executeValidatedCreativeAngles } from '../server/src/integrations/ai/creative-angle';
import { CreativeAngleApplicationService } from '../server/src/workflows/creative-angle/service';
import { CreativeAngleStateError, type CreativeAngleRepository } from '../server/src/modules/creative-angle/repository';
import { AppError } from '../server/src/shared/errors';
import { angleInput } from './fixtures/creative-angle';
import { buildFastifyApp } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';

test('Creative Angle fake returns three deterministic distinct grounded directions without predictions', async () => {
  const provider = new FakeCreativeAngleProvider();
  const first = await executeValidatedCreativeAngles(provider, angleInput);
  const second = await executeValidatedCreativeAngles(provider, angleInput);
  assert.deepEqual(first.candidates, second.candidates);
  assert.equal(first.candidates.length, 3);
  assert.equal(new Set(first.candidates.map(c => c.angleType)).size, 3);
  assert.equal(first.provenance.simulated, true);
  assert.deepEqual(first.candidates.map(c => c.angleType), ['benefit', 'demo', 'ingredient']);
  assert.match(first.candidates[0].corePromise, /Hỗ trợ dưỡng ẩm/);
});

test('Creative Angle schemas are closed and require exactly three complete candidates', async () => {
  const output = await new FakeCreativeAngleProvider().generate(angleInput) as Awaited<ReturnType<typeof executeValidatedCreativeAngles>>;
  for (const bad of [
    { ...output, candidates: output.candidates.slice(0, 2) },
    { ...output, candidates: [...output.candidates, output.candidates[0]] },
    { ...output, predictedCTR: 42 },
    { ...output, candidates: output.candidates.map(c => ({ ...c, score: 99 })) },
    { ...output, candidates: [{ title: 'incomplete' }, ...output.candidates.slice(1)] },
  ]) assert.throws(() => validateContract('CreativeAngleGenerationResult', bad), ContractViolation);
  assert.throws(() => validateContract('GenerateCreativeAnglesRequest', { platform: 'TikTok' }), ContractViolation);
  await assert.rejects(executeValidatedCreativeAngles(new FakeCreativeAngleProvider('invalid-output'), angleInput), ContractViolation);
});

test('weak evidence uses cautious routine/demo framing, not invented ingredients or clinical proof', async () => {
  const input = { ...angleInput, profile: { ...angleInput.profile, facts: { ...angleInput.profile.facts,
    benefits: ['Cam kết hiệu quả 100% trong 7 ngày'], ingredients: [], claims: ['Bác sĩ chứng nhận'] } } };
  const output = await executeValidatedCreativeAngles(new FakeCreativeAngleProvider(), input);
  assert.deepEqual(output.candidates.map(c => c.angleType), ['routine', 'demo', 'problem-solution']);
  assert.ok(output.candidates.every(c => c.corePromise.includes('chưa đủ bằng chứng')));
  assert.ok(output.candidates.every(c => c.grounding.every(g => g.field !== 'ingredients' && g.field !== 'benefits')));
});

test('schema-valid unsupported grounding, clinical promise, duplicate directions and provenance are rejected', async () => {
  const base = await executeValidatedCreativeAngles(new FakeCreativeAngleProvider(), angleInput);
  const invalids = [
    { ...base, taskId: 'different-job' },
    { ...base, provenance: { ...base.provenance, inputDigest: 'wrong' } },
    { ...base, candidates: [base.candidates[0], base.candidates[0], base.candidates[2]] },
    { ...base, candidates: base.candidates.map(c => ({ ...c, corePromise: 'Giảm mụn 97%' })) },
    { ...base, candidates: base.candidates.map(c => ({ ...c, proofDirection: 'Dermatologist approved' })) },
    { ...base, candidates: base.candidates.map(c => ({ ...c, grounding: [...c.grounding,
      { source: 'product-profile', field: 'ingredients', value: 'Invented ingredient' }] })) },
  ];
  for (const result of invalids) {
    await assert.rejects(executeValidatedCreativeAngles({ descriptor: new FakeCreativeAngleProvider().descriptor,
      generate: async () => result }, angleInput), (e: unknown) => e instanceof AppError && e.code === 'AI_ANGLE_GROUNDING_INVALID');
  }
});

test('Creative Angle service maps prerequisite/ownership errors and validates command before repository', async () => {
  let calls = 0;
  const repository = { start: async () => { calls++; throw new CreativeAngleStateError('PROFILE_NOT_CONFIRMED'); },
    getState: async () => { throw new CreativeAngleStateError('CREATIVE_SETUP_NOT_CONFIRMED'); },
    confirm: async () => { throw new CreativeAngleStateError('NOT_FOUND'); } } as unknown as CreativeAngleRepository;
  const service = new CreativeAngleApplicationService(repository, new FakeCreativeAngleProvider());
  await assert.rejects(service.generate('owner', 'project', '', {}), (e: unknown) => e instanceof AppError && e.status === 400);
  await assert.rejects(service.generate('owner', 'project', 'key', { extra: 'bad' } as never), ContractViolation);
  assert.equal(calls, 0);
  for (const [operation, status, code] of [
    [() => service.generate('owner', 'project', 'key', {}), 409, 'PROFILE_NOT_CONFIRMED'],
    [() => service.getState('owner', 'project'), 409, 'CREATIVE_SETUP_NOT_CONFIRMED'],
    [() => service.confirm('other-owner', 'angle'), 404, 'NOT_FOUND'],
  ] as const) await assert.rejects(operation(), (e: unknown) => e instanceof AppError && e.status === status && e.code === code);
});

test('Creative Angle HTTP routes use safe envelope, contract validation and authentication', async () => {
  const repo = { getState: async () => { throw new CreativeAngleStateError('PROFILE_NOT_CONFIRMED'); } } as unknown as CreativeAngleRepository;
  const app = buildFastifyApp({ productProfile: {} as ProductProfileApplicationService,
    creativeAngle: new CreativeAngleApplicationService(repo, new FakeCreativeAngleProvider()) }, new Map([['owner-token', 'owner']]), false);
  try {
    const path = '/api/v1/projects/project/creative-angles';
    assert.equal((await app.inject({ method: 'GET', url: path })).statusCode, 401);
    const response = await app.inject({ method: 'GET', url: path, headers: { authorization: 'Bearer owner-token' } });
    assert.equal(response.statusCode, 409);
    assert.equal(response.json().code, 'PROFILE_NOT_CONFIRMED');
    assert.deepEqual(response.json().details, {});
    const invalid = await app.inject({ method: 'POST', url: path + '/generate',
      headers: { authorization: 'Bearer owner-token', 'idempotency-key': 'key' }, payload: { extra: 'bad' } });
    assert.equal(invalid.statusCode, 422);
  } finally { await app.close(); }
});
