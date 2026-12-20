import os from 'node:os';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

// Opt-in frontend-only harness. Never load the runtime Vite config/.env or its BE proxy.
const server = await createServer({
  configFile: false, envFile: false,
  cacheDir: path.join(os.tmpdir(), 'recut-baseline-vite-cache'),
  plugins: [react(), {
    name: 'baseline-closed-transport',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url === '/__baseline/identity') {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ purpose: 'FE-BASELINE-01', pid: process.pid }));
          return;
        }
        if (!request.url?.startsWith('/api/')) return next();
        response.statusCode = 503;
        response.setHeader('Content-Type', 'application/json');
        response.end(JSON.stringify({ code: 'BASELINE_UNMOCKED_REQUEST', message: 'Test transport not installed',
          details: {}, requestId: 'baseline-request', retryable: false }));
      });
    },
  }],
  resolve: { alias: { '@': path.resolve('src') } },
  define: {
    'import.meta.env.VITE_AUTH_MODE': JSON.stringify('dev'),
    'import.meta.env.VITE_RECUT_DESIGN_WORKSPACE_ENABLED': JSON.stringify(process.env.RECUT_TEST_DESIGN_WORKSPACE === '1' ? 'true' : 'false'),
    'import.meta.env.VITE_RECUT_DESIGN_GENERATION_MODE': JSON.stringify(
      process.env.RECUT_TEST_DESIGN_API === '1' ? 'backend' : 'mock',
    ),
  },
  server: {
    host: '127.0.0.1',
    port: 4175,
    strictPort: true,
    hmr: false,
    watch: { ignored: ['**/ai/**', '**/server/**', '**/database/**', '**/tests/**', '**/dist/**'] },
  },
});
await server.listen();
console.log('Isolated frontend baseline server: http://127.0.0.1:4175 (no backend/proxy/env files)');
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => {
  if (server.httpServer && 'closeAllConnections' in server.httpServer) server.httpServer.closeAllConnections();
  void server.close().then(() => process.exit(0));
  // Isolated Windows harness must not leave a watcher/keepalive hanging during runner teardown.
  setTimeout(() => process.exit(0), 2000).unref();
});
