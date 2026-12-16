import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Disposable UI artifacts are external to every checkout, never authoritative task metadata.
const checkoutKey = createHash('sha256').update(fileURLToPath(new URL('../..', import.meta.url))).digest('hex').slice(0, 24);

export default defineConfig({
  testDir: '.', testMatch: ['frontend-baseline.spec.ts', 'remediation.spec.ts', 'project-list.spec.ts', 'product-recovery.spec.ts', 'product-media.spec.ts'], workers: 1,
  timeout: 120_000, expect: { timeout: 10_000 },
  outputDir: join(tmpdir(), 'recut-ui-evidence', checkoutKey),
  globalTeardown: './baseline-teardown.ts',
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4175', channel: 'chrome', headless: true,
    screenshot: 'only-on-failure', trace: 'retain-on-failure', reducedMotion: 'reduce' },
  projects: [375, 768, 1440, 1920, 2560].flatMap((width, index) => ['light', 'dark'].map(appearance => ({
    name: `${width}-${appearance}`,
    use: { viewport: { width, height: [812, 1024, 900, 1080, 1440][index] }, colorScheme: appearance as 'light' | 'dark' },
  }))),
  webServer: { command: 'node --import tsx tests/e2e/baseline-server.ts', url: 'http://127.0.0.1:4175',
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    reuseExistingServer: false, timeout: 60_000 },
});
