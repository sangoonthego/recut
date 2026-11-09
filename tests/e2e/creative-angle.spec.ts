import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { assertFiveVisibleStages, readPublic, submitProductAndVerifyProfile, type Dto } from './product-flow';

async function enterCreativeAngle(page: Page) {
  const product = await submitProductAndVerifyProfile(page);
  await page.getByTestId('setup-cta-input').fill('Tìm hiểu sản phẩm đã cung cấp');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/angles$/);
  await expect(page.getByRole('heading', { name: 'Chọn góc nội dung', exact: true })).toBeVisible();
  await assertFiveVisibleStages(page, 'Creative Angle');
  const statePath = `/api/v1/projects/${product.projectId}/creative-angles`;
  const context = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(context.profile).toEqual(product.profile);
  expect(context.setup.status).toBe('approved');
  expect(context.setup.cta).toBe('Tìm hiểu sản phẩm đã cung cấp');
  expect(context.setup.platform).toBe('TikTok');
  expect(context.setup.aspectRatio).toBe('9:16');
  // contextCurrent describes a generated batch, not just approved prerequisites.
  expect(context.job).toBeUndefined();
  expect(context.candidates).toEqual([]);
  expect(context.contextCurrent).toBe(false);
  expect(context.controlScriptReady).toBe(false);
  return { ...product, statePath, context };
}

test('Creative Angle UI: five-step flow must persist ONE explicit choice and recover readiness after reload', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const { statePath } = await enterCreativeAngle(page);
  const stepper = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await expect(stepper.getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
  await expect(stepper.getByRole('button', { name: /Biến thể/ })).toBeDisabled();
  // Approved four-card presentation does not replace three-candidate backend semantics.
  for (const title of ['Proof-first Demo', 'Benefit-first Hook', 'Problem → Solution', 'Review-led UGC']) {
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  let confirmations = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && /\/creative-angles\/[^/]+\/confirm$/.test(new URL(request.url()).pathname)) confirmations++;
  });
  await page.getByRole('heading', { name: 'Benefit-first Hook', exact: true }).click();
  expect(confirmations).toBe(0);
  expect((await readPublic<Dto['CreativeAngleState']>(page, statePath)).controlScriptReady).toBe(false);
  const viewportEvidence = [];
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => document.documentElement.classList.toggle('dark', value === 'dark'), theme);
    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(viewport);
      await page.getByRole('main').evaluate(element => { element.scrollTop = 0; });
      await page.screenshot({ path: testInfo.outputPath(`creative-angle-${theme}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
      const documentWidth = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: innerWidth }));
      const mainWidth = await page.getByRole('main').evaluate(element => ({ scroll: element.scrollWidth, client: element.clientWidth }));
      viewportEvidence.push({ theme, ...viewport, documentWidth, mainWidth });
      // Accumulate QA failures without hiding them or preventing backend diagnostics below.
      expect.soft(documentWidth.scroll, `${theme} ${viewport.width}px document overflow`).toBeLessThanOrEqual(documentWidth.client);
      expect.soft(mainWidth.scroll, `${theme} ${viewport.width}px main overflow`).toBeLessThanOrEqual(mainWidth.client);
    }
  }
  await testInfo.attach('angle-viewport-evidence', { body: JSON.stringify(viewportEvidence, null, 2), contentType: 'application/json' });
  await page.getByRole('button', { name: 'Tiếp tục đến Kịch bản', exact: true }).click();
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  await page.reload();
  const persisted = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  await testInfo.attach('angle-ui-backend-evidence', { body: JSON.stringify({ confirmations, state: persisted }, null, 2), contentType: 'application/json' });
  expect(errors).toEqual([]);
  // Do not substitute local selected-card styling for authoritative persistence.
  expect(persisted.candidates.filter(angle => angle.status === 'selected'), 'UI continuation must persist exactly ONE selected backend Angle').toHaveLength(1);
  expect(confirmations, 'Explicit UI continuation must call the existing confirmation API once').toBe(1);
  expect(persisted.candidates.find(angle => angle.status === 'selected')?.confirmedAt).toBeTruthy();
  expect(persisted.controlScriptReady).toBe(true);
});

test('Creative Angle public API regression (not UI integration): generation, regeneration, ONE confirmation and hard-reload persistence', async ({ page }) => {
  const { projectId, statePath, context } = await enterCreativeAngle(page);
  const generate = async () => {
    const response = await page.request.post(`/api/v1/projects/${projectId}/creative-angles/generate`, { data: {}, headers: { 'Idempotency-Key': `e2e-angle-${randomUUID()}` } });
    expect(response.status()).toBe(202);
    const accepted = await response.json() as Dto['JobAccepted'];
    expect(accepted.simulated).toBe(true);
    await expect.poll(async () => {
      const state = await readPublic<Dto['CreativeAngleState']>(page, statePath);
      return state.job?.id === accepted.jobId ? state.job.state : 'WAITING_FOR_ACCEPTED_JOB';
    }).toBe('SUCCEEDED');
    const state = await readPublic<Dto['CreativeAngleState']>(page, statePath);
    expect(state.candidates).toHaveLength(3);
    expect(state.contextCurrent).toBe(true);
    expect(new Set(state.candidates.map(angle => angle.candidate.title)).size).toBe(3);
    expect(state.candidates.every(angle => angle.profileId === context.profile.id && angle.setupId === context.setup.id)).toBe(true);
    expect(state.candidates.every(angle => angle.status === 'candidate' && !angle.confirmedAt && angle.provenance.simulated)).toBe(true);
    expect(state.controlScriptReady).toBe(false);
    return state;
  };
  const first = await generate();
  await page.reload();
  expect((await readPublic<Dto['CreativeAngleState']>(page, statePath)).candidates).toEqual(first.candidates);
  const second = await generate();
  expect(second.candidates[0].generationId).not.toBe(first.candidates[0].generationId);
  expect(second.candidates[0].batch).toBe(first.candidates[0].batch + 1);
  expect(second.candidates.map(angle => angle.id).some(id => first.candidates.some(angle => angle.id === id))).toBe(false);
  await page.reload();
  expect((await readPublic<Dto['CreativeAngleState']>(page, statePath)).candidates).toEqual(second.candidates);
  const confirmation = await page.request.post(`/api/v1/creative-angles/${second.candidates[1].id}/confirm`);
  expect(confirmation.status()).toBe(200);
  const confirmed = await confirmation.json() as Dto['CreativeAngle'];
  expect(confirmed.id).toBe(second.candidates[1].id);
  expect(confirmed.status).toBe('selected');
  expect(confirmed.confirmedAt).toBeTruthy();
  await page.reload();
  const persisted = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(persisted.candidates.filter(angle => angle.status === 'selected')).toEqual([confirmed]);
  expect(persisted.controlScriptReady).toBe(true);
  expect(persisted.contextCurrent).toBe(true);
});
