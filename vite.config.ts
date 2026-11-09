import path from 'path';
import { randomUUID } from 'node:crypto';
import react from '@vitejs/plugin-react';
import { reactSourceLocator } from 'vite-plugin-react-source-locator';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';

export function createApiProxyOptions(devToken: string | undefined, authMode?: string): ProxyOptions {
  return {
    target: 'http://127.0.0.1:3001',
    changeOrigin: true,
    configure(proxy) {
      proxy.on('proxyReq', (request) => {
        if (authMode === 'dev' && devToken && !request.hasHeader('authorization')) request.setHeader('Authorization', `Bearer ${devToken}`);
      });
      proxy.on('error', (_error, _request, response) => {
        if (!('writeHead' in response) || response.headersSent || response.writableEnded) return;
        const requestId = randomUUID();
        const payload = JSON.stringify({
          code: 'SERVER_UNAVAILABLE',
          message: 'Service temporarily unavailable.',
          details: {},
          requestId,
          retryable: true,
        });
        response.writeHead(503, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(payload),
          'Cache-Control': 'no-store',
          'X-Request-Id': requestId,
        });
        response.end(payload);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const devToken = process.env.RECUT_DEV_TOKEN ?? env.RECUT_DEV_TOKEN;
  const authMode = process.env.VITE_AUTH_MODE ?? env.VITE_AUTH_MODE;
  return ({
  plugins: [reactSourceLocator({ includeComponents: true }), react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': createApiProxyOptions(devToken, authMode),
    },
  },
  preview: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': createApiProxyOptions(devToken, authMode),
    },
  },
});
});
