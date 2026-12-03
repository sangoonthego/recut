import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes, createHash } from 'node:crypto';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import type { EventEmitter } from 'node:events';
import { fileURLToPath, pathToFileURL, URL as NodeURL } from 'node:url';
import { discoverK6, externalOutputRoot } from '../creative-setup/run.mts';
import { replayK6 } from '../creative-setup/k6-output';
import { browserExecutions } from '../creative-setup/report';
import teardown from '../../../tests/e2e/cs13-compose-teardown';
import { fixtureNames, featureNames, dashboardEnabled } from './catalog';
import { aggregate, featureReport, checkCounts, performance, readJson, renderReport, writeJson } from './report';
import type { Feature, FeatureConfig, FeatureReport, Workload } from './model';
import { validateContract } from '../../../contracts/runtime';
import { renderBenchmark, type BenchmarkRun } from './benchmark';
import { createVuPlan, parseVuOptions, replayVuLevels, renderVuComparison } from './vu-benchmark';

const repository = fileURLToPath(new NodeURL('../../..', import.meta.url));
export function parseArguments(args: string[]) {
  const options: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    if (!['--feature', '--data', '--output-root', '--k6', '--python', '--profile', '--repeat', '--pi-data', '--cs-data', '--ca-data', '--cv-data', '--benchmark-vus', '--benchmark-duration'].includes(key)
      || !args[index + 1] || Object.hasOwn(options, key)) throw Error('Invalid or duplicate feature runner argument');
    options[key] = args[index + 1];
  }
  if (!['PI', 'CS', 'CA', 'CV', 'ALL'].includes(options['--feature'])) throw Error('Select PI, CS, CA, CV or ALL');
  if (!['smoke', 'normal', 'higher-load'].includes(options['--profile'] ?? 'smoke')) throw Error('Select smoke, normal or higher-load');
  if (!['1', '3'].includes(options['--repeat'] ?? '1')) throw Error('Select one or three sequential repetitions');
  if (options['--feature'] === 'ALL' && options['--data']) throw Error('Use per-feature --pi-data/--cs-data/--ca-data/--cv-data for the unified run');
  parseVuOptions(options);
  return options;
}

export async function execute(args: string[], logPath: string, environment: NodeJS.ProcessEnv,
  timeoutMs = 900000): Promise<{ exit: number | null; interrupted: boolean }> {
  const log = fs.openSync(logPath, 'wx');
  return await new Promise(resolve => {
    const child = spawn(process.execPath, args, { cwd: repository, env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
    let interrupted = false;
    const stop = () => { interrupted = true; child.kill('SIGTERM'); };
    process.once('SIGINT', stop); process.once('SIGTERM', stop);
    const timer = setTimeout(stop, timeoutMs);
    // Use the base event API because Busboy adds file-limit overloads to Readable.
    const stdout: EventEmitter = child.stdout;
    const stderr: EventEmitter = child.stderr;
    stdout.on('data', (chunk: Buffer) => { fs.writeSync(log, chunk); process.stdout.write(chunk); });
    stderr.on('data', (chunk: Buffer) => { fs.writeSync(log, chunk); process.stderr.write(chunk); });
    child.once('error', error => fs.writeSync(log, 'Subprocess unavailable ' + error.name + '\n'));
    child.once('close', exit => {
      clearTimeout(timer); process.off('SIGINT', stop); process.off('SIGTERM', stop); fs.closeSync(log);
      resolve({ exit, interrupted });
    });
  });
}

function newDirectory(root: string, prefix: string) {
  const directory = path.join(root, prefix + '-' + new Date().toISOString().replaceAll(':', '-') + '-' + randomBytes(4).toString('hex'));
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}
const digest = (file: string) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function provenance() {
  const sources = ['scripts/testing/features/run.mts', 'scripts/testing/features/report.ts', 'scripts/testing/features/catalog.ts',
    'scripts/testing/features/model.ts', 'scripts/testing/features/acceptance.ts', 'scripts/testing/features/benchmark.ts',
    'scripts/testing/features/vu-benchmark.ts',
    'scripts/testing/features/profiles.py', 'scripts/testing/features/export-data.py',
    'scripts/performance/feature-api.js', 'scripts/performance/creative-setup-save.js',
    'scripts/testing/creative-setup/run.mts', 'scripts/testing/creative-setup/report.ts',
    'scripts/testing/creative-setup/k6-output.ts', 'scripts/testing/creative-setup/export-data.py',
    'tests/e2e/feature-automation.spec.ts', 'tests/e2e/acceptance-hardening.spec.ts',
    'tests/e2e/feature-automation.config.ts', 'tests/e2e/cs13-compose.config.ts', 'tests/e2e/cs13-compose-server.ts', 'tests/e2e/cs13-compose-teardown.ts',
    'tests/e2e/product-flow.ts', 'src/features/creative-angle/pages/CreativeAnglePage.tsx',
    'src/features/creative-angle/queries/use-angle-workspace.ts'];
  return { sourceHashes: Object.fromEntries(sources.map(file => [file, digest(path.join(repository, file))])),
    dirtyStatusSha256: createHash('sha256').update(execFileSync('git', ['status', '--porcelain=v1', '-z'], { cwd: repository })).digest('hex'),
    hardware: { platform: os.platform(), release: os.release(), arch: os.arch(),
      cpuModel: os.cpus()[0]?.model, logicalCpus: os.cpus().length, totalMemoryBytes: os.totalmem() },
    node: process.version };
}

type Ownership = { purpose?: string; runId: string; project: string; pid?: number };
export function validateOwnership(value: Ownership) {
  if (!/^[a-f0-9]{20}$/.test(value.runId) || value.project !== 'recut-cs13-' + value.runId
    || value.pid !== undefined && (!Number.isSafeInteger(value.pid) || value.pid <= 0)) throw Error('Invalid owned run identity');
}

export async function cleanup(directory: string, blockers: string[], interrupted = false) {
  const proofFile = path.join(directory, 'cleanup.json');
  const environmentFile = path.join(directory, 'environment.json');
  const journalFile = path.join(directory, 'ownership.json');
  try {
    for (let attempt = 0; attempt < 900; attempt++) {
      let journal: Ownership | undefined;
      let environment: Ownership | undefined;
      let proof: (Ownership & { cleanup: string }) | undefined;
      try {
        journal = readJson<Ownership>(journalFile); environment = readJson<Ownership>(environmentFile);
        proof = readJson<Ownership & { cleanup: string }>(proofFile);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        await delay(100); continue; // A legacy metadata write may still be completing.
      }
      const expected = journal ?? environment;
      if (expected) validateOwnership(expected);
      if (proof) {
        validateOwnership(proof);
        if (proof.cleanup !== 'PASS' || expected && (proof.runId !== expected.runId || proof.project !== expected.project))
          throw Error('Owned cleanup proof is failed or belongs to another run');
        return;
      }
      if (journal?.pid) {
        let alive = true;
        try { process.kill(journal.pid, 0); } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ESRCH') alive = false;
        }
        if (!alive) {
          if (fs.existsSync(proofFile)) continue;
          const docker = (args: string[]) => execFileSync('docker', ['--context', 'desktop-linux', ...args], {
            encoding: 'utf8', timeout: 60000, env: { ...process.env, RECUT_CS13_DB_PASSWORD: 'unused-recovery-interpolation-only' },
            stdio: ['ignore', 'pipe', 'pipe'],
          }).trim();
          const filter = 'label=com.docker.compose.project=' + journal.project;
          const ids = docker(['ps', '-a', '--filter', filter, '--format', '{{.ID}}']).split(/\r?\n/).filter(Boolean);
          for (const id of ids) if (docker(['inspect', '--format', '{{index .Config.Labels "com.docker.compose.project"}}', id]) !== journal.project)
            throw Error('Refusing unowned Docker cleanup');
          docker(['compose', '--env-file', path.join(directory, 'compose-empty.env'), '-f',
            path.join(repository, 'tests/e2e/cs13.compose.yaml'), '-p', journal.project, 'down']);
          await delay(1000);
          if (docker(['ps', '-a', '--filter', filter, '--format', '{{.ID}}']) || docker(['network', 'ls', '--filter', filter, '--format', '{{.ID}}']))
            throw Error('Owned startup resources remain');
          writeJson(proofFile, { runId: journal.runId, project: journal.project, cleanup: 'PASS', recovery: 'verified dead startup owner', ownedContainers: 0, ownedNetworks: 0 });
          return;
        }
      }
      if (environment) { await closeReadyEnvironment(directory); return; }
      if (!journal && !interrupted) return;
      await delay(100);
    }
    throw Error('Startup identity or live owner did not settle within the cleanup window');
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown owned cleanup failure';
    blockers.push(reason);
    const notice = path.join(directory, 'cleanup-unverified.json');
    if (!fs.existsSync(notice)) writeJson(notice, { cleanup: 'UNVERIFIED', reason });
  }
}

async function closeReadyEnvironment(directory: string) {
  const previousDirectory = process.env.RECUT_CS13_EVIDENCE_DIR;
  const previousMode = process.env.RECUT_CREATIVE_SETUP_SUITE;
  try {
    process.env.RECUT_CS13_EVIDENCE_DIR = directory; process.env.RECUT_CREATIVE_SETUP_SUITE = '1';
    await teardown();
  } finally {
    if (previousDirectory === undefined) delete process.env.RECUT_CS13_EVIDENCE_DIR; else process.env.RECUT_CS13_EVIDENCE_DIR = previousDirectory;
    if (previousMode === undefined) delete process.env.RECUT_CREATIVE_SETUP_SUITE; else process.env.RECUT_CREATIVE_SETUP_SUITE = previousMode;
  }
}

async function runFeature(feature: 'PI' | 'CA' | 'CV', options: Record<string, string>, root: string) {
  const directory = newDirectory(root, feature);
  console.log('\nFEATURE — ' + featureNames[feature] + '\nEvidence directory ' + directory);
  const python = options['--python'] ?? process.env.RECUT_CS_PYTHON ?? 'python';
  const workbook = path.resolve(options['--data'] ?? options['--' + feature.toLowerCase() + '-data']
    ?? path.join(repository, 'tests/fixtures/features', fixtureNames[feature]));
  const discovery = discoverK6(options);
  const blockers: string[] = [];
  const runId = randomBytes(16).toString('hex');
  const started = new Date().toISOString();
  const profile = options['--profile'] ?? 'smoke';
  const executionProvenance = provenance();
  let config: FeatureConfig | undefined;
  let browserExit: number | null = null;
  let interrupted = false;
  let pythonVersion: string | null = null;
  console.log('\nPHASE 1 — PLAYWRIGHT TEST EXECUTION');
  try {
    const checkedPython = spawnSync(python, ['--version'], { encoding: 'utf8', timeout: 15000 });
    if (checkedPython.status !== 0) throw Error('Python executable unavailable ('
      + ((checkedPython.error as NodeJS.ErrnoException | undefined)?.code ?? checkedPython.status) + ').');
    pythonVersion = (checkedPython.stdout + checkedPython.stderr).trim();
    fs.copyFileSync(workbook, path.join(directory, 'input.xlsx'), fs.constants.COPYFILE_EXCL);
    const exported = spawnSync(python, [path.join(repository, 'scripts/testing/features/export-data.py'),
      path.join(directory, 'input.xlsx'), feature, profile, path.join(directory, 'config.json')],
    { encoding: 'utf8', timeout: 30000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    fs.writeFileSync(path.join(directory, 'data-validation.log'), (exported.stdout ?? '') + (exported.stderr ?? '')
      + (exported.error ? '\nExporter process failed ' + ((exported.error as NodeJS.ErrnoException).code ?? exported.error.name) : ''), { flag: 'wx' });
    if (exported.status !== 0) throw Error('Excel validation failed. See data-validation.log.');
    config = readJson<FeatureConfig>(path.join(directory, 'config.json'));
    if (!config) throw Error('Exporter produced no configuration.');
    const benchmarkPlan = createVuPlan(directory, feature, options, config);
    if (benchmarkPlan && feature === 'CV') renderVuComparison(directory, feature, benchmarkPlan, []);
    if (feature === 'PI') {
      validateContract('ProductInput', config.suite.data.base);
      validateContract('ProductInput', config.suite.data.edited);
    } else if (feature === 'CA') validateContract('CreativeSetupInput', config.suite.data.base);
    else validateContract('VariantPlanInput', config.suite.data.base.plan);
    const docker = spawnSync('docker', ['--context', 'desktop-linux', 'info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8', timeout: 20000 });
    if (docker.status !== 0) throw Error('Docker desktop-linux engine is unavailable.');
    if (feature !== 'CV' && !discovery.version) blockers.push('k6 unavailable via ' + discovery.source + ' (' + discovery.reason + ')');
    writeJson(path.join(directory, 'k6-options.json'), {});
    const environment = { ...process.env, NODE_OPTIONS: '--no-experimental-webstorage',
      RECUT_FEATURE: feature, RECUT_CREATIVE_SETUP_SUITE: '1', RECUT_FEATURE_RUN_ID: runId,
      RECUT_FEATURE_PERF_TOKEN: randomBytes(24).toString('hex'), RECUT_CS13_CONFIG: path.join(directory, 'config.json'),
      RECUT_FEATURE_CONFIG: path.join(directory, 'config.json'), RECUT_CS13_EVIDENCE_DIR: directory,
      RECUT_CS_K6_BIN: discovery.command, RECUT_CS_K6_AVAILABLE: discovery.version ? '1' : '0',
      RECUT_CS13_EXPERIMENT: '', RECUT_CS13_QA: '', RECUT_CS13_PROFILE: '0' };
    const browser = await execute(['--import', 'tsx', path.join(repository, 'node_modules/@playwright/test/cli.js'), 'test', '-c',
      'tests/e2e/feature-automation.config.ts'], path.join(directory, 'execution.log'), environment,
    900000 + (parseVuOptions(options)?.durationSeconds ?? 0) * 3000);
    browserExit = browser.exit; interrupted = browser.interrupted;
    if (browserExit !== 0) blockers.push('Browser subprocess exit ' + browserExit + (interrupted ? ' after interruption' : ''));
  } catch (error) {
    const blocker = error instanceof Error ? error.message : 'Feature prerequisites unavailable';
    blockers.push(blocker); console.log('BLOCKED — ' + blocker);
  }
  const pendingPlan = readJson<import('./vu-benchmark').VuPlan>(path.join(directory, 'benchmark-plan.json'));
  if (pendingPlan && !fs.existsSync(path.join(directory, 'benchmark-comparison.json')))
    renderVuComparison(directory, feature, pendingPlan, []);
  interrupted ||= readJson<import('./vu-benchmark').VuComparison>(path.join(directory, 'benchmark-comparison.json'))?.interrupted === true;
  await cleanup(directory, blockers, interrupted);
  if (feature === 'CV') console.log('\nPHASE 2 — GRAFANA k6 — API PERFORMANCE\nNOT_AVAILABLE — no implemented durable public CV operation. No substitute workload executed.');
  else if (!replayVuLevels(directory, discovery)) replayK6(directory, discovery);
  const metadata = { ...executionProvenance, runId, feature, profile, started, ended: new Date().toISOString(), python: pythonVersion,
    command: [process.execPath, ...process.argv.slice(1)],
    gitHead: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim(),
    playwright: JSON.parse(fs.readFileSync(path.join(repository, 'node_modules/@playwright/test/package.json'), 'utf8')).version,
    k6: discovery.version, discoverySource: discovery.source,
    browserVersion: readJson<{ browserVersion: string }>(path.join(directory, 'capabilities.json'))?.browserVersion ?? null,
    workbook: path.basename(workbook),
    workbookSha256: fs.existsSync(path.join(directory, 'input.xlsx')) ? digest(path.join(directory, 'input.xlsx')) : null,
    sourceWorkbookSha256: fs.existsSync(path.join(directory, 'input.xlsx')) ? digest(path.join(directory, 'input.xlsx')) : null,
    configSha256: fs.existsSync(path.join(directory, 'config.json')) ? digest(path.join(directory, 'config.json')) : null,
    browser: 'Chrome channel, light, reduced motion,1440x900', harness: 'Original CS Compose/Fastify/PostgreSQL, owned dev auth, deterministic providers', interrupted };
  writeJson(path.join(directory, 'run-metadata.json'), metadata);
  const report = featureReport(directory, feature, config, browserExit, blockers, metadata);
  console.log('\nPHASE ' + (pendingPlan ? '4' : '3') + ' — FEATURE REPORT\n' + feature + ' automation ' + report.automationOutcome
    + ' · checks passed=' + report.checks.passed + ' failed=' + report.checks.failed + ' skipped=' + report.checks.skipped
    + ' · canonical cases=' + report.cases.length + ' · cleanup ' + report.cleanup);
  console.log('Business ' + JSON.stringify(report.cases.reduce<Record<string, number>>((counts, item) => {
    counts[item.businessAcceptance] = (counts[item.businessAcceptance] ?? 0) + 1; return counts;
  }, {})));
  console.log('Report ' + path.join(directory, 'index.html'));
  return report;
}

type CsReport = { automationOutcome: FeatureReport['automationOutcome']; browserExit: number; cases: {
  caseId: string; description: string; preconditions: string; procedure: string; expectedResult: string;
  type: string; sourceRow: number; businessAcceptanceStatus: FeatureReport['cases'][number]['businessAcceptance'];
  automationExecutionStatus: string; limitation: string; implementationPaths: string[]; evidence: string[];
}[]; blockers: string[] };

async function runCreativeSetup(options: Record<string, string>, root: string): Promise<FeatureReport> {
  const executionProvenance = provenance();
  const output = path.join(root, 'CS'); fs.mkdirSync(output);
  const args = ['--import', 'tsx', path.join(repository, 'scripts/testing/creative-setup/run.mts'), '--output-root', output];
  for (const key of ['--k6', '--python']) if (options[key]) args.push(key, options[key]);
  const source = path.resolve(options['--cs-data'] ?? (options['--feature'] === 'CS' ? options['--data'] : undefined)
    ?? path.join(repository, 'tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx'));
  const profile = options['--profile'] ?? 'smoke';
  let data = source;
  let derivation: Record<string, unknown> | undefined;
  if (profile !== 'smoke') {
    data = path.join(root, 'CS-' + profile + '.xlsx');
    const python = options['--python'] ?? process.env.RECUT_CS_PYTHON ?? 'python';
    const derived = spawnSync(python, [path.join(repository, 'scripts/testing/features/profiles.py'), source, profile, data],
      { encoding: 'utf8', timeout: 30000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    fs.writeFileSync(path.join(root, 'CS-profile-validation.log'), (derived.stdout ?? '') + (derived.stderr ?? ''), { flag: 'wx' });
    if (derived.status !== 0) throw Error('CS extended profile validation failed; inspect CS-profile-validation.log');
    derivation = readJson<Record<string, unknown>>(data.replace(/\.xlsx$/, '.profile.json'));
  }
  args.push('--data', data);
  const child = await execute(args, path.join(root, 'CS-execution.log'), { ...process.env,
    RECUT_VU_BENCHMARK_OPTIONS: parseVuOptions(options) ? JSON.stringify(options) : '',
    RECUT_CS_K6_DASHBOARD: dashboardEnabled('CS', process.env) ? '1' : '0' },
  900000 + (parseVuOptions(options)?.durationSeconds ?? 0) * 3000);
  const entries = fs.readdirSync(output, { withFileTypes: true }).filter(item => item.isDirectory());
  if (entries.length !== 1) throw Error('Original CS runner did not produce one unique execution directory');
  const directory = path.join(output, entries[0].name);
  const cleanupBlockers: string[] = [];
  await cleanup(directory, cleanupBlockers, child.interrupted);
  const raw = readJson<CsReport>(path.join(directory, 'feature-report.json'));
  if (!raw) throw Error('Original CS runner produced no report');
  const config = readJson<{ suite: { workloads: Workload[] } }>(path.join(directory, 'config.json'));
  const executions = browserExecutions(readJson<Parameters<typeof browserExecutions>[0]>(path.join(directory, 'playwright.json')) ?? {});
  const perf = { ...performance(directory, 'CS', config?.suite.workloads.find(item => item.operation === 'api-save')), profile };
  const cleanupStatus = fs.existsSync(path.join(directory, 'cleanup-unverified.json')) ? 'UNVERIFIED'
    : readJson<{ cleanup: string }>(path.join(directory, 'cleanup.json'))?.cleanup ?? 'UNVERIFIED';
  const failed = raw.automationOutcome === 'FAIL' || child.exit !== 0 && child.exit !== 2 || perf.status === 'FAIL'
    || ['FAIL', 'UNVERIFIED'].includes(cleanupStatus);
  const blocked = raw.automationOutcome === 'BLOCKED' || child.exit === 2 || cleanupBlockers.length > 0
    || perf.status === 'BLOCKED' || perf.status === 'NOT_AVAILABLE';
  return { feature: 'CS', automationOutcome: failed ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS', exitCode: failed ? 1 : blocked ? 2 : 0, evidenceDirectory: directory,
    browserExit: raw.browserExit, cleanup: cleanupStatus,
    checks: checkCounts(executions), cases: raw.cases.map(item => ({
      caseId: item.caseId, description: item.description, preconditions: item.preconditions,
      procedure: item.procedure, expectedResult: item.expectedResult, type: item.type, sourceRow: item.sourceRow,
      acceptance: item.businessAcceptanceStatus,
      coverage: item.businessAcceptanceStatus === 'PASS' ? 'FULL' : item.businessAcceptanceStatus === 'NOT_IMPLEMENTED' ? 'ABSENT' : 'PARTIAL',
      titles: [], limitation: item.limitation, implementation: item.implementationPaths,
      automationExecution: item.automationExecutionStatus === 'NOT_IMPLEMENTED' ? 'PASS' : item.automationExecutionStatus,
      businessAcceptance: item.businessAcceptanceStatus, evidence: item.evidence })),
    performance: perf,
    blockers: [...(raw.blockers ?? []), ...cleanupBlockers], metadata: {
      ...readJson<Record<string, unknown>>(path.join(directory, 'run-metadata.json')), ...executionProvenance,
      profile, childExit: child.exit, sourceWorkbookSha256: derivation?.sourceSha256 ?? digest(source), profileDerivation: derivation,
      interrupted: child.interrupted || readJson<{ interrupted?: boolean }>(path.join(directory, 'run-metadata.json'))?.interrupted === true } };
}

async function runSelection(options: Record<string, string>, root: string) {
  if (options['--feature'] !== 'ALL') {
    const feature = options['--feature'] as Feature;
    const directory = feature === 'CS' ? newDirectory(root, 'CS-wrapper') : root;
    const report = feature === 'CS' ? await runCreativeSetup(options, directory) : await runFeature(feature, options, directory);
    if (feature === 'CS') {
      writeJson(path.join(directory, 'feature-report.json'), report);
      renderReport(directory, [report]);
      if (options['--benchmark-vus']) console.log('Report ' + path.join(directory, 'index.html'));
    }
    return { directory: feature === 'CS' ? directory : report.evidenceDirectory, reports: [report], exitCode: report.exitCode };
  }
  const directory = newDirectory(root, 'unified');
  const reports: FeatureReport[] = [];
  console.log('RECUT — UNIFIED FOUR-FEATURE TESTING\nEvidence root ' + directory);
  for (const feature of ['PI', 'CS', 'CA', 'CV'] as const) {
    console.log('\nFEATURE ' + (reports.length + 1) + '/4 — ' + featureNames[feature]);
    try {
      reports.push(feature === 'CS' ? await runCreativeSetup(options, directory)
        : await runFeature(feature, options, directory));
    } catch (error) {
      reports.push({ feature, automationOutcome: 'FAIL', exitCode: 1, evidenceDirectory: directory,
        browserExit: null, cleanup: 'UNVERIFIED', checks: { passed: 0, failed: 0, skipped: 0, notRun: 0 }, cases: [],
        performance: { status: 'BLOCKED', reason: 'Feature did not complete reporting' },
        blockers: [error instanceof Error ? error.message : 'Feature failed'], metadata: {} });
    }
    if (['FAIL', 'UNVERIFIED'].includes(reports.at(-1)?.cleanup ?? '') || reports.at(-1)?.metadata.interrupted === true) break;
  }
  const summary = aggregate(reports);
  writeJson(path.join(directory, 'unified-report.json'), { ...summary, reports });
  renderReport(directory, reports, true);
  console.log('\nFINAL — FOUR-FEATURE COMBINED REPORT');
  for (const report of reports) console.log(featureNames[report.feature] + ' ' + report.automationOutcome + ' · performance ' + report.performance.status + ' · cleanup ' + report.cleanup);
  console.log(JSON.stringify(summary)); console.log('Report ' + path.join(directory, 'index.html'));
  return { directory, reports, exitCode: summary.exitCode };
}

export async function run(args = process.argv.slice(2)) {
  const options = parseArguments(args);
  const root = externalOutputRoot(repository, options['--output-root'] ?? process.env.RECUT_FEATURE_EVIDENCE_ROOT ?? path.join(os.tmpdir(), 'recut-feature-testing'));
  fs.mkdirSync(root, { recursive: true });
  if ((options['--repeat'] ?? '1') === '1') return (await runSelection(options, root)).exitCode;
  const directory = newDirectory(root, 'benchmark');
  const runs: BenchmarkRun[] = [];
  for (let index = 1; index <= 3; index++) {
    console.log('\nBENCHMARK EXECUTION ' + index + '/3');
    let result: Awaited<ReturnType<typeof runSelection>>;
    try { result = await runSelection(options, directory); }
    catch (error) {
      const failedDirectory = newDirectory(directory, 'failed-execution');
      const report: FeatureReport = { feature: (options['--feature'] === 'ALL' ? 'PI' : options['--feature']) as Feature,
        automationOutcome: 'FAIL', exitCode: 1, evidenceDirectory: failedDirectory, browserExit: null, cleanup: 'UNVERIFIED',
        checks: { passed: 0, failed: 0, skipped: 0, notRun: 0 }, cases: [], performance: { status: 'BLOCKED', reason: 'Run setup/report did not complete' },
        blockers: [error instanceof Error ? error.message : 'Run failed'], metadata: { setupException: true, incompleteRunRoot: directory } };
      writeJson(path.join(failedDirectory, 'feature-report.json'), report);
      renderReport(failedDirectory, [report]);
      result = { directory: failedDirectory, reports: [report], exitCode: 1 };
    }
    runs.push({ index, ...result });
    if (result.reports.some(report => ['FAIL', 'UNVERIFIED'].includes(report.cleanup) || report.metadata.interrupted === true)) break;
  }
  const summary = renderBenchmark(directory, runs);
  console.log('\nREPEATED BENCHMARK REPORT\n' + JSON.stringify(summary));
  console.log('Report ' + path.join(directory, 'index.html'));
  return summary.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  run().then(code => { process.exitCode = code; }).catch(error => {
    console.error(error instanceof Error ? error.message : 'Feature runner failed'); process.exitCode = 1;
  });
