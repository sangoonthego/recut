import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  testDir: '.', testMatch: 'qwen-live.spec.ts', workers: 1, retries: 0,
  timeout: 300_000, expect: { timeout: 15_000 }, reporter: [['list']],
  outputDir: join(tmpdir(), 'recut-qwen-live-e2e-artifacts'),
  globalTeardown: './qwen-live-teardown.ts',
  use: { baseURL: 'http://127.0.0.1:4183', browserName: 'chromium', channel: 'chrome', headless: true,
    viewport: { width: 1440, height: 900 }, screenshot: 'off', trace: 'off', reducedMotion: 'reduce' },
  webServer: { command: 'node --import tsx tests/e2e/qwen-live-server.ts',
    url: 'http://127.0.0.1:4183/__e2e/identity', cwd: fileURLToPath(new URL('../..', import.meta.url)),
    reuseExistingServer: false, timeout: 180_000 },
});
