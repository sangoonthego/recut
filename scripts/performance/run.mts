import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { validateContract } from '../../contracts/runtime';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

const directory = fileURLToPath(new URL('.', import.meta.url));
const root = fileURLToPath(new URL('../..', import.meta.url));
process.chdir(root);
const [mode, scenarioId, executable, workbookArg] = process.argv.slice(2);
if (!['inspect', 'run'].includes(mode) || !/^[a-z][a-z0-9-]{0,31}$/.test(scenarioId ?? '')
  || !executable || !isAbsolute(executable)) {
  console.error('Usage: node --import tsx scripts/performance/run.mts <inspect|run> <scenarioId> <absolute k6.exe> [workbook]');
  process.exit(2);
}

const workbook = workbookArg ?? join(directory, 'ReCut_Performance_Test_Data.xlsx');
const origin = 'http://127.0.0.1:4313';
const image = 'pgvector/pgvector:0.8.6-pg18-bookworm';
const docker = 'npipe:////./pipe/dockerDesktopLinuxEngine';
const dbName = 'recut_cs13_perf_test';
const runId = randomBytes(16).toString('hex');
const containerName = 'recut-cs13-' + runId;
const token = randomBytes(24).toString('hex');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const evidence = mkdtempSync(join(tmpdir(), 'recut-cs13-' + stamp + '-'));
const configPath = join(evidence, 'workload.json');
const k6Config = join(evidence, 'k6-defaults.json');
const script = join(directory, 'creative-setup-save.js');
const metadata: Record<string, unknown> = {
  runId, mode, scenarioId, startedUtc: new Date().toISOString(), databaseImage: image,
  target: origin, backendResourceMetrics: 'NOT AVAILABLE', databaseResourceMetrics: 'NOT AVAILABLE',
};
console.log('Evidence directory ' + evidence);

function localCommand(command: string, args: string[], env = process.env): string {
  return execFileSync(command, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 }).trim();
}

function dockerCommand(args: string[], env = process.env): string {
  return localCommand('docker', ['--host', docker, ...args], env);
}

type Backend = Awaited<ReturnType<typeof composeApp>>;
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)) {
    throw new Error('Fixture did not return a UUID.');
  }
  return value;
}

async function seedProject(backend: Backend, number: number): Promise<string> {
  const label = 'perf-' + runId + '-' + number;
  async function request(method: 'POST' | 'PUT' | 'GET', url: string, expected: number, payload?: object) {
    const result = await backend.app.inject({
      method, url, payload, headers: { authorization: 'Bearer ' + token, 'idempotency-key': label },
    });
    if (result.statusCode !== expected) {
      throw new Error('Fixture ' + method + ' ' + url + ' returned HTTP ' + result.statusCode);
    }
    return result.json();
  }

  const projectId = identifier((await request('POST', '/api/v1/projects', 201, { name: label })).id);
  const product = await request('PUT', '/api/v1/projects/' + projectId + '/product', 200, {
    name: 'CS-13 Test Cleanser', brand: 'ReCut Fixture', category: 'Skincare',
    description: 'Synthetic rinse-off cleanser used for local performance tests.',
  });
  const job = await request('POST', '/api/v1/products/' + identifier(product.id) + '/product-profile-jobs', 202, {});
  const worker = backend.composition.workers.find(item => item.jobType === 'PRODUCT_PROFILE');
  if (!worker || job.simulated !== true || !await worker.processNext()) {
    throw new Error('The deterministic fixture worker did not process the job.');
  }
  const completed = await request('GET', '/api/v1/jobs/' + identifier(job.jobId), 200);
  if (completed.state !== 'SUCCEEDED' || completed.result?.kind !== 'PRODUCT_PROFILE') {
    throw new Error('The deterministic fixture job did not produce a Product Profile.');
  }
  const profile = await request('POST', '/api/v1/product-profiles/' + identifier(completed.result.id) + '/confirm', 200, {});
  if (profile.status !== 'approved' || profile.projectId !== projectId) {
    throw new Error('The fixture Product Profile was not approved for this project.');
  }
  return projectId;
}

let containerId: string | undefined;
let backend: Backend | undefined;
let database: ReturnType<typeof createDatabaseContext> | undefined;
let stage = 'export';
let code = 1;
try {
  metadata.gitSha = localCommand('git', ['rev-parse', 'HEAD']);
  metadata.gitStatus = localCommand('git', ['status', '--short']);
  const diff = execFileSync('git', ['diff', '--binary', 'HEAD'], { stdio: ['ignore', 'pipe', 'pipe'] });
  metadata.trackedDiffSha256 = createHash('sha256').update(diff).digest('hex');
  metadata.harnessSha256 = Object.fromEntries(
    [script, join(directory, 'run.mts'), join(directory, 'export-workload.py'), workbook].map(file =>
      [file, createHash('sha256').update(readFileSync(file)).digest('hex')]),
  );
  const exportArgs = [join(directory, 'export-workload.py'), workbook, configPath];
  metadata.exportCommand = ['python', ...exportArgs];
  try {
    localCommand('python', exportArgs);
  } catch (error) {
    const failure = error as { stderr?: string; status?: number };
    metadata.exportExitCode = failure.status ?? null;
    throw new Error(failure.stderr?.trim() || 'Could not run the Excel exporter.');
  }
  metadata.exportExitCode = 0;
  const data = JSON.parse(readFileSync(configPath, 'utf8'));
  const scenario = data.scenarios[scenarioId];
  if (!scenario || scenario.targetUrl !== origin) throw new Error('Unknown scenario or unsafe target.');
  validateContract('CreativeSetupInput', data.requests[scenario.requestRef]);
  metadata.scenario = scenario;
  writeFileSync(k6Config, '{}', { flag: 'wx' });

  stage = 'k6 version';
  const k6Env: NodeJS.ProcessEnv = {
    SystemRoot: process.env.SystemRoot, TEMP: process.env.TEMP, TMP: process.env.TMP,
    RECUT_PERF_CONFIG: configPath, RECUT_PERF_SCENARIO: scenarioId,
  };
  metadata.k6Version = localCommand(executable, ['version'], k6Env);

  const common = ['--config', k6Config, '--include-system-env-vars=true', '--no-color'];
  const args = mode === 'inspect'
    ? ['inspect', ...common, script]
    : ['run', ...common, '--no-usage-report', '--quiet', '--out', 'json=' + join(evidence, 'raw.ndjson'),
      '--summary-export', join(evidence, 'summary.json'), script];
  metadata.k6Command = [executable, ...args];
  if (mode === 'run') {
    stage = 'Docker Desktop preflight';
    try {
      metadata.dockerVersion = dockerCommand(['info', '--format', '{{.ServerVersion}} {{.OSType}}']);
    } catch (error) {
      metadata.dockerExitCode = (error as { status?: number }).status ?? null;
      throw new Error('Docker Desktop Linux engine is unavailable. Start Docker Desktop and confirm docker info succeeds.');
    }
    metadata.dockerExitCode = 0;
    if (!String(metadata.dockerVersion).endsWith(' linux')) throw new Error('Docker Desktop must use Linux containers.');
    stage = 'owned PostgreSQL startup';
    const password = randomBytes(24).toString('hex');
    const started = dockerCommand(['run', '--detach', '--rm', '--name', containerName,
      '--publish', '127.0.0.1::5432', '--env', 'POSTGRES_PASSWORD', '--env', 'POSTGRES_DB=' + dbName,
      image], { ...process.env, POSTGRES_PASSWORD: password });
    if (!/^[a-f0-9]{64}$/.test(started)) throw new Error('Docker did not return an owned container ID.');
    containerId = started;
    const binding = dockerCommand(['port', containerId, '5432/tcp']);
    const port = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1];
    if (!port || Number(port) <= 1024 || ['5432', '54322'].includes(port)) {
      throw new Error('Docker did not return an isolated loopback database binding.');
    }
    metadata.databaseImageId = dockerCommand(['inspect', '--format', '{{.Image}}', containerId]);
    const connectionString = 'postgres://postgres:' + password + '@127.0.0.1:' + port + '/' + dbName;
    database = createDatabaseContext({ connectionString, poolMax: 10, idleTimeoutMs: 5000, statementTimeoutMs: 15000 });
    const deadline = Date.now() + 45_000;
    for (;;) {
      const result = await database.pool.query<{ name: string }>('select current_database() as name').catch(() => undefined);
      if (result?.rows[0]?.name === dbName) break;
      if (result || Date.now() >= deadline) throw new Error('The owned PostgreSQL database did not confirm readiness.');
      await delay(500);
    }
    stage = 'owned PostgreSQL migration';
    await migrateDatabase(database);

    stage = 'isolated backend startup';
    backend = await composeApp({ database, logger: false, env: {
      AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token, NODE_ENV: 'test', PORT: '4313', SWAGGER_ENABLED: 'false',
      RECUT_AI_PROVIDER: 'fake', RECUT_ANGLE_PROVIDER: 'fake', RECUT_SCRIPT_PROVIDER: 'fake',
    } });
    backend.app.get('/__recut_perf_ready', async () => ({ runId }));
    await backend.app.listen({ host: '127.0.0.1', port: 4313 });
    stage = 'backend health';
    const health = await fetch(origin + '/api/v1/health', { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!health.ok || (await health.json()).mode !== 'postgresql') throw new Error('Unexpected backend health response.');
    metadata.healthStatus = health.status;
    stage = 'fixture provisioning';
    const projects = [];
    for (let number = 1; number <= scenario.vus; number++) projects.push(await seedProject(backend, number));
    metadata.seededProjectCount = projects.length;
    Object.assign(k6Env, {
      RECUT_PERF_RUN_ID: runId, RECUT_PERF_PROJECTS: JSON.stringify(projects), RECUT_PERF_TOKEN: token,
    });
  }

  stage = 'k6 ' + mode;
  const inspection: Buffer[] = [];
  const result = await new Promise<number>((resolve, reject) => {
    const child = spawn(executable, args, { env: k6Env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', (chunk: Buffer) => {
      if (mode === 'inspect') inspection.push(chunk);
      process.stdout.write(chunk);
    });
    child.stderr.on('data', chunk => process.stderr.write(chunk));
    child.once('error', reject);
    child.once('close', (status, signal) => {
      metadata.k6Signal = signal;
      resolve(status ?? 1);
    });
  });
  if (mode === 'inspect') writeFileSync(join(evidence, 'k6-inspect.json'), Buffer.concat(inspection), { flag: 'wx' });
  metadata.k6ExitCode = result;
  code = result;
} catch (error) {
  // Driver/container failures can include connection strings or process arguments.
  const message = stage.startsWith('owned PostgreSQL') || stage === 'isolated backend startup'
    ? 'Check the local Docker image, migration, port 4313 and test fixture prerequisites.'
    : (error as Error).message.replaceAll(token, '[redacted]');
  metadata.failure = { stage, message };
  console.error(stage + ': ' + message);
} finally {
  const teardown = [];
  try { await backend?.app.close(); } catch { teardown.push('backend'); }
  try { await database?.close(); } catch { teardown.push('database connection'); }
  try { if (containerId) dockerCommand(['stop', containerId]); } catch { teardown.push('owned container'); }
  if (teardown.length) {
    metadata.teardownFailed = teardown;
    if (code === 0) code = 1;
  }
  metadata.exitCode = code;
  metadata.endedUtc = new Date().toISOString();
  writeFileSync(join(evidence, 'run.json'), JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
}
process.exitCode = code;
