import { expect, test } from '@playwright/test';
import { jobState, productState, setupState, angleState, angleBatchState, scriptState } from '../frontend/baseline-fixtures';

test('Phase5 actual API Angle generation ONE confirmation enters Script and persists refresh', async ({ page }, info) => {
  let value = angleState();
  const writes: { path: string; method: string; key?: string }[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (request.method() !== 'GET') writes.push({ path: url.pathname, method: request.method(), key: request.headers()['idempotency-key'] });
    if (url.pathname.endsWith('/product-profile')) return route.fulfill({ json: productState() });
    if (url.pathname.endsWith('/creative-setup')) return route.fulfill({ json: setupState() });
    if (url.pathname.endsWith('/creative-angles')) return route.fulfill({ json: value });
    if (url.pathname.endsWith('/control-script')) return route.fulfill({ json: scriptState('project-1', 'empty') });
    if (url.pathname.endsWith('/generate')) { value = angleBatchState(); return route.fulfill({ status: 202, json: { jobId: value.job!.id, statusUrl: `/api/v1/jobs/${value.job!.id}`, simulated: true } }); }
    if (url.pathname.endsWith('/angle-job-project-1-angle-2/confirm')) { value = angleBatchState('project-1', true); return route.fulfill({ json: value.candidates[1] }); }
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'No mock', details: {}, requestId: 'mock', retryable: false } });
  });
  await page.goto('/app/projects/project-1/angles');
  await expect(page.getByTestId('angle-heading')).toBeVisible();
  await expect(page.getByTestId('angle-card')).toHaveCount(0);
  await page.getByTestId('angle-generate').click();
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  await expect(page.getByTestId('angle-confirm')).toBeDisabled();
  await page.getByRole('radio').nth(1).click();
  await expect(page.getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('angle-confirm')).toBeEnabled();
  expect(writes).toHaveLength(1);
  await page.getByTestId('angle-heading').scrollIntoViewIfNeeded();
  const layout = await page.evaluate(() => ({ width: innerWidth, body: document.documentElement.scrollWidth,
    main: { client: document.querySelector('main')!.clientWidth, scroll: document.querySelector('main')!.scrollWidth },
    cards: Array.from(document.querySelectorAll('[data-testid="angle-card"]')).map(el => ({ client: el.clientWidth, scroll: el.scrollWidth })) }));
  expect(layout.body).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.main.scroll).toBeLessThanOrEqual(layout.main.client + 1);
  for (const card of layout.cards) expect(card.scroll).toBeLessThanOrEqual(card.client + 1);
  await info.attach('layout', { body: JSON.stringify(layout), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('phase5-candidates.png'), fullPage: true, animations: 'disabled' });
  await page.getByTestId('angle-card').nth(1).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('phase5-selected-card.png'), fullPage: true, animations: 'disabled' });
  await page.getByTestId('angle-confirm').scrollIntoViewIfNeeded();
  const actionBounds = await page.getByTestId('angle-confirm').boundingBox();
  expect(actionBounds!.x).toBeGreaterThanOrEqual(0);
  expect(actionBounds!.x + actionBounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await page.screenshot({ path: info.outputPath('phase5-actions.png'), fullPage: true, animations: 'disabled' });
  await page.getByTestId('angle-confirm').click();
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  expect(value.candidates.filter(a => a.status === 'selected')).toHaveLength(1);
  expect(writes).toHaveLength(2);
  expect(writes[0].key).toBeTruthy();
  expect(writes[1].path).toBe('/api/v1/creative-angles/angle-job-project-1-angle-2/confirm');
  await page.screenshot({ path: info.outputPath('phase5-script-entry.png'), fullPage: true, animations: 'disabled' });
  await page.goto('/app/projects/project-1/angles');
  await expect(page.getByTestId('control-script-ready')).toBeVisible();
  await expect(page.getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('button', { name: /Creative Angle — đã xác nhận/ })).toBeVisible();
  await page.getByTestId('angle-heading').scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('phase5-restored.png'), fullPage: true, animations: 'disabled' });
  expect(writes).toHaveLength(2); expect(errors).toEqual([]);
});

test('CS-FE-MOCK browser edits and confirms real Script route without demo leakage', async ({ page }, info) => {
  let state = scriptState('project-1', 'draft');
  const writes: { method: string; path: string; body: unknown }[] = [], errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (request.method() !== 'GET') writes.push({ method: request.method(), path: url.pathname, body: request.postDataJSON() });
    if (url.pathname.endsWith('/product-profile')) return route.fulfill({ json: productState() });
    if (url.pathname.endsWith('/creative-setup')) return route.fulfill({ json: setupState() });
    if (url.pathname.endsWith('/creative-angles')) return route.fulfill({ json: angleBatchState('project-1', true) });
    if (url.pathname.endsWith('/control-script')) return route.fulfill({ json: state });
    if (request.method() === 'PUT' && url.pathname === '/api/v1/control-scripts/script-project-1') {
      const body = request.postDataJSON() as { title: string; scenes: NonNullable<typeof state.script>['content']['scenes'] };
      state = { ...state, script: { ...state.script!, revision: 2, userEdited: true,
        content: { ...state.script!.content, title: body.title, scenes: body.scenes } } };
      return route.fulfill({ json: state.script });
    }
    if (request.method() === 'POST' && url.pathname === '/api/v1/control-scripts/script-project-1/confirm') {
      const approved = { ...state.script!, status: 'approved' as const, confirmedAt: '2026-10-28T00:00:00.000Z' };
      state = { ...state, script: approved, approvedScript: approved, controlledVariantsReady: true };
      return route.fulfill({ json: approved });
    }
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'No fixture', details: {}, requestId: 'mock', retryable: false } });
  });
  await page.goto('/app/projects/project-1/script');
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  await expect(page.getByTestId('script-scene')).toHaveCount(3);
  await page.getByTestId('script-title').fill('Bản được kiểm tra trong trình duyệt');
  await page.getByTestId('script-scene-text-0').fill('Product project-1 · thông tin đầu vào');
  await page.getByTestId('script-save').click();
  await expect(page.getByTestId('script-confirm')).toBeEnabled();
  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('script-title')).toHaveValue('Bản được kiểm tra trong trình duyệt');
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await expect(page.getByRole('button', { name: /Biến thể/ })).toBeDisabled();
  expect(page.getByText('Xem storyboard chi tiết')).toHaveCount(0);
  expect(writes.map(write => write.method)).toEqual(['PUT', 'POST']);
  expect(writes[0].body).toMatchObject({ expectedRevision: 1, title: 'Bản được kiểm tra trong trình duyệt' });
  expect(writes[1].body).toEqual({ expectedRevision: 2 });
  const width = await page.evaluate(() => ({ document: document.documentElement.scrollWidth,
    viewport: innerWidth, main: document.querySelector('main')?.scrollWidth ?? 0,
    mainClient: document.querySelector('main')?.clientWidth ?? 0 }));
  expect(width.document).toBeLessThanOrEqual(width.viewport + 1);
  expect(width.main).toBeLessThanOrEqual(width.mainClient + 1);
  await info.attach('script-layout', { body: JSON.stringify(width), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('script-approved.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
});

test('Phase4 existing Product review and original-input modal recover on refresh', async ({ page }, info) => {
  const value = productState(); value.product.description = 'Original user description, not the AI summary';
  const writes: string[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (route.request().method() !== 'GET') writes.push(url.pathname);
    if (url.pathname.endsWith('/product-profile')) return route.fulfill({ json: value });
    if (url.pathname.endsWith('/creative-setup')) return route.fulfill({ json: setupState() });
    if (url.pathname.endsWith('/creative-angles')) return route.fulfill({ json: angleState() });
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'private', details: {}, requestId: 'mock', retryable: false } });
  });
  await page.goto('/app/projects/project-1/product');
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  await expect(page.getByTestId('product-manual-mode')).toHaveCount(0);
  await page.getByRole('button', { name: 'Chỉnh sửa tên sản phẩm' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox').last()).toHaveValue(value.product.description);
  await dialog.getByRole('textbox').first().fill('Unsaved user name');
  await expect(page.getByTestId('profile-confirm')).toBeDisabled();
  const bounds = await dialog.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  await page.screenshot({ path: info.outputPath('phase4-modal.png'), fullPage: true, animations: 'disabled' });
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.reload();
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  await page.goto('/app/projects/project-1/analyze?review=legacy');
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  expect(page.url()).toContain('/product?review=legacy');
  const layout = await page.evaluate(() => ({ width: innerWidth, body: document.documentElement.scrollWidth,
    main: { client: document.querySelector('main')!.clientWidth, scroll: document.querySelector('main')!.scrollWidth } }));
  expect(layout.body).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.main.scroll).toBeLessThanOrEqual(layout.main.client + 1);
  await info.attach('layout', { body: JSON.stringify(layout), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('phase4-review.png'), fullPage: true, animations: 'disabled' });
  expect(writes).toEqual([]);
});

test('Phase3 custom Setup fidelity and CTA-only persistence, responsive controls', async ({ page }, info) => {
  let value = setupState(); value.setup = { ...value.setup!, durationSeconds: 60, tone: 'Tự nhiên ' + 'x'.repeat(50), voiceConfig: { voice: 'custom', settings: { speed: 1.15 } } };
  const writes: unknown[] = [];
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (url.pathname.endsWith('/product-profile')) return route.fulfill({ json: productState() });
    if (url.pathname.endsWith('/creative-setup')) {
      if (request.method() === 'PUT') { const input = request.postDataJSON(); writes.push(input); value = { ...value, setup: { ...value.setup!, ...input, status: 'draft', version: 2 }, creativeAngleReady: false }; return route.fulfill({ json: value.setup }); }
      return route.fulfill({ json: value });
    }
    if (url.pathname.endsWith('/creative-angles')) return route.fulfill({ json: angleState() });
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'No mock', details: {}, requestId: 'mock', retryable: false } });
  });
  await page.goto('/app/projects/project-1/creative-settings');
  await expect(page.getByTestId('setup-duration-current')).toHaveText('60s');
  await expect(page.getByTestId('setup-tone-current')).toHaveText(value.setup!.tone);
  await page.getByTestId('setup-cta-input').fill('CTA only');
  await page.getByTestId('setup-save-draft').click();
  await expect(page.getByTestId('setup-status')).toContainText('Phiên bản 2');
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ durationSeconds: 60, tone: value.setup!.tone, voiceConfig: { voice: 'custom', settings: { speed: 1.15 } }, cta: 'CTA only' });
  await page.getByTestId('setup-duration-current').scrollIntoViewIfNeeded();
  const layout = await page.evaluate(() => ({ width: innerWidth, body: document.documentElement.scrollWidth,
    main: { client: document.querySelector('main')!.clientWidth, scroll: document.querySelector('main')!.scrollWidth } }));
  expect(layout.body).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.main.scroll).toBeLessThanOrEqual(layout.main.client + 1);
  await info.attach('layout', { body: JSON.stringify(layout), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('phase3-setup.png'), fullPage: true, animations: 'disabled' });
  await page.reload();
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('CTA only');
  await expect(page.getByTestId('setup-duration-current')).toHaveText('60s');
});

test('Phase2 manual real product and explicit local demo, responsive form', async ({ page }, info) => {
  const writes: string[] = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (route.request().method() !== 'GET') writes.push(url.pathname);
    return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'No fixture', details: {}, requestId: 'mock', retryable: false } });
  });
  await page.goto('/app/projects/new/product');
  await expect(page.getByTitle('Nhập sản phẩm từ liên kết')).toHaveCount(0);
  await expect(page.getByTestId('product-name')).toHaveValue('');
  await expect(page.getByTestId('product-prefill')).toHaveCount(0);
  await page.getByTestId('product-name').fill('User Serum');
  await page.getByTestId('product-brand').fill('User Brand');
  await page.getByTestId('product-description').fill('User supplied facts');
  await page.getByTestId('product-submit').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('product-submit')).toBeVisible();
  const bounds = await page.getByTestId('product-submit').boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  const formLayout = await page.locator('form').evaluate(form => ({ client: form.clientWidth, scroll: form.scrollWidth, x: form.getBoundingClientRect().x }));
  expect(formLayout.scroll).toBeLessThanOrEqual(formLayout.client + 1);
  expect(formLayout.x).toBeGreaterThanOrEqual(0);
  const layout = await page.evaluate(() => ({ width: innerWidth, body: document.documentElement.scrollWidth,
    main: { client: document.querySelector('main')!.clientWidth, scroll: document.querySelector('main')!.scrollWidth } }));
  expect(layout.body).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.main.scroll).toBeLessThanOrEqual(layout.main.client + 1);
  await info.attach('layout', { body: JSON.stringify(layout), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('phase2-form.png'), fullPage: true, animations: 'disabled' });
  await page.goto('/app/projects/demo/product');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-real-mode').click();
  await page.getByTestId('product-manual-mode').click();
  await expect(page.getByTestId('product-name')).toHaveValue('');
  await page.goto('/app/projects/demo/product');
  await page.getByTestId('product-manual-mode').click();
  await page.getByTestId('product-prefill').click();
  await page.getByTestId('product-submit').click();
  await expect(page.getByTestId('product-profile-heading')).toBeVisible();
  expect(writes).toEqual([]);
});

for (const state of ['CANCELLED', 'FAILED_RETRYABLE'] as const) {
  test(`Phase1 current Profile ${state}: terminal recovery, safe copy and responsive card`, async ({ page }, info) => {
    const requests: { path: string; method: string }[] = [];
    await page.route('**/*', async route => {
      const request = route.request(); const url = new URL(request.url());
      if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();
      requests.push({ path: url.pathname, method: request.method() });
      if (request.method() !== 'GET') return route.fulfill({ status: 409, json: {
        code: 'TEST_WRITE_REJECTED', message: 'Read-only UI test', details: {}, requestId: 'mock-request', retryable: false,
      } });
      if (url.pathname.endsWith('/product-profile')) return route.fulfill({ json: {
        product: productState('project-1').product,
        job: { ...jobState(state, 'project-1'), ...(state === 'FAILED_RETRYABLE' ? { error: {
          code: 'AI_PROVIDER_ERROR', message: 'Private provider trace', details: {}, requestId: 'mock-request', retryable: true,
        } } : {}) },
      } });
      if (url.pathname.endsWith('/creative-setup')) return route.fulfill({ json: setupState('project-1', false) });
      if (url.pathname.endsWith('/creative-angles')) return route.fulfill({ json: angleState() });
      return route.fulfill({ status: 404, json: { code: 'NOT_FOUND', message: 'No fixture', details: {}, requestId: 'mock-request', retryable: false } });
    });
    await page.goto('/app/projects/project-1/product?review=legacy');
    await expect(page.getByTestId('profile-job-state')).toHaveText(state);
    await expect(page.getByText('Private provider trace')).toHaveCount(0);
    await expect(page.getByTestId('profile-confirm')).toHaveCount(0);
    await expect(page.getByTestId('profile-recovery-state').locator('.animate-spin')).toHaveCount(0);
    if (state === 'CANCELLED') await expect(page.getByRole('button', { name: 'Về Dự án' })).toBeVisible();
    else await expect(page.getByRole('button', { name: 'Thử lại cùng công việc' })).toBeVisible();
    expect(requests.every(request => request.method === 'GET')).toBe(true);
    const layout = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      return { width: innerWidth, body: document.documentElement.scrollWidth,
        main: { client: main.clientWidth, scroll: main.scrollWidth }, fontLimit: 'External Geist blocked, not golden equivalence' };
    });
    expect(layout.body).toBeLessThanOrEqual(layout.width + 1);
    expect(layout.main.scroll).toBeLessThanOrEqual(layout.main.client + 1);
    await info.attach('layout', { body: JSON.stringify(layout), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath(`phase1-${state}.png`), fullPage: true, animations: 'disabled' });
  });
}
