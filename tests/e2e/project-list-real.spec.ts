import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import type { components } from '../../contracts/generated/public';

test('PL-FE-REAL-001: create, find after reload and resume the saved stage on owned PostgreSQL', async ({ page }) => {
  const name = 'CeraVe Real Project List E2E ' + randomUUID();
  const pageErrors: string[] = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-name').fill(name);
  await page.getByTestId('product-brand').fill('CeraVe');
  await page.getByTestId('product-description').fill('Kem dưỡng ẩm dùng cho kiểm thử project đã lưu.');
  await page.getByTestId('product-submit').click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]+\/creative-settings$/);
  const projectId = new URL(page.url()).pathname.split('/')[3];

  await page.goto('/app/projects');
  await page.reload();
  const searched = page.waitForResponse(response => {
    const url = new URL(response.url());
    return response.request().method() === 'GET' && url.pathname === '/api/v1/projects'
      && url.searchParams.get('q') === name;
  });
  await page.getByRole('searchbox', { name: 'Tìm dự án đã lưu' }).fill(name);
  const response = await searched;
  expect(response.status()).toBe(200);
  const list = await response.json() as components['schemas']['ProjectListPage'];
  expect(list.items).toHaveLength(1);
  expect(list.items[0]).toMatchObject({ id: projectId, name, resumeStep: 'creative-setup' });
  const project = page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
  await expect(project).toHaveCount(1);
  await expect(project.getByText('Giai đoạn: Creative Setup')).toBeVisible();
  await project.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/creative-settings$`));
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
