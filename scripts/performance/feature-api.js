import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';

const config = JSON.parse(open(__ENV.RECUT_FEATURE_CONFIG));
const feature = config.feature;
const workload = config.suite.workloads[0];
const origin = 'http://127.0.0.1:4313';
const benchmark = __ENV.RECUT_VU_BENCHMARK === '1';
if (!['PI', 'CA'].includes(feature) || !workload || workload.vus < 1 || workload.vus > (benchmark ? 10 : 5)
  || workload.durationSeconds < 1 || !Number.isSafeInteger(workload.durationSeconds) || !benchmark && workload.durationSeconds > 30
  || workload.operation !== (feature === 'PI' ? 'product-save' : 'angle-read'))
  throw Error('A bounded implemented feature workload is required');
const prefix = feature.toLowerCase();
const requests = new Counter(prefix + '_requests');
const duration = new Trend(prefix + '_http_duration', true);
const failures = new Rate(prefix + '_error_rate');
export const options = {
  scenarios: { operation: { executor: 'constant-vus', vus: workload.vus,
    duration: `${workload.durationSeconds}s`, gracefulStop: '6s' } },
  maxRedirects: 0,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(95)', 'p(99)'],
  thresholds: { [prefix + '_requests']: ['count>0'],
    [prefix + '_http_duration']: [`p(95)<${workload.p95Ms}`],
    [prefix + '_error_rate']: [`rate<=${workload.maxErrorRate}`] },
};

export function setup() {
  if (!/^[a-f0-9]{32}$/.test(__ENV.RECUT_FEATURE_RUN_ID || '') || !__ENV.RECUT_FEATURE_PERF_TOKEN)
    throw Error('Owned run identity required');
  const ready = http.get(origin + '/__recut_perf_ready', {
    headers: { Authorization: 'Bearer ' + __ENV.RECUT_FEATURE_PERF_TOKEN },
    redirects: 0, timeout: '5s', tags: { name: feature + ' readiness' },
  });
  if (ready.status !== 200 || ready.json('runId') !== __ENV.RECUT_FEATURE_RUN_ID)
    throw Error('Wrong owned test environment');
  const projects = JSON.parse(__ENV.RECUT_FEATURE_PROJECTS);
  if (projects.length !== workload.vus || new Set(projects).size !== projects.length
    || !projects.every(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)))
    throw Error('One owned project per VU required');
  return projects;
}

export default function operation(projects) {
  const projectId = projects[exec.vu.idInTest - 1];
  const route = '/api/v1/projects/' + projectId + (feature === 'PI' ? '/product' : '/creative-angles');
  const requestId = `perf-${__ENV.RECUT_FEATURE_RUN_ID}-${exec.vu.idInTest}-${exec.vu.iterationInScenario}`;
  const parameters = { headers: { Authorization: 'Bearer ' + __ENV.RECUT_FEATURE_PERF_TOKEN,
    'Content-Type': 'application/json', 'X-Request-Id': requestId },
    redirects: 0, timeout: '5s', tags: { name: feature + ' ' + workload.operation } };
  const response = feature === 'PI'
    ? http.put(origin + route, JSON.stringify(config.suite.data.base), parameters)
    : http.get(origin + route, parameters);
  let body;
  try { body = response.json(); } catch { /* Recorded as failed validation below. */ }
  const valid = check(response, {
    'Operation returned HTTP200': value => value.status === 200,
    'Operation returned owned expected data': () => body?.projectId === projectId
      && (feature === 'PI' ? Boolean(body.id) && Object.entries(config.suite.data.base)
        .every(([field, value]) => JSON.stringify(body[field]) === JSON.stringify(value))
        : body.contextCurrent === true && body.candidates?.length === 3
          && body.candidates.every(candidate => candidate.projectId === projectId && candidate.provenance.simulated === true)),
    'Operation echoed request ID': value => value.headers['X-Request-Id'] === requestId,
  });
  requests.add(1); duration.add(response.timings.duration); failures.add(!valid);
  sleep(workload.pauseSeconds);
}
