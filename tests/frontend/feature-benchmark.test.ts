import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from '../../scripts/testing/features/report';
import { parseArguments, run } from '../../scripts/testing/features/run.mts';
import { benchmarkSummary, renderBenchmark } from '../../scripts/testing/features/benchmark';
import { caseAudit } from '../../scripts/testing/features/acceptance';
import type { FeatureReport, Workload } from '../../scripts/testing/features/model';

let root: string;
beforeAll(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-benchmark-unit-')); });
afterAll(() => {
  if (path.dirname(fs.realpathSync(root)) !== fs.realpathSync(os.tmpdir())
    || fs.lstatSync(root).isSymbolicLink() || !path.basename(root).startsWith('recut-benchmark-unit-'))
    throw Error('Refusing unowned unit cleanup');
  fs.rmSync(root, { recursive: true });
});
const workload: Workload = { scenarioId: 'pi-normal', caseId: 'PI-01', operation: 'product-save',
  vus: 2, durationSeconds: 10, pauseSeconds: .2, p95Ms: 1500, maxErrorRate: 0 };
const write = (directory: string, file: string, value: unknown) => fs.writeFileSync(path.join(directory, file), JSON.stringify(value));
function fixture() {
  const directory = fs.mkdtempSync(path.join(root, 'case-'));
  write(directory, 'k6-execution.json', { exit: 0 });
  write(directory, 'k6-summary.json', { metrics: {
    pi_http_duration: { avg: 10, min: 5, med: 9, max: 20, 'p(95)': 18, 'p(99)': 19,
      thresholds: { 'p(95)<1500': false } },
    pi_requests: { count: 20, rate: 1.96 }, pi_error_rate: { value: 0 },
    iterations: { count: 20 }, http_reqs: { count: 21 },
    vus: { min: 0, max: 2, value: 0 }, vus_max: { min: 5, max: 5, value: 5 },
  } });
  fs.writeFileSync(path.join(directory, 'k6-stdout.log'),
    'running (10.2s), 0/5 VUs, 20 complete and 0 interrupted iterations\n');
  fs.writeFileSync(path.join(directory, 'k6-stderr.log'), '');
  fs.writeFileSync(path.join(directory, 'k6-raw.jsonl'), '{"type":"Metric","metric":"pi_requests"}\n');
  return directory;
}

describe('H4 observed performance and fail-closed reporting', () => {
  it('distinguishes observed concurrency from allocated maximum', () => {
    expect(performance(fixture(), 'PI', workload)).toMatchObject({ status: 'PASS', observedVus: 2, vuMax: 5 });
  });
  it('retains native runtime/completion independently of the counter interval', () => {
    expect(performance(fixture(), 'PI', workload)).toMatchObject({ runtimeSeconds: 10.2,
      completedIterations: 20, interruptedIterations: 0, actualSeconds: 20 / 1.96 });
  });
  it('rejects empty numeric metrics despite a successful executable/threshold', () => {
    const directory = fixture();
    const summary = JSON.parse(fs.readFileSync(path.join(directory, 'k6-summary.json'), 'utf8'));
    summary.metrics.pi_http_duration = { thresholds: { 'p(95)<1500': false } };
    write(directory, 'k6-summary.json', summary);
    expect(performance(directory, 'PI', workload).status).toBe('FAIL');
  });
  it('requires native streams and raw evidence for successful performance', () => {
    const directory = fixture();
    fs.unlinkSync(path.join(directory, 'k6-raw.jsonl'));
    expect(performance(directory, 'PI', workload).status).toBe('FAIL');
  });
  it('accepts only explicit one/three sequential repetitions', () => {
    expect(parseArguments(['--feature', 'PI', '--profile', 'normal', '--repeat', '3'])['--repeat']).toBe('3');
    for (const value of ['0', '2', '4', '3.0', 'unbounded'])
      expect(() => parseArguments(['--feature', 'PI', '--repeat', value])).toThrow();
  });
  it('rejects malformed summary roots and nonfinite operation values', () => {
    for (const summary of [{}, { metrics: null }, { metrics: [] }]) {
      const directory = fixture(); write(directory, 'k6-summary.json', summary);
      expect(performance(directory, 'PI', workload).status).toBe('FAIL');
    }
  });
  it('keeps all45 source diagnoses and unresolved capability/contract limits', () => {
    for (const feature of ['PI', 'CA', 'CV'] as const) for (let index = 1; index <= 15; index++) {
      const audit = caseAudit(feature, feature + '-' + String(index).padStart(2, '0'))!;
      expect(audit.verification).toBe('VERIFIED'); expect(audit.sources.length).toBeGreaterThan(0);
      expect(audit.requiredChange).toBeTruthy();
    }
    expect(caseAudit('CA', 'CA-10')!.causes).toContain('C');
    expect(caseAudit('PI', 'PI-07')!.causes).toContain('D');
    expect(caseAudit('CS', 'CS-01')).toBeUndefined();
  });
  it('compares three consistent runs without pooled percentile claims', () => {
    const directory = fs.mkdtempSync(path.join(root, 'comparison-'));
    const runs = [1, 2, 3].map(index => {
      const evidence = fixture(); fs.writeFileSync(path.join(evidence, 'index.html'), 'Synthetic unit report');
      const report: FeatureReport = { feature: 'PI', exitCode: 0, automationOutcome: 'PASS', evidenceDirectory: evidence,
        browserExit: 0, cleanup: 'PASS', cases: [], checks: { passed: 1, failed: 0, skipped: 0, notRun: 0 }, blockers: [],
        performance: { ...performance(evidence, 'PI', workload), p95: index * 10 },
        metadata: { sourceWorkbookSha256: 'a'.repeat(64), gitHead: 'unit', hardware: { cpu: 'unit' } } };
      return { index, exitCode: 0, directory: evidence, reports: [report] };
    });
    expect(benchmarkSummary(runs)).toMatchObject({ outcome: 'PASS', completedRuns: 3 });
    renderBenchmark(directory, runs);
    const report = JSON.parse(fs.readFileSync(path.join(directory, 'benchmark.json'), 'utf8'));
    expect(report.runs.map((item: typeof runs[number]) => item.reports[0].performance.p95)).toEqual([10, 20, 30]);
    expect(report.p95).toBeUndefined();
    expect(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')).toContain('No pooled or averaged percentile');
    const unavailable = structuredClone(runs); unavailable[1].reports[0].performance.status = 'NOT_AVAILABLE';
    expect(benchmarkSummary(unavailable).exitCode).toBe(2);
    const failed = structuredClone(runs); failed[1].reports[0].exitCode = 1;
    expect(benchmarkSummary(failed).exitCode).toBe(1);
    const mismatched = structuredClone(runs); mismatched[1].reports[0].performance.vus = 3;
    expect(benchmarkSummary(mismatched).exitCode).toBe(2);
    expect(benchmarkSummary(runs.map(item => ({ ...item, reports: [] }))).exitCode).toBe(2);
  });
  it('preserves a benchmark failure report when profile setup cannot start', async () => {
    const output = fs.mkdtempSync(path.join(root, 'setup-failure-'));
    expect(await run(['--feature', 'CS', '--profile', 'normal', '--repeat', '3', '--python',
      path.join(root, 'absent-python'), '--output-root', output])).toBe(1);
    const directory = path.join(output, fs.readdirSync(output)[0]);
    const report = JSON.parse(fs.readFileSync(path.join(directory, 'benchmark.json'), 'utf8'));
    expect(report).toMatchObject({ outcome: 'FAIL', completedRuns: 1 });
    expect(report.runs[0].reports[0]).toMatchObject({ cleanup: 'UNVERIFIED', metadata: { setupException: true } });
    expect(fs.existsSync(path.join(directory, 'index.html'))).toBe(true);
  });
});
