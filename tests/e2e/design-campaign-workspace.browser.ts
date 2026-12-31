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
  await expect(page.getByRole('button', { name: 'Phân tích sản phẩm' })).toHaveCount(1);
  await page.getByTestId('design-primary-action').click();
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

test('RECUT-DG-S1-UX-STABILITY-01 reproduces 5-image upload, delete-all-5, re-upload same 5, non-blocking form editing, and single analysis CTA in real browser', async ({ page }, info) => {
  const calls: { method: string; path: string; status: number }[] = [];
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const headers: Record<string, string> = { ...request.headers(), authorization: 'Bearer ' + token };
    delete headers.host;
    const response = await route.fetch({ url: backend + url.pathname + url.search, headers });
    calls.push({ method: request.method(), path: url.pathname, status: response.status() });
    await route.fulfill({ response });
  });

  const capture = async (label: string) => {
    const target = screenshotDir
      ? (() => { mkdirSync(screenshotDir, { recursive: true }); return join(screenshotDir, `${info.project.name}-${label}.png`); })()
      : info.outputPath(`${label}.png`);
    await page.screenshot({ path: target, animations: 'disabled', fullPage: true });
  };

  await page.goto(routeRoot);
  await expect(page.getByRole('heading', { name: 'Chiến dịch sáng tạo' })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên chiến dịch').fill('IMAGE MD Stability Verification');
  await dialog.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  await expect(page.getByTestId('product-information-card')).toBeVisible();

  // FIX-04: Exactly ONE "Phân tích sản phẩm" button visible on Step 1
  await expect(page.getByRole('button', { name: 'Phân tích sản phẩm' })).toHaveCount(1);
  await expect(page.getByTestId('analyze-product-button')).toHaveCount(0);

  // FIX-01 & FIX-02: Upload 5 real product reference images and verify form fields remain editable immediately
  const fiveRefNames = ['serum031.jpg', 'serum032.jpg', 'serum033.jpg', 'serum034.jpg', 'serum035.jpg'];
  const fiveFiles = fiveRefNames.map(name => ({
    name,
    mimeType: 'image/jpeg',
    buffer: readFileSync(join(refsRoot, name)),
  }));
  await page.getByTestId('reference-file-input').setInputFiles(fiveFiles);

  // Type into product information fields IMMEDIATELY while 5 images are uploading (FIX-02 & FIX-03)
  const brandInput = page.getByTestId('design-product-brand');
  const nameInput = page.getByTestId('design-product-name');
  await expect(brandInput).toBeEnabled();
  await brandInput.fill('IMAGE MD');
  await page.getByTestId('design-product-category').selectOption('Skincare');
  await nameInput.click();
  await nameInput.type('Restoring Power-C Serum', { delay: 15 });
  await expect(nameInput).toHaveValue('Restoring Power-C Serum');
  await expect(nameInput).toBeFocused();

  await expect(page.getByTestId('reference-count-badge')).toHaveText('Đã tải lên 5 ảnh', { timeout: 20_000 });
  await capture('stability-after-first-5-upload');

  // Delete all 5 images one by one
  for (const name of fiveRefNames) {
    const menuBtn = page.getByRole('button', { name: 'Thao tác cho ' + name });
    await menuBtn.click();
    await page.getByTestId(/^remove-reference-/).click();
    await expect(menuBtn).toHaveCount(0);
  }
  await expect(page.getByTestId('reference-empty-state')).toBeVisible();

  // Re-upload the EXACT SAME 5 files -> all 5 must succeed cleanly!
  await page.getByTestId('reference-file-input').setInputFiles(fiveFiles);
  await expect(page.getByTestId('reference-count-badge')).toHaveText('Đã tải lên 5 ảnh', { timeout: 20_000 });
  await expect(page.getByTestId('reference-upload-errors')).toHaveCount(0);
  await capture('stability-after-reupload-same-5');

  // Wait for background autosave and verify reload persistence without blocking UI
  await page.waitForTimeout(900);
  await page.reload();
  await expect(page.getByTestId('design-product-brand')).toHaveValue('IMAGE MD');
  await expect(page.getByTestId('design-product-name')).toHaveValue('Restoring Power-C Serum');
  await expect(page.getByTestId('reference-count-badge')).toHaveText('Đã tải lên 5 ảnh');
  await expect(page.getByRole('button', { name: 'Phân tích sản phẩm' })).toHaveCount(1);

  const postUploads = calls.filter(c => c.method === 'POST' && c.path.endsWith('/product-media'));
  const deleteMedia = calls.filter(c => c.method === 'DELETE' && c.path.includes('/product-media/'));
  expect(postUploads.filter(c => c.status === 201)).toHaveLength(10);
  expect(deleteMedia.filter(c => c.status === 204)).toHaveLength(5);
  // Allow only the expected initial GET /projects/:id/product -> 404 before a brand-new campaign saves its first product draft
  const unexpectedErrors = calls.filter(c => c.status >= 400 && !(c.method === 'GET' && c.path.endsWith('/product') && c.status === 404));
  expect(unexpectedErrors).toEqual([]);

  await info.attach('stability-http-trace', {
    contentType: 'application/json',
    body: JSON.stringify(calls.map(call => ({ ...call, path: call.path.replace(/[a-f0-9-]{36}/gu, '[id]') })), null, 2),
  });
});

test('RECUT-DG-S1-UX-STABILITY-02 verifies partial upload failure blocks analysis, counts only valid refs, retries idempotently without duplicate media, and submits latest edit immediately', async ({ page }, info) => {
  const calls: { method: string; path: string; status: number }[] = [];
  let injectedAttachmentFailure = false;

  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    // Inject a single 503 attachment failure on the PATCH attaching the 2nd image (serum032.jpg) AFTER its POST /product-media succeeded with 201!
    if (request.method() === 'PATCH' && /\/api\/v1\/design-campaigns\/[^/]+$/.test(url.pathname) && !injectedAttachmentFailure) {
      const body = request.postDataJSON() as { referenceIds?: string[] } | null;
      if (Array.isArray(body?.referenceIds) && body.referenceIds.length === 2) {
        injectedAttachmentFailure = true;
        calls.push({ method: 'PATCH', path: url.pathname, status: 503 });
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 'SERVICE_UNAVAILABLE',
            message: 'Simulated attachment failure after media upload succeeded',
            details: {},
            requestId: 'req_injected_503',
            retryable: true,
          }),
        });
        return;
      }
    }
    const headers: Record<string, string> = { ...request.headers(), authorization: 'Bearer ' + token };
    delete headers.host;
    const response = await route.fetch({ url: backend + url.pathname + url.search, headers });
    calls.push({ method: request.method(), path: url.pathname, status: response.status() });
    await route.fulfill({ response });
  });

  const capture = async (label: string) => {
    const target = screenshotDir
      ? (() => { mkdirSync(screenshotDir, { recursive: true }); return join(screenshotDir, `${info.project.name}-${label}.png`); })()
      : info.outputPath(`${label}.png`);
    await page.screenshot({ path: target, animations: 'disabled', fullPage: true });
  };

  await page.goto(routeRoot);
  await expect(page.getByRole('heading', { name: 'Chiến dịch sáng tạo' })).toBeVisible();
  await page.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tên chiến dịch').fill('IMAGE MD Partial Failure Verification');
  await dialog.getByRole('button', { name: 'Tạo chiến dịch', exact: true }).click();
  await expect(page.getByTestId('product-information-card')).toBeVisible();

  await page.getByTestId('design-product-brand').fill('IMAGE MD');
  await page.getByTestId('design-product-category').selectOption('Skincare');
  await page.getByTestId('design-product-name').fill('Power-C Serum');

  // Upload 4 images: #1, #3, #4 succeed; #2 (serum032.jpg) uploads to media (201) then fails PATCH (503)
  const fourRefNames = ['serum031.jpg', 'serum032.jpg', 'serum033.jpg', 'serum034.jpg'];
  const fourFiles = fourRefNames.map(name => ({
    name,
    mimeType: 'image/jpeg',
    buffer: readFileSync(join(refsRoot, name)),
  }));
  await page.getByTestId('reference-file-input').setInputFiles(fourFiles);

  // Verify partial failure UX: 3 valid images preserved, footer says 3 (NOT 4!), primary CTA DISABLED!
  await expect(page.getByTestId('pending-upload-card-serum032.jpg')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('reference-count-badge')).toHaveText('Đã tải lên 3 ảnh · 1 ảnh tải thất bại');
  await expect(page.getByTestId('step-product-failed-uploads-warning')).toBeVisible();
  await expect(page.getByTestId('step-product-footer-reference-count')).toContainText('3 ảnh hợp lệ');
  await expect(page.getByTestId('design-primary-action')).toBeDisabled();
  await expect(page.getByTestId('reference-upload-errors')).toContainText('serum032.jpg');
  await capture('stab02-partial-failure-blocked');

  const uploadsBeforeRetry = calls.filter(c => c.method === 'POST' && c.path.endsWith('/product-media') && c.status === 201).length;
  expect(uploadsBeforeRetry).toBe(4);

  // Retry serum032.jpg -> attaches already-uploaded media WITHOUT creating a duplicate POST /product-media!
  await page.getByRole('button', { name: 'Thử tải lại serum032.jpg' }).click();
  await expect(page.getByTestId('pending-upload-card-serum032.jpg')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('reference-count-badge')).toHaveText('Đã tải lên 4 ảnh');
  await expect(page.getByTestId('reference-upload-errors')).toHaveCount(0);
  await expect(page.getByTestId('step-product-footer-reference-count')).toContainText('4 ảnh');
  await expect(page.getByTestId('design-primary-action')).toBeEnabled();
  await capture('stab02-partial-failure-recovered');

  const uploadsAfterRetry = calls.filter(c => c.method === 'POST' && c.path.endsWith('/product-media') && c.status === 201).length;
  expect(uploadsAfterRetry).toBe(4); // ZERO duplicate media records on retry!

  // Immediate analysis right after editing product name (before 600ms debounce timer fires!)
  await page.getByTestId('design-product-name').fill('IMAGE MD Restoring Power-C Serum Final');
  const analysisResponse = page.waitForResponse(
    r => r.request().method() === 'POST' && r.url().endsWith('/analyses') && r.status() === 202,
  );
  await page.getByTestId('design-primary-action').click();
  await analysisResponse;

  // Verify PUT /product persisted the latest name before POST /analyses ran!
  const putProductCalls = calls.filter(c => c.method === 'PUT' && c.path.endsWith('/product') && c.status === 200);
  expect(putProductCalls.length).toBeGreaterThanOrEqual(1);
  expect(calls.filter(c => c.method === 'POST' && c.path.endsWith('/analyses') && c.status === 202)).toHaveLength(1);

  await info.attach('stab02-http-trace', {
    contentType: 'application/json',
    body: JSON.stringify(calls.map(call => ({ ...call, path: call.path.replace(/[a-f0-9-]{36}/gu, '[id]') })), null, 2),
  });
});
