/** The frozen Auth v2 policy is parsed before any database or listener is acquired. */
export type BackendAuthConfig =
  | { mode: 'dev'; token: string; ownerId: string }
  | { mode: 'supabase'; issuer: string; audience: string; jwksUrl: string; clockTolerance: number };

export type RuntimeConfig = BackendAuthConfig & { port: number };

export function parseAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
  options?: { allowInsecureHttpForTesting?: boolean },
): BackendAuthConfig {
  const mode = env.AUTH_MODE;
  if (mode !== 'dev' && mode !== 'supabase') {
    throw new Error('AUTH_MODE is required and must be explicitly set to "dev" or "supabase".');
  }

  if (mode === 'dev') {
    const token = env.RECUT_DEV_TOKEN;
    if (!token || token.length < 24) {
      throw new Error('Set RECUT_DEV_TOKEN (at least 24 characters). Never use a VITE_ secret.');
    }
    return { mode: 'dev', token, ownerId: '00000000-0000-4000-8000-000000000001' };
  }

  const issuer = env.SUPABASE_JWT_ISSUER;
  if (!issuer || issuer.trim() === '') throw new Error('SUPABASE_JWT_ISSUER is required when AUTH_MODE=supabase.');
  let parsedIssuer: URL;
  try { parsedIssuer = new URL(issuer); }
  catch { throw new Error('SUPABASE_JWT_ISSUER must be a valid URL.'); }

  const allowInsecure = options?.allowInsecureHttpForTesting === true;
  if (!allowInsecure && parsedIssuer.protocol !== 'https:') {
    throw new Error('SUPABASE_JWT_ISSUER must use HTTPS protocol in production mode.');
  }

  const audience = env.SUPABASE_JWT_AUDIENCE;
  if (!audience || audience.trim() === '') throw new Error('SUPABASE_JWT_AUDIENCE is required when AUTH_MODE=supabase.');

  let jwksUrl = env.SUPABASE_JWKS_URL;
  let parsedJwks: URL;
  if (jwksUrl) {
    try { parsedJwks = new URL(jwksUrl); }
    catch { throw new Error('SUPABASE_JWKS_URL must be a valid URL.'); }
  } else {
    jwksUrl = `${issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
    try { parsedJwks = new URL(jwksUrl); }
    catch { throw new Error('SUPABASE_JWKS_URL must be a valid URL.'); }
  }
  if (!allowInsecure && parsedJwks.protocol !== 'https:') {
    throw new Error('SUPABASE_JWKS_URL must use HTTPS protocol in production mode.');
  }
  if (parsedJwks.origin !== parsedIssuer.origin) {
    throw new Error('SUPABASE_JWKS_URL origin must match SUPABASE_JWT_ISSUER origin.');
  }

  const clockTolerance = Number(env.AUTH_CLOCK_TOLERANCE_SECONDS ?? '5');
  if (!Number.isInteger(clockTolerance) || clockTolerance < 0 || clockTolerance > 5) {
    throw new Error('AUTH_CLOCK_TOLERANCE_SECONDS must be a finite integer between 0 and 5.');
  }
  return { mode: 'supabase', issuer, audience, jwksUrl, clockTolerance };
}

/** Read only when explicitly bootstrapping; importing factories never reads config. */
export function runtimeConfig(
  env: NodeJS.ProcessEnv = process.env,
  options?: { allowInsecureHttpForTesting?: boolean },
): RuntimeConfig {
  const auth = parseAuthConfig(env, options);
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');
  return { ...auth, port };
}
