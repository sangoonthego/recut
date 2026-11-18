import { defineConfig } from '@playwright/test';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const key = createHash('sha256').update(fileURLToPath(new URL('../..', import.meta.url))).digest('hex').slice(0, 16);
export default defineConfig({
  testDir: '.', testMatch: ['control-script.spec.ts', 'project-list-real.spec.ts', 'product-profile.spec.ts',
    'creative-setup.spec.ts', 'creative-angle.spec.ts', 'generation-guards.spec.ts'], workers: 1,
  timeout: 120_000, expect: { timeout: 15_000 }, reporter: [['list']],
  outputDir: join(tmpdir(), 'recut-script-e2e', key),
  globalTeardown: './control-script-teardown.ts',
  use: { baseURL: 'http://127.0.0.1:4177', browserName: 'chromium', channel: 'chrome', headless: true,
    launchOptions: { args: ['--disable-gpu'] },
    screenshot: 'only-on-failure', trace: 'retain-on-failure', reducedMotion: 'reduce' },
  projects: [
    { name: '375-dark', use: { viewport: { width: 375, height: 812 }, colorScheme: 'dark' } },
    { name: '1440-light', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' } },
  ],
  webServer: { command: 'node --import tsx tests/e2e/control-script-server.ts',
    url: 'http://127.0.0.1:4177/__e2e/identity', cwd: fileURLToPath(new URL('../..', import.meta.url)),
    reuseExistingServer: false, timeout: 180_000 },
});
