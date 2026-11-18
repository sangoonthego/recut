import { afterEach, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { combinedReport } from '../../scripts/testing/creative-setup/report';
import { captureK6, replayK6, K6_OUTPUT_LIMIT } from '../../scripts/testing/creative-setup/k6-output';

const directories: string[] = [];
function directory() {
  const created = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-k6-output-test-'));
  directories.push(created);
  return created;
}
afterEach(() => {
  vi.restoreAllMocks();
  for (const file of directories.splice(0)) {
    const resolved = fs.realpathSync(file);
    if (path.dirname(resolved) !== fs.realpathSync(os.tmpdir()) || !path.basename(resolved).startsWith('recut-k6-output-test-')
      || fs.lstatSync(file).isSymbolicLink()) throw Error('Unexpected test output directory');
    fs.rmSync(resolved, { recursive: true });
  }
});

it('separates Phase 3 from Playwright output and reports actual execution counts', () => {
  const root = directory();
  fs.writeFileSync(path.join(root, 'playwright.json'), JSON.stringify({ suites: [{ specs: [
    { title: 'passed check', tests: [{ results: [{ status: 'passed' }] }] },
    { title: 'skipped check', tests: [{ results: [{ status: 'skipped' }] }] },
  ] }] }));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  combinedReport(root, undefined, ['Unit prerequisite intentionally unavailable'], {});
  const text = log.mock.calls.map(call => call.join(' ')).join('\n');
  expect(text).toContain('PHASE 3');
  expect(text).toContain('CREATIVE SETUP COMBINED REPORT');
  expect(text).toContain('passed=1 failed=0 skipped=1');
});

const available = { source: '--k6', version: 'unit subprocess fixture', reason: null };
function consoleText(log: ReturnType<typeof vi.spyOn>) {
  return log.mock.calls.map(call => call.join(' ')).join('\n');
}

it('captures both subprocess streams and invokes the workload command exactly once', () => {
  const root = directory();
  const counter = path.join(root, 'invocations.txt');
  const result = captureK6(process.execPath, ['-e',
    "require('node:fs').appendFileSync(process.argv[1], 'invoked\\n');process.stdout.write('unit stdout');process.stderr.write('unit stderr')", counter],
  process.env, root);
  expect(result).toMatchObject({ exit: 0, errorCode: null, redacted: false });
  expect(fs.readFileSync(counter, 'utf8')).toBe('invoked\n');
  expect(fs.readFileSync(path.join(root, 'k6-stdout.log'), 'utf8')).toBe('unit stdout');
  expect(fs.readFileSync(path.join(root, 'k6-stderr.log'), 'utf8')).toBe('unit stderr');
  expect(fs.readFileSync(path.join(root, 'k6.log'), 'utf8')).toBe('unit stdoutunit stderr');
});

it('preserves a failing child exit code and both failure streams', () => {
  const root = directory();
  const result = captureK6(process.execPath, ['-e', "process.stdout.write('partial output');process.stderr.write('child failure');process.exit(7)"], process.env, root);
  expect(result).toMatchObject({ exit: 7, errorCode: null });
  expect(fs.readFileSync(path.join(root, 'k6-stderr.log'), 'utf8')).toBe('child failure');
  fs.writeFileSync(path.join(root, 'k6-execution.json'), JSON.stringify(result));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, available);
  expect(consoleText(log)).toContain('Subprocess exit 7');
  expect(consoleText(log)).toContain('partial output');
});

it('refuses a second workload before launching a subprocess into an existing evidence directory', () => {
  const root = directory();
  const counter = path.join(root, 'invocations.txt');
  const args = ['-e', "require('node:fs').appendFileSync(process.argv[1], 'once\\n')", counter];
  captureK6(process.execPath, args, process.env, root);
  expect(() => captureK6(process.execPath, args, process.env, root)).toThrow('Refusing a duplicate workload');
  expect(fs.readFileSync(counter, 'utf8')).toBe('once\n');
});

it('records a missing executable as failure without fake output', () => {
  const root = directory();
  const result = captureK6(path.join(root, 'does-not-exist-k6'), ['run'], process.env, root);
  expect(result).toMatchObject({ exit: 1, errorCode: 'ENOENT' });
  expect(fs.readFileSync(path.join(root, 'k6-stdout.log'), 'utf8')).toBe('');
});

it('fails closed when subprocess buffering exceeds its bound', () => {
  const root = directory();
  const result = captureK6(process.execPath, ['-e', `process.stdout.write('x'.repeat(${K6_OUTPUT_LIMIT * 3}))`], process.env, root);
  expect(result).toMatchObject({ exit: 1, errorCode: 'ENOBUFS' });
  expect(fs.statSync(path.join(root, 'k6-stdout.log')).size).toBeLessThan(2 * K6_OUTPUT_LIMIT);
});

it('redacts injected secrets, bearer credentials and database URLs before evidence or replay', () => {
  const root = directory();
  const secret = 'synthetic-unit-secret';
  const result = captureK6(process.execPath, ['-e',
    "process.stdout.write(process.env.RECUT_PERF_TOKEN+'\\nAuthorization: Bearer other-unit-token\\npostgresql://u:p@localhost/unit');process.stderr.write(process.env.RECUT_PERF_TOKEN)"],
  { ...process.env, RECUT_PERF_TOKEN: secret }, root);
  expect(result).toMatchObject({ exit: 0, redacted: true });
  fs.writeFileSync(path.join(root, 'k6-execution.json'), JSON.stringify(result));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, available);
  for (const text of [consoleText(log), fs.readFileSync(path.join(root, 'k6.log'), 'utf8')]) {
    expect(text).not.toContain(secret);
    expect(text).not.toContain('other-unit-token');
    expect(text).not.toContain('postgresql://');
    expect(text).toContain('[REDACTED]');
  }
});

it('replays captured native text once without synthesizing metrics and preserves dashboard path visibility', () => {
  const root = directory();
  const native = 'http_req_duration unit-stream p(95)=UNAVAILABLE p(99)=UNAVAILABLE\nhttp_req_failed unit-stream\nhttp_reqs unit-stream\niterations unit-stream\nvus unit-stream\nvus_max unit-stream\nchecks_total unit-stream';
  fs.writeFileSync(path.join(root, 'k6-execution.json'), JSON.stringify({ exit: 0 }));
  fs.writeFileSync(path.join(root, 'k6-stdout.log'), native);
  fs.writeFileSync(path.join(root, 'k6-stderr.log'), '');
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, available);
  expect(log.mock.calls.filter(call => call[0] === native)).toHaveLength(1);
  expect(consoleText(log)).toContain('PHASE 2');
  expect(consoleText(log)).not.toContain('k6 dashboard');
  log.mockClear();
  fs.writeFileSync(path.join(root, 'k6-dashboard.html'), '<html>unit dashboard fixture</html>');
  replayK6(root, available);
  expect(consoleText(log)).toContain(path.join(root, 'k6-dashboard.html'));
});

it('labels absent metrics unavailable and never substitutes stored JSON metric values', () => {
  const root = directory();
  fs.writeFileSync(path.join(root, 'k6-execution.json'), JSON.stringify({ exit: 1 }));
  fs.writeFileSync(path.join(root, 'k6-stdout.log'), 'partial native output\nvus_max unit-only-gauge');
  fs.writeFileSync(path.join(root, 'k6-stderr.log'), '');
  fs.writeFileSync(path.join(root, 'k6-summary.json'), JSON.stringify({ metrics: { sentinel: 'must-not-be-replayed' } }));
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, available);
  expect(consoleText(log)).toContain('http_req_duration UNAVAILABLE');
  expect(consoleText(log)).toContain('vus UNAVAILABLE');
  expect(consoleText(log)).toContain('p99 UNAVAILABLE');
  expect(consoleText(log)).not.toContain('must-not-be-replayed');
});

it('blocks unavailable k6 without replaying stale files', () => {
  const root = directory();
  fs.writeFileSync(path.join(root, 'k6-stdout.log'), 'stale-unit-output');
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, { source: 'PATH', version: null, reason: 'ENOENT' });
  expect(consoleText(log)).toContain('BLOCKED');
  expect(consoleText(log)).toContain('ENOENT');
  expect(consoleText(log)).not.toContain('stale-unit-output');
});

it('reports missing or incomplete execution metadata without throwing during replay', () => {
  const root = directory();
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  replayK6(root, available);
  expect(consoleText(log)).toContain('no k6 execution evidence');
  fs.writeFileSync(path.join(root, 'k6-execution.json'), '{');
  replayK6(root, available);
  expect(consoleText(log)).toContain('invalid current-run k6 execution metadata');
});
