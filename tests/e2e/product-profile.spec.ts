import { expect, test } from '@playwright/test';

test('Product input persists, Profile restores after refresh, and confirmation remains authoritative', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });
  await page.goto('/app/projects/demo/upload');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-submit').click();

  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/analyze$/);
  await expect(page.getByTestId('product-profile-heading')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('profile-status')).toContainText('draft');
  const profileUrl = page.url();

  await page.reload();
  await expect(page).toHaveURL(profileUrl);
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  await expect(page.getByText('Nuvia Ceramide Barrier Cream').first()).toBeVisible();

  await page.getByTestId('profile-confirm').click();
  await expect(page.getByTestId('profile-status')).toContainText('approved');
  await page.reload();
  await expect(page.getByTestId('profile-status')).toContainText('approved');

  for (const viewport of [
    { width: 375, height: 812 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(page.locator('body')).not.toHaveCSS('overflow-x', 'scroll');
    await page.screenshot({ path: testInfo.outputPath(`product-profile-${viewport.width}x${viewport.height}.png`), fullPage: true });
  }
});
