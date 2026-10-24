import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { jobs, aiRuns, scripts, scriptScenes } from '../../server/src/shared/database/schema';
import { validateContract } from '../../contracts/runtime';
import type { components } from '../../contracts/generated/public';

type Public = components['schemas'];
const fixture = JSON.parse(readFileSync(new URL('../../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8')) as {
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


import { controlScriptProvider } from '../../ai/providers/control-script';
import { ControlScriptError, type ControlScriptInput } from '../../ai/capabilities/control-script-generation';
import { setTimeout as delay } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { startBackend, type BootstrapDependencies } from '../../server/src/app/bootstrap/start-backend';
import { composeBackend } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';

interface ScriptModule {
  worker: { processNext(): Promise<boolean>; recoverInterruptedJobs(inventory: readonly unknown[]): Promise<number> };
  lifecycle: { afterListen(): Promise<void>; stop(): Promise<void> };
}
interface JobRow {
  id: string; project_id: string; status: string; attempt: number; max_attempts: number;
  payload: { input: ControlScriptInput; _csExecutionHead?: Record<string, unknown>; _commandReplay?: unknown };
  result: unknown; error_code: string | null; started_at: Date | null; completed_at: Date | null; updated_at: Date;
}
interface RunRow {
  id: string; job_id: string; status: string; config: Record<string, unknown>;
  input_snapshot: ControlScriptInput; output_snapshot: unknown; latency_ms: number | null;
  error_code: string | null; completed_at: Date | null; cost_metadata: unknown;
}
async function jobRow(id: string) {
  const row = await database.pool.query<JobRow>('select * from jobs where id=$1', [id]);
  assert.equal(row.rowCount, 1, 'UNAVAILABLE_SETUP: exact accepted Job exists');
  return row.rows[0]!;
}
async function runRows(jobId: string) {
  return (await database.pool.query<RunRow>('select * from ai_runs where job_id=$1 order by created_at,id', [jobId])).rows;
}
async function futureModule(relative: string, symbol: string): Promise<Record<string, unknown>> {
  const target = new URL('../../server/src/modules/control-script/' + relative, import.meta.url);
  if (!existsSync(target)) throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative + '#' + symbol);
  let value: Record<string, unknown>;
  try {
    value = await import(target.href);
  } catch (cause) { throw new Error('UNAVAILABLE_SETUP: importing ' + relative, { cause }); }
  if (typeof value[symbol] !== 'function') throw new Error('UNAVAILABLE_RUNTIME_SEAM: ' + relative + '#' + symbol);
  return value;
}
function moduleFrom(value: unknown): ScriptModule {
  if (!value || typeof value !== 'object' || !('worker' in value) || !('lifecycle' in value)) {
    throw new Error('UNAVAILABLE_RUNTIME_SEAM: production composition.controlScript');
  }
  const module = value as ScriptModule;
  if (typeof module.worker?.processNext !== 'function' || typeof module.worker.recoverInterruptedJobs !== 'function'
    || typeof module.lifecycle?.afterListen !== 'function' || typeof module.lifecycle.stop !== 'function') {
    throw new Error('UNAVAILABLE_RUNTIME_SEAM: incomplete production Script module');
  }
  return module;
}
async function controlled(t: TestContext, options: { immediate?: boolean; bootId?: string } = {}) {
  await futureModule('index.ts', 'createControlScriptModule');
  const base = controlScriptProvider({ provider: 'fake' });
  const calls: ControlScriptInput[] = [], timeouts: number[] = [], scheduled: { tick(): void; interval: number; stopped: boolean }[] = [];
  let release!: () => void, entered!: (input: ControlScriptInput) => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const called = new Promise<ControlScriptInput>(resolve => { entered = resolve; });
  let tick = 1000, rejection: Error | undefined, transform: ((raw: unknown) => unknown) | undefined;
  const pending: Promise<unknown>[] = [];
  const descriptor = { ...base.descriptor };
  const providerFactory = { descriptor, forRun(timeoutMs: number) {
    timeouts.push(timeoutMs);
    return { descriptor: { ...descriptor }, async generate(input: ControlScriptInput) {
      calls.push(structuredClone(input)); entered(input);
      if (!options.immediate) await gate;
      if (rejection) throw rejection;
      const value = await base.generate(input);
      return transform ? transform(value) : value;
    } };
  } };
  // Prospective DI is attempted only after its real factory exists; no unsupported-option cast.
  // An ignored option still fails the composition check and provider-call assertions, never GREEN.
  const compositionOptions = { database, env: environment, logger: false as const,
    verifier: new DevIdentityVerifier(new Map(tokens.map((token, i) => [token, owners[i]!]))),
    controlScript: { providerFactory, bootId: options.bootId ?? randomUUID(),
      clock: { monotonicMs: () => tick, utcNow: () => new Date() },
      scheduler: (callback: () => void, interval: number) => {
        const record = { tick: callback, interval, stopped: false }; scheduled.push(record);
        return () => { record.stopped = true; };
      },
    },
  };
  const real = await composeApp(compositionOptions);
  let module: ScriptModule;
  try { module = moduleFrom('controlScript' in real.composition ? real.composition.controlScript : undefined); }
  catch (error) { await real.app.close(); throw error; }
  t.after(async () => {
    release(); await Promise.allSettled(pending);
    try { await module.lifecycle.stop(); } finally { await real.app.close(); }
  });
  return {
    ...real, module, calls, timeouts, scheduled, descriptor, called,
    settle() { release(); }, reject(error: Error) { rejection = error; release(); },
    transform(fn: (raw: unknown) => unknown) { transform = fn; }, advance(ms: number) { tick += ms; },
    process() { const promise = module.worker.processNext(); pending.push(promise); return promise; },
  };
}
type Controlled = Awaited<ReturnType<typeof controlled>>;
async function generate(f: Controlled, ready: Ready, key = randomUUID()) {
  const response = await f.app.inject({ method: 'POST',
    url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate', payload: {},
    headers: { ...auth, 'idempotency-key': key } });
  assert.equal(response.statusCode, 202, 'BEHAVIORAL_RED: generation acceptance in actual composition: ' + response.body);
  validateContract('JobAccepted', response.json());
  const id = String(response.json().jobId);
  return { id, key, response, job: await jobRow(id) };
}
async function waitForCall(f: Controlled, work: Promise<unknown>) {
  return Promise.race([f.called, work.then(() => { throw new Error('Worker finished without the expected provider call'); }),
    delay(5000).then(() => { throw new Error('Expected actual provider invocation within 5s'); })]);
}
function acceptedContext(input: ControlScriptInput) {
  return createHash('sha256').update(JSON.stringify([
    input.schemaVersion, input.projectId, input.profile.id, input.profile.version,
    input.setup.id, input.setup.version, input.angle.id, input.angle.batch, input.angle.generationId,
  ])).digest('hex');
}
async function changeSetup(f: Controlled, ready: Ready, id: string, bodyOverride?: unknown, key = randomUUID()) {
  const draft = await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, {
    platform: 'TikTok', objective: 'Chuyển đổi', durationSeconds: 15, aspectRatio: '9:16', language: 'vi',
    tone: 'Changed tone', cta: 'Tìm hiểu sản phẩm', claimSafetyConstraints: ['Không thêm tuyên bố lâm sàng hay cam kết hiệu quả'],
  });
  const job = await jobRow(id);
  const payload = bodyOverride ?? { controlScriptCancellationConsent: {
    jobId: id, expectedAttempt: job.attempt, expectedContextDigest: acceptedContext(job.payload.input),
  } };
  return { draft, response: await f.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + draft.id + '/confirm',
    payload, headers: { ...auth, 'idempotency-key': key } }), key, payload };
}
async function successful(t: TestContext) {
  const f = await controlled(t, { immediate: true }), ready = await readyProject();
  const accepted = await generate(f, ready); await f.process();
  const done = await jobRow(accepted.id);
  assert.equal(done.status, 'SUCCEEDED');
  const result = done.result as { kind: string; id: string; version: number };
  assert.equal(result.kind, 'CONTROL_SCRIPT');
  const response = await f.app.inject({ url: '/api/v1/control-scripts/' + result.id, headers: auth });
  assert.equal(response.statusCode, 200); validateContract('ControlScript', response.json());
  return { f, ready, accepted, script: response.json<Public['ControlScript']>() };
}
async function save(f: Controlled, script: Public['ControlScript'], key: string, title: string) {
  return f.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
    headers: { ...auth, 'idempotency-key': key },
    payload: { expectedRevision: script.revision, title, scenes: script.content.scenes } });
}
async function readVersion(f: Controlled, id: string) {
  const response = await f.app.inject({ url: '/api/v1/control-scripts/' + id, headers: auth });
  assert.equal(response.statusCode, 200); validateContract('ControlScript', response.json());
  return response.json<Public['ControlScript']>();
}
async function recoveryInventory(bootId: string): Promise<readonly unknown[]> {
  const module = await futureModule('adapters/outbound/persistence/postgres-repository.ts', 'PostgresControlScriptRepository');
  const Constructor = module.PostgresControlScriptRepository as new (db: DatabaseContext['db']) => {
    captureRecoveryInventory(bootId: string): Promise<readonly unknown[]>;
  };
  return new Constructor(database.db).captureRecoveryInventory(bootId);
}
async function observedProjectLock<T>(projectId: string, operation: () => Promise<T>, expectedWaiters = 1): Promise<T> {
  const holder = await database.pool.connect();
  const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid;
  await holder.query('begin');
  await holder.query('select id from projects where id=$1 for update', [projectId]);
  const waiting = operation(); void waiting.catch(() => undefined);
  let observed = false;
  try {
    for (let i = 0; i < 80; i++) {
      const blockers = await database.pool.query<{ pid: number }>(
        "select pid from pg_stat_activity where $1=any(pg_blocking_pids(pid)) and wait_event_type='Lock'", [pid]);
      if ((blockers.rowCount ?? 0) >= expectedWaiters) { observed = true; break; } await delay(10);
    }
    assert.equal(observed, true, 'Actual contender must block on the fixture project lock before release');
  } finally { await holder.query('rollback'); holder.release(); }
  return waiting;
}
async function forceNewApprovedSetup(ready: Ready) {
  const draft = await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, {
    platform: 'TikTok', objective: 'Click', durationSeconds: 15, aspectRatio: '9:16', language: 'vi', tone: 'New persisted context',
  });
  const connection = await database.pool.connect();
  try {
    await connection.query('begin');
    await connection.query('select id from projects where id=$1 for update', [ready.project.id]);
    await connection.query("update creative_setup_versions set status='superseded' where id=$1", [ready.setup.id]);
    await connection.query("update creative_setup_versions set status='confirmed',extra_constraints=jsonb_set(coalesce(extra_constraints,'{}'::jsonb),'{confirmedAt}',to_jsonb($2::text)) where id=$1",
      [draft.id, new Date().toISOString()]);
    await connection.query('commit');
  } catch (error) { await connection.query('rollback'); throw error; }
  finally { connection.release(); }
}
async function scopedFault(t: TestContext, table: 'script_scenes' | 'jobs' | 'scripts', predicate: string) {
  const name = 'cs_g1_fault_' + randomUUID().replaceAll('-', '');
  await database.pool.query('create function ' + name + "() returns trigger language plpgsql as $$ begin if "
    + predicate + " then raise exception 'cs_g1_owned_fault'; end if; return new; end $$");
  await database.pool.query('create trigger ' + name + ' before insert or update on ' + table + ' for each row execute function ' + name + '()');
  const remove = async () => {
    await database.pool.query('drop trigger if exists ' + name + ' on ' + table);
    await database.pool.query('drop function if exists ' + name + '()');
  };
  t.after(remove);
  return remove;
}
function visitObjects(value: unknown, visitor: (object: Record<string, unknown>) => void) {
  if (!value || typeof value !== 'object') return;
  if (!Array.isArray(value)) visitor(value as Record<string, unknown>);
  for (const child of Object.values(value)) visitObjects(child, visitor);
}
async function expireReceipts(id: string) {
  const row = await jobRow(id), ledger = structuredClone(row.payload._commandReplay);
  assert.ok(ledger, 'Real save must have created a receipt before retention testing');
  let changed = 0;
  visitObjects(ledger, entry => {
    // Inspect real persisted retention fields, not a fabricated receipt implementation.
    for (const key of Object.keys(entry)) if (/^expiresAt(?:Utc)?$/.test(key) && typeof entry[key] === 'string') {
      assert.ok(Number.isFinite(Date.parse(String(entry[key]))));
      const anchorKey = ['firstRecordedAtUtc', 'recordedAtUtc', 'recordedAt'].find(name => typeof entry[name] === 'string');
      assert.ok(anchorKey, 'The real finite receipt requires its first successful recording anchor');
      assert.equal(Date.parse(String(entry[key])) - Date.parse(String(entry[anchorKey])), 168 * 3600000);
      const pastExpiry = Date.now() - 3600000;
      entry[key] = new Date(pastExpiry).toISOString();
      entry[anchorKey] = new Date(pastExpiry - 168 * 3600000).toISOString(); changed++;
    }
  });
  assert.ok(changed > 0, 'A committed receipt requires a recognized finite expiry field');
  await database.pool.query("update jobs set payload=jsonb_set(payload,'{_commandReplay}',$2::jsonb) where id=$1", [id, JSON.stringify(ledger)]);
  return ledger;
}
async function maintain(f: Controlled) {
  await f.module.lifecycle.afterListen();
  const hourly = f.scheduled.filter(item => item.interval === 3600000);
  assert.ok(hourly.length > 0, 'Startup must register bounded hourly maintenance');
  for (const item of hourly) item.tick();
  await f.module.lifecycle.stop(); // Must drain pending maintenance without closing the app-owned pool.
  await database.check();
}
async function ackLossDuringSuccess(jobId: string, action: () => Promise<unknown>) {
  const original = database.pool.connect;
  let injected = false, committed = false;
  const wrap = (client: object) => {
    let touched = false;
    return new Proxy(client, { get(target, property) {
      const value = Reflect.get(target, property);
      if (property !== 'query') return typeof value === 'function' ? value.bind(target) : value;
      return async (...args: unknown[]) => {
        const text = typeof args[0] === 'string' ? args[0] : String((args[0] as { text?: string })?.text ?? '');
        const result = await Reflect.apply(value, target, args);
        if (/update.*jobs/is.test(text) && JSON.stringify(args).includes(jobId) && JSON.stringify(args).includes('SUCCEEDED')) touched = true;
        if (/^\s*commit\s*;?\s*$/i.test(text) && touched && !injected) {
          committed = true; injected = true; throw new Error('cs_g1_owned_commit_ack_lost');
        }
        return result;
      };
    } });
  };
  Reflect.set(database.pool, 'connect', (...args: unknown[]) => {
    const callback = args[0];
    if (typeof callback === 'function') return Reflect.apply(original, database.pool, [
      (error: Error | null, client: object | undefined, release: unknown) =>
        Reflect.apply(callback, undefined, [error, client ? wrap(client) : client, release]),
    ]);
    return Promise.resolve(Reflect.apply(original, database.pool, [])).then(client => wrap(client));
  });
  try { await action(); } finally { Reflect.set(database.pool, 'connect', original); }
  assert.equal(committed, true, 'The real COMMIT must complete before its acknowledgment is lost');
  assert.equal(injected, true);
}

// Helpers are local to the two approved suites; no shared fixture or runtime source is changed.
describe('CS-BE-01 G1: actual persistence, lifecycle and race commitments', { concurrency: false }, () => {
  before(async () => {
    try {
      process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
      const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_cs_persistence_test').withUsername('recut_test').withPassword('cs-owned-api-test').start();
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
  beforeEach(async () => {
    assert.ok(container);
    assert.equal(new URL(container.getConnectionUri()).pathname, '/recut_cs_persistence_test');
    // Only the URI acquired from this suite-owned container is ever truncated.
    // Previous test cleanup drains actors before this next-case reset; users and migration ledger remain.
    await database.pool.query('truncate projects cascade');
  });
  it('CONTROL: PostgreSQL18/pgvector, six migrations, two owners and real upstream chain', async () => {
    assert.match((await database.pool.query('select version()')).rows[0].version, /PostgreSQL 18/);
    assert.equal((await database.pool.query("select count(*)::int n from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")).rows[0].n, 23);
    assert.equal((await database.pool.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n, 6);
    await readyProject(); await readyProject(owners[1]);
    assert.equal((await database.pool.query('select count(*)::int n from users where id=any($1::uuid[])', [owners])).rows[0].n, 2);
  });
  it('CONTROL: actual project-row blocking is observable before the coordinator releases it', async () => {
    const ready = await readyProject();
    const result = await observedProjectLock(ready.project.id,
      () => database.pool.query('select id from projects where id=$1 for update', [ready.project.id]));
    assert.ok(result);
  });
  it('CONTROL: persisted Script fixture matches frozen DTO and exact existing physical rows', async () => {
    const ready = await readyProject(), script = await seededScript(ready);
    validateContract('ControlScript', script);
    assert.equal((await jobRow(script.jobId)).status, 'SUCCEEDED');
    assert.equal((await runRows(script.jobId))[0]!.status, 'succeeded');
    assert.equal((await rows(ready.project.id)).scripts!.length, 1);
    const scenes = await database.pool.query('select * from script_scenes where script_id=$1 order by sort_order', [script.id]);
    assert.equal(scenes.rowCount, script.content.scenes.length);
    assert.deepEqual(scenes.rows.map(s => s.metadata.logicalId), script.content.scenes.map(s => s.id));
  });
  it('[CS-TC-003] missing Profile is rejected on a real owned project without allocations', async () => {
    const project = await assembled.service.createProject(owners[0], randomUUID(), { name: 'Missing Profile' });
    const before = await rows(project.id);
    checkError(await assembled.app.inject({ method: 'POST', url: '/api/v1/projects/' + project.id + '/control-scripts/generate',
      headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} }), 409, 'PROFILE_NOT_CONFIRMED');
    assert.deepEqual(await rows(project.id), before);
  });
  it('[CS-TC-009][CS-PF-001][CS-DS-001] one actual valid execution atomically publishes one draft/scenes/run/Job result', async t => {
    const { f, ready, accepted, script } = await successful(t), runs = await runRows(accepted.id);
    assert.equal(runs.length, 1); assert.equal(runs[0]!.status, 'succeeded');
    assert.equal(script.status, 'draft'); assert.equal(script.userEdited, false); assert.equal(script.revision, 1);
    assert.equal(script.jobId, accepted.id); assert.equal(Object.hasOwn(script, 'confirmedAt'), false);
    assert.equal((await rows(ready.project.id)).scripts!.length, 1);
    const scenes = await database.pool.query('select * from script_scenes where script_id=$1 order by sort_order', [script.id]);
    assert.equal(scenes.rowCount, script.content.scenes.length);
    for (let i = 0; i < scenes.rows.length; i++) {
      assert.equal(scenes.rows[i].metadata.logicalId, script.content.scenes[i]!.id);
      assert.equal(scenes.rows[i].start_ms, script.content.scenes[i]!.startSeconds * 1000);
      assert.equal(scenes.rows[i].end_ms, script.content.scenes[i]!.endSeconds * 1000);
    }
    assert.equal(f.calls.length, 1);
    assert.equal(await f.module.worker.processNext(), false);
    assert.equal((await runRows(accepted.id)).length, 1);
  });
  it('[CS-PM-003][CS-TC-031][CS-OWN-011] two real workers claim once; no transaction remains across provider await', async t => {
    const one = await controlled(t, { bootId: 'claim-one' }), two = await controlled(t, { bootId: 'claim-two' });
    const ready = await readyProject(), j = await generate(one, ready);
    let other: Promise<boolean> | undefined;
    const first = observedProjectLock(ready.project.id, () => {
      const a = one.process(); other = two.process(); return a;
    }, 2);
    void first.catch(() => undefined);
    await Promise.race([one.called, two.called, delay(5000).then(() => { throw new Error('No claimant invoked the real provider'); })]);
    assert.equal(one.calls.length + two.calls.length, 1);
    assert.ok(other);
    const losingWork = one.calls.length === 1 ? other : first;
    assert.equal(await losingWork, false, 'Finish the legitimate losing claim transaction before probing the winner lock');
    const running = await jobRow(j.id), runs = await runRows(j.id);
    assert.equal(running.attempt, 1); assert.equal(running.status, 'RUNNING'); assert.equal(runs.length, 1);
    assert.equal(running.payload._csExecutionHead!.runId, runs[0]!.id);
    const unlocked = await database.pool.query('select id from projects where id=$1 for update nowait', [ready.project.id]);
    assert.equal(unlocked.rowCount, 1, 'Worker must not hold its transaction while awaiting provider');
    one.settle(); two.settle();
    const outcomes = await Promise.all([first, other]);
    assert.deepEqual(outcomes.sort(), [false, true]);
    assert.equal((await jobRow(j.id)).status, 'SUCCEEDED'); assert.equal((await runRows(j.id)).length, 1);
    assert.equal((await rows(ready.project.id)).scripts!.length, 1);
  });
  it('[CS-TC-005][CS-RP-008] queued/running/completed generation replays retain exact input and never invoke AI again', async t => {
    const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
    for (const phase of ['queued', 'running', 'completed']) {
      let work: Promise<boolean> | undefined;
      if (phase === 'running') { work = f.process(); await waitForCall(f, work); }
      if (phase === 'completed') { f.settle(); }
      const before = await rows(ready.project.id), replay = await generate(f, ready, accepted.key);
      assert.equal(replay.id, accepted.id); assert.deepEqual(await rows(ready.project.id), before);
      assert.deepEqual((await jobRow(accepted.id)).payload.input, accepted.job.payload.input);
      if (work) { f.settle(); await work; }
    }
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.calls[0], (await jobRow(accepted.id)).payload.input);
  });
  for (const active of ['QUEUED', 'RUNNING']) {
    it('[CS-TC-007] a different key cannot create a competing Script Job during ' + active, async t => {
      const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
      const work = active === 'RUNNING' ? f.process() : undefined;
      if (work) await waitForCall(f, work);
      const before = await rows(ready.project.id);
      checkError(await f.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
        headers: { ...auth, 'idempotency-key': randomUUID() }, payload: {} }), 409, 'SCRIPT_GENERATION_ACTIVE');
      assert.deepEqual(await rows(ready.project.id), before);
      assert.equal((await jobRow(accepted.id)).status, active);
    });
  }
  it('[CS-TC-006] generation key cannot be reused after resolved upstream context changes', async t => {
    const { f, ready, accepted } = await successful(t);
    assert.equal((await changeSetup(f, ready, accepted.id)).response.statusCode, 200);
    const before = await rows(ready.project.id);
    checkError(await f.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
      headers: { ...auth, 'idempotency-key': accepted.key }, payload: {} }), 409, 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-CC-001][CS-RP-004][CS-JB-006] queued consent atomically approves Setup and cancels existing Job without a fake run/artifact', async t => {
    const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
    const changed = await changeSetup(f, ready, accepted.id);
    assert.equal(changed.response.statusCode, 200); validateContract('CreativeSetup', changed.response.json());
    const cancelled = await jobRow(accepted.id);
    assert.equal(cancelled.status, 'CANCELLED'); assert.equal(cancelled.error_code, null); assert.equal(cancelled.result, null);
    assert.equal((await runRows(accepted.id)).length, 0); assert.equal(f.calls.length, 0);
    assert.equal((await rows(ready.project.id)).scripts!.length, 0);
    assert.ok(cancelled.payload._commandReplay, 'Receipt must use J1, with no fabricated Script/Job');
    assert.equal(await f.module.worker.processNext(), false);
  });
  it('[CS-CC-003] editing a draft does not cancel; changed approval without consent rejects read-only', async t => {
    const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
    const draft = await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, {
      platform: 'TikTok', objective: 'Click', durationSeconds: 15, aspectRatio: '9:16', language: 'vi', tone: 'Draft only',
    });
    assert.equal((await jobRow(accepted.id)).status, 'QUEUED');
    const before = await rows(ready.project.id);
    checkError(await f.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + draft.id + '/confirm', headers: auth }),
      409, 'SCRIPT_CANCELLATION_CONSENT_REQUIRED');
    assert.deepEqual(await rows(ready.project.id), before);
    assert.equal((await assembled.creativeSetupService!.getSetup(owners[0], draft.id)).status, 'draft');
  });
  for (const valid of [true, false]) {
    it('[CS-CC-002][CS-CC-004][CS-DS-002][CS-PF-002][CS-PM-005][CS-PM-013][CS-AI-POL-02][CS-AI-POL-04] cancelled Job retains original observed run only: ' + valid, async t => {
      const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
      if (!valid) f.transform(value => ({ ...(value as Record<string, unknown>), taskId: randomUUID() }));
      const work = f.process(); await waitForCall(f, work);
      const changed = await changeSetup(f, ready, accepted.id);
      assert.equal(changed.response.statusCode, 200);
      const before = await jobRow(accepted.id), running = (await runRows(accepted.id))[0]!;
      assert.equal(before.status, 'CANCELLED'); assert.equal(running.status, 'running');
      f.settle(); await work;
      assert.deepEqual(await jobRow(accepted.id), before);
      const run = (await runRows(accepted.id))[0]!;
      assert.equal(run.id, running.id); assert.equal(run.status, valid ? 'succeeded' : 'failed');
      if (!valid) assert.equal(run.error_code, 'AI_IDENTITY_MISMATCH');
      assert.equal(run.output_snapshot, null); assert.equal((await rows(ready.project.id)).scripts!.length, 0);
      assert.equal(f.calls.length, 1);
    });
  }
  for (const phase of ['early-scene', 'final-job'] as const) {
    it('[CS-TC-023][CS-JB-004][CS-RP-009][CS-DBF-001][CS-AI-POL-06] real SQL fault rolls back publication; explicit retry is a new run: ' + phase, async t => {
      const f = await controlled(t, { immediate: true }), ready = await readyProject(), j = await generate(f, ready);
      const remove = phase === 'early-scene'
        ? await scopedFault(t, 'script_scenes', "new.sort_order=1 and exists(select 1 from scripts s where s.id=new.script_id and s.project_id='" + ready.project.id + "')")
        : await scopedFault(t, 'jobs', "new.id='" + j.id + "' and new.status='SUCCEEDED'");
      await f.process();
      const failed = await jobRow(j.id), r1 = (await runRows(j.id))[0]!;
      assert.equal(failed.status, 'FAILED_RETRYABLE'); assert.equal(failed.error_code, 'INTERNAL_ERROR');
      assert.equal(r1.status, 'failed'); assert.equal(r1.error_code, 'DB_PERSISTENCE_FAILED');
      const beforeRetry = await rows(ready.project.id);
      assert.equal(beforeRetry.scripts!.length, 0); assert.equal(beforeRetry.scenes!.length, 0);
      assert.equal(r1.output_snapshot, null); assert.equal(f.calls.length, 1);
      await remove();
      const retry = await f.app.inject({ method: 'POST', url: '/api/v1/jobs/' + j.id + '/retry', headers: auth });
      assert.equal(retry.statusCode, 200); assert.equal(retry.json().id, j.id); assert.equal(retry.json().attempt, 1);
      await f.process();
      const done = await jobRow(j.id), runs = await runRows(j.id);
      assert.equal(done.status, 'SUCCEEDED'); assert.equal(done.attempt, 2); assert.equal(runs.length, 2);
      assert.equal((done.result as { version: number }).version, 1);
      assert.deepEqual(runs.find(r => r.id === r1.id), r1);
    });
  }
  it('[CS-TC-023][CS-PF-008][CS-PF-011][CS-PM-008][CS-DBF-002][CS-OWN-007] a real successful COMMIT survives a deliberately lost acknowledgment', async t => {
    const f = await controlled(t, { immediate: true }), ready = await readyProject(), j = await generate(f, ready);
    await ackLossDuringSuccess(j.id, () => f.process());
    // Uses an independent pooled SQL connection after restoring the transport wrapper.
    const truth = await jobRow(j.id), before = await rows(ready.project.id);
    assert.equal(truth.status, 'SUCCEEDED'); assert.ok(truth.result);
    assert.equal((await runRows(j.id))[0]!.status, 'succeeded');
    assert.equal(before.scripts!.length, 1);
    assert.equal(await f.module.worker.processNext(), false);
    await f.module.worker.recoverInterruptedJobs(await recoveryInventory('reconnect-boot'));
    assert.deepEqual(await rows(ready.project.id), before); assert.equal(f.calls.length, 1);
  });
  it('[CS-JB-004][CS-RP-009][CS-TC-023] receipt-write fault rolls back Script/scenes and leaves the key fresh', async t => {
    const { f, ready, accepted, script } = await successful(t), key = randomUUID(), before = await rows(ready.project.id);
    const remove = await scopedFault(t, 'jobs', "new.id='" + accepted.id
      + "' and (new.payload->'_commandReplay') is distinct from (old.payload->'_commandReplay')");
    checkError(await save(f, script, key, 'Atomic receipt change'), 500, 'INTERNAL_ERROR');
    assert.deepEqual(await rows(ready.project.id), before);
    await remove();
    const retry = await save(f, script, key, 'Atomic receipt change');
    assert.equal(retry.statusCode, 200); assert.equal(retry.json().revision, script.revision + 1);
  });
  it('[CS-TC-017][CS-TC-023] failed confirmation preserves both the old approval and new draft exactly', async t => {
    const { f, ready, script } = await successful(t);
    const approved = await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm',
      headers: auth, payload: { expectedRevision: script.revision } }); assert.equal(approved.statusCode, 200);
    const fork = await save(f, approved.json(), randomUUID(), 'New confirmation draft'); assert.equal(fork.statusCode, 200);
    const before = await rows(ready.project.id);
    const remove = await scopedFault(t, 'scripts', "new.id='" + fork.json().id + "' and new.status='confirmed'");
    checkError(await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + fork.json().id + '/confirm',
      headers: auth, payload: { expectedRevision: 1 } }), 500, 'INTERNAL_ERROR');
    assert.deepEqual(await rows(ready.project.id), before);
    await remove();
  });
  it('[CS-CC-010][CS-PF-006][CS-RP-004] consent receipt failure rolls back upstream approval and Job cancellation together', async t => {
    const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
    const remove = await scopedFault(t, 'jobs', "new.id='" + j.id
      + "' and (new.payload->'_commandReplay') is distinct from (old.payload->'_commandReplay')");
    const jobBefore = await jobRow(j.id), changed = await changeSetup(f, ready, j.id);
    checkError(changed.response, 500, 'INTERNAL_ERROR');
    assert.deepEqual(await jobRow(j.id), jobBefore);
    assert.equal((await assembled.creativeSetupService!.getSetup(owners[0], changed.draft.id)).status, 'draft');
    assert.equal((await assembled.creativeSetupService!.getSetup(owners[0], ready.setup.id)).status, 'approved');
    assert.equal((await runRows(j.id)).length, 0); assert.equal(f.calls.length, 0);
    await remove();
  });
  it('[CS-EX-002][CS-EX-003][CS-EX-004][CS-EX-005][CS-EX-006][CS-EX-008][CS-RP-013][CS-JB-005] expiry rejects before compaction; atomic maintenance keeps a minimal identity and permits a new key', async t => {
    const { f, ready, accepted, script } = await successful(t), key = randomUUID();
    const stored = await save(f, script, key, 'Seven-day result'); assert.equal(stored.statusCode, 200);
    await expireReceipts(accepted.id);
    const before = await rows(ready.project.id);
    checkError(await save(f, script, key, 'Seven-day result'), 409, 'IDEMPOTENCY_KEY_EXPIRED');
    checkError(await save(f, script, key, 'Changed expired request'), 409, 'IDEMPOTENCY_KEY_EXPIRED');
    assert.deepEqual(await rows(ready.project.id), before, 'Expired GET/error path must not perform cleanup');
    await maintain(f);
    const compacted = await jobRow(accepted.id), markerText = JSON.stringify(compacted.payload._commandReplay);
    assert.ok(markerText.includes(key)); assert.equal(markerText.includes('Seven-day result'), false);
    visitObjects(compacted.payload._commandReplay, entry => {
      if (entry.key === key) {
        for (const field of ['request', 'outcome', 'scenes']) assert.equal(Object.hasOwn(entry, field), false);
      }
    });
    const afterCleanup = await rows(ready.project.id);
    assert.deepEqual(afterCleanup.scripts, before.scripts); assert.deepEqual(afterCleanup.scenes, before.scenes);
    assert.deepEqual(afterCleanup.runs, before.runs); assert.deepEqual(compacted.payload.input, accepted.job.payload.input);
    const reopened = await composeApp({ database, env: environment, logger: false,
      verifier: new DevIdentityVerifier(new Map([[tokens[0], owners[0]]])) }); t.after(() => reopened.app.close());
    const replay = await reopened.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
      headers: { ...auth, 'idempotency-key': key },
      payload: { expectedRevision: 1, title: 'Seven-day result', scenes: script.content.scenes } });
    checkError(replay, 409, 'IDEMPOTENCY_KEY_EXPIRED'); assert.deepEqual(await rows(ready.project.id), afterCleanup);
    const latest = stored.json<Public['ControlScript']>();
    const fresh = await save(f, latest, randomUUID(), 'Seven-day result');
    assert.equal(fresh.statusCode, 200); assert.deepEqual(fresh.json(), latest);
    assert.equal(f.calls.length, 1, 'A new save command is not a new AI request');
  });
  it('[CS-EX-008][CS-EX-001] transport replay never renews the first committed receipt expiry', async t => {
    const { f, ready, accepted, script } = await successful(t), key = randomUUID();
    const first = await save(f, script, key, 'Retention anchor'); assert.equal(first.statusCode, 200);
    const original = (await jobRow(accepted.id)).payload._commandReplay;
    const before = await rows(ready.project.id);
    const replay = await save(f, script, key, 'Retention anchor');
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), first.json());
    assert.deepEqual((await jobRow(accepted.id)).payload._commandReplay, original);
    assert.deepEqual(await rows(ready.project.id), before);
    let expiryCount = 0;
    visitObjects(original, entry => {
      const expiry = entry.expiresAtUtc ?? entry.expiresAt;
      const recorded = entry.firstRecordedAtUtc ?? entry.recordedAtUtc ?? entry.recordedAt;
      if (typeof expiry === 'string' && typeof recorded === 'string') {
        assert.equal(Date.parse(expiry) - Date.parse(recorded), 168 * 3600000); expiryCount++;
      }
    });
    assert.ok(expiryCount > 0, 'Real receipt must expose a finite independently inspectable168h interval');
  });
  it('[CS-OWN-006][CS-OWN-002][CS-OWN-008][CS-DBF-003] finite recovery closes cancelled J1/R1 while later active J2/R2 stays byte-for-byte unchanged', async t => {
    const old = await controlled(t, { bootId: 'boot-one' }), ready = await readyProject(), j1 = await generate(old, ready);
    const oldWork = old.process(); await waitForCall(old, oldWork);
    const changed = await changeSetup(old, ready, j1.id); assert.equal(changed.response.statusCode, 200);
    await assembled.creativeAngleService!.generate(owners[0], ready.project.id, randomUUID(), {});
    await assembled.creativeAngleService!.processNext();
    await assembled.creativeAngleService!.confirm(owners[0],
      (await assembled.creativeAngleService!.getState(owners[0], ready.project.id)).candidates[0]!.id);
    const next = await controlled(t, { bootId: 'boot-two' });
    await next.app.listen({ host: '127.0.0.1', port: 0 });
    const inventory = await recoveryInventory('boot-two'); // Frozen before J2 exists.
    const j2 = await generate(next, ready), nextWork = next.process(); await waitForCall(next, nextWork);
    const beforeJ1 = await jobRow(j1.id), beforeJ2 = await jobRow(j2.id), beforeR2 = await runRows(j2.id);
    assert.equal(await next.module.worker.recoverInterruptedJobs(inventory), 1);
    assert.equal((await runRows(j1.id))[0]!.status, 'failed');
    assert.deepEqual(await jobRow(j1.id), beforeJ1); assert.deepEqual(await jobRow(j2.id), beforeJ2);
    assert.deepEqual(await runRows(j2.id), beforeR2);
    old.settle(); await oldWork;
    assert.deepEqual(await jobRow(j2.id), beforeJ2); assert.deepEqual(await runRows(j2.id), beforeR2);
    next.settle(); await nextWork;
    assert.equal((await jobRow(j2.id)).status, 'SUCCEEDED');
    assert.equal((await jobRow(j1.id)).status, 'CANCELLED');
    assert.equal((await rows(ready.project.id)).scripts!.length, 1);
  });
  it('[CS-OWN-008][CS-DBF-003][CS-PF-003] changed candidate head is a stale no-op, not authority to close another execution', async t => {
    const old = await controlled(t, { bootId: 'old-head' }), ready = await readyProject(), j = await generate(old, ready);
    const work = old.process(); await waitForCall(old, work);
    const next = await controlled(t, { bootId: 'new-head' });
    await next.app.listen({ host: '127.0.0.1', port: 0 });
    const inventory = await recoveryInventory('new-head');
    await database.pool.query("update jobs set payload=jsonb_set(payload,'{_csExecutionHead,runId}',to_jsonb($2::text)) where id=$1",
      [j.id, randomUUID()]);
    const before = await rows(ready.project.id);
    assert.equal(await next.module.worker.recoverInterruptedJobs(inventory), 0);
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-PF-009][CS-PF-008][CS-PM-008] missing invoked marker cannot prove no send or authorize a duplicate call', async t => {
    const old = await controlled(t, { bootId: 'old-intent' }), ready = await readyProject(), j = await generate(old, ready);
    const work = old.process(); await waitForCall(old, work);
    const r1 = (await runRows(j.id))[0]!;
    await database.pool.query("update ai_runs set config=jsonb_set(config,'{_csExecution}',(config->'_csExecution')-'invokedAtUtc') where id=$1", [r1.id]);
    const next = await controlled(t, { bootId: 'new-intent' });
    await next.app.listen({ host: '127.0.0.1', port: 0 });
    await next.module.worker.recoverInterruptedJobs(await recoveryInventory('new-intent'));
    assert.equal((await runRows(j.id))[0]!.status, 'failed');
    assert.equal((await runRows(j.id))[0]!.error_code, 'WORKER_INTERRUPTED');
    assert.equal(next.calls.length, 0); old.settle(); await work; assert.equal(old.calls.length, 1);
    assert.equal((await rows(ready.project.id)).scripts!.length, 0);
  });
  it('[CS-DBF-004][CS-OWN-009] a Job with no committed run/head cannot acquire a synthetic failed run', async t => {
    const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
    await database.pool.query("update jobs set status='RUNNING',attempt=1,stage='GENERATING' where id=$1", [j.id]);
    const before = await rows(ready.project.id);
    await f.app.listen({ host: '127.0.0.1', port: 0 });
    await f.module.worker.recoverInterruptedJobs(await recoveryInventory('new-empty-run'));
    assert.deepEqual(await rows(ready.project.id), before); assert.equal((await runRows(j.id)).length, 0);
    assert.equal(f.calls.length, 0);
  });
  for (const config of [null, { v: 999 }]) {
    it('[CS-OWN-009] unsupported execution envelope does not trigger mass repair: ' + JSON.stringify(config), async t => {
      const old = await controlled(t, { bootId: 'old-codec' }), ready = await readyProject(), j = await generate(old, ready);
      const work = old.process(); await waitForCall(old, work);
      const r1 = (await runRows(j.id))[0]!;
      await database.pool.query("update ai_runs set config=jsonb_set(config,'{_csExecution}',$2::jsonb) where id=$1", [r1.id, JSON.stringify(config)]);
      const before = await rows(ready.project.id), next = await controlled(t, { bootId: 'new-codec' });
      await next.app.listen({ host: '127.0.0.1', port: 0 });
      await next.module.worker.recoverInterruptedJobs(await recoveryInventory('new-codec'));
      assert.deepEqual(await rows(ready.project.id), before); assert.equal(next.calls.length, 0);
    });
  }
  it('[CS-CC-008][CS-DS-005][CS-PM-015][CS-EX-007][CS-OWN-010][CS-AI-POL-08] expired late metadata is removed independently of command identity and immutable closure', async t => {
    const old = await controlled(t, { bootId: 'old-retention' }), ready = await readyProject(), j = await generate(old, ready);
    const work = old.process(); await waitForCall(old, work);
    assert.equal((await changeSetup(old, ready, j.id)).response.statusCode, 200);
    const next = await controlled(t, { bootId: 'new-retention' });
    await next.app.listen({ host: '127.0.0.1', port: 0 });
    const inventory = await recoveryInventory('new-retention');
    await next.module.worker.recoverInterruptedJobs(inventory);
    old.settle(); await work;
    const original = (await runRows(j.id))[0]!, anchor = structuredClone(original.config._csLateEvidence);
    assert.ok(anchor);
    await next.module.worker.recoverInterruptedJobs(inventory);
    assert.deepEqual((await runRows(j.id))[0]!.config._csLateEvidence, anchor, 'Repeated handling cannot renew expiry');
    const expiredAt = Date.now() - 3600000;
    await database.pool.query("update ai_runs set config=jsonb_set(jsonb_set(config,'{_csLateEvidence,expiresAtUtc}',to_jsonb($2::text)),'{_csLateEvidence,firstRecordedAtUtc}',to_jsonb($3::text)) where id=$1",
      [original.id, new Date(expiredAt).toISOString(), new Date(expiredAt - 168 * 3600000).toISOString()]);
    const before = (await runRows(j.id))[0]!, j0 = await jobRow(j.id);
    await maintain(next);
    const after = (await runRows(j.id))[0]!;
    assert.equal(Object.hasOwn(after.config, '_csLateEvidence'), false);
    assert.deepEqual({ ...after, config: before.config }, before);
    assert.deepEqual({ ...after.config, _csLateEvidence: undefined }, { ...before.config, _csLateEvidence: undefined });
    assert.deepEqual(await jobRow(j.id), j0); assert.ok(j0.payload._commandReplay);
    assert.equal(after.output_snapshot, null); assert.equal((await rows(ready.project.id)).scripts!.length, 0);
  });
  it('[CS-PM-016][CS-OWN-011][CS-AI-POL-08] lifecycle stops scheduling and drains in-flight work before app-owned pool close', async t => {
    const f = await controlled(t), ready = await readyProject();
    await f.app.listen({ host: '127.0.0.1', port: 0 });
    await f.module.lifecycle.afterListen();
    assert.ok(f.scheduled.some(item => item.interval === 250));
    assert.ok(f.scheduled.some(item => item.interval === 3600000));
    const j = await generate(f, ready), work = f.process(); await waitForCall(f, work);
    let drained = false; const stopping = f.module.lifecycle.stop().then(() => { drained = true; });
    await delay(20); assert.equal(drained, false, 'Shutdown cannot abandon an owned live actor');
    f.settle(); await work; await stopping;
    assert.equal(drained, true); assert.ok(f.scheduled.every(item => item.stopped));
    await f.app.close(); await database.check();
    assert.equal((await jobRow(j.id)).status, 'SUCCEEDED');
  });
  it('[CS-OWN-001][CS-OWN-011] failed HTTP bind never grants Script recovery authority and closes exactly its own pool', async () => {
    await futureModule('index.ts', 'createControlScriptModule');
    let owned: DatabaseContext | undefined, poolCreates = 0, poolCloses = 0, recoverCalls = 0, afterListenCalls = 0;
    const dependencies: BootstrapDependencies = {
      createDatabase: () => {
        poolCreates++;
        owned = createDatabaseContext({ connectionString: container!.getConnectionUri(),
          poolMax: 4, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
        const context = owned;
        return { db: context.db, check: () => context.check(), close: async () => { poolCloses++; await context.close(); } };
      },
      createFoundation: db => new PostgresFoundationRepository(db),
      compose: (db, foundation, env) => {
        const composition = composeBackend(db, foundation, env);
        const module = moduleFrom('controlScript' in composition ? composition.controlScript : undefined);
        const recover = module.worker.recoverInterruptedJobs.bind(module.worker);
        module.worker.recoverInterruptedJobs = async inventory => { recoverCalls++; return recover(inventory); };
        const afterListen = module.lifecycle.afterListen.bind(module.lifecycle);
        module.lifecycle.afterListen = async () => { afterListenCalls++; return afterListen(); };
        return composition;
      },
      createServer: (services, config) => {
        const app = buildFastifyApp(services, config, false);
        return { listen: async () => { throw new Error('cs_g1_owned_bind_failure'); },
          close: () => app.close(), log: app.log };
      },
      schedule: () => () => undefined, signals: { on() {}, off() {} },
    };
    try {
      await assert.rejects(startBackend({ env: environment, dependencies }), /cs_g1_owned_bind_failure/);
      assert.equal(recoverCalls, 0); assert.equal(afterListenCalls, 0);
      assert.equal(poolCreates, 1); assert.equal(poolCloses, 1);
      await database.check();
    } finally { if (owned && poolCloses === 0) await owned.close(); }
  });
  it('[CS-CC-009][CS-PF-006][CS-PM-005] publication-first preserves successful Job/artifact and makes old Script stale after new approval', async t => {
    const { f, ready, accepted, script } = await successful(t), before = await jobRow(accepted.id);
    assert.equal((await changeSetup(f, ready, accepted.id)).response.statusCode, 200);
    const after = await jobRow(accepted.id);
    assert.deepEqual({ ...after, payload: before.payload }, before);
    assert.equal(after.status, 'SUCCEEDED'); assert.deepEqual(after.result, before.result);
    assert.deepEqual(await readVersion(f, script.id), script);
    const state = await f.app.inject({ url: '/api/v1/projects/' + ready.project.id + '/control-script', headers: auth });
    assert.equal(state.statusCode, 200); assert.equal(state.json().controlledVariantsReady, false);
    assert.equal(state.json().contextCurrent, false);
    assert.equal(Object.hasOwn(state.json(), 'approvedScript'), false);
  });
  it('[CS-TC-016][CS-RP-001][CS-JB-001][CS-EX-001] saved outcome survives later edits and fresh production composition', async t => {
    const { f, ready, accepted, script } = await successful(t), key = randomUUID();
    const first = await save(f, script, key, 'Revision two'); assert.equal(first.statusCode, 200);
    const second = await save(f, first.json(), randomUUID(), 'Revision three'); assert.equal(second.statusCode, 200);
    const before = await rows(ready.project.id);
    const restarted = await composeApp({ database, env: environment, logger: false,
      verifier: new DevIdentityVerifier(new Map([[tokens[0], owners[0]]])) });
    t.after(() => restarted.app.close());
    const replay = await restarted.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
      headers: { ...auth, 'idempotency-key': key },
      payload: { expectedRevision: script.revision, title: 'Revision two', scenes: script.content.scenes } });
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), first.json());
    assert.deepEqual(await readVersion(f, script.id), second.json());
    assert.deepEqual(await rows(ready.project.id), before);
    const original = await jobRow(accepted.id);
    assert.ok(original.payload._commandReplay); assert.equal(f.calls.length, 1);
  });
  it('[CS-RP-002][CS-JB-002][CS-PF-012][CS-RP-013][CS-JB-005] fork/reconfirm/later Job never relocates the original carrier or erases saved outcomes', async t => {
    const { f, ready, accepted, script } = await successful(t);
    const approve = await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm',
      headers: auth, payload: { expectedRevision: script.revision } });
    assert.equal(approve.statusCode, 200); const original = approve.json<Public['ControlScript']>();
    const key = randomUUID(), forkResponse = await save(f, original, key, 'Fork content');
    assert.equal(forkResponse.statusCode, 200); const fork = forkResponse.json<Public['ControlScript']>();
    assert.notEqual(fork.id, original.id); assert.equal(fork.parentScriptId, original.id);
    assert.equal(fork.version, original.version + 1); assert.equal(fork.revision, 1);
    assert.deepEqual(await readVersion(f, original.id), original);
    const confirmed = await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + fork.id + '/confirm',
      headers: auth, payload: { expectedRevision: fork.revision } });
    assert.equal(confirmed.statusCode, 200);
    await generate(f, ready);
    const before = await rows(ready.project.id);
    const replay = await save(f, original, key, 'Fork content');
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), fork);
    assert.deepEqual(await rows(ready.project.id), before);
    const carrier = await jobRow(accepted.id);
    assert.equal((carrier.result as { id: string }).id, original.id);
    assert.ok(carrier.payload._commandReplay);
    const versions = await database.pool.query('select features from scripts where project_id=$1', [ready.project.id]);
    for (const row of versions.rows) assert.equal(Object.hasOwn(row.features, '_commandReplay'), false);
  });
  it('[CS-RP-003][CS-RP-011][CS-JB-006] unchanged save writes receipt only and preserves every public Job/Script/scene field', async t => {
    const { f, ready, accepted, script } = await successful(t), before = await rows(ready.project.id), j0 = await jobRow(accepted.id);
    const response = await save(f, script, randomUUID(), script.content.title);
    assert.equal(response.statusCode, 200); assert.deepEqual(response.json(), script);
    const after = await rows(ready.project.id), j1 = await jobRow(accepted.id);
    assert.deepEqual(after.scripts, before.scripts); assert.deepEqual(after.scenes, before.scenes);
    assert.deepEqual(after.runs, before.runs); assert.deepEqual(after.project, before.project);
    assert.deepEqual({ ...j1, payload: j0.payload }, j0);
    assert.deepEqual({ ...j1.payload, _commandReplay: undefined }, { ...j0.payload, _commandReplay: undefined });
    assert.ok(j1.payload._commandReplay);
  });
  it('[CS-TC-014][CS-TC-031][CS-JB-003][CS-RP-006] actual same-key serialization produces one revision and one replay', async t => {
    const { f, ready, script } = await successful(t), key = randomUUID();
    let second: ReturnType<typeof save> | undefined;
    const a = await observedProjectLock(ready.project.id, () => {
      const first = save(f, script, key, 'Concurrent same key');
      second = save(f, script, key, 'Concurrent same key'); return first;
    }, 2);
    assert.ok(second); const b = await second;
    assert.equal(a.statusCode, 200); assert.equal(b.statusCode, 200);
    const current = await readVersion(f, script.id);
    assert.equal(current.revision, script.revision + 1);
    assert.deepEqual(b.json(), current);
    const conflict = await save(f, script, key, 'Changed body same key');
    checkError(conflict, 409, 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await readVersion(f, script.id), current);
  });
  it('[CS-TC-014][CS-TC-031] different-key concurrent edits have one winner and one revision conflict', async t => {
    const { f, ready, script } = await successful(t);
    let second: ReturnType<typeof save> | undefined;
    const first = await observedProjectLock(ready.project.id, () => {
      const one = save(f, script, randomUUID(), 'First contender');
      second = save(f, script, randomUUID(), 'Second contender'); return one;
    }, 2);
    assert.ok(second); const two = await second;
    assert.deepEqual([first.statusCode, two.statusCode].sort(), [200, 409]);
    assert.equal((await readVersion(f, script.id)).revision, script.revision + 1);
    assert.equal((await database.pool.query('select count(*)::int n from scripts where project_id=$1', [ready.project.id])).rows[0].n, 1);
  });
  it('[CS-RP-012] request object order is ignored; scene order, exact text and original target remain identity', async t => {
    const { f, ready, script } = await successful(t), key = randomUUID();
    const response = await save(f, script, key, 'Exact text'); assert.equal(response.statusCode, 200);
    const before = await rows(ready.project.id);
    const replay = await f.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
      headers: { ...auth, 'idempotency-key': key },
      payload: { scenes: script.content.scenes, title: 'Exact text', expectedRevision: script.revision } });
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), response.json());
    assert.deepEqual(await rows(ready.project.id), before);
    checkError(await save(f, script, key, 'Exact text '), 409, 'IDEMPOTENCY_CONFLICT');
    const changed = await f.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id,
      headers: { ...auth, 'idempotency-key': key }, payload: {
        expectedRevision: script.revision, title: 'Exact text', scenes: [...script.content.scenes].reverse(),
      } });
    checkError(changed, 409, 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  for (const malformed of [null, { v: 999 }, 'invalid']) {
    it('[CS-RP-010][CS-EX-007] malformed private replay data fails closed without rewrite: ' + JSON.stringify(malformed), async t => {
      const { f, ready, accepted, script } = await successful(t);
      await database.pool.query("update jobs set payload=jsonb_set(payload,'{_commandReplay}',$2::jsonb) where id=$1",
        [accepted.id, JSON.stringify(malformed)]);
      const before = await rows(ready.project.id), response = await save(f, script, randomUUID(), 'Must not execute');
      checkError(response, 500, 'INTERNAL_ERROR'); assert.deepEqual(await rows(ready.project.id), before);
      assert.equal(f.calls.length, 1);
    });
  }
  it('[CS-PF-004][CS-RP-005][CS-CC-011] fresh old-J1 consent cannot cancel same-context J2', async t => {
    const { f, ready, accepted: j1 } = await successful(t), j2 = await generate(f, ready);
    const beforeJ1 = await jobRow(j1.id), beforeJ2 = await jobRow(j2.id);
    const changed = await changeSetup(f, ready, j1.id);
    checkError(changed.response, 409, 'SCRIPT_CANCELLATION_CONSENT_STALE');
    assert.deepEqual(await jobRow(j1.id), beforeJ1); assert.deepEqual(await jobRow(j2.id), beforeJ2);
    assert.equal((await assembled.creativeSetupService!.getSetup(owners[0], changed.draft.id)).status, 'draft');
  });
  it('[CS-PF-005][CS-RP-005] committed consent replay returns its own historical acknowledgment and leaves J2 untouched', async t => {
    const f = await controlled(t), ready = await readyProject(), j1 = await generate(f, ready);
    const first = await changeSetup(f, ready, j1.id); assert.equal(first.response.statusCode, 200);
    // Regenerate/select an Angle for the newly approved Setup through real legacy use cases.
    await assembled.creativeAngleService!.generate(owners[0], ready.project.id, randomUUID(), {});
    await assembled.creativeAngleService!.processNext();
    const angle = (await assembled.creativeAngleService!.getState(owners[0], ready.project.id)).candidates[0]!;
    await assembled.creativeAngleService!.confirm(owners[0], angle.id);
    const j2 = await generate(f, ready), before = await rows(ready.project.id);
    const replay = await f.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + first.draft.id + '/confirm',
      headers: { ...auth, 'idempotency-key': first.key }, payload: first.payload });
    assert.equal(replay.statusCode, 200); assert.deepEqual(replay.json(), first.response.json());
    assert.deepEqual(await rows(ready.project.id), before); assert.equal((await jobRow(j2.id)).status, 'QUEUED');
  });
  for (const staleField of ['jobId', 'expectedAttempt', 'expectedContextDigest']) {
    it('[CS-CC-011][CS-DS-006][CS-PM-004] exact consent binding rejects stale ' + staleField, async t => {
      const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
      const consent = { jobId: j.id, expectedAttempt: 0, expectedContextDigest: acceptedContext(j.job.payload.input) };
      Object.assign(consent, { [staleField]: staleField === 'expectedAttempt' ? 2 : staleField === 'jobId' ? randomUUID() : 'b'.repeat(64) });
      const changed = await changeSetup(f, ready, j.id, { controlScriptCancellationConsent: consent });
      checkError(changed.response, 409, 'SCRIPT_CANCELLATION_CONSENT_STALE');
      assert.equal((await jobRow(j.id)).status, 'QUEUED'); assert.equal(f.calls.length, 0);
      assert.equal((await assembled.creativeSetupService!.getSetup(owners[0], changed.draft.id)).status, 'draft');
    });
  }
  for (const [kind, transient, code, status] of [
    ['provider-error', true, 'AI_PROVIDER_ERROR', 'FAILED_RETRYABLE'],
    ['provider-timeout', true, 'AI_PROVIDER_ERROR', 'FAILED_RETRYABLE'],
    ['provider-error', false, 'AI_PROVIDER_ERROR', 'FAILED_FINAL'],
    ['provider-configuration', false, 'AI_PROVIDER_CONFIGURATION', 'FAILED_FINAL'],
    ['unknown', false, 'INTERNAL_ERROR', 'FAILED_FINAL'],
  ] as const) {
    it('[CS-TC-010][CS-TC-021][CS-PM-012] explicit failure classification: ' + kind + '/' + transient, async t => {
      const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
      f.reject(kind === 'unknown' ? new Error('private_unknown_diagnostic')
        : new ControlScriptError(kind, 'private_provider_diagnostic', transient));
      await f.process(); const failed = await jobRow(j.id), runs = await runRows(j.id);
      assert.equal(failed.status, status); assert.equal(failed.error_code, code); assert.equal(runs[0]!.error_code, code);
      assert.equal((await rows(ready.project.id)).scripts!.length, 0); assert.equal(f.calls.length, 1);
      const publicJob = await f.app.inject({ url: '/api/v1/jobs/' + j.id, headers: auth });
      assert.equal(publicJob.statusCode, 200); validateContract('Job', publicJob.json());
      assert.equal(publicJob.json().error.retryable, transient);
      assert.equal(publicJob.body.includes('private_'), false);
    });
  }
  for (const invalid of [false, true]) {
    it('[CS-TC-011][CS-PM-006][CS-AI-POL-04] unconsented stale context wins Job outcome while run records actual outcome: invalid=' + invalid, async t => {
      const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
      if (invalid) f.transform(value => ({ ...(value as Record<string, unknown>), taskId: 'wrong-task' }));
      const work = f.process(); await waitForCall(f, work);
      await forceNewApprovedSetup(ready); f.settle(); await work;
      const after = await jobRow(j.id), run = (await runRows(j.id))[0]!;
      assert.equal(after.status, 'FAILED_FINAL'); assert.equal(after.error_code, 'SCRIPT_CONTEXT_STALE');
      assert.equal(run.status, invalid ? 'failed' : 'succeeded');
      if (invalid) assert.equal(run.error_code, 'AI_IDENTITY_MISMATCH');
      assert.equal(run.output_snapshot, null); assert.equal((await rows(ready.project.id)).scripts!.length, 0);
    });
  }
  it('[CS-DS-006][CS-PM-004] queued consent still binds the proven same initial0-to1 execution', async t => {
    const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
    const originalConsent = { jobId: j.id, expectedAttempt: 0, expectedContextDigest: acceptedContext(j.job.payload.input) };
    const work = f.process(); await waitForCall(f, work); assert.equal((await jobRow(j.id)).attempt, 1);
    const changed = await changeSetup(f, ready, j.id, { controlScriptCancellationConsent: originalConsent });
    assert.equal(changed.response.statusCode, 200); assert.equal((await jobRow(j.id)).status, 'CANCELLED');
    f.settle(); await work; assert.equal((await jobRow(j.id)).status, 'CANCELLED');
  });
  it('[CS-PM-007][CS-PF-007][CS-AI-POL-05] cancellation before dispatch admission grants no request/run/deadline', async t => {
    const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
    const response = await f.app.inject({ method: 'POST', url: '/api/v1/jobs/' + j.id + '/cancel', headers: auth });
    assert.equal(response.statusCode, 200); validateContract('Job', response.json());
    assert.equal(response.json().state, 'CANCELLED');
    assert.equal(await f.module.worker.processNext(), false);
    assert.equal(f.calls.length, 0); assert.equal((await runRows(j.id)).length, 0);
    const cancelled = await jobRow(j.id); assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.payload._csExecutionHead, undefined);
  });
  it('[CS-CC-012][CS-PM-007][CS-PM-012][CS-AI-POL-03] admitted request keeps original remaining budget after cancellation', async t => {
    const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
    const work = f.process(); await waitForCall(f, work);
    const before = (await runRows(j.id))[0]!, execution = structuredClone(before.config._csExecution);
    assert.ok(execution); assert.equal(f.timeouts.length, 1); assert.ok(f.timeouts[0]! > 0 && f.timeouts[0]! <= 120000);
    f.advance(60000);
    assert.equal((await changeSetup(f, ready, j.id)).response.statusCode, 200);
    assert.deepEqual((await runRows(j.id))[0]!.config._csExecution, execution);
    f.settle(); await work;
    assert.equal(f.calls.length, 1); assert.equal(f.timeouts.length, 1); assert.equal((await jobRow(j.id)).status, 'CANCELLED');
  });
  for (const delta of [-1, 0, 1]) {
    it('[CS-PM-010][CS-PF-010] provider settlement strict effective deadline boundary: offset ' + delta + 'ms', async t => {
      const f = await controlled(t), ready = await readyProject(), j = await generate(f, ready);
      const work = f.process(); await waitForCall(f, work);
      const effectiveBudget = f.timeouts[0]!;
      assert.ok(effectiveBudget > 1 && effectiveBudget <= 120000);
      f.advance(effectiveBudget + delta); f.settle(); await work;
      const after = await jobRow(j.id), run = (await runRows(j.id))[0]!;
      assert.equal(after.status, delta < 0 ? 'SUCCEEDED' : 'FAILED_RETRYABLE');
      if (delta >= 0) assert.equal(after.error_code, 'AI_PROVIDER_ERROR');
      assert.equal(run.status, delta < 0 ? 'succeeded' : 'failed');
      assert.equal(f.calls.length, 1);
    });
  }
  it('[CS-OWN-002][CS-OWN-004][CS-OWN-005][CS-PM-001][CS-PM-009][CS-PF-011][CS-DS-004][CS-AI-POL-01][CS-AI-POL-06] authorized live-actor takeover fences old completion; explicit retry creates R2 on the same Job', async t => {
    const old = await controlled(t, { bootId: 'old-boot' }), ready = await readyProject(), j = await generate(old, ready);
    const oldWork = old.process(); await waitForCall(old, oldWork);
    const r1 = (await runRows(j.id))[0]!, next = await controlled(t, { immediate: true, bootId: 'new-boot' });
    await next.app.listen({ host: '127.0.0.1', port: 0 });
    const inventory = await recoveryInventory('new-boot');
    assert.equal(await next.module.worker.recoverInterruptedJobs(inventory), 1);
    const failedR1 = (await runRows(j.id))[0]!;
    assert.equal(failedR1.id, r1.id); assert.equal(failedR1.status, 'failed'); assert.equal(failedR1.error_code, 'WORKER_INTERRUPTED');
    assert.equal((await jobRow(j.id)).status, 'FAILED_RETRYABLE');
    const retry = await next.app.inject({ method: 'POST', url: '/api/v1/jobs/' + j.id + '/retry', headers: auth });
    assert.equal(retry.statusCode, 200); assert.equal(retry.json().id, j.id); assert.equal(retry.json().attempt, 1);
    await next.process();
    const complete = await jobRow(j.id), runsBefore = await runRows(j.id);
    assert.equal(complete.attempt, 2); assert.equal(complete.status, 'SUCCEEDED');
    assert.equal(runsBefore.length, 2); assert.notEqual(runsBefore[1]!.id, r1.id);
    old.settle(); await oldWork;
    assert.deepEqual(await jobRow(j.id), complete);
    const afterR1 = (await runRows(j.id)).find(r => r.id === r1.id)!;
    assert.equal(afterR1.status, 'failed'); assert.equal(afterR1.error_code, failedR1.error_code);
    assert.deepEqual(afterR1.completed_at, failedR1.completed_at);
    assert.equal((await rows(ready.project.id)).scripts!.length, 1); assert.equal(next.calls.length, 1);
    assert.deepEqual(next.calls[0], j.job.payload.input);
  });
  it('[CS-OWN-003][CS-PF-001] recovery after committed success preserves the exact artifact and terminal history', async t => {
    const { f, ready, accepted } = await successful(t), before = await rows(ready.project.id);
    await f.app.listen({ host: '127.0.0.1', port: 0 });
    const inventory = await recoveryInventory('new-boot');
    await f.module.worker.recoverInterruptedJobs(inventory);
    assert.deepEqual(await rows(ready.project.id), before);
    assert.equal((await jobRow(accepted.id)).status, 'SUCCEEDED');
  });
  for (const valid of [true, false]) {
    it('[CS-CC-005][CS-CC-006][CS-CC-007][CS-DS-003][CS-PF-003][CS-PM-011][CS-PM-014][CS-OWN-010][CS-AI-POL-07][CS-AI-POL-08] cancelled failed R1 receives metadata-only late result: valid=' + valid, async t => {
      const old = await controlled(t, { bootId: 'old-boot' }), ready = await readyProject(), j = await generate(old, ready);
      if (!valid) old.transform(value => ({ ...(value as Record<string, unknown>), taskId: 'wrong-task' }));
      const work = old.process(); await waitForCall(old, work);
      assert.equal((await changeSetup(old, ready, j.id)).response.statusCode, 200);
      const cancelled = await jobRow(j.id), next = await controlled(t, { bootId: 'new-boot' });
      await next.app.listen({ host: '127.0.0.1', port: 0 });
      await next.module.worker.recoverInterruptedJobs(await recoveryInventory('new-boot'));
      const closed = (await runRows(j.id))[0]!;
      assert.equal(closed.status, 'failed');
      const beforeRecording = (await database.pool.query<{ at: Date }>('select clock_timestamp() at')).rows[0]!.at.getTime();
      old.settle(); await work;
      const after = (await runRows(j.id))[0]!, evidence = after.config._csLateEvidence as {
        v: number; firstRecordedAtUtc: string; expiresAtUtc: string; outcomeClass: string; code?: string;
      };
      assert.deepEqual(await jobRow(j.id), cancelled);
      assert.equal(after.status, 'failed'); assert.equal(after.error_code, closed.error_code);
      assert.deepEqual(after.completed_at, closed.completed_at); assert.equal(after.output_snapshot, null);
      assert.equal(evidence.v, 1); assert.equal(evidence.outcomeClass, valid ? 'VALID' : 'INVALID');
      assert.equal(Date.parse(evidence.expiresAtUtc) - Date.parse(evidence.firstRecordedAtUtc), 168 * 3600000);
      const afterRecording = (await database.pool.query<{ at: Date }>('select clock_timestamp() at')).rows[0]!.at.getTime();
      assert.ok(Date.parse(evidence.firstRecordedAtUtc) >= beforeRecording);
      assert.ok(Date.parse(evidence.firstRecordedAtUtc) <= afterRecording);
      for (const key of Object.keys(evidence)) assert.ok(['v', 'firstRecordedAtUtc', 'expiresAtUtc', 'outcomeClass', 'code'].includes(key));
      assert.equal((await rows(ready.project.id)).scripts!.length, 0);
      assert.equal(old.calls.length, 1); assert.equal(next.calls.length, 0);
    });
  }
});
