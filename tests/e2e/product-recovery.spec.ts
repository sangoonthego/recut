import { expect, test } from '@playwright/test';
import { angleState, jobState, productState, setupState } from '../frontend/baseline-fixtures';

test('PSR-003/004 Product waiting and final failure recover in the same project', async ({ page }, info) => {
  let generations = 0, projectCreates = 0, fail = false, approved = false;
  const keys: string[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const path = url.pathname;
    if (path === '/api/v1/projects' && request.method() === 'POST') {
      projectCreates++;
      return route.fulfill({ status: 201, json: { id: 'created-1', name: 'User Serum', createdAt: '2026-10-01T00:00:00.000Z' } });
    }
    if (path === '/api/v1/projects/created-1') return route.fulfill({ json: { id: 'created-1', name: 'User Serum', createdAt: '2026-10-01T00:00:00.000Z' } });
    if (path.endsWith('/product')) return route.fulfill({ json: productState('created-1').product });
    if (path.endsWith('/product-profile-jobs')) {
      generations++; keys.push(request.headers()['idempotency-key']);
      return route.fulfill({ status: 202, json: { jobId: `job-${generations}`, statusUrl: `/api/v1/jobs/job-${generations}`, simulated: true } });
    }
    if (path === '/api/v1/jobs/job-1') return route.fulfill({ json: { ...jobState(fail ? 'FAILED_FINAL' : 'RUNNING', 'created-1'), id: 'job-1',
      ...(fail ? { error: { code: 'AI_OUTPUT_MALFORMED', message: 'Rejected', details: {}, requestId: 'mock', retryable: false } } : {}) } });
    if (path === '/api/v1/jobs/job-2') return route.fulfill({ json: { ...jobState('SUCCEEDED', 'created-1'), id: 'job-2' } });
    if (path.endsWith('/product-profile')) return route.fulfill({ json: { ...productState('created-1', approved), job: { ...jobState('SUCCEEDED', 'created-1'), id: 'job-2' } } });
    if (path.endsWith('/confirm')) { approved = true; return route.fulfill({ json: productState('created-1').profile }); }
    if (path.endsWith('/creative-setup')) return route.fulfill({ json: setupState('created-1') });
    if (path.endsWith('/creative-angles')) return route.fulfill({ json: angleState('created-1') });
    throw new Error(`Unexpected mocked API ${request.method()} ${path}`);
  });
  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-name').fill('User Serum');
  await page.getByTestId('product-brand').fill('User Brand');
  await page.getByTestId('product-description').fill('User supplied product description');
  await page.getByTestId('product-submit').click();
  const status = page.getByTestId('product-submission-status');
  await expect(status).toContainText('Tiến trình chưa hoàn tất');
  await status.scrollIntoViewIfNeeded();
  expect(generations).toBe(1);
  fail = true;
  await page.getByRole('button', { name: 'Kiểm tra tiến trình', exact: true }).click();
  await expect(status).toContainText('Chưa thể phân tích sản phẩm');
  const regenerate = page.getByRole('button', { name: 'Tạo lại Hồ sơ sản phẩm', exact: true });
  await regenerate.scrollIntoViewIfNeeded();
  await expect(status).toBeVisible();
  await expect(regenerate).toBeVisible();
  expect(generations).toBe(1);
  expect(approved).toBe(false);
  const layout = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport + 1);
  await page.screenshot({ path: info.outputPath('product-final-failure.png'), animations: 'disabled' });
  await regenerate.click();
  await expect(page).toHaveURL(/\/app\/projects\/created-1\/creative-settings$/);
  expect(projectCreates).toBe(1); expect(generations).toBe(2); expect(approved).toBe(true);
  expect(new Set(keys).size).toBe(2); expect(errors).toEqual([]);
});
