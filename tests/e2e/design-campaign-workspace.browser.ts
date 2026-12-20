import { expect, test } from '@playwright/test';
import { fork, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const token = 'design-workspace-browser-test-owner';
const routeRoot = '/app/design-generation';
const apiRoot = '/api/v1/design-campaigns';
const refsRoot = fileURLToPath(new URL('../../public/mock-media/design-generation/good-molecules/refs', import.meta.url));
const screenshotDir = process.env.RECUT_CW_SCREENSHOT_DIR;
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
  const titleA = 'Chiến dịch Dưỡng ẩm mùa hè — Phiên bản Biên tập Cao cấp';
  const titleB = 'Chăm sóc làn da';
  const capture = async (label: string) => {
    const target = screenshotDir
      ? (() => { mkdirSync(screenshotDir, { recursive: true }); return join(screenshotDir, `${info.project.name}-${label}.png`); })()
      : info.outputPath(`${label}.png`);
    await page.screenshot({ path: target, animations: 'disabled', fullPage: true });
  };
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

  await page.goto(routeRoot);
  await expect(workspace()).toBeVisible();
  await expect(page.getByText('Chưa có chiến dịch')).toBeVisible();
  await page.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  await page.getByRole('button', { name: 'Hủy' }).click();
  expect(calls.filter(call => call.method === 'POST' && call.path === apiRoot)).toHaveLength(0);
  const projectA = await create(titleA);
  expect(projectA).toBeTruthy();

  // Media is persisted before any product identity exists using real Beauty/Skincare photos.
  await page.getByTestId('reference-file-input').setInputFiles([
    { name: 'serum031.jpg', mimeType: 'image/jpeg', buffer: readFileSync(join(refsRoot, 'serum031.jpg')) },
    { name: 'serum035.jpg', mimeType: 'image/jpeg', buffer: readFileSync(join(refsRoot, 'serum035.jpg')) },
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
  await capture('workspace-grid');

  await page.getByRole('button', { name: 'Dạng danh sách' }).click();
  await expect(page.getByRole('button', { name: 'Dạng danh sách' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await capture('workspace-list');
  await page.getByRole('combobox', { name: 'Sắp xếp' }).click();
  await page.getByRole('option', { name: 'Tên A–Z' }).click();
  await page.getByRole('searchbox', { name: 'Tìm chiến dịch' }).fill('KHONG-TON-TAI-XYZ');
  await expect(page.getByText('Không tìm thấy chiến dịch')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(page.getByRole('heading', { name: titleA })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Tìm chiến dịch' }).fill('RECUT TEST');
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: titleA })).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleA }).click();
  await expect(page.getByRole('menuitem', { name: 'Xóa chiến dịch' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Chỉnh sửa' }).click();
  await page.getByRole('dialog').getByLabel('Mô tả').fill('Nội dung đã cập nhật');
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tiếp tục ' + titleA }).click();
  await expect(photos).toHaveText('Đã tải lên 2 ảnh');
  await expect(page.getByTestId('design-product-name')).toHaveValue('Tinh chất dưỡng ẩm');
  const firstImage = page.getByRole('button', { name: 'Thao tác cho serum031.jpg' });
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
  await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).click();
  await page.getByRole('option', { name: 'Đã lưu trữ' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();
  await page.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục chiến dịch' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);

  // DEL01–06, DEL16, DEL18: Distinct Soft Delete -> Trash -> No Continue/Edit -> Restore
  await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).click();
  await page.getByRole('option', { name: 'Tất cả trạng thái' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();
  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleB }).click();
  await page.getByRole('menuitem', { name: 'Xóa chiến dịch' }).click();
  const deleteDialog = page.getByRole('dialog');
  await expect(deleteDialog.getByRole('heading', { name: 'Xóa chiến dịch?' })).toBeVisible();
  await expect(deleteDialog.getByText('Chiến dịch sẽ được chuyển vào thùng rác. Bạn có thể khôi phục lại khi cần.')).toBeVisible();
  await deleteDialog.getByRole('button', { name: 'Hủy' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();

  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleB }).click();
  await page.getByRole('menuitem', { name: 'Xóa chiến dịch' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa chiến dịch' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);

  await page.getByRole('combobox', { name: 'Lọc theo trạng thái' }).click();
  await page.getByRole('option', { name: 'Thùng rác' }).click();
  await expect(page.getByRole('heading', { name: titleB })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tiếp tục ' + titleB })).toHaveCount(0);
  await page.getByRole('button', { name: 'Tùy chọn cho ' + titleB }).click();
  await expect(page.getByRole('menuitem', { name: 'Chỉnh sửa' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Khôi phục' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục chiến dịch' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: titleB })).toHaveCount(0);

  expect(calls.filter(call => call.method === 'POST' && call.path.endsWith('/analyses'))).toHaveLength(1);
  expect(calls.filter(call => call.method === 'POST' && call.path.endsWith('/generate'))).toHaveLength(0);
  expect(dispatchErrors).toEqual([]);
  await info.attach('sanitized-http-outcomes', {
    contentType: 'application/json',
    body: JSON.stringify(calls.map(call => ({ ...call, path: call.path.replace(/[a-f0-9-]{36}/gu, '[id]') })), null, 2),
  });
});
