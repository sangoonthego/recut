import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspectGenerationContext } from '../contracts/generation-context';
import {
  GenerationContextAssemblyError, GenerationContextNotReadyError, GenerationContextService,
  type ApprovedPipelineReader, type GenerationContextNotReadyCode, type PipelineStates,
} from '../server/src/modules/generation-context';

// BE-GENCTX-01 Test Contract rev 1 (unit level). Valid artifacts come from the frozen Script fixture,
// the same source the contract governance suite uses. DB-level cases live in tests/database.
type Doc = Record<string, unknown>;
interface Artifact extends Doc { id: string; confirmedAt: string; context?: Doc }
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  input: { projectId: string; profile: Artifact; setup: Artifact; angle: Artifact };
  approved: Artifact & { context: Doc };
};
const copy = <T>(value: T): T => structuredClone(value);
const OWNER = 'owner-1', PROJECT = fixture.input.projectId;

// Mutable test doubles of the two upstream states (type aliases keep them assignable to PipelineStates).
type Candidate = Doc & { status?: string };
type AngleState = { projectId: string; profile: Artifact; setup: Artifact; candidates: Candidate[];
  history: unknown[]; contextCurrent: boolean; controlScriptReady: boolean };
type ScriptState = { projectId: string; currentContext?: Doc; contextCurrent: boolean;
  controlledVariantsReady: boolean; script: Artifact; approvedScript?: Artifact };
type MutableStates = { angleState: AngleState; scriptState: ScriptState };
function states(): MutableStates {
  const angle = copy(fixture.input.angle);
  const other = (id: string): Candidate => ({ ...copy(angle), id, status: 'candidate', confirmedAt: undefined });
  return {
    angleState: { projectId: PROJECT, profile: copy(fixture.input.profile), setup: copy(fixture.input.setup),
      candidates: [other('angle-other-1'), angle, other('angle-other-2')], history: [],
      contextCurrent: true, controlScriptReady: true },
    scriptState: { projectId: PROJECT, currentContext: copy(fixture.approved.context), contextCurrent: true,
      controlledVariantsReady: true, script: copy(fixture.approved), approvedScript: copy(fixture.approved) },
  };
}
const readerOf = (value: PipelineStates): ApprovedPipelineReader & { calls: [string, string][] } => {
  const calls: [string, string][] = [];
  return { calls, read: async (ownerId, projectId) => { calls.push([ownerId, projectId]); return value; } };
};
const service = (value: PipelineStates, now = () => new Date('2099-01-01T00:00:00.000Z')) =>
  new GenerationContextService(readerOf(value), { inspect: inspectGenerationContext }, { now });
async function notReady(promise: Promise<unknown>, code: GenerationContextNotReadyCode) {
  await assert.rejects(promise, (error: unknown) =>
    error instanceof GenerationContextNotReadyError && error.code === code);
}
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

test('GC-BE-001: a full approved pipeline assembles a schema-valid context whose only gap is the hero asset', async () => {
  const input = states();
  const { context, report } = await service(input).assemble(OWNER, PROJECT);
  assert.deepEqual(context.source, { kind: 'backend-approved', approvalBasis: 'backend-confirmation' });
  assert.equal(context.schemaVersion, 'generation-context-v1');
  assert.equal(context.projectId, PROJECT);
  assert.equal(context.productId, fixture.input.profile.productId);
  assert.deepEqual(context.profile, input.angleState.profile);
  assert.deepEqual(context.setup, input.angleState.setup);
  assert.deepEqual(context.selectedAngle, fixture.input.angle);
  assert.deepEqual(context.approvedScript, input.scriptState.approvedScript);
  assert.deepEqual(context.assets, []);
  assert.equal(report.schemaValid, true);
  assert.deepEqual(report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }]);
  assert.equal(report.semanticValid, false);
  assert.equal(report.contractReady, false);
  assert.equal(report.executionReady, false);
});

test('GC-BE-002: a project without an approved script is not ready', async () => {
  const input = states();
  delete input.scriptState.approvedScript;
  input.scriptState.controlledVariantsReady = false;
  await notReady(service(input).assemble(OWNER, PROJECT), 'SCRIPT_NOT_APPROVED');
});

test('GC-BE-003: an approved script whose context no longer matches the current context is stale', async () => {
  const input = states();
  input.scriptState.currentContext = { ...input.scriptState.currentContext, contextDigest: 'f'.repeat(64) };
  await notReady(service(input).assemble(OWNER, PROJECT), 'SCRIPT_CONTEXT_STALE');
});

test('GC-BE-004: exactly one selected angle is required', async () => {
  const none = states();
  for (const candidate of none.angleState.candidates) candidate.status = 'candidate';
  await notReady(service(none).assemble(OWNER, PROJECT), 'ANGLE_NOT_SELECTED');
  const two = states();
  two.angleState.candidates[0].status = 'selected';
  await notReady(service(two).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');
});

test('GC-BE-005: reader failures (ownership, not found) propagate unchanged and the reader gets the exact identity', async () => {
  const failure = new Error('NOT_FOUND from upstream');
  const reader: ApprovedPipelineReader & { calls: string[][] } = { calls: [],
    read: async (ownerId, projectId) => { reader.calls.push([ownerId, projectId]); throw failure; } };
  const subject = new GenerationContextService(reader, { inspect: inspectGenerationContext });
  await assert.rejects(subject.assemble('owner-b', 'project-a'), (error: unknown) => error === failure);
  assert.deepEqual(reader.calls, [['owner-b', 'project-a']]);
});

test('GC-BE-006: pinnedAt is never earlier than any confirmation, even with an early clock', async () => {
  const input = states();
  const latest = Math.max(...[input.angleState.profile, input.angleState.setup, fixture.input.angle,
    fixture.approved].map(artifact => Date.parse(artifact.confirmedAt)));
  const early = await service(input, () => new Date('2000-01-01T00:00:00.000Z')).assemble(OWNER, PROJECT);
  assert.equal(Date.parse(early.context.pinnedAt as string), latest);
  assert.equal(early.report.issues.some(issue => issue.code === 'GC_RELATIONSHIP_MISMATCH'), false);
  const late = await service(input, () => new Date(latest + 5000)).assemble(OWNER, PROJECT);
  assert.equal(Date.parse(late.context.pinnedAt as string), latest + 5000);
});

test('GC-BE-007: assembly is deterministic, never mutates its inputs and never aliases them', async () => {
  const input = deepFreeze(states());
  const subject = service(input);
  const first = await subject.assemble(OWNER, PROJECT);
  const second = await subject.assemble(OWNER, PROJECT);
  assert.deepEqual(first, second);
  assert.notEqual(first.context.profile, input.angleState.profile);
  assert.notEqual(first.context.approvedScript, input.scriptState.approvedScript);
  assert.notEqual(first.context, second.context);
});

test('GC-BE-009: inconsistent upstream states are rejected rather than merged', async () => {
  const otherProject = states();
  otherProject.scriptState.projectId = 'another-project';
  await notReady(service(otherProject).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');
  const noCurrent = states();
  delete noCurrent.scriptState.currentContext;
  await notReady(service(noCurrent).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');
});

test('GC-BE-010: an assembled context that fails the frozen schema is an internal error, never returned', async () => {
  const input = states();
  delete input.angleState.profile.facts;
  await assert.rejects(service(input).assemble(OWNER, PROJECT), (error: unknown) =>
    error instanceof GenerationContextAssemblyError && error.code === 'GC_ASSEMBLED_SCHEMA_INVALID');
});
