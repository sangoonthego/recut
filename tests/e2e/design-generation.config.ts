import { defineConfig } from '@playwright/test';
import baseline from './baseline.config';

const server = baseline.webServer;
if (!server || Array.isArray(server)) throw new Error('Expected one isolated FE server.');

export default defineConfig({
  ...baseline,
  testMatch: 'design-generation.browser.ts',
  projects: [
    ...(baseline.projects ?? []),
    { name: '1366-light', use: { viewport: { width: 1366, height: 768 }, colorScheme: 'light' } },
  ],
  webServer: { ...server, env: { RECUT_TEST_DESIGN_API: '1' } },
});
