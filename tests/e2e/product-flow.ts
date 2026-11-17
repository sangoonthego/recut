import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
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

export async function submitProductAndVerifyProfile(page: Page, name = 'Serum kiểm thử 🧴 ' + randomUUID(),
  fixture?: { brand: string; description: string; category?: Dto['ProductInput']['category'] }) {
  const harness = await page.request.get('/__e2e/identity');
  expect(harness.status(), 'Use the owned PostgreSQL Playwright configuration').toBe(200);
  expect(harness.headers()['content-type']).toContain('application/json');
  expect(await harness.json()).toEqual({ purpose: 'FE-CONTROL-SCRIPT-01', database: 'owned-container', provider: 'fake' });
  const brand = fixture?.brand ?? 'Thương hiệu QA';
  const description = fixture?.description ?? 'Dữ liệu thử nghiệm dưỡng ẩm, có dấu và biểu tượng 🧴.';
  const category = fixture?.category ?? 'Skincare';
  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-manual-mode').click();
  if (fixture?.category) await page.getByRole('combobox', { name: 'Nhóm sản phẩm' }).selectOption(category);
  await page.getByTestId('product-name').fill('  ' + name + '  ');
  await page.getByTestId('product-brand').fill(brand);
  await page.getByTestId('product-description').fill('  ' + description + '  ');
  // Observe the actual UI mutations; never create/confirm Profile on the test's behalf.
  const savedResponse = page.waitForResponse(response => response.request().method() === 'PUT'
    && /\/api\/v1\/projects\/[^/]+\/product$/.test(new URL(response.url()).pathname));
  const acceptedResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/v1\/products\/[^/]+\/product-profile-jobs$/.test(new URL(response.url()).pathname));
  const confirmedResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/v1\/product-profiles\/[^/]+\/confirm$/.test(new URL(response.url()).pathname));
  await page.getByTestId('product-submit').click();
  const savedHttp = await savedResponse;
  expect(savedHttp.status()).toBe(200);
  const product = await savedHttp.json() as Dto['Product'];
  expect(product).toMatchObject({ name, brand, category, description });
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
  expect(profile.facts.name).toBe(name);
  expect(profile.provenance.simulated).toBe(true);
  expect(profile.provenance.inputDigest).toBeTruthy();

  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/creative-settings$/);
  const projectId = new URL(page.url()).pathname.split('/')[3];
  const setupUrl = page.url();
  expect(profile.projectId).toBe(projectId);
  expect(product.projectId).toBe(projectId);
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  await assertFiveVisibleStages(page, 'Thiết lập creative');
  const statePath = `/api/v1/projects/${projectId}/product-profile`;
  const state = await readPublic<Dto['ProductProfileState']>(page, statePath);
  expect(state.product).toEqual(product);
  expect(product.id).toBe(profile.productId);
  expect(await readPublic<Dto['Product']>(page, `/api/v1/projects/${projectId}/product`)).toEqual(product);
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
  return { projectId, product, profile, setupUrl };
}

export async function enterApprovedAngle(page: Page, name?: string) {
  const product = await submitProductAndVerifyProfile(page, name);
  await page.getByTestId('setup-cta-input').fill('Tìm hiểu sản phẩm đã cung cấp');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  await expect(page.getByTestId('angle-heading')).toBeVisible();
  await assertFiveVisibleStages(page, 'Creative Angle');
  const statePath = `/api/v1/projects/${product.projectId}/creative-angles`;
  const context = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(context.profile).toEqual(product.profile);
  expect(context.setup).toMatchObject({ status: 'approved', cta: 'Tìm hiểu sản phẩm đã cung cấp', platform: 'TikTok', aspectRatio: '9:16' });
  expect(context.candidates).toEqual([]);
  expect(context.job).toBeUndefined();
  expect(context.controlScriptReady).toBe(false);
  return { ...product, context, statePath };
}

export async function generateAndReadAngles(page: Page, path: string) {
  await page.getByTestId('angle-generate').click();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  const state = await readPublic<Dto['CreativeAngleState']>(page, path);
  expect(state.job?.state).toBe('SUCCEEDED');
  expect(state.candidates).toHaveLength(3);
  expect(new Set(state.candidates.map(value => value.candidate.title)).size).toBe(3);
  expect(state.candidates.every(value => value.status === 'candidate' && value.provenance.simulated
    && value.profileId === state.profile.id && value.setupId === state.setup.id && value.generationId === state.job?.id)).toBe(true);
  return state;
}
