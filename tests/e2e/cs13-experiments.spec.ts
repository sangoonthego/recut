import { expect, test, type CDPSession } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { installSaveFeedback } from './cs13-feedback';
import { submitProductAndVerifyProfile, readPublic, type Dto } from './product-flow';
import { installPageProfile, startTrace, stopTrace, analyzeTrace,
  type PageProfile, type SaveWindow, type TraceCapture } from './cs13-profile';
import { bridgeSaveToast, experimentConditions, installSaveProbe, installToastBridge,
  parseRun, validateWorkload, verifyToastBridgeAssets, distribution, sampleResponsiveness, tracePerSave, type ProbeApi } from './cs13-experiments';

test('CS13 Stage4.2 controlled diagnostic Save workload', async ({ page, browser }) => {
  const configPath = process.env.RECUT_CS13_CONFIG!;
  const config = validateWorkload(JSON.parse(readFileSync(configPath, 'utf8')));
  const run = parseRun(JSON.parse(readFileSync(process.env.RECUT_CS13_EXPERIMENT!, 'utf8')));
  const condition = experimentConditions[run.condition];
  const evidence = process.env.RECUT_CS13_EVIDENCE_DIR!;
  const write = (name: string, value: unknown) => writeFileSync(path.join(evidence, name), JSON.stringify(value, null, 2), { flag: 'wx' });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.name));
  const bridgedAssetResponses: string[] = [];
  if (condition.experiment === 'B') {
    await page.addInitScript(installToastBridge, { suppress: condition.toast === 'suppress-save-only' });
    await page.route('**/assets/*.js', async route => {
      const response = await route.fetch();
      const body = await response.text();
      if (!body.includes('Đã lưu thiết lập creative (Phiên bản')) { await route.fulfill({ response }); return; }
      const patched = bridgeSaveToast(body);
      bridgedAssetResponses.push(route.request().url());
      await route.fulfill({ response, body: patched });
    });
  }
  const { projectId } = await submitProductAndVerifyProfile(page);
  const api = '/api/v1/projects/' + projectId + '/creative-setup';
  await page.evaluate(installSaveFeedback);
  await page.evaluate(installSaveProbe);
  if (condition.observers) await page.evaluate(installPageProfile);
  const timeOrigin = await page.evaluate(() => performance.timeOrigin);
  const samples: Record<string, unknown>[] = [];
  const windows: SaveWindow[] = [];
  let traceSession: CDPSession | null = null;
  let trace: TraceCapture = { events: [], unavailable: 'Not enabled in this condition' };
  let profile: PageProfile | null = null;
  const metricsSession = await page.context().newCDPSession(page);
  const runtimeMetadata = await metricsSession.send('Browser.getVersion');
  await metricsSession.send('Performance.enable');
  const beforeMetrics = await metricsSession.send('Performance.getMetrics');
  await page.waitForTimeout(250);
  try {
    for (let index = 0; index < config.inputs.length; index++) {
      if (condition.trace && index === config.warmups) {
        traceSession = await startTrace(page);
        expect(traceSession, 'Bounded CDP trace available').not.toBeNull();
      }
      const cta = config.inputs[index];
      await page.getByTestId('setup-cta-input').fill(cta);
      const button = page.getByTestId('setup-save-draft');
      await expect(button).toBeEnabled();
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
      const id = `CS13-save-${String(index + 1).padStart(2, '0')}`;
      const saved = page.waitForResponse(response => response.request().method() === 'PUT'
        && new URL(response.url()).pathname === api && response.request().postDataJSON()?.cta === cta);
      await page.evaluate(({ id, input, endpoint }) =>
        (window as unknown as { __cs13Probe: ProbeApi }).__cs13Probe.prepare(id, input, endpoint),
      { id, input: condition.input, endpoint: condition.endpoint });
      if (condition.input === 'trusted') await button.click();
      const response = await saved;
      await response.finished();
      expect(response.status()).toBe(config.expectedStatus);
      const receipt = await response.json() as Dto['CreativeSetup'];
      expect(receipt).toMatchObject({ projectId, cta, status: 'draft' });
      const timing = response.request().timing();
      const apiStart = timing.startTime - timeOrigin + timing.requestStart;
      const apiEnd = timing.startTime - timeOrigin + timing.responseEnd;
      let probe;
      if (condition.endpoint === 'visible-toast') probe = await page.evaluate(() =>
        (window as unknown as { __cs13Probe: ProbeApi }).__cs13Probe.wait());
      const restored = (await readPublic<Dto['CreativeSetupState']>(page, api)).setup;
      expect(restored).toMatchObject({ id: receipt.id, version: receipt.version, cta, status: 'draft' });
      const persistedAt = await page.evaluate(() => performance.now());
      if (condition.endpoint === 'api-plus-window') {
        const end = apiEnd + run.postApiWindowMs;
        await page.evaluate(async end => {
          await new Promise(resolve => setTimeout(resolve, Math.max(0, end - performance.now())));
        }, end);
        probe = await page.evaluate(end => (window as unknown as { __cs13Probe: ProbeApi }).__cs13Probe.closeWindow(end), end);
      }
      if (!probe || probe.end === null) throw Error('Missing operation endpoint');
      expect(probe.trusted).toBe(condition.input === 'trusted');
      const saveWindow: SaveWindow = { id, scenario: config.scenario, phase: index < config.warmups ? 'warmup' : 'measured',
        start: probe.start, end: probe.end, apiStart, apiEnd, result: 'PASS' };
      windows.push(saveWindow);
      let toastCalls: unknown = null;
      if (condition.experiment === 'B') {
        toastCalls = await page.evaluate(() => (window as unknown as { __cs13ToastCalls: { suppressed: boolean }[] }).__cs13ToastCalls);
        expect(toastCalls).toHaveLength(index + 1);
        if (run.condition === 'B0') await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Đã lưu thiết lập creative' }).first()).toBeVisible();
        else expect(probe.afterSaveToastNodes).toBe(0);
      }
      samples.push({ ...saveWindow, index, uiMs: condition.endpoint === 'visible-toast' ? probe.end - probe.start : null,
        apiMs: timing.responseEnd - timing.requestStart, apiCompletionMs: apiEnd - probe.start,
        persistenceConfirmedAt: persistedAt, probe, toastCalls, httpStatus: response.status(), persisted: true,
        setupId: receipt.id, version: receipt.version });
    }
    await page.waitForTimeout(250);
    if (traceSession) { trace = await stopTrace(traceSession); traceSession = null; }
    if (condition.observers) profile = await page.evaluate(() =>
      (window as unknown as { cs13FinishProfile: () => PageProfile }).cs13FinishProfile());
    expect(errors).toEqual([]);
    if (condition.experiment === 'B') expect(verifyToastBridgeAssets(bridgedAssetResponses).uniqueAssets).toBe(1);
    await page.screenshot({ path: path.join(evidence, 'final-save.png') });
    await page.reload();
    await expect(page.getByTestId('setup-cta-input')).toHaveValue(config.inputs.at(-1)!);
  } finally {
    if (traceSession) trace = await stopTrace(traceSession);
    if (condition.observers && !profile && !page.isClosed()) profile = await page.evaluate(() =>
      (window as unknown as { cs13FinishProfile: () => PageProfile }).cs13FinishProfile());
    const afterMetrics = await metricsSession.send('Performance.getMetrics');
    await metricsSession.detach();
    const perSaveTrace = tracePerSave(trace, windows);
    const measured = samples.filter(sample => sample.phase === 'measured');
    const decorated = samples.map((sample, index) => {
      const save = windows[index];
      const probe = sample.probe as { inputStamp: number | null; trusted: boolean | null; capturedAt: number | null };
      const input = profile?.events.find(event => event.name === 'click' && probe.inputStamp !== null && Math.abs(event.start - probe.inputStamp) < 1);
      return { ...sample, ...sampleResponsiveness(profile, save), trace: perSaveTrace.find(item => item.id === save.id) ?? null,
        inputTiming: input ? { source: 'EventTiming', start: input.start, processingStart: input.processingStart,
          inputDelayMs: input.processingStart - input.start, processingMs: input.processingEnd - input.processingStart,
          presentationEstimateMs: Math.max(0, input.end - input.processingEnd), interactionId: input.interactionId }
          : null };
    });
    write('raw-page-profile.json', { profile, windows });
    write('chrome-trace.json', { traceEvents: trace.events, unavailable: trace.unavailable });
    const summary = { run, condition, cs13Status: 'PENDING', browser: browser.version(), runtimeMetadata,
      node: process.version, head: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      configSha256: createHash('sha256').update(readFileSync(configPath)).digest('hex'),
      completed: measured.length, failuresOrUnattempted: config.samples - measured.length, errors,
      ui: distribution(measured.flatMap(sample => typeof sample.uiMs === 'number' ? [sample.uiMs] : [])),
      api: distribution(measured.map(sample => Number(sample.apiMs))),
      apiCompletion: distribution(measured.map(sample => Number(sample.apiCompletionMs))),
      traceAlignment: condition.trace ? analyzeTrace(trace, windows) : null,
      resourceSnapshots: { before: beforeMetrics.metrics, after: afterMetrics.metrics,
        scope: 'Whole fixture-complete workload and final reload; cumulative CPU/heap snapshots, no peak-memory claim' },
      timeOrigin, bridgedAssets: new Set(bridgedAssetResponses).size,
      bridgedAssetResponseCount: bridgedAssetResponses.length, samples: decorated,
      limitations: ['Single host, two runs per condition, nearest-rank exploratory percentiles',
        'B uses fixed API-responseEnd+500ms windows without visible-toast polling; UI latencies are not comparable to A/D',
        'D T0 is trusted click capture before React handler; A/B T0 precedes DOM click dispatch',
        'Trace group unions are per Save and nonadditive across groups; frame timestamps differ from callback execution times'] };
    write('experiment-run.json', summary);
  }
});
