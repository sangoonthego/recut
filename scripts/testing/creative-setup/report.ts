import fs from 'node:fs';
import path from 'node:path';
import { caseCatalog, metricSummary, type SuiteConfig, type ExecutionStatus } from '../../../tests/e2e/creative-setup-suite-data';

export type TestExecution = { title: string; file: string; status: string; evidence: string[]; caseEvidence?: string[] };
type BrowserSuite = {
  file?: string; suites?: BrowserSuite[];
  specs?: { title: string; tests?: { results?: { status: string; attachments?: { name: string; path?: string }[] }[] }[] }[];
};
export function browserExecutions(report: { suites?: BrowserSuite[] }): TestExecution[] {
  const result: TestExecution[] = [];
  function visit(suites: BrowserSuite[], file = '') {
    for (const suite of suites) {
      const currentFile = suite.file ?? file;
      for (const spec of suite.specs ?? []) for (const test of spec.tests ?? []) {
        const attempts = test.results ?? [];
        result.push({ title: spec.title, file: currentFile, status: attempts.at(-1)?.status ?? 'not-run',
          evidence: attempts.flatMap(attempt => attempt.attachments?.flatMap(item => item.path ? [item.path] : []) ?? []),
          caseEvidence: attempts.flatMap(attempt => attempt.attachments?.flatMap(item => item.name === 'case-evidence' && item.path ? [item.path] : []) ?? []) });
      }
      visit(suite.suites ?? [], currentFile);
    }
  }
  visit(report.suites ?? []);
  return result;
}

export function caseStatus(expectedTitles: string[], executions: TestExecution[], unsupported: boolean, blocked: boolean): ExecutionStatus {
  const matches = expectedTitles.map(title => executions.filter(test => test.title.includes(title)));
  const actual = matches.flat();
  if (actual.some(test => ['failed', 'timedOut', 'interrupted'].includes(test.status))) return 'FAIL';
  if (actual.some(test => test.status === 'skipped')) return 'BLOCKED';
  if (matches.some(tests => tests.length === 0) || actual.some(test => test.status !== 'passed')) return blocked ? 'BLOCKED' : 'NOT_RUN';
  return unsupported ? 'NOT_IMPLEMENTED' : 'PASS';
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
const read = (file: string) => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
const cell = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';

export function combinedReport(directory: string, config: SuiteConfig | undefined, blockers: string[], metadata: object) {
  const browser = read(path.join(directory, 'playwright.json'));
  const executions = browserExecutions(browser ?? {});
  const caseEvidence: { caseId: string; assertions: string[]; measurements: { scenarioId: string; caseId: string; operation: string; durationMs: number; clock: string }[]; path: string }[] = [];
  for (const execution of executions) for (const attachment of execution.caseEvidence ?? []) {
    const file = path.resolve(directory, attachment);
    if (!fs.existsSync(file)) continue;
    const evidence = read(file);
    caseEvidence.push({ ...evidence, path: path.relative(directory, file) });
  }
  const cases = caseCatalog.map(definition => {
    const canonical = config?.suite.cases.find(item => item.caseId === definition.caseId);
    const scenario = config?.suite.scenarios.find(item => item.caseId === definition.caseId);
    const tests = executions.filter(test => definition.expectedTitles.some(title => test.title.includes(title)));
    const status = caseStatus(definition.expectedTitles, executions, definition.availability === 'NOT_IMPLEMENTED', blockers.length > 0);
    const evidence = caseEvidence.filter(item => item.caseId === definition.caseId);
    return { ...canonical, caseId: definition.caseId, scenarioId: scenario?.scenarioId ?? null,
      inputRef: scenario?.inputRef ?? null, fixtureRef: scenario?.fixtureRef ?? null,
      implementationAvailability: definition.availability, implementationPaths: definition.implementation,
      automationExecutionStatus: status,
      businessAcceptanceStatus: status === 'FAIL' ? 'FAIL' : definition.acceptance === 'PASS' && status !== 'PASS' ? 'PENDING' : definition.acceptance,
      limitation: definition.limitation,
      supportingChecks: tests, assertions: [...new Set(evidence.flatMap(item => item.assertions))],
      evidence: [...evidence.map(item => item.path), ...(definition.caseId === 'CS-13' ? ['metrics.json', 'profiling-summary.json', 'k6-summary.json']
        .filter(file => fs.existsSync(path.join(directory, file))) : [])] };
  });
  const performance: Record<string, unknown>[] = [];
  const grouped = new Map<string, typeof caseEvidence[number]['measurements']>();
  for (const evidence of caseEvidence) for (const metric of evidence.measurements ?? []) {
    const group = grouped.get(metric.scenarioId) ?? [];
    group.push(metric); grouped.set(metric.scenarioId, group);
  }
  for (const [scenarioId, samples] of grouped) {
    const durations = samples.map(sample => sample.durationMs);
    const total = durations.reduce((sum, value) => sum + value, 0);
    performance.push({ scenarioId, caseId: samples[0].caseId, operation: samples[0].operation,
      ...metricSummary(durations), errorRate: 0, clock: samples[0].clock,
      throughputPerSecond: total > 0 ? samples.length * 1000 / total : null,
      throughputDefinition: samples[0].operation === 'concurrent-save'
        ? 'Completed concurrent two-Save pairs per active measured second, including final readback'
        : 'Completed measured actions per active measured second, serial observation',
      thresholds: null, expectedFaults: samples[0].caseId === 'CS-14' ? samples.length : 0 });
  }
  const metrics = read(path.join(directory, 'metrics.json'));
  const profile = read(path.join(directory, 'profiling-summary.json'));
  if (metrics) {
    const samples = metrics.samples.filter((sample: { phase: string }) => sample.phase === 'measured');
    const start = samples.length ? Math.min(...samples.map((sample: { t0: number }) => sample.t0)) : null;
    const end = samples.length ? Math.max(...samples.map((sample: { t1: number }) => sample.t1)) : null;
    performance.push({ scenarioId: metrics.scenario, caseId: 'CS-13', operation: 'browser-save',
      ...metricSummary(samples.map((sample: { completionMs: number }) => sample.completionMs)),
      matchingApi: metrics.api, errorRate: metrics.completed === metrics.expected ? 0 : null,
      throughputPerSecond: start !== null && end !== null && end > start ? samples.length * 1000 / (end - start) : null,
      throughputDefinition: 'Measured Save completions per elapsed measured browser interval, including between-Save preparation',
      clock: 'Page performance.now before DOM Save dispatch to fresh visible toast; API epoch explicitly aligned in profile',
      thresholds: { rule: 'Observed measured UI completion < ' + config?.thresholdMs + 'ms',
        observationsBelowLimit: samples.filter((sample: { completionMs: number }) => sample.completionMs < config!.thresholdMs).length,
        acceptance: 'PENDING; bounded samples and responsiveness observations do not establish formal smoothness/no-freezing acceptance' },
      responsiveness: profile ? { longTasks: profile.longTasks, frames: profile.frames, classification: profile.classification, input: profile.input.saveInputDelay } : null,
      evidence: ['metrics.json', 'raw-page-profile.json', 'profiling-summary.json'] });
  }
  const k6 = read(path.join(directory, 'k6-summary.json'));
  const k6Execution = read(path.join(directory, 'k6-execution.json'));
  if (k6) {
    const value = (name: string) => k6.metrics[name]?.values ?? k6.metrics[name];
    const duration = value('save_http_duration'), requests = value('save_requests'), errors = value('save_error_rate');
    performance.push({ scenarioId: k6Execution?.scenarioId, caseId: 'CS-13', operation: 'api-save',
      samples: requests?.count ?? null, mean: duration?.avg ?? null, p50: duration?.['p(50)'] ?? duration?.med ?? null,
      p95: duration?.['p(95)'] ?? null, p99: duration?.['p(99)'] ?? null, max: duration?.max ?? null,
      throughputPerSecond: requests?.rate ?? null, throughputDefinition: 'k6 save_requests rate', errorRate: errors?.rate ?? errors?.value ?? null,
      thresholds: { exitCode: k6Execution?.exit, interpretation: 'Excel-defined existing k6 Save p95/error gates; CS13 business acceptance PENDING' },
      evidence: ['k6-summary.json', 'k6-raw.jsonl', 'k6-execution.json'] });
  }
  const cleanup = read(path.join(directory, 'cleanup.json'));
  const comparison = read(path.join(directory, 'benchmark-comparison.json'));
  if (comparison) {
    for (const level of comparison.levels) performance.push({ ...level.performance, operation: 'api-save',
      samples: level.performance.businessRequests, evidence: [path.relative(directory, level.directory)] });
    if (comparison.status !== 'PASS') blockers.push('VU comparison ' + comparison.status);
  }
  const environment = read(path.join(directory, 'environment.json'));
  const cleanupVerified = Boolean(cleanup?.cleanup === 'PASS' && environment
    && cleanup.runId === environment.runId && cleanup.project === environment.project);
  if (config) {
    for (const item of cases) {
      if (['PASS', 'NOT_IMPLEMENTED'].includes(item.automationExecutionStatus) && !item.assertions.length)
        blockers.push('Missing assertion evidence for executed case ' + item.caseId);
    }
    for (const workload of config.suite.workloads) {
      if (!performance.some(item => item.operation === workload.operation && Number(item.samples) > 0))
        blockers.push('Missing measured performance evidence for ' + workload.scenarioId);
    }
  }
  const fail = cases.some(item => item.automationExecutionStatus === 'FAIL') || executions.some(test => ['failed', 'timedOut', 'interrupted'].includes(test.status));
  const blocked = blockers.length > 0 || !cleanupVerified || cases.some(item => ['BLOCKED', 'NOT_RUN'].includes(item.automationExecutionStatus));
  const outcome = fail ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS';
  const report = { feature: 'Creative Setup', ...metadata, automationOutcome: outcome,
    coverageOutcome: cases.some(item => item.businessAcceptanceStatus !== 'PASS') ? 'PARTIAL' : 'PASS',
    cs13BusinessAcceptance: 'PENDING', blockers, cleanupVerified, cases, performance,
    counts: { canonicalCases: 15, supportedCases: caseCatalog.filter(item => item.availability !== 'NOT_IMPLEMENTED').length,
      supportedPassed: cases.filter(item => item.automationExecutionStatus === 'PASS').length,
      notImplemented: cases.filter(item => item.automationExecutionStatus === 'NOT_IMPLEMENTED').length,
      failed: cases.filter(item => item.automationExecutionStatus === 'FAIL').length,
      blockedOrNotRun: cases.filter(item => ['BLOCKED', 'NOT_RUN'].includes(item.automationExecutionStatus)).length,
      businessAccepted: cases.filter(item => item.businessAcceptanceStatus === 'PASS').length },
    exitMeaning: '0 all supported automation and cleanup passed; 1 observed test failure; 2 prerequisites, cleanup or required executions blocked. NOT_IMPLEMENTED/PENDING acceptance is reported independently.' };
  fs.writeFileSync(path.join(directory, 'feature-report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  const columns = ['case_id', 'scenario_id', 'implementation', 'automation_execution', 'business_acceptance', 'evidence'];
  fs.writeFileSync(path.join(directory, 'feature-coverage.csv'), [columns.join(','), ...cases.map(item =>
    [item.caseId, item.scenarioId, item.implementationAvailability, item.automationExecutionStatus, item.businessAcceptanceStatus, item.evidence.join('|')].map(cell).join(','))].join('\n') + '\n', { flag: 'wx' });
  const performanceColumns = ['scenarioId', 'caseId', 'operation', 'samples', 'mean', 'p50', 'p95', 'p99', 'max', 'throughputPerSecond', 'errorRate'];
  fs.writeFileSync(path.join(directory, 'performance.csv'), [performanceColumns.join(','), ...performance.map(item => performanceColumns.map(key => cell(item[key])).join(','))].join('\n') + '\n', { flag: 'wx' });
  const caseRows = cases.map(item => `<tr><td>${item.caseId}</td><td>${escapeHtml(item.description)}</td><td>${item.automationExecutionStatus}</td><td>${item.businessAcceptanceStatus}</td><td>${escapeHtml(item.limitation)}</td></tr>`).join('');
  const performanceRows = performance.map(item => `<tr>${['scenarioId', 'samples', 'mean', 'p50', 'p95', 'p99', 'errorRate'].map(key => `<td>${escapeHtml(typeof item[key] === 'number' ? Number(item[key]).toFixed(2) : item[key] ?? 'Unavailable')}</td>`).join('')}</tr>`).join('');
  fs.writeFileSync(path.join(directory, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Creative Setup test report</title><style>body{font:15px system-ui;background:#faf9f8;color:#151515;margin:32px}main{max-width:1300px;margin:auto}table{border-collapse:collapse;width:100%;background:white;margin:24px 0}th,td{text-align:left;padding:12px;border-bottom:1px solid #ddd;vertical-align:top}th{background:#25354a;color:white}code{overflow-wrap:anywhere}a{color:#be123c}</style><main><h1>Creative Setup test report</h1><p>Automation ${outcome} · CS-13 business acceptance PENDING</p><p>${escapeHtml(report.exitMeaning)}</p><table><thead><tr><th>Case</th><th>Description</th><th>Automation</th><th>Business acceptance</th><th>Limits</th></tr></thead><tbody>${caseRows}</tbody></table><h2>Performance by operation</h2><table><thead><tr><th>Scenario</th><th>Samples</th><th>Mean ms</th><th>p50 ms</th><th>p95 ms</th><th>p99 ms</th><th>Error rate</th></tr></thead><tbody>${performanceRows}</tbody></table><p><a href="feature-report.json">Full report and traceability</a> · <a href="feature-coverage.csv">Coverage CSV</a> · <a href="performance.csv">Performance CSV</a> · <a href="playwright.json">Playwright execution</a></p><p>Cleanup ${cleanupVerified ? 'PASS' : 'UNVERIFIED'}</p><pre>${escapeHtml(blockers.join('\n'))}</pre></main>`, { flag: 'wx' });
  console.log('\nPHASE ' + (comparison ? '4' : '3') + ' — CREATIVE SETUP COMBINED REPORT');
  console.log('Playwright passed=' + executions.filter(test => test.status === 'passed').length
    + ' failed=' + executions.filter(test => ['failed', 'timedOut', 'interrupted'].includes(test.status)).length
    + ' skipped=' + executions.filter(test => test.status === 'skipped').length
    + ' not_run=' + executions.filter(test => test.status === 'not-run').length);
  for (const item of cases) console.log(`${item.caseId}  ${item.automationExecutionStatus.padEnd(15)} business=${item.businessAcceptanceStatus}`);
  console.log(`Supported automation ${outcome}; canonical business coverage ${report.coverageOutcome}; cleanup ${cleanupVerified ? 'PASS' : 'UNVERIFIED'}`);
  console.log('Business accepted=' + cases.filter(item => item.businessAcceptanceStatus === 'PASS').length
    + ' pending=' + cases.filter(item => item.businessAcceptanceStatus === 'PENDING').length
    + ' not_implemented=' + cases.filter(item => item.businessAcceptanceStatus === 'NOT_IMPLEMENTED').length
    + ' failed=' + cases.filter(item => item.businessAcceptanceStatus === 'FAIL').length);
  const apiEvidence = ['k6-summary.json', 'k6-raw.jsonl', 'k6-stdout.log', 'k6-stderr.log', 'k6-execution.json']
    .filter(file => fs.existsSync(path.join(directory, file))).map(file => path.join(directory, file)).join(' · ');
  console.log('API performance evidence ' + (apiEvidence || 'UNAVAILABLE'));
  console.log('Browser completion evidence ' + (metrics ? path.join(directory, 'metrics.json') : 'UNAVAILABLE'));
  console.log('Report ' + path.join(directory, 'index.html'));
  return { report, exitCode: fail ? 1 : blocked ? 2 : 0 };
}
