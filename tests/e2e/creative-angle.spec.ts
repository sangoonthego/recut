import { expect, test } from '@playwright/test';

test('Creative Angle: inherits confirmed context, persists three distinct candidates, ONE confirmation and hard-reload readiness', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/app/projects/demo/upload');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-submit').click();
  await expect(page.getByTestId('product-profile-heading')).toBeVisible({ timeout: 20000 });
  await page.getByTestId('profile-confirm').click();
  await expect(page.getByTestId('profile-status')).toContainText('approved');
  await page.mouse.move(0, 0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10000 });
  await page.getByTestId('continue-creative-setup').click();
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await page.getByTestId('setup-cta-input').fill('Tìm hiểu sản phẩm đã cung cấp');
  await page.getByTestId('setup-confirm').click();
  await expect(page.getByTestId('setup-status')).toContainText('Đã xác nhận');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/angles$/);
  await expect(page.getByTestId('angle-context')).toContainText('TikTok');
  await expect(page.getByTestId('angle-context')).toContainText('9:16');
  await expect(page.getByTestId('angle-context')).toContainText('Tìm hiểu sản phẩm đã cung cấp');
  await page.getByTestId('angle-generate').click();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  const ids = await page.getByTestId('angle-card').evaluateAll(cards => cards.map(c => c.getAttribute('data-angle-id')));
  const titles = await page.getByTestId('angle-card').locator('h3').allTextContents();
  expect(new Set(titles).size).toBe(3);
  await expect(page.getByTestId('angle-confirm')).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  expect(await page.getByTestId('angle-card').evaluateAll(cards => cards.map(c => c.getAttribute('data-angle-id')))).toEqual(ids);
  await page.getByRole('radio').nth(0).click();
  await page.getByRole('radio').nth(1).click();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
  await page.getByTestId('angle-confirm').click();
  await expect(page.getByTestId('control-script-ready')).toContainText('YES');
  await page.reload();
  await expect(page.getByTestId('control-script-ready')).toBeVisible();
  await expect(page.getByTestId('angle-card').nth(1)).toHaveAttribute('data-angle-id', ids[1]!);
  await expect(page.getByTestId('angle-card').nth(1)).toContainText('Đã xác nhận');
  await expect(page.getByText('Chưa tạo kịch bản.', { exact: false })).toBeVisible();
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => {
      localStorage.setItem('recut-appearance', value);
      document.documentElement.classList.toggle('dark', value === 'dark');
    }, theme);
    for (const viewport of [{ width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`creative-angle-${theme}-${viewport.width}x${viewport.height}.png`), fullPage: true });
    }
  }
  expect(errors).toEqual([]);
});
