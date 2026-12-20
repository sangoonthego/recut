import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build, preview } from 'vite';

const provider = 'https://recut-auth-test.invalid';
const protectedPath = '/app/settings?entry=bookmark';
const profile = { id: '00000000-0000-4000-8000-000000000501', email: 'fixture@example.invalid',
  fullName: 'Auth Fixture', role: 'marketer', status: 'active' };
const session = { access_token: 'fixture-access-token', refresh_token: 'fixture-refresh-token', expires_in: 900,
  token_type: 'bearer', user: { id: profile.id, email: profile.email } };

test('PKCE session survives same-origin reload, browser close and frontend relaunch', async ({ viewport, colorScheme }) => {
  const temporary = await mkdtemp(join(tmpdir(), 'recut-auth-persistence-'));
  const outDir = join(temporary, 'dist');
  const startFrontend = () => preview({ configFile: false, envFile: false,
    build: { outDir }, preview: { host: '127.0.0.1', port: 4198, strictPort: true } });

  let frontend: Awaited<ReturnType<typeof startFrontend>> | undefined;
  let context: BrowserContext | undefined;
  let backendAvailable = true;
  let exchanges = 0;
  let authorizedRequests = 0;
  let refreshedRequests = 0;
  let logouts = 0;
  try {
    await build({
      configFile: false, envFile: false, plugins: [react()], resolve: { alias: { '@': resolve('src') } },
      define: {
        'import.meta.env.VITE_AUTH_MODE': JSON.stringify('supabase'),
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(provider),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('sb_publishable_fixture'),
      },
      build: { outDir, minify: false, reportCompressedSize: false },
      logLevel: 'error',
    });
    frontend = await startFrontend();
    const address = frontend.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Fixture frontend has no TCP address.');
    const origin = `http://127.0.0.1:${address.port}`;
    const alternateOrigin = `http://localhost:${address.port}`;
    const refreshedSession = { ...session, access_token: 'fixture-refreshed-access-token' };
    const installFixtures = async (browserContext: BrowserContext) => {
      await browserContext.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === provider) {
          if (url.pathname === '/auth/v1/authorize') {
            const callback = new URL(url.searchParams.get('redirect_to') ?? '');
            if (callback.origin !== origin) throw new Error('Unexpected callback origin.');
            callback.searchParams.set('code', 'fixture-code');
            return route.fulfill({ status: 302, headers: { location: callback.toString() } });
          }
          if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
            exchanges += 1;
            return route.fulfill({ json: session });
          }
          if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
            return route.fulfill({ json: refreshedSession });
          }
          if (url.pathname === '/auth/v1/logout') {
            logouts += 1;
            return route.fulfill({ status: 204 });
          }
          return route.abort();
        }
        if (url.origin !== origin && url.origin !== alternateOrigin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (request.method() !== 'GET' || url.pathname !== '/api/v1/me') return route.abort();
        const bearer = request.headers().authorization;
        if (bearer === `Bearer ${refreshedSession.access_token}`) refreshedRequests += 1;
        else if (bearer !== `Bearer ${session.access_token}`) return route.fulfill({ status: 401 });
        authorizedRequests += 1;
        if (!backendAvailable) return route.fulfill({ status: 503, json: { code: 'SERVER_UNAVAILABLE', retryable: true } });
        return route.fulfill({ json: profile });
      });
    };
    const launchProfile = async () => {
      const browserContext = await chromium.launchPersistentContext(join(temporary, 'chrome'), {
        channel: 'chrome', viewport, colorScheme, serviceWorkers: 'block', reducedMotion: 'reduce',
      });
      await installFixtures(browserContext);
      return browserContext;
    };

    context = await launchProfile();
    let page = context.pages()[0];
    await page.goto(origin + protectedPath);
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await expect(page).toHaveURL(origin + protectedPath);
    await expect(page.getByText('Đã đăng nhập', { exact: true })).toBeVisible();
    expect(exchanges).toBe(1);

    const requestsBeforeReload = authorizedRequests;
    await page.reload();
    await expect(page).toHaveURL(origin + protectedPath);
    await expect.poll(() => authorizedRequests).toBeGreaterThan(requestsBeforeReload);
    await page.close();
    page = await context.newPage();
    await page.goto(origin + protectedPath);
    await expect(page.getByText('Đã đăng nhập', { exact: true })).toBeVisible();

    await context.close();
    context = undefined;
    await frontend.close();
    frontend = await startFrontend();
    context = await launchProfile();
    page = context.pages()[0];
    backendAvailable = false;
    await page.goto(origin + protectedPath);
    await expect(page.getByRole('alert').filter({ hasText: 'Máy chủ tạm thời chưa sẵn sàng' })).toBeVisible();
    await expect(page).toHaveURL(origin + protectedPath);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    backendAvailable = true;
    await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
    await expect(page.getByText('Đã đăng nhập', { exact: true })).toBeVisible();

    await page.clock.setFixedTime(Date.now() + 20 * 60_000);
    await page.reload();
    await expect.poll(() => refreshedRequests).toBeGreaterThan(0);
    await expect(page).toHaveURL(origin + protectedPath);
    expect(exchanges).toBe(1);

    const alternate = await context.newPage();
    await alternate.goto(alternateOrigin + protectedPath);
    await expect(alternate.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await alternate.close();

    const isolated = await chromium.launch({ channel: 'chrome' });
    try {
      const fresh = await isolated.newContext({ serviceWorkers: 'block' });
      await installFixtures(fresh);
      const freshPage = await fresh.newPage();
      await freshPage.goto(origin + protectedPath);
      await expect(freshPage.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    } finally { await isolated.close(); }

    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    expect(logouts).toBe(1);
    await page.goto(origin + protectedPath);
    await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  } finally {
    await context?.close();
    await frontend?.close();
    await rm(temporary, { recursive: true, force: true });
  }
});
