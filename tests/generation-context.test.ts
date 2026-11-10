import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspectGenerationContext } from '../contracts/generation-context';
import { validateContract } from '../contracts/runtime';
import {
  GenerationContextAssemblyError, GenerationContextNotReadyError, GenerationContextService,
  type ApprovedPipelineReader, type GenerationContextNotReadyCode, type PipelineStates,
  type ProductImageAsset, type ProductImageSource,
} from '../server/src/modules/generation-context';

// BE-GENCTX-01 / BE-GENCTX-02 Test Contract (unit level). Valid artifacts come from the frozen Script fixture,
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
const imagesOf = (items: readonly ProductImageAsset[]): ProductImageSource & { calls: [string, string][] } => {
  const calls: [string, string][] = [];
  return { calls, listImages: async (ownerId, projectId) => { calls.push([ownerId, projectId]); return items; } };
};
const service = (
  value: PipelineStates,
  now = () => new Date('2099-01-01T00:00:00.000Z'),
  images?: ProductImageSource,
) => new GenerationContextService(readerOf(value), { inspect: inspectGenerationContext }, { now, images });
async function notReady(promise: Promise<unknown>, code: GenerationContextNotReadyCode) {
  await assert.rejects(promise, (error: unknown) =>
    error instanceof GenerationContextNotReadyError && error.code === code);
}
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function imageAsset(overrides: Partial<ProductImageAsset> & { assetId: string; role: string }): ProductImageAsset {
  return {
    assetId: overrides.assetId,
    role: overrides.role,
    mediaType: overrides.mediaType ?? 'image/png',
    sha256: overrides.sha256 ?? 'a'.repeat(64),
    sizeBytes: overrides.sizeBytes ?? 1024,
    sortOrder: overrides.sortOrder ?? 0,
    createdAt: overrides.createdAt ?? new Date('2026-11-08T00:00:00.000Z'),
  };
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

test('GC-BE-011: hero only produces one required asset with matching sha256 and reference, schema-valid and contractReady true', async () => {
  const input = states();
  const heroSha = '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc';
  const source = imagesOf([
    imageAsset({
      assetId: 'asset-hero-001',
      role: 'hero',
      mediaType: 'image/png',
      sha256: heroSha,
      sizeBytes: 2048,
      sortOrder: 0,
      createdAt: new Date('2026-11-08T01:00:00.000Z'),
    }),
  ]);
  const { context, report } = await service(input, undefined, source).assemble(OWNER, PROJECT);
  assert.deepEqual(source.calls, [[OWNER, PROJECT]]);
  assert.doesNotThrow(() => validateContract('GenerationContextV1', context));
  const assets = context.assets as Doc[];
  assert.equal(assets.length, 1);
  assert.deepEqual(assets[0], {
    id: 'asset-hero-001',
    role: 'hero',
    reference: { kind: 'backend-asset', assetId: 'asset-hero-001' },
    mediaType: 'image/png',
    required: true,
    sha256: heroSha,
  });
  assert.equal((assets[0].reference as Doc).assetId, assets[0].id);
  assert.equal(Object.hasOwn(assets[0], 'attribution'), false);
  assert.equal(report.schemaValid, true);
  assert.equal(report.semanticValid, true);
  assert.equal(report.contractReady, true);
  assert.equal(report.executionReady, false);
  assert.deepEqual(report.issues, []);
  assert.deepEqual(report.deferredChecks, [
    'asset-bytes-and-resolution',
    'claim-and-visual-grounding',
    'backend-authorization-and-freshness',
    'backend-asset-resolver',
  ]);
});

test('GC-BE-012: hero + gallery ordering is deterministic (hero first, then sortOrder, createdAt, assetId) and only hero is required', async () => {
  const input = states();
  const items: ProductImageAsset[] = [
    imageAsset({
      assetId: 'asset-tie-b',
      role: 'gallery',
      mediaType: 'image/jpeg',
      sha256: '2'.repeat(64),
      sortOrder: 1,
      createdAt: new Date('2026-11-08T00:02:00.000Z'),
    }),
    imageAsset({
      assetId: 'asset-hero-late',
      role: 'hero',
      mediaType: 'image/png',
      sha256: '1'.repeat(64),
      sortOrder: 9,
      createdAt: new Date('2026-11-08T05:00:00.000Z'),
    }),
    imageAsset({
      assetId: 'asset-tie-a',
      role: 'extra_upload',
      mediaType: 'image/webp',
      sha256: '3'.repeat(64),
      sortOrder: 1,
      createdAt: new Date('2026-11-08T00:02:00.000Z'),
    }),
    imageAsset({
      assetId: 'asset-early-time',
      role: 'demo',
      mediaType: 'image/png',
      sha256: '4'.repeat(64),
      sortOrder: 1,
      createdAt: new Date('2026-11-08T00:01:00.000Z'),
    }),
    imageAsset({
      assetId: 'asset-first-sort',
      role: 'gallery',
      mediaType: 'image/jpeg',
      sha256: '5'.repeat(64),
      sortOrder: 0,
      createdAt: new Date('2026-11-08T03:00:00.000Z'),
    }),
  ];
  const { context, report } = await service(input, undefined, imagesOf(items)).assemble(OWNER, PROJECT);
  const assets = context.assets as Doc[];
  assert.deepEqual(
    assets.map(asset => [asset.id, asset.role, asset.required]),
    [
      ['asset-hero-late', 'hero', true],
      ['asset-first-sort', 'gallery', false],
      ['asset-early-time', 'demo', false],
      ['asset-tie-a', 'extra_upload', false],
      ['asset-tie-b', 'gallery', false],
    ],
  );
  assert.equal(report.schemaValid, true);
  assert.equal(report.contractReady, true);
  assert.deepEqual(report.issues, []);
});

test('GC-BE-013: when no hero image exists, non-hero assets are still returned and report carries GC_ASSET_NOT_READY with contractReady false', async () => {
  const input = states();
  const items: ProductImageAsset[] = [
    imageAsset({ assetId: 'asset-gallery-2', role: 'gallery', mediaType: 'image/jpeg', sha256: 'b'.repeat(64), sortOrder: 2 }),
    imageAsset({ assetId: 'asset-gallery-1', role: 'demo', mediaType: 'image/webp', sha256: 'c'.repeat(64), sortOrder: 1 }),
  ];
  const { context, report } = await service(input, undefined, imagesOf(items)).assemble(OWNER, PROJECT);
  assert.doesNotThrow(() => validateContract('GenerationContextV1', context));
  const assets = context.assets as Doc[];
  assert.deepEqual(assets.map(asset => [asset.id, asset.role, asset.required]), [
    ['asset-gallery-1', 'demo', false],
    ['asset-gallery-2', 'gallery', false],
  ]);
  assert.equal(report.schemaValid, true);
  assert.equal(report.semanticValid, false);
  assert.equal(report.contractReady, false);
  assert.deepEqual(report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }]);
});

test('GC-BE-014: two heroes, unknown role, or non-image mediaType throws UPSTREAM_INCONSISTENT', async () => {
  const input = states();
  const twoHeroes = imagesOf([
    imageAsset({ assetId: 'asset-hero-1', role: 'hero', sortOrder: 0 }),
    imageAsset({ assetId: 'asset-hero-2', role: 'hero', sortOrder: 1 }),
  ]);
  await notReady(service(input, undefined, twoHeroes).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');

  const unknownRole = imagesOf([
    imageAsset({ assetId: 'asset-hero-1', role: 'hero', sortOrder: 0 }),
    imageAsset({ assetId: 'asset-bad-role', role: 'banner', sortOrder: 1 }),
  ]);
  await notReady(service(input, undefined, unknownRole).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');

  const nonImage = imagesOf([
    imageAsset({ assetId: 'asset-hero-1', role: 'hero', mediaType: 'video/mp4', sortOrder: 0 }),
  ]);
  await notReady(service(input, undefined, nonImage).assemble(OWNER, PROJECT), 'UPSTREAM_INCONSISTENT');
});

test('GC-BE-015: determinism and no input mutation or aliasing when assets are present', async () => {
  const input = deepFreeze(states());
  const rawImages = deepFreeze([
    imageAsset({ assetId: 'asset-gallery-z', role: 'gallery', sha256: 'd'.repeat(64), sortOrder: 2 }),
    imageAsset({ assetId: 'asset-hero-a', role: 'hero', sha256: 'e'.repeat(64), sortOrder: 5 }),
  ]);
  const subject = service(input, undefined, imagesOf(rawImages));
  const first = await subject.assemble(OWNER, PROJECT);
  const second = await subject.assemble(OWNER, PROJECT);
  assert.deepEqual(first, second);
  assert.equal(first.report.contractReady, true);
  assert.equal(rawImages[0].assetId, 'asset-gallery-z', 'input array order must not be mutated in place');
  const firstAssets = first.context.assets as Doc[];
  const secondAssets = second.context.assets as Doc[];
  assert.notEqual(firstAssets, secondAssets);
  assert.notEqual(firstAssets[0], secondAssets[0]);
  assert.notEqual((firstAssets[0].reference as Doc), (secondAssets[0].reference as Doc));
});

test('GC-BE-016: pipeline states are read before images and image-source failure (NOT_FOUND) propagates unchanged', async () => {
  const order: string[] = [];
  const input = states();
  const notFoundError = Object.assign(new Error('Resource not found.'), { code: 'NOT_FOUND' });
  const reader: ApprovedPipelineReader = {
    read: async (ownerId, projectId) => {
      order.push(`read:${ownerId}:${projectId}`);
      return input;
    },
  };
  const failingImages: ProductImageSource = {
    listImages: async (ownerId, projectId) => {
      order.push(`images:${ownerId}:${projectId}`);
      throw notFoundError;
    },
  };
  const subject = new GenerationContextService(reader, { inspect: inspectGenerationContext }, { images: failingImages });
  await assert.rejects(subject.assemble('owner-x', 'project-y'), (error: unknown) => error === notFoundError);
  assert.deepEqual(order, ['read:owner-x:project-y', 'images:owner-x:project-y']);

  const readerFailure = new Error('UPSTREAM_READER_NOT_FOUND');
  let imagesCalled = false;
  const failingReaderSubject = new GenerationContextService(
    { read: async () => { throw readerFailure; } },
    { inspect: inspectGenerationContext },
    { images: { listImages: async () => { imagesCalled = true; return []; } } },
  );
  await assert.rejects(failingReaderSubject.assemble('owner-x', 'project-y'), (error: unknown) => error === readerFailure);
  assert.equal(imagesCalled, false, 'image source must not be called when pipeline state read fails');
});
