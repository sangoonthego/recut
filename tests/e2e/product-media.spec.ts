import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { angleState, jobState, productState, setupState } from '../frontend/baseline-fixtures';

test('PMF-008 real Product file upload, failure/retry and persisted reload', async ({ page }, info) => {
  const bytes = readFileSync(new URL('../../public/mock-media/generation/nuvia-cream.jpg', import.meta.url));
  const media = { id: 'media-1', projectId: 'created-1', productId: 'product-created-1', role: 'hero', mediaType: 'image/jpeg',
    sizeBytes: bytes.length, sha256: 'a'.repeat(64), width: 600, height: 600, originalFilename: 'product.jpg', createdAt: '2026-10-01T00:00:00.000Z' };
  let saved = false, approved = false, uploads = 0, jobs = 0;
  const keys: string[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    if (path === '/api/v1/me') return route.fulfill({ json: {
      id: '00000000-0000-4000-8000-000000000099', email: 'marketer@recut.local',
      fullName: 'Marketer Local', role: 'marketer', status: 'active', avatarUrl: null,
    } });
    if (path.endsWith('/product-commercial') && request.method() === 'GET') {
      return route.fulfill({ json: { projectId: 'created-1', productId: media.productId, updatedAt: media.createdAt } });
    }
    if (path === '/api/v1/projects' || path === '/api/v1/projects/created-1') return route.fulfill({ json: { id: 'created-1', name: 'User Serum' } });
    if (path.endsWith('/product')) return route.fulfill({ json: productState('created-1').product });
    if (path.endsWith('/product-media')) {
      if (request.method() === 'GET') return route.fulfill({ json: { items: saved ? [media] : [] } });
      uploads++; keys.push(request.headers()['idempotency-key']);
      expect(request.headers()['content-type']).toContain('multipart/form-data; boundary=');
      expect(request.postDataBuffer()?.includes(bytes)).toBe(true);
      if (uploads === 1) return route.fulfill({ status: 503, json: { code: 'STORAGE_UNAVAILABLE', message: 'Private storage detail', details: {}, requestId: 'media-fixture', retryable: true } });
      saved = true; return route.fulfill({ status: 201, json: media });
    }
    if (path === '/api/v1/product-media/media-1/content') return route.fulfill({ contentType: 'image/jpeg', body: bytes });
    if (path.endsWith('/product-profile-jobs')) { expect(saved).toBe(true); jobs++; return route.fulfill({ status: 202, json: { jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true } }); }
    if (path === '/api/v1/jobs/job-created-1') return route.fulfill({ json: jobState('SUCCEEDED', 'created-1') });
    if (path.endsWith('/product-profile')) return route.fulfill({ json: { ...productState('created-1', approved), job: jobState('SUCCEEDED', 'created-1') } });
    if (path.endsWith('/confirm')) { approved = true; return route.fulfill({ json: productState('created-1').profile }); }
    if (path.endsWith('/creative-setup')) return route.fulfill({ json: setupState('created-1') });
    if (path.endsWith('/creative-angles')) return route.fulfill({ json: angleState('created-1') });
    throw new Error(`Unexpected mock API ${request.method()} ${path}`);
  });
  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-name').fill('User Serum');
  await page.getByTestId('product-brand').fill('User Brand');
  await page.getByTestId('product-description').fill('User supplied product description');
  await page.getByLabel('Chọn ảnh sản phẩm từ máy tính').setInputFiles({ name: 'product.jpg', mimeType: 'image/jpeg', buffer: bytes });
  const picker = page.getByTestId('product-media-picker');
  await expect(picker).toContainText('chưa lưu lên máy chủ');
  await picker.scrollIntoViewIfNeeded();
  await picker.screenshot({ path: info.outputPath('image-selected.png'), animations: 'disabled' });
  await page.getByTestId('product-submit').click();
  await expect(page.getByTestId('product-submission-status')).toContainText('ảnh');
  await expect(page.getByTestId('product-submit')).toBeEnabled();
  expect(jobs).toBe(0);
  await page.screenshot({ path: info.outputPath('image-upload-error.png'), animations: 'disabled' });
  await page.getByRole('button', { name: 'Thử tải lại ảnh', exact: true }).click();
  await expect(page).toHaveURL(/\/created-1\/creative-settings$/);
  expect(uploads).toBe(2); expect(jobs).toBe(1); expect(new Set(keys).size).toBe(1);
  await page.goto('/app/projects/created-1/product');
  await expect(page.getByAltText('product.jpg')).toBeVisible();
  await page.reload();
  const savedImage = page.getByAltText('product.jpg');
  await expect(savedImage).toBeVisible();
  await expect(savedImage).toHaveAttribute('src', /^blob:/);
  expect(await savedImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.getByTestId('product-media-picker').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('image-persisted-reload.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});
