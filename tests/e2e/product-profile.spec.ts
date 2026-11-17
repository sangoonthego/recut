import { expect, test } from '@playwright/test';
import { captureWorkflowQA } from './workflow-visual-qa';
import { readPublic, submitProductAndVerifyProfile, type Dto } from './product-flow';

test('PI-01/03/10/12/13 E2E-01/02 Product and approved Profile persist after browser reload', async ({ page }, testInfo) => {
  page.on('pageerror', (error) => console.error(`browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`browser console: ${message.text()}`);
  });
  const { projectId, product, profile, setupUrl } = await submitProductAndVerifyProfile(page);
  await page.goto(`/app/projects/${projectId}/product?review=legacy`);
  await page.reload();
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  await expect(page.getByText(product.name, { exact: true }).first()).toBeVisible();
  expect(await readPublic<Dto['Product']>(page, `/api/v1/projects/${projectId}/product`)).toEqual(product);
  expect(await readPublic<Dto['ProductProfile']>(page, `/api/v1/product-profiles/${profile.id}`)).toEqual(profile);
  await page.goto(setupUrl);
  await captureWorkflowQA(page, testInfo, 'product-to-setup', 'setup-continue');
});
