import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes, createHash } from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { combinedReport } from './report';
import { replayK6 } from './k6-output';
import type { SuiteConfig } from '../../../tests/e2e/creative-setup-suite-data';
import teardown from '../../../tests/e2e/cs13-compose-teardown';
import { parseVuOptions } from '../features/vu-benchmark';

export function parseArguments(args: string[]) {
  const options: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    if (!['--data', '--output-root', '--k6', '--python'].includes(key) || !args[index + 1] || Object.hasOwn(options, key))
      throw Error('Use --data workbook.xlsx, --output-root directory, --k6 executable or --python executable');
    options[key] = args[index + 1];
  }
  return options;
}

export function discoverK6(options: Record<string, string>, environment: NodeJS.ProcessEnv = process.env) {
  const source = options['--k6'] ? '--k6' : environment.RECUT_K6_BIN ? 'RECUT_K6_BIN' : 'PATH';
  const command = options['--k6'] || environment.RECUT_K6_BIN || 'k6';
  const result = spawnSync(command, ['version'], { encoding: 'utf8', timeout: 15000, env: environment });
  const output = result.stdout?.trim() ?? '';
  const version = result.status === 0 && /^k6(?:\.exe)? v\d+\./.test(output) ? output : null;
  const reason = version ? null : (result.error as NodeJS.ErrnoException | undefined)?.code ?? result.signal ??
    (result.status === 0 ? 'UNRECOGNIZED_VERSION' : 'EXIT_' + result.status);
  return { source, command, version, reason };
}

export function externalOutputRoot(repository: string, requested: string) {
  const resolved = path.resolve(requested);
  let ancestor = resolved;
  while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const realTarget = path.join(fs.realpathSync(ancestor), path.relative(ancestor, resolved));
  const relative = path.relative(fs.realpathSync(repository), realTarget);
  if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)))
    throw Error('Evidence output must be outside the repository');
  if (realTarget.split(path.sep).some(part => part.toLowerCase() === '.recut-data')) throw Error('Banned temporary directory');
  return realTarget;
}

async function executeBrowser(repository: string, directory: string, env: NodeJS.ProcessEnv): Promise<number | null> {
  const log = fs.openSync(path.join(directory, 'execution.log'), 'wx');
  return await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(repository, 'node_modules/@playwright/test/cli.js'), 'test', '-c', 'tests/e2e/cs13-compose.config.ts'],
      { cwd: repository, env, stdio: ['ignore', 'pipe', 'pipe'] });
    // Use the base event API because Busboy adds file-limit overloads to Readable.
    const stdout: EventEmitter = child.stdout;
    const stderr: EventEmitter = child.stderr;
    stdout.on('data', (chunk: Buffer) => { fs.writeSync(log, chunk); process.stdout.write(chunk); });
    stderr.on('data', (chunk: Buffer) => { fs.writeSync(log, chunk); process.stderr.write(chunk); });
    const stop = () => { child.kill('SIGTERM'); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    const benchmarkSeconds = env.RECUT_VU_BENCHMARK_OPTIONS
      ? parseVuOptions(JSON.parse(env.RECUT_VU_BENCHMARK_OPTIONS))!.durationSeconds : 0;
    const timer = setTimeout(stop, 900000 + benchmarkSeconds * 3000);
    child.once('error', error => { fs.writeSync(log, 'Runner spawn failed: ' + error.name + '\n'); });
    child.once('close', code => {
      clearTimeout(timer); fs.closeSync(log);
      process.off('SIGINT', stop); process.off('SIGTERM', stop);
      resolve(code);
    });
  });
}

export async function runSuite(args = process.argv.slice(2)) {
  if (args.some(arg => arg === '--benchmark-vus' || arg === '--benchmark-duration')) {
    const { run } = await import('../features/run.mts');
    return run(['--feature', 'CS', ...args]);
  }
  const repository = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
  const options = parseArguments(args);
  const outputRoot = externalOutputRoot(repository, options['--output-root'] ?? process.env.RECUT_CS_EVIDENCE_ROOT ?? path.join(os.tmpdir(), 'recut-creative-setup-evidence'));
  const runId = randomBytes(16).toString('hex');
  const directory = path.join(outputRoot, new Date().toISOString().replaceAll(':', '-') + '-' + runId.slice(0, 8));
  fs.mkdirSync(directory, { recursive: true });
  console.log('Evidence directory ' + directory);
  const workbook = path.resolve(options['--data'] ?? process.env.RECUT_CS_WORKBOOK ?? path.join(repository, 'tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx'));
  const python = options['--python'] ?? process.env.RECUT_CS_PYTHON ?? 'python';
  const k6Discovery = discoverK6(options);
  const k6 = k6Discovery.command;
  const blockers: string[] = [];
  let config: SuiteConfig | undefined;
  let browserExit: number | null = null;
  const hash = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
  const version = (command: string, parameters: string[]) => {
    const result = spawnSync(command, parameters, { encoding: 'utf8', timeout: 15000 });
    return result.status === 0 ? result.stdout.trim() : null;
  };
  const pythonVersion = version(python, ['--version']);
  let k6Version: string | null = null;
  try {
    if (!pythonVersion) throw Error('Python executable unavailable');
    fs.copyFileSync(workbook, path.join(directory, 'input.xlsx'), fs.constants.COPYFILE_EXCL);
    const exported = spawnSync(python, [path.join(repository, 'scripts/testing/creative-setup/export-data.py'),
      path.join(directory, 'input.xlsx'), path.join(directory, 'config.json')], { encoding: 'utf8', timeout: 30000 });
    fs.writeFileSync(path.join(directory, 'data-validation.log'), exported.stdout + exported.stderr, { flag: 'wx' });
    if (exported.status !== 0) throw Error('Excel validation failed; see data-validation.log');
    config = JSON.parse(fs.readFileSync(path.join(directory, 'config.json'), 'utf8')) as SuiteConfig;
    if (process.env.RECUT_VU_BENCHMARK_OPTIONS) {
      const { createVuPlan } = await import('../features/vu-benchmark');
      createVuPlan(directory, 'CS', JSON.parse(process.env.RECUT_VU_BENCHMARK_OPTIONS), config as Parameters<typeof createVuPlan>[3]);
    }
    k6Version = k6Discovery.version;
    if (!k6Version) blockers.push('k6 unavailable via ' + k6Discovery.source + ' (' + k6Discovery.reason + '). Install it on PATH or configure RECUT_K6_BIN/--k6. Browser and supported feature cases still execute.');
    const docker = spawnSync('docker', ['--context', 'desktop-linux', 'info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', timeout: 20000 });
    if (docker.status !== 0) throw Error('Docker desktop-linux engine unavailable');
    fs.writeFileSync(path.join(directory, 'k6-options.json'), '{}', { flag: 'wx' });
    const performanceToken = randomBytes(24).toString('hex');
    console.log('\nPHASE 1 — PLAYWRIGHT TEST EXECUTION');
    browserExit = await executeBrowser(repository, directory,
        { ...process.env, NODE_OPTIONS: '--no-experimental-webstorage', PYTHONIOENCODING: 'utf-8',
          RECUT_CREATIVE_SETUP_SUITE: '1', RECUT_FEATURE_RUN_ID: runId, RECUT_FEATURE_PERF_TOKEN: performanceToken,
          RECUT_CS_K6_BIN: k6, RECUT_CS_K6_AVAILABLE: k6Version ? '1' : '0',
          RECUT_CS13_CONFIG: path.join(directory, 'config.json'), RECUT_CS13_EVIDENCE_DIR: directory,
          RECUT_CS13_EXPERIMENT: '', RECUT_CS13_PROFILE: '1' });
    if (browserExit !== 0) blockers.push('Browser runner exit ' + browserExit + '. See execution.log and Playwright evidence.');
  } catch (error) {
    blockers.push(error instanceof Error ? error.message : 'Suite prerequisite failed');
  }
  const planFile = path.join(directory, 'benchmark-plan.json');
  if (fs.existsSync(planFile) && !fs.existsSync(path.join(directory, 'benchmark-comparison.json'))) {
    const { renderVuComparison } = await import('../features/vu-benchmark');
    renderVuComparison(directory, 'CS', JSON.parse(fs.readFileSync(planFile, 'utf8')), []);
  }
  if (fs.existsSync(path.join(directory, 'environment.json')) && !fs.existsSync(path.join(directory, 'cleanup.json'))) {
    const previousDirectory = process.env.RECUT_CS13_EVIDENCE_DIR;
    const previousMode = process.env.RECUT_CREATIVE_SETUP_SUITE;
    try {
      process.env.RECUT_CS13_EVIDENCE_DIR = directory; process.env.RECUT_CREATIVE_SETUP_SUITE = '1';
      await teardown();
    } catch { blockers.push('Owned cleanup could not be verified. Inspect the exact project in environment.json.'); }
    finally {
      if (previousDirectory === undefined) delete process.env.RECUT_CS13_EVIDENCE_DIR; else process.env.RECUT_CS13_EVIDENCE_DIR = previousDirectory;
      if (previousMode === undefined) delete process.env.RECUT_CREATIVE_SETUP_SUITE; else process.env.RECUT_CREATIVE_SETUP_SUITE = previousMode;
    }
  }
  const metadata = { runId, gitHead: head, node: process.version, python: pythonVersion, k6: k6Version, k6Discovery,
    workbookSha256: fs.existsSync(path.join(directory, 'input.xlsx')) ? hash(path.join(directory, 'input.xlsx')) : null,
    configSha256: fs.existsSync(path.join(directory, 'config.json')) ? hash(path.join(directory, 'config.json')) : null,
    browserExit, workbookSource: path.basename(workbook), evidenceDirectory: directory,
    interrupted: fs.existsSync(path.join(directory, 'benchmark-comparison.json'))
      && JSON.parse(fs.readFileSync(path.join(directory, 'benchmark-comparison.json'), 'utf8')).interrupted === true,
    conditions: 'Real React production build/Fastify/owned Compose PostgreSQL/fake providers; suite opt-in4313; bounded Excel workload',
    exitScope: 'Automation execution and owned cleanup. Business acceptance is separate.' };
  fs.writeFileSync(path.join(directory, 'run-metadata.json'), JSON.stringify(metadata, null, 2), { flag: 'wx' });
  const { replayVuLevels } = await import('../features/vu-benchmark');
  if (!replayVuLevels(directory, k6Discovery)) replayK6(directory, k6Discovery);
  return combinedReport(directory, config, blockers, metadata).exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  runSuite().then(code => { process.exitCode = code; }).catch(error => {
    console.error(error instanceof Error ? error.message : 'Creative Setup runner failed'); process.exitCode = 1;
  });
