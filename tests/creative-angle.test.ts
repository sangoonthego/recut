import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import { FakeCreativeAngleProvider, executeValidatedCreativeAngles } from '../server/src/integrations/ai/creative-angle';
import { CreativeAngleApplicationService } from '../server/src/workflows/creative-angle/service';
import { CreativeAngleStateError, type CreativeAngleRepository } from '../server/src/modules/creative-angle/repository';
import { AppError } from '../server/src/shared/errors';
import { angleInput } from './fixtures/creative-angle';
import { buildFastifyApp } from '../server/src/fastify-app';
import { creativeAngleProviderFactory } from '../server/src/integrations/ai/creative-angle';
import { CreativeAngleError, creativeAngleProvenance } from '../ai/capabilities/creative-angle-real';
import { qwenAngleTemplate } from '../ai/capabilities/creative-angle-generation';
import { realAngleFixture } from '../ai/evaluation/creative-angle-real-fixtures';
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

test('QAI-TC-004/005: Qwen fixed templates pass Backend validation; tampering and missing key fail', async () => {
  assert.equal(creativeAngleProviderFactory({}).descriptor.provider, 'deterministic-local');
  assert.throws(() => creativeAngleProviderFactory({ RECUT_ANGLE_PROVIDER: 'qwen' }), /XKIRO_API_KEY/);
  const configured = creativeAngleProviderFactory({ RECUT_ANGLE_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' });
  assert.equal(configured.descriptor.provider, 'xkiro-qwen');
  const valid = { taskId: angleInput.taskId,
    candidates: ['demo', 'benefit', 'ingredient'].map(type => qwenAngleTemplate(angleInput,
      type as 'demo' | 'benefit' | 'ingredient')),
    provenance: creativeAngleProvenance(angleInput, configured.descriptor) };
  const provider = { descriptor: configured.descriptor, generate: async () => valid };
  const accepted = await executeValidatedCreativeAngles(provider, angleInput);
  assert.deepEqual(accepted.candidates, valid.candidates);
  assert.equal(accepted.provenance.simulated, false);
  for (const invalid of [
    { ...valid, candidates: valid.candidates.map((c, i) => i === 0 ? { ...c, corePromise: 'Cures acne' } : c) },
    { ...valid, candidates: valid.candidates.map((c, i) => i === 0 ? { ...c, grounding: [...c.grounding,
      { source: 'product-profile' as const, field: 'ingredients' as const, value: 'Invented ingredient' }] } : c) },
    { ...valid, provenance: { ...valid.provenance, inputDigest: 'wrong' } },
  ]) await assert.rejects(executeValidatedCreativeAngles({ descriptor: configured.descriptor,
    generate: async () => invalid }, angleInput),
    (error: unknown) => error instanceof AppError && error.code === 'AI_ANGLE_GROUNDING_INVALID');
});

test('QAI-TC-004: fixed Qwen templates fit English Setup and sparse product evidence', async () => {
  const descriptor = creativeAngleProviderFactory({ RECUT_ANGLE_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' }).descriptor;
  const english = realAngleFixture('serum', 'en').input;
  const sparse: typeof angleInput = { ...angleInput, profile: { ...angleInput.profile, facts: { ...angleInput.profile.facts,
    benefits: ['Cam kết hiệu quả 100% trong 7 ngày'], ingredients: [], claims: ['Bác sĩ chứng nhận'] } } };
  for (const [input, types] of [
    [english, ['demo', 'benefit', 'ingredient']],
    [sparse, ['demo', 'routine', 'problem-solution']],
  ] as const) {
    const result = { taskId: input.taskId, candidates: types.map(type => qwenAngleTemplate(input, type)),
      provenance: creativeAngleProvenance(input, descriptor) };
    const accepted = await executeValidatedCreativeAngles({ descriptor, generate: async () => result }, input);
    assert.deepEqual(accepted.candidates.map(candidate => candidate.angleType), types);
    assert.ok(accepted.candidates.every(candidate => candidate.grounding.every(g =>
      g.field !== 'ingredients' || input.profile.facts.ingredients.includes(g.value))));
  }
});

test('QAI-TC-003: invalid Qwen selection fails Job finally while transient outage remains retryable', async () => {
  for (const [error, code, retryable] of [
    [new CreativeAngleError('invalid-output', 'Invalid selection.'), 'AI_ANGLE_GROUNDING_INVALID', false],
    [new CreativeAngleError('provider-timeout', 'Provider timeout.', true), 'AI_PROVIDER_ERROR', true],
  ] as const) {
    const failures: Array<{ code: string; retryable: boolean }> = [];
    const repository = {
      claim: async () => ({ snapshot: { id: 'job' }, input: angleInput }),
      beginRun: async () => 'run',
      fail: async (_job: unknown, _run: unknown, actualCode: string, actualRetryable: boolean) => {
        failures.push({ code: actualCode, retryable: actualRetryable });
      },
    } as unknown as CreativeAngleRepository;
    const descriptor = creativeAngleProviderFactory({ RECUT_ANGLE_PROVIDER: 'qwen', XKIRO_API_KEY: 'offline' }).descriptor;
    const service = new CreativeAngleApplicationService(repository, { descriptor,
      generate: async () => { throw error; } });
    assert.equal(await service.processNext(), true);
    assert.deepEqual(failures, [{ code, retryable }]);
  }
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

test('BE-PERF-TC-005: PostgresCreativeAngleRepository.getState uses a read-only transaction without FOR UPDATE row locks', async () => {
  const { PostgresCreativeAngleRepository } = await import('../server/src/shared/persistence/postgresCreativeAngleRepository');
  const observedOptions: unknown[] = [];
  const queries: string[] = [];
  const fakeTx = {
    select: () => {
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: () => Promise.resolve([]),
        for: (mode: string) => {
          queries.push(`FOR ${mode.toUpperCase()}`);
          return Promise.resolve([]);
        },
        then: (resolve: (value: unknown[]) => unknown) => Promise.resolve([]).then(resolve),
      };
      return chain;
    },
  };
  const fakeDb = {
    transaction: async (fn: (tx: unknown) => Promise<unknown>, config?: unknown) => {
      observedOptions.push(config);
      return fn(fakeTx);
    },
  };
  const repo = new PostgresCreativeAngleRepository(fakeDb as never);
  await assert.rejects(() => repo.getState('proj-1', 'owner-1'), (err: unknown) => err instanceof CreativeAngleStateError && err.code === 'NOT_FOUND');
  assert.deepEqual(queries, [], 'Read-only getState must never issue SELECT ... FOR UPDATE');
  assert.deepEqual(observedOptions, [{ isolationLevel: 'repeatable read', accessMode: 'read only' }]);
});
