import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseArguments } from '../../scripts/testing/features/run.mts';
import { captureK6, replayK6 } from '../../scripts/testing/creative-setup/k6-output';
import { compareLevels, createVuPlan, executeVuLevels, parseVuOptions, renderVuComparison, replayVuLevels,
  type VuLevel } from '../../scripts/testing/features/vu-benchmark';
import { aggregate, nativeRuntime, performance, renderReport } from '../../scripts/testing/features/report';
import type { FeatureReport, Workload } from '../../scripts/testing/features/model';

vi.mock('../../scripts/testing/creative-setup/k6-output', async original => ({
  ...await original<object>(), captureK6: vi.fn(), replayK6: vi.fn(),
}));

const directories: string[] = [];
const workload: Workload = { scenarioId: 'pi-smoke', caseId: 'PI-09', operation: 'product-save',
  vus: 1, durationSeconds: 3, pauseSeconds: 0.2, p95Ms: 1500, maxErrorRate: 0 };
const flags = { '--feature': 'PI', '--benchmark-vus': '1,5,10' };
function directory() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-vu-unit-'));
  directories.push(root); return root;
}
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  for (const root of directories.splice(0)) {
    if (path.dirname(fs.realpathSync(root)) !== fs.realpathSync(os.tmpdir()) || !path.basename(root).startsWith('recut-vu-unit-'))
      throw Error('Unexpected unit output');
    fs.rmSync(root, { recursive: true });
  }
});

describe('optional API VU comparison', () => {
  it('finishes functional tests before the benchmark project while preserving smoke and CV', () => {
    const root = directory();
    const input = path.join(root, 'config.json');
    fs.writeFileSync(input, JSON.stringify({ width: 1440, height: 900 }));
    const loadProjects = (feature: string) => {
      const program = `import { pathToFileURL } from 'node:url';
        const { default: config } = await import(pathToFileURL(${JSON.stringify(path.resolve('tests/e2e/cs13-compose.config.ts'))}).href);
        console.log(JSON.stringify(config.projects?.map(project => ({ name: project.name, dependencies: project.dependencies,
          grep: String(project.grep), grepInvert: String(project.grepInvert) })) ?? null));`;
      const child = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', program], {
        cwd: process.cwd(), encoding: 'utf8', timeout: 10000, env: { ...process.env,
          NODE_OPTIONS: '--no-experimental-webstorage', RECUT_CS13_EVIDENCE_DIR: root,
          RECUT_CS13_CONFIG: input, RECUT_CREATIVE_SETUP_SUITE: '1', RECUT_FEATURE: feature },
      });
      expect(child.error).toBeUndefined(); expect(child.status).toBe(0);
      return JSON.parse(child.stdout) as { name: string; dependencies?: string[]; grep: string; grepInvert: string }[] | null;
    };
    expect(loadProjects('PI')).toBeNull();
    fs.writeFileSync(path.join(root, 'benchmark-plan.json'), '{}');
    const projects = loadProjects('PI')!;
    expect(projects.map(project => project.name)).toEqual(['functional', 'api-benchmark']);
    expect(projects[1].dependencies).toEqual(['functional']);
    expect(projects[0].grepInvert).toContain('PI API performance');
    expect(projects[1].grep).toContain('PI API performance');
    expect(loadProjects('CV')).toBeNull();
  }, 35000);
  it('reads actual native minute/hour footer durations', () => {
    expect(nativeRuntime('running (1m00.2s), 0/10 VUs, 1500 complete and 0 interrupted iterations'))
      .toEqual({ runtimeSeconds: 60.2, completedIterations: 1500, interruptedIterations: 0 });
    expect(nativeRuntime('running (1h02m03.4s), 0/1 VUs, 5 complete and 1 interrupted iterations'))
      .toEqual({ runtimeSeconds: 3723.4, completedIterations: 5, interruptedIterations: 1 });
  });
  it('forwards the real CS entrypoint without circular top-level await deadlock', () => {
    const root = directory();
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/testing/creative-setup/run.mts',
      '--benchmark-vus', '1,5,10', '--benchmark-duration', '1s', '--python', path.join(root, 'missing-python'),
      '--k6', path.join(root, 'missing-k6'), '--output-root', root],
    { cwd: process.cwd(), encoding: 'utf8', timeout: 30000, env: { ...process.env, NODE_OPTIONS: '--no-experimental-webstorage' } });
    expect(result.error).toBeUndefined(); expect(result.status).toBe(1);
    expect(result.stderr).not.toContain('unsettled top-level await');
    expect(fs.readdirSync(root).some(name => name.startsWith('CS-wrapper-'))).toBe(true);
  }, 35000);
  it('leaves default parsing and smoke configuration unchanged', () => {
    expect(parseArguments(['--feature', 'PI'])).toEqual({ '--feature': 'PI' });
    const root = directory(); expect(createVuPlan(root, 'PI', {}, { suite: { workloads: [workload] } })).toBeUndefined();
    expect(fs.readdirSync(root)).toEqual([]);
  });
  it('defaults to 1/5/10 for60seconds and forwards existing options', () => {
    const parsed = parseArguments(['--feature', 'PI', '--benchmark-vus', '1,5,10', '--k6', 'custom-k6', '--data', 'copy.xlsx', '--output-root', 'external']);
    expect(parseVuOptions(parsed)).toEqual({ vus: [1, 5, 10], durationSeconds: 60 });
    expect(parsed['--k6']).toBe('custom-k6'); expect(parsed['--data']).toBe('copy.xlsx');
  });
  it.each(['', '0,5,10', '-1,5,10', '1,5,5', '1,,10', '1, 5,10', '1,5,10,', '1.5,5,10', '10,5,1'])('rejects malformed VUs %s', value => {
    expect(() => parseArguments(['--feature', 'PI', '--benchmark-vus', value])).toThrow();
  });
  it.each(['0s', '-1s', '1.5s', 'NaNs', 'Infinitys', '60', '1h', '999999999999999s'])('rejects invalid durations %s', value => {
    expect(() => parseVuOptions({ ...flags, '--benchmark-duration': value })).toThrow();
  });
  it('supports minutes and explicit durations while rejecting ambiguous modes', () => {
    expect(parseVuOptions({ ...flags, '--benchmark-duration': '2m' })!.durationSeconds).toBe(120);
    const invalid: Record<string, string>[] = [{ '--benchmark-duration': '60s' }, { ...flags, '--repeat': '3' }, { ...flags, '--profile': 'normal' }];
    for (const options of invalid)
      expect(() => parseVuOptions(options)).toThrow();
  });
  it('records original Excel parameters and three effective rows without mutation', () => {
    const source = { suite: { workloads: [workload] } }; const before = structuredClone(source);
    const plan = createVuPlan(directory(), 'PI', flags, source)!;
    expect(source).toEqual(before); expect(plan.source).toEqual(workload);
    expect(plan.executor).toBe('constant-vus');
    expect(plan.levels.map(row => [row.vus, row.durationSeconds, row.p95Ms, row.pauseSeconds])).toEqual(
      [[1, 60, 1500, 0.2], [5, 60, 1500, 0.2], [10, 60, 1500, 0.2]]);
  });
  it('keeps CV unavailable with no substitute levels', () => {
    const root = directory(); const plan = createVuPlan(root, 'CV', flags, { suite: { workloads: [] } })!;
    const report = renderVuComparison(root, 'CV', plan, []);
    expect(report.status).toBe('NOT_AVAILABLE'); expect(report.levels).toEqual([]);
    expect(performance(root, 'CV').status).toBe('NOT_AVAILABLE'); expect(captureK6).not.toHaveBeenCalled();
  });
  it('calculates separate absolute/percentage deltas and handles zero baseline', () => {
    const levels = [1, 5, 10].map((vus, index) => ({ directory: 'unit', workload: { ...workload, vus },
      performance: { status: 'PASS', reason: null, p95: 10 + index * 5, throughput: 20 + index * 10, errorRate: 0 } })) as VuLevel[];
    expect(compareLevels(levels)[0]).toEqual({ vus: 5, throughput: { absolute: 10, percent: 50 },
      p95: { absolute: 5, percent: 50 }, errorRate: { absolute: 0, percent: null } });
    expect(compareLevels([])).toEqual([]);
  });
});

function nativeMetrics(root: string, feature = 'PI', exit = 0) {
  const prefix = feature === 'CS' ? 'save' : feature.toLowerCase();
  const duration = { avg: 10, min: 5, med: 9, max: 20, 'p(95)': 15, 'p(99)': 19 };
  const metrics = { [prefix + '_http_duration']: { ...duration, thresholds: { 'p(95)<1500': false } },
    [prefix + '_requests']: { count: 10, rate: 5, thresholds: { 'count>0': false } },
    [prefix + '_error_rate']: { value: 0, passes: 0, fails: 10, thresholds: { 'rate<=0': exit !== 0 } },
    http_req_duration: duration, http_req_failed: { value: 0 }, http_reqs: { count: 11, rate: 5.5 },
    checks: { passes: 30, fails: 0 }, iterations: { count: 10 }, vus: { max: 10 }, vus_max: { max: 10 } };
  fs.writeFileSync(path.join(root, 'k6-summary.json'), JSON.stringify({ metrics }));
  fs.writeFileSync(path.join(root, 'k6-stdout.log'), 'running (2.0s), 0/10 VUs, 10 complete and 0 interrupted iterations');
  fs.writeFileSync(path.join(root, 'k6-stderr.log'), ''); fs.writeFileSync(path.join(root, 'k6-raw.jsonl'), 'synthetic unit metric');
}
function execution(exit = 0, signal: NodeJS.Signals | null = null, errorCode: string | null = null) {
  return { exit, signal, errorCode, redacted: false, stdout: 'k6-stdout.log', stderr: 'k6-stderr.log' };
}
function settings(feature: 'PI' | 'CS' = 'PI') {
  const root = directory();
  const row = { ...workload, operation: feature === 'CS' ? 'api-save' : 'product-save' };
  const config = { suite: { workloads: [row] }, scenarios: { [row.scenarioId]: { ...row, targetUrl: 'http://127.0.0.1:4313' } } };
  createVuPlan(root, feature, flags, config);
  return { directory: root, feature, config, command: 'unit-k6', dashboard: false, environment: {},
    prepare: vi.fn(async (vus: number) => Array.from({ length: vus }, (_, index) => 'project-' + index)),
    verify: vi.fn(async () => undefined) };
}

describe('sequential VU execution and evidence', () => {
  it('executes exactly three isolated native runs and verifies each without multiplying functional suites', async () => {
    const input = settings(); const before = structuredClone(input.config);
    vi.mocked(captureK6).mockImplementation((_command, _args, environment, root) => {
      nativeMetrics(root); expect(environment.K6_WEB_DASHBOARD_PORT).toBe('-1'); return execution();
    });
    const result = await executeVuLevels(input);
    expect(result.status).toBe('PASS'); expect(input.config).toEqual(before);
    expect(input.prepare.mock.calls.map(call => call[0])).toEqual([1, 5, 10]);
    expect(input.verify).toHaveBeenCalledTimes(3); expect(captureK6).toHaveBeenCalledTimes(3);
    expect(vi.mocked(captureK6).mock.calls.map(call => path.basename(call[3]))).toEqual(['k6-1vu', 'k6-5vu', 'k6-10vu']);
    expect(vi.mocked(captureK6).mock.calls[0][4]!.timeoutMs).toBe(96000);
    for (const level of result.levels) {
      expect(fs.existsSync(path.join(level.directory, 'performance.csv'))).toBe(true);
      expect(level.performance).toMatchObject({ successfulOperations: 10, checksTotal: 30, httpRequests: 11, businessRequests: 10 });
    }
    replayVuLevels(input.directory, { source: 'unit', version: 'unit', reason: null });
    expect(replayK6).toHaveBeenCalledTimes(3);
  });
  it('continues safe levels after a threshold failure and propagates FAIL', async () => {
    const input = settings();
    vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => {
      const exit = root.endsWith('k6-5vu') ? 99 : 0; nativeMetrics(root, 'PI', exit); return execution(exit);
    });
    expect((await executeVuLevels(input)).status).toBe('FAIL'); expect(captureK6).toHaveBeenCalledTimes(3);
  });
  it.each([['SIGINT', null], [null, 'ENOENT']] as const)('stops on interruption or missing executable %s %s', async (signal, error) => {
    const input = settings(); vi.mocked(captureK6).mockReturnValue(execution(1, signal, error));
    const result = await executeVuLevels(input);
    expect(result.status).toBe('FAIL'); expect(captureK6).toHaveBeenCalledTimes(1);
    expect(result.interrupted).toBe(true);
    expect(fs.existsSync(path.join(input.directory, 'benchmark-comparison.json'))).toBe(true);
  });
  it.each([105, 130])('stops the remaining levels on native external abort exit %s', async exit => {
    const input = settings();
    vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => { nativeMetrics(root); return execution(exit); });
    const result = await executeVuLevels(input);
    expect(result.interrupted).toBe(true); expect(result.status).toBe('FAIL'); expect(captureK6).toHaveBeenCalledTimes(1);
  });
  it('stops when native iterations were interrupted even without a process signal', async () => {
    const input = settings();
    vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => {
      nativeMetrics(root);
      const file = path.join(root, 'k6-stdout.log');
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('0 interrupted', '1 interrupted'));
      return execution();
    });
    const result = await executeVuLevels(input);
    expect(result.interrupted).toBe(true); expect(result.status).toBe('FAIL'); expect(captureK6).toHaveBeenCalledTimes(1);
  });
  it('retains partial comparison and stops after failed readback without masking failure', async () => {
    const input = settings(); vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => { nativeMetrics(root); return execution(); });
    input.verify.mockRejectedValueOnce(new Error('Owned backend no longer safe'));
    await expect(executeVuLevels(input)).rejects.toThrow('no longer safe');
    expect(captureK6).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fs.readFileSync(path.join(input.directory, 'benchmark-comparison.json'), 'utf8')).status).toBe('FAIL');
  });
  it('propagates CS runtime scenario parameters and writes per-level dashboards', async () => {
    const input = settings('CS'); input.dashboard = true;
    vi.mocked(captureK6).mockImplementation((_c, _a, environment, root) => {
      const config = JSON.parse(fs.readFileSync(environment.RECUT_PERF_CONFIG!, 'utf8'));
      expect(config.scenarios['pi-smoke'].durationSeconds).toBe(60);
      expect(config.scenarios['pi-smoke'].vus).toBe(config.suite.workloads[0].vus);
      nativeMetrics(root, 'CS'); fs.writeFileSync(environment.K6_WEB_DASHBOARD_EXPORT!, 'unit HTML'); return execution();
    });
    expect((await executeVuLevels(input)).status).toBe('PASS');
    expect(vi.mocked(captureK6).mock.calls.map(call => path.basename(call[2].K6_WEB_DASHBOARD_EXPORT!)))
      .toEqual(['k6-1vu.html', 'k6-5vu.html', 'k6-10vu.html']);
  });
  it('rejects missing requested dashboards while preserving all three metric sets', async () => {
    const input = settings(); input.dashboard = true;
    vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => { nativeMetrics(root); return execution(); });
    expect((await executeVuLevels(input)).status).toBe('FAIL'); expect(captureK6).toHaveBeenCalledTimes(3);
  });
  it('adds per-level rows to unified reports without multiplying functional checks', async () => {
    const input = settings(); vi.mocked(captureK6).mockImplementation((_c, _a, _e, root) => { nativeMetrics(root); return execution(); });
    await executeVuLevels(input);
    const report: FeatureReport = { feature: 'PI', evidenceDirectory: input.directory, automationOutcome: 'PASS', exitCode: 0,
      browserExit: 0, cleanup: 'PASS', checks: { passed: 9, failed: 0, skipped: 0, notRun: 0 }, cases: [], blockers: [],
      metadata: {}, performance: performance(input.directory, 'PI', workload) };
    const root = directory(); renderReport(root, [report], true);
    const unified = JSON.parse(fs.readFileSync(path.join(root, 'benchmark-comparison.json'), 'utf8'));
    expect(unified.checks.passed).toBe(9); expect(unified.comparisons[0].levels).toHaveLength(3);
    expect(aggregate([{ ...report, performance: { status: 'NOT_AVAILABLE', reason: 'missing CV' }, exitCode: 2 }]).exitCode).toBe(2);
  });
});
