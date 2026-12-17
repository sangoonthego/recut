import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it, type TestContext } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { ControlScriptError, DeterministicControlScriptProvider, type ControlScriptInput }
  from '../../ai/capabilities/control-script-generation';
import { QwenControlScriptProvider } from '../../ai/providers/control-script-qwen';
import { validateContract } from '../../contracts/runtime';
import frozenScript from '../../contracts/fixtures/control-script-v1.json';
import type { components } from '../../contracts/generated/public';

// CS-MVP-M1 Test Contract v2 — persistence, failure, retry, timeout, locking and single-instance restart
// against an owned PostgreSQL 18 container with an injected deterministic provider.
// G1 originals (advanced consent/replay/takeover cases) are preserved in Git at 6b9a9eb.
type Public = components['schemas'];
const owners = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'] as const;
const tokens = ['cs-mvp-db-owner-a-token-00000001', 'cs-mvp-db-owner-b-token-00000002'] as const;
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
const verifier = () => new DevIdentityVerifier(new Map(tokens.map((token, i) => [token, owners[i]!])));

async function rows(projectId: string) {
  const result = await database.pool.query(
    'select jsonb_build_object('
    + "'jobs',(select coalesce(jsonb_agg(to_jsonb(j) order by j.id),'[]'::jsonb) from jobs j where j.project_id=$1),"
    + "'runs',(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]'::jsonb) from ai_runs r where r.project_id=$1),"
    + "'setups',(select coalesce(jsonb_agg(to_jsonb(v) order by v.id),'[]'::jsonb) from creative_setup_versions v where v.project_id=$1),"
    + "'scripts',(select coalesce(jsonb_agg(to_jsonb(s) order by s.id),'[]'::jsonb) from scripts s where s.project_id=$1),"
    + "'scenes',(select coalesce(jsonb_agg(to_jsonb(c) order by c.id),'[]'::jsonb) from script_scenes c join scripts s on s.id=c.script_id where s.project_id=$1)"
    + ') as snapshot', [projectId]);
  return result.rows[0]!.snapshot as Record<string, unknown[]>;
}
const setupBody = (tone = 'Tự nhiên') => ({
  platform: 'TikTok' as const, objective: 'Chuyển đổi' as const, durationSeconds: 15, aspectRatio: '9:16' as const, language: 'vi',
  tone, cta: 'Tìm hiểu sản phẩm', claimSafetyConstraints: ['Không thêm tuyên bố lâm sàng hay cam kết hiệu quả'],
});
async function readyProject(owner: string = owners[0], app = assembled) {
  const key = randomUUID();
  const p = await app.service.createProject(owner, key, { name: 'CS MVP DB ' + key });
  const product = await app.service.putProduct(owner, p.id, {
    name: 'Nuvia Cream', brand: 'Nuvia', category: 'Skincare', description: 'Hồ sơ do người dùng cung cấp',
    benefits: ['Hỗ trợ dưỡng ẩm'], ingredients: ['Ceramide NP'], claims: [],
  });
  await app.service.startGeneration(owner, product.id, key + '-profile', {});
  assert.equal(await app.service.processNext(), true, 'UNAVAILABLE_SETUP: existing Profile worker control');
  const draft = (await app.service.getState(owner, p.id)).profile;
  assert.ok(draft, 'UNAVAILABLE_SETUP: existing Profile output');
  const profile = await app.service.confirmProfile(owner, draft.id);
  const setups = app.creativeSetupService!, angles = app.creativeAngleService!;
  const setup = await setups.confirmSetup(owner, (await setups.saveSetup(owner, p.id, setupBody())).id);
  await angles.generate(owner, p.id, key + '-angles', {});
  assert.equal(await angles.processNext(), true, 'UNAVAILABLE_SETUP: existing Angle worker control');
  const candidates = (await angles.getState(owner, p.id)).candidates;
  const angle = await angles.confirm(owner, candidates[1]!.id);
  assert.equal((await angles.getState(owner, p.id)).controlScriptReady, true);
  return { project: p, product, profile, setup, angle };
}
type Ready = Awaited<ReturnType<typeof readyProject>>;

interface JobRow {
  id: string; status: string; attempt: number; max_attempts: number; error_code: string | null;
  payload: { input: ControlScriptInput }; result: unknown;
}
interface RunRow { id: string; job_id: string; status: string; error_code: string | null; latency_ms: number | null;
  input_snapshot: unknown; config: { attempt: number; diagnostic?: Record<string, unknown> } }
async function jobRow(id: string) {
  const row = await database.pool.query<JobRow>('select * from jobs where id=$1', [id]);
  assert.equal(row.rowCount, 1, 'UNAVAILABLE_SETUP: accepted Job exists');
  return row.rows[0]!;
}
async function runRows(jobId: string) {
  return (await database.pool.query<RunRow>('select * from ai_runs where job_id=$1 order by created_at,id', [jobId])).rows;
}

// A controllable provider injected through production composition. It only gates/transforms the real
// deterministic provider; validation, persistence and lifecycle stay in the code under test.
type Mode = { kind: 'ok' } | { kind: 'transform'; fn: (raw: Record<string, unknown>) => unknown }
  | { kind: 'throw'; error: Error } | { kind: 'hang' };
async function controlled(t: TestContext, options: { gated?: boolean; timeoutMs?: number } = {}) {
  const base = new DeterministicControlScriptProvider();
  const calls: ControlScriptInput[] = [];
  let mode: Mode = { kind: 'ok' };
  // Every gate ever opened is released together, so a late earlier call can settle alongside a newer one.
  const gates: (() => void)[] = [];
  let gate = open();
  let entered: () => void = () => undefined;
  let called = new Promise<void>(resolve => { entered = resolve; });
  function open() {
    let release!: () => void;
    const promise = new Promise<void>(resolve => { release = resolve; });
    gates.push(release);
    if (!options.gated) release();
    return { promise };
  }
  const releaseAll = () => { for (const release of gates) release(); };
  const provider = { descriptor: base.descriptor, async generate(input: ControlScriptInput) {
    calls.push(structuredClone(input)); entered();
    const current = mode, waitFor = gate.promise;
    if (current.kind === 'hang') return new Promise<never>(() => undefined);
    await waitFor;
    if (current.kind === 'throw') throw current.error;
    const value = await base.generate(input) as unknown as Record<string, unknown>;
    return current.kind === 'transform' ? current.fn(structuredClone(value)) : value;
  } };
  const compositionOptions = { database, env: environment, logger: false as const, verifier: verifier(),
    controlScript: { provider, ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}) } };
  const app = await composeApp(compositionOptions);
  const worker = app.composition.workers.find(item => item.jobType === 'CONTROL_SCRIPT');
  if (!worker) { await app.app.close(); throw new Error('UNAVAILABLE_RUNTIME_SEAM: composition worker CONTROL_SCRIPT'); }
  const pending: Promise<unknown>[] = [];
  t.after(async () => { releaseAll(); await Promise.allSettled(pending); await app.app.close(); });
  return {
    ...app, worker, calls,
    set(next: Mode) { mode = next; },
    release() { releaseAll(); },
    regate() { gate = open(); called = new Promise<void>(resolve => { entered = resolve; }); },
    called: () => called,
    process() { const promise = worker.processNext(); pending.push(promise); return promise; },
  };
}
type Controlled = Awaited<ReturnType<typeof controlled>>;

async function generate(f: Controlled, ready: Ready, key: string = randomUUID()) {
  const response = await f.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
    payload: {}, headers: { ...auth, 'idempotency-key': key } });
  assert.equal(response.statusCode, 202, 'BEHAVIORAL_RED: Script generation acceptance: ' + response.body);
  validateContract('JobAccepted', response.json());
  return { key, id: String(response.json().jobId), response };
}
async function scriptState(f: Controlled, ready: Ready) {
  const response = await f.app.inject({ url: '/api/v1/projects/' + ready.project.id + '/control-script', headers: auth });
  assert.equal(response.statusCode, 200, 'BEHAVIORAL_RED: Script state: ' + response.body);
  return response.json<Public['ControlScriptState']>();
}
async function succeeded(f: Controlled, ready: Ready) {
  const accepted = await generate(f, ready);
  assert.equal(await f.process(), true);
  const state = await scriptState(f, ready);
  assert.ok(state.script, 'BEHAVIORAL_RED: generated draft is published');
  validateContract('ControlScript', state.script);
  return { accepted, script: state.script };
}
async function retry(f: Controlled, jobId: string) {
  return f.app.inject({ method: 'POST', url: '/api/v1/jobs/' + jobId + '/retry', headers: auth });
}
function within<T>(promise: Promise<T>, ms: number, what: string) {
  return Promise.race([promise, delay(ms).then(() => { throw new Error('Timed out waiting for ' + what); })]);
}
async function observedProjectLock<T>(projectId: string, operation: () => Promise<T>, expectedWaiters = 1,
  commitWith?: (client: import('pg').PoolClient) => Promise<void>): Promise<T> {
  const holder = await database.pool.connect();
  const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid;
  await holder.query('begin');
  await holder.query('select id from projects where id=$1 for update', [projectId]);
  const waiting = operation(); void waiting.catch(() => undefined);
  let observed = false;
  try {
    for (let i = 0; i < 100; i++) {
      // A second row-lock waiter is blocked by the first waiter, not the holder, so count all waiters.
      const blocked = await database.pool.query<{ pid: number }>(
        "select pid from pg_stat_activity where datname=current_database() and pid<>$1 and wait_event_type='Lock'"
        + ' and cardinality(pg_blocking_pids(pid)) > 0', [pid]);
      if ((blocked.rowCount ?? 0) >= expectedWaiters) { observed = true; break; }
      await delay(10);
    }
    assert.equal(observed, true, 'Every contender must block on the project lock before release');
    if (commitWith) { await commitWith(holder); await holder.query('commit'); }
  } finally { if (!commitWith) await holder.query('rollback').catch(() => undefined); holder.release(); }
  return waiting;
}
async function scopedFault(t: TestContext, table: 'script_scenes' | 'jobs' | 'scripts', predicate: string) {
  const name = 'cs_mvp_fault_' + randomUUID().replaceAll('-', '');
  await database.pool.query('create function ' + name + "() returns trigger language plpgsql as $$ begin if "
    + predicate + " then raise exception 'cs_mvp_owned_fault'; end if; return new; end $$");
  await database.pool.query('create trigger ' + name + ' before insert or update on ' + table + ' for each row execute function ' + name + '()');
  const remove = async () => {
    await database.pool.query('drop trigger if exists ' + name + ' on ' + table);
    await database.pool.query('drop function if exists ' + name + '()');
  };
  t.after(remove);
  return remove;
}
async function idleInTransaction() {
  const result = await database.pool.query<{ n: number }>(
    "select count(*)::int n from pg_stat_activity where datname=current_database() and state like 'idle in transaction%'");
  return result.rows[0]!.n;
}
async function confirmNewSetup(f: Controlled, ready: Ready) {
  const draft = await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, setupBody('Changed ' + randomUUID()));
  return { draft, response: await f.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + draft.id + '/confirm', headers: auth }) };
}

describe('CS-MVP-M1: Script persistence, lifecycle and serialization on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    try {
      process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
      const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_cs_persistence_test').withUsername('recut_test').withPassword('cs-owned-api-test').start();
      database = createDatabaseContext({ connectionString: container.getConnectionUri(),
        poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
      await migrateDatabase(database);
      const foundation = new PostgresFoundationRepository(database.db);
      for (let i = 0; i < owners.length; i++) await foundation.createUser({ id: owners[i], email: 'cs-db-' + i + '@recut.test' });
      assembled = await composeApp({ database, env: environment, verifier: verifier(), logger: false });
    } catch (cause) { throw new Error('UNAVAILABLE_SETUP: owned HTTP/PostgreSQL harness', { cause }); }
  });
  after(async () => {
    try { await assembled?.app.close(); }
    finally { try { await database?.close(); } finally { await container?.stop(); } }
  });
  beforeEach(async () => {
    assert.ok(container);
    assert.equal(new URL(container.getConnectionUri()).pathname, '/recut_cs_persistence_test');
    // Delete mutable per-test project fixtures without cascading TRUNCATE onto immutable ai_* tables.
    await database.pool.query(
      'delete from script_scenes; delete from scripts; delete from creative_angles; delete from creative_setup_versions; delete from product_profile_versions; delete from product_media; delete from product_sources; delete from products; delete from ai_runs; delete from jobs; delete from assets; delete from projects',
    );
  });

  it('CONTROL: PostgreSQL 18/pgvector, twelve migrations (six accepted, admin 0006, 0007_product_media, 0008_ai_provider_keys, 0009_ai_connections, 0010_control_video_runtime, 0011_design_generation_runtime), two owners and a real upstream chain', async () => {
    assert.match((await database.pool.query('select version()')).rows[0].version, /PostgreSQL 18/);
    assert.equal((await database.pool.query('select count(*)::int n from drizzle.__drizzle_migrations')).rows[0].n, 12);
    await readyProject(); await readyProject(owners[1]);
  });
  it('ROUTE-002: records each actual model on the same Job through Profile, Angle and Script failover', async t => {
    const flash = 'qwen/qwen3.8-omni-flash:free', max = 'qwen/qwen3.8-max:free', groq = 'openai/gpt-oss-20b';
    const requested: string[] = [];
    t.mock.method(globalThis, 'fetch', async (_url: unknown, init: RequestInit) => {
      const { model, messages } = JSON.parse(String(init.body));
      requested.push(model);
      const system: string = messages[0].content;
      const isScript = system.includes('ControlScriptContent');
      if (model === max || (isScript ? model === groq : model === flash))
        return Response.json({ error: { message: 'temporarily unavailable' } }, { status: 503 });
      let content: unknown = { uspIndices: [0] };
      if (system.includes('whyFits')) content = { choices: [
        { angleType: 'demo', whyFits: 'Cận cảnh bao bì để người xem nhận diện sản phẩm bằng hình ảnh và tìm tên trên nhãn.' },
        { angleType: 'routine', whyFits: 'Đặt sản phẩm cạnh gương trong một góc chăm sóc cá nhân để gợi ra một tình huống quen thuộc.' },
        { angleType: 'benefit', whyFits: 'Mở bằng câu hỏi về nhu cầu dưỡng ẩm để người xem hiểu ngay chủ đề chăm sóc được giới thiệu.' },
      ] };
      if (isScript) content = (await new DeterministicControlScriptProvider().generate(JSON.parse(messages[1].content))).content;
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] });
    });
    const app = await composeApp({ database, env: { ...environment, RECUT_AI_PROVIDER: 'auto', RECUT_ANGLE_PROVIDER: 'auto',
      RECUT_SCRIPT_PROVIDER: 'auto', XKIRO_API_KEY: 'offline', GROQ_API_KEY: 'offline' }, verifier: verifier(), logger: false });
    t.after(() => app.app.close());
    const ready = await readyProject(owners[0], app);
    const script = app.composition.services.controlScript!;
    await script.generate(owners[0], ready.project.id, randomUUID());
    await app.composition.workers.find(w => w.jobType === 'CONTROL_SCRIPT')!.processNext();
    assert.deepEqual(requested, [flash, groq, max, groq, groq, max, flash]);
    const runs = await database.pool.query('select r.capability,r.model,r.status,j.attempt,j.status job_status '
      + 'from ai_runs r join jobs j on j.id=r.job_id where r.project_id=$1 order by r.created_at', [ready.project.id]);
    assert.deepEqual(runs.rows.map(r => [r.model, r.status]), [
      [flash,'failed'],[groq,'succeeded'],[max,'failed'],[groq,'succeeded'],[groq,'failed'],[max,'failed'],[flash,'succeeded'],
    ]);
    assert.ok(runs.rows.every(r => r.attempt === 1 && r.job_status === 'SUCCEEDED'));
  });
  it('CONTROL: actual project-row blocking is observable before the holder releases it', async () => {
    const ready = await readyProject();
    assert.ok(await observedProjectLock(ready.project.id,
      () => database.pool.query('select id from projects where id=$1 for update', [ready.project.id])));
  });

  it('[CS-MVP-012] overlapping worker ticks claim once', async t => {
    const f = await controlled(t, { gated: true }), ready = await readyProject();
    const accepted = await generate(f, ready);
    const [a, b] = [f.process(), f.process()];
    await within(f.called(), 5000, 'provider invocation');
    f.release();
    assert.deepEqual((await Promise.all([a, b])).sort(), [false, true]);
    assert.equal((await runRows(accepted.id)).length, 1);
  });
  it('[CS-MVP-006] a failed regeneration keeps the published script visible', async t => {
    const f = await controlled(t), ready = await readyProject(), { script } = await succeeded(f, ready);
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary', true) });
    await generate(f, ready); await f.process();
    const state = await scriptState(f, ready);
    assert.equal(state.script?.id, script.id); assert.equal(state.job?.state, 'FAILED_RETRYABLE');
  });
  it('[CS-MVP-011] retry of a superseded failed job is SCRIPT_CONTEXT_STALE', async t => {
    const f = await controlled(t), ready = await readyProject();
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary', true) });
    const old = await generate(f, ready); await f.process();
    f.set({ kind: 'ok' }); await generate(f, ready); await f.process();
    const response = await retry(f, old.id);
    assert.equal(response.statusCode, 409); assert.equal(response.json().code, 'SCRIPT_CONTEXT_STALE');
  });

  // CS-MVP-004 / CS-MVP-016 / CS-MVP-018 — atomic publication from one accepted snapshot
  it('[CS-MVP-004][CS-MVP-016] one execution publishes atomically from the exact stored snapshot', async t => {
    const f = await controlled(t), ready = await readyProject();
    const { accepted, script } = await succeeded(f, ready);
    const job = await jobRow(accepted.id), runs = await runRows(accepted.id);
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.calls[0], job.payload.input, 'The provider receives exactly the stored accepted snapshot');
    assert.equal(snapshotDigest(job.payload.input), script.provenance.inputDigest);
    assert.equal(job.status, 'SUCCEEDED'); assert.equal(job.attempt, 1);
    assert.deepEqual(job.result, { kind: 'CONTROL_SCRIPT', id: script.id, version: 1 });
    assert.equal(runs.length, 1); assert.equal(runs[0]!.status, 'succeeded');
    assert.deepEqual(runs[0]!.input_snapshot, job.payload.input);
  });
  it('[CS-MVP-018] the provider is awaited outside any open transaction or held project lock', async t => {
    const f = await controlled(t, { gated: true }), ready = await readyProject();
    const accepted = await generate(f, ready), work = f.process();
    await within(f.called(), 5000, 'provider invocation');
    assert.equal(await idleInTransaction(), 0, 'No transaction stays open across the provider await');
    const probe = await database.pool.connect();
    try {
      await probe.query('begin');
      await probe.query('select id from projects where id=$1 for update nowait', [ready.project.id]);
      await probe.query('rollback');
    } finally { probe.release(); }
    assert.equal((await jobRow(accepted.id)).status, 'RUNNING');
    f.release(); assert.equal(await work, true);
    assert.equal((await jobRow(accepted.id)).status, 'SUCCEEDED');
  });

  // CS-MVP-003 — generation replay never re-invokes the provider
  it('[CS-MVP-003] queued, running and completed same-key replays return the same Job and one provider call', async t => {
    const f = await controlled(t, { gated: true }), ready = await readyProject();
    const first = await generate(f, ready);
    assert.equal((await generate(f, ready, first.key)).id, first.id);
    const work = f.process(); await within(f.called(), 5000, 'provider invocation');
    assert.equal((await generate(f, ready, first.key)).id, first.id);
    f.release(); await work;
    assert.equal((await generate(f, ready, first.key)).id, first.id);
    assert.equal(await f.process(), false);
    assert.equal(f.calls.length, 1); assert.equal((await runRows(first.id)).length, 1);
  });

  // CS-MVP-005 — distinct final failures; transient failures use the retry budget
  for (const [name, fn, code] of [
    ['schema', (raw: Record<string, unknown>) => ({ ...raw, rawPrompt: 'private' }), 'AI_SCHEMA_INVALID'],
    ['identity', (raw: Record<string, unknown>) => ({ ...raw, taskId: randomUUID() }), 'AI_IDENTITY_MISMATCH'],
    ['provenance', (raw: Record<string, unknown>) => ({ ...raw, provenance: { ...(raw.provenance as object), inputDigest: 'f'.repeat(64) } }), 'AI_PROVENANCE_MISMATCH'],
    ['semantic', (raw: Record<string, unknown>) => {
      const content = raw.content as Public['ControlScriptContent'];
      content.scenes[0]!.visualDirection = ' ';
      return raw;
    }, 'AI_SCRIPT_OUTPUT_INVALID'],
  ] as const) {
    it('[CS-MVP-005] invalid provider output is FAILED_FINAL ' + code + ' with no artifact: ' + name, async t => {
      const f = await controlled(t), ready = await readyProject();
      f.set({ kind: 'transform', fn });
      const accepted = await generate(f, ready);
      assert.equal(await f.process(), true);
      const job = await jobRow(accepted.id), runs = await runRows(accepted.id);
      assert.equal(job.status, 'FAILED_FINAL'); assert.equal(job.error_code, code);
      assert.equal(runs.length, 1); assert.equal(runs[0]!.status, 'failed'); assert.equal(runs[0]!.error_code, code);
      const physical = await rows(ready.project.id);
      assert.equal(physical.scripts!.length, 0); assert.equal(physical.scenes!.length, 0);
      const failed = await retry(f, accepted.id);
      assert.equal(failed.statusCode, 409); assert.equal(failed.json().code, 'JOB_NOT_RETRYABLE');
    });
  }
  it('[CS-MVP-005][CS-MVP-011] a transient provider error is FAILED_RETRYABLE; manual retry reuses the Job and input', async t => {
    const f = await controlled(t), ready = await readyProject();
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary upstream failure', true) });
    const accepted = await generate(f, ready);
    assert.equal(await f.process(), true);
    const failed = await jobRow(accepted.id);
    assert.equal(failed.status, 'FAILED_RETRYABLE'); assert.equal(failed.error_code, 'AI_PROVIDER_ERROR'); assert.equal(failed.attempt, 1);
    assert.equal((await scriptState(f, ready)).job?.state, 'FAILED_RETRYABLE');
    f.set({ kind: 'ok' });
    const requeued = await retry(f, accepted.id);
    assert.equal(requeued.statusCode, 200, 'BEHAVIORAL_RED: retry: ' + requeued.body);
    assert.equal(requeued.json().id, accepted.id); assert.equal(requeued.json().state, 'QUEUED');
    assert.equal((await runRows(accepted.id)).length, 1, 'Retry itself allocates no run');
    assert.equal(await f.process(), true);
    const done = await jobRow(accepted.id), runs = await runRows(accepted.id);
    assert.equal(done.status, 'SUCCEEDED'); assert.equal(done.attempt, 2);
    assert.deepEqual(runs.map(r => r.status), ['failed', 'succeeded']);
    assert.deepEqual(f.calls[1], f.calls[0], 'The retried attempt sends the same accepted input');
    assert.deepEqual(done.payload.input, failed.payload.input);
  });
  it('GROQ-006: failed Groq Script preserves semantic diagnostics without publishing a draft', async t => {
    const ready = await readyProject();
    const provider = new QwenControlScriptProvider({ apiKey: 'offline', transport: 'groq', fetch: async (_url, init) => {
      const input = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
      const content = (await new DeterministicControlScriptProvider().generate(input)).content;
      content.scenes[0].evidence = [{ source: 'product-profile', field: '/facts/name', value: 'invented' }];
      return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(content) } }] });
    } });
    const app = await composeApp({ database, env: environment, verifier: verifier(), logger: false, controlScript: { provider } });
    t.after(() => app.app.close());
    const service = app.composition.services.controlScript!;
    const accepted = await service.generate(owners[0], ready.project.id, randomUUID());
    await app.composition.workers.find(w => w.jobType === 'CONTROL_SCRIPT')!.processNext();
    const run = (await runRows(accepted.jobId))[0]!;
    assert.equal(run.error_code, 'AI_SCRIPT_OUTPUT_INVALID');
    assert.deepEqual(run.config.diagnostic, { category: 'semantic-invalid', finishReason: 'stop',
      reasons: ['evidence-mismatch'], attempt: 1, latencyMs: run.latency_ms });
    assert.equal((await rows(ready.project.id)).scripts!.length, 0);
  });

  it('QSD-005: Qwen failures persist safe diagnostics per attempt and keep public Job details empty', async t => {
    const ready = await readyProject();
    let calls = 0;
    const invalidSchema = structuredClone(frozenScript.result.content) as Record<string, unknown>;
    delete invalidSchema.title;
    (invalidSchema.scenes as Array<Record<string, unknown>>)[0].voiceOver = { privateValue: 'never-store-model-value' };
    const invalidSemantic = structuredClone(frozenScript.result.content);
    invalidSemantic.scenes[0].order = 9;
    const qwen = new QwenControlScriptProvider({ apiKey: 'offline-test-only', fetch: async () => {
      calls++;
      if (calls === 1) return new Response(JSON.stringify({ error: {
        code: 'rate_limit_exceeded', message: 'private-provider-message',
      } }), { status: 429, headers: { 'content-type': 'application/json',
        'x-request-id': 'req_db_429', 'retry-after': '13' } });
      if (calls === 3) return new Response(JSON.stringify({ error: {
        code: 'private_vendor_code', message: 'private-provider-message',
      } }), { status: 503, headers: { 'content-type': 'application/json',
        'x-request-id': 'secret identifier with spaces', 'retry-after': 'invalid' } });
      if (calls === 4) return new Response('{}', { status: 503, headers: {
        'content-type': 'application/json', 'retry-after': '20',
      } });
      return new Response(JSON.stringify({ id: 'offline', object: 'chat.completion', created: 1,
        model: 'qwen/qwen3.8-omni-flash:free', choices: [{ index: 0,
          message: { role: 'assistant', content: JSON.stringify(calls === 2 ? invalidSchema : invalidSemantic) },
          finish_reason: 'stop' }] }),
      { status: 200, headers: { 'content-type': 'application/json',
        'x-request-id': calls === 2 ? 'req_schema_safe' : 'req_semantic_safe' } });
    } });
    const app = await composeApp({ database, env: environment, verifier: verifier(), logger: false,
      controlScript: { provider: qwen } });
    t.after(() => app.app.close());
    const service = app.composition.services.controlScript!;
    const worker = app.composition.workers.find(item => item.jobType === 'CONTROL_SCRIPT')!;
    const accepted = await service.generate(owners[0], ready.project.id, randomUUID());
    assert.equal(await worker.processNext(), true);
    const job = await jobRow(accepted.jobId);
    assert.equal(job.status, 'FAILED_RETRYABLE');
    assert.equal(job.error_code, 'AI_PROVIDER_ERROR');
    const first = (await runRows(job.id))[0]!;
    assert.equal(first.job_id, job.id);
    assert.equal(first.config.attempt, 1);
    assert.ok(first.id);
    assert.ok(first.latency_ms !== null);
    assert.deepEqual(first.config.diagnostic, { category: 'provider-http-error', httpStatus: 429,
      providerCode: 'rate_limit_exceeded', requestId: 'req_db_429', retryAfterSeconds: 13,
      attempt: 1, latencyMs: first.latency_ms });

    const waiting = await service.retryJob(owners[0], job.id) as Public['Job'];
    assert.equal(waiting.state, 'FAILED_RETRYABLE');
    assert.equal(waiting.attempt, 1);
    const retryAt = waiting.error?.details.retryAt as string;
    assert.ok(Date.parse(retryAt) > Date.now());
    assert.equal(Date.parse(retryAt) - Date.parse(waiting.updatedAt), 13_000);
    assert.equal(await worker.processNext(), false);
    assert.equal(calls, 1);
    await database.pool.query("update jobs set payload=jsonb_set(payload, '{retryAt}', to_jsonb($2::text)) where id=$1",
      [job.id, new Date(0).toISOString()]);
    const requeues = await Promise.all([service.retryJob(owners[0], job.id), service.retryJob(owners[0], job.id)]) as Public['Job'][];
    assert.ok(requeues.every(item => item.id === job.id && item.state === 'QUEUED'));
    assert.equal(await worker.processNext(), true);
    const final = await jobRow(job.id);
    assert.equal(final.status, 'FAILED_FINAL');
    assert.equal(final.error_code, 'AI_SCHEMA_INVALID');
    const runs = (await runRows(job.id)).sort((a, b) => a.config.attempt - b.config.attempt);
    assert.equal(runs.length, 2);
    assert.deepEqual(runs[0]!.config.diagnostic, first.config.diagnostic);
    assert.deepEqual(runs[1]!.config.diagnostic, { category: 'schema-invalid', finishReason: 'stop',
      requestId: 'req_schema_safe', fields: ['/scenes/*/voiceOver', '/title'], reasons: ['required', 'type'],
      attempt: 2, latencyMs: runs[1]!.latency_ms });
    assert.equal((await rows(ready.project.id)).scripts!.length, 0);
    const publicJob = await service.getJob(owners[0], job.id) as Public['Job'];
    assert.deepEqual(publicJob.error?.details, {});
    const secondJob = await service.generate(owners[0], ready.project.id, randomUUID());
    assert.equal(await worker.processNext(), true);
    const secondFirst = (await runRows(secondJob.jobId))[0]!;
    assert.deepEqual(secondFirst.config.diagnostic, { category: 'provider-http-error', httpStatus: 503,
      attempt: 1, latencyMs: secondFirst.latency_ms });
    const waiting503 = await service.retryJob(owners[0], secondJob.jobId) as Public['Job'];
    assert.equal(waiting503.state, 'FAILED_RETRYABLE');
    const backoff = Date.parse(waiting503.error?.details.retryAt as string) - Date.parse(waiting503.updatedAt);
    assert.ok(backoff >= 5_000 && backoff <= 6_000);
    await database.pool.query("update jobs set payload=jsonb_set(payload, '{retryAt}', to_jsonb($2::text)) where id=$1",
      [secondJob.jobId, new Date(0).toISOString()]);
    await service.retryJob(owners[0], secondJob.jobId);
    assert.equal(await worker.processNext(), true);
    const nextWait = await service.retryJob(owners[0], secondJob.jobId) as Public['Job'];
    assert.equal(nextWait.state, 'FAILED_RETRYABLE');
    assert.equal(Date.parse(nextWait.error?.details.retryAt as string) - Date.parse(nextWait.updatedAt), 20_000);
    await database.pool.query("update jobs set payload=jsonb_set(payload, '{retryAt}', to_jsonb($2::text)) where id=$1",
      [secondJob.jobId, new Date(0).toISOString()]);
    await service.retryJob(owners[0], secondJob.jobId);
    assert.equal(await worker.processNext(), true);
    const secondRuns = (await runRows(secondJob.jobId)).sort((a, b) => a.config.attempt - b.config.attempt);
    assert.equal((await jobRow(secondJob.jobId)).error_code, 'AI_SCRIPT_OUTPUT_INVALID');
    assert.equal(secondRuns.length, 3);
    assert.deepEqual(secondRuns[0]!.config.diagnostic, secondFirst.config.diagnostic);
    assert.equal(secondRuns[2]!.config.diagnostic?.category, 'semantic-invalid');
    assert.equal(secondRuns[2]!.config.diagnostic?.finishReason, 'stop');
    assert.equal(secondRuns[2]!.config.diagnostic?.requestId, 'req_semantic_safe');
    assert.ok((secondRuns[2]!.config.diagnostic?.reasons as string[]).includes('scene-order'));
    assert.equal(secondRuns[2]!.config.diagnostic?.attempt, 3);
    assert.equal(secondRuns[2]!.config.diagnostic?.latencyMs, secondRuns[2]!.latency_ms);
    assert.equal((await rows(ready.project.id)).scripts!.length, 0);
    assert.doesNotMatch(JSON.stringify([...runs, ...secondRuns].map(run => run.config.diagnostic)),
      /private-provider-message|offline-test-only|never-store-model-value|private_vendor_code/);
    assert.equal(calls, 5);
  });
  it('[CS-MVP-011] the third transient failure exhausts the budget; retry is then rejected', async t => {
    const f = await controlled(t), ready = await readyProject();
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary upstream failure', true) });
    const accepted = await generate(f, ready);
    for (let attempt = 1; attempt <= 3; attempt++) {
      assert.equal(await f.process(), true);
      const job = await jobRow(accepted.id);
      assert.equal(job.attempt, attempt);
      assert.equal(job.status, attempt < 3 ? 'FAILED_RETRYABLE' : 'FAILED_FINAL');
      if (attempt < 3) assert.equal((await retry(f, accepted.id)).statusCode, 200);
    }
    const rejected = await retry(f, accepted.id);
    assert.equal(rejected.statusCode, 409); assert.equal(rejected.json().code, 'JOB_NOT_RETRYABLE');
    assert.equal((await runRows(accepted.id)).length, 3);
  });
  it('[CS-MVP-011] retry after an upstream change is 409 SCRIPT_CONTEXT_STALE without requeue', async t => {
    const f = await controlled(t), ready = await readyProject();
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'temporary upstream failure', true) });
    const accepted = await generate(f, ready);
    await f.process();
    assert.equal((await confirmNewSetup(f, ready)).response.statusCode, 200);
    const before = await jobRow(accepted.id), response = await retry(f, accepted.id);
    assert.equal(response.statusCode, 409); assert.equal(response.json().code, 'SCRIPT_CONTEXT_STALE');
    assert.deepEqual(await jobRow(accepted.id), before);
  });

  // CS-MVP-005 / CS-MVP-012 — finite attempt timeout; a late or stale completion never publishes
  it('[CS-MVP-005][CS-MVP-012] attempt timeout fails retryable; late data and a stale attempt cannot publish', async t => {
    const f = await controlled(t, { gated: true, timeoutMs: 200 }), ready = await readyProject();
    const accepted = await generate(f, ready);
    assert.equal(await within(f.process(), 5000, 'timed-out attempt'), true);
    const timedOut = await jobRow(accepted.id), firstRuns = await runRows(accepted.id);
    assert.equal(timedOut.status, 'FAILED_RETRYABLE'); assert.equal(timedOut.error_code, 'AI_PROVIDER_ERROR');
    assert.equal(firstRuns[0]!.status, 'failed');
    assert.notEqual(firstRuns[0]!.latency_ms, 120000, 'Latency is observed, never a guessed budget');
    assert.equal((await retry(f, accepted.id)).statusCode, 200);
    f.regate();
    const second = f.process(); await within(f.called(), 5000, 'second attempt');
    f.release(); // releases the late first call and the second call; only attempt 2 may publish
    assert.equal(await second, true);
    const done = await jobRow(accepted.id), state = await scriptState(f, ready);
    assert.equal(done.status, 'SUCCEEDED'); assert.equal(done.attempt, 2);
    assert.equal((await rows(ready.project.id)).scripts!.length, 1, 'Exactly one artifact');
    assert.equal(state.script?.version, 1);
    assert.deepEqual((await runRows(accepted.id)).map(r => r.status), ['failed', 'succeeded']);
  });
  // Review M2: a provider that fails after the attempt deadline must not raise an unhandled rejection,
  // which would terminate the backend process under Node's default policy.
  it('[CS-MVP-005] a provider failure after the attempt timeout is contained', async t => {
    const f = await controlled(t, { gated: true, timeoutMs: 200 }), ready = await readyProject();
    f.set({ kind: 'throw', error: new ControlScriptError('provider-error', 'late failure', true) });
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => { unhandled.push(reason); };
    process.on('unhandledRejection', record);
    try {
      const accepted = await generate(f, ready);
      assert.equal(await within(f.process(), 5000, 'timed-out attempt'), true);
      f.release();
      await delay(100);
      assert.deepEqual(unhandled, [], 'The late provider failure is handled');
      assert.equal((await jobRow(accepted.id)).status, 'FAILED_RETRYABLE');
    } finally { process.off('unhandledRejection', record); }
  });

  // CS-MVP-012 — generic cancellation and the claim/cancel race
  it('[CS-MVP-012] RUNNING Script work is not cancellable and the result is preserved', async t => {
    const f = await controlled(t, { gated: true }), ready = await readyProject();
    const accepted = await generate(f, ready), work = f.process();
    await within(f.called(), 5000, 'provider invocation');
    const cancel = await f.app.inject({ method: 'POST', url: '/api/v1/jobs/' + accepted.id + '/cancel', headers: auth });
    assert.equal(cancel.statusCode, 409); assert.equal(cancel.json().code, 'JOB_NOT_CANCELLABLE');
    f.release(); await work;
    assert.equal((await jobRow(accepted.id)).status, 'SUCCEEDED');
  });
  it('[CS-MVP-012] a concurrent claim and cancel resolve to exactly one outcome', async t => {
    const f = await controlled(t), ready = await readyProject(), accepted = await generate(f, ready);
    const [claimed, cancel] = await Promise.all([f.process(),
      f.app.inject({ method: 'POST', url: '/api/v1/jobs/' + accepted.id + '/cancel', headers: auth })]);
    const job = await jobRow(accepted.id), runs = await runRows(accepted.id);
    if (cancel.statusCode === 200) {
      assert.equal(job.status, 'CANCELLED'); assert.equal(runs.length, 0); assert.equal(f.calls.length, 0);
      assert.equal(claimed, false);
    } else {
      assert.equal(cancel.json().code, 'JOB_NOT_CANCELLABLE');
      assert.equal(job.status, 'SUCCEEDED'); assert.equal(runs.length, 1);
    }
  });

  // CS-MVP-013 — the upstream gate is decided inside the project lock
  it('[CS-MVP-013] generation and a changed Setup approval serialize on the project lock', async t => {
    const f = await controlled(t), ready = await readyProject();
    const draft = await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, setupBody('Concurrent'));
    const [accepted, confirmed] = await observedProjectLock(ready.project.id, () => Promise.all([
      f.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
        payload: {}, headers: { ...auth, 'idempotency-key': randomUUID() } }),
      f.app.inject({ method: 'POST', url: '/api/v1/creative-setups/' + draft.id + '/confirm', headers: auth }),
    ]), 2);
    // Exactly one order wins the lock. A new approved Setup invalidates the selected Angle (it belongs to
    // the old Setup), so generation after it has no current Angle; generation first blocks the change.
    const scriptJobs = await database.pool.query("select id from jobs where project_id=$1 and job_type='CONTROL_SCRIPT'", [ready.project.id]);
    if (confirmed.statusCode === 200) {
      assert.equal(accepted.statusCode, 409, 'Confirmation first: ' + accepted.body);
      assert.equal(accepted.json().code, 'CREATIVE_ANGLE_NOT_CONFIRMED');
      assert.equal(scriptJobs.rowCount, 0);
    } else {
      assert.equal(confirmed.statusCode, 409, 'Generation first: ' + confirmed.body);
      assert.equal(confirmed.json().code, 'SCRIPT_GENERATION_ACTIVE');
      assert.equal(accepted.statusCode, 202, accepted.body);
      assert.equal((await jobRow(String(accepted.json().jobId))).payload.input.setup.id, ready.setup.id);
      assert.equal(scriptJobs.rowCount, 1);
    }
  });
  // The lock holder commits a QUEUED Script Job while the confirmation waits. Only a gate that rereads
  // Script activity after acquiring the project lock can observe it; a pre-lock check would return 200.
  for (const target of ['profile', 'setup'] as const) {
    it('[CS-MVP-013] ' + target + ' approval rereads Script activity after acquiring the project lock', async () => {
      const ready = await readyProject();
      let url: string;
      if (target === 'profile') {
        await assembled.service.startGeneration(owners[0], ready.product.id, randomUUID(), {});
        assert.equal(await assembled.service.processNext(), true);
        url = '/api/v1/product-profiles/' + (await assembled.service.getState(owners[0], ready.project.id)).profile!.id + '/confirm';
      } else {
        url = '/api/v1/creative-setups/' + (await assembled.creativeSetupService!.saveSetup(owners[0], ready.project.id, setupBody('Locked'))).id + '/confirm';
      }
      const response = await observedProjectLock(ready.project.id,
        () => assembled.app.inject({ method: 'POST', url, headers: auth }), 1,
        async holder => { await holder.query(
          "insert into jobs (id, project_id, job_type, status, idempotency_key, payload, attempt, max_attempts, created_at, updated_at) "
          + "values ($1, $2, 'CONTROL_SCRIPT', 'QUEUED', $3, '{}'::jsonb, 0, 3, now(), now())",
          [randomUUID(), ready.project.id, 'lock-' + randomUUID()]); });
      assert.equal(response.statusCode, 409, 'BEHAVIORAL_RED: gate must run under the project lock: ' + response.body);
      assert.equal(response.json().code, 'SCRIPT_GENERATION_ACTIVE');
    });
  }

  // CS-MVP-014 — SQL faults roll back; concurrent commands have one winner
  it('[CS-MVP-014] a scene write fault rolls back publication; nothing partial is visible', async t => {
    const f = await controlled(t), ready = await readyProject();
    await scopedFault(t, 'script_scenes', 'true');
    const accepted = await generate(f, ready);
    await f.process().catch(() => undefined);
    const physical = await rows(ready.project.id), job = await jobRow(accepted.id);
    assert.equal(physical.scripts!.length, 0); assert.equal(physical.scenes!.length, 0);
    assert.notEqual(job.status, 'SUCCEEDED');
    assert.equal(job.result, null);
  });
  it('[CS-MVP-014] a confirmation fault preserves the old approval and the new draft exactly', async t => {
    const f = await controlled(t), ready = await readyProject(), { script } = await succeeded(f, ready);
    const confirmed = await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + script.id + '/confirm',
      headers: auth, payload: { expectedRevision: script.revision } });
    assert.equal(confirmed.statusCode, 200, confirmed.body);
    const fork = await f.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id, headers: auth,
      payload: { expectedRevision: script.revision, title: 'Fork', scenes: script.content.scenes } });
    assert.equal(fork.statusCode, 200, fork.body);
    const before = await rows(ready.project.id);
    await scopedFault(t, 'scripts', "new.status = 'confirmed'");
    const failed = await f.app.inject({ method: 'POST', url: '/api/v1/control-scripts/' + fork.json().id + '/confirm',
      headers: auth, payload: { expectedRevision: 1 } });
    assert.equal(failed.statusCode, 500); assert.equal(failed.json().code, 'INTERNAL_ERROR');
    assert.deepEqual(await rows(ready.project.id), before);
  });
  it('[CS-MVP-014] concurrent saves with the same revision have one winner and one revision conflict', async t => {
    const f = await controlled(t), ready = await readyProject(), { script } = await succeeded(f, ready);
    const edit = (title: string) => f.app.inject({ method: 'PUT', url: '/api/v1/control-scripts/' + script.id, headers: auth,
      payload: { expectedRevision: script.revision, title, scenes: script.content.scenes } });
    const results = await observedProjectLock(ready.project.id, () => Promise.all([edit('A'), edit('B')]), 2);
    assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);
    assert.equal(results.find(r => r.statusCode === 409)!.json().code, 'SCRIPT_REVISION_CONFLICT');
    assert.equal((await scriptState(f, ready)).script?.revision, script.revision + 1);
  });
  it('[CS-MVP-014] concurrent generations with different keys allocate exactly one Job', async t => {
    const f = await controlled(t), ready = await readyProject();
    const start = () => f.app.inject({ method: 'POST', url: '/api/v1/projects/' + ready.project.id + '/control-scripts/generate',
      payload: {}, headers: { ...auth, 'idempotency-key': randomUUID() } });
    const results = await observedProjectLock(ready.project.id, () => Promise.all([start(), start()]), 2);
    assert.deepEqual(results.map(r => r.statusCode).sort(), [202, 409]);
    assert.equal(results.find(r => r.statusCode === 409)!.json().code, 'SCRIPT_GENERATION_ACTIVE');
    assert.equal((await rows(ready.project.id)).jobs!.filter(j => (j as { job_type: string }).job_type === 'CONTROL_SCRIPT').length, 1);
  });

  // CS-MVP-015 — single-instance non-overlapping restart
  it('[CS-MVP-015] restart recovery closes interrupted work without resend, false success or synthetic run', async t => {
    const crashed = await controlled(t, { gated: true }), ready = await readyProject();
    const accepted = await generate(crashed, ready), work = crashed.process();
    await within(crashed.called(), 5000, 'provider invocation');
    const restarted = await controlled(t);
    assert.equal(await restarted.worker.recoverInterruptedJobs(), 1);
    const job = await jobRow(accepted.id), runs = await runRows(accepted.id);
    assert.equal(job.status, 'FAILED_RETRYABLE'); assert.equal(job.error_code, 'WORKER_INTERRUPTED');
    assert.deepEqual(runs.map(r => r.status), ['failed']);
    assert.equal(restarted.calls.length, 0, 'Recovery never calls AI again');
    crashed.release(); await work.catch(() => undefined);
    assert.equal((await rows(ready.project.id)).scripts!.length, 0, 'The interrupted attempt cannot publish late');
    assert.equal((await jobRow(accepted.id)).status, 'FAILED_RETRYABLE');
  });
  it('[CS-MVP-015] recovery preserves committed success and fails an associated-run-less Job closed', async t => {
    const f = await controlled(t), ready = await readyProject(), { accepted, script } = await succeeded(f, ready);
    const other = await readyProject();
    const orphan = await generate(f, other);
    await database.pool.query("update jobs set status='RUNNING', attempt=1, started_at=now() where id=$1", [orphan.id]);
    const restarted = await controlled(t);
    await restarted.worker.recoverInterruptedJobs();
    assert.equal((await jobRow(accepted.id)).status, 'SUCCEEDED');
    assert.equal((await scriptState(f, ready)).script?.id, script.id);
    const closed = await jobRow(orphan.id);
    assert.notEqual(closed.status, 'RUNNING');
    assert.equal((await runRows(orphan.id)).length, 0, 'No synthetic run is created');
    assert.equal(restarted.calls.length, 0);
  });
});
