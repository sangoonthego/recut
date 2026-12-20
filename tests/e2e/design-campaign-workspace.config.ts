import { defineConfig } from '@playwright/test';
import design from './design-generation.config';

const server = design.webServer;
if (!server || Array.isArray(server)) throw new Error('Expected one local frontend server.');

export default defineConfig({
  ...design,
  testMatch: 'design-campaign-workspace.browser.ts',
  projects: design.projects?.filter(project => [
    '375-light', '375-dark', '768-light', '768-dark', '1440-light', '1440-dark', '1920-light', '1920-dark',
  ].includes(project.name ?? '')),
  webServer: { ...server, env: { ...server.env, RECUT_TEST_DESIGN_WORKSPACE: '1' } },
});
