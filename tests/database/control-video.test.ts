import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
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

// Test Contract: 79f70863c812ee61328fabf84d9584a4b782e661, Video POST/GET and review-only Admin schemas.
// CV-01–08 cover the continuation brief's HTTP, transaction, authority, recovery and publication cases.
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

async function accepted() {
  const fixture = await readyProject();
  const key = randomUUID();
  const app = http(true);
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
  };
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
});
