import { expect, test } from '@playwright/test';
import { captureWorkflowQA } from './workflow-visual-qa';

test('Product input persists, Profile restores after refresh, and confirmation remains authoritative', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });
  await page.goto('/app/projects/demo/upload');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-submit').click();

  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/product$/);
  await expect(page.getByTestId('product-profile-heading')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('profile-status')).toHaveAttribute('data-status', 'draft');
  const profileUrl = page.url();

  await page.reload();
  await expect(page).toHaveURL(profileUrl);
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  await expect(page.getByText('Nuvia Ceramide Barrier Cream').first()).toBeVisible();

  await page.getByTestId('profile-confirm').click();
  await expect(page).toHaveURL(/\/creative-settings$/);
  // Old deep links preserve project identity and restore the merged Product stage.
  await page.goto(profileUrl.replace('/product', '/analyze'));
  await expect(page).toHaveURL(profileUrl);
  await page.reload();
  await expect(page.getByTestId('profile-status')).toHaveAttribute('data-status', 'approved');

  await captureWorkflowQA(page, testInfo, 'product-profile', 'profile-confirm');
});
