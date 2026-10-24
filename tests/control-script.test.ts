import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../server/src/infrastructure/database/client';
import { migrateDatabase } from '../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { jobs, aiRuns, scripts, scriptScenes } from '../server/src/shared/database/schema';
import { validateContract } from '../contracts/runtime';
import type { components } from '../contracts/generated/public';

type Public = components['schemas'];
const fixture = JSON.parse(readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
  result: { content: Public['ControlScriptContent']; provenance: Public['Provenance'] };
  update: Public['UpdateControlScriptRequest'];
};
const owners = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'] as const;
const tokens = ['cs-g1-api-owner-a-token-00000001', 'cs-g1-api-owner-b-token-00000002'] as const;
const auth = { authorization: 'Bearer ' + tokens[0] };
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let assembled: Awaited<ReturnType<typeof composeApp>>;
const environment: NodeJS.ProcessEnv = {
  AUTH_MODE: 'dev', RECUT_DEV_TOKEN: tokens[0], RECUT_AI_PROVIDER: 'fake', NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
};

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

async function readyProject(owner: string = owners[0]) {
  const key = randomUUID();
  const p = await assembled.service.createProject(owner, key, { name: 'CS G1 ' + key });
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
  const setup = await setups.confirmSetup(owner, (await setups.saveSetup(owner, p.id, {
    platform: 'TikTok', objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16', language: 'vi',
    tone: 'Tự nhiên', cta: 'Tìm hiểu sản phẩm',
    claimSafetyConstraints: ['Không thêm tuyên bố lâm sàng hay cam kết hiệu quả'],
  })).id);
  await angles.generate(owner, p.id, key + '-angles', {});
  assert.equal(await angles.processNext(), true, 'UNAVAILABLE_SETUP: existing Angle worker control');
  const candidates = (await angles.getState(owner, p.id)).candidates;
  assert.equal(candidates.length, 3);
  const angle = await angles.confirm(owner, candidates[1]!.id);
  assert.equal((await angles.getState(owner, p.id)).controlScriptReady, true);
  for (const [url, schema] of [
    ['/api/v1/projects/' + p.id + '/product-profile', 'ProductProfileState'],
    ['/api/v1/projects/' + p.id + '/creative-setup', 'CreativeSetupState'],
    ['/api/v1/projects/' + p.id + '/creative-angles', 'CreativeAngleState'],
  ] as const) {
    const response = await assembled.app.inject({ url, headers: { authorization: 'Bearer ' + tokens[owners.indexOf(owner as typeof owners[number])] } });
    assert.equal(response.statusCode, 200, 'UNAVAILABLE_SETUP: real prerequisite HTTP control: ' + response.body);
    validateContract(schema, response.json());
  }
  return { project: p, product, profile, setup, angle };
}
type Ready = Awaited<ReturnType<typeof readyProject>>;

async function seededScript(ready: Ready, status: 'draft' | 'approved' = 'draft') {
  const jobId = randomUUID(), runId = randomUUID(), scriptId = randomUUID(), now = new Date();
  const context = {
    profileId: ready.profile.id, profileVersion: ready.profile.version,
    setupId: ready.setup.id, setupVersion: ready.setup.version,
    angleId: ready.angle.id, angleBatch: ready.angle.batch, angleGenerationId: ready.angle.generationId,
    contextDigest: '',
  };
  context.contextDigest = createHash('sha256').update(JSON.stringify([
    'control-script-v1', ready.project.id, context.profileId, context.profileVersion, context.setupId,
    context.setupVersion, context.angleId, context.angleBatch, context.angleGenerationId,
  ])).digest('hex');
  const rawInput = { schemaVersion: 'control-script-v1', taskId: jobId, projectId: ready.project.id,
    profile: ready.profile, setup: ready.setup, angle: ready.angle };
  // Source-prescribed fixture presentation only; digest tests use independent fixed vectors.
  const input = JSON.parse(JSON.stringify(rawInput, (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value));
  const content = structuredClone(fixture.result.content);
  const provenance = { ...fixture.result.provenance,
    inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex') };
  const dto: Public['ControlScript'] = {
    id: scriptId, projectId: ready.project.id, version: 1, revision: 1,
    status, context, content, jobId, provenance, userEdited: false,
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
    ...(status === 'approved' ? { confirmedAt: now.toISOString() } : {}),
  };
  validateContract('ControlScript', dto);
  await database.db.insert(jobs).values({
    id: jobId, projectId: ready.project.id, jobType: 'CONTROL_SCRIPT', status: 'SUCCEEDED',
    idempotencyKey: 'seed-' + jobId, payload: { input, _csExecutionHead: { v: 1, runId, attempt: 1,
      inputDigest: provenance.inputDigest } }, attempt: 1, maxAttempts: 3,
    result: { kind: 'CONTROL_SCRIPT', id: scriptId, version: 1 }, createdAt: now, updatedAt: now,
    startedAt: now, completedAt: now,
  });
  await database.db.insert(aiRuns).values({
    id: runId, projectId: ready.project.id, jobId, capability: 'control-script-generation',
    provider: provenance.provider, model: 'fixture', modelVersion: provenance.modelVersion,
    promptVersion: provenance.promptVersion, inputSnapshot: input,
    outputSnapshot: { schemaVersion: 'control-script-v1', taskId: jobId, content, provenance },
    config: { configurationVersion: provenance.configurationVersion, simulated: true,
      _csExecution: { v: 1, jobType: 'CONTROL_SCRIPT', attempt: 1, inputDigest: provenance.inputDigest,
        contextDigest: context.contextDigest, ownerInstanceId: 'g1-fixture', phase: 'closed', timeoutMs: 120000 } },
    status: 'succeeded', latencyMs: null, createdAt: now, completedAt: now,
  });
  await database.db.insert(scripts).values({
    id: scriptId, projectId: ready.project.id, angleId: ready.angle.id, versionNo: 1, role: 'control',
    status: status === 'approved' ? 'confirmed' : 'draft', language: content.language, aiRunId: runId,
    features: { schemaVersion: 'control-script-v1', revision: 1, userEdited: false,
      updatedAt: now.toISOString(), jobId, context, title: content.title,
      durationSeconds: content.durationSeconds, cta: content.cta },
    createdAt: now, ...(status === 'approved' ? { confirmedAt: now, confirmedBy: owners[0] } : {}),
  });
  await database.db.insert(scriptScenes).values(content.scenes.map(scene => ({
    id: randomUUID(), scriptId, sortOrder: scene.order, startMs: Math.round(scene.startSeconds * 1000),
    endMs: Math.round(scene.endSeconds * 1000), functionalRole: scene.functionalRole,
    voiceOver: scene.voiceOver, textOverlay: scene.onScreenText, visualDirection: scene.visualDirection,
    productState: scene.productDirection,
    metadata: { logicalId: scene.id, cameraDirection: scene.cameraDirection, isCTA: scene.isCTA, evidence: scene.evidence },
    createdAt: now,
  })));
  return dto;
}
function checkError(response: { statusCode: number; json(): unknown }, status: number, code: string) {
  assert.equal(response.statusCode, status);
  const error = response.json() as Public['Error'];
  validateContract('Error', error);
  assert.equal(error.code, code); assert.equal(error.retryable, false);
  assert.ok(error.requestId);
  return error;
}

describe('CS-BE-01 G1: production-shared HTTP with owned PostgreSQL', { concurrency: false }, () => {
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

  it('CONTROL: real ownership/auth/prerequisite endpoints and offline workers are healthy', async () => {
    const ready = await readyProject();
    const owner = await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id, headers: auth });
    assert.equal(owner.statusCode, 200); validateContract('Project', owner.json());
    for (const token of [undefined, 'invalid']) {
      const response = await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id,
        headers: token ? { authorization: 'Bearer ' + token } : {} });
      checkError(response, 401, 'UNAUTHORIZED');
    }
    checkError(await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id,
      headers: { authorization: 'Bearer ' + tokens[1] } }), 404, 'NOT_FOUND');
  });
  it('[CS-TC-020][CS-TC-029] empty Script state is a real read-only200 with omitted objects', async () => {
    const ready = await readyProject(), before = await rows(ready.project.id);
    const response = await assembled.app.inject({ url: '/api/v1/projects/' + ready.project.id + '/control-script', headers: auth });
    assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: valid owned current state route');
    validateContract('ControlScriptState', response.json());
    const context = { profileId: ready.profile.id, profileVersion: ready.profile.version,
      setupId: ready.setup.id, setupVersion: ready.setup.version, angleId: ready.angle.id,
      angleBatch: ready.angle.batch, angleGenerationId: ready.angle.generationId, contextDigest: '' };
    context.contextDigest = createHash('sha256').update(JSON.stringify(['control-script-v1', ready.project.id,
      context.profileId, context.profileVersion, context.setupId, context.setupVersion,
      context.angleId, context.angleBatch, context.angleGenerationId])).digest('hex');
    assert.deepEqual(response.json(), { projectId: ready.project.id,
      currentContext: context, contextCurrent: false, controlledVariantsReady: false });
    for (const field of ['script', 'approvedScript', 'job']) assert.equal(Object.hasOwn(response.json(), field), false);
    assert.deepEqual(await rows(ready.project.id), before);
  });

  for (const operation of ['state', 'generate', 'version', 'save', 'confirm', 'jobRead', 'jobRetry', 'jobCancel'] as const) {
    it('[CS-TC-001][CS-TC-002][CS-TC-025] registered owned control before auth/foreign/unknown: ' + operation, async () => {
      const ready = await readyProject(), script = await seededScript(ready);
      const definition = {
        jobRead: { method: 'GET', url: '/api/v1/jobs/' + script.jobId, status: 200 },
        jobRetry: { method: 'POST', url: '/api/v1/jobs/' + script.jobId + '/retry', status: 200 },
        jobCancel: { method: 'POST', url: '/api/v1/jobs/' + script.jobId + '/cancel', status: 409 },
        state: { method: 'GET', url: '/api/v1/projects/' + ready.project.id + '/control-script', status: 200 },
        generate: { method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate', status: 202, payload: {} },
        version: { method: 'GET', url: '/api/v1/control-scripts/' + script.id, status: 200 },
        save: { method: 'PUT', url: '/api/v1/control-scripts/' + script.id, status: 200, payload: { ...fixture.update, title: 'Edited G1' } },
        confirm: { method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm', status: 200, payload: { expectedRevision: 1 } },
      }[operation];
      const method = definition.method as 'GET' | 'POST' | 'PUT';
      const payload = 'payload' in definition ? definition.payload : undefined;
      const request = { method, url: definition.url, payload,
        headers: { ...auth, 'idempotency-key': randomUUID() } };
      const positive = await assembled.app.inject(request);
      assert.equal(positive.statusCode, definition.status, 'BEHAVIORAL_RED: authenticated owned route ' + operation);
      if (operation === 'jobRetry') {
        validateContract('Job', positive.json());
        assert.equal(positive.json().id, script.jobId); assert.equal(positive.json().state, 'SUCCEEDED');
        assert.equal(positive.json().attempt, 1, 'Terminal retry is an unchanged replay, never a new execution');
      }
      if (operation === 'jobCancel') checkError(positive, 409, 'JOB_NOT_CANCELLABLE');
      const before = await rows(ready.project.id);
      for (const token of [undefined, 'invalid']) {
        checkError(await assembled.app.inject({ ...request, headers: token
          ? { 'idempotency-key': randomUUID(), authorization: 'Bearer ' + token } : { 'idempotency-key': randomUUID() } }), 401, 'UNAUTHORIZED');
      }
      checkError(await assembled.app.inject({ ...request, headers: {
        authorization: 'Bearer ' + tokens[1], 'idempotency-key': randomUUID(),
      } }), 404, 'NOT_FOUND');
      const unknown = request.url.replace(ready.project.id, randomUUID()).replace(script.id, randomUUID()).replace(script.jobId, randomUUID());
      checkError(await assembled.app.inject({ ...request, url: unknown }), 404, 'NOT_FOUND');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  it('[CS-TC-004][CS-TC-005][CS-RP-008] generation202 accepts one immutable input and replays the same Job', async () => {
    const ready = await readyProject(), before = await rows(ready.project.id), key = randomUUID();
    const request = { method: 'POST' as const, url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
      headers: { ...auth, 'idempotency-key': key }, payload: {} };
    const accepted = await assembled.app.inject(request);
    assert.equal(accepted.statusCode, 202, 'BEHAVIORAL_RED: Script generation acceptance');
    validateContract('JobAccepted', accepted.json());
    assert.equal(accepted.headers.location, accepted.json().statusUrl);
    assert.equal(accepted.json().statusUrl, '/api/v1/jobs/' + accepted.json().jobId);
    const after = await rows(ready.project.id);
    assert.equal(after.jobs!.length, before.jobs!.length + 1); assert.equal(after.scripts!.length, 0);
    const saved = await database.pool.query('select * from jobs where id=$1', [accepted.json().jobId]);
    assert.equal(saved.rows[0].status, 'QUEUED'); assert.equal(saved.rows[0].attempt, 0);
    assert.equal(Object.hasOwn(saved.rows[0].payload.input, '_commandReplay'), false);
    const replay = await assembled.app.inject(request);
    assert.equal(replay.statusCode, 202); assert.deepEqual(replay.json(), accepted.json());
    assert.deepEqual(await rows(ready.project.id), after);
  });
  for (const invalidKey of [undefined, '', 'a'.repeat(129), 'has space', 'punctuation!', 'khóa']) {
    it('[CS-TC-008] generation key rejected without effects: ' + String(invalidKey), async () => {
      const ready = await readyProject(), before = await rows(ready.project.id);
      const response = await assembled.app.inject({ method: 'POST',
        url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate', payload: {},
        headers: { ...auth, ...(invalidKey === undefined ? {} : { 'idempotency-key': invalidKey }) } });
      checkError(response, 400, 'IDEMPOTENCY_KEY_REQUIRED');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  for (const field of ['context', 'provenance', 'status', 'version', 'ownerId', '_commandReplay']) {
    it('[CS-TC-024][CS-RP-012] closed generation envelope rejects client override: ' + field, async () => {
      const ready = await readyProject(), before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'POST',
        url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: { [field]: 'untrusted' } }), 422, 'VALIDATION_ERROR');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  it('[CS-TC-030] existing real Profile/Setup/Angle confirmations remain replay-safe', async () => {
    const ready = await readyProject(), before = await rows(ready.project.id);
    for (const [url, schema] of [
      ['/api/v1/product-profiles/' + ready.profile.id + '/confirm', 'ProductProfile'],
      ['/api/v1/creative-setups/' + ready.setup.id + '/confirm', 'CreativeSetup'],
      ['/api/v1/creative-angles/' + ready.angle.id + '/confirm', 'CreativeAngle'],
    ] as const) {
      const response = await assembled.app.inject({ method: 'POST', url, headers: auth });
      assert.equal(response.statusCode, 200, response.body); validateContract(schema, response.json());
    }
    assert.deepEqual(await rows(ready.project.id), before);
  });
  for (const target of ['profile', 'setup', 'angle'] as const) {
    for (const body of [
      { unknown: true }, { controlScriptCancellationConsent: null }, { controlScriptCancellationConsent: {} },
      { controlScriptCancellationConsent: { jobId: 'x', expectedAttempt: -1, expectedContextDigest: 'a'.repeat(64) } },
      { controlScriptCancellationConsent: { jobId: 'x', expectedAttempt: 1, expectedContextDigest: 'bad' } },
      { controlScriptCancellationConsent: { jobId: 'x', expectedAttempt: 1, expectedContextDigest: 'a'.repeat(64), extra: true } },
    ]) {
      it('[CS-CC-003][CS-RP-007] closed consent validation applies before no-op confirmation: ' + target + '/' + JSON.stringify(body), async () => {
        const ready = await readyProject(), before = await rows(ready.project.id);
        const url = target === 'profile' ? '/api/v1/product-profiles/' + ready.profile.id + '/confirm'
          : target === 'setup' ? '/api/v1/creative-setups/' + ready.setup.id + '/confirm'
            : '/api/v1/creative-angles/' + ready.angle.id + '/confirm';
        checkError(await assembled.app.inject({ method: 'POST', url, payload: body,
          headers: { ...auth, 'idempotency-key': randomUUID() } }), 422, 'VALIDATION_ERROR');
        assert.deepEqual(await rows(ready.project.id), before);
      });
    }
  }
  for (const field of ['language', 'durationSeconds', 'cta', 'context', 'provenance', 'status', 'version', 'ownerId', '_commandReplay']) {
    it('[CS-TC-024][CS-RP-012] closed save rejects server-owned override: ' + field, async () => {
      const ready = await readyProject(), script = await seededScript(ready), before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: { ...fixture.update, [field]: 'untrusted' } }),
      422, 'VALIDATION_ERROR');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  for (const invalidKey of [undefined, '', 'a'.repeat(129), 'has space', 'punctuation!', 'khóa']) {
    it('[CS-TC-008] save key rejected without writes: ' + String(invalidKey), async () => {
      const ready = await readyProject(), script = await seededScript(ready), before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload: fixture.update, headers: { ...auth, ...(invalidKey === undefined ? {} : { 'idempotency-key': invalidKey }) } }),
      400, 'IDEMPOTENCY_KEY_REQUIRED');
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  for (const key of ['k', 'a'.repeat(128)]) {
    it('[CS-TC-008] boundary valid key accepts save: length ' + key.length, async () => {
      const ready = await readyProject(), script = await seededScript(ready);
      const response = await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload: { ...fixture.update, title: 'Changed with valid key' }, headers: { ...auth, 'idempotency-key': key } });
      assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: valid key must not be rejected');
      validateContract('ControlScript', response.json());
    });
  }
  for (const bytes of [65536, 65537]) {
    it('[CS-TC-024] UTF-8 incoming save body boundary: ' + bytes + ' bytes', async () => {
      const ready = await readyProject(), script = await seededScript(ready), before = await rows(ready.project.id);
      const json = JSON.stringify({ ...fixture.update, title: 'Nội dung mới' });
      const payload = json + ' '.repeat(bytes - Buffer.byteLength(json));
      assert.equal(Buffer.byteLength(payload), bytes);
      const response = await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload, headers: { ...auth, 'idempotency-key': randomUUID(), 'content-type': 'application/json' } });
      if (bytes === 65536) { assert.equal(response.statusCode, 200); validateContract('ControlScript', response.json()); }
      else { checkError(response, 413, 'BODY_TOO_LARGE'); assert.deepEqual(await rows(ready.project.id), before); }
    });
  }
  for (const [contentType, payload, status, code] of [
    ['application/json', '{broken', 400, 'INVALID_JSON'], ['text/plain', 'plain', 415, 'JSON_REQUIRED'],
  ] as const) {
    it('[CS-TC-024] transport failure has the safe envelope: ' + code, async () => {
      const ready = await readyProject(), script = await seededScript(ready), before = await rows(ready.project.id);
      const response = await assembled.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
        payload, headers: { ...auth, 'idempotency-key': randomUUID(), 'content-type': contentType } });
      const error = checkError(response, status, code);
      assert.deepEqual(error.details, {}); assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  for (const [table, code] of [
    ['product_profile_versions', 'PROFILE_NOT_CONFIRMED'], ['creative_setup_versions', 'CREATIVE_SETUP_NOT_CONFIRMED'],
    ['creative_angles', 'CREATIVE_ANGLE_NOT_CONFIRMED'],
  ] as const) {
    it('[CS-TC-003] approved prerequisite is required independently: ' + code, async () => {
      const ready = await readyProject();
      const target = table === 'product_profile_versions' ? ready.profile.id : table === 'creative_setup_versions' ? ready.setup.id : ready.angle.id;
      await database.pool.query('update ' + table + ' set status=$1 where id=$2', [table === 'creative_angles' ? 'candidate' : 'draft', target]);
      const before = await rows(ready.project.id);
      checkError(await assembled.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} }), 409, code);
      assert.deepEqual(await rows(ready.project.id), before);
    });
  }
  it('[CS-TC-003] newer unapproved draft does not replace the latest approved Profile snapshot', async () => {
    const ready = await readyProject(), key = randomUUID();
    await assembled.service.startGeneration(owners[0], ready.product.id, key, {});
    assert.equal(await assembled.service.processNext(), true);
    assert.equal((await assembled.service.getState(owners[0], ready.project.id)).profile!.status, 'draft');
    const response = await assembled.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
      headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} });
    assert.equal(response.statusCode, 202);
    const job = await database.pool.query('select payload from jobs where id=$1', [response.json().jobId]);
    assert.equal(job.rows[0].payload.input.profile.id, ready.profile.id);
  });
});
