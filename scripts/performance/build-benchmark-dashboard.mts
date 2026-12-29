import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const baseDir = process.argv[2] ?? 'artifacts/performance/chapter-5-3-2';
const scenarioIds = ['PT-01', 'PT-02', 'PT-03', 'PT-04'] as const;
const BUCKET_SECONDS = 5;

interface BucketPoint {
  tSec: number;
  vus: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  rps: number;
  errorPct: number | null;
}

interface EndpointStat {
  key: string;
  count: number;
  avgMs: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  errorPct: number | null;
}

interface ScenarioSummary {
  id: string;
  vus: number;
  durationSec: number;
  exitCode: number;
  status: 'PASS' | 'FAIL' | 'MISSING';
  databaseTarget: string;
  poolMax: number;
  httpReqs: number;
  httpFailedCount: number;
  httpErrorPct: number;
  httpAvgMs: number;
  httpP95Ms: number;
  httpP99Ms: number;
  httpRps: number;
  businessReqs: number;
  businessFailedCount: number;
  businessErrorPct: number;
  businessAvgMs: number;
  businessP95Ms: number;
  businessP99Ms: number;
  businessRps: number;
  checksTotal: number;
  checksPassed: number;
  checksFailed: number;
  thresholdsPassed: boolean;
  nativeDashboardRel: string | null;
  endpoints: EndpointStat[];
  series: BucketPoint[];
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

async function parseNdjsonBuckets(filePath: string): Promise<BucketPoint[]> {
  if (!existsSync(filePath)) return [];
  const rl = createInterface({ input: createReadStream(filePath, { encoding: 'utf8' }), crlfDelay: Infinity });
  let minTs = Number.POSITIVE_INFINITY;
  const rawVus: Array<{ ts: number; v: number }> = [];
  const rawLat: Array<{ ts: number; v: number }> = [];
  const rawReq: number[] = [];
  const rawErr: Array<{ ts: number; v: number }> = [];

  for await (const line of rl) {
    if (!line || line[0] !== '{') continue;
    let obj: { type?: string; metric?: string; data?: { time?: string; value?: number; tags?: Record<string, string> } };
    try { obj = JSON.parse(line); } catch { continue; }
    if (obj.type !== 'Point' || !obj.data?.time || typeof obj.data.value !== 'number') continue;
    const ts = Date.parse(obj.data.time);
    if (!Number.isFinite(ts)) continue;
    const metric = obj.metric;
    const group = obj.data.tags?.endpoint_group;
    if (group === 'system' || group === 'warmup') continue;

    if (metric === 'vus') {
      if (ts < minTs) minTs = ts;
      rawVus.push({ ts, v: obj.data.value });
    } else if (metric === 'business_http_duration') {
      if (ts < minTs) minTs = ts;
      rawLat.push({ ts, v: obj.data.value });
    } else if (metric === 'http_reqs') {
      if (ts < minTs) minTs = ts;
      rawReq.push(ts);
    } else if (metric === 'business_error_rate') {
      if (ts < minTs) minTs = ts;
      rawErr.push({ ts, v: obj.data.value });
    }
  }

  if (!Number.isFinite(minTs)) return [];

  const buckets = new Map<number, { vus: number[]; lat: number[]; reqs: number; errs: number[] }>();
  const ensure = (b: number) => {
    let entry = buckets.get(b);
    if (!entry) {
      entry = { vus: [], lat: [], reqs: 0, errs: [] };
      buckets.set(b, entry);
    }
    return entry;
  };
  const toBucket = (ts: number) => Math.floor((ts - minTs) / 1000 / BUCKET_SECONDS) * BUCKET_SECONDS;

  for (const x of rawVus) ensure(toBucket(x.ts)).vus.push(x.v);
  for (const x of rawLat) ensure(toBucket(x.ts)).lat.push(x.v);
  for (const ts of rawReq) ensure(toBucket(ts)).reqs += 1;
  for (const x of rawErr) ensure(toBucket(x.ts)).errs.push(x.v);

  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tSec, b]) => {
      const sortedLat = [...b.lat].sort((x, y) => x - y);
      const errPct = b.errs.length > 0
        ? (b.errs.reduce((s, v) => s + v, 0) / b.errs.length) * 100
        : null;
      return {
        tSec,
        vus: b.vus.length > 0 ? Math.max(...b.vus) : null,
        p95Ms: percentile(sortedLat, 95),
        p99Ms: percentile(sortedLat, 99),
        rps: Number((b.reqs / BUCKET_SECONDS).toFixed(3)),
        errorPct: errPct !== null ? Number(errPct.toFixed(4)) : null,
      };
    });
}

function fmt(n: number | null | undefined, digits = 2): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toFixed(digits) : 'N/A';
}

const summaries: ScenarioSummary[] = [];
const endpointKeys = [
  'projects_list',
  'product_read',
  'product_save',
  'creative_setup_save',
  'design_campaign_read',
  'job_status_read',
  'job_submit_mock',
];

for (const id of scenarioIds) {
  const dir = join(baseDir, id);
  const summaryFile = join(dir, 'summary.json');
  const runFile = join(dir, 'run.json');
  const rawFile = join(dir, 'raw.ndjson');
  if (!existsSync(summaryFile) || !existsSync(runFile)) continue;

  const summary = JSON.parse(readFileSync(summaryFile, 'utf8'));
  const runMeta = JSON.parse(readFileSync(runFile, 'utf8'));
  const m = summary.metrics ?? {};

  const httpReqs = Number(m.http_reqs?.count ?? 0);
  const httpRps = Number(m.http_reqs?.rate ?? 0);
  const httpFailedCount = Number(m.http_req_failed?.passes ?? 0);
  const httpErrorPct = Number(m.http_req_failed?.value ?? 0) * 100;
  const httpAvgMs = Number(m.http_req_duration?.avg ?? 0);
  const httpP95Ms = Number(m.http_req_duration?.['p(95)'] ?? 0);
  const httpP99Ms = Number(m.http_req_duration?.['p(99)'] ?? 0);

  const businessReqs = Number(m.business_requests?.count ?? 0);
  const businessRps = Number(m.business_requests?.rate ?? 0);
  const businessFailedCount = Number(m.business_error_rate?.passes ?? 0);
  const businessErrorPct = Number(m.business_error_rate?.value ?? 0) * 100;
  const businessAvgMs = Number(m.business_http_duration?.avg ?? 0);
  const businessP95Ms = Number(m.business_http_duration?.['p(95)'] ?? 0);
  const businessP99Ms = Number(m.business_http_duration?.['p(99)'] ?? 0);

  const checksPassed = Number(m.checks?.passes ?? 0);
  const checksFailed = Number(m.checks?.fails ?? 0);
  const checksTotal = checksPassed + checksFailed;

  // In k6 --summary-export JSON, threshold boolean indicates whether the threshold was CROSSED (false = PASS, true = FAIL).
  const thresholdsPassed = Object.values(m).every((metric: unknown) => {
    const thresholds = (metric as { thresholds?: Record<string, boolean> })?.thresholds;
    if (!thresholds) return true;
    return Object.values(thresholds).every(crossed => crossed === false);
  });

  const endpoints: EndpointStat[] = endpointKeys.map(key => {
    const reqM = m[`ep_${key}_requests`];
    const durM = m[`ep_${key}_duration`];
    const errM = m[`ep_${key}_error_rate`];
    return {
      key,
      count: Number(reqM?.count ?? 0),
      avgMs: typeof durM?.avg === 'number' ? durM.avg : null,
      p95Ms: typeof durM?.['p(95)'] === 'number' ? durM['p(95)'] : null,
      p99Ms: typeof durM?.['p(99)'] === 'number' ? durM['p(99)'] : null,
      errorPct: typeof errM?.value === 'number' ? errM.value * 100 : null,
    };
  });

  const series = await parseNdjsonBuckets(rawFile);
  const nativeDash = join(dir, `k6-${id}-dashboard.html`);

  summaries.push({
    id,
    vus: Number(m.vus_max?.value ?? 0),
    durationSec: 60,
    exitCode: Number(runMeta.exitCode ?? 1),
    status: runMeta.exitCode === 0 && thresholdsPassed ? 'PASS' : 'FAIL',
    databaseTarget: String(runMeta.databaseTarget ?? 'unknown'),
    poolMax: Number(runMeta.poolMax ?? 20),
    httpReqs,
    httpFailedCount,
    httpErrorPct,
    httpAvgMs,
    httpP95Ms,
    httpP99Ms,
    httpRps,
    businessReqs,
    businessFailedCount,
    businessErrorPct,
    businessAvgMs,
    businessP95Ms,
    businessP99Ms,
    businessRps,
    checksTotal,
    checksPassed,
    checksFailed,
    thresholdsPassed,
    nativeDashboardRel: existsSync(nativeDash) ? `${id}/k6-${id}-dashboard.html` : null,
    endpoints,
    series,
  });
}

// Totals across all scenarios
const totalHttpReqs = summaries.reduce((s, x) => s + x.httpReqs, 0);
const totalHttpFailed = summaries.reduce((s, x) => s + x.httpFailedCount, 0);
const totalHttpSucceeded = totalHttpReqs - totalHttpFailed;
const overallHttpErrorPct = totalHttpReqs > 0 ? (totalHttpFailed / totalHttpReqs) * 100 : 0;

const totalBizReqs = summaries.reduce((s, x) => s + x.businessReqs, 0);
const totalBizFailed = summaries.reduce((s, x) => s + x.businessFailedCount, 0);
const totalBizSucceeded = totalBizReqs - totalBizFailed;
const overallBizErrorPct = totalBizReqs > 0 ? (totalBizFailed / totalBizReqs) * 100 : 0;

const passedCount = summaries.filter(x => x.status === 'PASS').length;
const failedCount = summaries.filter(x => x.status !== 'PASS').length;

// 1. Write CSV
const csvHeaders = [
  'scenario', 'vus', 'http_requests', 'http_avg_ms', 'http_p95_ms', 'http_p99_ms', 'http_rps', 'http_error_pct',
  'business_ops', 'business_avg_ms', 'business_p95_ms', 'business_p99_ms', 'business_rps', 'business_error_pct',
  'checks_passed', 'checks_failed', 'status',
];
const csvLines = [
  csvHeaders.join(','),
  ...summaries.map(s => [
    s.id, s.vus, s.httpReqs, fmt(s.httpAvgMs), fmt(s.httpP95Ms), fmt(s.httpP99Ms), fmt(s.httpRps), fmt(s.httpErrorPct, 4),
    s.businessReqs, fmt(s.businessAvgMs), fmt(s.businessP95Ms), fmt(s.businessP99Ms), fmt(s.businessRps), fmt(s.businessErrorPct, 4),
    s.checksPassed, s.checksFailed, s.status,
  ].join(',')),
];
writeFileSync(join(baseDir, 'benchmark-comparison.csv'), `${csvLines.join('\n')}\n`, 'utf8');

// 2. Write Markdown Report (Table 5.9 + Vietnamese summary)
const mdRows = summaries.map(s =>
  `| ${s.id} | ${s.vus} | ${s.httpReqs} (${s.businessReqs} ops) | ${fmt(s.businessAvgMs)} | ${fmt(s.businessP95Ms)} | ${fmt(s.businessP99Ms)} | ${fmt(s.httpRps)} | ${fmt(s.businessErrorPct, 2)}% | ${s.status} |`,
).join('\n');

const httpMdRows = summaries.map(s =>
  `| ${s.id} | ${s.vus} | ${s.httpReqs} | ${fmt(s.httpAvgMs)} | ${fmt(s.httpP95Ms)} | ${fmt(s.httpP99Ms)} | ${fmt(s.httpRps)} | ${fmt(s.httpErrorPct, 2)}% | ${s.status} |`,
).join('\n');

const viSummary = `Kết quả kiểm thử hiệu năng trên nhánh Neon PostgreSQL cô lập (\`perf-load-test\`, vùng \`ap-southeast-1\`, \`poolMax = 20\`, chế độ Mock AI/Worker không sử dụng GPU) qua 4 kịch bản tăng dần tải đồng thời từ 1 đến 20 người dùng ảo (PT-01 đến PT-04, mỗi kịch bản duy trì trạng thái ổn định 60 giây) ghi nhận tổng cộng ${totalHttpReqs} yêu cầu HTTP (tương ứng ${totalBizReqs} thao tác nghiệp vụ), với ${totalHttpSucceeded} yêu cầu HTTP thành công, ${totalHttpFailed} yêu cầu HTTP lỗi (tỉ lệ lỗi HTTP ${fmt(overallHttpErrorPct, 2)}%, tỉ lệ lỗi thao tác nghiệp vụ ${fmt(overallBizErrorPct, 2)}%). Có ${passedCount}/${summaries.length} kịch bản đạt đầy đủ các ngưỡng chấp nhận (Avg <= 1000 ms, p95 <= 2000 ms, p99 <= 3000 ms, Error < 1%) và ${failedCount} kịch bản không đạt.`;

const markdown = `# Bảng 5.9 — Kết quả Kiểm thử Hiệu năng Hệ thống ReCut (Mục 5.3.2)

## Bảng 5.9a — Metric Thao tác Nghiệp vụ (Ngưỡng chấp nhận chính thức)

| Scenario | VUs | Total Requests | Avg (ms) | p95 (ms) | p99 (ms) | Req/s (HTTP) | Error (%) | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|
${mdRows}

## Bảng 5.9b — Metric Mức HTTP Tổng thể (\`http_req_duration\` / \`http_reqs\`)

| Scenario | VUs | Total HTTP Reqs | Avg (ms) | p95 (ms) | p99 (ms) | Req/s | Error (%) | Status |
|---|---:|---:|---:|---:|---:|---:|---:|---|
${httpMdRows}

## Tổng hợp Toàn bộ Phiên Kiểm thử

- **Tổng số yêu cầu HTTP:** ${totalHttpReqs} (Thành công: ${totalHttpSucceeded}, Lỗi: ${totalHttpFailed}, Tỉ lệ lỗi: ${fmt(overallHttpErrorPct, 2)}%)
- **Tổng số thao tác nghiệp vụ:** ${totalBizReqs} (Thành công: ${totalBizSucceeded}, Lỗi: ${totalBizFailed}, Tỉ lệ lỗi: ${fmt(overallBizErrorPct, 2)}%)
- **Số kịch bản PASS:** ${passedCount} / ${summaries.length}
- **Số kịch bản FAIL:** ${failedCount} / ${summaries.length}

## Đoạn tóm tắt cho Báo cáo (Mục 5.3.2)

${viSummary}
`;
writeFileSync(join(baseDir, 'table-5-9-report.md'), markdown, 'utf8');

// 3. Write consolidated metadata JSON
writeFileSync(
  join(baseDir, 'environment-metadata.json'),
  `${JSON.stringify({
    generatedAtUtc: new Date().toISOString(),
    bucketSeconds: BUCKET_SECONDS,
    totals: {
      totalHttpReqs,
      totalHttpSucceeded,
      totalHttpFailed,
      overallHttpErrorPct,
      totalBizReqs,
      totalBizSucceeded,
      totalBizFailed,
      overallBizErrorPct,
      passedCount,
      failedCount,
    },
    scenarios: summaries,
  }, null, 2)}\n`,
  'utf8',
);

// 4. Generate Dark Grafana-style Consolidated HTML Dashboard (Figure 5.4)
const embeddedData = JSON.stringify({
  generatedAt: new Date().toISOString(),
  bucketSeconds: BUCKET_SECONDS,
  totals: { totalHttpReqs, totalHttpFailed, overallHttpErrorPct, totalBizReqs, totalBizFailed, overallBizErrorPct, passedCount, failedCount },
  scenarios: summaries,
});

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>ReCut Performance Monitoring Dashboard — PT-01 to PT-04</title>
<style>
  :root {
    --bg: #f4f5f7;
    --panel: #ffffff;
    --panel-border: #dce1e8;
    --text: #181b1f;
    --muted: #5b6370;
    --tab-bg: #eef1f5;
    --grid: #e5e9f0;
    --grid-x: #edf0f5;
    --boundary: #9aa3b2;
    --boundary-text: #4b5563;
    --blue: #2563eb;
    --green: #16a34a;
    --orange: #ea580c;
    --red: #dc2626;
    --purple: #7c3aed;
  }
  body.dark {
    --bg: #111217;
    --panel: #181b1f;
    --panel-border: #2c3235;
    --text: #d8d9da;
    --muted: #8e9299;
    --tab-bg: #1f2329;
    --grid: #262a30;
    --grid-x: #20242a;
    --boundary: #3a4048;
    --boundary-text: #9fa4ad;
    --blue: #5794f2;
    --green: #73bf69;
    --orange: #ff9830;
    --red: #f2495c;
    --purple: #b877d9;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 18px 22px 28px;
    background: var(--bg);
    color: var(--text);
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--panel-border);
  }
  .title-block h1 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: 0.2px; }
  .title-block .sub { font-size: 12px; color: var(--muted); margin-top: 3px; }
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab {
    background: var(--tab-bg);
    color: var(--text);
    border: 1px solid var(--panel-border);
    border-radius: 4px;
    padding: 6px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .tab.active {
    background: var(--blue);
    border-color: var(--blue);
    color: #fff;
  }
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(180px, 1fr));
    gap: 12px;
    margin-bottom: 12px;
  }
  .chart-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(320px, 1fr));
    gap: 12px;
    margin-bottom: 12px;
  }
  .panel {
    background: var(--panel);
    border: 1px solid var(--panel-border);
    border-radius: 4px;
    padding: 12px 14px;
  }
  .panel-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.4px;
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .kpi-val { font-size: 28px; font-weight: 700; line-height: 1.15; }
  .kpi-sub { font-size: 11px; color: var(--muted); margin-top: 4px; }
  .ok { color: var(--green); }
  .warn { color: var(--orange); }
  .bad { color: var(--red); }
  .blue { color: var(--blue); }
  svg.chart { width: 100%; height: 215px; display: block; }
  .legend { display: flex; gap: 14px; font-size: 11px; color: var(--muted); margin-top: 4px; flex-wrap: wrap; }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .dot { width: 10px; height: 3px; display: inline-block; border-radius: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 6px; }
  th, td { padding: 8px 10px; border-bottom: 1px solid var(--panel-border); text-align: right; }
  th:first-child, td:first-child { text-align: left; }
  th { color: var(--muted); font-weight: 600; }
  .badge { padding: 2px 8px; border-radius: 3px; font-size: 11px; font-weight: 700; }
  .badge.PASS { background: rgba(115,191,105,0.18); color: var(--green); }
  .badge.FAIL { background: rgba(242,73,92,0.18); color: var(--red); }
  .footer-note { font-size: 11px; color: var(--muted); margin-top: 10px; line-height: 1.5; }
  a { color: var(--blue); text-decoration: none; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
  <div class="topbar">
    <div class="title-block">
      <h1>ReCut API Performance Monitoring Dashboard — Neon Test Branch (PT-01 to PT-04)</h1>
      <div class="sub" id="subtitle"></div>
    </div>
    <div class="tabs" id="tabs"></div>
  </div>

  <div class="kpi-grid">
    <div class="panel">
      <div class="panel-title"><span>Virtual Users</span><span id="kpi-vu-tag"></span></div>
      <div class="kpi-val blue" id="kpi-vus">—</div>
      <div class="kpi-sub" id="kpi-vus-sub"></div>
    </div>
    <div class="panel">
      <div class="panel-title"><span>Total Requests (HTTP)</span><span id="kpi-req-tag"></span></div>
      <div class="kpi-val ok" id="kpi-reqs">—</div>
      <div class="kpi-sub" id="kpi-reqs-sub"></div>
    </div>
    <div class="panel">
      <div class="panel-title"><span>p95 Latency (Business API)</span><span>Budget &le; 2000 ms</span></div>
      <div class="kpi-val" id="kpi-p95">—</div>
      <div class="kpi-sub" id="kpi-p95-sub"></div>
    </div>
    <div class="panel">
      <div class="panel-title"><span>Error Rate</span><span>Budget &lt; 1.00%</span></div>
      <div class="kpi-val" id="kpi-err">—</div>
      <div class="kpi-sub" id="kpi-err-sub"></div>
    </div>
  </div>

  <div class="chart-grid">
    <div class="panel">
      <div class="panel-title"><span>Virtual Users over Time</span><span>5s windows · raw.ndjson</span></div>
      <svg class="chart" id="chart-vus" viewBox="0 0 600 215"></svg>
      <div class="legend" id="legend-vus"></div>
    </div>
    <div class="panel">
      <div class="panel-title"><span>Response Time over Time (p95 &amp; p99)</span><span>5s window percentiles (ms)</span></div>
      <svg class="chart" id="chart-lat" viewBox="0 0 600 215"></svg>
      <div class="legend" id="legend-lat"></div>
    </div>
  </div>

  <div class="chart-grid">
    <div class="panel">
      <div class="panel-title"><span>Request Throughput over Time</span><span>HTTP req/s · 5s windows</span></div>
      <svg class="chart" id="chart-rps" viewBox="0 0 600 215"></svg>
      <div class="legend" id="legend-rps"></div>
    </div>
    <div class="panel">
      <div class="panel-title"><span>Error Rate over Time</span><span>Business error % · 5s windows</span></div>
      <svg class="chart" id="chart-err" viewBox="0 0 600 215"></svg>
      <div class="legend" id="legend-err"></div>
    </div>
  </div>

  <div class="panel">
    <div class="panel-title"><span>Scenario Summary — Table 5.9 (Exact Scenario-Level Metrics from k6 summary.json)</span><span>Native k6 Dashboards Linked</span></div>
    <table>
      <thead>
        <tr>
          <th>Scenario</th><th>VUs</th><th>HTTP Reqs</th><th>Business Ops</th>
          <th>Avg (ms)</th><th>p95 (ms)</th><th>p99 (ms)</th><th>HTTP Req/s</th>
          <th>Error (%)</th><th>Status</th><th>Native k6 HTML</th>
        </tr>
      </thead>
      <tbody id="summary-tbody"></tbody>
    </table>
    <div class="footer-note">
      Note: Time-series charts plot 5-second window aggregates computed directly from each scenario's <code>raw.ndjson</code> (zero interpolation or synthetic data).
      KPI cards and Table 5.9 display exact scenario-level percentiles from k6 <code>summary.json</code>. Mock AI/Worker mode enabled (no GPU inference).
    </div>
  </div>

<script>
const DATA = ${embeddedData};
const COLORS = { 'PT-01': '#5794f2', 'PT-02': '#73bf69', 'PT-03': '#ff9830', 'PT-04': '#b877d9' };
let selected = 'ALL';

function fmt(v, d = 2) { return typeof v === 'number' && isFinite(v) ? v.toFixed(d) : 'N/A'; }

function drawChart(svgId, seriesList, opts) {
  const svg = document.getElementById(svgId);
  const W = 600, H = 215, padL = 52, padR = 16, padT = 14, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const allPts = seriesList.flatMap(s => s.points.filter(p => p.y !== null));
  const maxX = Math.max(60, ...allPts.map(p => p.x));
  const rawMaxY = Math.max(opts.minMaxY || 1, ...allPts.map(p => p.y));
  const maxY = rawMaxY * 1.12;

  const sx = x => padL + (x / maxX) * plotW;
  const sy = y => padT + plotH - (y / maxY) * plotH;

  const style = getComputedStyle(document.body);
  const cGrid = style.getPropertyValue('--grid').trim();
  const cGridX = style.getPropertyValue('--grid-x').trim();
  const cMuted = style.getPropertyValue('--muted').trim();
  const cBoundary = style.getPropertyValue('--boundary').trim();
  const cBoundaryText = style.getPropertyValue('--boundary-text').trim();
  const cRed = style.getPropertyValue('--red').trim();

  let out = '';
  // Gridlines
  for (let i = 0; i <= 4; i++) {
    const val = (maxY / 4) * i;
    const y = sy(val);
    out += \`<line x1="\${padL}" y1="\${y}" x2="\${W - padR}" y2="\${y}" stroke="\${cGrid}" stroke-width="1"/>\`;
    out += \`<text x="\${padL - 8}" y="\${y + 4}" fill="\${cMuted}" font-size="10" text-anchor="end">\${opts.fmtY(val)}</text>\`;
  }
  const xStep = maxX <= 65 ? 10 : 30;
  for (let t = 0; t <= maxX; t += xStep) {
    const x = sx(t);
    out += \`<line x1="\${x}" y1="\${padT}" x2="\${x}" y2="\${H - padB}" stroke="\${cGridX}" stroke-width="1"/>\`;
    out += \`<text x="\${x}" y="\${H - 8}" fill="\${cMuted}" font-size="10" text-anchor="middle">\${t}s</text>\`;
  }

  // Optional threshold line
  if (opts.thresholdY && opts.thresholdY <= maxY) {
    const ty = sy(opts.thresholdY);
    out += \`<line x1="\${padL}" y1="\${ty}" x2="\${W - padR}" y2="\${ty}" stroke="\${cRed}" stroke-width="1" stroke-dasharray="4 3"/>\`;
  }

  // Scenario boundaries in ALL view
  if (opts.boundaries) {
    for (const b of opts.boundaries) {
      const bx = sx(b.x);
      out += \`<line x1="\${bx}" y1="\${padT}" x2="\${bx}" y2="\${H - padB}" stroke="\${cBoundary}" stroke-width="1" stroke-dasharray="3 3"/>\`;
      out += \`<text x="\${bx + 4}" y="\${padT + 11}" fill="\${cBoundaryText}" font-size="10" font-weight="600">\${b.label}</text>\`;
    }
  }

  for (const s of seriesList) {
    const pts = s.points.filter(p => p.y !== null);
    if (pts.length === 0) continue;
    const d = pts.map((p, i) => \`\${i === 0 ? 'M' : 'L'}\${sx(p.x).toFixed(1)},\${sy(p.y).toFixed(1)}\`).join(' ');
    out += \`<path d="\${d}" fill="none" stroke="\${s.color}" stroke-width="\${s.width || 2}" \${s.dash ? \`stroke-dasharray="\${s.dash}"\` : ''}/>\`;
    for (const p of pts) {
      out += \`<circle cx="\${sx(p.x).toFixed(1)}" cy="\${sy(p.y).toFixed(1)}" r="2.2" fill="\${s.color}"/>\`;
    }
  }
  svg.innerHTML = out;
}

function buildTimeline(scenarios) {
  let offset = 0;
  const boundaries = [];
  const vuPts = [], p95Pts = [], p99Pts = [], rpsPts = [], errPts = [];
  for (const sc of scenarios) {
    boundaries.push({ x: offset, label: \`\${sc.id} (\${sc.vus} VU)\` });
    const maxLocal = Math.max(60, ...sc.series.map(p => p.tSec));
    for (const pt of sc.series) {
      const x = offset + pt.tSec;
      vuPts.push({ x, y: pt.vus });
      p95Pts.push({ x, y: pt.p95Ms });
      p99Pts.push({ x, y: pt.p99Ms });
      rpsPts.push({ x, y: pt.rps });
      errPts.push({ x, y: pt.errorPct });
    }
    offset += maxLocal + 5;
  }
  return { boundaries, vuPts, p95Pts, p99Pts, rpsPts, errPts };
}

function render() {
  const list = selected === 'ALL' ? DATA.scenarios : DATA.scenarios.filter(s => s.id === selected);
  const firstDb = DATA.scenarios[0]?.databaseTarget || 'Neon perf-load-test';
  document.getElementById('subtitle').textContent =
    \`Target: \${firstDb} · poolMax=\${DATA.scenarios[0]?.poolMax ?? 20} · Mock AI/Worker (No GPU) · Generated \${DATA.generatedAt}\`;

  // KPI cards
  if (selected === 'ALL') {
    const maxVu = Math.max(0, ...DATA.scenarios.map(s => s.vus));
    const peakP95 = Math.max(0, ...DATA.scenarios.map(s => s.businessP95Ms));
    document.getElementById('kpi-vu-tag').textContent = 'PT-01 → PT-04';
    document.getElementById('kpi-vus').textContent = \`1 → \${maxVu}\`;
    document.getElementById('kpi-vus-sub').textContent = '4 sequential 60s steady-state levels';

    document.getElementById('kpi-req-tag').textContent = \`\${DATA.totals.passedCount}/\${DATA.scenarios.length} PASS\`;
    document.getElementById('kpi-reqs').textContent = DATA.totals.totalHttpReqs.toLocaleString();
    document.getElementById('kpi-reqs-sub').textContent = \`\${DATA.totals.totalBizReqs.toLocaleString()} business ops across all scenarios\`;

    const p95El = document.getElementById('kpi-p95');
    p95El.textContent = \`\${fmt(peakP95, 1)} ms\`;
    p95El.className = 'kpi-val ' + (peakP95 <= 2000 ? 'ok' : 'bad');
    document.getElementById('kpi-p95-sub').textContent = 'Peak scenario-level p95 (PT-04)';

    const errEl = document.getElementById('kpi-err');
    errEl.textContent = \`\${fmt(DATA.totals.overallBizErrorPct, 2)}%\`;
    errEl.className = 'kpi-val ' + (DATA.totals.overallBizErrorPct < 1 ? 'ok' : 'bad');
    document.getElementById('kpi-err-sub').textContent = \`\${DATA.totals.totalBizFailed} failed ops / \${DATA.totals.totalHttpFailed} failed HTTP\`;
  } else {
    const s = list[0];
    document.getElementById('kpi-vu-tag').textContent = s.id;
    document.getElementById('kpi-vus').textContent = String(s.vus);
    document.getElementById('kpi-vus-sub').textContent = \`constant-vus · \${s.durationSec}s steady-state\`;

    document.getElementById('kpi-req-tag').textContent = s.status;
    document.getElementById('kpi-reqs').textContent = s.httpReqs.toLocaleString();
    document.getElementById('kpi-reqs-sub').textContent = \`\${s.businessReqs.toLocaleString()} business ops · \${fmt(s.httpRps)} req/s\`;

    const p95El = document.getElementById('kpi-p95');
    p95El.textContent = \`\${fmt(s.businessP95Ms, 1)} ms\`;
    p95El.className = 'kpi-val ' + (s.businessP95Ms <= 2000 ? 'ok' : 'bad');
    document.getElementById('kpi-p95-sub').textContent = \`Avg \${fmt(s.businessAvgMs, 1)} ms · p99 \${fmt(s.businessP99Ms, 1)} ms\`;

    const errEl = document.getElementById('kpi-err');
    errEl.textContent = \`\${fmt(s.businessErrorPct, 2)}%\`;
    errEl.className = 'kpi-val ' + (s.businessErrorPct < 1 ? 'ok' : 'bad');
    document.getElementById('kpi-err-sub').textContent = \`Checks \${s.checksPassed}/\${s.checksTotal} passed\`;
  }

  const tl = buildTimeline(list);
  const boundaries = selected === 'ALL' ? tl.boundaries : null;

  const st = getComputedStyle(document.body);
  const cBlue = st.getPropertyValue('--blue').trim();
  const cGreen = st.getPropertyValue('--green').trim();
  const cOrange = st.getPropertyValue('--orange').trim();
  const cPurple = st.getPropertyValue('--purple').trim();
  const cRed = st.getPropertyValue('--red').trim();

  drawChart('chart-vus', [{ color: cBlue, points: tl.vuPts }], { minMaxY: 20, fmtY: v => v.toFixed(0), boundaries });
  document.getElementById('legend-vus').innerHTML = \`<span><i class="dot" style="background:\${cBlue}"></i>Active VUs</span>\`;

  drawChart('chart-lat', [
    { color: cGreen, points: tl.p95Pts },
    { color: cOrange, points: tl.p99Pts, dash: '5 3' },
  ], { minMaxY: 500, fmtY: v => v.toFixed(0) + 'ms', thresholdY: 2000, boundaries });
  document.getElementById('legend-lat').innerHTML =
    \`<span><i class="dot" style="background:\${cGreen}"></i>p95 (5s window)</span>\`
    + \`<span><i class="dot" style="background:\${cOrange}"></i>p99 (5s window)</span>\`
    + \`<span><i class="dot" style="background:\${cRed}"></i>p95 threshold (2000ms)</span>\`;

  drawChart('chart-rps', [{ color: cPurple, points: tl.rpsPts }], { minMaxY: 5, fmtY: v => v.toFixed(1), boundaries });
  document.getElementById('legend-rps').innerHTML = \`<span><i class="dot" style="background:\${cPurple}"></i>HTTP Requests/sec</span>\`;

  drawChart('chart-err', [{ color: cRed, points: tl.errPts }], { minMaxY: 2, fmtY: v => v.toFixed(2) + '%', thresholdY: 1, boundaries });
  document.getElementById('legend-err').innerHTML =
    \`<span><i class="dot" style="background:\${cRed}"></i>Business Error Rate (%)</span>\`
    + '<span>Threshold: &lt; 1.00%</span>';

  // Summary Table
  const tbody = document.getElementById('summary-tbody');
  tbody.innerHTML = DATA.scenarios.map(s => \`
    <tr>
      <td><strong>\${s.id}</strong></td>
      <td>\${s.vus}</td>
      <td>\${s.httpReqs}</td>
      <td>\${s.businessReqs}</td>
      <td>\${fmt(s.businessAvgMs)}</td>
      <td>\${fmt(s.businessP95Ms)}</td>
      <td>\${fmt(s.businessP99Ms)}</td>
      <td>\${fmt(s.httpRps)}</td>
      <td>\${fmt(s.businessErrorPct, 2)}%</td>
      <td><span class="badge \${s.status}">\${s.status}</span></td>
      <td>\${s.nativeDashboardRel ? \`<a href="\${s.nativeDashboardRel}" target="_blank">k6-\${s.id}.html</a>\` : 'N/A'}</td>
    </tr>\`).join('');
}

// Tabs + Light/Dark toggle
const tabsEl = document.getElementById('tabs');
for (const key of ['ALL', ...DATA.scenarios.map(s => s.id)]) {
  const btn = document.createElement('button');
  btn.className = 'tab' + (key === selected ? ' active' : '');
  btn.textContent = key === 'ALL' ? 'All Scenarios (PT-01..PT-04)' : key;
  btn.onclick = () => {
    selected = key;
    document.querySelectorAll('.tab[data-sc]').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    render();
  };
  btn.dataset.sc = key;
  tabsEl.appendChild(btn);
}
const themeBtn = document.createElement('button');
themeBtn.className = 'tab';
themeBtn.textContent = 'Theme: Light';
themeBtn.onclick = () => {
  const isDark = document.body.classList.toggle('dark');
  themeBtn.textContent = isDark ? 'Theme: Dark' : 'Theme: Light';
  render();
};
tabsEl.appendChild(themeBtn);

render();
</script>
</body>
</html>
`;
writeFileSync(join(baseDir, 'consolidated-dashboard.html'), html, 'utf8');

console.log(`Dashboard & reports generated in ${baseDir}`);
