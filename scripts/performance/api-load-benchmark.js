import { check, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import { Counter, Rate, Trend } from 'k6/metrics';

const config = JSON.parse(open(__ENV.RECUT_PERF_CONFIG || './api-load-benchmark.config.json'));
const scenarioId = __ENV.RECUT_PERF_SCENARIO || 'PT-01';
const scenario = config.scenarios[scenarioId];
if (!scenario) {
  throw new Error(`Unknown RECUT_PERF_SCENARIO: ${scenarioId}`);
}

const origin = __ENV.RECUT_PERF_ORIGIN || config.defaults.targetOrigin;
const durationSeconds = Number(__ENV.RECUT_PERF_DURATION_SECONDS || scenario.durationSeconds);
const vus = Number(__ENV.RECUT_PERF_VUS || scenario.vus);
const thinkTimeSeconds = Number(config.defaults.thinkTimeSeconds ?? 0.5);
const gracefulStop = `${config.defaults.gracefulStopSeconds ?? 6}s`;
const requestTimeout = config.defaults.requestTimeout || '10s';

// Aggregated business API metrics (excludes readiness/health and warm-up calls)
const businessRequests = new Counter('business_requests');
const businessDuration = new Trend('business_http_duration', true);
const businessErrorRate = new Rate('business_error_rate');

// Separate endpoint-level metrics so per-endpoint latency/errors stay distinct from aggregates
const epMetrics = {
  projects_list: {
    requests: new Counter('ep_projects_list_requests'),
    duration: new Trend('ep_projects_list_duration', true),
    errors: new Rate('ep_projects_list_error_rate'),
  },
  product_read: {
    requests: new Counter('ep_product_read_requests'),
    duration: new Trend('ep_product_read_duration', true),
    errors: new Rate('ep_product_read_error_rate'),
  },
  product_save: {
    requests: new Counter('ep_product_save_requests'),
    duration: new Trend('ep_product_save_duration', true),
    errors: new Rate('ep_product_save_error_rate'),
  },
  creative_setup_save: {
    requests: new Counter('ep_creative_setup_save_requests'),
    duration: new Trend('ep_creative_setup_save_duration', true),
    errors: new Rate('ep_creative_setup_save_error_rate'),
  },
  design_campaign_read: {
    requests: new Counter('ep_design_campaign_read_requests'),
    duration: new Trend('ep_design_campaign_read_duration', true),
    errors: new Rate('ep_design_campaign_read_error_rate'),
  },
  job_status_read: {
    requests: new Counter('ep_job_status_read_requests'),
    duration: new Trend('ep_job_status_read_duration', true),
    errors: new Rate('ep_job_status_read_error_rate'),
  },
  job_submit_mock: {
    requests: new Counter('ep_job_submit_mock_requests'),
    duration: new Trend('ep_job_submit_mock_duration', true),
    errors: new Rate('ep_job_submit_mock_error_rate'),
  },
};

export const options = {
  scenarios: {
    steady_state: {
      executor: 'constant-vus',
      vus,
      duration: `${durationSeconds}s`,
      gracefulStop,
    },
  },
  maxRedirects: 0,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
  thresholds: {
    business_requests: ['count>0'],
    business_http_duration: [
      `avg<=${config.thresholds.businessAvgMs}`,
      `p(95)<=${config.thresholds.businessP95Ms}`,
      `p(99)<=${config.thresholds.businessP99Ms}`,
    ],
    business_error_rate: [`rate<${config.thresholds.businessErrorRateMax}`],
  },
};

const UUID_RE = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

// Deterministic weighted schedule (20-slot repeating wheel matching 15/15/20/20/15/10/5 weights)
// Identical distribution across every VU and every scenario PT-01..PT-04.
const OPERATION_WHEEL = [
  'projects_list',
  'product_read',
  'product_save',
  'creative_setup_save',
  'design_campaign_read',
  'job_status_read',
  'job_submit_mock',
  'product_save',
  'creative_setup_save',
  'projects_list',
  'product_read',
  'design_campaign_read',
  'product_save',
  'creative_setup_save',
  'job_status_read',
  'projects_list',
  'product_read',
  'product_save',
  'creative_setup_save',
  'design_campaign_read',
];

function recordEndpoint(key, response, valid) {
  const bucket = epMetrics[key];
  bucket.requests.add(1);
  bucket.duration.add(response.timings.duration);
  bucket.errors.add(!valid);

  businessRequests.add(1);
  businessDuration.add(response.timings.duration);
  businessErrorRate.add(!valid);
}

export function setup() {
  if (!__ENV.RECUT_PERF_TOKEN || !/^[a-f0-9]{32}$/.test(__ENV.RECUT_PERF_RUN_ID || '')) {
    throw new Error('Start the API load benchmark through run-api-load-benchmark.mts.');
  }
  const ready = http.get(`${origin}/__recut_perf_ready`, {
    headers: { Authorization: `Bearer ${__ENV.RECUT_PERF_TOKEN}` },
    redirects: 0,
    timeout: '5s',
    tags: { name: 'readiness_check', endpoint_group: 'system' },
  });
  if (ready.status !== 200 || ready.json('runId') !== __ENV.RECUT_PERF_RUN_ID) {
    throw new Error('Isolated performance backend did not confirm this run.');
  }

  const fixtures = JSON.parse(__ENV.RECUT_PERF_FIXTURES || '[]');
  if (!Array.isArray(fixtures) || fixtures.length !== vus) {
    throw new Error(`Expected ${vus} isolated per-VU fixtures, received ${fixtures?.length ?? 0}.`);
  }
  const seenProjects = new Set();
  for (const item of fixtures) {
    if (!UUID_RE.test(item.projectId) || !UUID_RE.test(item.productId) || !UUID_RE.test(item.jobId)) {
      throw new Error('Malformed fixture UUID.');
    }
    seenProjects.add(item.projectId);
  }
  if (seenProjects.size !== vus) {
    throw new Error('Each VU must own a distinct projectId to prevent cross-VU write contention.');
  }

  // Unmeasured pre-steady-state warm-up (runs inside setup(), excluded from steady_state metrics)
  const warmupCount = Number(config.defaults.warmupRequestsPerVu ?? 1);
  if (warmupCount > 0) {
    const first = fixtures[0];
    http.get(`${origin}/api/v1/projects/${first.projectId}/product`, {
      headers: { Authorization: `Bearer ${__ENV.RECUT_PERF_TOKEN}` },
      redirects: 0,
      timeout: requestTimeout,
      tags: { name: 'warmup_product_read', endpoint_group: 'warmup' },
    });
  }

  return fixtures;
}

export default function runWorkload(fixtures) {
  const vuIndex = exec.vu.idInTest - 1;
  const fixture = fixtures[vuIndex];
  const iter = exec.vu.iterationInScenario;
  const op = OPERATION_WHEEL[(iter + vuIndex) % OPERATION_WHEEL.length];
  const runId = __ENV.RECUT_PERF_RUN_ID;
  const requestId = `load-${runId}-${exec.vu.idInTest}-${iter}`;

  const authHeaders = {
    Authorization: `Bearer ${__ENV.RECUT_PERF_TOKEN}`,
    'X-Request-Id': requestId,
  };
  const jsonHeaders = {
    ...authHeaders,
    'Content-Type': 'application/json',
  };

  if (op === 'projects_list') {
    const res = http.get(`${origin}/api/v1/projects`, {
      headers: authHeaders,
      redirects: 0,
      timeout: requestTimeout,
      tags: { name: 'GET /api/v1/projects', endpoint: 'projects_list' },
    });
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'projects_list HTTP 200': r => r.status === 200,
      'projects_list returns items array': () => Array.isArray(body?.items),
    });
    recordEndpoint('projects_list', res, valid);
  } else if (op === 'product_read') {
    const res = http.get(`${origin}/api/v1/projects/${fixture.projectId}/product`, {
      headers: authHeaders,
      redirects: 0,
      timeout: requestTimeout,
      tags: { name: 'GET /api/v1/projects/:id/product', endpoint: 'product_read' },
    });
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'product_read HTTP 200': r => r.status === 200,
      'product_read matches owned project': () => body?.projectId === fixture.projectId && Boolean(body?.id),
    });
    recordEndpoint('product_read', res, valid);
  } else if (op === 'product_save') {
    const res = http.put(
      `${origin}/api/v1/projects/${fixture.projectId}/product`,
      JSON.stringify(config.fixtures.productInput),
      {
        headers: jsonHeaders,
        redirects: 0,
        timeout: requestTimeout,
        tags: { name: 'PUT /api/v1/projects/:id/product', endpoint: 'product_save' },
      },
    );
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'product_save HTTP 200': r => r.status === 200,
      'product_save matches owned project': () => body?.projectId === fixture.projectId && body?.name === config.fixtures.productInput.name,
    });
    recordEndpoint('product_save', res, valid);
  } else if (op === 'creative_setup_save') {
    const res = http.put(
      `${origin}/api/v1/projects/${fixture.projectId}/creative-setup`,
      JSON.stringify(config.fixtures.creativeSetupInput),
      {
        headers: jsonHeaders,
        redirects: 0,
        timeout: requestTimeout,
        tags: { name: 'PUT /api/v1/projects/:id/creative-setup', endpoint: 'creative_setup_save' },
      },
    );
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'creative_setup_save HTTP 200': r => r.status === 200,
      'creative_setup_save matches draft': () => body?.projectId === fixture.projectId && body?.status === 'draft',
    });
    recordEndpoint('creative_setup_save', res, valid);
  } else if (op === 'design_campaign_read') {
    const res = http.get(`${origin}/api/v1/projects/${fixture.projectId}/design-campaign`, {
      headers: authHeaders,
      redirects: 0,
      timeout: requestTimeout,
      tags: { name: 'GET /api/v1/projects/:id/design-campaign', endpoint: 'design_campaign_read' },
    });
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'design_campaign_read HTTP 200': r => r.status === 200,
      'design_campaign_read returns campaign': () => body?.draft?.projectId === fixture.projectId && Boolean(body?.draft?.id),
    });
    recordEndpoint('design_campaign_read', res, valid);
  } else if (op === 'job_status_read') {
    const res = http.get(`${origin}/api/v1/jobs/${fixture.jobId}`, {
      headers: authHeaders,
      redirects: 0,
      timeout: requestTimeout,
      tags: { name: 'GET /api/v1/jobs/:jobId', endpoint: 'job_status_read' },
    });
    let body;
    try { body = res.json(); } catch { /* checked below */ }
    const valid = check(res, {
      'job_status_read HTTP 200': r => r.status === 200,
      'job_status_read returns job': () => body?.id === fixture.jobId && Boolean(body?.state),
    });
    recordEndpoint('job_status_read', res, valid);
  } else if (op === 'job_submit_mock') {
    // Create a fresh disposable project for this mock job enqueue so there is zero 409 active-job contention.
    // Job submission latency (HTTP 202 enqueue) is measured separately from async job completion latency.
    const idemProject = `proj-${runId}-${exec.vu.idInTest}-${iter}`;
    const createRes = http.post(
      `${origin}/api/v1/projects`,
      JSON.stringify({ name: `perf-job-${runId.slice(0, 8)}-${exec.vu.idInTest}-${iter}` }),
      {
        headers: { ...jsonHeaders, 'Idempotency-Key': idemProject },
        redirects: 0,
        timeout: requestTimeout,
        tags: { name: 'POST /api/v1/projects (job setup)', endpoint_group: 'job_setup' },
      },
    );
    let createdProject;
    try { createdProject = createRes.json(); } catch { /* handled below */ }
    if (createRes.status !== 201 || !createdProject?.id) {
      recordEndpoint('job_submit_mock', createRes, false);
    } else {
      const idemJob = `job-${runId}-${exec.vu.idInTest}-${iter}`;
      const submitRes = http.post(
        `${origin}/api/v1/projects/${createdProject.id}/product-profile-jobs`,
        JSON.stringify({ input: config.fixtures.productInput }),
        {
          headers: { ...jsonHeaders, 'Idempotency-Key': idemJob },
          redirects: 0,
          timeout: requestTimeout,
          tags: { name: 'POST /api/v1/projects/:id/product-profile-jobs', endpoint: 'job_submit_mock' },
        },
      );
      let accepted;
      try { accepted = submitRes.json(); } catch { /* checked below */ }
      const valid = check(submitRes, {
        'job_submit_mock HTTP 202': r => r.status === 202,
        'job_submit_mock simulated=true': () => accepted?.simulated === true && Boolean(accepted?.jobId),
      });
      recordEndpoint('job_submit_mock', submitRes, valid);
    }
  }

  sleep(thinkTimeSeconds);
}
