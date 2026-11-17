import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { caseCatalog, caseIds, metricSummary } from '../e2e/creative-setup-suite-data';
import { browserExecutions, caseStatus, combinedReport, escapeHtml, type TestExecution } from '../../scripts/testing/creative-setup/report';
import { discoverK6, externalOutputRoot, parseArguments } from '../../scripts/testing/creative-setup/run.mts';

const directories: string[] = [];
afterEach(() => {
  for (const directory of directories.splice(0)) {
    const resolved = fs.realpathSync(directory);
    if (path.dirname(resolved) !== fs.realpathSync(os.tmpdir()) || !path.basename(resolved).startsWith('recut-feature-report-test-')
      || fs.lstatSync(directory).isSymbolicLink()) throw Error('Unexpected test cleanup path');
    fs.rmSync(resolved, { recursive: true });
  }
});
const execution = (title: string, status: string): TestExecution => ({ title, status, file: 'owned.spec.ts', evidence: [] });

describe('Creative Setup feature runner', () => {
  it('accounts for exactly CS01 through CS15 and retains incomplete business acceptance', () => {
    expect(caseCatalog.map(item => item.caseId)).toEqual(caseIds);
    expect(caseCatalog.filter(item => item.availability === 'NOT_IMPLEMENTED').map(item => item.caseId)).toEqual(['CS-09']);
    expect(caseCatalog.find(item => item.caseId === 'CS-10')?.availability).toBe('PARTIAL');
    expect(caseCatalog.find(item => item.caseId === 'CS-13')?.acceptance).toBe('PENDING');
  });
  it.each(['failed', 'timedOut', 'interrupted'])('reports actual %s without PASS fallback', status => {
    expect(caseStatus(['CS-01 canonical'], [execution('CS-01 canonical', status)], false, false)).toBe('FAIL');
  });
  it('distinguishes unsupported, blocked, unrun and executed cases', () => {
    expect(caseStatus(['test'], [execution('test', 'passed')], true, false)).toBe('NOT_IMPLEMENTED');
    expect(caseStatus(['test'], [execution('test', 'skipped')], false, false)).toBe('BLOCKED');
    expect(caseStatus(['test'], [], false, false)).toBe('NOT_RUN');
    expect(caseStatus(['test'], [], false, true)).toBe('BLOCKED');
    expect(caseStatus(['test'], [execution('test', 'passed')], false, false)).toBe('PASS');
    expect(caseStatus(['api', 'browser'], [execution('api', 'passed')], false, false)).toBe('NOT_RUN');
  });
  it('flattens actual Playwright execution evidence', () => {
    expect(browserExecutions({ suites: [{ file: 'suite.spec.ts', specs: [{ title: 'CS-01 canonical', tests: [{ results: [{ status: 'passed', attachments: [{ name: 'proof', path: 'case-evidence.json' }] }] }] }] }] }))
      .toEqual([{ file: 'suite.spec.ts', title: 'CS-01 canonical', status: 'passed', evidence: ['case-evidence.json'], caseEvidence: [] }]);
  });
  it('collects named case attachments after Playwright hashes their filenames', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-feature-report-test-')); directories.push(directory);
    fs.writeFileSync(path.join(directory, 'hashed-attachment-123.json'), JSON.stringify({ caseId: 'CS-01',
      assertions: ['Confirmed profile context is visible'], measurements: [{ scenarioId: 'initial-load', caseId: 'CS-01',
        operation: 'initial-load', durationMs: 125, clock: 'page performance.now' }] }));
    fs.writeFileSync(path.join(directory, 'playwright.json'), JSON.stringify({ suites: [{ file: 'suite.spec.ts',
      specs: [{ title: 'CS-01 canonical', tests: [{ results: [{ status: 'passed', attachments: [
        { name: 'case-evidence', path: 'hashed-attachment-123.json' }] }] }] }] }] }));
    const result = combinedReport(directory, undefined, [], {});
    expect(result.report.cases[0].assertions).toEqual(['Confirmed profile context is visible']);
    expect(result.report.cases[0].evidence).toEqual(['hashed-attachment-123.json']);
    expect(result.report.performance).toEqual([expect.objectContaining({ scenarioId: 'initial-load', samples: 1, mean: 125 })]);
  });
  it('validates command options and external evidence placement', () => {
    expect(parseArguments(['--data', 'input.xlsx', '--k6', 'k6.exe'])).toEqual({ '--data': 'input.xlsx', '--k6': 'k6.exe' });
    expect(() => parseArguments(['--unknown', 'x'])).toThrow();
    expect(() => parseArguments(['--data'])).toThrow();
    expect(() => externalOutputRoot(process.cwd(), path.join(process.cwd(), '.recut-data'))).toThrow();
    expect(() => externalOutputRoot(process.cwd(), process.cwd())).toThrow();
    expect(externalOutputRoot(process.cwd(), os.tmpdir())).toBe(fs.realpathSync(os.tmpdir()));
  });
  it('reports k6 discovery precedence and the exact missing-executable reason', () => {
    const missing = path.join(os.tmpdir(), 'recut-missing-k6-' + process.pid, 'k6.exe');
    expect(discoverK6({ '--k6': missing }, { ...process.env, RECUT_K6_BIN: process.execPath }))
      .toMatchObject({ source: '--k6', command: missing, version: null, reason: 'ENOENT' });
    expect(discoverK6({}, { ...process.env, RECUT_K6_BIN: missing }))
      .toMatchObject({ source: 'RECUT_K6_BIN', command: missing, version: null, reason: 'ENOENT' });
    expect(discoverK6({}, { ...process.env, RECUT_K6_BIN: '', PATH: '' }).source).toBe('PATH');
  });
  it('keeps operation percentiles separate and unavailable values null', () => {
    expect(metricSummary([10, 30, 20])).toEqual({ samples: 3, mean: 20, p50: 20, p95: 30, p99: 30, max: 30 });
    expect(metricSummary([]).p95).toBeNull();
  });
  it('escapes untrusted input in the generated HTML', () => {
    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
  });
  it('writes all15 blocked coverage rows when infrastructure never started', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-feature-report-test-')); directories.push(directory);
    const result = combinedReport(directory, undefined, ['Docker unavailable'], {});
    expect(result.exitCode).toBe(2);
    expect(result.report.cases).toHaveLength(15);
    expect(result.report.counts.supportedPassed).toBe(0);
    expect(result.report.cases.every(item => item.automationExecutionStatus === 'BLOCKED')).toBe(true);
    expect(fs.readFileSync(path.join(directory, 'feature-coverage.csv'), 'utf8').trim().split('\n')).toHaveLength(16);
    expect(fs.readFileSync(path.join(directory, 'index.html'), 'utf8')).toContain('CS-15');
  });
  it('executes real Excel parsing and rejection regressions', () => {
    const result = execFileSync(process.env.RECUT_CS_PYTHON ?? 'python', ['tests/frontend/creative_setup_data_test.py'],
      { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    expect(result).toBe('');
  });
});
