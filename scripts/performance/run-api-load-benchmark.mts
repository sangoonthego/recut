import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { describeDatabase } from '../../server/src/infrastructure/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

const directory = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);

const PROTECTED_NEON_ENDPOINTS = ['ep-noisy-snow-b36io6e9'];

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[token] = 'true';
      } else {
        args[token] = next;
        i++;
      }
    }
  }
  return args;
}

const flags = parseArgs(process.argv.slice(2));
const mode = flags['--mode']; // inspect | smoke | run
const scenarioId = flags['--scenario'] ?? (mode === 'smoke' ? 'SMOKE' : 'PT-01');
const target = flags['--target'] ?? 'local-docker'; // local-docker | neon-branch
const k6Bin = flags['--k6'] ?? 'C:\\Program Files\\k6\\k6.exe';
const dashboard = flags['--dashboard'] !== 'false';
const poolMax = Number(flags['--pool-max'] ?? process.env.DATABASE_POOL_MAX ?? '20');
const outputDirFlag = flags['--output-dir'];

if (!['inspect', 'smoke', 'run'].includes(mode ?? '')
  || !['local-docker', 'neon-branch'].includes(target)
  || !isAbsolute(k6Bin)
  || !Number.isSafeInteger(poolMax) || poolMax < 1 || poolMax > 100) {
  console.error(
    'Usage: node --import tsx scripts/performance/run-api-load-benchmark.mts '
    + '--mode <inspect|smoke|run> [--scenario PT-01|PT-02|PT-03|PT-04|SMOKE] '
    + '[--target local-docker|neon-branch] [--k6 <absolute k6.exe>] [--pool-max 20] [--dashboard true|false]',
  );
  process.exit(2);
}

const configPath = join(directory, 'api-load-benchmark.config.json');
const scriptPath = join(directory, 'api-load-benchmark.js');
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const scenario = config.scenarios[scenarioId];
if (!scenario) {
  console.error(`Unknown scenario "${scenarioId}". Valid scenarios: ${Object.keys(config.scenarios).join(', ')}`);
  process.exit(2);
}

const origin = config.defaults.targetOrigin as string;
const portNumber = Number(new URL(origin).port || 4313);
const dockerPipe = 'npipe:////./pipe/dockerDesktopLinuxEngine';
const image = 'pgvector/pgvector:0.8.6-pg18-bookworm';
const dbName = 'recut_api_load_test';
const runId = randomBytes(16).toString('hex');
const token = randomBytes(24).toString('hex');
const containerName = `recut-load-${runId.slice(0, 16)}`;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const evidence = outputDirFlag
  ? (mkdirSync(outputDirFlag, { recursive: true }), outputDirFlag)
  : mkdtempSync(join(tmpdir(), `recut-api-load-${scenarioId}-${stamp}-`));
const k6ConfigFile = join(evidence, 'k6-defaults.json');
const dashboardFile = join(evidence, `k6-${scenarioId}-dashboard.html`);

console.log(`Evidence directory: ${evidence}`);

function localCommand(command: string, args: string[], env = process.env): string {
  return execFileSync(command, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 }).trim();
}

function dockerCommand(args: string[], env = process.env): string {
  return localCommand('docker', ['--host', dockerPipe, ...args], env);
}

type Backend = Awaited<ReturnType<typeof composeApp>>;

function assertUuid(value: unknown, label: string): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)) {
    throw new Error(`Fixture ${label} did not return a UUID.`);
  }
  return value;
}

async function seedVuFixture(backend: Backend, vuNumber: number) {
  const prefix = `perf-load-${runId.slice(0, 12)}-vu${vuNumber}`;
  async function req(method: 'POST' | 'PUT' | 'GET', url: string, expected: number | number[], payload?: object) {
    const res = await backend.app.inject({
      method,
      url,
      payload,
      headers: {
        authorization: `Bearer ${token}`,
        'idempotency-key': `${prefix}-${method}-${url.replace(/[^a-zA-Z0-9]/g, '').slice(-24)}`,
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
      },
    });
    const allowed = Array.isArray(expected) ? expected : [expected];
    if (!allowed.includes(res.statusCode)) {
      throw new Error(`Fixture ${method} ${url} returned HTTP ${res.statusCode}`);
    }
    return res.json();
  }

  const project = await req('POST', '/api/v1/projects', 201, { name: prefix });
  const projectId = assertUuid(project.id, 'project');

  const product = await req('PUT', `/api/v1/projects/${projectId}/product`, 200, config.fixtures.productInput);
  const productId = assertUuid(product.id, 'product');

  const job = await req('POST', `/api/v1/products/${productId}/product-profile-jobs`, 202, {});
  const jobId = assertUuid(job.jobId, 'job');
  const worker = backend.composition.workers.find(w => w.jobType === 'PRODUCT_PROFILE');
  if (!worker || job.simulated !== true) {
    throw new Error('Mock PRODUCT_PROFILE worker is unavailable.');
  }
  let completedJob = await req('GET', `/api/v1/jobs/${jobId}`, 200);
  for (let i = 0; i < 500 && completedJob.state !== 'SUCCEEDED'; i++) {
    const processed = await worker.processNext();
    completedJob = await req('GET', `/api/v1/jobs/${jobId}`, 200);
    if (!processed) break;
  }
  if (completedJob.state !== 'SUCCEEDED' || completedJob.result?.kind !== 'PRODUCT_PROFILE') {
    throw new Error(`Fixture Product Profile job did not reach SUCCEEDED (state=${completedJob.state}).`);
  }
  const profileId = assertUuid(completedJob.result.id, 'profile');
  const confirmed = await req('POST', `/api/v1/product-profiles/${profileId}/confirm`, 200, {});
  if (confirmed.status !== 'approved') {
    throw new Error('Fixture Product Profile was not approved.');
  }

  await req('PUT', `/api/v1/projects/${projectId}/creative-setup`, 200, config.fixtures.creativeSetupInput);
  await req('PUT', `/api/v1/projects/${projectId}/design-campaign`, [200, 201], {});

  return { projectId, productId, jobId };
}

const metadata: Record<string, unknown> = {
  benchmarkId: config.benchmarkId,
  runId,
  mode,
  scenarioId,
  target,
  poolMax,
  dashboardEnabled: dashboard,
  startedUtc: new Date().toISOString(),
  targetOrigin: origin,
};

let containerId: string | undefined;
let backend: Backend | undefined;
let database: ReturnType<typeof createDatabaseContext> | undefined;
let stage = 'init';
let exitCode = 1;

try {
  metadata.gitSha = localCommand('git', ['rev-parse', 'HEAD']);
  metadata.harnessSha256 = Object.fromEntries(
    [configPath, scriptPath, fileURLToPath(import.meta.url)].map(f => [
      f,
      createHash('sha256').update(readFileSync(f)).digest('hex'),
    ]),
  );

  writeFileSync(k6ConfigFile, '{}');

  const k6Env: NodeJS.ProcessEnv = {
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    RECUT_PERF_CONFIG: configPath,
    RECUT_PERF_SCENARIO: scenarioId,
    RECUT_PERF_ORIGIN: origin,
    RECUT_PERF_VUS: String(scenario.vus),
    RECUT_PERF_DURATION_SECONDS: String(scenario.durationSeconds),
    K6_NO_USAGE_REPORT: 'true',
    K6_NO_COLOR: 'true',
  };

  if (mode !== 'inspect' && dashboard) {
    Object.assign(k6Env, {
      K6_WEB_DASHBOARD: 'true',
      K6_WEB_DASHBOARD_PORT: '-1',
      K6_WEB_DASHBOARD_HOST: '127.0.0.1',
      K6_WEB_DASHBOARD_OPEN: 'false',
      K6_WEB_DASHBOARD_PERIOD: '1s',
      K6_WEB_DASHBOARD_EXPORT: dashboardFile,
    });
  }

  stage = 'k6 version';
  metadata.k6Version = localCommand(k6Bin, ['version'], k6Env);

  const common = ['--config', k6ConfigFile, '--include-system-env-vars=true', '--no-color'];
  const k6Args = mode === 'inspect'
    ? ['inspect', ...common, scriptPath]
    : [
        'run',
        ...common,
        '--no-usage-report',
        '--out', `json=${join(evidence, 'raw.ndjson')}`,
        '--summary-export', join(evidence, 'summary.json'),
        scriptPath,
      ];
  metadata.k6Command = [k6Bin, ...k6Args];

  if (mode !== 'inspect') {
    let connectionString: string;
    if (target === 'local-docker') {
      stage = 'docker preflight';
      metadata.dockerVersion = dockerCommand(['info', '--format', '{{.ServerVersion}} {{.OSType}}']);
      stage = 'ephemeral postgres startup';
      const password = randomBytes(24).toString('hex');
      const started = dockerCommand([
        'run', '--detach', '--rm', '--name', containerName,
        '--publish', '127.0.0.1::5432',
        '--env', 'POSTGRES_PASSWORD',
        '--env', `POSTGRES_DB=${dbName}`,
        image,
      ], { ...process.env, POSTGRES_PASSWORD: password });
      if (!/^[a-f0-9]{64}$/.test(started)) throw new Error('Docker did not return a container ID.');
      containerId = started;
      const binding = dockerCommand(['port', containerId, '5432/tcp']);
      const boundPort = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1];
      if (!boundPort || ['5432', '54322'].includes(boundPort)) {
        throw new Error('Docker did not return an isolated ephemeral loopback port.');
      }
      connectionString = `postgres://postgres:${password}@127.0.0.1:${boundPort}/${dbName}`;
      metadata.databaseTarget = describeDatabase(connectionString);

      database = createDatabaseContext({
        connectionString,
        poolMax,
        idleTimeoutMs: 10_000,
        statementTimeoutMs: 15_000,
      });
      const deadline = Date.now() + 45_000;
      for (;;) {
        const probe = await database.pool.query<{ name: string }>('select current_database() as name').catch(() => undefined);
        if (probe?.rows[0]?.name === dbName) break;
        if (Date.now() >= deadline) throw new Error('Ephemeral PostgreSQL did not become ready in time.');
        await delay(500);
      }
      stage = 'ephemeral postgres migrate';
      await migrateDatabase(database);
    } else {
      stage = 'neon test branch validation';
      const neonUrl = process.env.RECUT_PERF_DATABASE_URL?.trim();
      if (!neonUrl) {
        throw new Error(
          'Set RECUT_PERF_DATABASE_URL to a dedicated Neon test branch connection string. '
          + 'Do NOT point load tests at .env shared-dev.',
        );
      }
      const parsed = new URL(neonUrl);
      if (PROTECTED_NEON_ENDPOINTS.some(ep => parsed.hostname.includes(ep))) {
        throw new Error(
          `Refusing to run performance tests against protected Neon shared-dev endpoint (${parsed.hostname}). `
          + 'Create a dedicated Neon test branch first.',
        );
      }
      connectionString = neonUrl;
      metadata.databaseTarget = describeDatabase(connectionString);
      database = createDatabaseContext({
        connectionString,
        poolMax,
        idleTimeoutMs: 10_000,
        statementTimeoutMs: 15_000,
      });
      await database.check();
    }

    stage = 'isolated backend startup';
    backend = await composeApp({
      database,
      logger: false,
      env: {
        AUTH_MODE: 'dev',
        RECUT_DEV_TOKEN: token,
        NODE_ENV: 'test',
        PORT: String(portNumber),
        SWAGGER_ENABLED: 'false',
        RECUT_MEDIA_STORAGE: 'memory',
        RECUT_AI_PROVIDER: 'fake',
        RECUT_ANGLE_PROVIDER: 'fake',
        RECUT_SCRIPT_PROVIDER: 'fake',
        RECUT_DESIGN_WORKER_MODE: 'mock',
        RECUT_MANAGED_AI_ENABLED: 'false',
        RECUT_MANAGED_DESIGN_AI_ENABLED: 'false',
      },
    });
    backend.app.get('/__recut_perf_ready', async () => ({ runId }));
    await backend.app.listen({ host: '127.0.0.1', port: portNumber });

    stage = 'backend health check';
    const health = await fetch(`${origin}/api/v1/health`, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!health.ok || (await health.json()).mode !== 'postgresql') {
      throw new Error('Unexpected /api/v1/health response.');
    }
    metadata.healthStatus = health.status;

    stage = 'fixture provisioning';
    const fixtures = [];
    for (let vu = 1; vu <= scenario.vus; vu++) {
      fixtures.push(await seedVuFixture(backend, vu));
    }
    metadata.seededFixtureCount = fixtures.length;

    Object.assign(k6Env, {
      RECUT_PERF_RUN_ID: runId,
      RECUT_PERF_TOKEN: token,
      RECUT_PERF_FIXTURES: JSON.stringify(fixtures),
    });
  }

  stage = `k6 ${mode}`;
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  const result = await new Promise<number>((resolve, reject) => {
    const child = spawn(k6Bin, k6Args, { env: k6Env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', (chunk: Buffer) => {
      stdoutChunks.push(chunk);
      process.stdout.write(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk);
      process.stderr.write(chunk);
    });
    child.once('error', reject);
    child.once('close', (status, signal) => {
      metadata.k6Signal = signal;
      resolve(status ?? 1);
    });
  });

  if (mode === 'inspect') {
    writeFileSync(join(evidence, 'k6-inspect.json'), Buffer.concat(stdoutChunks));
  } else {
    writeFileSync(join(evidence, 'k6-stdout.log'), Buffer.concat(stdoutChunks));
    writeFileSync(join(evidence, 'k6-stderr.log'), Buffer.concat(stderrChunks));
  }
  metadata.k6ExitCode = result;
  exitCode = result;
} catch (error) {
  const safeMessage = (error as Error).message
    .replaceAll(token, '[REDACTED]')
    .replace(/\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[REDACTED_DATABASE_URL]');
  metadata.failure = { stage, message: safeMessage };
  console.error(`${stage}: ${safeMessage}`);
} finally {
  const teardownErrors: string[] = [];
  try { await backend?.app.close(); } catch { teardownErrors.push('backend'); }
  try { await database?.close(); } catch { teardownErrors.push('database'); }
  try { if (containerId) dockerCommand(['stop', containerId]); } catch { teardownErrors.push('ephemeral-postgres'); }
  if (teardownErrors.length > 0) {
    metadata.teardownErrors = teardownErrors;
    if (exitCode === 0) exitCode = 1;
  }
  metadata.exitCode = exitCode;
  metadata.endedUtc = new Date().toISOString();
  writeFileSync(join(evidence, 'run.json'), `${JSON.stringify(metadata, null, 2)}\n`);
}

process.exitCode = exitCode;
