import { expect, test } from '@playwright/test';

test('Creative Setup vertical slice: confirmed Product Profile unlocks setup, persists draft, confirms approved version, recovers on refresh, and establishes CREATIVE_ANGLE_READY', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });

  // 1. Submit Product input
  await page.goto('/app/projects/demo/upload');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-submit').click();

  // 2. Wait for Product Profile on analyze page
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/analyze$/);
  await expect(page.getByTestId('product-profile-heading')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('profile-status')).toContainText('draft');

  // 3. Confirm Product Profile to satisfy Creative Setup prerequisite
  await page.getByTestId('profile-confirm').click();
  await expect(page.getByTestId('profile-status')).toContainText('approved');
  await page.mouse.move(0, 0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 });

  // 4. Navigate to Step 3: Creative Settings
  await page.getByTestId('continue-creative-setup').click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/creative-settings$/);
  const setupUrl = page.url();

  // 5. Verify Creative Setup page loaded
  await expect(page.getByTestId('setup-heading')).toBeVisible();

  // 6. Fill custom creative brief inputs
  await page.getByTestId('setup-cta-input').fill('Mua ngay nhận ưu đãi 50% hôm nay');
  await page.getByTestId('setup-notes-input').fill('Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông');

  // 7. Save Draft
  await page.getByTestId('setup-save-draft').click();
  await expect(page.getByTestId('setup-status')).toBeVisible();
  await expect(page.getByTestId('setup-status')).toContainText('Phiên bản 1');
  await expect(page.getByTestId('setup-status')).toContainText('Bản nháp');

  // Edit again without pressing Save: confirmation must persist the current form, not the stale draft snapshot.
  await page.getByTestId('setup-cta-input').fill('Mua ngay nhận ưu đãi 60% hôm nay');

  // 8. Confirm Creative Setup version
  await page.getByTestId('setup-confirm').click();
  await expect(page.getByTestId('setup-status')).toContainText('Đã xác nhận');
  await expect(page.getByTestId('angle-ready-badge')).toBeVisible();
  await expect(page.getByTestId('angle-ready-badge')).toContainText('CREATIVE_ANGLE_READY');

  // 9. Refresh Recovery Verification
  await page.reload();
  await expect(page).toHaveURL(setupUrl);
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await expect(page.getByTestId('setup-status')).toContainText('Phiên bản 1');
  await expect(page.getByTestId('setup-status')).toContainText('Đã xác nhận');
  await expect(page.getByTestId('angle-ready-badge')).toBeVisible();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('Mua ngay nhận ưu đãi 60% hôm nay');
  await expect(page.getByTestId('setup-notes-input')).toHaveValue('Ghi chú E2E: Tối ưu cho da nhạy cảm mùa đông');

  // 10. Multi-viewport responsive checks & visual artifacts
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
    await page.screenshot({
      path: testInfo.outputPath(`creative-setup-${viewport.width}x${viewport.height}.png`),
      fullPage: true,
    });
  }
});
