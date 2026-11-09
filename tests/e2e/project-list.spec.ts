import { expect, test } from '@playwright/test';

test('PL-FE-E2E: saved project is visible, searchable and resumes on a real route without overflow', async ({ page }, info) => {
  const projectId = '00000000-0000-4000-8000-000000000501';
  const observed: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/v1/projects*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname !== '/api/v1/projects') return route.continue();
    observed.push(url.search);
    await route.fulfill({ json: { items: [{ id: projectId, name: 'CeraVe Real Browser P1',
      createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z',
      resumeStep: 'creative-angle' }], nextCursor: null } });
  });
  await page.goto('/app/projects');
  await expect(page.getByRole('heading', { name: 'Dự án đã lưu' })).toBeVisible();
  await expect(page.getByText('CeraVe Real Browser P1')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Thư viện dự án mẫu' })).toBeVisible();
  await expect(page.getByText('1 ví dụ demo')).toBeVisible();
  await expect(page.getByText(/Optimizer/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Glow Serum Launch' }).first()).toBeVisible();
  await page.getByRole('searchbox', { name: 'Tìm dự án đã lưu' }).fill('CeraVe');
  await expect.poll(() => observed.some(search => search.includes('q=CeraVe'))).toBe(true);
  const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width + 1);
  await page.screenshot({ path: info.outputPath('saved-project-list.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${projectId}/angles$`));
  expect(errors).toEqual([]);
});
