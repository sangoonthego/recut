import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, readFile, realpath } from 'node:fs/promises';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { after, before, describe, it, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { composeControlVideoCandidate } from '../../server/src/app/composition/control-video-candidate';
import { createHttpServer } from '../../server/src/app/server/http';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { parseJobListQuery } from '../../server/src/modules/admin/adapters/inbound/http/ops-routes';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { registerControlVideoRoutes, type Attempt, type ExecutionOutcome, type VerifiedVideo } from '../../server/src/modules/control-video';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import type { components } from '../../contracts/generated/public';
import { ComfyUIClientAdapter, validateComfyHttpConfig, type ComfyHttpConfig } from '../../ai/src/generation-preparation/comfyui-client';
import { executeGenerationMock } from '../../ai/src/generation-preparation/workflow-integration';
import type { AdaptiveContext } from '../../ai/src/generation-preparation/adaptive-context';
import { canonicalHandoffJson, type TechnicalHandoff } from '../../ai/src/generation-preparation/technical-handoff';
import { ModelCapabilityRegistry } from '../../ai/src/generation-preparation/model-adapter';
import { MockComfyTransport } from '../../ai/evaluation/mock-comfy-transport';
import { P0B_PROFILE_ID, p0bWorkflowFixture } from '../../ai/evaluation/workflow-integration-fixtures';
import { createControlVideoPreparation } from '../../server/src/modules/control-video/adapters/outbound/ai/preparation';
import { createComfyVideoProvider } from '../../server/src/modules/control-video/adapters/outbound/ai/comfy-provider';
import { createFfmpegVideoProcessor } from '../../server/src/modules/control-video/adapters/outbound/media/ffmpeg-media';
import { openLocalVideoStorage } from '../../server/src/modules/control-video/adapters/outbound/media/local-storage';
import type { VideoMediaProcessor } from '../../server/src/modules/control-video/application/ports';
import { mediaKey, type AssembledVideo, type MediaManifest } from '../../server/src/modules/control-video/domain/media';
import { videoDigest } from '../../server/src/modules/control-video/domain/preparation-digest';
import type { PreparedVideo } from '../../server/src/modules/control-video/domain/model';
import type { VideoPreparation } from '../../server/src/modules/control-video';
import type { RemoteRun, RetrievedVideo } from '../../server/src/modules/control-video/domain/remote';
import { mediaFixture } from '../fixtures/control-video-media';
import { startComfyHttpFixture } from './comfy-http-fixture';

// Test Contract: 79f70863c812ee61328fabf84d9584a4b782e661, Video POST/GET and review-only Admin schemas.
// CV-01–08 cover the continuation brief's HTTP, transaction, authority, recovery and publication cases.
// Phase 1C Test Contract: candidate 79f70863 and runtime 371a8c2.
// I01–I08: use accepted bytes and identity through compiler, binder and handoff. Invalid input
// or substitutions do not submit, publish or hold admission. I09–I17: race ownership, revocation,
// expiry and retries against the Job row. Assert private provenance, current attempt and durable hold.
// I18–I20: project only the existing public DTO and preserve active composition and migration history.
// Phase 2A Test Contract: Phase 1C ba4de92 and self-hosted ComfyUI server.py at 72212fef.
// T01–T06 use authenticated loopback HTTP with bounded, unsafe and malformed responses.
// T07–T18 check locked per-prompt intent and receipts, independent monitor fencing and durable holds.
// T19–T28 verify identity-bound queue/history, bounded output and existing Jobs without public activation.
type Wire = components['schemas'];
const owner = randomUUID();
const stranger = randomUUID();
const tokens = new Map([['video-owner-deterministic-token', owner], ['video-other-deterministic-token', stranger]]);
const auth = { authorization: 'Bearer video-owner-deterministic-token' };
const other = { authorization: 'Bearer video-other-deterministic-token' };
const blob = Buffer.from('deterministic fake video bytes');
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let second: DatabaseContext;
let upstream: Awaited<ReturnType<typeof composeApp>>;
let outcome: ExecutionOutcome;
let verified: VerifiedVideo | undefined;
let verificationFailure = false;
let wrongEvidence = false;
let submissions: Attempt[];
const evidence = (attempt: Attempt) => ({ jobId: attempt.jobId,
  attemptId: wrongEvidence ? randomUUID() : attempt.attemptId, outcome });
const adapters = {
  async submit(attempt: Attempt) { submissions.push(attempt); return evidence(attempt); },
  async inspect(attempt: Attempt) { return evidence(attempt); },
  async verify(_attempt: Attempt, reference: string) {
    if (verificationFailure) throw new Error('Simulated private storage failure.');
    // The fake object store has one deterministic byte sequence under this reference.
    if (reference === 'fake-video' && verified?.sha256 === createHash('sha256').update(blob).digest('hex')
      && verified.sizeBytes === blob.length) return verified;
    return undefined;
  },
};
const compose = (db = database.db) => composeControlVideoCandidate(db, adapters);

async function applyCandidateMigration() {
  const active = resolve('database/migrations');
  const candidate = resolve('database/candidates/control-video');
  const readJournal = (path: string) => JSON.parse(readFileSync(join(path, 'meta/_journal.json'), 'utf8')) as {
    version: string; dialect: string; entries: { idx: number; tag: string; when: number }[];
  };
  const baseJournal = readJournal(active);
  const overlay = readJournal(candidate);
  assert.equal(overlay.version, baseJournal.version);
  assert.equal(overlay.dialect, baseJournal.dialect);
  assert.equal(overlay.entries.length, 1);
  const entry = overlay.entries[0]!;
  assert.equal(entry.idx, baseJournal.entries.length);
  assert.equal(entry.tag, '0009_control_video_runtime');
  assert.ok(entry.when > baseJournal.entries.at(-1)!.when);
  const tempRoot = realpathSync(tmpdir());
  const folder = mkdtempSync(join(tempRoot, 'recut-video-migrations-'));
  try {
    mkdirSync(join(folder, 'meta'));
    writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify({
      ...baseJournal, entries: [...baseJournal.entries, entry],
    }));
    for (const migration of baseJournal.entries) {
      copyFileSync(join(active, migration.tag + '.sql'), join(folder, migration.tag + '.sql'));
    }
    copyFileSync(join(candidate, entry.tag + '.sql'), join(folder, entry.tag + '.sql'));
    const history = () => database.pool.query('select hash, created_at from drizzle.__drizzle_migrations order by id');
    const before = await history();
    await migrateDatabase(database, folder);
    const after = await history();
    assert.equal(after.rows.length, before.rows.length + 1);
    assert.deepEqual(after.rows.slice(0, -1), before.rows);
  } finally {
    assert.equal(dirname(realpathSync(folder)), tempRoot);
    assert.match(basename(folder), /^recut-video-migrations-/);
    rmSync(folder, { recursive: true, force: true });
  }
}

function http(allowAdmission: boolean, candidate = compose()) {
  const app = createHttpServer(tokens, false);
  registerControlVideoRoutes(app, candidate.store, allowAdmission);
  return app;
}

async function waitForAdmissions(count: number, table: 'products' | 'projects') {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const check = await database.pool.query<{ count: number }>(`
      select count(*)::int from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
        and query like $1
    `, ['%from "' + table + '"%for no key update%']);
    if (check.rows[0]!.count >= count) return;
    await delay(20);
  }
  assert.fail('Expected independent Video transactions to wait on the project lock.');
}

async function rejectJobWrite<T>(state: 'QUEUED' | 'SUCCEEDED', work: () => Promise<T>): Promise<T> {
  await database.pool.query(`
    create function reject_video_test_write() returns trigger language plpgsql as $$
    begin
      if new.job_type = 'CONTROL_VIDEO_GENERATION' and new.status = '${state}' then
        raise exception 'Injected Video database write failure';
      end if;
      return new;
    end; $$;
    create trigger reject_video_test_write before insert or update on jobs
      for each row execute function reject_video_test_write()
  `);
  try { return await work(); }
  finally {
    await database.pool.query('drop trigger reject_video_test_write on jobs; drop function reject_video_test_write()');
  }
}

function post(app: ReturnType<typeof http>, project: string, body: unknown, key: string = randomUUID(),
  headers: Record<string, string> = auth) {
  return app.inject({
    method: 'POST', url: '/api/v1/projects/' + project + '/control-videos/generate',
    payload: body as Record<string, unknown>, headers: { ...headers, 'idempotency-key': key },
  });
}

async function readyProject() {
  const key = randomUUID();
  const { service, creativeSetupService, creativeAngleService, productMediaService } = upstream;
  const project = await service.createProject(owner, key, { name: 'Control Video ' + key });
  const product = await service.putProduct(owner, project.id, {
    name: 'Serum', category: 'Skincare', brand: 'ReCut', description: 'Brief from owner',
    benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [],
  });
  await service.startGeneration(owner, product.id, key, {});
  assert.equal(await service.processNext(), true);
  await service.confirmProfile(owner, (await service.getState(owner, project.id)).profile!.id);
  const setup = await creativeSetupService!.saveSetup(owner, project.id, {
    platform: 'TikTok', objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16',
    language: 'vi', tone: 'Tự nhiên', cta: 'Tìm hiểu sản phẩm', claimSafetyConstraints: ['Không thêm cam kết hiệu quả'],
  });
  await creativeSetupService!.confirmSetup(owner, setup.id);
  await creativeAngleService!.generate(owner, project.id, key, {});
  assert.equal(await creativeAngleService!.processNext(), true);
  await creativeAngleService!.confirm(owner, (await creativeAngleService!.getState(owner, project.id)).candidates[1]!.id);
  const base = '/api/v1/projects/' + project.id;
  const scriptJob = await upstream.app.inject({ method: 'POST', url: base + '/control-scripts/generate',
    headers: { ...auth, 'idempotency-key': key }, payload: {} });
  assert.equal(scriptJob.statusCode, 202, scriptJob.body);
  assert.equal(await upstream.composition.workers.find(w => w.jobType === 'CONTROL_SCRIPT')!.processNext(), true);
  const state = (await upstream.app.inject({ url: base + '/control-script', headers: auth })).json<Wire['ControlScriptState']>();
  const script = state.script!;
  const approved = await upstream.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm',
    headers: auth, payload: { expectedRevision: script.revision } });
  assert.equal(approved.statusCode, 200, approved.body);
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ab23cd' } }).png().toBuffer();
  await productMediaService.upload(owner, project.id, { idempotencyKey: key, bytes, originalFilename: 'hero.png' });
  const { context, report } = await upstream.composition.generationContext.assemble(owner, project.id);
  assert.equal(report.contractReady, true);
  const hero = (context.assets as { id: string; sha256: string; role: string }[]).find(asset => asset.role === 'hero')!;
  const body = { scriptId: script.id, scriptRevision: script.revision, contextDigest: script.context.contextDigest,
    heroAssetId: hero.id, heroSha256: hero.sha256 };
  return { project: project.id, setup, body };
}

async function accepted(candidate = compose()) {
  const fixture = await readyProject();
  const key = randomUUID();
  const app = http(true, candidate);
  try {
    const response = await post(app, fixture.project, fixture.body, key);
    assert.equal(response.statusCode, 202, response.body);
    const accepted = response.json<Wire['ControlVideoJobAccepted']>();
    assert.equal(response.headers.location, accepted.statusUrl);
    return { ...fixture, ...accepted, key };
  } finally { await app.close(); }
}

function artifact(attempt: Attempt): VerifiedVideo {
  return {
    jobId: attempt.jobId, attemptId: attempt.attemptId, projectId: attempt.projectId,
    assetId: randomUUID(), storageKey: 'test-private/' + attempt.attemptId, mediaType: 'video/mp4',
    sha256: createHash('sha256').update(blob).digest('hex'), sizeBytes: blob.length, durationMs: 10,
    preparationId: attempt.preparation?.id,
  };
}

function fixtureDraft(context: AdaptiveContext) {
  return { shots: context.source.approvedScript.content.scenes.map((scene, index) => ({
    sceneId: scene.id, visualPrompt: scene.visualDirection,
    cameraMotion: context.shots[index]!.camera.instruction, subjectMotion: scene.productDirection.action,
    pacing: 'Follow the approved timing.', negativePrompt: '',
  })) };
}

function phaseC(options: {
  compile?: (context: AdaptiveContext) => Promise<unknown>;
  targetCapabilityId?: string;
  corruptBytes?: boolean;
  version?: string;
} = {}) {
  const { template, target } = p0bWorkflowFixture();
  const registry = new ModelCapabilityRegistry([template]);
  const binding = { width: 576, height: 1024, fps: 25, timing: 'trim-tail', mode: 'fixture' } as const;
  const inputs: AdaptiveContext[] = [];
  const submissions: Attempt[] = [];
  const heroBytes = new Map<string, Uint8Array>();
  const mock = new MockComfyTransport(template, target);
  const client = new ComfyUIClientAdapter({ mode: 'mock', endpoint: 'https://comfy.invalid', fetch: mock.fetch });
  const prep = createControlVideoPreparation({ registry, binding, targetCapabilityId: options.targetCapabilityId ?? P0B_PROFILE_ID,
    provider: { descriptor: { provider: 'offline-prompt-fixture', model: 'fixture', promptVersion: 'v1',
      configurationVersion: options.version ?? 'v1', simulated: true },
    compile: async context => { inputs.push(context); return options.compile ? options.compile(context) : fixtureDraft(context); } },
    async readHero({ projectId, assetId }) {
      const { bytes } = await upstream.productMediaService.getAssetContent(owner, assetId);
      const copy = Uint8Array.from(bytes);
      if (options.corruptBytes) copy[0] ^= 1;
      heroBytes.set(projectId, copy);
      return copy;
    },
  });
  const evidenceFor = (attempt: Attempt, outcome: ExecutionOutcome) => ({
    jobId: attempt.jobId, attemptId: attempt.attemptId, preparationId: attempt.preparation?.id, outcome,
  });
  const fake = {
    async submit(attempt: Attempt) {
      submissions.push(attempt);
      return evidenceFor(attempt, { kind: 'not-submitted' });
    },
    async inspect(attempt: Attempt) { return evidenceFor(attempt, { kind: 'unknown' }); },
    async verify(attempt: Attempt, reference: string) { return reference === 'fixture-result' ? artifact(attempt) : undefined; },
  };
  async function executeMock(attempt: Attempt) {
    const handoff = JSON.parse(attempt.preparation!.handoffJson) as TechnicalHandoff;
    const result = await executeGenerationMock({ context: JSON.parse(handoff.payload.contextJson),
      compilation: JSON.parse(handoff.payload.compilationJson), spec: JSON.parse(handoff.payload.specJson),
      registry, binding, target, authorization: { kind: 'test-only', purpose: 'Phase 1C authorized candidate fixture' },
      assets: [{ assetId: attempt.snapshot.source.heroAssetId, bytes: heroBytes.get(attempt.projectId)! }] }, client);
    assert.equal(result.status, 'MOCK_EXECUTED', JSON.stringify(result.diagnostics));
    assert.equal(result.externalExecution, false);
    const receipt = await client.retrieve(result.executions[0]!.outputs[0]!);
    assert.equal(JSON.parse(Buffer.from(receipt.bytes).toString()).generatedVideo, false);
    return evidenceFor(attempt, { kind: 'succeeded', reference: 'fixture-result' });
  }
  return { prep, fake, registry, inputs, submissions, mock, executeMock, evidenceFor };
}

async function privatePayload(jobId: string) {
  const { rows } = await database.pool.query('select payload from jobs where id=$1', [jobId]);
  return rows[0]!.payload;
}

async function expireLease(jobId: string) {
  await database.pool.query("update jobs set payload=jsonb_set(payload,'{attemptState,expiresAt}','\"2000-01-01T00:00:00.000Z\"') where id=$1", [jobId]);
}

// Phase 3 Test Contract (Phase 2A 9b0224b, candidate wire 79f70863, GenerationSpec and bound workflow timing).
// Baseline: unchanged Control Video suite 23/23 on owned PostgreSQL.
// M01–M12: given bound clips, real probing/decoding rejects malformed bytes, invalid identity, duration,
// metadata and resource limits. Mixed safe sources normalize without distortion or synthesized audio.
// M13–M20: ordered immutable scene frames produce one decodable MP4 with verified hashes and lineage.
// M21–M30: failures during file finalization, DB commit, revocation or fencing cannot insert an asset or
// expose a result. A fresh process follows the same remote attempt; cleanup is scoped to its unpublished file.
// M31–M34: retain existing contract/admission behavior and allow real HTTP only to the loopback fixture.
// Mapping: real-media checks in control-video-media.test.ts and publication cases in this owned DB suite.
type HttpWorker = Awaited<ReturnType<typeof startComfyHttpFixture>>;
const httpConfig = (worker: HttpWorker): ComfyHttpConfig => ({
  kind: 'comfyui-self-hosted', mode: 'loopback-test', enabled: true,
  endpointId: 'phase2-http-fixture', endpoint: worker.origin, bearerToken: worker.token,
  timeoutMs: 1_500, maxResponseBytes: 32_000, maxUploadBytes: 1_000_000, maxDownloadBytes: 2_000,
});

function phase2(worker: HttpWorker, config: Partial<ComfyHttpConfig> = {}, db = database.db) {
  const f = phaseC();
  const retrieved: RetrievedVideo[][] = [];
  const provider = createComfyVideoProvider({
    http: { ...httpConfig(worker), ...config }, target: worker.target, modelFolders: worker.modelFolders,
    executionMs: 30 * 60_000, monitorLeaseMs: 10_000, pollReads: 1, pollDelayMs: 0,
  }, f.prep);
  return { provider, retrieved, inputs: f.inputs, ...composeControlVideoCandidate(db, f.fake, f.prep, {
    provider,
    async verify(attempt, clips) {
      for (const clip of clips) {
        assert.deepEqual(clip.bytes, worker.media);
        assert.equal(clip.sha256, createHash('sha256').update(worker.media).digest('hex'));
        assert.equal(clip.sizeBytes, worker.media.length);
        assert.equal(clip.mediaType, 'video/mp4');
      }
      retrieved.push([...clips]);
      return artifact(attempt); // Explicit fixture verifier. No production video is available.
    },
  }) };
}

function phase3(worker: HttpWorker, media: VideoMediaProcessor, db = database.db) {
  const f = phaseC();
  const provider = createComfyVideoProvider({
    http: { ...httpConfig(worker), maxDownloadBytes: 5 * 1024 * 1024 }, target: worker.target, modelFolders: worker.modelFolders,
    executionMs: 30 * 60_000, monitorLeaseMs: 10_000, pollReads: 1, pollDelayMs: 0,
  }, f.prep);
  return { provider, inputs: f.inputs, ...composeControlVideoCandidate(db, f.fake, f.prep, { provider, media }) };
}

async function plannedClips(fixture: Awaited<ReturnType<typeof mediaFixture>>, run: RemoteRun) {
  const colors = ['red', 'blue', 'green', 'white', 'magenta', 'yellow'];
  const plan = run.mediaPlan!;
  const clips = [];
  for (const [index, scene] of plan.scenes.entries()) {
    clips.push(await fixture.clip({ color: colors[index % colors.length]!, size: index % 2 === 0 ? '160x96' : '96x160',
      fps: index % 2 === 0 ? '30000/1001' : '25', duration: scene.generatedFrames / plan.fps, audio: index === 0 }));
  }
  return clips;
}

function restrictFetch(t: TestContext, worker: HttpWorker) {
  const fetch = globalThis.fetch;
  let foreign = 0;
  t.mock.method(globalThis, 'fetch', (...parameters: Parameters<typeof fetch>) => {
    if (new URL(String(parameters[0])).origin !== worker.origin) {
      foreign++;
      throw new Error('Unexpected external request');
    }
    return fetch(...parameters);
  });
  return () => foreign;
}

async function setRemoteTime(jobId: string, attemptId: string, key: readonly string[]) {
  await database.pool.query("update jobs set payload=jsonb_set(payload,$2::text[],'\"2000-01-01T00:00:00.000Z\"') where id=$1",
    [jobId, ['remoteRuns', attemptId, ...key]]);
}

function rehashPreparation(value: PreparedVideo, handoff: TechnicalHandoff): PreparedVideo {
  const digest = (value: unknown) => createHash('sha256').update(canonicalHandoffJson(value)).digest('hex');
  handoff.integrity.specSha256 = digest(JSON.parse(handoff.payload.specJson));
  handoff.integrity.payloadSha256 = digest(handoff.payload);
  const { id, ...previous } = value;
  assert.equal(videoDigest(previous), id);
  const body = { ...previous, specDigest: handoff.integrity.specSha256,
    handoffDigest: handoff.integrity.payloadSha256, handoffJson: JSON.stringify(handoff) };
  return { ...body, id: videoDigest(body) };
}

describe('Isolated Control Video runtime on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_control_video_test').withUsername('recut_test').withPassword('video-disposable-test').start();
    const config = { connectionString: container.getConnectionUri(), poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 20000 };
    database = createDatabaseContext(config);
    second = createDatabaseContext(config);
    await migrateDatabase(database);
    await applyCandidateMigration();
    const users = new PostgresFoundationRepository(database.db);
    await users.createUser({ id: owner, email: 'video-owner@recut.test' });
    await users.createUser({ id: stranger, email: 'video-other@recut.test' });
    upstream = await composeApp({ database, env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: [...tokens.keys()][0],
      RECUT_AI_PROVIDER: 'fake', RECUT_SCRIPT_PROVIDER: 'fake', RECUT_MEDIA_STORAGE: 'memory',
      NODE_ENV: 'test', SWAGGER_ENABLED: 'false' }, verifier: new DevIdentityVerifier(tokens), logger: false });
  });
  after(async () => {
    await upstream?.app.close();
    await second?.close();
    await database?.close();
    await container?.stop();
  });

  it('CV-01: auth, closed inputs, owner-neutral denial, stale inputs and disabled admission create no Video Job', async () => {
    const { project, body } = await readyProject();
    const app = http(false);
    try {
      for (const [id, payload, headers, expected, code] of [
        [project, body, {}, 401, 'UNAUTHORIZED'],
        [project, { ...body, surprise: true }, auth, 422, 'VALIDATION_ERROR'],
        [project, body, other, 404, 'NOT_FOUND'],
        [randomUUID(), body, auth, 404, 'NOT_FOUND'],
        [project, { ...body, scriptRevision: body.scriptRevision + 1 }, auth, 409, 'VIDEO_SOURCE_STALE'],
        [project, { ...body, contextDigest: 'b'.repeat(64) }, auth, 409, 'SCRIPT_CONTEXT_STALE'],
        [project, { ...body, heroSha256: 'c'.repeat(64) }, auth, 409, 'VIDEO_SOURCE_STALE'],
        [project, body, auth, 503, 'VIDEO_GENERATION_DISABLED'],
      ] as const) {
        const result = await post(app, id, payload, randomUUID(), headers);
        assert.equal(result.statusCode, expected, result.body);
        assert.equal(result.json().code, code);
        assert.deepEqual(result.json().details, {});
      }
      const result = await database.pool.query("select id from jobs where project_id=$1 and job_type='CONTROL_VIDEO_GENERATION'", [project]);
      assert.equal(result.rowCount, 0);
      assert.equal(await compose().store.revoke(owner, project, body.scriptId, body.scriptRevision), true);
      const revoked = await post(app, project, body);
      assert.equal(revoked.statusCode, 409, revoked.body);
      assert.equal(revoked.json().code, 'VIDEO_APPROVAL_REVOKED');
    } finally { await app.close(); }
  });

  it('CV-02: two pools serialize same key and different keys, preserving one logical Job and owner-only GET', async () => {
    const { project, body } = await readyProject();
    const first = http(true);
    const otherPool = http(true, compose(second.db));
    const locker = await database.pool.connect();
    try {
      const key = randomUUID();
      await locker.query('begin');
      await locker.query('select id from products where project_id=$1 for update', [project]);
      const pending = [post(first, project, body, key), post(otherPool, project, body, key)];
      await waitForAdmissions(2, 'products');
      await locker.query('commit');
      const replies = await Promise.all(pending);
      for (const response of replies) assert.equal(response.statusCode, 202, response.body);
      const accepted = replies[0]!.json<Wire['ControlVideoJobAccepted']>();
      assert.deepEqual(replies[1]!.json(), accepted);
      const row = await database.pool.query("select id from jobs where project_id=$1 and job_type='CONTROL_VIDEO_GENERATION'", [project]);
      assert.deepEqual(row.rows, [{ id: accepted.jobId }]);
      const lookup = await first.inject({ url: accepted.statusUrl, headers: auth });
      assert.equal(lookup.statusCode, 200, lookup.body);
      assert.equal(lookup.json().state, 'QUEUED');
      assert.equal(Object.hasOwn(lookup.json(), 'result'), false);
      assert.equal((await first.inject({ url: accepted.statusUrl, headers: other })).statusCode, 404);
      const conflict = await post(first, project, body);
      assert.equal(conflict.json().code, 'VIDEO_GENERATION_ACTIVE');
      const reuse = await post(first, project, { ...body, heroSha256: 'a'.repeat(64) }, key);
      assert.equal(reuse.json().code, 'IDEMPOTENCY_CONFLICT');
      const competing = await readyProject();
      const different = await Promise.all([post(first, competing.project, competing.body),
        post(otherPool, competing.project, competing.body)]);
      assert.deepEqual(different.map(response => response.statusCode).sort(), [202, 409]);
      assert.equal(different.find(response => response.statusCode === 409)!.json().code, 'VIDEO_GENERATION_ACTIVE');
    } finally { await locker.query('rollback'); locker.release(); await first.close(); await otherPool.close(); }
  });

  it('CV-03: acceptance rolls back on a Job write failure and rejects a concurrent changed hero atomically', async () => {
    const { project, body } = await readyProject();
    const app = http(true);
    const locker = await database.pool.connect();
    try {
      const key = randomUUID();
      const rolledBack = await rejectJobWrite('QUEUED', () => post(app, project, body, key));
      assert.equal(rolledBack.statusCode, 500, rolledBack.body);
      assert.deepEqual(rolledBack.json().details, {});
      await locker.query('begin');
      await locker.query('select id from projects where id=$1 for update', [project]);
      await locker.query('update assets set checksum=$1 where id=$2', ['a'.repeat(64), body.heroAssetId]);
      const blocked = post(app, project, body, key);
      await waitForAdmissions(1, 'projects');
      await locker.query('commit');
      const response = await blocked;
      assert.equal(response.statusCode, 409, response.body);
      assert.equal(response.json().code, 'VIDEO_SOURCE_STALE');
      const jobs = await database.pool.query("select id from jobs where project_id=$1 and job_type='CONTROL_VIDEO_GENERATION'", [project]);
      assert.equal(jobs.rowCount, 0);
    } finally { await locker.query('rollback'); locker.release(); await app.close(); }
  });

  it('CV-03/CV-04: supersession preserves replay and snapshot, explicit revocation fences reserve', async () => {
    const item = await accepted();
    const candidate = compose();
    const before = await candidate.store.status(owner, item.jobId);
    const setups = upstream.creativeSetupService!;
    const updated = await setups.saveSetup(owner, item.project, {
      platform: 'TikTok', objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16', language: 'vi',
      tone: 'Khác', cta: 'Tìm hiểu', claimSafetyConstraints: [],
    });
    await setups.confirmSetup(owner, updated.id);
    assert.deepEqual(await candidate.store.status(owner, item.jobId), before);
    assert.equal(await candidate.store.revoke(stranger, item.project, item.body.scriptId, item.body.scriptRevision), false);
    assert.equal(await candidate.store.revoke(owner, item.project, item.body.scriptId, item.body.scriptRevision), true);
    const app = http(false);
    try {
      const replay = await post(app, item.project, item.body, item.key);
      assert.equal(replay.statusCode, 202, replay.body);
      assert.equal(replay.json().jobId, item.jobId);
    } finally { await app.close(); }
    assert.equal(await candidate.store.reserve(item.jobId), undefined);
    assert.equal((await candidate.store.status(owner, item.jobId)).state, 'FAILED_FINAL');
  });

  it('CV-04/CV-05: revocation after submission and ownership or integrity loss prevent invalid publication or dispatch', async () => {
    const item = await accepted();
    const candidate = compose();
    const attempt = (await candidate.store.reserve(item.jobId))!;
    assert.equal(await candidate.store.authorizeSubmission(attempt), true);
    assert.equal(await candidate.store.revoke(owner, item.project, item.body.scriptId, item.body.scriptRevision), true);
    outcome = { kind: 'succeeded', reference: 'fake-video' };
    const stopped = artifact(attempt);
    verified = stopped;
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    assert.equal((await candidate.store.status(owner, item.jobId)).state, 'FAILED_FINAL');
    assert.equal((await database.pool.query('select id from assets where id=$1', [stopped.assetId])).rowCount, 0);
    const changedOwner = await accepted();
    const reserved = (await candidate.store.reserve(changedOwner.jobId))!;
    await database.pool.query('update projects set owner_user_id=$1 where id=$2', [stranger, changedOwner.project]);
    assert.equal(await candidate.store.authorizeSubmission(reserved), false);
    await assert.rejects(candidate.store.status(owner, changedOwner.jobId), { code: 'NOT_FOUND' });
    await assert.rejects(candidate.store.status(stranger, changedOwner.jobId), { code: 'NOT_FOUND' });
    const corrupted = await accepted();
    await database.pool.query('update assets set checksum=$1 where id=$2', ['d'.repeat(64), corrupted.body.heroAssetId]);
    assert.equal(await candidate.store.reserve(corrupted.jobId), undefined);
    assert.equal((await candidate.store.status(owner, corrupted.jobId)).state, 'FAILED_FINAL');
  });

  it('CV-05/CV-06: one reservation wins, submission is held across restart and expiry, wrong evidence stays fenced', async () => {
    const item = await accepted();
    const first = compose();
    const results = await Promise.all([first.store.reserve(item.jobId), compose(second.db).store.reserve(item.jobId)]);
    const [attempt] = results.filter((r): r is Attempt => r !== undefined);
    assert.ok(attempt);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await first.store.authorizeSubmission(attempt), true);
    const restarted = compose(second.db);
    const pending = await restarted.store.status(owner, item.jobId);
    assert.equal(pending.state, 'RUNNING');
    assert.equal(pending.reconciliation, 'PENDING');
    submissions = [];
    assert.equal(await restarted.execution.run(item.jobId), false);
    assert.deepEqual(submissions, []);
    await database.pool.query("update jobs set payload=jsonb_set(payload,'{attemptState,expiresAt}','\"2000-01-01T00:00:00.000Z\"') where id=$1", [item.jobId]);
    assert.equal(await restarted.store.expire(item.jobId), true);
    assert.equal((await restarted.store.status(owner, item.jobId)).reconciliation, 'REQUIRED');
    const app = http(true);
    try { assert.equal((await post(app, item.project, item.body)).json().code, 'VIDEO_GENERATION_ACTIVE'); }
    finally { await app.close(); }
    outcome = { kind: 'not-submitted' };
    assert.equal(await restarted.execution.reconcile(item.jobId, randomUUID()), false);
    wrongEvidence = true;
    assert.equal(await restarted.execution.reconcile(item.jobId, attempt.attemptId), false);
    wrongEvidence = false;
    assert.equal((await restarted.store.status(owner, item.jobId)).reconciliation, 'REQUIRED');
    assert.equal(await restarted.execution.reconcile(item.jobId, attempt.attemptId), true);
    assert.equal((await restarted.store.status(owner, item.jobId)).reconciliation, 'NONE');
  });

  it('CV-06: definitive non-submission can retry, a communication failure cannot redispatch, old evidence is fenced', async () => {
    const item = await accepted();
    const candidate = compose();
    submissions = [];
    outcome = { kind: 'not-submitted' };
    assert.equal(await candidate.execution.run(item.jobId), true);
    assert.equal((await candidate.store.status(owner, item.jobId)).state, 'FAILED_RETRYABLE');
    const old = submissions[0]!;
    const interrupted = composeControlVideoCandidate(second.db, { ...adapters, async submit(attempt) {
      submissions.push(attempt);
      throw new Error('Unknown outcome after a possible remote submit.');
    } });
    assert.equal(await interrupted.execution.run(item.jobId), false);
    assert.equal(await candidate.execution.run(item.jobId), false);
    assert.equal(submissions.length, 2);
    assert.notEqual(submissions[1]!.attemptId, old.attemptId);
    assert.equal(await candidate.execution.reconcile(item.jobId, old.attemptId), false);
    assert.equal((await candidate.store.status(owner, item.jobId)).reconciliation, 'PENDING');
  });

  it('CV-07: invalid evidence/storage failure withhold success; valid current artifact commits once', async () => {
    const item = await accepted();
    const candidate = compose();
    const attempt = (await candidate.store.reserve(item.jobId))!;
    assert.equal(await candidate.store.authorizeSubmission(attempt), true);
    outcome = { kind: 'succeeded', reference: 'fake-video' };
    verificationFailure = true;
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    verificationFailure = false;
    const valid = artifact(attempt);
    verified = { ...valid, attemptId: randomUUID() };
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    verified = { ...valid, sha256: '0'.repeat(64) };
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    assert.equal(Object.hasOwn(await candidate.store.status(owner, item.jobId), 'result'), false);
    verified = valid;
    await rejectJobWrite('SUCCEEDED', async () => {
      await assert.rejects(candidate.execution.reconcile(item.jobId, attempt.attemptId), /Failed query/);
      assert.equal((await database.pool.query('select id from assets where id=$1', [valid.assetId])).rowCount, 0);
      assert.equal((await candidate.store.status(owner, item.jobId)).reconciliation, 'PENDING');
    });
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), true);
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    const value = await candidate.store.status(owner, item.jobId);
    assert.equal(value.state, 'SUCCEEDED');
    assert.deepEqual(value.result, { assetId: valid.assetId, mediaType: 'video/mp4', sha256: valid.sha256,
      sizeBytes: valid.sizeBytes, durationMs: valid.durationMs });
    const rows = await database.pool.query('select project_id, metadata from assets where id=$1', [valid.assetId]);
    assert.equal(rows.rows[0]?.project_id, item.project);
    assert.equal(rows.rows[0]?.metadata.attemptId, attempt.attemptId);
  });

  it('CV-08: normal application registers neither Video endpoint and has no Video worker', async () => {
    const result = await upstream.app.inject({ url: '/api/v1/control-video-jobs/' + randomUUID(), headers: auth });
    assert.equal(result.statusCode, 404);
    assert.equal(upstream.app.hasRoute({ method: 'POST', url: '/api/v1/projects/:projectId/control-videos/generate' }), false);
    assert.equal(upstream.composition.workers.some(worker => String(worker.jobType) === 'CONTROL_VIDEO_GENERATION'), false);
    assert.equal(parseJobListQuery({ type: 'CONTROL_SCRIPT' }).type, 'CONTROL_SCRIPT');
    assert.throws(() => parseJobListQuery({ type: 'CONTROL_VIDEO_GENERATION' }), { code: 'VALIDATION_ERROR' });
  });

  it('I01/I07/I18–I20: accepted snapshot drives real AI preparation and authorized mock transport through publication', async t => {
    let networkCalls = 0;
    t.mock.method(globalThis, 'fetch', async () => { networkCalls++; throw new Error('Live network is forbidden'); });
    const f = phaseC();
    const adapters = { ...f.fake, async submit(attempt: Attempt) {
      const payload = await privatePayload(attempt.jobId);
      assert.equal(payload.attemptState.phase, 'submitting');
      assert.equal(payload.preparations[attempt.attemptId].value.id, attempt.preparation!.id);
      assert.equal(payload.executionEvidence[attempt.attemptId].kind, 'submission-authorized');
      f.submissions.push(attempt);
      return f.executeMock(attempt);
    } };
    const candidate = composeControlVideoCandidate(database.db, adapters, f.prep);
    const item = await accepted(candidate);
    const original = await privatePayload(item.jobId);
    await upstream.service.putProduct(owner, item.project, {
      name: 'Later product', brand: 'New brand', category: 'Skincare', description: 'A later brief',
    });
    const setups = upstream.creativeSetupService!;
    const replacement = await setups.saveSetup(owner, item.project, {
      platform: 'TikTok', objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16',
      language: 'vi', tone: 'Later creative direction', cta: 'Tìm hiểu', claimSafetyConstraints: [],
    });
    await setups.confirmSetup(owner, replacement.id);
    assert.equal(await candidate.execution.run(item.jobId), true);
    assert.equal(networkCalls, 0);
    assert.equal(f.inputs.length, 1);
    assert.deepEqual(f.inputs[0]!.source, original.snapshot.context);
    const active = f.submissions[0]!;
    const handoff = JSON.parse(active.preparation!.handoffJson) as TechnicalHandoff;
    const spec = JSON.parse(handoff.payload.specJson);
    assert.equal(spec.provenance.provider, 'offline-prompt-fixture');
    assert.equal(spec.reviewRequired, true);
    assert.equal(spec.executionReady, false);
    assert.equal(handoff.payload.gate.backendAuthorization, 'PENDING');
    assert.equal(handoff.payload.gate.executionAllowed, false);
    assert.equal(handoff.payload.workflow!.compatibility, 'UNKNOWN');
    assert.equal(f.mock.calls.filter(request => request.path === '/prompt').length, spec.shots.length);
    assert.deepEqual((await privatePayload(item.jobId)).snapshot, original.snapshot);
    const app = http(false, candidate);
    try {
      const response = await app.inject({ url: item.statusUrl, headers: auth });
      assert.equal(response.statusCode, 200, response.body);
      const { state, result } = response.json<Wire['ControlVideoJob']>();
      assert.equal(state, 'SUCCEEDED');
      assert.ok(result);
      assert.deepEqual(Object.keys(result).sort(), ['assetId', 'durationMs', 'mediaType', 'sha256', 'sizeBytes']);
      assert.doesNotMatch(response.body, /preparation|provider|workflow|handOff|storageKey/i);
      const { rows } = await database.pool.query('select metadata from assets where id=$1', [result.assetId]);
      assert.equal(rows[0]!.metadata.generationSpecRef, active.preparation!.specDigest);
      assert.equal(rows[0]!.metadata.technicalHandoffRef, active.preparation!.handoffDigest);
      const recorded = (await privatePayload(item.jobId)).executionEvidence[active.attemptId];
      assert.equal(recorded.kind, 'succeeded');
      assert.equal(recorded.publishedAssetId, result.assetId);
    } finally { await app.close(); }
  });

  it('I02/I03/I05/I08/I10/I13: bad source, bytes, model and LLM output fail before submission without a hold', async () => {
    const variants = [
      { settings: {}, edit: 'missing', code: 'GEN_CONTEXT_INVALID' },
      { settings: {}, edit: 'foreign', code: 'GEN_CONTEXT_INVALID' },
      { settings: { corruptBytes: true }, code: 'VIDEO_HERO_MISMATCH' },
      { settings: { targetCapabilityId: 'unsupported-ltx' }, code: 'GEN_MODEL_UNAVAILABLE' },
      { settings: { compile: async () => ({ unexpected: 'fixture-only-private-provider-message' }) }, code: 'GEN_DRAFT_INVALID' },
    ];
    for (const { settings, edit, code } of variants) {
      const f = phaseC(settings);
      const candidate = composeControlVideoCandidate(database.db, f.fake, f.prep);
      const item = await accepted(candidate);
      if (edit) {
        const payload = await privatePayload(item.jobId);
        if (edit === 'missing') delete payload.snapshot.context.setup;
        if (edit === 'foreign') payload.snapshot.context.projectId = randomUUID();
        payload.snapshotDigest = videoDigest(payload.snapshot);
        await database.pool.query('update jobs set payload=$1 where id=$2', [payload, item.jobId]);
      }
      assert.equal(await candidate.execution.run(item.jobId), false);
      const status = await candidate.store.status(owner, item.jobId);
      assert.equal(status.reconciliation, 'NONE');
      assert.equal(status.state, 'FAILED_FINAL');
      assert.equal(status.error?.code, 'VIDEO_EXECUTION_FAILED');
      const payload = await privatePayload(item.jobId);
      assert.equal(payload.preparations[payload.attemptState.id].code, code);
      assert.equal(payload.executionEvidence, undefined);
      assert.doesNotMatch(JSON.stringify(payload), /fixture-only-private-provider-message/);
      assert.equal(f.inputs.length, code === 'GEN_DRAFT_INVALID' ? 1 : 0);
      assert.equal(f.submissions.length, 0);
      assert.equal(f.mock.calls.length, 0);
    }
  });

  it('I04/I06–I08: pinned handoff and GenerationSpec are revalidated and cannot authorize a different reservation', async () => {
    for (const corrupt of [
      (handoff: TechnicalHandoff) => { handoff.payload.specJson = JSON.stringify({ invalid: true }); },
      (handoff: TechnicalHandoff) => { Object.assign(handoff.payload.gate, { executionAllowed: true }); },
    ]) {
      const f = phaseC();
      const altered: VideoPreparation = { ...f.prep, async prepare(attempt) {
        const result = await f.prep.prepare(attempt);
        const handoff = JSON.parse(result.handoffJson) as TechnicalHandoff;
        corrupt(handoff);
        return rehashPreparation(result, handoff);
      } };
      const candidate = composeControlVideoCandidate(database.db, f.fake, altered);
      const item = await accepted(candidate);
      assert.equal(await candidate.execution.run(item.jobId), false);
      const payload = await privatePayload(item.jobId);
      assert.match(payload.preparations[payload.attemptState.id].code, /^GEN_(?:SPEC|HANDOFF)_INVALID$/);
      assert.equal(f.submissions.length, 0);
    }
    const f = phaseC();
    const candidate = composeControlVideoCandidate(database.db, f.fake, f.prep);
    const first = await accepted(candidate);
    const a = (await candidate.store.reserve(first.jobId))!;
    const valid = await f.prep.prepare(a);
    await f.prep.validate(a, valid);
    const reordered = Object.fromEntries(Object.entries(a.snapshot.context).reverse());
    await f.prep.validate({ ...a, snapshot: { ...a.snapshot, context: reordered } }, valid);
    const other = await accepted(candidate);
    const b = (await candidate.store.reserve(other.jobId))!;
    await assert.rejects(f.prep.prepare({ ...a, projectId: b.projectId }), { code: 'VIDEO_SNAPSHOT_MISMATCH' });
    assert.equal(await candidate.store.recordPreparation(b, valid), false);
    assert.equal(await candidate.store.recordPreparation({ ...a, attemptId: b.attemptId }, valid), false);
    assert.equal(await compose().store.authorizeSubmission(a), false, 'legacy composition cannot bypass prepared Job admission');
    assert.equal(await candidate.store.authorizeSubmission({ ...a, preparation: valid }), false);
    assert.equal((await candidate.store.status(owner, first.jobId)).reconciliation, 'NONE');
    assert.equal(f.mock.calls.length, 0);
  });

  it('I09/I10/I13: revocation or ownership loss while the compiler is in flight blocks submission', async () => {
    for (const operation of ['revoke', 'transfer'] as const) {
      let ready!: () => void;
      let release!: () => void;
      const waiting = new Promise<void>(resolve => { ready = resolve; });
      const gate = new Promise<void>(resolve => { release = resolve; });
      const f = phaseC({ compile: async context => { ready(); await gate; return fixtureDraft(context); } });
      const candidate = composeControlVideoCandidate(database.db, f.fake, f.prep);
      const item = await accepted(candidate);
      const running = candidate.execution.run(item.jobId);
      try {
        await Promise.race([waiting, running.then(() => assert.fail('Preparation did not reach the provider'))]);
        if (operation === 'revoke') {
          assert.equal(await candidate.store.revoke(owner, item.project, item.body.scriptId, item.body.scriptRevision), true);
        } else {
          await database.pool.query('update projects set owner_user_id=$1 where id=$2', [stranger, item.project]);
        }
      } finally { release(); }
      assert.equal(await running, false);
      assert.equal(f.submissions.length, 0);
      assert.equal((await privatePayload(item.jobId)).attemptState.phase, 'closed');
    }
  });

  it('I11/I12/I14–I17: restart safely reuses preparation, fences older evidence and keeps an expired submission held', async () => {
    const f = phaseC();
    const first = composeControlVideoCandidate(database.db, f.fake, f.prep);
    const item = await accepted(first);
    assert.equal(await first.execution.run(item.jobId), true);
    const earlier = f.submissions[0]!;
    const { id: earlierPrep } = earlier.preparation!;
    let current: Attempt | undefined;
    let probe: 'old-binding' | 'trusted' = 'old-binding';
    const next = composeControlVideoCandidate(second.db, { ...f.fake,
      async submit(attempt) { current = attempt; throw new Error('Ambiguous synthetic submission'); },
      async inspect(attempt) {
        const report = f.evidenceFor(attempt, { kind: 'succeeded', reference: 'fixture-result' });
        return probe === 'old-binding' ? { ...report, preparationId: randomUUID() } : report;
      },
    }, f.prep);
    assert.equal(await next.execution.run(item.jobId), false);
    assert.ok(current);
    assert.notEqual(current.attemptId, earlier.attemptId);
    assert.equal(current.preparation!.id, earlierPrep);
    assert.equal(f.inputs.length, 1);
    const payload = await privatePayload(item.jobId);
    assert.equal(payload.preparations[current.attemptId].reusedFrom, earlier.attemptId);
    assert.equal(payload.preparations[earlier.attemptId].value.id, earlierPrep);
    assert.equal(payload.executionEvidence[earlier.attemptId].kind, 'not-submitted');
    assert.equal(await next.execution.reconcile(item.jobId, earlier.attemptId), false);
    await expireLease(item.jobId);
    assert.equal(await next.store.expire(item.jobId), true);
    assert.equal(await next.execution.run(item.jobId), false);
    assert.equal((await next.store.status(owner, item.jobId)).reconciliation, 'REQUIRED');
    assert.equal(await next.execution.reconcile(item.jobId, current.attemptId), false);
    assert.equal((await next.store.status(owner, item.jobId)).reconciliation, 'REQUIRED');
    probe = 'trusted';
    assert.equal(await next.execution.reconcile(item.jobId, current.attemptId), false, 'expired attempt cannot publish');
    const final = await next.store.status(owner, item.jobId);
    assert.equal(final.state, 'FAILED_FINAL');
    assert.equal(final.reconciliation, 'NONE', 'trusted terminal evidence resolves the hold');
    assert.equal(final.result, undefined);
    const settled = (await privatePayload(item.jobId)).executionEvidence[current.attemptId];
    assert.equal(settled.kind, 'succeeded');
    assert.equal(settled.publishedAssetId, undefined);
  });

  it('I11/I16/I17: preparation that outlives its reservation cannot overwrite a newer configuration or submit', async () => {
    let started!: () => void;
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { started = resolve; });
    const gate = new Promise<void>(resolve => { release = resolve; });
    const f = phaseC({ compile: async context => { started(); await gate; return fixtureDraft(context); } });
    const first = composeControlVideoCandidate(database.db, f.fake, f.prep);
    const item = await accepted(first);
    const running = first.execution.run(item.jobId);
    const replacement = phaseC({ version: 'different-configuration-v2' });
    const next = composeControlVideoCandidate(second.db, replacement.fake, replacement.prep);
    try {
      await Promise.race([waiting, running.then(() => assert.fail('Preparation did not reach the provider'))]);
      await expireLease(item.jobId);
      assert.equal(await next.store.expire(item.jobId), true);
      assert.equal((await next.store.status(owner, item.jobId)).reconciliation, 'NONE');
      assert.equal(await next.execution.run(item.jobId), true);
    } finally { release(); }
    assert.equal(await running, false);
    assert.equal(f.submissions.length, 0);
    assert.equal(replacement.inputs.length, 1);
    const payload = await privatePayload(item.jobId);
    assert.equal(payload.preparations[payload.attemptState.id].value.configurationDigest, replacement.prep.configurationDigest);
    assert.equal(payload.preparations[payload.attemptHistory[0]].code, 'VIDEO_PREPARATION_EXPIRED');
  });

  it('I09/I14: an ambiguous prepared attempt remains held when revoked until matching terminal evidence arrives', async () => {
    const f = phaseC();
    let report: ExecutionOutcome = { kind: 'unknown' };
    const candidate = composeControlVideoCandidate(database.db, { ...f.fake,
      async submit(attempt) { f.submissions.push(attempt); return f.evidenceFor(attempt, { kind: 'unknown' }); },
      async inspect(attempt) { return f.evidenceFor(attempt, report); },
    }, f.prep);
    const item = await accepted(candidate);
    assert.equal(await candidate.execution.run(item.jobId), false);
    const attempt = f.submissions[0]!;
    assert.ok(attempt.preparation);
    assert.equal(await candidate.store.revoke(owner, item.project, item.body.scriptId, item.body.scriptRevision), true);
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    assert.equal((await candidate.store.status(owner, item.jobId)).reconciliation, 'PENDING');
    report = { kind: 'succeeded', reference: 'fixture-result' };
    assert.equal(await candidate.execution.reconcile(item.jobId, attempt.attemptId), false);
    const final = await candidate.store.status(owner, item.jobId);
    assert.equal(final.state, 'FAILED_FINAL');
    assert.equal(final.reconciliation, 'NONE');
    assert.equal(final.result, undefined);
  });

  it('T01–T03/T06: authenticated HTTP rejects unsafe configuration, redirects, credentials, limits and cancellation', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const config = httpConfig(worker);
    assert.throws(() => new ComfyUIClientAdapter({ ...config, endpoint: 'http://localhost:8188' }), { code: 'COMFY_CONFIGURATION' });
    assert.throws(() => new ComfyUIClientAdapter({ ...config, endpoint: worker.origin + '/other' }), { code: 'COMFY_CONFIGURATION' });
    assert.throws(() => new ComfyUIClientAdapter({ ...config, bearerToken: '' }), { code: 'COMFY_CONFIGURATION' });
    assert.throws(() => new ComfyUIClientAdapter({ ...config, mode: 'https', endpoint: 'https://disabled-worker.invalid' }), { code: 'COMFY_CONFIGURATION' });
    const dormant = validateComfyHttpConfig({ ...config, mode: 'https', enabled: false, endpoint: 'https://disabled-worker.invalid' });
    assert.throws(() => new ComfyUIClientAdapter(dormant), { code: 'COMFY_DISABLED' });
    const client = new ComfyUIClientAdapter(config);
    await assert.rejects(new ComfyUIClientAdapter({ ...config, bearerToken: 'different-test-token' }).objectInfo(), error => {
      assert.equal((error as Error).message, 'COMFY_HTTP_401');
      assert.doesNotMatch(String(error), /test-only-comfy-token|different-test-token/);
      return true;
    });
    worker.switches.fault = 'redirect';
    await assert.rejects(client.objectInfo(), { code: 'COMFY_TRANSPORT' });
    assert.equal(worker.calls.includes('GET /unexpected'), false);
    worker.switches.fault = 'oversize';
    await assert.rejects(client.objectInfo(), { code: 'COMFY_RESPONSE_TOO_LARGE' });
    await assert.rejects(client.retrieveVideo({ filename: 'clip.mp4', subfolder: '../private', type: 'output' }),
      { code: 'COMFY_OUTPUT_INVALID' });
    worker.switches.fault = 'delay';
    await assert.rejects(new ComfyUIClientAdapter({ ...config, timeoutMs: 40 }).objectInfo(), { code: 'COMFY_TIMEOUT' });
    const aborted = new AbortController();
    const pending = client.objectInfo(aborted.signal);
    aborted.abort();
    await assert.rejects(pending, { code: 'COMFY_ABORTED' });
    assert.equal(foreign(), 0);
  });

  it('T04/T05: unsupported capabilities and failed or unscoped uploads never send a prompt', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    for (const fault of ['missing-node', 'missing-model', 'upload', 'upload-identity'] as const) {
      worker.switches.fault = fault;
      const runtime = phase2(worker);
      const { jobId } = await accepted(runtime);
      assert.equal(await runtime.execution.run(jobId), false);
      const payload = await privatePayload(jobId);
      assert.equal(payload.executionEvidence[payload.attemptState.id].kind, 'preflight-failed');
      assert.equal((await runtime.store.status(owner, jobId)).reconciliation, 'NONE');
      assert.equal(payload.remoteRuns, undefined);
    }
    assert.equal(worker.calls.filter(call => call === 'POST /upload/image').length, 2);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, 0);
    assert.equal(foreign(), 0);
  });

  it('T07/T08/T13–T15/T17/T23–T28: concurrent dispatch, owned monitoring recovery and bounded retrieval use real HTTP', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const runtime = phase2(worker);
    const restart = phase2(worker, {}, second.db);
    const item = await accepted(runtime);
    await Promise.all([runtime.execution.run(item.jobId), restart.execution.run(item.jobId)]);
    const payload = await privatePayload(item.jobId);
    const attemptId = payload.attemptState.id as string;
    const run = payload.remoteRuns[attemptId];
    const count = run.prompts.length as number;
    assert.ok(count > 1);
    assert.equal(runtime.inputs.length + restart.inputs.length, 1);
    assert.equal(worker.remoteJobs.size, count);
    assert.deepEqual(run.prompts.map((prompt: { promptId: string }) => prompt.promptId), [...worker.remoteJobs.keys()]);
    assert.equal(run.preparedWorkflowDigest, payload.preparations[attemptId].value.workflowDigest);
    assert.deepEqual([...worker.uploads.values()], [item.body.heroSha256]);
    assert.ok(run.prompts.every((prompt: { observation: string }) => prompt.observation === 'queued'));
    assert.doesNotMatch(JSON.stringify(payload), /test-only-comfy-token|http:\/\/127\.0\.0\.1/);
    await expireLease(item.jobId);
    assert.equal(await restart.store.expire(item.jobId), false);
    const attempt = (await runtime.store.unresolved(item.jobId, attemptId))!;
    const claim = (await runtime.store.claimRemoteMonitor(attempt, runtime.provider.endpointKey, 10_000))!;
    assert.ok(claim.monitor);
    assert.equal(await restart.store.claimRemoteMonitor(attempt, runtime.provider.endpointKey, 10_000), undefined);
    await setRemoteTime(item.jobId, attemptId, ['monitor', 'expiresAt']);
    assert.equal(await runtime.store.finishRemoteMonitor(attempt, claim.monitor.token, [], artifact(attempt)), false);
    worker.switches.status = 'succeeded';
    assert.equal(await restart.execution.reconcile(item.jobId, attemptId), true);
    const web = http(false, restart);
    t.after(() => web.close());
    const response = await web.inject({ url: item.statusUrl, headers: auth });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().state, 'SUCCEEDED');
    assert.doesNotMatch(response.body, /fixture-prompt|test-only-comfy-token|remoteRuns/);
    assert.equal(restart.retrieved[0]!.length, count);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, count);
    assert.equal(worker.calls.length, 5 + 5 * count);
    t.diagnostic(`HTTP happy path: ${worker.calls.length} calls, ${count} scene submissions, ${count} retrieved clips, ${foreign()} external requests`);
    assert.equal(foreign(), 0);
  });

  it('M13–M17/M19/M20/M23–M24/M26–M34: real CPU media survives database publication rollback and fenced restart', async t => {
    const fixture = await mediaFixture(t);
    let encoded: Buffer[] = [];
    const worker = await startComfyHttpFixture(index => encoded[index]);
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const storage = await openLocalVideoStorage(fixture.root, 32 * 1024 * 1024);
    const timings: unknown[] = [];
    const media = createFfmpegVideoProcessor({ ...fixture, storage, measure: sample => timings.push(sample) });
    const outputs: AssembledVideo[] = [];
    const processor = { ...media, async assemble(...args: Parameters<typeof media.assemble>) {
      const result = await media.assemble(...args);
      outputs.push(result);
      return result;
    } };
    const runtime = phase3(worker, processor);
    const candidate = await accepted(runtime);
    assert.equal(await runtime.execution.run(candidate.jobId), false);
    const payload = await privatePayload(candidate.jobId);
    const attemptId = payload.attemptState.id as string;
    const run = payload.remoteRuns[attemptId] as RemoteRun;
    encoded = await plannedClips(fixture, run);
    const count = run.mediaPlan!.scenes.length;
    assert.ok(count > 1);
    assert.equal(runtime.inputs.length, 1);
    worker.switches.status = 'succeeded';
    await rejectJobWrite('SUCCEEDED', () => assert.rejects(runtime.execution.reconcile(candidate.jobId, attemptId)));
    const failed = await privatePayload(candidate.jobId);
    const pending = failed.remoteRuns[attemptId] as RemoteRun;
    const stagedId = pending.media!.candidates[0]!;
    assert.equal(pending.remoteCompleted, true);
    assert.equal((await storage.verify(mediaKey(stagedId))).sizeBytes > 0, true);
    const before = await runtime.store.status(owner, candidate.jobId);
    assert.equal(before.state, 'RUNNING');
    assert.equal(before.reconciliation, 'NONE');
    assert.equal(before.result, undefined);
    assert.equal((await database.pool.query('select id from assets where id=$1', [stagedId])).rowCount, 0);
    const restart = phase3(worker, processor, second.db);
    assert.equal(await restart.execution.reconcile(candidate.jobId, attemptId), false);
    await setRemoteTime(candidate.jobId, attemptId, ['monitor', 'expiresAt']);
    const expiredAttempt = (await runtime.store.unresolved(candidate.jobId, attemptId))!;
    assert.equal(await runtime.store.finishRemoteMedia(expiredAttempt, stagedId, outputs[0]!), false);
    assert.equal((await database.pool.query('select id from assets where id=$1', [stagedId])).rowCount, 0);
    const reconciliations = await Promise.all([
      restart.execution.reconcile(candidate.jobId, attemptId), runtime.execution.reconcile(candidate.jobId, attemptId),
    ]);
    assert.equal(reconciliations.filter(Boolean).length, 1);
    assert.equal(restart.inputs.length, 0);
    assert.equal(await restart.execution.reconcile(candidate.jobId, attemptId), false);
    await assert.rejects(storage.verify(mediaKey(stagedId)), { code: 'ENOENT' });

    const app = http(false, restart);
    t.after(() => app.close());
    const response = await app.inject({ url: candidate.statusUrl, headers: auth });
    assert.equal(response.statusCode, 200);
    const state = response.json<Wire['ControlVideoJob']>();
    assert.equal(state.state, 'SUCCEEDED');
    const result = state.result!;
    assert.deepEqual(Object.keys(result).sort(), ['assetId', 'durationMs', 'mediaType', 'sha256', 'sizeBytes']);
    assert.doesNotMatch(response.body, /fixture-prompt|127\.0\.0\.1|\.work|assembly|control-video\//);
    assert.equal((await app.inject({ url: candidate.statusUrl, headers: other })).statusCode, 404);
    const { rows: [file] } = await database.pool.query('select metadata, storage_key, uploaded_by from assets where id=$1', [result.assetId]);
    assert.equal(file!.uploaded_by, owner);
    assert.equal(file!.storage_key, mediaKey(result.assetId));
    const manifest = file!.metadata.assembly as MediaManifest;
    assert.deepEqual(manifest.scenes.map(scene => scene.sceneId), run.mediaPlan!.scenes.map(scene => scene.sceneId));
    assert.deepEqual(manifest.scenes.map(scene => scene.sha256), encoded.map(bytes => createHash('sha256').update(bytes).digest('hex')));
    assert.equal(manifest.specDigest, payload.preparations[attemptId].value.specDigest);
    assert.equal(manifest.snapshotDigest, payload.snapshotDigest);
    assert.ok(manifest.toolchain.ffmpeg && manifest.toolchain.ffprobe);
    assert.deepEqual(await storage.verify(file!.storage_key), { sha256: result.sha256, sizeBytes: result.sizeBytes });
    const path = join(fixture.root, result.assetId + '.mp4');
    const first = await fixture.pixel(path, 0.5, manifest.profile.width / 2, manifest.profile.height / 2);
    const next = await fixture.pixel(path, manifest.scenes[1]!.startFrame / manifest.profile.fps + 0.2,
      manifest.profile.width / 2, manifest.profile.height / 2);
    assert.ok(first[0]! > 200 && first[2]! < 30);
    assert.ok(next[0]! < 30 && next[2]! > 200);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, count);
    assert.equal(worker.calls.filter(call => call === 'GET /view').length, 2 * count);
    assert.equal(foreign(), 0);
    const evidence = process.env.RECUT_PHASE3_SAMPLE_DIR;
    if (evidence) {
      const directory = await realpath(evidence);
      assert.match(relative(await realpath(tmpdir()), directory), /^recut-phase3-evidence-[A-Za-z0-9]{6}$/);
      const sample = join(directory, 'control-video-phase3-synthetic.mp4');
      await copyFile(path, sample, constants.COPYFILE_EXCL);
      assert.equal(createHash('sha256').update(await readFile(sample)).digest('hex'), result.sha256);
      t.diagnostic('Phase 3 retained synthetic MP4 ' + sample);
    }
    t.diagnostic('Phase 3 real-media evidence ' + JSON.stringify({ scenes: count, inputBytes: encoded.reduce((n, b) => n + b.length, 0),
      output: result, targetMs: run.mediaPlan!.durationSeconds * 1000, profile: manifest.profile, frames: manifest.output.frames,
      requests: worker.calls.length, posts: count, external: foreign(), toolchain: manifest.toolchain, timings: timings.at(-1) }));
  });

  it('M17/M21/M24/M25/M28: storage failure retries locally, revocation fences finalization, and unrelated ambiguity survives', async t => {
    const fixture = await mediaFixture(t);
    let encoded: Buffer[] = [];
    const worker = await startComfyHttpFixture(index => encoded[index]);
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const local = await openLocalVideoStorage(fixture.root, 32 * 1024 * 1024);
    let write = 0;
    const storage = { ...local, blob: { ...local.blob, async put(...args: Parameters<typeof local.blob.put>) {
      if (++write === 1) throw new Error('storage failure with private diagnostic');
      const result = await local.blob.put(...args);
      assert.equal(await revoke(), true);
      return result;
    } } };
    const processor = createFfmpegVideoProcessor({ ...fixture, storage });
    const runtime = phase3(worker, processor);
    const candidate = await accepted(runtime);
    const revoke = () => runtime.store.revoke(owner, candidate.project, candidate.body.scriptId, candidate.body.scriptRevision);
    await runtime.execution.run(candidate.jobId);
    const payload = await privatePayload(candidate.jobId);
    const attemptId = payload.attemptState.id as string;
    const run = payload.remoteRuns[attemptId] as RemoteRun;
    encoded = await plannedClips(fixture, run);
    const unrelated = await accepted(runtime);
    worker.switches.fault = 'lost';
    assert.equal(await runtime.execution.run(unrelated.jobId), false);
    worker.switches.fault = 'none';
    worker.switches.status = 'succeeded';
    assert.equal(await runtime.execution.reconcile(candidate.jobId, attemptId), false);
    const retry = await privatePayload(candidate.jobId);
    assert.equal(retry.remoteRuns[attemptId].media.lastFailure, 'VIDEO_MEDIA_STORAGE');
    assert.equal((await runtime.store.status(owner, candidate.jobId)).reconciliation, 'NONE');
    assert.equal(await runtime.execution.reconcile(candidate.jobId, attemptId), false);
    const status = await runtime.store.status(owner, candidate.jobId);
    assert.equal(status.state, 'FAILED_FINAL');
    assert.equal(status.result, undefined);
    assert.equal(status.reconciliation, 'NONE');
    assert.equal((await runtime.store.status(owner, unrelated.jobId)).reconciliation, 'PENDING');
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, run.prompts.length + 1);
    assert.equal(foreign(), 0);
    for (const id of (await privatePayload(candidate.jobId)).remoteRuns[attemptId].media.candidates as string[]) {
      await assert.rejects(local.verify(mediaKey(id)), { code: 'ENOENT' });
      assert.equal((await database.pool.query('select id from assets where id=$1', [id])).rowCount, 0);
    }
  });

  it('T09/T10/T12/T18/T19: only a validated 400 is definitive; lost or malformed receipts retain the hold', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    for (const fault of ['reject', 'lost', 'malformed', 'http-500'] as const) {
      worker.switches.fault = fault;
      const before = worker.calls.filter(call => call === 'POST /prompt').length;
      const runtime = phase2(worker);
      const item = await accepted(runtime);
      assert.equal(await runtime.execution.run(item.jobId), false);
      const payload = await privatePayload(item.jobId);
      const attemptId = payload.attemptState.id;
      assert.equal(payload.remoteRuns[attemptId].prompts[0].state, fault === 'reject' ? 'rejected' : 'sending');
      assert.equal(payload.remoteRuns[attemptId].prompts[0].promptId, undefined);
      assert.equal((await runtime.store.status(owner, item.jobId)).reconciliation, fault === 'reject' ? 'NONE' : 'PENDING');
      if (fault !== 'reject') {
        await setRemoteTime(item.jobId, attemptId, ['deadline']);
        const restart = phase2(worker, {}, second.db);
        assert.equal(await restart.execution.reconcile(item.jobId, attemptId), false);
        assert.equal((await restart.store.status(owner, item.jobId)).reconciliation, 'REQUIRED');
        assert.equal(await restart.execution.run(item.jobId), false);
      }
      assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, before + 1);
    }
    assert.equal(foreign(), 0);
  });

  it('T11/T17: PostgreSQL failure between acceptance and prompt receipt persistence cannot authorize a second POST', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const runtime = phase2(worker);
    const { jobId } = await accepted(runtime);
    await database.pool.query(`
      create function reject_prompt_receipt_test() returns trigger language plpgsql as $$
      begin
        if new.id = '${jobId}' and jsonb_path_exists(new.payload, '$.remoteRuns.*.prompts[*].promptId') then
          raise exception 'Injected receipt persistence failure';
        end if;
        return new;
      end; $$;
      create trigger reject_prompt_receipt_test before update on jobs for each row execute function reject_prompt_receipt_test()
    `);
    try { await assert.rejects(runtime.execution.run(jobId), /Failed query/); }
    finally { await database.pool.query('drop trigger reject_prompt_receipt_test on jobs; drop function reject_prompt_receipt_test()'); }
    const payload = await privatePayload(jobId);
    const attemptId = payload.attemptState.id;
    assert.equal(worker.remoteJobs.size, 1);
    assert.equal(payload.remoteRuns[attemptId].prompts[0].state, 'sending');
    const restart = phase2(worker, {}, second.db);
    assert.equal(await restart.execution.reconcile(jobId, attemptId), false);
    assert.equal(await restart.execution.run(jobId), false);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, 1);
    assert.equal((await restart.store.status(owner, jobId)).reconciliation, 'PENDING');
    assert.equal(foreign(), 0);
  });

  it('T16/T19–T24: missing or foreign evidence, unsafe output, oversized and incomplete clips cannot publish', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const runtime = phase2(worker);
    const item = await accepted(runtime);
    assert.equal(await runtime.execution.run(item.jobId), false);
    const attemptId = (await privatePayload(item.jobId)).attemptState.id;
    const wrong = phase2(worker, { endpointId: 'other-worker' }, second.db);
    const calls = worker.calls.length;
    assert.equal(await wrong.execution.reconcile(item.jobId, attemptId), false);
    assert.equal(worker.calls.length, calls);
    worker.switches.status = 'running';
    assert.equal(await runtime.execution.reconcile(item.jobId, attemptId), false);
    assert.equal((await privatePayload(item.jobId)).remoteRuns[attemptId].prompts[0].observation, 'running');
    worker.switches.status = 'hidden';
    assert.equal(await runtime.execution.reconcile(item.jobId, attemptId), false);
    assert.equal((await runtime.store.status(owner, item.jobId)).reconciliation, 'PENDING');
    worker.switches.status = 'succeeded';
    for (const fault of ['wrong-history', 'traversal', 'large-view', 'truncated'] as const) {
      worker.switches.fault = fault;
      assert.equal(await runtime.execution.reconcile(item.jobId, attemptId), false);
      assert.equal((await runtime.store.status(owner, item.jobId)).result, undefined);
    }
    assert.equal(runtime.retrieved.length, 0);
    assert.equal(await runtime.store.revoke(owner, item.project, item.body.scriptId, item.body.scriptRevision), true);
    worker.switches.fault = 'none';
    assert.equal(await runtime.execution.reconcile(item.jobId, attemptId), false);
    const final = await runtime.store.status(owner, item.jobId);
    assert.equal(final.state, 'FAILED_FINAL');
    assert.equal(final.reconciliation, 'NONE');
    assert.equal(final.result, undefined);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, worker.remoteJobs.size);
    assert.equal(foreign(), 0);
  });

  it('T18/T19/T21: a known execution with missing evidence retains its hold until matching terminal failure', async t => {
    const worker = await startComfyHttpFixture();
    t.after(worker.close);
    const foreign = restrictFetch(t, worker);
    const runtime = phase2(worker);
    const { jobId } = await accepted(runtime);
    await runtime.execution.run(jobId);
    const attemptId = (await privatePayload(jobId)).attemptState.id;
    worker.switches.status = 'hidden';
    await setRemoteTime(jobId, attemptId, ['deadline']);
    assert.equal(await runtime.execution.reconcile(jobId, attemptId), false);
    assert.equal((await runtime.store.status(owner, jobId)).reconciliation, 'REQUIRED');
    const restart = phase2(worker, {}, second.db);
    worker.switches.status = 'failed';
    assert.equal(await restart.execution.reconcile(jobId, attemptId), false);
    assert.equal((await restart.store.status(owner, jobId)).reconciliation, 'NONE');
    assert.equal(restart.retrieved.length, 0);
    assert.equal(worker.calls.filter(call => call === 'GET /view').length, 0);
    assert.equal(worker.calls.filter(call => call === 'POST /prompt').length, worker.remoteJobs.size);
    assert.equal(foreign(), 0);
  });
});
