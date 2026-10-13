import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Unit tests use mocked public transport, never local DB/provider credentials.
  envDir: path.resolve(__dirname, 'tests/frontend'),
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  test: {
    maxWorkers: 1,
    environment: 'jsdom',
    setupFiles: ['./tests/frontend/setup.ts'],
    include: ['tests/frontend/**/*.test.ts?(x)'],
    restoreMocks: true,
  },
});
