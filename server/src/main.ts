import { startBackend } from './app/bootstrap/start-backend';

// Keep the existing test/consumer entry points while production uses the same assembly path.
export { composeApp } from './app/bootstrap/start-backend';
export type { ComposeAppOptions } from './app/bootstrap/start-backend';
export { parseAuthConfig } from './infrastructure/config/runtime';
export type { BackendAuthConfig } from './infrastructure/config/runtime';

const isMain = Boolean(process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('server/src/main.ts'));
if (isMain) await startBackend();
