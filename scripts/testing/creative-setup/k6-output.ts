import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const K6_OUTPUT_LIMIT = 1024 * 1024;

function safeOutput(output: string, environment: NodeJS.ProcessEnv) {
  const secrets = Object.entries(environment)
    .filter(([key, value]) => value && /token|password|secret|api[_-]?key|database_url|private[_-]?key/i.test(key))
    .map(([, value]) => value!)
    .sort((a, b) => b.length - a.length);
  let safe = output;
  for (const secret of secrets) safe = safe.replaceAll(secret, '[REDACTED]');
  return safe.replace(/\bBearer\s+[^\s"'<>]+/gi, 'Bearer [REDACTED]')
    .replace(/\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi, '[REDACTED_DATABASE_URL]');
}

/** Executes exactly once. Raw streams retain native metrics, with secrets redacted at the log boundary. */
export function captureK6(command: string, args: string[], environment: NodeJS.ProcessEnv, directory: string,
  settings: { timeoutMs?: number } = {}) {
  if (['k6-stdout.log', 'k6-stderr.log', 'k6.log', 'k6-execution.json'].some(file => fs.existsSync(path.join(directory, file)))) {
    throw Error('This run already contains k6 execution evidence. Refusing a duplicate workload.');
  }
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: settings.timeoutMs ?? 60000, maxBuffer: K6_OUTPUT_LIMIT,
    env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
  const stdout = safeOutput(result.stdout ?? '', environment);
  const stderr = safeOutput(result.stderr ?? '', environment);
  fs.writeFileSync(path.join(directory, 'k6-stdout.log'), stdout, { flag: 'wx' });
  fs.writeFileSync(path.join(directory, 'k6-stderr.log'), stderr, { flag: 'wx' });
  fs.writeFileSync(path.join(directory, 'k6.log'), stdout + stderr, { flag: 'wx' });
  return { exit: result.error ? 1 : result.status ?? 1, signal: result.signal,
    errorCode: (result.error as NodeJS.ErrnoException | undefined)?.code ?? null,
    redacted: stdout !== (result.stdout ?? '') || stderr !== (result.stderr ?? ''),
    stdout: 'k6-stdout.log', stderr: 'k6-stderr.log' };
}

export function replayK6(directory: string, discovery: { source: string; version: string | null; reason: string | null }) {
  console.log('\nPHASE 2 — GRAFANA k6 — API PERFORMANCE');
  console.log('Discovery ' + discovery.source + ' · ' + (discovery.version ?? discovery.reason ?? 'UNAVAILABLE'));
  if (!discovery.version) {
    console.log('BLOCKED — k6 unavailable. API metrics UNAVAILABLE for this run.');
    return;
  }
  const executionFile = path.join(directory, 'k6-execution.json');
  if (!fs.existsSync(executionFile)) {
    console.log('UNAVAILABLE — this run produced no k6 execution evidence.');
    return;
  }
  let execution;
  try { execution = JSON.parse(fs.readFileSync(executionFile, 'utf8')); }
  catch {
    console.log('UNAVAILABLE — invalid current-run k6 execution metadata.');
    return;
  }
  console.log('Subprocess exit ' + execution.exit + (execution.errorCode ? ' · ' + execution.errorCode : ''));
  if (execution.redacted) console.log('Sensitive values redacted in captured streams.');
  let nativeOutput = '';
  for (const name of ['k6-stdout.log', 'k6-stderr.log']) {
    const file = path.join(directory, name);
    if (!fs.existsSync(file) || fs.statSync(file).size > 2 * K6_OUTPUT_LIMIT) {
      console.log(name + ' UNAVAILABLE');
      continue;
    }
    const output = fs.readFileSync(file, 'utf8');
    nativeOutput += output;
    if (output) console.log(output);
  }
  console.log('Native percentile labels p(95) = p95 and p(99) = p99.');
  for (const name of ['http_req_duration', 'http_req_failed', 'http_reqs', 'iterations', 'vus', 'vus_max', 'checks']) {
    const expression = '\\b' + name + (name === 'checks' ? '(?:_total)?' : '') + '\\b';
    if (!new RegExp(expression).test(nativeOutput)) console.log(name + ' UNAVAILABLE in native output');
  }
  for (const percentile of [95, 99]) {
    if (!nativeOutput.includes('p(' + percentile + ')=')) console.log('p' + percentile + ' UNAVAILABLE in native output');
  }
  console.log('Native stream evidence ' + path.join(directory, 'k6-stdout.log') + ' · ' + path.join(directory, 'k6-stderr.log'));
  if (fs.existsSync(path.join(directory, 'k6-dashboard.html'))) console.log('k6 dashboard ' + path.join(directory, 'k6-dashboard.html'));
}
