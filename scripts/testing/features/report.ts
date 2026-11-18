import fs from 'node:fs';
import path from 'node:path';
import { browserExecutions, escapeHtml } from '../creative-setup/report';
import { definition, featureNames } from './catalog';
import { caseAudit } from './acceptance';
import type { Feature, FeatureConfig, FeatureReport, Performance, Workload } from './model';

export const readJson = <T>(file: string): T | undefined => fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, 'utf8')) as T : undefined;
export const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, JSON.stringify(value, null, 2), { flag: 'wx' });
type Metric = { values?: Record<string, number>; thresholds?: Record<string, boolean | { ok: boolean }> } & Record<string, unknown>;

export function thresholdsPass(metrics: Record<string, Metric>) {
  const results = Object.values(metrics).flatMap(metric => Object.values(metric.thresholds ?? {}));
  return results.length > 0 && results.every(result => typeof result === 'boolean' ? !result : result.ok === true);
}

export function nativeRuntime(stdout: string) {
  const matches = [...stdout.matchAll(/running \((?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s\),\s*\d+\/\d+ VUs,\s*(\d+) complete and (\d+) interrupted iterations/g)];
  const last = matches.at(-1);
  return last ? { runtimeSeconds: Number(last[1] ?? 0) * 3600 + Number(last[2] ?? 0) * 60 + Number(last[3]),
    completedIterations: Number(last[4]), interruptedIterations: Number(last[5]) } : undefined;
}

export function performance(directory: string, feature: Feature, workload?: Workload): Performance {
  if (feature === 'CV') return { status: 'NOT_AVAILABLE', reason: 'No durable public Controlled Variants/experiment/render endpoint exists. Pure domain rules are not an API performance workload.' };
  const comparison = readJson<import('./vu-benchmark').VuComparison>(path.join(directory, 'benchmark-comparison.json'));
  if (comparison) return { status: comparison.status, reason: comparison.reason,
    operation: comparison.plan.source?.operation, profile: 'benchmark-vus',
    simulation: 'Three independent API load levels. Per-level metrics and source/effective configuration are in benchmark-comparison.json.' };
  const execution = readJson<{ exit: number }>(path.join(directory, 'k6-execution.json'));
  const summary = readJson<{ metrics: Record<string, Metric> }>(path.join(directory, 'k6-summary.json'));
  if (!execution || !summary || !workload) return { status: 'BLOCKED', reason: 'No complete current-run k6 execution, workload and structured metrics.' };
  if (!summary.metrics || typeof summary.metrics !== 'object' || Array.isArray(summary.metrics))
    return { status: 'FAIL', reason: 'Malformed current-run metrics summary.' };
  const prefix = feature === 'CS' ? 'save' : feature.toLowerCase();
  const metric = (name: string) => summary.metrics[name]?.values ?? summary.metrics[name] as Record<string, number> | undefined;
  const duration = metric(prefix + '_http_duration');
  const requests = metric(prefix + '_requests');
  const errors = metric(prefix + '_error_rate');
  const iterations = metric('iterations');
  const http = metric('http_reqs');
  if (!duration || !requests || !errors || !iterations || !http) return { status: 'FAIL', reason: 'Required actual operation/HTTP metrics are missing.' };
  const observedVus = metric('vus')?.max;
  const vuMax = metric('vus_max')?.max ?? metric('vus_max')?.value;
  const errorRate = errors.value ?? errors.rate;
  const numeric = [duration.avg, duration.min, duration.med, duration.max, duration['p(95)'], duration['p(99)'],
    requests.count, requests.rate, iterations.count, http.count, observedVus, vuMax, errorRate];
  const files = ['k6-stdout.log', 'k6-stderr.log', 'k6-raw.jsonl'].map(file => path.join(directory, file));
  const completeEvidence = files.every(file => fs.existsSync(file)) && files.filter(file => !file.endsWith('stderr.log')).every(file => fs.statSync(file).size > 0);
  if (!completeEvidence || numeric.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    || requests.count <= 0 || requests.rate <= 0 || iterations.count <= 0 || http.count < requests.count || errorRate > 1)
    return { status: 'FAIL', reason: 'Incomplete current-run native/raw evidence or finite operation metrics.' };
  const runtime = nativeRuntime(fs.readFileSync(files[0], 'utf8'));
  if (!runtime || runtime.completedIterations !== iterations.count)
    return { status: 'FAIL', reason: 'Native final runtime/completion evidence is missing or inconsistent.' };
  const passed = thresholdsPass(summary.metrics);
  const successful = execution.exit === 0 && passed && runtime.interruptedIterations === 0;
  const httpDuration = metric('http_req_duration');
  const checks = metric('checks');
  const httpErrors = metric('http_req_failed');
  return { status: successful ? 'PASS' : 'FAIL', reason: successful ? null : 'k6 execution, interrupted iterations or configured operational thresholds failed.',
    operation: workload.operation, profile: workload.scenarioId, scenarioId: workload.scenarioId, vus: workload.vus,
    method: feature === 'CA' ? 'GET' : 'PUT',
    endpoint: '/api/v1/projects/{projectId}/' + (feature === 'PI' ? 'product' : feature === 'CA' ? 'creative-angles' : 'creative-setup'),
    observedVus, vuMax, ...runtime,
    durationSeconds: workload.durationSeconds, gracefulStopSeconds: 6,
    pauseSeconds: workload.pauseSeconds, p95BudgetMs: workload.p95Ms, maxErrorRate: workload.maxErrorRate, measuredWarmups: 0,
    actualSeconds: requests.rate > 0 ? requests.count / requests.rate : undefined,
    iterations: iterations.count, businessRequests: requests.count, httpRequests: http.count,
    p50: duration.med, p95: duration['p(95)'], p99: duration['p(99)'], mean: duration.avg, max: duration.max,
    throughput: requests.rate, errorRate, thresholdsPassed: passed,
    successfulOperations: Math.round(requests.count * (1 - errorRate)), httpRequestRate: http.rate,
    httpMean: httpDuration?.avg, httpMedian: httpDuration?.med, httpP95: httpDuration?.['p(95)'],
    httpP99: httpDuration?.['p(99)'], httpMax: httpDuration?.max, httpErrorRate: httpErrors?.value ?? httpErrors?.rate,
    checksPassed: checks?.passes, checksFailed: checks?.fails,
    checksTotal: checks ? checks.passes + checks.fails : undefined,
    simulation: 'Real public HTTP and owned PostgreSQL. The local proxy injects the owned dev identity. Deterministic AI providers. Public API latency excludes model inference. Fixture generation/readiness precedes measured operations.' };
}

export function checkCounts(executions: ReturnType<typeof browserExecutions>) {
  return { passed: executions.filter(test => test.status === 'passed').length,
    failed: executions.filter(test => ['failed', 'timedOut', 'interrupted'].includes(test.status)).length,
    skipped: executions.filter(test => test.status === 'skipped').length,
    notRun: executions.filter(test => !['passed', 'failed', 'timedOut', 'interrupted', 'skipped'].includes(test.status)).length };
}

export function featureReport(directory: string, feature: Exclude<Feature, 'CS'>, config: FeatureConfig | undefined,
  browserExit: number | null, blockers: string[], metadata: Record<string, unknown>): FeatureReport {
  const browser = readJson<Parameters<typeof browserExecutions>[0]>(path.join(directory, 'playwright.json'));
  const executions = browserExecutions(browser ?? {});
  const checks = checkCounts(executions);
  const cleanupRecord = readJson<{ cleanup: string }>(path.join(directory, 'cleanup.json'));
  const environment = fs.existsSync(path.join(directory, 'environment.json')) || fs.existsSync(path.join(directory, 'ownership.json'));
  const cleanup = fs.existsSync(path.join(directory, 'cleanup-unverified.json')) ? 'UNVERIFIED'
    : cleanupRecord?.cleanup ?? (environment ? 'UNVERIFIED' : 'NOT_STARTED');
  const perf = performance(directory, feature, config?.suite.workloads[0]);
  const cases = (config?.suite.cases ?? []).map(canonical => {
    const rule = definition(feature, canonical.caseId);
    const matches = rule.titles.map(title => executions.filter(test => test.title.includes(title)));
    const tests = matches.flat();
    const failed = tests.some(test => ['failed', 'timedOut', 'interrupted'].includes(test.status));
    const complete = matches.every(group => group.length > 0 && group.every(test => test.status === 'passed'));
    const status = failed ? 'FAIL' : complete ? 'PASS' : browserExit === null ? 'BLOCKED' : 'NOT_RUN';
    return { ...canonical, ...rule, audit: caseAudit(feature, canonical.caseId), automationExecution: status,
      businessAcceptance: rule.acceptance === 'PASS' && !complete ? 'PENDING' as const : rule.acceptance,
      evidence: [...new Set([...tests.flatMap(test => test.evidence.map(file => path.relative(directory, file))),
        ...(tests.length ? ['playwright.json'] : []),
        ...(fs.existsSync(path.join(directory, canonical.caseId + '.json')) ? [canonical.caseId + '.json'] : []),
        ...rule.titles.flatMap(title => title.includes('data-driven') ? ['data-observation.json']
          : title.includes('capability') ? ['capabilities.json'] : title.includes('domain') ? ['domain-observation.json'] : [])
          .filter(file => fs.existsSync(path.join(directory, file)))])] };
  });
  const failed = checks.failed > 0 || browserExit !== null && browserExit !== 0 || perf.status === 'FAIL' || cleanup === 'FAIL' || cleanup === 'UNVERIFIED';
  const blocked = blockers.length > 0 || !config || browserExit === null || perf.status === 'BLOCKED' || perf.status === 'NOT_AVAILABLE';
  const report: FeatureReport = { feature, automationOutcome: failed ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS', exitCode: failed ? 1 : blocked ? 2 : 0,
    evidenceDirectory: directory, browserExit, cleanup, checks, cases, performance: perf, blockers, metadata };
  writeJson(path.join(directory, 'feature-report.json'), report);
  renderReport(directory, [report]);
  return report;
}

export function aggregate(reports: FeatureReport[]) {
  const features = new Set(reports.map(report => report.feature));
  const cases = reports.flatMap(report => report.cases);
  const ids = new Set(cases.map(item => item.caseId));
  const expectedIds = ['PI', 'CS', 'CA', 'CV'].flatMap(feature => Array.from({ length: 15 }, (_, index) => feature + '-' + String(index + 1).padStart(2, '0')));
  const complete = reports.length === 4 && features.size === 4 && cases.length === 60 && ids.size === 60
    && expectedIds.every(id => ids.has(id)) && reports.every(report => report.cases.every(item => item.caseId.startsWith(report.feature + '-')));
  const checks = reports.reduce((sum, report) => ({ passed: sum.passed + report.checks.passed,
    failed: sum.failed + report.checks.failed, skipped: sum.skipped + report.checks.skipped, notRun: sum.notRun + report.checks.notRun }),
  { passed: 0, failed: 0, skipped: 0, notRun: 0 });
  const business = Object.fromEntries(['PASS', 'FAIL', 'PENDING', 'NOT_IMPLEMENTED']
    .map(status => [status, cases.filter(item => item.businessAcceptance === status).length]));
  const failed = reports.some(report => report.exitCode === 1 || report.automationOutcome === 'FAIL' || report.checks.failed > 0
    || report.performance.status === 'FAIL' || ['FAIL', 'UNVERIFIED'].includes(report.cleanup));
  const blocked = !complete || reports.some(report => report.exitCode !== 0 || report.automationOutcome === 'BLOCKED'
    || ['BLOCKED', 'NOT_AVAILABLE'].includes(report.performance.status));
  return { exitCode: failed ? 1 : blocked ? 2 : 0, completeCanonicalMapping: complete,
    automationOutcome: failed ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS', checks, business,
    canonicalCases: cases.length, performanceExecuted: reports.filter(report => ['PASS', 'FAIL'].includes(report.performance.status)).length,
    performanceUnavailable: reports.filter(report => ['BLOCKED', 'NOT_AVAILABLE'].includes(report.performance.status)).length,
    notRunFeatures: (['PI', 'CS', 'CA', 'CV'] as const).filter(feature => !features.has(feature)) };
}

const quote = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
export function renderReport(directory: string, reports: FeatureReport[], unified = false) {
  const allCases = reports.flatMap(report => report.cases.map(item => ({ feature: report.feature, ...item,
    actualBehavior: item.audit?.actualBehavior, rootCauses: item.audit?.causes.join('/'),
    contractStatus: item.audit?.contractStatus, requiredChange: item.audit?.requiredChange,
    verification: item.audit?.verification, sources: item.audit?.sources.join(' | '), evidencePaths: item.evidence.join(' | ') })));
  const comparisons = reports.flatMap(report => {
    const comparison = readJson<import('./vu-benchmark').VuComparison>(path.join(report.evidenceDirectory, 'benchmark-comparison.json'));
    return comparison ? [{ report, comparison }] : [];
  });
  const rows = reports.flatMap(report => {
    const comparison = comparisons.find(item => item.report === report)?.comparison;
    return comparison?.levels.length ? comparison.levels.map(level => ({ feature: report.feature, ...level.performance }))
      : [{ feature: report.feature, ...report.performance }];
  });
  for (const [file, data] of [['cases.csv', allCases], ['performance.csv', rows]] as const) {
    const keys = file === 'cases.csv' ? ['feature', 'caseId', 'description', 'preconditions', 'procedure', 'expectedResult', 'sourceRow',
      'coverage', 'automationExecution', 'businessAcceptance', 'actualBehavior', 'rootCauses', 'contractStatus', 'requiredChange', 'verification', 'sources', 'limitation', 'evidencePaths']
      : ['feature', 'status', 'operation', 'method', 'endpoint', 'profile', 'vus', 'observedVus', 'vuMax', 'durationSeconds', 'gracefulStopSeconds',
        'runtimeSeconds', 'completedIterations', 'interruptedIterations', 'actualSeconds', 'pauseSeconds', 'p95BudgetMs', 'maxErrorRate', 'measuredWarmups',
        'iterations', 'businessRequests', 'httpRequests', 'mean', 'p50', 'p95', 'p99', 'max', 'throughput', 'errorRate', 'thresholdsPassed', 'reason',
        ...(comparisons.length ? ['successfulOperations', 'httpRequestRate', 'httpMean', 'httpMedian', 'httpP95', 'httpP99', 'httpMax', 'httpErrorRate',
          'checksTotal', 'checksPassed', 'checksFailed'] : [])];
    fs.writeFileSync(path.join(directory, file), keys.map(quote).join(',') + '\n' + data.map(row => keys
      .map(key => quote((row as unknown as Record<string, unknown>)[key])).join(',')).join('\n'), { flag: 'wx' });
  }
  const e = escapeHtml;
  const link = (file: string, label: string) => fs.existsSync(file) ? `<a href="${e(path.relative(directory, file).replaceAll('\\', '/'))}">${e(label)}</a>` : '';
  const summary = unified ? aggregate(reports) : null;
  const audit = (item: FeatureReport['cases'][number]) => item.audit ? `<details><summary>Acceptance diagnosis</summary>
    <p>${e(item.audit.verification)} · ${e(item.audit.causes.join('/') || 'No unresolved baseline finding')}</p>
    <p>${e(item.audit.actualBehavior)}</p><p>${e(item.audit.contractStatus)}</p><p>${e(item.audit.requiredChange)}</p>
    <p>${e(item.audit.verificationScope)}</p><ul>${item.audit.sources.map(source => `<li>${e(source)}</li>`).join('')}</ul></details>` : '';
  const details = reports.map(report => `<section><h2>${e(featureNames[report.feature])}</h2>
    <p>Automation ${e(report.automationOutcome)} · checks ${report.checks.passed} passed / ${report.checks.failed} failed / ${report.checks.skipped} skipped · cleanup ${e(report.cleanup)}</p>
    <p>${e(report.performance.simulation ?? report.performance.reason)}</p><p>${report.blockers.map(e).join('<br>')}</p>
    <p>${['benchmark-comparison.html', 'benchmark-comparison.json', 'benchmark-comparison.csv', 'playwright.json', 'feature-report.json', 'k6-summary.json', 'k6-stdout.log', 'k6-raw.jsonl', 'k6-dashboard.html', 'metrics.json', 'cleanup.json']
      .map(file => link(path.join(report.evidenceDirectory, file), file)).filter(Boolean).join(' · ')}</p>
    <div class="scroll"><table><thead><tr><th>Case</th><th>Expected result</th><th>Coverage</th><th>Automation</th><th>Business</th><th>Limits and evidence</th></tr></thead><tbody>${report.cases.map(item => `<tr><td>${e(item.caseId)}<br>${e(item.description)}<details><summary>Canonical procedure</summary><p>${e(item.preconditions)}</p><p>${e(item.procedure)}</p><p>Source row ${e(item.sourceRow)}</p></details></td><td>${e(item.expectedResult)}</td><td>${e(item.coverage)}</td><td>${e(item.automationExecution)}</td><td>${e(item.businessAcceptance)}</td><td>${e(item.limitation)}${audit(item)}<p>${item.evidence.map(file => link(path.resolve(report.evidenceDirectory, file), file)).filter(Boolean).join(' · ')}</p></td></tr>`).join('')}</tbody></table></div>
    <details><summary>Environment and provenance</summary><pre>${e(JSON.stringify(report.metadata, null, 2))}</pre></details></section>`).join('');
  const displayMetric = (value: unknown) => typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(3) : value ?? 'UNAVAILABLE';
  const performanceRows = rows.map(row => `<tr>${[row.feature, row.status, row.operation, row.method, row.endpoint, row.profile, row.vus, row.observedVus, row.vuMax,
    row.durationSeconds, row.gracefulStopSeconds, row.runtimeSeconds, row.actualSeconds, row.completedIterations, row.interruptedIterations,
    row.pauseSeconds, row.p95BudgetMs, row.maxErrorRate, row.measuredWarmups,
    row.iterations, row.businessRequests, row.httpRequests, row.mean, row.p50, row.p95, row.p99, row.max, row.throughput, row.errorRate, row.thresholdsPassed, row.reason ?? '—']
    .map(value => `<td>${e(displayMetric(value))}</td>`).join('')}</tr>`).join('');
  fs.writeFileSync(path.join(directory, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ReCut feature testing</title>
    <style>body{font:15px system-ui;margin:32px;color:#202020;background:#faf9f8}section{margin:24px 0;padding:20px;background:white;border:1px solid #ddd;border-radius:16px}table{border-collapse:collapse;width:100%;min-width:1120px;font-size:13px}td,th{min-width:80px;padding:10px;border:1px solid #ddd;vertical-align:top;text-align:left;overflow-wrap:anywhere}section td:first-child,section th:first-child{min-width:160px}section td:nth-child(2),section th:nth-child(2){min-width:280px}section td:last-child,section th:last-child{min-width:320px}.performance-table{width:max-content}.performance-table td,.performance-table th{min-width:92px;max-width:280px;overflow-wrap:break-word}.performance-table td:nth-child(5),.performance-table th:nth-child(5){min-width:230px}.performance-table td:last-child,.performance-table th:last-child{min-width:280px}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#9d1836}.scroll{overflow:auto}@media(max-width:767px){body{margin:20px}section{padding:16px}}</style>
    <h1>ReCut feature testing</h1>${summary ? `<p>${reports.length} feature suites · Automation ${e(summary.automationOutcome)} · ${summary.checks.passed} checks passed / ${summary.checks.failed} failed / ${summary.checks.skipped} skipped · ${summary.canonicalCases} canonical cases mapped</p><p>Business ${summary.business.PASS} PASS / ${summary.business.PENDING} PENDING / ${summary.business.NOT_IMPLEMENTED} NOT_IMPLEMENTED / ${summary.business.FAIL} FAIL · ${summary.performanceExecuted} k6 workloads executed / ${summary.performanceUnavailable} unavailable</p>` : '<p>Feature execution and business acceptance are reported separately.</p>'}
    <h2>API performance</h2><p>Each row measures its stated public operation. Model inference and generated-video throughput are unmeasured. Readiness requests are included in HTTP totals. Operational thresholds come from the selected workbook profile. Native runtime is rounded by k6; the counter interval uses count/rate. Fixture generation and readiness precede measured operations, with zero measured warmups. Short smoke dashboards contain limited graph history. No aggregate percentile is computed.</p>
    <div class="scroll"><table class="performance-table"><tr>${['Feature', 'Status', 'Operation', 'Method', 'Endpoint', 'Profile', 'Configured VUs', 'Observed VUs', 'Allocated VUs max', 'Configured seconds', 'Graceful stop seconds', 'Native runtime seconds', 'Actual counter interval seconds', 'Completed iterations', 'Interrupted iterations', 'Pacing seconds', 'p95 budget ms', 'Error budget', 'Measured warmups', 'Iterations', 'Business requests', 'HTTP requests', 'Mean ms', 'p50 ms', 'p95 ms', 'p99 ms', 'Max ms', 'Operations/s', 'Error rate', 'Thresholds passed', 'Unavailable reason'].map(x => '<th>' + e(x) + '</th>').join('')}</tr>${performanceRows}</table></div>${details}</html>`, { flag: 'wx' });
  if (unified && comparisons.length) {
    const functionalSuites = reports.filter(report => report.browserExit !== null).length;
    const summaryRows = rows.map(row => `<tr>${[row.feature, row.vus, row.durationSeconds, row.businessRequests,
      row.p50, row.p95, row.p99, row.throughput, row.errorRate, row.thresholdsPassed, row.status]
      .map(value => '<td>' + e(displayMetric(value)) + '</td>').join('')}</tr>`).join('');
    writeJson(path.join(directory, 'benchmark-comparison.json'), { ...aggregate(reports),
      comparisons: comparisons.map(item => item.comparison), functionalSuites,
      benchmarkLevelsExecuted: comparisons.reduce((sum, item) => sum + item.comparison.levels.length, 0) });
    fs.copyFileSync(path.join(directory, 'performance.csv'), path.join(directory, 'benchmark-comparison.csv'), fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(path.join(directory, 'benchmark-comparison.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReCut unified VU comparison</title>
      <style>body{font:15px system-ui;margin:24px;background:#faf9f8}.scroll{overflow:auto}table{border-collapse:collapse;width:max-content;background:white}td,th{padding:10px;border:1px solid #ddd;min-width:90px}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
      <h1>ReCut unified API VU comparison</h1><p>${e(aggregate(reports).automationOutcome)} · ${functionalSuites} functional suites executed once each</p>
      <p>Each feature measures its own endpoint. Independent load levels retain separate percentiles. Operational demo thresholds and deterministic-provider scope are recorded in each feature report.</p>
      <div class="scroll"><table><tr>${['Feature', 'API VUs', 'Seconds', 'Operations', 'p50 ms', 'p95 ms', 'p99 ms', 'Operations/s', 'Error rate', 'Thresholds', 'Status'].map(key => '<th>' + e(key) + '</th>').join('')}</tr>${summaryRows}</table></div>
      <details><summary>Full operation configuration and metrics</summary><div class="scroll"><table><tr>${['Feature', 'Status', 'Operation', 'Method', 'Endpoint', 'Profile', 'VUs', 'Observed VUs', 'Maximum VUs', 'Seconds', 'Graceful stop', 'Native runtime', 'Counter interval', 'Completed', 'Interrupted', 'Pacing', 'p95 budget', 'Error budget', 'Warmups', 'Iterations', 'Business requests', 'HTTP requests', 'Mean', 'p50', 'p95', 'p99', 'Max', 'Operations/s', 'Error rate', 'Thresholds', 'Reason'].map(key => '<th>' + e(key) + '</th>').join('')}</tr>${performanceRows}</table></div></details>
      ${comparisons.map(item => `<h2>${e(item.report.feature)}</h2><p>${link(path.join(item.report.evidenceDirectory, 'benchmark-comparison.html'), 'Full metrics, dashboards and configuration')}</p><pre>${e(JSON.stringify(item.comparison.changes, null, 2))}</pre>`).join('')}
      <p><a href="index.html">Functional and business report</a> · <a href="benchmark-comparison.json">JSON</a> · <a href="benchmark-comparison.csv">CSV</a></p></html>`, { flag: 'wx' });
  }
}
