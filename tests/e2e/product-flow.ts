import { expect, type Page } from '@playwright/test';
import type { components } from '../../contracts/generated/public';

export type Dto = components['schemas'];

// Test-only public HTTP reads through the preview proxy; no database or provider access.
export async function readPublic<T>(page: Page, path: string): Promise<T> {
  const response = await page.request.get(path);
  expect(response.status(), `GET ${path}`).toBe(200);
  return await response.json() as T;
}

export async function assertFiveVisibleStages(page: Page, current: string) {
  const stepper = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await expect(stepper.getByRole('button')).toHaveCount(5);
  for (const label of ['Sản phẩm', 'Thiết lập creative', 'Creative Angle', 'Script & Storyboard', 'Biến thể']) {
    await expect(stepper.getByRole('button', { name: new RegExp(`^${label.replace('&', '\\&')}(?: —|$)`) })).toHaveCount(1);
  }
  await expect(stepper.getByRole('button', { name: /Hồ sơ sản phẩm|Review/ })).toHaveCount(0);
  await expect(stepper.getByRole('button', { name: new RegExp(`^${current}(?: —|$)`) })).toHaveAttribute('aria-current', 'step');
}

export async function submitProductAndVerifyProfile(page: Page) {
  await page.goto('/app/projects/demo/upload');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  // Observe the actual UI mutations; never create/confirm Profile on the test's behalf.
  const acceptedResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/v1\/products\/[^/]+\/product-profile-jobs$/.test(new URL(response.url()).pathname));
  const confirmedResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/v1\/product-profiles\/[^/]+\/confirm$/.test(new URL(response.url()).pathname));
  await page.getByTestId('product-submit').click();
  const acceptedHttp = await acceptedResponse;
  expect(acceptedHttp.status()).toBe(202);
  const accepted = await acceptedHttp.json() as Dto['JobAccepted'];
  expect(accepted.simulated).toBe(true);
  const confirmedHttp = await confirmedResponse;
  expect(confirmedHttp.status()).toBe(200);
  const profile = await confirmedHttp.json() as Dto['ProductProfile'];
  expect(profile.status).toBe('approved');
  expect(profile.confirmedAt).toBeTruthy();
  expect(profile.version).toBe(1);
  expect(profile.facts.name).toBe('Nuvia Ceramide Barrier Cream');
  expect(profile.provenance.simulated).toBe(true);
  expect(profile.provenance.inputDigest).toBeTruthy();

  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/creative-settings$/);
  const projectId = new URL(page.url()).pathname.split('/')[3];
  const setupUrl = page.url();
  expect(profile.projectId).toBe(projectId);
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await assertFiveVisibleStages(page, 'Thiết lập creative');
  const statePath = `/api/v1/projects/${projectId}/product-profile`;
  const state = await readPublic<Dto['ProductProfileState']>(page, statePath);
  expect(state.product.id).toBe(profile.productId);
  expect(state.profile).toEqual(profile);
  expect(state.job?.id).toBe(accepted.jobId);
  expect(state.job?.state).toBe('SUCCEEDED');
  expect(state.job?.result).toEqual({ kind: 'PRODUCT_PROFILE', id: profile.id, version: profile.version });
  expect(await readPublic<Dto['ProductProfile']>(page, `/api/v1/product-profiles/${profile.id}`)).toEqual(profile);
  // A successful setup-state read proves the approved Profile prerequisite, not just navigation.
  const setup = await readPublic<Dto['CreativeSetupState']>(page, `/api/v1/projects/${projectId}/creative-setup`);
  expect(setup.projectId).toBe(projectId);
  expect(setup.creativeAngleReady).toBe(false);

  await page.reload();
  await expect(page).toHaveURL(setupUrl);
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await expect(page.getByText(profile.facts.name).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Quy trình tạo creative' })
    .getByRole('button', { name: 'Sản phẩm — đã xác nhận', exact: true })).toBeEnabled();
  expect((await readPublic<Dto['ProductProfileState']>(page, statePath)).profile).toEqual(profile);
  await assertFiveVisibleStages(page, 'Thiết lập creative');
  return { projectId, profile, setupUrl };
}
