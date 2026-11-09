import { createReadStream } from 'node:fs';
import { access, lstat, mkdir, mkdtemp, readFile, realpath, readdir, rm, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { parseEnv } from 'node:util';
import react from '@vitejs/plugin-react';
import { build, preview } from 'vite';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eligibleAngleTypes } from '../../ai/capabilities/creative-angle-generation';
import { DeterministicControlScriptProvider, type ControlScriptInput } from '../../ai/capabilities/control-script-generation';
import type { CreativeAngleInput } from '../../ai/capabilities/creative-angle-real';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { startBackend } from '../../server/src/app/bootstrap/start-backend';
import { createBudgetedQwenFetch } from './qwen-live-budget';
import { createQwenDiagnosticTransport, type ScriptDiagnostic } from './qwen-live-diagnostics';

const token = 'recut-qwen-e2e-loopback-token-2026';
const mode = process.env.RECUT_QWEN_E2E_MODE;
const retryMode = mode === 'child-script-retry';
const retry02Mode = mode === 'child-script-retry-02';
const newScriptMode = mode === 'child-script-new';
const diagnosticMode = mode === 'diagnostic-mock' || mode === 'diagnostic-live' || mode === 'diagnostic-live-03';
const childMode = mode === 'child-live' || retryMode || retry02Mode || newScriptMode;
const liveMode = mode === 'live' || mode === 'diagnostic-live' || mode === 'diagnostic-live-03' || childMode;
const stages = ['product', 'angle', 'script'] as const;
const originalFetch = globalThis.fetch;
let container: StartedPostgreSqlContainer | undefined;
let backend: Awaited<ReturnType<typeof startBackend>> | undefined;
let frontend: Awaited<ReturnType<typeof preview>> | undefined;
let bundleDirectory: string | undefined;
let budgetDirectory: string | undefined;
let closing: Promise<void> | undefined;
let scriptDiagnostic: ScriptDiagnostic = { category: 'unavailable', reasons: [] };

async function keyFromEnvironment(): Promise<string> {
  const inherited = process.env.XKIRO_API_KEY?.trim();
  if (inherited) return inherited;
  const lines = createInterface({ input: createReadStream('.env', { encoding: 'utf8' }), crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!/^\s*(?:export\s+)?XKIRO_API_KEY\s*=/.test(line)) continue;
      const key = (parseEnv(line) as Record<string, string>).XKIRO_API_KEY?.trim();
      if (key) return key;
    }
  } finally { lines.close(); }
  throw new Error('Qwen key is not configured.');
}

async function exists(file: string) {
  try { await access(file); return true; }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

async function childBranchConnection(settings: Record<string, string | undefined>): Promise<string> {
  const connectionString = settings.DATABASE_URL;
  if (!connectionString || settings.AUTH_MODE !== 'dev' || settings.VITE_AUTH_MODE !== 'dev'
    || settings.RECUT_AI_PROVIDER !== 'qwen' || settings.RECUT_ANGLE_PROVIDER !== 'qwen'
    || settings.RECUT_SCRIPT_PROVIDER !== 'qwen') throw new Error('Child-branch configuration is incomplete.');
  const target = new URL(connectionString);
  if (target.protocol !== 'postgresql:' || !target.hostname.endsWith('.neon.tech')
    || !target.hostname.includes('-pooler.')
    || target.hostname === 'ep-noisy-snow-b36io6e9-pooler.c-4.ap-southeast-1.aws.neon.tech'
    || target.pathname !== '/neondb' || !['require', 'verify-full'].includes(target.searchParams.get('sslmode') ?? ''))
    throw new Error('Refusing a non-isolated child-branch database target.');
  const database = createDatabaseContext({ connectionString, poolMax: 2, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
  try {
    const client = await database.pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      const result = await client.query<{ owner: boolean }>(
        'select exists(select 1 from users where id = $1) as owner',
        ['00000000-0000-4000-8000-000000000001']);
      const pending = await client.query<{ id: string; project_id: string; job_type: string; status: string;
        attempt: number; error_code: string | null }>(
        "select id, project_id, job_type, status, attempt, error_code from jobs "
        + "where status in ('QUEUED','RUNNING','FAILED_RETRYABLE')");
      if (!result.rows[0]?.owner) throw new Error('Child branch has no dev owner.');
      if (newScriptMode) {
        if (pending.rows.length !== 0) throw new Error('Child branch has pending work.');
        const state = await client.query<{ owner_user_id: string; status: string; selected: number;
          scripts: number; qwen_successes: number; script_jobs: number;
          last_status: string; last_attempt: number; last_error: string | null }>(
          "select p.owner_user_id, p.status, "
          + "(select count(*)::int from creative_angles a where a.project_id=p.id and a.status='selected') as selected, "
          + "(select count(*)::int from scripts s where s.project_id=p.id) as scripts, "
          + "(select count(*)::int from ai_runs r where r.project_id=p.id and r.provider='xkiro-qwen' "
          + "and r.status='succeeded' and r.capability in ('product-intelligence','creative-angle-generation')) as qwen_successes, "
          + "(select count(*)::int from jobs j where j.project_id=p.id and j.job_type='CONTROL_SCRIPT') as script_jobs, "
          + "last_job.status as last_status, last_job.attempt as last_attempt, last_job.error_code as last_error "
          + "from projects p left join lateral (select status, attempt, error_code from jobs j "
          + "where j.project_id=p.id and j.job_type='CONTROL_SCRIPT' order by created_at desc, id desc limit 1) last_job on true "
          + 'where p.id=$1', ['7220aef3-42c7-4917-81e4-d349c7c55091']);
        const ready = state.rows[0];
        if (ready?.owner_user_id !== '00000000-0000-4000-8000-000000000001'
          || ready.status !== 'ANGLE_SELECTED' || ready.selected !== 1 || ready.scripts !== 0
          || ready.qwen_successes !== 2 || ready.script_jobs !== 1
          || ready.last_status !== 'FAILED_FINAL' || ready.last_attempt !== 2
          || ready.last_error !== 'AI_SCRIPT_OUTPUT_INVALID')
          throw new Error('The approved project is not ready for a new Script Job.');
      } else if (retryMode || retry02Mode) {
        const only = pending.rows[0];
        if (pending.rows.length !== 1 || only.project_id !== '7220aef3-42c7-4917-81e4-d349c7c55091'
          || retry02Mode && only.id !== '0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1'
          || only.job_type !== 'CONTROL_SCRIPT' || only.status !== 'FAILED_RETRYABLE'
          || only.attempt !== 1 || only.error_code !== 'AI_PROVIDER_ERROR')
          throw new Error('The approved Script Job is not the only retryable work.');
        const state = await client.query<{ status: string; selected: number; scripts: number; qwen_successes: number }>(
          "select p.status, "
          + "(select count(*)::int from creative_angles a where a.project_id=p.id and a.status='selected') as selected, "
          + "(select count(*)::int from scripts s where s.project_id=p.id) as scripts, "
          + "(select count(*)::int from ai_runs r where r.project_id=p.id and r.provider='xkiro-qwen' "
          + "and r.status='succeeded' and r.capability in ('product-intelligence','creative-angle-generation')) as qwen_successes "
          + 'from projects p where p.id=$1', [only.project_id]);
        const ready = state.rows[0];
        if (ready?.status !== 'ANGLE_SELECTED' || ready.selected !== 1 || ready.scripts !== 0
          || ready.qwen_successes !== 2) throw new Error('The approved project is not ready for Script retry.');
      } else if (pending.rows.length !== 0) {
        throw new Error('Child branch has pending work.');
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally { await database.close(); }
  return connectionString;
}

async function ownedDirectory(directory: string, prefix: string) {
  const root = await realpath(tmpdir()), target = path.resolve(directory), stat = await lstat(target);
  if (path.dirname(target) !== root || !path.basename(target).startsWith(prefix)
    || !stat.isDirectory() || stat.isSymbolicLink() || await realpath(target) !== target)
    throw new Error('Unexpected temporary directory.');
}

async function close() {
  if (!closing) closing = (async () => {
    const failures: unknown[] = [];
    try { await frontend?.close(); } catch (error) { failures.push(error); }
    try { await backend?.close(); } catch (error) { failures.push(error); }
    globalThis.fetch = originalFetch;
    try { await container?.stop(); } catch (error) { failures.push(error); }
    if (failures.length) throw failures[0];
    if (budgetDirectory && !liveMode) {
      await ownedDirectory(budgetDirectory, 'recut-qwen-mock-e2e-budget-');
      for (const name of await readdir(budgetDirectory)) {
        if (!/^(product|angle|script)\.claim$/.test(name)) throw new Error('Unexpected mock budget file.');
        await unlink(path.join(budgetDirectory, name));
      }
      await rmdir(budgetDirectory);
    }
    if (bundleDirectory) {
      await ownedDirectory(bundleDirectory, 'recut-qwen-e2e-bundle-');
      await rm(bundleDirectory, { recursive: true });
    }
  })();
  return closing;
}

async function mockedTransport(_input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
  const system = body.messages[0].content;
  const supplied = JSON.parse(body.messages[1].content) as unknown;
  let content: unknown;
  if (system.startsWith('You analyze a Beauty/Skincare product brief.')) content = { uspIndices: [0, 1] };
  else if (system.startsWith('Select exactly three distinct eligible template types'))
    content = { angleTypes: eligibleAngleTypes(supplied as CreativeAngleInput).slice(0, 3) };
  else if (system.includes('Return only the ControlScriptContent JSON object.'))
    content = (await new DeterministicControlScriptProvider().generate(supplied as ControlScriptInput)).content;
  else throw new Error('Unexpected mocked provider request.');
  return new Response(JSON.stringify({ id: 'offline-qwen-e2e', object: 'chat.completion', created: 1,
    model: 'qwen/qwen3.8-omni-flash:free', choices: [{ index: 0,
      message: { role: 'assistant', content: JSON.stringify(content) }, finish_reason: 'stop' }] }),
  { status: 200, headers: { 'content-type': 'application/json' } });
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  void close().then(() => process.exit(0), () => process.exit(1));
  setTimeout(() => process.exit(1), 5000).unref();
});

try {
  if (!['mock', 'live', 'diagnostic-mock', 'diagnostic-live', 'diagnostic-live-03', 'child-live',
    'child-script-retry', 'child-script-retry-02', 'child-script-new'].includes(mode ?? ''))
    throw new Error('Explicit Qwen E2E mode is required.');
  if (mode === 'live' && process.env.RECUT_QWEN_LIVE_ACK !== 'one-request-per-stage')
    throw new Error('Explicit bounded live acknowledgement is required.');
  if (mode === 'diagnostic-live' && process.env.RECUT_QWEN_DIAGNOSTIC_ACK !== 'one-script-request-approved')
    throw new Error('Explicit Script diagnostic acknowledgement is required.');
  if (mode === 'diagnostic-live-03' && process.env.RECUT_QWEN_DIAGNOSTIC_ACK !== 'one-script-request-approved-03')
    throw new Error('Explicit Script diagnostic acknowledgement is required.');
  if (mode === 'child-live' && process.env.RECUT_QWEN_CHILD_ACK !== 'three-stage-child-branch-approved')
    throw new Error('Explicit child-branch live acknowledgement is required.');
  if (retryMode && process.env.RECUT_QWEN_CHILD_RETRY_ACK !== 'one-script-retry-approved')
    throw new Error('Explicit child-branch Script retry acknowledgement is required.');
  if (retry02Mode && process.env.RECUT_QWEN_CHILD_RETRY02_ACK !== 'one-script-retry-02-approved')
    throw new Error('Explicit child-branch Script retry-02 acknowledgement is required.');
  if (newScriptMode && process.env.RECUT_QWEN_CHILD_NEW_ACK !== 'one-new-script-request-approved')
    throw new Error('Explicit child-branch new Script acknowledgement is required.');
  const childSettings = childMode
    ? parseEnv(await readFile('.env', 'utf8')) as Record<string, string> : undefined;
  const key = childMode ? childSettings?.XKIRO_API_KEY?.trim()
    : liveMode ? await keyFromEnvironment() : 'offline-qwen-e2e-only';
  if (!key) throw new Error('Qwen key is not configured.');
  const childConnectionString = childSettings ? await childBranchConnection(childSettings) : undefined;
  const temp = await realpath(tmpdir());
  if (liveMode) {
    const budgetName = retry02Mode ? 'recut-qwen-child-script-retry-02-budget'
      : newScriptMode ? 'recut-qwen-child-script-new-01-budget'
      : retryMode ? 'recut-qwen-child-script-retry-01-budget'
      : childMode ? 'recut-qwen-child-p1-01-budget'
      : mode === 'diagnostic-live-03' ? 'recut-qwen-script-diagnostic-03-budget'
      : diagnosticMode ? 'recut-qwen-script-diagnostic-01-budget' : 'recut-qwen-live-e2e-01-budget';
    budgetDirectory = path.join(temp, budgetName);
    try { await mkdir(budgetDirectory, { mode: 0o700 }); }
    catch (error) {
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST')) throw error;
    }
    await ownedDirectory(budgetDirectory, budgetName);
    if ((await Promise.all(stages.map(stage => exists(path.join(budgetDirectory!, `${stage}.claim`))))).some(Boolean))
      throw new Error('This task live budget has already been used.');
  } else budgetDirectory = await mkdtemp(path.join(temp, 'recut-qwen-mock-e2e-budget-'));
  bundleDirectory = await mkdtemp(path.join(temp, 'recut-qwen-e2e-bundle-'));
  await build({ configFile: false, envFile: false, plugins: [react()],
    resolve: { alias: { '@': path.resolve('src') } },
    define: { 'import.meta.env.VITE_AUTH_MODE': JSON.stringify('dev') },
    build: { outDir: bundleDirectory, emptyOutDir: false }, logLevel: 'warn' });
  if (!childMode) {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_qwen_e2e_test').withUsername('recut_test')
      .withPassword('qwen-e2e-owned-test-only').start();
  }
  const connectionString = childConnectionString ?? container!.getConnectionUri();
  if (!childMode) {
    const target = new URL(connectionString);
    if (!['localhost', '127.0.0.1'].includes(target.hostname) || target.pathname !== '/recut_qwen_e2e_test')
      throw new Error('Refusing a non-owned E2E database target.');
    const migration = createDatabaseContext({ connectionString, poolMax: 3, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
    try { await migrateDatabase(migration); } finally { await migration.close(); }
  }
  globalThis.fetch = createBudgetedQwenFetch({ directory: budgetDirectory, enabled: true,
    ...(diagnosticMode || retryMode || retry02Mode || newScriptMode ? { allowedStages: ['script'] } : {}),
    transport: createQwenDiagnosticTransport(liveMode ? originalFetch : mockedTransport,
      diagnostic => { scriptDiagnostic = diagnostic; }) });
  backend = await startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token,
    DATABASE_URL: connectionString, PORT: '39831', NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
    RECUT_AI_PROVIDER: diagnosticMode || retryMode || retry02Mode || newScriptMode ? 'fake' : 'qwen',
    RECUT_ANGLE_PROVIDER: diagnosticMode || retryMode || retry02Mode || newScriptMode ? 'fake' : 'qwen',
    RECUT_SCRIPT_PROVIDER: 'qwen', XKIRO_API_KEY: key,
    DATABASE_POOL_MAX: '5', DATABASE_IDLE_TIMEOUT_MS: '5000', DATABASE_STATEMENT_TIMEOUT_MS: '20000' } });
  frontend = await preview({ configFile: false, envFile: false, plugins: [{
    name: 'owned-qwen-e2e-control',
    configurePreviewServer(server) {
      server.middlewares.use('/__e2e/identity', (_request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ purpose: childMode ? 'QWEN-CHILD-P1-01' : 'QWEN-LIVE-E2E-01',
          database: childMode ? 'isolated-child-branch' : 'owned-container', mode }));
      });
      server.middlewares.use('/__e2e/budget', async (_request, response) => {
        const used = Object.fromEntries(await Promise.all(stages.map(async stage =>
          [stage, await exists(path.join(budgetDirectory!, `${stage}.claim`))])));
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ mode, used }));
      });
      server.middlewares.use('/__e2e/script-diagnostic', (_request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify(scriptDiagnostic));
      });
      server.middlewares.use('/__e2e/shutdown', (request, response) => {
        if (request.method !== 'POST' || request.headers['x-recut-test-token'] !== token || !bundleDirectory) {
          response.statusCode = 403; response.end(); return;
        }
        response.setHeader('Content-Type', 'application/json');
        response.setHeader('Connection', 'close');
        response.end(JSON.stringify({ bundle: path.basename(bundleDirectory) }));
        setImmediate(() => { void close().then(() => process.exit(0), () => process.exit(1)); });
      });
    },
  }], build: { outDir: bundleDirectory },
    preview: { host: '127.0.0.1', port: 4183, strictPort: true, proxy: { '/api': {
      target: 'http://127.0.0.1:39831', changeOrigin: true,
      configure(proxy) { proxy.on('proxyReq', request => request.setHeader('Authorization', `Bearer ${token}`)); },
    } } },
  });
  console.log(`Owned Qwen E2E ready (${mode}); no provider request made during startup.`);
} catch {
  try { await close(); } catch { /* Report only the safe setup failure below. */ }
  console.error('Qwen E2E setup failed; check its mode, budget, key, Docker and local ports.');
  process.exitCode = 1;
}
