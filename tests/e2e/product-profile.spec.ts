import { test } from '@playwright/test';
import { captureWorkflowQA } from './workflow-visual-qa';
import { submitProductAndVerifyProfile } from './product-flow';

test('Product input persists, Profile restores after refresh, and confirmation remains authoritative', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });
  await submitProductAndVerifyProfile(page);
  await captureWorkflowQA(page, testInfo, 'product-to-setup', 'setup-continue');
});
