import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { components as PublicComponents } from '../contracts/generated/public';
import type { components as AiComponents } from '../contracts/generated/internal-ai';

type Public = PublicComponents['schemas'];
type Input = AiComponents['schemas']['ControlScriptGenerationInput'];
type ObjectRecord = Record<string, unknown>;
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  input: Input; draft: Public['ControlScript']; approved: Public['ControlScript'];
  update: Public['UpdateControlScriptRequest']; result: AiComponents['schemas']['ControlScriptGenerationResult'];
};
const clone = <T>(v: T): T => structuredClone(v);
const descriptor = {
  provider: 'contract-fixture', model: 'fixture', modelVersion: 'fixture-v1', promptVersion: 'control-script-v1',
  configurationVersion: 'fixture-v1', simulated: true,
};
interface ScriptJob extends Omit<Public['Job'], 'createdAt' | 'updatedAt' | 'error'> {
  jobType: 'CONTROL_SCRIPT'; key: string; input: Input; context: Public['ControlScriptContext'];
  maxAttempts: number; createdAt: Date; updatedAt: Date;
  error?: { code: string; message: string; retryable: boolean };
}
interface Service {
  getState(owner: string, project: string): Promise<Public['ControlScriptState']>;
  getVersion(owner: string, script: string): Promise<Public['ControlScript']>;
  generate(owner: string, project: string, key: string): Promise<{ jobId: string; simulated: boolean }>;
  save(owner: string, script: string, key: string, body: Public['UpdateControlScriptRequest']): Promise<Public['ControlScript']>;
  confirm(owner: string, script: string, body: Public['ConfirmControlScriptRequest']): Promise<Public['ControlScript']>;
  retryJob(owner: string, job: string): Promise<ScriptJob>;
  cancelJob(owner: string, job: string): Promise<ScriptJob>;
  getJob(owner: string, job: string): Promise<ScriptJob>;
}
interface Worker {
  processNext(): Promise<boolean>;
  recoverInterruptedJobs(inventory: readonly ObjectRecord[]): Promise<number>;
}
async function exported<T>(relative: string, symbol: string): Promise<T> {
  const target = new URL('../server/src/modules/control-script/' + relative, import.meta.url);
  if (!existsSync(target)) throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative + '#' + symbol);
  let module: Record<string, unknown>;
  try {
    module = await import(target.href);
  } catch (cause) { throw new Error('UNAVAILABLE_SETUP: importing ' + relative, { cause }); }
  if (typeof module[symbol] !== 'function') throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative + '#' + symbol);
  return module[symbol] as T;
}

// Test-only port storage/journal: deliberately no validation, eligibility, locking or CAS algorithm.
function ports(options: {
  latest?: Public['ControlScript']; approved?: Public['ControlScript']; job?: ScriptJob;
  history?: Public['ControlScript'][];
  activeJobs?: ScriptJob[]; replay?: ObjectRecord; prerequisite?: string; context?: Public['ControlScriptContext'];
} = {}) {
  const journal: { name: string; values: unknown[] }[] = [];
  const job = options.job ?? ((options.latest ?? options.approved) ? scriptJob('SUCCEEDED') : undefined);
  const originalRun = job?.state === 'SUCCEEDED' ? {
    id: 'generation-run-1', projectId: job.projectId, jobId: job.id,
    capability: 'control-script-generation', executionAttempt: job.attempt, descriptor,
    input: clone(job.input), output: clone(fixture.result), status: 'succeeded',
    createdAt: new Date('2026-10-24T00:00:00.000Z'), completedAt: new Date('2026-10-24T00:00:00.000Z'),
  } : undefined;
  const context = options.context ?? fixture.draft.context;
  const state = {
    project: { id: fixture.input.projectId, ownerId: 'owner-a' }, projectId: fixture.input.projectId,
    currentContext: context, context, input: clone(fixture.input), resolvedInput: clone(fixture.input),
    ...(options.prerequisite ? { prerequisite: options.prerequisite, missingPrerequisite: options.prerequisite } : {}),
    latestScript: options.latest, approvedScript: options.approved, latestJob: options.activeJobs?.at(-1) ?? job,
    activeJobs: options.activeJobs ?? [], highestVersion: options.latest?.version ?? options.approved?.version ?? 0,
  };
  const write = (name: string) => async (...values: unknown[]) => { journal.push({ name, values: clone(values) }); };
  const tx = {
    nowDb: async () => new Date('2026-10-24T00:00:00.000Z'),
    readState: async () => clone(state),
    readVersion: async (id: string) => clone([options.latest, options.approved, ...(options.history ?? [])].find(v => v?.id === id)),
    readJob: async (id: string) => job?.id === id ? clone(job) : undefined,
    readRun: async (id: string) => originalRun?.id === id ? clone(originalRun) : undefined,
    findRuns: async (jobId: string, attempt: number) => originalRun?.jobId === jobId
      && originalRun.executionAttempt === attempt ? [clone(originalRun)] : [],
    readReplay: async () => clone(options.replay),
    persistJob: async (record: ObjectRecord) => { await write('persistJob')(record); return clone(record); },
    persistJobState: async (change: unknown) => { await write('persistJobState')(change); return 'matched' as const; },
    persistRunState: async (change: unknown) => { await write('persistRunState')(change); return 'matched' as const; },
    persistVersion: write('persistVersion'), replaceScenes: write('replaceScenes'), supersede: write('supersede'),
    confirm: write('confirm'), beginRun: write('beginRun'), completeRunAndJob: write('completeRunAndJob'),
    persistReplay: write('persistReplay'),
  };
  const repository = {
    withOwnedProject: async <T>(_owner: string, _project: string, work: (value: typeof tx) => Promise<T>) => work(tx),
    withProject: async <T>(_project: string, work: (value: typeof tx) => Promise<T>) => work(tx),
    findOwnedScript: async (_owner: string, id: string) => clone([options.latest, options.approved, ...(options.history ?? [])].find(v => v?.id === id)),
    findOwnedJob: async (_owner: string, id: string) => job?.id === id ? clone(job) : undefined,
    findQueuedCandidate: async () => undefined, findInterruptedCandidates: async () => [],
    captureRecoveryInventory: async () => [],
  };
  return { repository, journal, state };
}
async function service(options: Parameters<typeof ports>[0] = {}) {
  const Constructor = await exported<new (repository: unknown, providerDescriptor: typeof descriptor) => Service>(
    'application/use-cases/control-script-service.ts', 'ControlScriptApplicationService');
  const p = ports(options);
  return { value: new Constructor(p.repository, descriptor), ...p };
}
const codeIs = (expected: string) => (error: unknown) => error instanceof Error && 'code' in error && error.code === expected;
function scriptJob(state: Public['Job']['state'], attempt = 1): ScriptJob {
  return { id: fixture.input.taskId, projectId: fixture.input.projectId, state, attempt,
    jobType: 'CONTROL_SCRIPT', key: 'accepted-job-key', input: clone(fixture.input),
    context: clone(fixture.draft.context), maxAttempts: 3,
    createdAt: new Date('2026-10-24T00:00:00.000Z'), updatedAt: new Date('2026-10-24T00:00:00.000Z'),
    ...(state === 'SUCCEEDED' ? { result: { kind: 'CONTROL_SCRIPT' as const, id: fixture.draft.id, version: 1 } } : {}),
    ...(state === 'FAILED_RETRYABLE' || state === 'FAILED_FINAL' ? { error: {
      code: 'AI_PROVIDER_ERROR', message: 'Safe failure.', retryable: state === 'FAILED_RETRYABLE',
    } } : {}) };
}

test('[CS-TC-020] no Script means not current or variant-ready even with current upstream', async () => {
  const s = await service(), state = await s.value.getState('owner-a', fixture.input.projectId);
  assert.equal(state.contextCurrent, false); assert.equal(state.controlledVariantsReady, false);
  assert.equal(state.script, undefined); assert.equal(state.approvedScript, undefined);
  assert.deepEqual(s.journal, [], 'GET must not write or clean retention data');
});
for (const prerequisite of ['PROFILE_NOT_CONFIRMED', 'CREATIVE_SETUP_NOT_CONFIRMED', 'CREATIVE_ANGLE_NOT_CONFIRMED']) {
  test('[CS-TC-003] missing prerequisite rejects before Job/run/version writes: ' + prerequisite, async () => {
    const s = await service({ prerequisite });
    await assert.rejects(s.value.generate('owner-a', fixture.input.projectId, 'new-key'), codeIs(prerequisite));
    assert.deepEqual(s.journal, []);
  });
}
for (const state of ['QUEUED', 'RUNNING'] as const) {
  test('[CS-TC-007] active ' + state + ' rejects a new generation before any allocation', async () => {
    const s = await service({ activeJobs: [scriptJob(state)] });
    await assert.rejects(s.value.generate('owner-a', fixture.input.projectId, 'new-key'), codeIs('SCRIPT_GENERATION_ACTIVE'));
    assert.deepEqual(s.journal, []);
  });
}
for (const state of ['QUEUED', 'RUNNING'] as const) {
  for (const operation of ['save', 'confirm'] as const) {
    test('[CS-TC-007][CS-TC-027] active ' + state + ' precedes revision/lifecycle for ' + operation, async () => {
      const active = scriptJob(state);
      active.id = 'active-job-2'; active.input.taskId = active.id; active.key = 'active-key-2';
      const s = await service({ latest: clone(fixture.draft), activeJobs: [active] });
      const request = operation === 'save'
        ? s.value.save('owner-a', fixture.draft.id, 'new-command', { ...clone(fixture.update), expectedRevision: 999 })
        : s.value.confirm('owner-a', fixture.draft.id, { expectedRevision: 999 });
      await assert.rejects(request, codeIs('SCRIPT_GENERATION_ACTIVE'));
      assert.deepEqual(s.journal, []);
    });
  }
}
test('[CS-TC-004] accepted generation is queued without creating a Script or invoking AI', async () => {
  const s = await service(), result = await s.value.generate('owner-a', fixture.input.projectId, 'new-key');
  assert.ok(result.jobId); assert.equal(result.simulated, true);
  assert.equal(Object.hasOwn(result, 'statusUrl'), false, 'HTTP adapter owns URLs and Location');
  const accepted = s.journal.filter(x => x.name === 'persistJob');
  assert.equal(accepted.length, 1);
  const record = accepted[0]!.values[0] as ObjectRecord;
  assert.deepEqual(record.input, { ...fixture.input, taskId: result.jobId });
  assert.equal(s.journal.some(x => ['beginRun', 'persistVersion', 'replaceScenes', 'completeRunAndJob'].includes(x.name)), false);
});
test('[CS-TC-012] changed current draft save increments revision only and replaces exact scenes', async () => {
  const s = await service({ latest: clone(fixture.draft) });
  const command = { ...clone(fixture.update), title: 'G1 changed title' };
  const result = await s.value.save('owner-a', fixture.draft.id, 'save-key', command);
  assert.equal(result.id, fixture.draft.id); assert.equal(result.version, 1); assert.equal(result.revision, 2);
  assert.equal(result.userEdited, true); assert.equal(result.content.title, command.title);
  assert.deepEqual(result.content.scenes, command.scenes);
  assert.equal(result.content.language, fixture.input.setup.language);
  assert.deepEqual(result.provenance, fixture.draft.provenance);
  assert.equal(s.journal.filter(x => x.name === 'persistReplay').length, 1);
});
for (const status of ['draft', 'approved'] as const) {
  test('[CS-TC-013][CS-RP-003][CS-JB-006] eligible ' + status + ' no-op preserves all public fields; receipt-only write', async () => {
    const original = clone(status === 'draft' ? fixture.draft : fixture.approved);
    const s = await service({ latest: original, ...(status === 'approved' ? { approved: original } : {}) });
    const result = await s.value.save('owner-a', original.id, 'noop-key', clone(fixture.update));
    assert.deepEqual(result, original);
    assert.deepEqual(s.journal.map(x => x.name), ['persistReplay']);
  });
}
test('[CS-TC-015][CS-JB-002][CS-RP-002] editing current approval forks version, never mutates approval', async () => {
  const original = clone(fixture.approved), before = clone(original);
  const s = await service({ latest: original, approved: original });
  const result = await s.value.save('owner-a', original.id, 'fork-key', { ...clone(fixture.update), title: 'New draft' });
  assert.notEqual(result.id, original.id); assert.equal(result.parentScriptId, original.id);
  assert.equal(result.version, original.version + 1); assert.equal(result.revision, 1); assert.equal(result.status, 'draft');
  assert.deepEqual(result.provenance, original.provenance);
  assert.deepEqual(original, before);
  assert.equal(s.journal.some(x => x.name === 'supersede'), false, 'Draft fork does not remove current approval');
});
test('[CS-TC-017] confirming latest current draft approves it and supersedes prior baseline', async () => {
  const latest = { ...clone(fixture.draft), version: 2, id: 'script-2' };
  const s = await service({ latest, approved: clone(fixture.approved) });
  const result = await s.value.confirm('owner-a', latest.id, { expectedRevision: 1 });
  assert.equal(result.status, 'approved'); assert.ok(result.confirmedAt);
  assert.equal(s.journal.filter(x => x.name === 'confirm').length, 1);
  assert.equal(s.journal.filter(x => x.name === 'supersede').length, 1);
});
test('[CS-TC-018] approved confirmation replay keeps timestamps/revision without writes', async () => {
  const original = clone(fixture.approved), s = await service({ latest: original, approved: original });
  assert.deepEqual(await s.value.confirm('owner-a', original.id, { expectedRevision: original.revision }), original);
  assert.deepEqual(s.journal, []);
});
for (const operation of ['save', 'confirm'] as const) {
  test('[CS-TC-026] superseded history cannot be changed or reapproved: ' + operation, async () => {
    const old = { ...clone(fixture.approved), status: 'superseded' as const };
    const approved = { ...clone(fixture.approved), id: 'script-2', version: 2, parentScriptId: old.id };
    const latest = { ...clone(fixture.draft), id: 'script-3', version: 3, parentScriptId: approved.id };
    const s = await service({ latest, approved, history: [old] });
    const request = operation === 'save'
      ? s.value.save('owner-a', old.id, 'history-key', { ...clone(fixture.update), title: 'Forbidden edit' })
      : s.value.confirm('owner-a', old.id, { expectedRevision: old.revision });
    await assert.rejects(request, codeIs(operation === 'save' ? 'SCRIPT_NOT_EDITABLE' : 'SCRIPT_NOT_CONFIRMABLE'));
    assert.deepEqual(s.journal, []);
  });
}
test('[CS-TC-026] editing an approval with an existing newer draft cannot create a hidden fork', async () => {
  const approved = clone(fixture.approved), latest = { ...clone(fixture.draft), id: 'script-2', version: 2, parentScriptId: approved.id };
  const s = await service({ latest, approved });
  await assert.rejects(s.value.save('owner-a', approved.id, 'parallel-fork', { ...clone(fixture.update), title: 'Forbidden parallel fork' }),
    codeIs('SCRIPT_NOT_EDITABLE'));
  assert.deepEqual(s.journal, []);
});
test('[CS-TC-018] current approved baseline remains replayable while a newer unapproved draft exists', async () => {
  const approved = clone(fixture.approved), latest = { ...clone(fixture.draft), id: 'script-2', version: 2, parentScriptId: approved.id };
  const s = await service({ latest, approved });
  assert.deepEqual(await s.value.confirm('owner-a', approved.id, { expectedRevision: approved.revision }), approved);
  assert.deepEqual(s.journal, []);
});
for (const operation of ['save', 'confirm'] as const) {
  test('[CS-TC-019][CS-TC-027] stale context wins before revision conflict: ' + operation, async () => {
    const s = await service({ latest: clone(fixture.draft),
      context: { ...fixture.draft.context, setupId: 'new-setup', contextDigest: 'b'.repeat(64) } });
    const result = operation === 'save'
      ? s.value.save('owner-a', fixture.draft.id, 'new-key', { ...clone(fixture.update), expectedRevision: 999 })
      : s.value.confirm('owner-a', fixture.draft.id, { expectedRevision: 999 });
    await assert.rejects(result, codeIs('SCRIPT_CONTEXT_STALE')); assert.deepEqual(s.journal, []);
  });
}
for (const operation of ['save', 'confirm'] as const) {
  test('[CS-TC-014][CS-TC-026] incorrect revision rejects with no partial writes: ' + operation, async () => {
    const s = await service({ latest: clone(fixture.draft) });
    const result = operation === 'save'
      ? s.value.save('owner-a', fixture.draft.id, 'new-key', { ...clone(fixture.update), expectedRevision: 99 })
      : s.value.confirm('owner-a', fixture.draft.id, { expectedRevision: 99 });
    await assert.rejects(result, codeIs('SCRIPT_REVISION_CONFLICT')); assert.deepEqual(s.journal, []);
  });
}
for (const state of ['RUNNING', 'SUCCEEDED', 'FAILED_FINAL'] as const) {
  test('[CS-TC-022] generic cancellation does not cancel ' + state, async () => {
    const s = await service({ job: scriptJob(state) });
    await assert.rejects(s.value.cancelJob('owner-a', fixture.input.taskId), codeIs('JOB_NOT_CANCELLABLE'));
    assert.deepEqual(s.journal, []);
  });
}
for (const state of ['QUEUED', 'FAILED_RETRYABLE', 'CANCELLED'] as const) {
  test('[CS-TC-022] generic cancellation handles eligible/replayed ' + state, async () => {
    const s = await service({ job: scriptJob(state) }), result = await s.value.cancelJob('owner-a', fixture.input.taskId);
    assert.equal(result.state, 'CANCELLED'); assert.equal(result.result, undefined);
    assert.equal(result.error, undefined);
    if (state === 'CANCELLED') assert.deepEqual(s.journal, []);
  });
}
test('[CS-TC-021][CS-DBR-001][CS-DBR-003][CS-AI-POL-01] manual retry requeues same Job without allocating run or incrementing attempt', async () => {
  const original = scriptJob('FAILED_RETRYABLE'), s = await service({ job: original });
  const result = await s.value.retryJob('owner-a', original.id);
  assert.equal(result.id, original.id); assert.equal(result.attempt, original.attempt); assert.equal(result.state, 'QUEUED');
  assert.equal(s.journal.some(x => ['persistJob', 'beginRun', 'completeRunAndJob'].includes(x.name)), false);
});
for (const state of ['CANCELLED', 'FAILED_FINAL'] as const) {
  test('[CS-DBR-002] terminal retry is rejected without rewriting history: ' + state, async () => {
    const s = await service({ job: scriptJob(state, 3) });
    await assert.rejects(s.value.retryJob('owner-a', fixture.input.taskId), codeIs('JOB_NOT_RETRYABLE'));
    assert.deepEqual(s.journal, []);
  });
}
for (const state of ['QUEUED', 'RUNNING', 'SUCCEEDED'] as const) {
  test('[CS-TC-021][CS-DBR-003] retry replay of ' + state + ' never requeues or increments an attempt', async () => {
    const original = scriptJob(state), s = await service({ job: original });
    assert.deepEqual(await s.value.retryJob('owner-a', original.id), original);
    assert.deepEqual(s.journal, []);
  });
}
test('[CS-DS-001] idle worker does not invent request, run or recovery effect', async () => {
  const Constructor = await exported<new (...deps: unknown[]) => Worker>(
    'application/use-cases/control-script-worker.ts', 'ControlScriptWorker');
  const p = ports(); let calls = 0;
  const factory = { descriptor, forRun: () => ({ descriptor, generate: async () => { calls++; return fixture.result; } }) };
  const worker = new Constructor(p.repository, factory, { assertInput() {}, parseResult() { throw new Error('Unexpected validation'); } },
    { utcNow: () => new Date(), monotonicMs: () => 0 }, 'boot-g1');
  assert.equal(await worker.processNext(), false); assert.equal(calls, 0); assert.deepEqual(p.journal, []);
  assert.equal(await worker.recoverInterruptedJobs([]), 0);
});
