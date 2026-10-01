import { defineConfig } from '@playwright/test';

const developmentToken = 'recut-e2e-local-token-2026';
const frontendPort = Number(process.env.RECUT_E2E_FRONTEND_PORT ?? 5173);
if (!Number.isInteger(frontendPort) || frontendPort < 1 || frontendPort > 65535) throw new Error('Invalid E2E frontend port.');

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${frontendPort}`,
    browserName: 'chromium',
    channel: 'chrome',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npm run dev:server',
      url: 'http://127.0.0.1:3001/api/v1/health',
      timeout: 60_000,
      reuseExistingServer: false,
      env: { ...process.env, RECUT_DEV_TOKEN: developmentToken, PORT: '3001' },
    },
    {
      command: `npm run preview -- --host 127.0.0.1 --port ${frontendPort} --strictPort`,
      url: `http://127.0.0.1:${frontendPort}`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { ...process.env, RECUT_DEV_TOKEN: developmentToken },
    },
  ],
});
