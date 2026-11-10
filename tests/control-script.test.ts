import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../server/src/infrastructure/database/client';
import { migrateDatabase } from '../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { validateContract } from '../contracts/runtime';
import type { components } from '../contracts/generated/public';

// CS-MVP-M1 Test Contract v2 — five Script APIs and reused Job APIs through production composeApp,
// owned PostgreSQL and the default fake provider. G1 originals are preserved in Git at 6b9a9eb.
type Public = components['schemas'];
type Script = Public['ControlScript'];
const owners = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'] as const;
const tokens = ['cs-mvp-api-owner-a-token-0000001', 'cs-mvp-api-owner-b-token-0000002'] as const;
const auth = { authorization: 'Bearer ' + tokens[0] };
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let assembled: Awaited<ReturnType<typeof composeApp>>;
const environment: NodeJS.ProcessEnv = {
  AUTH_MODE: 'dev', RECUT_DEV_TOKEN: tokens[0], RECUT_AI_PROVIDER: 'fake', RECUT_MEDIA_STORAGE: 'memory', NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
};
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
// PostgreSQL JSONB does not keep key order on read, so the stored snapshot is re-presented with
// UTF-16 key order (the frozen MVP factory rule) before hashing. Arrays and values stay untouched.
const sortKeys = (value: unknown): unknown => Array.isArray(value) ? value.map(sortKeys)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sortKeys((value as Record<string, unknown>)[key])])) : value;
const snapshotDigest = (stored: unknown) => sha(JSON.stringify(sortKeys(stored)));

async function rows(projectId: string) {
  const result = await database.pool.query(
    'select jsonb_build_object('
    + "'project',(select to_jsonb(p) from projects p where p.id=$1),"
    + "'jobs',(select coalesce(jsonb_agg(to_jsonb(j) order by j.id),'[]'::jsonb) from jobs j where j.project_id=$1),"
    + "'runs',(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]'::jsonb) from ai_runs r where r.project_id=$1),"
    + "'profiles',(select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]'::jsonb) from product_profile_versions v join products p on p.id=v.product_id where p.project_id=$1),"
    + "'setups',(select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]'::jsonb) from creative_setup_versions v where v.project_id=$1),"
    + "'angles',(select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]'::jsonb) from creative_angles v where v.project_id=$1),"
    + "'scripts',(select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb) from scripts s where s.project_id=$1),"
    + "'scenes',(select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) from script_scenes c join scripts s on s.id=c.script_id where s.project_id=$1)"
    + ') as snapshot', [projectId]);
  return result.rows[0]!.snapshot as Record<string, unknown[]>;
}

const setupBody = (tone = 'Tự nhiên') => ({
  platform: 'TikTok' as const, objective: 'Chuyển đổi' as const, durationSeconds: 15, aspectRatio: '9:16' as const, language: 'vi',
  tone, cta: 'Tìm hiểu sản phẩm', claimSafetyConstraints: ['Không thêm tuyên bố lâm sàng hay cam kết hiệu quả'],
});

async function readyProject(owner: string = owners[0]) {
  const key = randomUUID();
  const p = await assembled.service.createProject(owner, key, { name: 'CS MVP ' + key });
  const product = await assembled.service.putProduct(owner, p.id, {
    name: 'Nuvia Cream', brand: 'Nuvia', category: 'Skincare', description: 'Hồ sơ do người dùng cung cấp',
    benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [],
  });
  await assembled.service.startGeneration(owner, product.id, key + '-profile', {});
  assert.equal(await assembled.service.processNext(), true, 'UNAVAILABLE_SETUP: existing Profile worker control');
  const draft = (await assembled.service.getState(owner, p.id)).profile;
  assert.ok(draft, 'UNAVAILABLE_SETUP: existing Profile output');
  const profile = await assembled.service.confirmProfile(owner, draft.id);
  const setups = assembled.creativeSetupService, angles = assembled.creativeAngleService;
  assert.ok(setups); assert.ok(angles);
  const setup = await setups.confirmSetup(owner, (await setups.saveSetup(owner, p.id, setupBody())).id);
  await angles.generate(owner, p.id, key + '-angles', {});
  assert.equal(await angles.processNext(), true, 'UNAVAILABLE_SETUP: existing Angle worker control');
  const candidates = (await angles.getState(owner, p.id)).candidates;
  assert.equal(candidates.length, 3);
  const angle = await angles.confirm(owner, candidates[1]!.id);
  assert.equal((await angles.getState(owner, p.id)).controlScriptReady, true);
  return { project: p, product, profile, setup, angle, candidates };
}
type Ready = Awaited<ReturnType<typeof readyProject>>;

function contextOf(ready: Ready, setup: { id: string; version: number } = ready.setup) {
  const context = { profileId: ready.profile.id, profileVersion: ready.profile.version,
    setupId: setup.id, setupVersion: setup.version, angleId: ready.angle.id,
    angleBatch: ready.angle.batch, angleGenerationId: ready.angle.generationId, contextDigest: '' };
  context.contextDigest = sha(JSON.stringify(['control-script-v1', ready.project.id, context.profileId, context.profileVersion,
    context.setupId, context.setupVersion, context.angleId, context.angleBatch, context.angleGenerationId]));
  return context;
}
function checkError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  assert.equal(response.statusCode, status, JSON.stringify(response.json()));
  const error = response.json() as Public['Error'];
  validateContract('Error', error);
  assert.equal(error.code, code);
  assert.ok(error.requestId);
  return error;
}
// The Script worker joins the existing composition worker list; absence is a missing seam, not RED.
function scriptWorker() {
  const worker = assembled.composition.workers.find(item => item.jobType === 'CONTROL_SCRIPT');
  if (!worker) throw new Error('UNAVAILABLE_RUNTIME_SEAM: composition worker CONTROL_SCRIPT');
  return worker;
}
const generateUrl = (ready: Ready) => '/api/v1/projects/' + ready.project.id + '/control-scripts/generate';
const stateUrl = (ready: Ready) => '/api/v1/projects/' + ready.project.id + '/control-script';

async function generate(ready: Ready, key: string = randomUUID()) {
  const response = await assembled.app.inject({ method: 'POST', url: generateUrl(ready), payload: {},
    headers: { ...auth, 'idempotency-key': key } });
  assert.equal(response.statusCode, 202, 'BEHAVIORAL_RED: Script generation acceptance: ' + response.body);
  validateContract('JobAccepted', response.json());
  return { key, jobId: String(response.json().jobId), response };
}
async function state(ready: Ready) {
  const response = await assembled.app.inject({ url: stateUrl(ready), headers: auth });
  assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: Script state route: ' + response.body);
  validateContract('ControlScriptState', response.json());
  return response.json<Public['ControlScriptState']>();
}
// Cases share one database and may leave QUEUED Jobs in other projects; the worker takes the oldest
// first, so a case waits for its own Job rather than assuming the next tick is its own.
async function drainUntilDone(jobId: string) {
  for (let tick = 0; tick < 50; tick++) {
    const row = await database.pool.query<{ status: string }>('select status from jobs where id=$1', [jobId]);
    if (!['QUEUED', 'RUNNING'].includes(row.rows[0]!.status)) return;
    assert.equal(await scriptWorker().processNext(), true, 'Script worker must make progress while Jobs are queued');
  }
  throw new Error('Script Job ' + jobId + ' did not finish within 50 worker ticks');
}
async function drainQueue() {
  for (let tick = 0; tick < 50; tick++) if (!await scriptWorker().processNext()) return;
  throw new Error('Script queue did not drain within 50 worker ticks');
}
async function generated(ready: Ready) {
  const accepted = await generate(ready);
  await drainUntilDone(accepted.jobId);
  const current = await state(ready);
  assert.ok(current.script, 'BEHAVIORAL_RED: generated draft is published');
  return { ...accepted, script: current.script };
}
// Edits start from the script's own valid content, so only the stated change is under test.
async function save(script: Script, body: Partial<Public['UpdateControlScriptRequest']> = {}) {
  return assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id, headers: auth,
    payload: { expectedRevision: script.revision, title: script.content.title, scenes: script.content.scenes, ...body } });
}
async function confirm(script: Script, expectedRevision = script.revision) {
  return assembled.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm',
    headers: auth, payload: { expectedRevision } });
}
async function approved(ready: Ready) {
  const { script, jobId } = await generated(ready);
  const response = await confirm(script);
  assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: confirm latest draft: ' + response.body);
  return { jobId, script: response.json<Script>() };
}
async function job(id: string) {
  const response = await assembled.app.inject({ url: '/api/v1/jobs/' + id, headers: auth });
  assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: reused Job read: ' + response.body);
  validateContract('Job', response.json());
  return response.json<Public['Job']>();
}
async function newSetupDraft(ready: Ready, tone = 'Changed tone ' + randomUUID()) {
  return assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, setupBody(tone));
}
const privateMarkers = ['inputSnapshot', 'input_snapshot', '_cs', 'idempotency', 'payload', 'owner_user_id', tokens[0]];

describe('CS-MVP-M1: production-shared Script HTTP with owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    try {
      process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
      const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_cs_api_test').withUsername('recut_test').withPassword('cs-owned-api-test').start();
      database = createDatabaseContext({ connectionString: container.getConnectionUri(),
        poolMax: 6, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
      await migrateDatabase(database);
      const foundation = new PostgresFoundationRepository(database.db);
      for (let i = 0; i < owners.length; i++) await foundation.createUser({ id: owners[i], email: 'cs-api-' + i + '@recut.test' });
      assembled = await composeApp({ database, env: environment,
        verifier: new DevIdentityVerifier(new Map(tokens.map((token, i) => [token, owners[i]!]))), logger: false });
    } catch (cause) { throw new Error('UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness', { cause }); }
  });
  after(async () => {
    try { await assembled?.app.close(); }
    finally { try { await database?.close(); } finally { await container?.stop(); } }
  });

  it('CONTROL: real ownership/auth/prerequisite endpoints and offline upstream workers are healthy', async () => {
    const ready = await readyProject();
    const owner = await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id, headers: auth });
    assert.equal(owner.statusCode, 200); validateContract('Project', owner.json());
    for (const token of [undefined, 'invalid']) {
      checkError(await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id,
        headers: token ? { authorization: 'Bearer ' + token } : {} }), 401, 'UNAUTHORIZED');
    }
    checkError(await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id,
      headers: { authorization: 'Bearer ' + tokens[1] } }), 404, 'NOT_FOUND');
  });

  // CS-MVP-006 — reads
  it('[CS-MVP-006] empty Script state is a read-only 200 with omitted objects', async () => {
    const ready = await readyProject(), before = await rows(ready.project.id);
    const current = await state(ready);
    assert.deepEqual(current, { projectId: ready.project.id, currentContext: contextOf(ready),
      contextCurrent: false, controlledVariantsReady: false });
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-006] current, stale and historical reads are read-only and leak no private data', async () => {
    const ready = await readyProject(), { script } = await approved(ready);
    const before = await rows(ready.project.id), current = await state(ready);
    assert.equal(current.contextCurrent, true); assert.equal(current.controlledVariantsReady, true);
    assert.equal(current.approvedScript?.id, script.id);
    const version = await assembled.app.inject({ url: '/api/v1/control-scripts/' + script.id, headers: auth });
    assert.equal(version.statusCode, 200); validateContract('ControlScript', version.json());
    for (const body of [JSON.stringify(current), version.body]) {
      for (const marker of privateMarkers) assert.equal(body.includes(marker), false, 'private leak: ' + marker);
    }
    assert.deepEqual(await rows(ready.project.id), before, 'Reads never write');
    const changed = await newSetupDraft(ready);
    const confirmed = await assembled.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + changed.id + '/confirm', headers: auth });
    assert.equal(confirmed.statusCode, 200, confirmed.body);
    const stale = await state(ready);
    assert.equal(stale.script?.id, script.id, 'History stays visible after upstream change');
    assert.equal(stale.contextCurrent, false); assert.equal(stale.controlledVariantsReady, false);
    assert.equal(Object.hasOwn(stale, 'approvedScript'), false);
    assert.equal((await assembled.app.inject({ url: '/api/v1/control-scripts/' + script.id, headers: auth })).statusCode, 200);
  });

  // CS-MVP-001 — ownership and authentication for five Script and three Job operations
  for (const operation of ['state', 'generate', 'version', 'save', 'confirm', 'jobRead', 'jobRetry', 'jobCancel'] as const) {
    it('[CS-MVP-001] owned positive control, then 401/404 without writes: ' + operation, async () => {
      const ready = await readyProject(), { script, jobId } = await generated(ready);
      const definition = {
        state: { method: 'GET', url: stateUrl(ready), status: 200 },
        generate: { method: 'POST', url: generateUrl(ready), status: 202, payload: {} },
        version: { method: 'GET', url: '/api/v1/control-scripts/' + script.id, status: 200 },
        save: { method: 'PUT', url: '/api/v1/control-scripts/' + script.id, status: 200,
          payload: { expectedRevision: script.revision, title: 'Edited MVP', scenes: script.content.scenes } },
        confirm: { method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm', status: 200,
          payload: { expectedRevision: script.revision } },
        jobRead: { method: 'GET', url: '/api/v1/jobs/' + jobId, status: 200 },
        jobRetry: { method: 'POST', url: '/api/v1/jobs/' + jobId + '/retry', status: 200 },
        jobCancel: { method: 'POST', url: '/api/v1/jobs/' + jobId + '/cancel', status: 409 },
      }[operation];
      const payload = 'payload' in definition ? definition.payload : undefined;
      const request = { method: definition.method as 'GET' | 'POST' | 'PUT', url: definition.url, payload };
      const headers = operation === 'generate' ? { 'idempotency-key': randomUUID() } : {};
      const before = await rows(ready.project.id);
      for (const token of [undefined, 'invalid']) {
        checkError(await assembled.app.inject({ ...request, headers: { ...headers,
          ...(token ? { authorization: 'Bearer ' + token } : {}) } }), 401, 'UNAUTHORIZED');
      }
      checkError(await assembled.app.inject({ ...request, headers: { ...headers, authorization: 'Bearer ' + tokens[1] } }), 404, 'NOT_FOUND');
      const unknown = request.url.replace(ready.project.id, randomUUID()).replace(script.id, randomUUID()).replace(jobId, randomUUID());
      checkError(await assembled.app.inject({ ...request, url: unknown, headers: { ...headers, ...auth } }), 404, 'NOT_FOUND');
      assert.deepEqual(await rows(ready.project.id), before, 'Rejected requests have no effects');
      const positive = await assembled.app.inject({ ...request, headers: { ...headers, ...auth } });
      assert.equal(positive.statusCode, definition.status, 'BEHAVIORAL_RED: owned ' + operation + ': ' + positive.body);
      if (operation === 'jobCancel') checkError(positive, 409, 'JOB_NOT_CANCELLABLE');
      if (operation === 'jobRetry') {
        validateContract('Job', positive.json());
        assert.equal(positive.json().state, 'SUCCEEDED'); assert.equal(positive.json().attempt, 1);
      }
    });
  }

  // CS-MVP-002 — prerequisites
  for (const [table, code] of [
    ['product_profile_versions', 'PROFILE_NOT_CONFIRMED'], ['creative_setup_versions', 'CREATIVE_SETUP_NOT_CONFIRMED'],
    ['creative_angles', 'CREATIVE_ANGLE_NOT_CONFIRMED'],
  ] as const) {
    it('[CS-MVP-002] approved prerequisite is required independently: ' + code, async () => {
      const ready = await readyProject();
      const target = table === 'product_profile_versions' ? ready.profile.id : table === 'creative_setup_versions' ? ready.setup.id : ready.angle.id;
      await database.pool.query('update ' + table + ' set status=$1 where id=$2', [table === 'creative_angles' ? 'candidate' : 'draft', target]);
      const before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'POST', url: generateUrl(ready),
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} }), 409, code);
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  it('[CS-MVP-002] a newer unapproved Profile draft does not replace the approved snapshot', async () => {
    const ready = await readyProject();
    await assembled.service.startGeneration(owners[0], ready.product.id, randomUUID(), {});
    assert.equal(await assembled.service.processNext(), true);
    assert.equal((await assembled.service.getState(owners[0], ready.project.id)).profile!.status, 'draft');
    const accepted = await generate(ready);
    const saved = await database.pool.query('select payload from jobs where id=$1', [accepted.jobId]);
    assert.equal(saved.rows[0].payload.input.profile.id, ready.profile.id);
  });

  // CS-MVP-003 — generation idempotency
  it('[CS-MVP-003] generation 202 accepts one immutable queued input and replays the same Job', async () => {
    const ready = await readyProject(), before = await rows(ready.project.id), key = randomUUID();
    const accepted = await generate(ready, key);
    assert.equal(accepted.response.headers.location, accepted.response.json().statusUrl);
    assert.equal(accepted.response.json().statusUrl, '/api/v1/jobs/' + accepted.jobId);
    assert.equal(accepted.response.json().simulated, true);
    const afterAccept = await rows(ready.project.id);
    assert.equal(afterAccept.jobs!.length, before.jobs!.length + 1); assert.equal(afterAccept.scripts!.length, 0);
    assert.equal(afterAccept.runs!.length, before.runs!.length, 'Acceptance never invokes AI');
    const saved = await database.pool.query('select * from jobs where id=$1', [accepted.jobId]);
    assert.equal(saved.rows[0].status, 'QUEUED'); assert.equal(saved.rows[0].attempt, 0);
    assert.equal(saved.rows[0].payload.input.taskId, accepted.jobId);
    const replay = await generate(ready, key);
    assert.deepEqual(replay.response.json(), accepted.response.json());
    assert.deepEqual(await rows(ready.project.id), afterAccept);
  });
  it('[CS-MVP-003] same key after completion returns the original Job without another provider call', async () => {
    const ready = await readyProject(), first = await generated(ready);
    const runs = (await rows(ready.project.id)).runs!.length;
    const replay = await generate(ready, first.key);
    assert.equal(replay.jobId, first.jobId);
    await drainQueue();
    assert.equal((await rows(ready.project.id)).runs!.length, runs, 'A replay queues nothing for this project');
    assert.equal((await job(first.jobId)).attempt, 1);
  });
  it('[CS-MVP-003] a different key while Script work is active is 409 without allocation', async () => {
    const ready = await readyProject();
    await generate(ready);
    const before = await rows(ready.project.id);
    checkError(await assembled.app.inject({ method: 'POST', url: generateUrl(ready), payload: {},
      headers: { ...auth, 'idempotency-key': randomUUID() } }), 409, 'SCRIPT_GENERATION_ACTIVE');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-003] the same key after an upstream context change is 409 IDEMPOTENCY_CONFLICT', async () => {
    const ready = await readyProject(), first = await generated(ready);
    const changed = await newSetupDraft(ready);
    assert.equal((await assembled.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + changed.id + '/confirm', headers: auth })).statusCode, 200);
    const before = await rows(ready.project.id);
    checkError(await assembled.app.inject({ method: 'POST', url: generateUrl(ready), payload: {},
      headers: { ...auth, 'idempotency-key': first.key } }), 409, 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  for (const invalidKey of [undefined, '', 'a'.repeat(129), 'has space', 'punctuation!', 'khóa']) {
    it('[CS-MVP-003] generation key is validated without effects: ' + String(invalidKey), async () => {
      const ready = await readyProject(), before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'POST', url: generateUrl(ready), payload: {},
        headers: { ...auth, ...(invalidKey === undefined ? {} : { 'idempotency-key': invalidKey }) } }), 400, 'IDEMPOTENCY_KEY_REQUIRED');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  for (const field of ['context', 'provenance', 'status', 'version', 'ownerId']) {
    it('[CS-MVP-003] closed generation envelope rejects client override: ' + field, async () => {
      const ready = await readyProject(), before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'POST', url: generateUrl(ready),
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: { [field]: 'untrusted' } }), 422, 'VALIDATION_ERROR');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }

  // CS-MVP-004 — fake execution publishes atomically
  it('[CS-MVP-004] empty scene text stays empty strings', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    const scenes = structuredClone(script.content.scenes); scenes[0]!.onScreenText = ''; scenes[0]!.voiceOver = '';
    const saved = (await save(script, { scenes })).json<Script>();
    assert.equal(saved.content.scenes[0]!.onScreenText, ''); assert.equal(saved.content.scenes[0]!.voiceOver, '');
  });
  it('[CS-MVP-004] fake execution publishes one draft, scenes, run and Job result with original provenance', async () => {
    const ready = await readyProject(), { jobId, script } = await generated(ready);
    validateContract('ControlScript', script);
    assert.equal(script.version, 1); assert.equal(script.revision, 1); assert.equal(script.status, 'draft');
    assert.equal(script.jobId, jobId); assert.equal(script.userEdited, false);
    assert.deepEqual(script.context, contextOf(ready));
    const finished = await job(jobId);
    assert.equal(finished.state, 'SUCCEEDED'); assert.equal(finished.attempt, 1);
    assert.deepEqual(finished.result, { kind: 'CONTROL_SCRIPT', id: script.id, version: 1 });
    const saved = await database.pool.query('select payload from jobs where id=$1', [jobId]);
    assert.equal(script.provenance.inputDigest, snapshotDigest(saved.rows[0].payload.input),
      'Provenance binds the exact accepted snapshot sent to the provider');
    assert.equal(script.provenance.simulated, true);
    const physical = await rows(ready.project.id);
    assert.equal(physical.scripts!.length, 1);
    assert.equal(physical.scenes!.length, script.content.scenes.length);
    assert.equal((physical.runs as { job_id: string; status: string }[]).filter(r => r.job_id === jobId && r.status === 'succeeded').length, 1);
    const current = await state(ready);
    assert.equal(current.contextCurrent, true);
    assert.equal(Object.hasOwn(current, 'approvedScript'), false, 'Generation never approves');
    assert.equal(current.controlledVariantsReady, false);
  });

  // CS-MVP-007/008 — save without saved-command replay
  it('[CS-MVP-007] decimal scene boundaries round-trip exactly through storage', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    const scenes = structuredClone(script.content.scenes);
    scenes[0]!.endSeconds = 1.001; scenes[1]!.startSeconds = 1.001;
    const saved = await save(script, { scenes });
    assert.equal(saved.statusCode, 200, saved.body);
    const read = (await assembled.app.inject({ url: '/api/v1/control-scripts/' + script.id, headers: auth })).json<Script>();
    assert.equal(read.content.scenes[0]!.endSeconds, 1.001); assert.equal(read.content.scenes[1]!.startSeconds, 1.001);
  });
  it('[CS-MVP-007] changed draft save increments revision only and replaces the exact scenes; no key needed', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    const scenes = structuredClone(script.content.scenes);
    scenes[0]!.onScreenText = 'Văn bản đã sửa';
    const response = await save(script, { title: 'Tiêu đề đã sửa', scenes });
    assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: draft save: ' + response.body);
    const saved = response.json<Script>();
    validateContract('ControlScript', saved);
    assert.equal(saved.id, script.id); assert.equal(saved.version, script.version);
    assert.equal(saved.revision, script.revision + 1); assert.equal(saved.userEdited, true);
    assert.equal(saved.content.title, 'Tiêu đề đã sửa'); assert.deepEqual(saved.content.scenes, scenes);
    assert.deepEqual(saved.provenance, script.provenance, 'Edits keep the generation provenance');
    assert.equal((await rows(ready.project.id)).scenes!.length, scenes.length);
  });
  it('[CS-MVP-007] stale revision and a lost-response duplicate are 409 SCRIPT_REVISION_CONFLICT without writes', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    const first = await save(script, { title: 'First edit' });
    assert.equal(first.statusCode, 200, first.body);
    const before = await rows(ready.project.id);
    checkError(await save(script, { title: 'First edit' }), 409, 'SCRIPT_REVISION_CONFLICT');
    checkError(await save({ ...script, revision: 99 }, { title: 'Other' }), 409, 'SCRIPT_REVISION_CONFLICT');
    assert.deepEqual(await rows(ready.project.id), before);
    const recovered = await state(ready);
    assert.equal(recovered.script?.revision, script.revision + 1, 'GET state recovers the actual result');
  });
  it('[CS-MVP-007] an ignored legacy Idempotency-Key header confers no replay', async () => {
    const ready = await readyProject(), { script } = await generated(ready), key = randomUUID();
    const request = { method: 'PUT' as const, url: '/api/v1/control-scripts/' + script.id,
      headers: { ...auth, 'idempotency-key': key }, payload: { expectedRevision: script.revision, title: 'Keyed', scenes: script.content.scenes } };
    assert.equal((await assembled.app.inject(request)).statusCode, 200);
    checkError(await assembled.app.inject(request), 409, 'SCRIPT_REVISION_CONFLICT');
  });
  it('[CS-MVP-007] domain-invalid edited content is 422 with no partial write', async () => {
    const ready = await readyProject(), { script } = await generated(ready), before = await rows(ready.project.id);
    const scenes = structuredClone(script.content.scenes);
    scenes[1]!.startSeconds = scenes[1]!.startSeconds + 0.5;
    checkError(await save(script, { scenes }), 422, 'VALIDATION_ERROR');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  for (const field of ['language', 'durationSeconds', 'cta', 'context', 'provenance', 'status', 'version', 'ownerId']) {
    it('[CS-MVP-007] closed save rejects server-owned override: ' + field, async () => {
      const ready = await readyProject(), { script } = await generated(ready), before = await rows(ready.project.id);
      checkError(await save(script, { [field]: 'untrusted' } as Partial<Public['UpdateControlScriptRequest']>), 422, 'VALIDATION_ERROR');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  it('[CS-MVP-008] unchanged eligible save is a no-op preserving every public field and row', async () => {
    const ready = await readyProject(), { script } = await generated(ready), before = await rows(ready.project.id);
    const response = await save(script, { title: script.content.title, scenes: script.content.scenes });
    assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: unchanged save: ' + response.body);
    assert.deepEqual(response.json(), script);
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-008] unchanged save of the current approval is a no-op, not a fork', async () => {
    const ready = await readyProject(), { script } = await approved(ready), before = await rows(ready.project.id);
    const response = await save(script, { title: script.content.title, scenes: script.content.scenes });
    assert.equal(response.statusCode, 200, response.body); assert.deepEqual(response.json(), script);
    assert.deepEqual(await rows(ready.project.id), before);
  });

  // CS-MVP-009 — fork of an approval
  it('[CS-MVP-009] a changed approval forks once; the approval stays immutable and current', async () => {
    const ready = await readyProject(), { script: baseline } = await approved(ready);
    const fork = await save(baseline, { title: 'Bản sửa từ bản duyệt' });
    assert.equal(fork.statusCode, 200, 'BEHAVIORAL_RED: fork approval: ' + fork.body);
    const draft = fork.json<Script>();
    assert.notEqual(draft.id, baseline.id); assert.equal(draft.version, baseline.version + 1);
    assert.equal(draft.revision, 1); assert.equal(draft.status, 'draft'); assert.equal(draft.parentScriptId, baseline.id);
    const current = await state(ready);
    assert.equal(current.script?.id, draft.id); assert.equal(current.approvedScript?.id, baseline.id);
    const old = await assembled.app.inject({ url: '/api/v1/control-scripts/' + baseline.id, headers: auth });
    assert.deepEqual(old.json(), baseline, 'Approved content/revision are immutable');
    const before = await rows(ready.project.id);
    checkError(await save(baseline, { title: 'Bản sửa từ bản duyệt' }), 409, 'SCRIPT_NOT_EDITABLE');
    assert.deepEqual(await rows(ready.project.id), before, 'A newer draft blocks another hidden fork');
  });

  // CS-MVP-010 — confirmation
  it('[CS-MVP-010] confirm makes exactly one current baseline; replay is unchanged; mismatches fail', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    checkError(await confirm(script, script.revision + 1), 409, 'SCRIPT_REVISION_CONFLICT');
    const response = await confirm(script);
    assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: confirm: ' + response.body);
    const baseline = response.json<Script>();
    assert.equal(baseline.status, 'approved'); assert.ok(baseline.confirmedAt);
    assert.equal(baseline.revision, script.revision);
    const current = await state(ready);
    assert.equal(current.approvedScript?.id, script.id); assert.equal(current.controlledVariantsReady, true);
    const before = await rows(ready.project.id), replay = await confirm(baseline);
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), baseline);
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-010] confirming a fork supersedes the prior approval; superseded history cannot change', async () => {
    const ready = await readyProject(), { script: first } = await approved(ready);
    const draft = (await save(first, { title: 'Bản thứ hai' })).json<Script>();
    const confirmed = await confirm(draft);
    assert.equal(confirmed.statusCode, 200, confirmed.body);
    const old = (await assembled.app.inject({ url: '/api/v1/control-scripts/' + first.id, headers: auth })).json<Script>();
    assert.equal(old.status, 'superseded'); assert.deepEqual(old.content, first.content);
    assert.equal((await state(ready)).approvedScript?.id, draft.id);
    const before = await rows(ready.project.id);
    checkError(await confirm(old), 409, 'SCRIPT_NOT_CONFIRMABLE');
    checkError(await save(old, { title: 'Sửa lịch sử' }), 409, 'SCRIPT_NOT_EDITABLE');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-010] stale context blocks confirmation before revision checks', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    const changed = await newSetupDraft(ready);
    assert.equal((await assembled.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + changed.id + '/confirm', headers: auth })).statusCode, 200);
    const before = await rows(ready.project.id);
    checkError(await confirm(script, script.revision + 5), 409, 'SCRIPT_CONTEXT_STALE');
    checkError(await save(script, { title: 'Stale edit' }), 409, 'SCRIPT_CONTEXT_STALE');
    assert.deepEqual(await rows(ready.project.id), before);
  });

  // CS-MVP-011/012 — reused Job retry and cancel
  it('[CS-MVP-011] retry of queued or succeeded Script work is an unchanged replay', async () => {
    const ready = await readyProject(), accepted = await generate(ready);
    const queued = await assembled.app.inject({ method: 'POST', url: '/api/v1/jobs/' + accepted.jobId + '/retry', headers: auth });
    assert.equal(queued.statusCode, 200, 'BEHAVIORAL_RED: Script Job retry: ' + queued.body);
    assert.equal(queued.json().state, 'QUEUED'); assert.equal(queued.json().attempt, 0);
    await drainUntilDone(accepted.jobId);
    const done = await assembled.app.inject({ method: 'POST', url: '/api/v1/jobs/' + accepted.jobId + '/retry', headers: auth });
    assert.equal(done.json().state, 'SUCCEEDED'); assert.equal(done.json().attempt, 1);
  });
  it('[CS-MVP-012] queued Script work cancels once, replays CANCELLED and is never claimed', async () => {
    const ready = await readyProject(), accepted = await generate(ready);
    const cancelUrl = '/api/v1/jobs/' + accepted.jobId + '/cancel';
    const cancelled = await assembled.app.inject({ method: 'POST', url: cancelUrl, headers: auth });
    assert.equal(cancelled.statusCode, 200, 'BEHAVIORAL_RED: Script Job cancel: ' + cancelled.body);
    assert.equal(cancelled.json().state, 'CANCELLED');
    const before = await rows(ready.project.id);
    const again = await assembled.app.inject({ method: 'POST', url: cancelUrl, headers: auth });
    assert.equal(again.statusCode, 200); assert.deepEqual(again.json(), cancelled.json());
    await drainQueue();
    assert.deepEqual(await rows(ready.project.id), before, 'Cancelled work allocates no run or Script');
    checkError(await assembled.app.inject({ method: 'POST', url: '/api/v1/jobs/' + accepted.jobId + '/retry', headers: auth }), 409, 'JOB_NOT_RETRYABLE');
  });

  // CS-MVP-013 — upstream gate while Script work is active; consent is unsupported
  it('[CS-MVP-013] changed Profile/Setup/Angle approval and new Angle generation are blocked while Script work is active', async () => {
    const ready = await readyProject();
    await assembled.service.startGeneration(owners[0], ready.product.id, randomUUID(), {});
    assert.equal(await assembled.service.processNext(), true);
    const profileDraft = (await assembled.service.getState(owners[0], ready.project.id)).profile!;
    const setupDraft = await newSetupDraft(ready);
    await generate(ready);
    const before = await rows(ready.project.id);
    for (const url of ['/api/v1/product-profiles/' + profileDraft.id + '/confirm', '/api/v1/creative-setups/' + setupDraft.id + '/confirm',
      '/api/v1/creative-angles/' + ready.candidates[0]!.id + '/confirm']) {
      checkError(await assembled.app.inject({ method: 'POST', url, headers: auth }), 409, 'SCRIPT_GENERATION_ACTIVE');
    }
    checkError(await assembled.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/creative-angles/generate',
      headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} }), 409, 'SCRIPT_GENERATION_ACTIVE');
    assert.deepEqual(await rows(ready.project.id), before, 'Blocked upstream mutations have no effects');
  });
  it('[CS-MVP-013] unchanged confirmations and draft edits still work during active Script work; the gate lifts afterwards', async () => {
    const ready = await readyProject();
    const accepted = await generate(ready);
    for (const [url, schema] of [
      ['/api/v1/product-profiles/' + ready.profile.id + '/confirm', 'ProductProfile'],
      ['/api/v1/creative-setups/' + ready.setup.id + '/confirm', 'CreativeSetup'],
      ['/api/v1/creative-angles/' + ready.angle.id + '/confirm', 'CreativeAngle'],
    ] as const) {
      const response = await assembled.app.inject({ method: 'POST', url, headers: auth });
      assert.equal(response.statusCode, 200, response.body); validateContract(schema, response.json());
    }
    const draft = await newSetupDraft(ready);
    assert.equal(draft.status, 'draft', 'Draft edits are not blocked');
    await drainUntilDone(accepted.jobId);
    const confirmed = await assembled.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + draft.id + '/confirm', headers: auth });
    assert.equal(confirmed.statusCode, 200, 'Gate lifts after the Script Job is terminal: ' + confirmed.body);
  });
  for (const target of ['profile', 'setup', 'angle'] as const) {
    for (const body of [{ unknown: true }, { controlScriptCancellationConsent: null },
      { controlScriptCancellationConsent: { jobId: randomUUID(), expectedAttempt: 0, expectedContextDigest: 'a'.repeat(64) } }]) {
      it('[CS-MVP-013] confirmation body other than {} is 422 and never cancels: ' + target + ' ' + JSON.stringify(body).slice(0, 40), async () => {
        const ready = await readyProject(), accepted = await generate(ready), before = await rows(ready.project.id);
        const url = target === 'profile' ? '/api/v1/product-profiles/' + ready.profile.id + '/confirm'
          : target === 'setup' ? '/api/v1/creative-setups/' + ready.setup.id + '/confirm'
            : '/api/v1/creative-angles/' + ready.angle.id + '/confirm';
        checkError(await assembled.app.inject({ method: 'POST', url, payload: body, headers: auth }), 422, 'VALIDATION_ERROR');
        assert.deepEqual(await rows(ready.project.id), before);
        assert.equal((await job(accepted.jobId)).state, 'QUEUED');
        const empty = await assembled.app.inject({ method: 'POST', url, payload: {}, headers: auth });
        assert.equal(empty.statusCode, 200, 'An empty object is the accepted body');
      });
    }
  }

  // CS-MVP-017 — HTTP body limits and transport envelopes
  for (const bytes of [65536, 65537]) {
    it('[CS-MVP-017] UTF-8 incoming save body boundary: ' + bytes + ' bytes', async () => {
      const ready = await readyProject(), { script } = await generated(ready), before = await rows(ready.project.id);
      const json = JSON.stringify({ expectedRevision: script.revision, title: 'Nội dung mới', scenes: script.content.scenes });
      const payload = json + ' '.repeat(bytes - Buffer.byteLength(json));
      assert.equal(Buffer.byteLength(payload), bytes);
      const response = await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload, headers: { ...auth, 'content-type': 'application/json' } });
      if (bytes === 65536) { assert.equal(response.statusCode, 200, response.body); validateContract('ControlScript', response.json()); }
      else { checkError(response, 413, 'BODY_TOO_LARGE'); assert.deepEqual(await rows(ready.project.id), before); }
    });
  }
  for (const [contentType, payload, status, code] of [
    ['application/json', '{broken', 400, 'INVALID_JSON'], ['text/plain', 'plain', 415, 'JSON_REQUIRED'],
  ] as const) {
    it('[CS-MVP-017] transport failure has the safe envelope: ' + code, async () => {
      const ready = await readyProject(), { script } = await generated(ready), before = await rows(ready.project.id);
      const error = checkError(await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload, headers: { ...auth, 'content-type': contentType } }), status, code);
      assert.deepEqual(error.details, {}); assert.deepEqual(await rows(ready.project.id), before);
    });
  }

  // CS-MVP-018 — production composition and documentation truth
  it('[CS-MVP-018] production composition uses the deterministic fake provider by default', async () => {
    const ready = await readyProject(), { script } = await generated(ready);
    assert.equal(script.provenance.simulated, true);
    assert.equal(script.provenance.provider, 'deterministic-local');
  });
  it('[CS-MVP-018] Swagger documents registered Script routes without a NOT IMPLEMENTED label', async () => {
    const docs = await composeApp({ database, env: { ...environment, SWAGGER_ENABLED: undefined },
      verifier: new DevIdentityVerifier(new Map(tokens.map((token, i) => [token, owners[i]!]))), logger: false });
    try {
      const response = await docs.app.inject({ url: '/docs/json' });
      assert.equal(response.statusCode, 200, response.body);
      const document = response.json() as { paths: Record<string, Record<string, { operationId?: string; summary?: string }>> };
      const script = Object.values(document.paths).flatMap(item => Object.values(item))
        .filter(op => ['getControlScriptState', 'generateControlScript', 'getControlScript', 'saveControlScript', 'confirmControlScript']
          .includes(String(op.operationId)));
      assert.equal(script.length, 5);
      for (const op of script) assert.doesNotMatch(String(op.summary ?? ''), /NOT IMPLEMENTED/, String(op.operationId));
    } finally { await docs.app.close(); }
  });
});
