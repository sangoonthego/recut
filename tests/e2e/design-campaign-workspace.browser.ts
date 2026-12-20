import { expect, test } from '@playwright/test';
import { fork, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const token = 'design-workspace-browser-test-owner';
const routeRoot = '/app/design-generation';
const apiRoot = '/api/v1/design-campaigns';
let server: ChildProcess;
let backend: string;
const dispatchErrors: string[] = [];

test.beforeAll(async () => {
  server = fork(fileURLToPath(new URL('./design-campaign-workspace-api.ts', import.meta.url)), {
    execArgv: ['--import', 'tsx'], stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  backend = await new Promise<string>((resolve, reject) => {
    server.on('message', (message: { baseUrl?: string; error?: string }) => {
      if (message.baseUrl) resolve(message.baseUrl);
      if (message.error) {
        dispatchErrors.push(message.error);
        reject(new Error(message.error));
      }
    });
    server.once('error', reject);
    server.once('exit', code => reject(new Error('Workspace API exited with code ' + code)));
  });
});

test.afterAll(async () => {
  if (!server?.connected) return;
  const stopped = once(server, 'exit');
  server.send('close');
  await stopped;
});

test('CW workspace persists two campaigns and real reference membership through the browser', async ({ page }, info) => {
  const calls: { method: string; path: string; status: number; requestId?: string }[] = [];
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const response = await route.fetch({
      url: backend + url.pathname + url.search,
      headers: { ...req.headers(), authorization: 'Bearer ' + token },
      maxRedirects: 0,
    });
    calls.push({ method: req.method(), path: url.pathname, status: response.status(), requestId: response.headers()['x-request-id'] });
    await route.fulfill({ response });
  });

  const workspace = () => page.getByRole('heading', { name: 'Chiến dịch sáng tạo' });
  const photos = page.getByTestId('reference-count-badge');
  const titleA = 'Dưỡng ẩm mùa hè';
  const titleB = 'Chăm sóc làn da';
  const goToWorkspace = async () => {
    await page.getByRole('link', { name: 'Về danh sách chiến dịch' }).click();
    await expect(workspace()).toBeVisible();
  };
  const create = async (name: string) => {
    await page.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tên chiến dịch').fill(name);
    await dialog.getByLabel('Mô tả').fill('Kiểm thử không gian sáng tạo');
    await dialog.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
    await expect(page.getByTestId('product-information-card')).toBeVisible();
    return new URL(page.url()).searchParams.get('projectId');
  };
  const image = (color: string) => sharp({ create: { width: 128, height: 128, channels: 3, background: color } }).png().toBuffer();

  await page.goto(routeRoot);
  await expect(workspace()).toBeVisible();
  await expect(page.getByText('Chưa có chiến dịch')).toBeVisible();
  await page.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  await page.getByRole('button', { name: 'Hủy' }).click();
  expect(calls.filter(call => call.method === 'POST' && call.path === apiRoot)).toHaveLength(0);
  const projectA = await create(titleA);
  expect(projectA).toBeTruthy();

  // Media is persisted before any product identity exists.
  await page.getByTestId('reference-file-input').setInputFiles([
    { name: 'front.png', mimeType: 'image/png', buffer: await image('#af5845') },
    { name: 'alternate.png', mimeType: 'image/png', buffer: await image('#debb90') },
  ]);
  await expect(photos).toHaveText('Đã tải lên 2 ảnh');
  await expect(page.getByTestId('upload-pending-files-button')).toHaveCount(0);
  await expect(page.getByTestId('design-product-brand')).toHaveValue('');
  await page.getByTestId('design-product-brand').fill('ReCut Test');
  await page.getByTestId('design-product-category').selectOption('Skincare');
  const save = page.waitForResponse(response => response.url().endsWith('/product')
    && response.request().method() === 'PUT' && response.ok());
  await page.getByTestId('design-product-name').fill('Tinh chất dưỡng ẩm');
  await save;
  await goToWorkspace();
  const projectB = await create(titleB);
  expect(projectB).not.toBe(projectA);
  await expect(photos).toHaveCount(0);
  await goToWorkspace();
  await page.reload();
  await expect(page.getByRole('heading', { name: titleA })).toBeVisible();
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();
  await expect(page.getByAltText('Ảnh đại diện của ' + titleA)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('campaign-workspace.png'), animations: 'disabled', fullPage: true });

  await page.getByRole('button', { name: 'Dạng danh sách' }).click();
  await expect(page.getByRole('button', { name: 'Dạng danh sách' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('combobox', { name: 'Sắp xếp' }).selectOption('name-asc');
  await page.getByRole('searchbox', { name: 'Tìm chiến dịch' }).fill('RECUT TEST');
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: titleA })).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleA }).click();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await page.getByRole('dialog').getByLabel('Mô tả').fill('Nội dung đã cập nhật');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tiếp tục ' + titleA }).click();
  await expect(photos).toHaveText('Đã tải lên 2 ảnh');
  await expect(page.getByTestId('design-product-name')).toHaveValue('Tinh chất dưỡng ẩm');
  const firstImage = page.getByRole('button', { name: 'Thao tác cho front.png' });
  await firstImage.click();
  await page.getByTestId(/^remove-reference-/).click();
  await expect(photos).toHaveText('Đã tải lên 1 ảnh');
  expect(calls.filter(call => call.method === 'POST' && call.path.endsWith('/analyses'))).toHaveLength(0);
  await page.getByTestId('analyze-product-button').click();
  await expect(page.getByTestId('design-fact-review')).toBeVisible({ timeout: 25_000 });
  const review = page.getByTestId('design-fact-review');
  const accept = review.locator('button[data-testid^="fact-accept-"]');
  for (let i = 0; i < await accept.count(); i++) await accept.nth(i).click();
  await expect(page.getByTestId('design-primary-action')).toBeEnabled();
  await page.getByTestId('design-primary-action').click();
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await page.getByTestId('design-step-product').click();
  await expect(page.getByTestId('confirmed-product-summary')).toBeVisible();
  await goToWorkspace();

  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleB }).click();
  await page.getByRole('menuitem', { name: 'Lưu trữ' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Lưu trữ chiến dịch' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).selectOption('archived');
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();
  await page.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục chiến dịch' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);
  expect(calls.filter(call => call.method === 'POST' && call.path.endsWith('/analyses'))).toHaveLength(1);
  expect(calls.filter(call => call.method === 'POST' && call.path.endsWith('/generate'))).toHaveLength(0);
  expect(dispatchErrors).toEqual([]);
  await info.attach('sanitized-http-outcomes', {
    contentType: 'application/json',
    body: JSON.stringify(calls.map(call => ({ ...call, path: call.path.replace(/[a-f0-9-]{36}/gu, '[id]') })), null, 2),
  });
});
