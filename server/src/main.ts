import { buildFastifyApp } from './fastify-app';
import { productIntelligenceProvider } from './integrations/ai/provider-factory';
import type { DatabaseContext } from './shared/database/client';
import { createDatabaseContext } from './shared/database/client';
import { PostgresFoundationRepository } from './shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from './shared/persistence/postgresProductProfileRepository';
import { PostgresCreativeSetupRepository } from './shared/persistence/postgresCreativeSetupRepository';
import { ProductProfileApplicationService } from './workflows/generate-product-profile/service';
import { CreativeSetupApplicationService } from './workflows/creative-setup/service';
import { CreativeAngleApplicationService } from './workflows/creative-angle/service';
import { PostgresCreativeAngleRepository } from './shared/persistence/postgresCreativeAngleRepository';
import { FakeCreativeAngleProvider } from './integrations/ai/creative-angle';
import type { IdentityVerifier } from './modules/auth/domain/identityVerifier';
import { DevIdentityVerifier } from './modules/auth/infrastructure/adapters/devIdentityVerifier';
import { SupabaseJwtVerifier } from './modules/auth/infrastructure/adapters/supabaseJwtVerifier';

export type BackendAuthConfig =
  | { mode: 'dev'; token: string; ownerId: string }
  | {
      mode: 'supabase';
      issuer: string;
      audience: string;
      jwksUrl: string;
      clockTolerance: number;
    };

export function parseAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
  options?: { allowInsecureHttpForTesting?: boolean },
): BackendAuthConfig {
  const mode = env.AUTH_MODE;
  if (!mode || (mode !== 'dev' && mode !== 'supabase')) {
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
  if (!issuer || typeof issuer !== 'string' || issuer.trim() === '') {
    throw new Error('SUPABASE_JWT_ISSUER is required when AUTH_MODE=supabase.');
  }
  let parsedIssuer: URL;
  try {
    parsedIssuer = new URL(issuer);
  } catch {
    throw new Error('SUPABASE_JWT_ISSUER must be a valid URL.');
  }

  const allowInsecure = options?.allowInsecureHttpForTesting === true;
  if (!allowInsecure && parsedIssuer.protocol !== 'https:') {
    throw new Error('SUPABASE_JWT_ISSUER must use HTTPS protocol in production mode.');
  }

  const audience = env.SUPABASE_JWT_AUDIENCE;
  if (!audience || typeof audience !== 'string' || audience.trim() === '') {
    throw new Error('SUPABASE_JWT_AUDIENCE is required when AUTH_MODE=supabase.');
  }

  let jwksUrl = env.SUPABASE_JWKS_URL;
  let parsedJwks: URL;
  if (jwksUrl) {
    try {
      parsedJwks = new URL(jwksUrl);
    } catch {
      throw new Error('SUPABASE_JWKS_URL must be a valid URL.');
    }
  } else {
    jwksUrl = `${issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
    try {
      parsedJwks = new URL(jwksUrl);
    } catch {
      throw new Error('SUPABASE_JWKS_URL must be a valid URL.');
    }
  }

  if (!allowInsecure && parsedJwks.protocol !== 'https:') {
    throw new Error('SUPABASE_JWKS_URL must use HTTPS protocol in production mode.');
  }

  if (parsedJwks.origin !== parsedIssuer.origin) {
    throw new Error('SUPABASE_JWKS_URL origin must match SUPABASE_JWT_ISSUER origin.');
  }

  const rawTolerance = env.AUTH_CLOCK_TOLERANCE_SECONDS ?? '5';
  const clockTolerance = Number(rawTolerance);
  if (!Number.isInteger(clockTolerance) || clockTolerance < 0 || clockTolerance > 5) {
    throw new Error('AUTH_CLOCK_TOLERANCE_SECONDS must be a finite integer between 0 and 5.');
  }

  return {
    mode: 'supabase',
    issuer,
    audience,
    jwksUrl,
    clockTolerance,
  };
}
export interface ComposeAppOptions {
  env?: NodeJS.ProcessEnv;
  database?: DatabaseContext;
  verifier?: IdentityVerifier;
  logger?: boolean | Record<string, unknown>;
  onPoolError?: (error: Error) => void;
  allowInsecureHttpForTesting?: boolean;
}

export async function composeApp(options?: ComposeAppOptions) {
  const env = options?.env ?? process.env;
  const authConfig = parseAuthConfig(env, { allowInsecureHttpForTesting: options?.allowInsecureHttpForTesting });

  let verifier = options?.verifier;
  if (!verifier) {
    if (authConfig.mode === 'supabase') {
      verifier = new SupabaseJwtVerifier({
        jwksUrl: authConfig.jwksUrl,
        issuer: authConfig.issuer,
        audience: authConfig.audience,
        clockTolerance: authConfig.clockTolerance,
      });
    } else {
      verifier = new DevIdentityVerifier(new Map([[authConfig.token, authConfig.ownerId]]));
    }
  }

  const database = options?.database ?? createDatabaseContext(undefined, options?.onPoolError);
  await database.check();

  const foundation = new PostgresFoundationRepository(database.db);
  if (authConfig.mode === 'dev') {
    if (!await foundation.findUser(authConfig.ownerId)) {
      await foundation.createUser({ id: authConfig.ownerId, email: 'local-developer@recut.invalid', fullName: 'Local ReCut Developer' });
    }
  }

  const repository = new PostgresProductProfileRepository(database.db);
  const service = new ProductProfileApplicationService(foundation, repository, productIntelligenceProvider());
  const creativeSetupRepository = new PostgresCreativeSetupRepository(database.db);
  const creativeSetupService = new CreativeSetupApplicationService(foundation, creativeSetupRepository);
  const creativeAngleService = new CreativeAngleApplicationService(new PostgresCreativeAngleRepository(database.db), new FakeCreativeAngleProvider());

  const app = buildFastifyApp(
    { productProfile: service, creativeSetup: creativeSetupService, creativeAngle: creativeAngleService },
    { verifier, mode: authConfig.mode, userRepository: foundation },
    options?.logger ?? true,
  );

  return {
    app,
    authConfig,
    database,
    foundation,
    verifier,
    service,
    creativeSetupService,
    creativeAngleService,
  };
}

const isMain = Boolean(process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('server/src/main.ts'));

if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT.');

  let reportPoolError = (error: Error) => {
    process.stderr.write(`${JSON.stringify({
      level: 'error', event: 'postgres_pool_error', errorClass: error.name, message: error.message,
    })}\n`);
  };

  const { app, database, service, creativeAngleService } = await composeApp({
    onPoolError: (error) => reportPoolError(error),
  });

  reportPoolError = (error) => app.log.error({ err: error, event: 'postgres_pool_error' }, 'unexpected PostgreSQL pool failure');
  await service.recoverInterruptedJobs();
  await creativeAngleService.recoverInterruptedJobs();
  let active: Promise<unknown> = Promise.resolve();
  let workerBusy = false;
  const timer = setInterval(() => {
    if (workerBusy) return;
    workerBusy = true;
    active = Promise.allSettled([service.processNext(), creativeAngleService.processNext()])
      .then(results => {
        results.forEach((result, index) => {
          if (result.status === 'rejected') app.log.error({ err: result.reason,
            jobType: index === 0 ? 'PRODUCT_PROFILE' : 'CREATIVE_ANGLE', event: 'worker_iteration_failed' },
          'Generation worker iteration failed');
        });
      })
      .finally(() => { workerBusy = false; });
  }, 250);
  await app.listen({ port, host: '127.0.0.1' });
  let shuttingDown = false;
  const close = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(timer);
    await app.close();
    await active;
    await database.close();
  };
  process.on('SIGINT', () => { void close(); });
  process.on('SIGTERM', () => { void close(); });
}
