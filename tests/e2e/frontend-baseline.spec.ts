import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { angleState, productState, scriptState, setupState, type RequestRecord } from '../frontend/baseline-fixtures';

type TransportMode = 'normal' | 'loading' | 'error' | 'empty';
async function isolate(page: Page) {
  const writes: RequestRecord[] = []; const unhandled: string[] = []; const errors: string[] = [];
  let mode: TransportMode = 'normal';
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.route('**/*', async route => {
    const request = route.request(); const url = new URL(request.url());
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort('blockedbyclient');
    if (!url.pathname.startsWith('/api/')) return route.continue();
    if (request.method() !== 'GET') {
      writes.push({ url: request.url(), path: url.pathname, method: request.method(), body: request.postDataJSON(), headers: new Headers(request.headers()) });
      return route.fulfill({ status: 409, json: { code: 'BASELINE_WRITE_REJECTED', message: 'Read-only mocked baseline', details: {}, requestId: 'baseline-request', retryable: false } });
    }
    const match = url.pathname.match(/^\/api\/v1\/projects\/([^/]+)\/(product-profile|creative-setup|creative-angles|control-script)$/);
    if (!match) { unhandled.push(url.pathname); return route.fulfill({ status: 503, json: { code: 'UNEXPECTED_REQUEST', message: 'Missing fixture', details: {}, requestId: 'baseline-request', retryable: false } }); }
    if (mode === 'loading') {
      // Bounded transport delay lets us capture loading without dangling teardown promises.
      await new Promise<void>(resolve => setTimeout(resolve, 5000));
    }
    if (mode === 'error') return route.fulfill({ status: 503, json: { code: 'SERVER_UNAVAILABLE', message: 'Private raw SQL parser detail', details: {}, retryable: true, requestId: 'baseline-request' } });
    const [, id, resource] = match;
    const body = resource === 'product-profile' ? productState(id) : resource === 'creative-setup' ? setupState(id)
      : resource === 'control-script' ? scriptState(id, 'empty') : angleState(id);
    if (mode === 'empty' && resource === 'creative-setup') return route.fulfill({ json: { projectId: id, creativeAngleReady: false } });
    return route.fulfill({ json: body });
  });
  return { writes, unhandled, errors, setMode: (value: TransportMode) => { mode = value; } };
}
async function capture(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true, animations: 'disabled' });
  const measurements = await page.evaluate(() => {
    const main = document.querySelector('main');
    const fontFaces: FontFace[] = []; document.fonts.forEach(font => fontFaces.push(font));
    const visible = (element: Element) => { const rect = element.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; };
    return {
      viewport: { width: innerWidth, height: innerHeight }, appearance: document.documentElement.dataset.appearance,
      body: { client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth },
      workspace: main ? { client: main.clientWidth, scroll: main.scrollWidth } : null,
      typography: { family: getComputedStyle(document.body).fontFamily,
        geistLoaded: fontFaces.some(font => font.family.includes('Geist') && font.status === 'loaded'),
        limit: 'External font requests are blocked; fallback typography is not canonical-font acceptance.' },
      missingImages: Array.from(document.images).filter(image => visible(image) && image.complete && image.naturalWidth === 0)
        .map(image => ({ src: image.getAttribute('src'), alt: image.alt })),
      horizontalCandidates: Array.from(document.querySelectorAll('main h1, main h2, main button, main input, main table'))
        .filter(visible).filter(element => element.getBoundingClientRect().right > innerWidth + 1)
        .map(element => ({ tag: element.tagName, text: element.textContent?.trim().slice(0, 90), right: element.getBoundingClientRect().right })),
      headings: Array.from(document.querySelectorAll('main h1, main h2')).map(element => ({ text: element.textContent,
        width: element.getBoundingClientRect().width, fontSize: getComputedStyle(element).fontSize })),
    };
  });
  await info.attach(`${name}-layout`, { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
  await writeFile(info.outputPath(`${name}-layout.json`), JSON.stringify(measurements, null, 2));
  // Capture is characterization, not an auto-updated golden or an assertion that known overflow is acceptable.
  return measurements;
}

test('V01 CURRENT_BEHAVIOR five-stage workflow, shell and rendered visual capture', async ({ page }, info) => {
  const transport = await isolate(page);
  const appearance = info.project.name.endsWith('dark') ? 'dark' : 'light';
  await page.goto('/app/projects/demo/product');
  await expect(page.getByTestId('product-manual-mode')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance);
  const steps = page.getByTestId('generation-workflow').locator('aside button');
  await expect(steps).toHaveCount(5);
  await capture(page, info, '01-product-input');
  if (info.project.use.viewport!.width < 1024) {
    await page.getByRole('button', { name: 'Mở thanh điều hướng', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible(); await capture(page, info, '02-mobile-sheet');
    await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).not.toBeVisible();
  } else {
    await page.getByRole('button', { name: 'Thu gọn thanh điều hướng' }).click();
    await expect(page.getByRole('button', { name: 'Mở rộng thanh điều hướng' })).toBeVisible();
    await capture(page, info, '02-collapsed-sidebar');
    await page.getByRole('button', { name: 'Mở rộng thanh điều hướng' }).click();
  }
  const name = page.getByTestId('product-name'); await name.focus();
  await expect(name).toBeFocused(); await capture(page, info, '03-keyboard-focus');
  await page.getByTestId('product-manual-mode').hover(); await capture(page, info, '04-hover');
  await page.getByTestId('product-manual-mode').click(); await page.getByTestId('product-prefill').click();
  await expect(page.getByTestId('product-submit')).toBeVisible(); await capture(page, info, '05-manual-form');
  await page.goto('/app/projects/project-1/product?review=legacy');
  await expect(page.getByTestId('product-profile-heading')).toBeVisible(); await capture(page, info, '06-profile-review');
  await page.goto('/app/projects/project-1/creative-settings');
  await expect(page.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'); await capture(page, info, '07-setup');
  await page.goto('/app/projects/project-1/angles');
  await expect(page.getByTestId('angle-heading')).toBeVisible(); await capture(page, info, '08-angle-api');
  await page.goto('/app/projects/project-1/script');
  await expect(page.getByTestId('control-script-heading')).toBeVisible(); await capture(page, info, '09-real-script-entry');
  await page.goto('/app/projects/demo/script');
  await expect(page.getByRole('button', { name: 'Xem storyboard chi tiết' })).toBeVisible(); await capture(page, info, '09-script');
  await page.getByRole('button', { name: 'Xem storyboard chi tiết' }).click();
  await expect(page.getByRole('dialog')).toBeVisible(); await capture(page, info, '10-storyboard');
  await page.keyboard.press('Escape');
  await page.goto('/app/projects/project-1/variants');
  await expect(page.getByTestId('generation-unavailable')).toBeVisible(); await capture(page, info, '11-real-variants-unavailable');
  await page.goto('/app/projects/demo/variants');
  await expect(page.getByRole('heading', { name: 'So sánh biến thể' })).toBeVisible(); await capture(page, info, '11-variants');
  await page.getByTitle('Xem video preview').first().click();
  await expect(page.getByRole('dialog')).toBeVisible(); await capture(page, info, '12-variant-preview');
  expect(transport.writes).toEqual([]); expect(transport.unhandled).toEqual([]); expect(transport.errors).toEqual([]);
});

test('V02 CURRENT_BEHAVIOR safe error + loading/empty + reduced-motion capture', async ({ page }, info) => {
  const transport = await isolate(page); transport.setMode('error');
  await page.goto('/app/projects/project-1/product?review=legacy');
  await expect(page.getByText('Private raw SQL parser detail')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Thử tải lại/ })).toBeVisible(); await capture(page, info, '13-safe-error');
  transport.setMode('empty'); await page.goto('/app/projects/project-1/creative-settings');
  await expect(page.getByTestId('setup-heading')).toBeVisible(); await capture(page, info, '14-empty-setup');
  transport.setMode('loading'); await page.goto('/app/projects/project-1/product?review=legacy');
  await expect(page.locator('main .animate-spin').first()).toBeVisible(); await capture(page, info, '15-loading');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
  await capture(page, info, '16-reduced-motion');
  expect(transport.writes).toEqual([]); expect(transport.unhandled).toEqual([]); expect(transport.errors).toEqual([]);
});
