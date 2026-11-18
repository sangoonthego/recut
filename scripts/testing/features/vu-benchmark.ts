import fs from 'node:fs';
import path from 'node:path';
import { captureK6, replayK6 } from '../creative-setup/k6-output';
import { escapeHtml } from '../creative-setup/report';
import { performance, readJson, writeJson } from './report';
import type { Feature, Performance, Workload } from './model';

export type VuOptions = { vus: number[]; durationSeconds: number };
export type VuPlan = { feature: Feature; executor: 'constant-vus'; source: Workload | null;
  options: VuOptions; levels: Workload[]; sourceOfSettings: string; dataReference: string };
export type VuLevel = { directory: string; workload: Workload; performance: Performance };
export type VuComparison = { feature: Feature; status: Performance['status']; reason: string | null;
  plan: VuPlan; levels: VuLevel[]; interrupted: boolean; changes: ReturnType<typeof compareLevels> };

export function parseVuOptions(options: Record<string, string>): VuOptions | undefined {
  const list = options['--benchmark-vus'];
  const duration = options['--benchmark-duration'];
  if (list === undefined && duration === undefined) return;
  if (list !== '1,5,10') throw Error('Use the ordered distinct benchmark VUs 1,5,10');
  if (options['--repeat'] && options['--repeat'] !== '1' || options['--profile'] && options['--profile'] !== 'smoke')
    throw Error('VU comparison uses the source smoke row and one execution per level. Select repeat/profile separately.');
  if (!/^[1-9]\d*(s|m)$/.test(duration ?? '60s')) throw Error('Benchmark duration must be positive whole seconds or minutes');
  const text = duration ?? '60s';
  const durationSeconds = Number(text.slice(0, -1)) * (text.endsWith('m') ? 60 : 1);
  if (!Number.isSafeInteger(durationSeconds) || (durationSeconds * 3 + 900) * 1000 > 2147483647)
    throw Error('Benchmark duration exceeds supported process timer range');
  return { vus: [1, 5, 10], durationSeconds };
}

export function createVuPlan(directory: string, feature: Feature, options: Record<string, string>,
  config: { suite: { workloads: Workload[] } }) {
  const requested = parseVuOptions(options);
  if (!requested) return;
  const source = config.suite.workloads.find(item => item.operation === (feature === 'CS' ? 'api-save' : feature === 'PI' ? 'product-save' : 'angle-read')) ?? null;
  if (feature !== 'CV' && !source) throw Error('A validated source API workload is required');
  const plan: VuPlan = { feature, executor: 'constant-vus', source, options: requested,
    levels: source ? requested.vus.map(vus => ({ ...source, vus, durationSeconds: requested.durationSeconds })) : [],
    sourceOfSettings: 'Explicit CLI VU/duration override of validated Excel source. Thresholds and pacing retain source values.',
    dataReference: feature === 'CS' ? 'requests.base / suite.data.base' : 'suite.data.base' };
  writeJson(path.join(directory, 'benchmark-plan.json'), plan);
  return plan;
}

export function compareLevels(levels: VuLevel[]) {
  const baseline = levels.find(level => level.workload.vus === 1)?.performance;
  const delta = (base: number | undefined, value: number | undefined) => base === undefined || value === undefined
    ? null : { absolute: value - base, percent: base === 0 ? null : (value - base) / base * 100 };
  return levels.filter(level => level.workload.vus !== 1).map(level => ({ vus: level.workload.vus,
    throughput: delta(baseline?.throughput, level.performance.throughput),
    p95: delta(baseline?.p95, level.performance.p95),
    errorRate: delta(baseline?.errorRate, level.performance.errorRate) }));
}

export function renderVuComparison(directory: string, feature: Feature, plan: VuPlan, levels: VuLevel[]): VuComparison {
  const failed = levels.some(level => level.performance.status === 'FAIL');
  const unavailable = feature === 'CV';
  const complete = levels.length === 3 && levels.every((level, index) => level.workload.vus === plan.options.vus[index]
    && level.performance.status === 'PASS');
  const interrupted = levels.some(level => {
    const execution = readJson<{ signal?: string; errorCode?: string; exit: number }>(path.join(level.directory, 'k6-execution.json'));
    return execution?.signal || execution?.errorCode || execution?.exit === 105 || execution?.exit === 130
      || (level.performance.interruptedIterations ?? 0) > 0;
  });
  const result: VuComparison = { feature, plan, levels, interrupted, changes: compareLevels(levels),
    status: unavailable ? 'NOT_AVAILABLE' : failed ? 'FAIL' : complete ? 'PASS' : 'BLOCKED',
    reason: unavailable ? 'No durable public CV API operation is implemented.' : complete ? null : 'One or more benchmark levels failed or did not complete.' };
  writeJson(path.join(directory, 'benchmark-comparison.json'), result);
  const rows = levels.map(level => ({ ...level.performance, directory: path.relative(directory, level.directory).replaceAll('\\', '/') }));
  const keys = ['vus', 'durationSeconds', 'runtimeSeconds', 'actualSeconds', 'observedVus', 'vuMax', 'iterations',
    'completedIterations', 'interruptedIterations', 'businessRequests', 'successfulOperations', 'httpRequests', 'httpRequestRate',
    'httpMean', 'httpMedian', 'httpP95', 'httpP99', 'httpMax', 'httpErrorRate', 'mean', 'p50', 'p95', 'p99', 'max',
    'throughput', 'errorRate', 'checksTotal', 'checksPassed', 'checksFailed', 'thresholdsPassed', 'status', 'directory'];
  const quote = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  fs.writeFileSync(path.join(directory, 'benchmark-comparison.csv'), keys.map(quote).join(',') + '\n' + rows.map(row => keys
    .map(key => quote((row as Record<string, unknown>)[key])).join(',')).join('\n'), { flag: 'wx' });
  const e = escapeHtml;
  const cells = rows.map(row => `<tr>${keys.map(key => {
    const value = (row as Record<string, unknown>)[key];
    return `<td>${key === 'directory' ? ['level-performance.json', 'performance.csv', 'config.json', 'k6-execution.json',
      'k6-summary.json', 'k6-raw.jsonl', 'k6-stdout.log', 'k6-stderr.log', 'k6-' + row.vus + 'vu.html']
      .filter(file => fs.existsSync(path.join(directory, String(value), file)))
      .map(file => `<a href="${e(value)}/${e(file)}">${e(file)}</a>`).join('<br>')
      : e(typeof value === 'number' ? Number(value.toFixed(4)) : value ?? 'UNAVAILABLE')}</td>`;
  }).join('')}</tr>`).join('');
  const summaryKeys = ['vus', 'durationSeconds', 'businessRequests', 'p50', 'p95', 'p99', 'throughput', 'errorRate', 'thresholdsPassed', 'status'];
  const summaryRows = rows.map(row => `<tr>${summaryKeys.map(key => {
    const value = (row as Record<string, unknown>)[key];
    return `<td>${e(typeof value === 'number' ? Number(value.toFixed(3)) : value ?? 'UNAVAILABLE')}</td>`;
  }).join('')}</tr>`).join('');
  fs.writeFileSync(path.join(directory, 'benchmark-comparison.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReCut VU comparison</title>
    <style>body{font:15px system-ui;margin:24px;background:#faf9f8;color:#202020}.scroll{overflow:auto}table{border-collapse:collapse;background:white;width:max-content}td,th{padding:10px;border:1px solid #ddd;min-width:90px;text-align:left}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#9d1836}</style>
    <h1>${e(feature)} API VU comparison</h1><p>${e(result.status)} ${e(result.reason ?? '')}</p>
    <p>One functional suite. Independent sequential constant-vus scenarios. Readiness is included in HTTP totals and excluded from business counters. API VUs are concurrent API clients. Deterministic providers, owned local PostgreSQL, zero measured warmups and 6s graceful stop. Each level retains its own percentiles. This exploratory run measures the stated endpoint under these conditions.</p>
    <div class="scroll"><table><tr>${['API VUs', 'Seconds', 'Operations', 'p50 ms', 'p95 ms', 'p99 ms', 'Operations/s', 'Error rate', 'Thresholds passed', 'Status'].map(key => `<th>${e(key)}</th>`).join('')}</tr>${summaryRows}</table></div>
    <details><summary>Full HTTP, operation, check metrics and evidence</summary><div class="scroll"><table><tr>${keys.map(key => `<th>${e(key)}</th>`).join('')}</tr>${cells}</table></div></details>
    <h2>Changes from 1 VU</h2><p>Absolute changes use operations/s, milliseconds and error-rate fractions. Percentage change is unavailable when the baseline is zero.</p><pre>${e(JSON.stringify(result.changes, null, 2))}</pre>
    <details><summary>Excel source and effective CLI configuration</summary><pre>${e(JSON.stringify(plan, null, 2))}</pre></details></html>`, { flag: 'wx' });
  return result;
}

export async function executeVuLevels(settings: { directory: string; feature: Exclude<Feature, 'CV'>;
  config: object; command: string; dashboard: boolean; environment: NodeJS.ProcessEnv;
  prepare: (vus: number) => Promise<string[]>; verify: (projects: string[]) => Promise<void> }) {
  const plan = readJson<VuPlan>(path.join(settings.directory, 'benchmark-plan.json'));
  if (!plan || plan.feature !== settings.feature) throw Error('Matching benchmark plan required');
  const levels: VuLevel[] = [];
  try {
    for (const workload of plan.levels) {
      const directory = path.join(settings.directory, 'k6-' + workload.vus + 'vu');
      fs.mkdirSync(directory);
      const config = structuredClone(settings.config) as { suite: { workloads: Workload[] }; scenarios?: Record<string, unknown> };
      config.suite.workloads = config.suite.workloads.map(item => item.operation === workload.operation ? workload : item);
      if (settings.feature === 'CS') config.scenarios![workload.scenarioId] = {
        ...config.scenarios![workload.scenarioId] as object, vus: workload.vus, durationSeconds: workload.durationSeconds };
      writeJson(path.join(directory, 'config.json'), config);
      writeJson(path.join(directory, 'k6-options.json'), {});
      const projects = await settings.prepare(workload.vus);
      const dashboardName = 'k6-' + workload.vus + 'vu.html';
      const environment = { ...settings.environment, RECUT_VU_BENCHMARK: '1',
        RECUT_FEATURE_CONFIG: path.join(directory, 'config.json'), RECUT_FEATURE_PROJECTS: JSON.stringify(projects),
        RECUT_PERF_CONFIG: path.join(directory, 'config.json'), RECUT_PERF_PROJECTS: JSON.stringify(projects),
        RECUT_PERF_SCENARIO: workload.scenarioId, RECUT_PERF_RUN_ID: settings.environment.RECUT_FEATURE_RUN_ID,
        RECUT_PERF_TOKEN: settings.environment.RECUT_FEATURE_PERF_TOKEN,
        K6_NO_USAGE_REPORT: 'true', K6_NO_COLOR: 'true', K6_WEB_DASHBOARD: settings.dashboard ? 'true' : 'false',
        K6_WEB_DASHBOARD_PORT: '-1', K6_WEB_DASHBOARD_HOST: '127.0.0.1', K6_WEB_DASHBOARD_OPEN: 'false',
        K6_WEB_DASHBOARD_PERIOD: '500ms', K6_WEB_DASHBOARD_EXPORT: settings.dashboard ? path.join(directory, dashboardName) : '' };
      const execution = captureK6(settings.command, ['run', '--config', path.join(directory, 'k6-options.json'),
        '--summary-export', path.join(directory, 'k6-summary.json'), '--out', 'json=' + path.join(directory, 'k6-raw.jsonl'),
        'scripts/performance/' + (settings.feature === 'CS' ? 'creative-setup-save.js' : 'feature-api.js')], environment, directory,
      { timeoutMs: (workload.durationSeconds + 36) * 1000 });
      writeJson(path.join(directory, 'k6-execution.json'), { ...execution, scenarioId: workload.scenarioId, projects,
        dashboard: settings.dashboard ? { export: dashboardName, httpPort: -1 } : null });
      const metrics = performance(directory, settings.feature, workload);
      if (metrics.status === 'BLOCKED' && execution.exit !== 0) {
        metrics.status = 'FAIL';
        metrics.reason = 'k6 exited before complete metrics were produced';
      }
      const required = [metrics.httpRequestRate, metrics.httpMean, metrics.httpMedian, metrics.httpP95, metrics.httpP99,
        metrics.httpMax, metrics.httpErrorRate, metrics.checksTotal, metrics.checksPassed, metrics.checksFailed];
      if (metrics.status === 'PASS' && required.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)) {
        metrics.status = 'FAIL'; metrics.reason = 'Required HTTP/check metrics are missing or malformed';
      }
      if (settings.dashboard && (!fs.existsSync(path.join(directory, dashboardName)) || !fs.statSync(path.join(directory, dashboardName)).size)) {
        metrics.status = 'FAIL'; metrics.reason = 'Requested dashboard export is missing';
      }
      let verificationError: unknown;
      if (!execution.signal && !execution.errorCode) {
        try { await settings.verify(projects); }
        catch (error) {
          verificationError = error;
          metrics.status = 'FAIL'; metrics.reason = 'Post-load ownership/persistence verification failed';
        }
      }
      writeJson(path.join(directory, 'level-performance.json'), metrics);
      const metricKeys = Object.keys(metrics);
      const csvQuote = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
      fs.writeFileSync(path.join(directory, 'performance.csv'), metricKeys.map(csvQuote).join(',') + '\n'
        + metricKeys.map(key => csvQuote((metrics as Record<string, unknown>)[key])).join(','), { flag: 'wx' });
      levels.push({ directory, workload, performance: metrics });
      if (verificationError) throw verificationError;
      if (execution.signal || execution.errorCode || execution.exit === 105 || execution.exit === 130
        || (metrics.interruptedIterations ?? 0) > 0) break;
    }
    } finally {
    renderVuComparison(settings.directory, settings.feature, plan, levels);
  }
  return readJson<VuComparison>(path.join(settings.directory, 'benchmark-comparison.json'))!;
}

export function replayVuLevels(directory: string, discovery: Parameters<typeof replayK6>[1]) {
  const plan = readJson<VuPlan>(path.join(directory, 'benchmark-plan.json'));
  if (!plan || plan.feature === 'CV') return false;
  for (const workload of plan.levels) {
    console.log('\nBENCHMARK — ' + workload.vus + ' API VUs / ' + workload.durationSeconds + 's');
    replayK6(path.join(directory, 'k6-' + workload.vus + 'vu'), discovery);
  }
  const comparison = readJson<VuComparison>(path.join(directory, 'benchmark-comparison.json'));
  console.log('\nPHASE 3 — VU COMPARISON\n' + (comparison?.status ?? 'BLOCKED'));
  if (comparison) console.table(comparison.levels.map(({ workload, performance: metric }) => ({
    VUs: workload.vus, seconds: workload.durationSeconds, operations: metric.businessRequests,
    p50: metric.p50?.toFixed(3), p95: metric.p95?.toFixed(3), p99: metric.p99?.toFixed(3),
    operationsPerSecond: metric.throughput?.toFixed(3), errorRate: metric.errorRate,
    thresholds: metric.thresholdsPassed, status: metric.status,
  })));
  console.log('Comparison ' + path.join(directory, 'benchmark-comparison.html'));
  return true;
}
