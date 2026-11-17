import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';

const workload = JSON.parse(open(__ENV.RECUT_PERF_CONFIG));
const scenario = workload.scenarios[__ENV.RECUT_PERF_SCENARIO];
const origin = 'http://127.0.0.1:4313';
if (!scenario || scenario.targetUrl !== origin || scenario.operation !== 'creative-setup-save'
  || scenario.expectedStatus !== 200 || !workload.requests[scenario.requestRef]) {
  throw new Error('Select an exported CS-13 scenario for the isolated loopback target.');
}
const input = workload.requests[scenario.requestRef];
const requests = new Counter('save_requests');
const duration = new Trend('save_http_duration', true);
const failures = new Rate('save_error_rate');

export const options = {
  scenarios: {
    save: {
      executor: 'constant-vus',
      vus: scenario.vus,
      duration: `${scenario.durationSeconds}s`,
      gracefulStop: '6s',
    },
  },
  maxRedirects: 0,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(95)', 'p(99)'],
  thresholds: {
    save_requests: ['count>0'],
    save_http_duration: [`p(95)<${scenario.p95Ms}`],
    save_error_rate: [`rate<=${scenario.maxErrorRate}`],
  },
};

export function setup() {
  if (!__ENV.RECUT_PERF_TOKEN || !/^[a-f0-9]{32}$/.test(__ENV.RECUT_PERF_RUN_ID || '')) {
    throw new Error('Start the workload with run.mts.');
  }
  const ready = http.get(`${origin}/__recut_perf_ready`, {
    headers: { Authorization: `Bearer ${__ENV.RECUT_PERF_TOKEN}` },
    redirects: 0,
    timeout: '5s',
    tags: { name: 'CS-13 readiness' },
  });
  if (ready.status !== 200 || ready.json('runId') !== __ENV.RECUT_PERF_RUN_ID) {
    throw new Error('Isolated performance backend did not confirm this run.');
  }
  const projects = JSON.parse(__ENV.RECUT_PERF_PROJECTS);
  if (projects.length !== scenario.vus || new Set(projects).size !== projects.length
    || !projects.every(id => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))) {
    throw new Error('Expected one distinct owned test project per VU.');
  }
  return projects;
}

export default function save(projects) {
  const projectId = projects[exec.vu.idInTest - 1];
  const requestId = `perf-${__ENV.RECUT_PERF_RUN_ID}-${exec.vu.idInTest}-${exec.vu.iterationInScenario}`;
  const response = http.put(`${origin}/api/v1/projects/${projectId}/creative-setup`, JSON.stringify(input), {
    headers: {
      Authorization: `Bearer ${__ENV.RECUT_PERF_TOKEN}`,
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
    },
    redirects: 0,
    timeout: '5s',
    tags: { name: 'CS-13 Creative Setup Save' },
  });
  let draft;
  try { draft = response.json(); } catch { /* The checks record invalid or absent JSON. */ }
  const valid = check(response, {
    'Save returned HTTP 200': res => res.status === scenario.expectedStatus,
    'Save returned the expected draft': () => draft?.projectId === projectId
      && draft.status === 'draft' && draft.version === 1 && Boolean(draft.id)
      && Object.entries(input).every(([field, value]) => draft[field] === value),
    'Save echoed request ID': res => res.headers['X-Request-Id'] === requestId,
  });
  requests.add(1);
  duration.add(response.timings.duration);
  failures.add(!valid);
  sleep(scenario.pauseSeconds);
}
