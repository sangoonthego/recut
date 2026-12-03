import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArguments, execute, cleanup, validateOwnership } from '../../scripts/testing/features/run.mts';
import { aggregate, performance, featureReport, thresholdsPass } from '../../scripts/testing/features/report';
import { definition, angleTestPattern, dashboardEnabled } from '../../scripts/testing/features/catalog';
import { discoverK6, externalOutputRoot } from '../../scripts/testing/creative-setup/run.mts';
import type { Feature, FeatureConfig, FeatureReport } from '../../scripts/testing/features/model';

let root: string;
beforeAll(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-four-feature-unit-')); });
afterAll(() => {
  if (path.dirname(fs.realpathSync(root)) !== fs.realpathSync(os.tmpdir()) || fs.lstatSync(root).isSymbolicLink()
    || !path.basename(root).startsWith('recut-four-feature-unit-')) throw Error('Invalid owned unit directory');
  fs.rmSync(root, { recursive: true });
});
const directory = () => fs.mkdtempSync(path.join(root, 'case-'));
const write = (dir: string, name: string, value: unknown) => fs.writeFileSync(path.join(dir, name), JSON.stringify(value));
function result(feature: Feature, exitCode = 0): FeatureReport {
  return { feature, exitCode, automationOutcome: exitCode ? 'BLOCKED' : 'PASS', evidenceDirectory: root, browserExit: 0,
    cleanup: 'PASS', checks: { passed: 2, failed: 0, skipped: 0, notRun: 0 }, blockers: [], metadata: {},
    performance: { status: exitCode ? 'NOT_AVAILABLE' : 'PASS', reason: null },
    cases: Array.from({ length: 15 }, (_, index) => ({ caseId: `${feature}-${String(index + 1).padStart(2, '0')}`,
      description: 'Synthetic report unit fixture', preconditions: 'unit', procedure: 'unit', expectedResult: 'unit', type: 'MIXED', sourceRow: index + 1,
      ...definition(feature === 'CS' ? 'PI' : feature, `${feature === 'CS' ? 'PI' : feature}-${String(index + 1).padStart(2, '0')}`),
      businessAcceptance: 'PENDING', automationExecution: 'PASS', evidence: [] })) };
}

describe('four-feature orchestration', () => {
  it('accepts feature-specific data and explicit bounded profiles', () => {
    expect(parseArguments(['--feature', 'PI', '--data', 'input.xlsx', '--profile', 'normal'])['--profile']).toBe('normal');
    expect(parseArguments(['--feature', 'ALL', '--pi-data', 'pi.xlsx', '--cs-data', 'cs.xlsx'])['--pi-data']).toBe('pi.xlsx');
    for (const args of [[], ['--feature', 'missing'], ['--feature', 'PI', '--profile', 'unbounded'],
      ['--feature', 'ALL', '--data', 'ambiguous.xlsx'], ['--feature', 'PI', '--feature', 'CA']])
      expect(() => parseArguments(args)).toThrow();
  });
  it('preserves explicit k6 precedence and refuses repository/banned output roots', () => {
    const discovery = discoverK6({ '--k6': path.join(root, 'missing-k6') }, { RECUT_K6_BIN: process.execPath });
    expect(discovery.source).toBe('--k6'); expect(discovery.version).toBeNull();
    expect(() => externalOutputRoot(process.cwd(), process.cwd())).toThrow();
    expect(() => externalOutputRoot(process.cwd(), path.join(root, '.recut-data', 'output'))).toThrow();
  });
  it('keeps partial/missing capabilities distinct from business acceptance', () => {
    expect(definition('CV', 'CV-02')).toMatchObject({ coverage: 'PARTIAL', acceptance: 'PENDING' });
    expect(definition('CV', 'CV-06')).toMatchObject({ coverage: 'ABSENT', acceptance: 'NOT_IMPLEMENTED' });
    expect(definition('CA', 'CA-05').acceptance).toBe('PENDING');
    expect(() => definition('PI', 'CA-01')).toThrow();
  });
  it('selects intended Angle tests from Playwright full titles without selecting a foreign-identity fixture from another harness', () => {
    for (const title of ['feature-automation.spec.ts CA data-driven ONE selection',
      'creative-angle.spec.ts CA-01/09/15 E2E-05/08', 'generation-guards.spec.ts CA-13 E2E-04'])
      expect(angleTestPattern.test(title)).toBe(true);
    expect(angleTestPattern.test('generation-guards.spec.ts PI-04 CS-06 CA-14 E2E-06 foreign identity')).toBe(false);
  });
  it('supports unified dashboards and preserves explicit CS legacy configuration', () => {
    expect(dashboardEnabled('CS', { RECUT_K6_DASHBOARD: '1' })).toBe(true);
    expect(dashboardEnabled('CS', { RECUT_K6_DASHBOARD: '1', RECUT_CS_K6_DASHBOARD: '0' })).toBe(false);
    expect(dashboardEnabled('PI', { RECUT_CS_K6_DASHBOARD: '1' })).toBe(true);
    expect(dashboardEnabled('CA', { RECUT_K6_DASHBOARD: '0', RECUT_CS_K6_DASHBOARD: '1' })).toBe(false);
  });
  it('maps60unique cases and never turns unavailable/failing suites into ALL PASS', () => {
    const reports = (['PI', 'CS', 'CA', 'CV'] as const).map(feature => result(feature));
    expect(aggregate(reports)).toMatchObject({ canonicalCases: 60, completeCanonicalMapping: true, exitCode: 0,
      checks: { passed: 8 }, business: { PENDING: 60 } });
    expect(aggregate([...reports.slice(0, 3), result('CV', 2)])).toMatchObject({ exitCode: 2, performanceUnavailable: 1 });
    const failed = { ...result('CA'), exitCode: 1 };
    expect(aggregate([reports[0], reports[1], failed, reports[3]]).exitCode).toBe(1);
    expect(aggregate(reports.slice(0, 3)).completeCanonicalMapping).toBe(false);
    expect(aggregate([reports[0], reports[0], reports[2], reports[3]]).completeCanonicalMapping).toBe(false);
    const inconsistent = { ...result('PI'), checks: { passed: 1, failed: 1, skipped: 0, notRun: 0 } };
    expect(aggregate([inconsistent, ...reports.slice(1)]).exitCode).toBe(1);
  });
  it('retains nonzero child exit and exact stdout/stderr evidence', async () => {
    const dir = directory();
    const output = await execute(['-e', 'console.log("unit stdout");console.error("unit stderr");process.exitCode=7'], path.join(dir, 'child.log'), process.env);
    expect(output).toEqual({ exit: 7, interrupted: false });
    expect(fs.readFileSync(path.join(dir, 'child.log'), 'utf8')).toContain('unit stdout');
    expect(fs.readFileSync(path.join(dir, 'child.log'), 'utf8')).toContain('unit stderr');
  });
  it('marks timed-out owned subprocesses interrupted and releases listeners/logs', async () => {
    const before = process.listenerCount('SIGTERM');
    const dir = directory();
    const output = await execute(['-e', 'setInterval(()=>{},1000)'], path.join(dir, 'child.log'), process.env, 100);
    expect(output.interrupted).toBe(true); expect(output.exit).not.toBe(0);
    expect(process.listenerCount('SIGTERM')).toBe(before);
    fs.unlinkSync(path.join(dir, 'child.log'));
  });
  it('fails closed for invalid or mismatched cleanup ownership without replacing existing proof', async () => {
    expect(() => validateOwnership({ runId: 'invalid', project: 'other', pid: 1 })).toThrow();
    expect(() => validateOwnership({ runId: 'a'.repeat(20), project: 'recut-cs13-' + 'a'.repeat(20), pid: -1 })).toThrow();
    const dir = directory();
    write(dir, 'ownership.json', { runId: 'a'.repeat(20), project: 'recut-cs13-' + 'a'.repeat(20), pid: process.pid });
    const wrong = { runId: 'b'.repeat(20), project: 'recut-cs13-' + 'b'.repeat(20), cleanup: 'PASS' };
    write(dir, 'cleanup.json', wrong);
    const blockers: string[] = [];
    await cleanup(dir, blockers);
    expect(blockers).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'cleanup.json'), 'utf8'))).toEqual(wrong);
    expect(fs.existsSync(path.join(dir, 'cleanup-unverified.json'))).toBe(true);
  });
  it('retains a matching owned cleanup proof and never manufactures proof for an unstarted environment', async () => {
    const dir = directory();
    const owner = { runId: 'c'.repeat(20), project: 'recut-cs13-' + 'c'.repeat(20), pid: process.pid };
    write(dir, 'ownership.json', owner); write(dir, 'cleanup.json', { ...owner, cleanup: 'PASS' });
    const blockers: string[] = [];
    await cleanup(dir, blockers);
    expect(blockers).toEqual([]);
    const absent = directory(); await cleanup(absent, blockers);
    expect(fs.existsSync(path.join(absent, 'cleanup.json'))).toBe(false);
  });
});

describe('truthful feature reporting', () => {
  it('retains native k6 boolean/object threshold semantics and unavailable metrics', () => {
    expect(thresholdsPass({ metric: { thresholds: { 'rate<1': false } } })).toBe(true);
    expect(thresholdsPass({ metric: { thresholds: { 'rate<1': true } } })).toBe(false);
    expect(thresholdsPass({ metric: { thresholds: { 'rate<1': { ok: false } } } })).toBe(false);
    expect(thresholdsPass({})).toBe(false);
    expect(performance(directory(), 'PI')).toMatchObject({ status: 'BLOCKED' });
    expect(performance(directory(), 'CV')).toMatchObject({ status: 'NOT_AVAILABLE' });
  });
  it('reads separate p95/p99 and request/iteration counts from current structured metrics', () => {
    const dir = directory();
    write(dir, 'k6-execution.json', { exit: 0 });
    write(dir, 'k6-summary.json', { metrics: {
      pi_http_duration: { avg: 10, min: 5, med: 8, 'p(95)': 20, 'p(99)': 30, max: 35, thresholds: { 'p(95)<500': false } },
      pi_requests: { count: 14, rate: 4 }, pi_error_rate: { value: 0 }, iterations: { count: 14 },
      http_reqs: { count: 15 }, vus: { max: 1 }, vus_max: { value: 1 },
    } });
    fs.writeFileSync(path.join(dir, 'k6-stdout.log'), 'running (3.5s), 0/1 VUs, 14 complete and 0 interrupted iterations\n');
    fs.writeFileSync(path.join(dir, 'k6-stderr.log'), '');
    fs.writeFileSync(path.join(dir, 'k6-raw.jsonl'), '{"type":"Metric","metric":"pi_requests"}\n');
    const metric = performance(dir, 'PI', { scenarioId: 'pi-smoke', caseId: 'PI-01', operation: 'product-save', vus: 1, durationSeconds: 3, pauseSeconds: .2, p95Ms: 500, maxErrorRate: 0 });
    expect(metric).toMatchObject({ status: 'PASS', p95: 20, p99: 30, businessRequests: 14, httpRequests: 15,
      iterations: 14, actualSeconds: 3.5, errorRate: 0 });
    write(dir, 'k6-execution.json', { exit: 99 });
    expect(performance(dir, 'PI', { scenarioId: 'pi-smoke', caseId: 'PI-01', operation: 'product-save', vus: 1, durationSeconds: 3, pauseSeconds: .2, p95Ms: 500, maxErrorRate: 0 }).status).toBe('FAIL');
  });
  it('keeps failed/missing browser execution and absent CV capability out of business PASS', () => {
    const dir = directory();
    const config = { feature: 'CV', suite: { cases: result('CV').cases, workloads: [] } } as unknown as FeatureConfig;
    write(dir, 'playwright.json', { suites: [{ specs: [{ title: 'CV capability assessment', tests: [{ results: [{ status: 'passed' }] }] },
      { title: 'CV domain ONE change', tests: [{ results: [{ status: 'passed' }] }] }] }] });
    write(dir, 'cleanup.json', { cleanup: 'PASS' });
    const report = featureReport(dir, 'CV', config, 0, [], {});
    expect(report).toMatchObject({ exitCode: 2, automationOutcome: 'BLOCKED', checks: { passed: 2 }, performance: { status: 'NOT_AVAILABLE' } });
    expect(report.cases.some(item => item.businessAcceptance === 'PASS')).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('No aggregate percentile');
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('Thresholds passed');
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('min-width:1120px');
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('class="performance-table"');
    expect(fs.existsSync(path.join(dir, 'cases.csv'))).toBe(true);
  });
  it('preserves escaping and prerequisite blockers in reports', () => {
    const dir = directory();
    const report = featureReport(dir, 'PI', undefined, null, ['<script>unsafe fixture</script>'], {});
    expect(report.exitCode).toBe(2);
    expect(fs.readFileSync(path.join(dir, 'index.html'), 'utf8')).toContain('&lt;script&gt;');
    expect(report.cases).toEqual([]);
    const failedDirectory = directory();
    write(failedDirectory, 'playwright.json', { suites: [{ specs: [{ title: 'PI data-driven', tests: [{ results: [{ status: 'failed' }] }] }] }] });
    const config = { feature: 'PI', suite: { cases: result('PI').cases, workloads: [] } } as unknown as FeatureConfig;
    const failed = featureReport(failedDirectory, 'PI', config, 1, ['Fixture failed'], {});
    expect(failed.exitCode).toBe(1);
    expect(failed.cases.some(item => item.businessAcceptance === 'FAIL')).toBe(false);
  });
  it('runs the fixture exporter and Python negative/data-driven regressions', () => {
    execFileSync(process.env.RECUT_CS_PYTHON ?? 'python', ['tests/frontend/feature_data_test.py'], { timeout: 30000 });
  }, 35000);
});
