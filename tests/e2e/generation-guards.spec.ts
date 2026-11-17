import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { enterApprovedAngle, generateAndReadAngles, readPublic, submitProductAndVerifyProfile, type Dto } from './product-flow';

async function approveNextSetup(page: Page) {
  const flow = await enterApprovedAngle(page);
  await generateAndReadAngles(page, flow.statePath);
  await page.getByRole('radio').nth(2).click();
  await page.getByTestId('angle-confirm').click();
  await expect(page).toHaveURL(/\/script$/);
  const original = await readPublic<Dto['CreativeAngleState']>(page, flow.statePath);
  expect(original).toMatchObject({ contextCurrent: true, controlScriptReady: true });
  expect(original.candidates.filter(angle => angle.status === 'selected')).toEqual([original.candidates[2]]);
  await page.getByRole('navigation', { name: 'Quy trình tạo creative' })
    .getByRole('button', { name: /Thiết lập creative/ }).click();
  await page.getByTestId('setup-cta-input').fill('Bối cảnh mới');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  await expect(page.getByTestId('angle-heading')).toBeVisible();
  return { ...flow, original, priorChoice: original.candidates[2] };
}

test('CS-07 E2E-04 revised Setup invalidates Angle readiness on entry, re-entry and reload', async ({ page }, info) => {
  const { projectId, statePath, context } = await approveNextSetup(page);
  const action = page.getByTestId('angle-confirm');
  const beforeReload = { enabled: await action.isEnabled(), label: await action.innerText(),
    scriptReady: await page.getByTestId('control-script-ready').count() };
  const stale = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(stale).toMatchObject({ projectId, contextCurrent: false, controlScriptReady: false,
    setup: { version: context.setup.version + 1, cta: 'Bối cảnh mới' } });
  expect(stale.setup.id).not.toBe(context.setup.id);
  const old = await readPublic<Dto['CreativeSetup']>(page, '/api/v1/creative-setups/' + context.setup.id);
  expect(old).toMatchObject({ id: context.setup.id, status: 'superseded', cta: context.setup.cta });
  await page.reload();
  await expect(action).toBeDisabled();
  await expect(page.getByRole('alert').filter({ hasText: /Bối cảnh đã thay đổi/ })).toBeVisible();
  await expect(page.getByTestId('angle-context')).toContainText(`Thiết lập v${stale.setup.version}`);
  const stepper = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await expect(stepper.getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
  await stepper.getByRole('button', { name: /Thiết lập creative/ }).click();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('Bối cảnh mới');
  await stepper.getByRole('button', { name: /Creative Angle/ }).click();
  await expect(action).toBeDisabled();
  await expect(page.getByTestId('control-script-ready')).toHaveCount(0);
  const screenshot = info.outputPath('stale-angle.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  await info.attach('stale-angle', { path: screenshot, contentType: 'image/png' });
  await info.attach('stale-angle-readback', { body: JSON.stringify({
    beforeReload, setupId: stale.setup.id, setupVersion: stale.setup.version,
    contextCurrent: stale.contextCurrent, controlScriptReady: stale.controlScriptReady,
  }), contentType: 'application/json' });
  expect(beforeReload.enabled, 'Setup approval must invalidate the Angle UI without requiring a reload').toBe(false);
  expect(beforeReload.scriptReady).toBe(0);
});

test('CA-13 E2E-04 stale Angle cannot be confirmed and fresh lineage retains the historical selection', async ({ page }, info) => {
  const { projectId, statePath, original, priorChoice } = await approveNextSetup(page);
  const action = page.getByTestId('angle-confirm');
  const oldCard = page.getByTestId('angle-card').filter({ has: page.getByRole('radio', { name: priorChoice.candidate.title, exact: true }) });
  const radio = oldCard.getByRole('radio');
  expect(await radio.getAttribute('aria-checked'), 'Historical selection must not be rendered as the current choice').toBe('false');
  await expect(radio).toBeDisabled();
  await expect(oldCard.getByText('Lựa chọn đã lưu · chỉ để tham khảo')).toBeVisible();
  await expect(action).toBeDisabled();
  const stale = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(stale.candidates).toEqual(original.candidates);
  expect(stale.setup.id).not.toBe(priorChoice.setupId);
  const denied = await page.request.post(`/api/v1/creative-angles/${priorChoice.id}/confirm`);
  expect(denied.status()).toBe(409);
  expect(await denied.json()).toMatchObject({ code: 'ANGLE_CONTEXT_STALE' });
  expect(await readPublic<Dto['CreativeAngleState']>(page, statePath)).toEqual(stale);

  const cards = page.getByTestId('angle-card');
  await page.getByTestId('angle-generate').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Tạo lại 3 hướng', exact: true }).click();
  await expect(cards.first()).not.toHaveAttribute('data-angle-id', original.candidates[0].id);
  await expect(cards).toHaveCount(3);
  await expect(page.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
  await expect(action).toBeDisabled();
  const fresh = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(fresh).toMatchObject({ projectId, contextCurrent: true, controlScriptReady: false, setup: stale.setup });
  expect(fresh.job).toMatchObject({ state: 'SUCCEEDED' });
  expect(fresh.job!.id).not.toBe(original.job!.id);
  expect(fresh.candidates).toHaveLength(3);
  for (const candidate of fresh.candidates) expect(candidate).toMatchObject({ setupId: stale.setup.id,
    profileId: original.profile.id, generationId: fresh.job!.id, batch: priorChoice.batch + 1, status: 'candidate' });
  expect(fresh.history).toContainEqual(priorChoice);
  await page.getByText('Lịch sử hướng đã xác nhận (1)').click();
  await expect(page.getByText(`Bộ ${priorChoice.batch} · ${priorChoice.candidate.title}`, { exact: false })).toBeVisible();
  await page.getByRole('radio').first().click();
  await expect(page.locator('[role="radio"][aria-checked="true"]')).toHaveCount(1);
  await expect(action).toBeEnabled();
  const screenshot = info.outputPath('fresh-angle-with-history.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  await info.attach('fresh-angle-with-history', { path: screenshot, contentType: 'image/png' });
  await action.click();
  await expect(page).toHaveURL(/\/script$/);
  const confirmed = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(confirmed.controlScriptReady).toBe(true);
  expect(confirmed.candidates.filter(candidate => candidate.status === 'selected')).toEqual([
    expect.objectContaining({ id: fresh.candidates[0].id, setupId: stale.setup.id, generationId: fresh.job!.id }),
  ]);
  expect(confirmed.history).toContainEqual(priorChoice);
  await info.attach('angle-lineage-readback', { body: JSON.stringify({
    staleConfirmationStatus: denied.status(), original: priorChoice, approvedSetup: stale.setup, fresh: confirmed.candidates,
  }), contentType: 'application/json' });
});

test('PI-04 CS-06 CA-14 E2E-06 foreign browser identity cannot read or alter the owner workflow', async ({ page, browser }, info) => {
  const { projectId, product, statePath } = await enterApprovedAngle(page);
  const before = await generateAndReadAngles(page, statePath);
  const projectPath = '/api/v1/projects/' + projectId;
  const confirmPath = '/api/v1/creative-angles/' + before.candidates[0].id + '/confirm';
  const context = await browser.newContext({ baseURL: info.project.use.baseURL,
    extraHTTPHeaders: { 'x-recut-test-identity': 'other' } });
  try {
    const otherPage = await context.newPage();
    const denied = otherPage.waitForResponse(response => new URL(response.url()).pathname === projectPath + '/product-profile');
    await otherPage.goto(`/app/projects/${projectId}/product?review=legacy`);
    expect((await denied).status()).toBe(404);
    await expect(otherPage.getByText(product.name, { exact: true })).toHaveCount(0);
    for (const endpoint of [projectPath + '/product', projectPath + '/creative-setup', statePath]) {
      expect((await context.request.get(endpoint)).status(), endpoint).toBe(404);
    }
    expect((await context.request.patch('/api/v1/products/' + product.id, { data: { name: 'Foreign edit' } })).status()).toBe(404);
    expect((await context.request.post(confirmPath)).status()).toBe(404);
    expect((await page.request.get(statePath, { headers: { 'x-recut-test-identity': 'anonymous' } })).status()).toBe(401);
  } finally {
    await context.close();
  }
  expect(await readPublic<Dto['Product']>(page, projectPath + '/product')).toEqual(product);
  expect(await readPublic<Dto['CreativeAngleState']>(page, statePath)).toEqual(before);
});

test('CA-03 E2E-07 a retryable fake provider failure recovers the same persisted Job in Chrome', async ({ page }, info) => {
  const { statePath } = await enterApprovedAngle(page, '[E2E retry] ' + randomUUID());
  await page.getByTestId('angle-generate').click();
  const retry = page.getByRole('button', { name: 'Thử lại cùng công việc' });
  await expect(retry).toBeVisible();
  const failed = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(failed.job).toMatchObject({ state: 'FAILED_RETRYABLE', attempt: 1, error: { retryable: true } });
  expect(failed.candidates).toEqual([]);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Simulated Creative Angle provider interruption.', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(retry).toBeVisible();
  const retryPath = `/api/v1/jobs/${failed.job!.id}/retry`;
  const receipt = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === retryPath);
  await retry.click();
  expect((await receipt).status()).toBe(200);
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  await page.reload();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  const restored = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(restored.job).toMatchObject({ id: failed.job!.id, state: 'SUCCEEDED', attempt: 2 });
  expect(restored.candidates).toHaveLength(3);
  expect(restored.candidates.map(candidate => candidate.generationId)).toEqual(Array(3).fill(failed.job!.id));
  await info.attach('persisted-retry', { body: JSON.stringify({ before: failed.job, after: restored.job,
    candidateIds: restored.candidates.map(candidate => candidate.id) }), contentType: 'application/json' });
});

test('CS-15 two tabs save the same draft with one coherent persisted version', async ({ page, context }) => {
  const { projectId, setupUrl } = await submitProductAndVerifyProfile(page);
  const path = `/api/v1/projects/${projectId}/creative-setup`;
  const save = async (tab: typeof page) => {
    const response = tab.waitForResponse(value => value.request().method() === 'PUT' && new URL(value.url()).pathname === path);
    await tab.getByTestId('setup-save-draft').click();
    const saved = await response;
    expect(saved.status()).toBe(200);
    return await saved.json() as Dto['CreativeSetup'];
  };
  await page.getByTestId('setup-cta-input').fill('Starting CTA');
  const initial = await save(page);
  const other = await context.newPage();
  await other.goto(setupUrl);
  await expect(other.getByTestId('setup-cta-input')).toHaveValue('Starting CTA');
  for (const [tab, label] of [[page, 'A'], [other, 'B']] as const) {
    await tab.getByTestId('setup-cta-input').fill('CTA ' + label);
    await tab.getByTestId('setup-notes-input').fill('Notes ' + label);
  }
  expect(await save(page)).toMatchObject({ id: initial.id, version: initial.version, cta: 'CTA A', notes: 'Notes A' });
  const last = await save(other);
  expect(last).toMatchObject({ id: initial.id, version: initial.version, cta: 'CTA B', notes: 'Notes B' });
  await page.reload();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('CTA B');
  const final = await readPublic<Dto['CreativeSetupState']>(page, path);
  expect(final.setup).toEqual(last);
  expect(final.versions?.filter(version => version.version === initial.version)).toHaveLength(1);
});
