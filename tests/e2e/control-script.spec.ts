import { expect, test } from '@playwright/test';
import type { components } from '../../contracts/generated/public';

type Dto = components['schemas'];

test('CS-FE-E2E-001 real UI persists Job, draft edit and approved Control across reloads', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-name').fill('E2E Barrier Cream');
  await page.getByTestId('product-brand').fill('E2E Beauty');
  await page.getByTestId('product-description').fill('Thông tin thử nghiệm cho kem dưỡng ẩm, không có hiệu quả được kiểm chứng.');
  await page.getByTestId('product-submit').click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/creative-settings$/);
  const projectId = new URL(page.url()).pathname.split('/')[3];
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await page.getByTestId('setup-cta-input').fill('Tìm hiểu sản phẩm');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/angles$`));
  await expect(page.getByTestId('angle-heading')).toBeVisible();
  await page.getByTestId('angle-generate').click();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  await page.getByRole('radio').nth(1).click();
  await page.getByTestId('angle-confirm').click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/script$`));
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  await expect(page.getByTestId('script-generate')).toBeEnabled();
  await page.getByTestId('script-generate').click();
  await expect(page).toHaveURL(/scriptJob=[0-9a-f-]+/);
  await expect(page.getByTestId('script-title')).toBeVisible();

  const statePath = `/api/v1/projects/${projectId}/control-script`;
  const stateResponse = await page.request.get(statePath);
  expect(stateResponse.status()).toBe(200);
  const initial = await stateResponse.json() as Dto['ControlScriptState'];
  expect(initial.script?.status).toBe('draft');
  expect(initial.approvedScript).toBeUndefined();
  expect(initial.controlledVariantsReady).toBe(false);
  expect(initial.job?.state).toBe('SUCCEEDED');
  expect(initial.job?.result).toEqual({ kind: 'CONTROL_SCRIPT', id: initial.script?.id, version: initial.script?.version });
  expect(initial.script?.provenance.simulated).toBe(true);
  await page.getByRole('button', { name: 'Xem phiên bản Script' }).click();
  await expect(page.getByTestId('script-version-inspection')).toContainText(initial.script!.content.title);
  await page.getByTestId('script-version-inspection').getByRole('button', { name: 'Đóng', exact: true }).click();
  const jobResponse = await page.request.get(`/api/v1/jobs/${initial.job!.id}`);
  expect(jobResponse.status()).toBe(200);
  expect((await jobResponse.json() as Dto['Job']).id).toBe(initial.job!.id);

  await page.reload();
  await expect(page.getByTestId('script-title')).toHaveValue(initial.script!.content.title);
  expect((await (await page.request.get(statePath)).json() as Dto['ControlScriptState']).job?.id).toBe(initial.job?.id);

  const nextTitle = 'E2E Control đã biên tập';
  await page.getByRole('button', { name: 'Chia cảnh 1' }).click();
  await expect(page.getByTestId('script-scene')).toHaveCount(initial.script!.content.scenes.length + 1);
  await page.getByTestId('script-title').fill(nextTitle);
  const firstText = page.getByTestId('script-scene-text-0');
  const nextText = `${await firstText.inputValue()} · thông tin sản phẩm`;
  await firstText.fill(nextText);
  await expect(page.getByTestId('script-confirm')).toBeDisabled();
  await page.getByTestId('script-save').click();
  await expect.poll(async () => (await (await page.request.get(statePath)).json() as Dto['ControlScriptState']).script?.revision ?? 0)
    .toBe(initial.script!.revision + 1);
  const saved = await (await page.request.get(statePath)).json() as Dto['ControlScriptState'];
  expect(saved.script?.revision).toBe(initial.script!.revision + 1);
  expect(saved.script?.userEdited).toBe(true);
  expect(saved.script?.content.title).toBe(nextTitle);
  expect(saved.script?.content.scenes).toHaveLength(initial.script!.content.scenes.length + 1);
  expect(saved.script?.content.scenes[0].onScreenText).toBe(nextText);
  await page.reload();
  await expect(page.getByTestId('script-title')).toHaveValue(nextTitle);
  await expect(page.getByTestId('script-scene-text-0')).toHaveValue(nextText);
  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.getByRole('button', { name: 'Xem Control đã lưu' }).click();
  await expect(page.getByTestId('script-version-inspection')).toContainText(nextTitle);
  await page.getByTestId('script-version-inspection').getByRole('button', { name: 'Đóng', exact: true }).click();
  const approved = await (await page.request.get(statePath)).json() as Dto['ControlScriptState'];
  expect(approved.approvedScript?.id).toBe(saved.script?.id);
  expect(approved.approvedScript?.status).toBe('approved');
  expect(approved.controlledVariantsReady).toBe(true);
  await page.reload();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await expect(page.getByTestId('script-title')).toHaveValue(nextTitle);
  await expect(page.getByRole('button', { name: /Biến thể/ })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('approved-control-script.png'), fullPage: true, animations: 'disabled' });
  const widths = await page.evaluate(() => ({ document: document.documentElement.scrollWidth,
    viewport: window.innerWidth, main: document.querySelector('main')?.scrollWidth ?? 0,
    mainClient: document.querySelector('main')?.clientWidth ?? 0 }));
  expect(widths.document).toBeLessThanOrEqual(widths.viewport + 1);
  expect(widths.main).toBeLessThanOrEqual(widths.mainClient + 1);
  await page.getByTestId('script-scene').first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('scene-editor.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});
