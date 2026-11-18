import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { captureK6 } from '../../scripts/testing/creative-setup/k6-output';
import { executeVuLevels, type VuPlan } from '../../scripts/testing/features/vu-benchmark';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { assertFiveVisibleStages, generateAndReadAngles, readPublic, submitProductAndVerifyProfile, type Dto } from './product-flow';
import { loadSuiteConfig, scenarioFor, type SuiteWorkload } from './creative-setup-suite-data';

test.skip(process.env.RECUT_CREATIVE_SETUP_SUITE !== '1', 'Use npm run test:creative-setup:all');
const config = process.env.RECUT_CREATIVE_SETUP_SUITE === '1' ? loadSuiteConfig() : undefined;
const data = () => config!.suite.data;
const workload = (operation: string): SuiteWorkload => {
  const result = config!.suite.workloads.find(item => item.operation === operation);
  if (!result) throw Error('Missing workload ' + operation);
  return result;
};
type Measurement = { scenarioId: string; caseId: string; operation: string; durationMs: number; clock: string };

async function fixture(page: Page) {
  const input = data().fixture;
  return submitProductAndVerifyProfile(page, input.name + ' ' + randomUUID(), input);
}
const setupPath = (projectId: string) => `/api/v1/projects/${projectId}/creative-setup`;
async function state(page: Page, projectId: string) {
  return readPublic<Dto['CreativeSetupState']>(page, setupPath(projectId));
}
async function fill(page: Page, input: Dto['CreativeSetupInput']) {
  for (const label of [input.platform, input.objective, input.tone, input.durationSeconds + 's', input.aspectRatio])
    await page.getByRole('button', { name: label, exact: true }).click();
  await page.getByTestId('setup-cta-input').fill(input.cta ?? '');
  await page.getByTestId('setup-notes-input').fill(input.notes ?? '');
}
async function save(page: Page, projectId: string, verifyLatest = true) {
  const response = page.waitForResponse(value => value.request().method() === 'PUT' && new URL(value.url()).pathname === setupPath(projectId));
  await page.getByTestId('setup-save-draft').click();
  const received = await response;
  expect(received.status()).toBe(200);
  const draft = await received.json() as Dto['CreativeSetup'];
  expect(draft).toMatchObject({ projectId, status: 'draft' });
  if (verifyLatest) expect((await state(page, projectId)).setup).toEqual(draft);
  return draft;
}
async function approve(page: Page, projectId: string) {
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  const approved = (await state(page, projectId)).setup!;
  expect(approved.status).toBe('approved');
  return approved;
}
async function record(info: TestInfo, caseId: string, assertions: string[], details: unknown, measurements: Measurement[] = []) {
  const evidence = { caseId, scenario: scenarioFor(config!, caseId), assertions, details, measurements };
  const file = info.outputPath('case-evidence.json');
  writeFileSync(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  await info.attach('case-evidence', { path: file, contentType: 'application/json' });
}
async function navigationMeasurement(page: Page, url: string, operation: string): Promise<Measurement[]> {
  const run = workload(operation), measurements: Measurement[] = [];
  for (let index = 0; index < (run.samples ?? 1); index++) {
    if (operation === 'reload') await page.reload(); else await page.goto(url);
    await expect(page.getByTestId('setup-heading')).toBeVisible();
    await expect(page.getByTestId('setup-cta-input')).toBeEditable();
    const durationMs = await page.evaluate(() => performance.now());
    measurements.push({ scenarioId: run.scenarioId, caseId: run.caseId, operation, durationMs,
      clock: 'Browser navigation timeOrigin to automation-observed ready, includes driver observation delay' });
  }
  return measurements;
}

test('CS-01 canonical context and initial loading', async ({ page }, info) => {
  const flow = await fixture(page);
  const current = await state(page, flow.projectId);
  expect(current.projectId).toBe(flow.projectId);
  expect((await readPublic<Dto['ProductProfileState']>(page, `/api/v1/projects/${flow.projectId}/product-profile`)).profile).toEqual(flow.profile);
  await expect(page.getByText(flow.profile.facts.name).first()).toBeVisible();
  const measurements = await navigationMeasurement(page, flow.setupUrl, 'initial-load');
  await record(info, 'CS-01', ['Confirmed Profile prerequisite and exact project/profile context', 'Real Setup UI restores from public backend'], current, measurements);
});

test('CS-02 canonical save and mapping', async ({ page }, info) => {
  const flow = await fixture(page);
  await fill(page, data().base);
  const draft = await save(page, flow.projectId);
  expect(draft).toMatchObject(data().base);
  await record(info, 'CS-02', ['UI selections map to public DTO', 'PUT200 receipt and exact GET persistence match Excel values'], draft);
});

test('CS-03 canonical required enum and duration validation', async ({ page }, info) => {
  const flow = await fixture(page);
  await fill(page, data().base); await save(page, flow.projectId);
  const before = await state(page, flow.projectId);
  const invalid = data().invalid;
  const payloads: object[] = [
    { ...data().base, platform: invalid.enumValue }, { ...data().base, objective: invalid.enumValue },
    { ...data().base, aspectRatio: invalid.enumValue }, { ...data().base, durationSeconds: invalid.durationBelow },
    { ...data().base, durationSeconds: invalid.durationAbove },
  ];
  for (const field of invalid.omittedFields) {
    const omitted = { ...data().base } as Record<string, unknown>; delete omitted[field]; payloads.push(omitted);
    payloads.push({ ...data().base, [field]: '' });
  }
  const receipts = [];
  for (const payload of payloads) {
    const response = await page.request.put(setupPath(flow.projectId), { data: payload });
    expect(response.status()).toBe(scenarioFor(config!, 'CS-03').expectedStatus);
    const error = await response.json();
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(await response.text()).not.toMatch(/node_modules|SELECT \*|stack trace/i);
    receipts.push({ status: response.status(), code: error.code });
  }
  expect(await state(page, flow.projectId)).toEqual(before);
  await record(info, 'CS-03', ['Missing and blank required fields, invalid enums and out-of-range durations return422', 'Persisted Setup stays intact'], receipts);
});

test('CS-04 canonical approved version history and isolation', async ({ page, context }, info) => {
  const flow = await fixture(page);
  await fill(page, data().base); const originalDraft = await save(page, flow.projectId);
  await fill(page, data().edited); const updatedDraft = await save(page, flow.projectId);
  expect(updatedDraft).toMatchObject({ id: originalDraft.id, version: originalDraft.version, ...data().edited });
  const first = await approve(page, flow.projectId);
  const otherPage = await context.newPage();
  const other = await fixture(otherPage);
  await fill(otherPage, data().base); await save(otherPage, other.projectId);
  const otherBefore = await state(otherPage, other.projectId);
  await page.goto(flow.setupUrl); await fill(page, data().base);
  const edited = await save(page, flow.projectId);
  expect(edited.version).toBe(first.version + 1);
  expect(edited.id).not.toBe(first.id);
  expect(edited).toMatchObject(data().base);
  expect(await readPublic(page, '/api/v1/creative-setups/' + first.id)).toEqual(first);
  expect(await state(otherPage, other.projectId)).toEqual(otherBefore);
  await record(info, 'CS-04', ['Draft edits preserve ID/version under the frozen lifecycle', 'Editing approved Setup creates v+1 with new ID', 'Previous approved version and other project remain intact'],
    { originalDraft, updatedDraft, first, edited, limitation: 'Literal version increment on every draft edit is unavailable' });
});

test('CS-05 canonical navigation and persisted reload', async ({ page }, info) => {
  const flow = await fixture(page);
  await fill(page, data().base); await save(page, flow.projectId); await approve(page, flow.projectId);
  const nav = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await nav.getByRole('button', { name: /Sản phẩm/ }).click();
  await expect(page).toHaveURL(/\/product(?:\?.*)?$/);
  await nav.getByRole('button', { name: /Thiết lập creative/ }).click();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue(data().base.cta!);
  const measurements = await navigationMeasurement(page, flow.setupUrl, 'reload');
  await expect(page.getByTestId('setup-cta-input')).toHaveValue(data().base.cta!);
  expect((await state(page, flow.projectId)).setup).toMatchObject({ ...data().base, status: 'approved' });
  await record(info, 'CS-05', ['Saved server values survive Product/Setup/Angle navigation and reload'], await state(page, flow.projectId), measurements);
});

test('CS-06 canonical ownership and injection', async ({ page, playwright, baseURL }, info) => {
  const flow = await fixture(page); await fill(page, data().base); await save(page, flow.projectId);
  const before = await state(page, flow.projectId);
  const foreign = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'x-recut-test-identity': 'foreign' } });
  try {
    expect((await foreign.get('/api/v1/projects')).status()).toBe(200);
    const get = await foreign.get(setupPath(flow.projectId));
    const put = await foreign.put(setupPath(flow.projectId), { data: { ...data().base, notes: data().security.injection } });
    expect(get.status()).toBe(404); expect(put.status()).toBe(404);
    expect(await put.text()).not.toMatch(/node_modules|SELECT|stack trace/i);
    const injected = await page.request.put(setupPath(flow.projectId), { data: { ...data().base, unknown: data().security.script } });
    expect(injected.status()).toBe(422);
    expect(await state(page, flow.projectId)).toEqual(before);
    const anonymous = await page.request.get(setupPath(flow.projectId), { headers: { 'x-recut-test-identity': 'anonymous' } });
    expect(anonymous.status()).toBe(401);
    await record(info, 'CS-06', ['Authenticated foreign owner receives404 for GET/PUT', 'Anonymous401, schema injection422 and protected state unchanged'], { foreignGet: get.status(), foreignPut: put.status(), injection: injected.status(), anonymous: anonymous.status() });
  } finally { await foreign.dispose(); }
});

test('CS-07 canonical downstream context invalidation', async ({ page }, info) => {
  const flow = await fixture(page); await fill(page, data().base); await save(page, flow.projectId);
  await approve(page, flow.projectId);
  const angles = `/api/v1/projects/${flow.projectId}/creative-angles`;
  await generateAndReadAngles(page, angles);
  await page.getByRole('radio').nth(data().fixture.angleIndex).click();
  await page.getByTestId('angle-confirm').click(); await expect(page).toHaveURL(/\/script$/);
  const prior = await readPublic<Dto['CreativeAngleState']>(page, angles);
  expect(prior.controlScriptReady).toBe(true);
  await page.getByRole('navigation', { name: 'Quy trình tạo creative' }).getByRole('button', { name: /Thiết lập creative/ }).click();
  await fill(page, data().edited); await approve(page, flow.projectId);
  await expect(page.getByTestId('angle-confirm')).toBeDisabled();
  await expect(page.getByTestId('control-script-ready')).toHaveCount(0);
  const changed = await readPublic<Dto['CreativeAngleState']>(page, angles);
  expect(changed.contextCurrent).toBe(false); expect(changed.controlScriptReady).toBe(false);
  expect(changed.setup.version).toBe(prior.setup.version + 1);
  await page.reload(); await expect(page.getByTestId('angle-confirm')).toBeDisabled();
  await record(info, 'CS-07', ['Selected prior Angle loses readiness after new Setup approval without reload', 'Stale context stays gated after reload'], { prior, changed });
});

test('CS-08 canonical notes boundaries and safe UI validation', async ({ page }, info) => {
  const flow = await fixture(page); await fill(page, data().base); await save(page, flow.projectId);
  const boundary = data().limits.character.repeat(data().limits.maxNotes);
  const accepted = await page.request.put(setupPath(flow.projectId), { data: { ...data().base, notes: boundary } });
  expect(accepted.status()).toBe(200);
  const before = await state(page, flow.projectId);
  const oversized = data().limits.character.repeat(data().limits.oversizedNotes);
  const rejected = await page.request.put(setupPath(flow.projectId), { data: { ...data().base, notes: oversized } });
  expect(rejected.status()).toBe(422);
  let writes = 0;
  page.on('request', request => { if (request.method() === 'PUT' && new URL(request.url()).pathname === setupPath(flow.projectId)) writes++; });
  await page.getByTestId('setup-notes-input').fill(oversized);
  await expect(page.getByTestId('setup-notes-error')).toBeVisible();
  await page.getByTestId('setup-notes-error').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('setup-notes-error')).toBeInViewport();
  await page.screenshot({ path: info.outputPath('notes-limit-error.png') });
  await expect(page.getByTestId('setup-notes-input')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('setup-save-draft')).toBeDisabled();
  await expect(page.getByTestId('setup-continue')).toBeDisabled();
  await expect(page.getByTestId('setup-notes-input')).toHaveValue(oversized);
  expect(writes).toBe(0);
  expect(await state(page, flow.projectId)).toEqual(before);
  await page.getByTestId('setup-notes-input').fill(boundary);
  await expect(page.getByTestId('setup-notes-error')).toHaveCount(0);
  await expect(page.getByTestId('setup-notes-input')).toHaveAttribute('aria-invalid', 'false');
  expect(await save(page, flow.projectId)).toMatchObject({ notes: boundary });
  expect(writes).toBe(1);
  await record(info, 'CS-08', ['Exact notes boundary accepted, max+1 rejected422 by real API',
    'Accessible limit-specific UI error blocks Save/Next without a write or lost edits', 'Correction clears the error and persists the exact boundary'],
  { boundaryLength: boundary.length, rejectedLength: oversized.length, writesAfterCorrection: writes });
});

test('CS-09 canonical capability assessment language and voice', async ({ page }, info) => {
  const flow = await fixture(page);
  const payload = { ...data().base, language: data().capabilities.language, voiceConfig: { voice: data().capabilities.voice } };
  const response = await page.request.put(setupPath(flow.projectId), { data: payload });
  expect(response.status()).toBe(200);
  expect((await state(page, flow.projectId)).setup).toMatchObject(payload);
  await record(info, 'CS-09', ['Capability check confirms independent language/voice storage'], { canonicalStatus: 'NOT_IMPLEMENTED', reason: 'No approved compatibility mapping' });
});

test('CS-10 canonical capability assessment platform and ratio', async ({ page }, info) => {
  const flow = await fixture(page);
  const inputs = [data().base, data().edited,
    { ...data().base, platform: data().capabilities.platform, aspectRatio: data().capabilities.aspectRatio }];
  const persisted = [];
  for (const input of inputs) {
    await fill(page, input);
    await expect(page.getByRole('button', { name: input.aspectRatio, exact: true })).toHaveAttribute('aria-pressed', 'true');
    const draft = await save(page, flow.projectId);
    expect(draft).toMatchObject({ platform: input.platform, aspectRatio: input.aspectRatio });
    await page.reload();
    await expect(page.getByRole('button', { name: input.platform, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: input.aspectRatio, exact: true })).toHaveAttribute('aria-pressed', 'true');
    persisted.push({ platform: draft.platform, aspectRatio: draft.aspectRatio });
  }
  await record(info, 'CS-10', ['Existing Aspect Ratio controls select and persist Excel-defined ratios through UI and real API',
    'Platform/ratio enums are independently supported; pair compatibility remains unavailable'],
  { canonicalStatus: 'PARTIAL', persisted, reason: 'No approved platform/ratio compatibility matrix or cross-field rejection' });
});

test('CS-11 canonical required fields blank correction and valid Save', async ({ page }, info) => {
  const flow = await fixture(page);
  await expect(page.getByTestId('setup-duration-current')).not.toHaveText('');
  const initial = await save(page, flow.projectId);
  for (const field of data().invalid.omittedFields) expect((initial as unknown as Record<string, unknown>)[field]).toBeTruthy();
  await fill(page, data().base);
  const before = await state(page, flow.projectId);
  const fields = [
    { key: 'platform', value: data().base.platform }, { key: 'objective', value: data().base.objective },
    { key: 'duration', value: data().base.durationSeconds + 's' },
  ];
  let writes = 0;
  page.on('request', request => { if (request.method() === 'PUT' && new URL(request.url()).pathname === setupPath(flow.projectId)) writes++; });
  for (const field of fields) {
    await page.getByTestId(`setup-${field.key}-clear`).click();
    await expect(page.getByTestId(`setup-${field.key}-error`)).toBeVisible();
    await expect(page.getByTestId(`setup-${field.key}-group`)).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId('setup-save-draft')).toBeDisabled();
    await expect(page.getByTestId('setup-continue')).toBeDisabled();
    expect(writes).toBe(0);
    expect(await state(page, flow.projectId)).toEqual(before);
    await page.getByRole('button', { name: field.value, exact: true }).click();
    await expect(page.getByTestId(`setup-${field.key}-error`)).toHaveCount(0);
    await expect(page.getByTestId('setup-save-draft')).toBeEnabled();
  }
  for (const field of fields) await page.getByTestId(`setup-${field.key}-clear`).click();
  for (const viewport of [{ width: 375, height: 812, dark: true }, { width: 768, height: 1024, dark: false },
    { width: 1440, height: 900, dark: false }, { width: 1920, height: 1080, dark: true }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(dark => document.documentElement.classList.toggle('dark', dark), viewport.dark);
    for (const field of fields) {
      const error = page.getByTestId(`setup-${field.key}-error`);
      await error.scrollIntoViewIfNeeded();
      await expect(error).toBeInViewport();
      const box = (await error.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(await error.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`validation-${viewport.width}-${field.key}.png`) });
    }
    await page.getByTestId('setup-save-draft').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('setup-save-draft')).toBeInViewport();
    await expect(page.getByTestId('setup-continue')).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`validation-${viewport.width}-actions.png`) });
  }
  for (const field of fields) await page.getByRole('button', { name: field.value, exact: true }).click();
  const saved = await save(page, flow.projectId);
  expect(saved).toMatchObject(data().base);
  expect(writes).toBe(1);
  await page.reload();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue(data().base.cta!);
  await expect(page.getByTestId('setup-save-draft')).toBeEnabled();
  expect(await approve(page, flow.projectId)).toMatchObject({ status: 'approved', ...data().base });
  await record(info, 'CS-11', ['Existing defaulted drafts still save', 'Blank Platform/Objective/Duration display accessible errors and block Save/Next without writing',
    'Correction clears errors, persists valid Excel values, survives reload and permits Next', 'Required error layout fits mobile/tablet/desktop light and dark views'], { saved });
});

test('CS-12 canonical five-stage workflow indicator', async ({ page }, info) => {
  await fixture(page); await assertFiveVisibleStages(page, 'Thiết lập creative');
  const nav = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await expect(nav.getByRole('button', { name: 'Sản phẩm — đã xác nhận', exact: true })).toBeEnabled();
  await nav.getByRole('button', { name: /Sản phẩm/ }).click();
  await nav.getByRole('button', { name: /Thiết lập creative/ }).click();
  await assertFiveVisibleStages(page, 'Thiết lập creative');
  await record(info, 'CS-12', ['Five-stage current/completed semantics verified across navigation'], { stages: 5, current: 'Thiết lập creative' });
});

test('CS-13 cs13-api Excel-driven k6 Save workload', async ({ page }, info) => {
  test.skip(process.env.RECUT_CS_K6_AVAILABLE !== '1', 'k6 executable unavailable');
  const evidenceDirectory = process.env.RECUT_CS13_EVIDENCE_DIR!;
  const planPath = path.join(evidenceDirectory, 'benchmark-plan.json');
  if (existsSync(planPath)) {
    const plan = JSON.parse(readFileSync(planPath, 'utf8')) as VuPlan;
    test.setTimeout(240000 + 3 * (plan.options.durationSeconds + 36) * 1000);
    const comparison = await executeVuLevels({ directory: evidenceDirectory, feature: 'CS', config: config!,
      command: process.env.RECUT_CS_K6_BIN!, dashboard: process.env.RECUT_CS_K6_DASHBOARD === '1', environment: process.env,
      prepare: async vus => {
        const projects: string[] = [];
        for (let index = 0; index < vus; index++) projects.push((await fixture(page)).projectId);
        return projects;
      },
      verify: async projects => {
        for (const projectId of projects) expect((await state(page, projectId)).setup).toMatchObject(data().base);
      } });
    expect(comparison.status).toBe('PASS');
    await record(info, 'CS-13', ['Three independent native k6 levels, real API DTO/request ID checks and final readback'],
      { comparison: 'benchmark-comparison.json' });
    return;
  }
  const run = workload('api-save');
  const projects: string[] = [];
  for (let index = 0; index < run.vus!; index++) projects.push((await fixture(page)).projectId);
  const evidence = process.env.RECUT_CS13_EVIDENCE_DIR!;
  const command = process.env.RECUT_CS_K6_BIN!;
  const summary = path.join(evidence, 'k6-summary.json');
  const dashboard = process.env.RECUT_CS_K6_DASHBOARD === '1';
  const execution = captureK6(command, ['run', '--config', path.join(evidence, 'k6-options.json'), '--summary-export', summary,
      '--out', 'json=' + path.join(evidence, 'k6-raw.jsonl'), 'scripts/performance/creative-setup-save.js'],
    { ...process.env, K6_NO_USAGE_REPORT: 'true', K6_NO_COLOR: 'true',
      ...(dashboard ? { K6_WEB_DASHBOARD: 'true', K6_WEB_DASHBOARD_HOST: '127.0.0.1', K6_WEB_DASHBOARD_PORT: '-1',
        K6_WEB_DASHBOARD_OPEN: 'false', K6_WEB_DASHBOARD_PERIOD: '500ms',
        K6_WEB_DASHBOARD_EXPORT: path.join(evidence, 'k6-dashboard.html') } : {}),
      RECUT_PERF_CONFIG: process.env.RECUT_CS13_CONFIG!, RECUT_PERF_SCENARIO: run.scenarioId,
      RECUT_PERF_TOKEN: process.env.RECUT_FEATURE_PERF_TOKEN!, RECUT_PERF_RUN_ID: process.env.RECUT_FEATURE_RUN_ID!,
      RECUT_PERF_PROJECTS: JSON.stringify(projects) }, evidence);
  const { exit } = execution;
  writeFileSync(path.join(evidence, 'k6-execution.json'), JSON.stringify({ ...execution, scenarioId: run.scenarioId, projects,
    dashboard: dashboard ? { export: 'k6-dashboard.html', httpPort: -1 } : null }), { flag: 'wx' });
  expect(exit).toBe(0);
  const output = JSON.parse(readFileSync(summary, 'utf8'));
  expect(output.metrics.save_requests.count).toBeGreaterThan(0);
  expect(output.metrics.save_error_rate.value).toBe(0);
  for (const projectId of projects) expect((await state(page, projectId)).setup).toMatchObject(data().base);
  await record(info, 'CS-13', ['Existing k6 script executes bounded Excel workload on owned real API', 'HTTP200 DTO checks, request IDs and final persistence verified'], { summary, projects });
});

for (const mode of ['offline', 'timeout'] as const) {
  test(`CS-14 ${mode} preserves edits and retries real Save`, async ({ page, context }, info) => {
    const flow = await fixture(page); await fill(page, data().base); await save(page, flow.projectId);
    const run = workload(mode === 'offline' ? 'offline-recovery' : 'timeout-recovery');
    const measurements: Measurement[] = [], attempts: object[] = [];
    for (let index = 0; index < run.samples!; index++) {
      const desired = index % 2 === 0 ? data().edited : data().base;
      await page.getByTestId('setup-cta-input').fill(desired.cta!);
      await page.getByTestId('setup-notes-input').fill(desired.notes!);
      const pathName = setupPath(flow.projectId);
      const before = await state(page, flow.projectId);
      await page.evaluate(() => { (window as unknown as { __priorFaultToasts: Set<Element> }).__priorFaultToasts = new Set(Array.from(document.querySelectorAll('[data-sonner-toast]'))); });
      let release: (() => void) | undefined;
      let holdTimer: ReturnType<typeof setTimeout> | undefined;
      await page.route('**' + pathName, async route => {
        if (route.request().method() !== 'PUT') { await route.continue(); return; }
        if (mode === 'offline') {
          await context.setOffline(true);
          await route.abort('internetdisconnected').catch(() => undefined);
          return;
        }
        await new Promise<void>(resolve => { release = resolve; holdTimer = setTimeout(resolve, data().network.timeoutHoldMs); });
        await route.abort('timedout').catch(() => undefined);
      });
      const faultStarted = performance.now();
      try {
        await page.getByTestId('setup-save-draft').click();
        await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-sonner-toast]')).some(node =>
          !(window as unknown as { __priorFaultToasts: Set<Element> }).__priorFaultToasts.has(node)
          && node.textContent?.includes('Chưa thể lưu thiết lập')), undefined, { timeout: data().network.timeoutWaitMs });
        await expect(page.getByText('Chưa thể lưu thiết lập', { exact: true }).first()).toBeVisible();
        await expect(page.getByTestId('setup-cta-input')).toHaveValue(desired.cta!);
        await expect(page.getByTestId('setup-notes-input')).toHaveValue(desired.notes!);
        if (mode === 'timeout') await expect(page.getByText(/Yêu cầu mất quá nhiều thời gian/).first()).toBeVisible();
      } finally {
        await context.setOffline(false);
        clearTimeout(holdTimer);
        release?.();
        await page.unrouteAll({ behavior: 'wait' });
      }
      expect(await state(page, flow.projectId)).toEqual(before);
      const recoveryStart = performance.now();
      const saved = await save(page, flow.projectId);
      expect(saved).toMatchObject({ cta: desired.cta, notes: desired.notes });
      attempts.push({ faultObservationMs: recoveryStart - faultStarted, saved });
      measurements.push({ scenarioId: run.scenarioId, caseId: run.caseId, operation: run.operation, durationMs: performance.now() - recoveryStart,
        clock: 'Node monotonic clock, retry action through real response and readback' });
    }
    await record(info, 'CS-14', ['Injected transport failure displays friendly error and preserves form/server state', 'Retry reaches real API and persists retained values'],
      { mode, expectedFaults: attempts.length, attempts }, measurements);
  });
}

test('CS-14 queued-offline capability retains edits and resumes', async ({ page, context }, info) => {
  const flow = await fixture(page); await fill(page, data().base); await save(page, flow.projectId);
  await page.getByTestId('setup-cta-input').fill(data().edited.cta!);
  const before = await state(page, flow.projectId);
  let requests = 0;
  page.on('request', request => { if (request.method() === 'PUT' && new URL(request.url()).pathname === setupPath(flow.projectId)) requests++; });
  await context.setOffline(true);
  try {
    await page.getByTestId('setup-save-draft').click();
    await expect(page.getByTestId('setup-save-draft')).toBeDisabled();
    await expect(page.getByTestId('setup-cta-input')).toHaveValue(data().edited.cta!);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    expect(requests).toBe(0);
    expect(await state(page, flow.projectId)).toEqual(before);
    await expect(page.getByText('Chưa thể lưu thiết lập', { exact: true })).toHaveCount(0);
  } finally { await context.setOffline(false); }
  await expect.poll(async () => (await state(page, flow.projectId)).setup?.cta).toBe(data().edited.cta);
  expect(requests).toBe(1);
  await record(info, 'CS-14', ['Pre-click offline capability check shows paused mutation and retained edits', 'Reconnection resumes the owned real Save'],
    { canonicalUnsupported: 'Pre-click offline does not show the requested error/Retry UI', resumed: await state(page, flow.projectId) });
});

test('CS-15 canonical two-tab coherent Save concurrency', async ({ page, context }, info) => {
  const flow = await fixture(page); await fill(page, data().base); const first = await save(page, flow.projectId);
  const other = await context.newPage(); await other.goto(flow.setupUrl);
  await expect(other.getByTestId('setup-cta-input')).toHaveValue(data().base.cta!);
  const run = workload('concurrent-save'), measurements: Measurement[] = [];
  for (let index = 0; index < (run.samples ?? 1); index++) {
    for (const [tab, input] of [[page, data().tabA], [other, data().tabB]] as const) {
      await tab.getByTestId('setup-cta-input').fill(input.cta); await tab.getByTestId('setup-notes-input').fill(input.notes);
    }
    const started = performance.now();
    const [a, b] = await Promise.all([save(page, flow.projectId, false), save(other, flow.projectId, false)]);
    expect(a).toMatchObject({ id: first.id, version: first.version, ...data().tabA });
    expect(b).toMatchObject({ id: first.id, version: first.version, ...data().tabB });
    const final = await state(page, flow.projectId);
    expect([a, b]).toContainEqual(final.setup);
    expect(final.versions?.filter(version => version.version === first.version)).toHaveLength(1);
    measurements.push({ scenarioId: run.scenarioId, caseId: run.caseId, operation: run.operation,
      durationMs: performance.now() - started, clock: 'Node monotonic clock, concurrent pair through responses/readbacks' });
  }
  await record(info, 'CS-15', ['Concurrent200 responses keep one coherent draft/version', 'Final persisted object matches one complete writer payload'], { limitation: 'No stale-write conflict detection is implemented' }, measurements);
});
