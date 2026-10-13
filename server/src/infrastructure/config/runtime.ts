export interface RuntimeConfig {
  token: string;
  port: number;
  ownerId: string;
}

/** Read only when explicitly bootstrapping; importing factories never reads config. */
export function runtimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const token = env.RECUT_DEV_TOKEN;
  if (!token || token.length < 24) throw new Error('Set RECUT_DEV_TOKEN (at least 24 characters). Never use a VITE_ secret.');
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  return { token, port, ownerId: '00000000-0000-4000-8000-000000000001' };
}
