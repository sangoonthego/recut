import { expect, test } from '@playwright/test';
import { captureWorkflowQA } from './workflow-visual-qa';
import { readPublic, submitProductAndVerifyProfile, type Dto } from './product-flow';

test('CS-01/02/05/12 E2E-03 Setup persists objective, tone and duration across approval and navigation', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });

  // Product/Profile is one visible stage; backend approval remains a real prerequisite.
  const { projectId, setupUrl } = await submitProductAndVerifyProfile(page);

  // 5. Verify Creative Setup page loaded
  await expect(page.getByTestId('setup-heading')).toBeVisible();

  // 6. Fill custom creative brief inputs
  await page.getByRole('button', { name: 'Nhận biết', exact: true }).click();
  await page.getByRole('button', { name: 'Tối giản', exact: true }).click();
  await page.getByRole('button', { name: '30s', exact: true }).click();
  await page.getByTestId('setup-cta-input').fill('Mua ngay nhận ưu đãi 50% hôm nay');
  await page.getByTestId('setup-notes-input').fill('Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông');

  // 7. Save Draft
  await page.getByTestId('setup-save-draft').click();
  await expect(page.getByTestId('setup-status')).toBeVisible();
  await expect(page.getByTestId('setup-status')).toContainText('Phiên bản 1');
  await expect(page.getByTestId('setup-status')).toContainText('Bản nháp');
  const statePath = `/api/v1/projects/${projectId}/creative-setup`;
  const draft = (await readPublic<Dto['CreativeSetupState']>(page, statePath)).setup;
  expect(draft).toMatchObject({ projectId, status: 'draft', objective: 'Nhận biết', tone: 'Tối giản',
    durationSeconds: 30, cta: 'Mua ngay nhận ưu đãi 50% hôm nay', notes: 'Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông' });

  // Edit again without pressing Save: confirmation must persist the current form, not the stale draft snapshot.
  await page.getByTestId('setup-cta-input').fill('Mua ngay nhận ưu đãi 60% hôm nay');

  // 8. Confirm Creative Setup version
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  const nav = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await nav.getByRole('button', { name: /Sản phẩm/ }).click();
  await expect(page).toHaveURL(/\/product(?:\?.*)?$/);
  await nav.getByRole('button', { name: /Thiết lập creative/ }).click();
  await expect(page).toHaveURL(setupUrl);
  await expect(nav.getByRole('button', { name: /Thiết lập creative/ })).toHaveAttribute('aria-current', 'step');
  await expect(nav.getByRole('button', { name: 'Sản phẩm — đã xác nhận', exact: true })).toBeEnabled();
  await expect(page.getByTestId('setup-status')).toContainText('Đã xác nhận');
  await expect(page.getByTestId('angle-ready-badge')).toBeVisible();
  await expect(page.getByTestId('angle-ready-badge')).toContainText('Có thể chọn hướng sáng tạo');

  // 9. Refresh Recovery Verification
  await page.reload();
  await expect(page).toHaveURL(setupUrl);
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await expect(page.getByTestId('setup-status')).toContainText('Phiên bản 1');
  await expect(page.getByTestId('setup-status')).toContainText('Đã xác nhận');
  await expect(page.getByTestId('angle-ready-badge')).toBeVisible();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('Mua ngay nhận ưu đãi 60% hôm nay');
  await expect(page.getByTestId('setup-notes-input')).toHaveValue('Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông');
  await expect(page.getByTestId('setup-duration-current')).toHaveText('30s');
  await expect(page.getByTestId('setup-tone-current')).toHaveText('Tối giản');
  const state = await readPublic<Dto['CreativeSetupState']>(page, statePath);
  expect(state.creativeAngleReady).toBe(true);
  expect(state.setup?.status).toBe('approved');
  expect(state.setup?.confirmedAt).toBeTruthy();
  expect(state.setup?.version).toBe(1);
  expect(state.setup).toMatchObject({ id: draft?.id, objective: 'Nhận biết', tone: 'Tối giản', durationSeconds: 30 });
  expect(state.setup?.cta).toBe('Mua ngay nhận ưu đãi 60% hôm nay');
  expect(state.setup?.notes).toBe('Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông');

  // 10. Multi-viewport responsive checks & visual artifacts
  await captureWorkflowQA(page, testInfo, 'creative-setup', 'setup-continue');
});
