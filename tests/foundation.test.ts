import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { FileRepository } from '../server/src/modules/job/repository';
import { GenerationService } from '../server/src/workflows/generation/product-profile';
import { extractProductFacts } from '../ai/capabilities/product-intelligence';
import { planControlledVariant } from '../ai/capabilities/variant-planning';
import { acceptVariantPlan, assertControlledInput, type ExperimentControl } from '../server/src/modules/experiment/controlled-variant';
import { createApp } from '../server/src/app';
import { validateContract } from '../contracts/runtime';
import { createPublicClient, PublicApiError } from '../src/api/client';
import { productProfileView } from '../src/api/product-profile';
import type { components } from '../contracts/generated/internal-ai';

const input = { input: { name: 'Test Serum', brand: 'Fixture', category: 'Skincare' as const, description: 'User-provided skincare brief' } };
test('job schema rejects premature results and incomplete terminal states', () => {
  const base = { id: 'job', projectId: 'project', attempt: 0,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  validateContract('Job', { ...base, state: 'QUEUED' });
  assert.throws(() => validateContract('Job', { ...base, state: 'SUCCEEDED' }));
  assert.throws(() => validateContract('Job', { ...base, state: 'FAILED_FINAL' }));
  assert.throws(() => validateContract('Job', { ...base, state: 'RUNNING' }));
  assert.throws(() => validateContract('Job', { ...base, state: 'QUEUED',
    result: { kind: 'PRODUCT_PROFILE', id: 'profile', version: 1 } }));
});
function fixture(t: { after: (fn: () => void) => void }) {
  const dir = mkdtempSync(join(tmpdir(), 'recut-foundation-'));
  const file = join(dir, 'state.json');
  let repository = new FileRepository(file);
  t.after(() => { repository.close(); rmSync(dir, { recursive: true, force: true }); });
  return { file, get repository() { return repository; }, reopen() { repository.close(); repository = new FileRepository(file); return repository; } };
}

test('durable commands replay across restart, preserve versions and reject owner/payload conflicts', async t => {
  const f = fixture(t);
  let service = new GenerationService(f.repository);
  const project = service.createProject('alice', 'project-key', { name: 'Skincare' });
  assert.equal(service.createProject('alice', 'project-key', { name: 'Skincare' }).id, project.id);
  assert.throws(() => service.createProject('alice', 'project-key', { name: 'Different' }), /different input/);
  assert.throws(() => service.getProject('bob', project.id), /not found/);
  const job = service.submitProfile('alice', project.id, 'job-key', input, 'request');
  assert.equal(service.getJob('alice', job.jobId).state, 'QUEUED');
  assert.equal(service.submitProfile('alice', project.id, 'job-key', input, 'another-request').jobId, job.jobId);
  assert.throws(() => service.submitProfile('alice', project.id, 'job-key', { input: { ...input.input, name: 'Other' } }, 'req'), /different input/);
  service = new GenerationService(f.reopen());
  assert.equal(service.submitProfile('alice', project.id, 'job-key', input, 'request').jobId, job.jobId);
  await service.processNext();
  const result = service.getJob('alice', job.jobId);
  validateContract('Job', result);
  assert.equal(result.state, 'SUCCEEDED');
  const profile = service.getProfile('alice', result.result!.id);
  assert.equal(profile.version, 1);
  assert.equal(profile.provenance.simulated, true);
  assert.equal(profile.provenance.modelVersion, 'none');
  assert.equal(productProfileView(profile).isSimulation, true);
  assert.ok(!('ownerId' in profile));
  assert.equal(service.retry('alice', job.jobId).id, job.jobId);
  assert.equal(await service.processNext(), false);
  const second = service.submitProfile('alice', project.id, 'new-version', input, 'request');
  await service.processNext();
  assert.equal(service.getJob('alice', second.jobId).result!.version, 2);
  assert.equal(service.getProfile('alice', profile.id).version, 1);
  assert.equal(f.repository.read().profiles.length, 2);
});

test('retryable failure reuses job; cancellation and restart recovery are durable', async t => {
  const f = fixture(t);
  let fail = true;
  const service = new GenerationService(f.repository, async request => {
    if (fail) { fail = false; throw new Error('provider unavailable'); }
    return extractProductFacts(request);
  });
  const project = service.createProject('alice', 'project', { name: 'Test' });
  const accepted = service.submitProfile('alice', project.id, 'job', input, 'req');
  await service.processNext();
  assert.equal(service.getJob('alice', accepted.jobId).state, 'FAILED_RETRYABLE');
  service.retry('alice', accepted.jobId); service.retry('alice', accepted.jobId);
  await Promise.all([service.processNext(), service.processNext()]);
  assert.equal(f.repository.read().profiles.length, 1);
  assert.equal(service.getJob('alice', accepted.jobId).attempt, 2);
  const cancelled = service.submitProfile('alice', project.id, 'cancel', input, 'req');
  service.cancel('alice', cancelled.jobId); service.cancel('alice', cancelled.jobId);
  assert.throws(() => service.retry('alice', cancelled.jobId), /cannot be retried/);
  const interrupted = service.submitProfile('alice', project.id, 'interrupted', input, 'req');
  f.repository.transaction(db => { db.jobs.find(j => j.snapshot.id === interrupted.jobId)!.snapshot.state = 'RUNNING'; });
  const recovered = new GenerationService(f.reopen());
  assert.equal(recovered.getJob('alice', interrupted.jobId).state, 'FAILED_RETRYABLE');
  recovered.retry('alice', interrupted.jobId);
  await recovered.processNext();
  assert.equal(recovered.getJob('alice', interrupted.jobId).state, 'SUCCEEDED');
});

test('invalid AI output cannot create a business artifact', async t => {
  const f = fixture(t);
  const service = new GenerationService(f.repository, async () => ({ taskId: 'wrong', invented: true }));
  const project = service.createProject('alice', 'project', { name: 'Test' });
  const accepted = service.submitProfile('alice', project.id, 'job', input, 'req');
  await service.processNext();
  assert.equal(service.getJob('alice', accepted.jobId).state, 'FAILED_FINAL');
  assert.equal(f.repository.read().profiles.length, 0);
});

function variantInput(): components['schemas']['VariantPlanInput'] {
  return { taskId: 'job-1', experimentId: 'exp-1',
    control: { scriptVersionId: 'script-v1', durationSeconds: 15, attributes: { hook: 'original', offer: 'fixed', format: '9:16' } },
    intervention: { id: 'int-1', hypothesisId: 'hyp-1', targetRegion: { startSeconds: 0, endSeconds: 3 }, changedVariable: 'hook' },
    lockedVariables: ['offer', 'format'], targetValue: 'alternative' };
}
test('transient retry budget is bounded and a second repository owner is rejected', async t => {
  const f = fixture(t);
  assert.throws(() => new FileRepository(f.file), { code: 'EEXIST' });
  const service = new GenerationService(f.repository, async () => { throw new Error('temporary'); });
  const project = service.createProject('alice', 'project', { name: 'Test' });
  const accepted = service.submitProfile('alice', project.id, 'job', input, 'req');
  for (let attempt = 1; attempt <= 3; attempt++) {
    await service.processNext();
    const snapshot = service.getJob('alice', accepted.jobId);
    validateContract('Job', snapshot);
    assert.equal(snapshot.attempt, attempt);
    assert.equal(snapshot.state, attempt === 3 ? 'FAILED_FINAL' : 'FAILED_RETRYABLE');
    if (attempt < 3) service.retry('alice', accepted.jobId);
  }
  assert.throws(() => service.retry('alice', accepted.jobId), /cannot be retried/);
  assert.equal(f.repository.read().profiles.length, 0);
});
test('CV-02/03/04/08/09/10/11/12 controlled plans enforce single change, identity, locks and append-only lineage', async () => {
  const request = variantInput();
  const experiment: ExperimentControl = { id: request.experimentId, ownerId: 'alice', approvedScriptVersionId: 'script-v1',
    specification: { experimentId: request.experimentId, control: request.control, intervention: request.intervention, lockedVariables: request.lockedVariables } };
  const approvedSnapshot = structuredClone(experiment);
  const output = await planControlledVariant(request);
  validateContract('VariantPlanResult', output);
  assert.deepEqual(output.attributes, { hook: 'alternative', offer: 'fixed', format: '9:16' });
  const first = acceptVariantPlan(experiment, 'alice', request, output, []);
  assert.equal(first.version, 1);
  assert.equal(first.plan.controlScriptVersionId, 'script-v1');
  assert.equal(first.interventionId, request.intervention.id);
  assert.equal(acceptVariantPlan(experiment, 'alice', request, output, [first]).id, first.id);
  assert.throws(() => acceptVariantPlan(experiment, 'bob', request, output, []), /not found/);
  for (const lock of request.lockedVariables) {
    assert.throws(() => acceptVariantPlan(experiment, 'alice', request,
      { ...output, attributes: { ...output.attributes, [lock]: 'changed' } }, []), /locked/);
  }
  assert.throws(() => assertControlledInput({ ...request, lockedVariables: ['offer'] }), /exactly one/);
  assert.throws(() => assertControlledInput({ ...request, targetValue: 'original' }), /exactly one/);
  const regenerated = { ...request, taskId: 'job-2', targetValue: 'another-hook' };
  const second = acceptVariantPlan(experiment, 'alice', regenerated, await planControlledVariant(regenerated), [first]);
  assert.equal(second.experimentId, first.experimentId);
  assert.equal(second.version, 2);
  assert.equal(second.parentVersionId, first.id);
  assert.equal(first.plan.attributes.hook, 'alternative');
  const different = { ...request, intervention: { ...request.intervention, id: 'int-2' } };
  assert.throws(() => acceptVariantPlan(experiment, 'alice', different, output, [first]), /new experiment/);
  const staleBaseline = { ...request, control: { ...request.control, scriptVersionId: 'script-v2' } };
  assert.throws(() => acceptVariantPlan(experiment, 'alice', staleBaseline, output, [first]), /new experiment/);
  const foreignPlan = { ...output, experimentId: 'other-experiment' };
  assert.throws(() => acceptVariantPlan(experiment, 'alice', request, foreignPlan, [first]), /lineage/);
  assert.deepEqual(experiment, approvedSnapshot);
});

test('HTTP startup, generated client, errors, authorization and async response contract', async t => {
  const f = fixture(t);
  const service = new GenerationService(f.repository);
  const app = createApp(service, new Map([['test-token', 'alice'], ['other-token', 'bob']]));
  await new Promise<void>(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.closeAllConnections(); app.close(); });
  const origin = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
  const client = createPublicClient(() => 'test-token', origin);
  const bareToken = await fetch(`${origin}/api/v1/projects`, { headers: { Authorization: 'test-token' } });
  assert.equal(bareToken.status, 401);
  assert.equal((await client('get', '/api/v1/health')).status, 'ok');
  const project = await client('post', '/api/v1/projects', { body: { name: 'HTTP project' }, idempotencyKey: 'project' });
  const accepted = await client('post', '/api/v1/projects/{projectId}/product-profile-jobs', {
    params: { projectId: project.id }, body: input, idempotencyKey: 'analysis',
  });
  const queued = await client('get', '/api/v1/jobs/{jobId}', { params: { jobId: accepted.jobId } });
  assert.equal(queued.state, 'QUEUED');
  await service.processNext();
  assert.equal((await client('get', '/api/v1/jobs/{jobId}', { params: { jobId: accepted.jobId } })).state, 'SUCCEEDED');
  const unauthorized = createPublicClient(() => undefined, origin);
  await assert.rejects(unauthorized('get', '/api/v1/projects/{projectId}', { params: { projectId: project.id } }),
    (error: unknown) => error instanceof PublicApiError && error.status === 401 && !!error.requestId);
  const other = createPublicClient(() => 'other-token', origin);
  await assert.rejects(other('get', '/api/v1/jobs/{jobId}', { params: { jobId: accepted.jobId } }),
    (error: unknown) => error instanceof PublicApiError && error.status === 404);
  const bad = await fetch(`${origin}/api/v1/projects`, { method: 'POST', headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(bad.status, 422); validateContract('Error', await bad.json());
});
