import { defineConfig } from '@playwright/test';
import baseline from './baseline.config';

export default defineConfig({
  ...baseline,
  testMatch: 'admin-design-ai.browser.ts',
});
