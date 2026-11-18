import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { escapeHtml } from '../creative-setup/report';
import { writeJson } from './report';
import type { FeatureReport } from './model';

export type BenchmarkRun = { index: number; exitCode: number; directory: string; reports: FeatureReport[] };

function signature(report: FeatureReport) {
  const p = report.performance;
  const config = { feature: report.feature, operation: p.operation, method: p.method, endpoint: p.endpoint,
    profile: p.profile, vus: p.vus, duration: p.durationSeconds, gracefulStop: p.gracefulStopSeconds,
    pause: p.pauseSeconds, p95: p.p95BudgetMs, errorBudget: p.maxErrorRate,
    input: report.metadata.sourceWorkbookSha256 ?? report.metadata.workbookSha256,
    head: report.metadata.gitHead ?? report.metadata.head, sources: report.metadata.sourceHashes,
    hardware: report.metadata.hardware, node: report.metadata.node, k6: report.metadata.k6 };
  return createHash('sha256').update(JSON.stringify(config)).digest('hex');
}

export function benchmarkSummary(runs: BenchmarkRun[]) {
  const features = [...new Set(runs.flatMap(run => run.reports.map(report => report.feature)))];
  const configuration = features.map(feature => {
    const reports = runs.flatMap(run => run.reports.filter(report => report.feature === feature));
    return { feature, runs: reports.length, consistent: reports.length === 3 && new Set(reports.map(signature)).size === 1 };
  });
  const failed = runs.some(run => run.exitCode === 1 || run.reports.some(report => report.exitCode === 1 || report.checks.failed > 0 || report.automationOutcome === 'FAIL'
    || report.performance.status === 'FAIL' || report.cleanup === 'UNVERIFIED' || report.cleanup === 'FAIL'));
  const blocked = runs.length !== 3 || !features.length || runs.some(run => run.exitCode !== 0 || !run.reports.length
    || run.reports.some(report => report.exitCode !== 0 || report.automationOutcome === 'BLOCKED'
      || ['BLOCKED', 'NOT_AVAILABLE'].includes(report.performance.status))) || configuration.some(item => !item.consistent);
  return { purpose: 'Three independent repeated executions, separate from academic repair rounds',
    expectedRuns: 3, completedRuns: runs.length, configuration,
    outcome: failed ? 'FAIL' : blocked ? 'BLOCKED' : 'PASS', exitCode: failed ? 1 : blocked ? 2 : 0 };
}

export function renderBenchmark(directory: string, runs: BenchmarkRun[]) {
  const summary = benchmarkSummary(runs);
  writeJson(path.join(directory, 'benchmark.json'), { ...summary, runs });
  const keys = ['run', 'feature', 'status', 'operation', 'profile', 'scenarioId', 'vus', 'observedVus', 'vuMax',
    'durationSeconds', 'gracefulStopSeconds', 'pauseSeconds', 'measuredWarmups', 'runtimeSeconds', 'actualSeconds', 'completedIterations', 'interruptedIterations',
    'iterations', 'businessRequests', 'httpRequests', 'mean', 'p50', 'p95', 'p99', 'max',
    'throughput', 'errorRate', 'p95BudgetMs', 'maxErrorRate', 'thresholdsPassed', 'cleanup', 'evidence'];
  const rows = runs.flatMap(run => run.reports.map(report => ({ run: run.index, feature: report.feature,
    ...report.performance, cleanup: report.cleanup, evidence: report.evidenceDirectory, runDirectory: run.directory })));
  const quote = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  fs.writeFileSync(path.join(directory, 'benchmark.csv'), keys.map(quote).join(',') + '\n' + rows.map(row => keys
    .map(key => quote((row as Record<string, unknown>)[key])).join(',')).join('\n'), { flag: 'wx' });
  const e = escapeHtml;
  const lines = rows.map(row => `<tr>${keys.filter(key => key !== 'evidence').map(key => {
    const value = (row as Record<string, unknown>)[key];
    const displayed = typeof value === 'number' && !Number.isInteger(value) ? value.toFixed(3) : value ?? 'UNAVAILABLE';
    return `<td>${e(displayed)}</td>`;
  }).join('')}<td><a href="${e(path.relative(directory, path.join(row.runDirectory, 'index.html')).replaceAll('\\', '/'))}">Run report</a><br><a href="${e(path.relative(directory, path.join(row.evidence, 'index.html')).replaceAll('\\', '/'))}">Feature evidence</a></td></tr>`).join('');
  fs.writeFileSync(path.join(directory, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ReCut repeated benchmarks</title>
    <style>body{font:15px system-ui;margin:24px;background:#faf9f8;color:#202020}.scroll{overflow:auto}table{border-collapse:collapse;width:max-content;background:white}td,th{padding:10px;border:1px solid #ddd;min-width:90px;text-align:left;vertical-align:top}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#9d1836}</style>
    <h1>ReCut repeated benchmarks</h1><p>${e(summary.outcome)} · ${summary.completedRuns}/${summary.expectedRuns} executions completed</p>
    <p>Each row retains its own measured percentiles. No pooled or averaged percentile is computed. These executions do not alter historical academic rounds. Native runtime follows the rounded CLI footer. The actual counter interval uses count/rate. Operational thresholds and simulation labels belong to each linked run.</p>
    <details><summary>Configuration consistency</summary><pre>${e(JSON.stringify(summary.configuration, null, 2))}</pre></details>
    <div class="scroll"><table><tr>${keys.map(key => `<th>${e(key)}</th>`).join('')}</tr>${lines}</table></div></html>`, { flag: 'wx' });
  return summary;
}
