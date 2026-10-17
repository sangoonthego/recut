import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { parseAuthConfig } from '../server/src/main';

describe('ReCut Backend Auth Configuration & Composition Suite', () => {
  const repoRoot = resolve('.');

  // Helper to run main.ts in child process with specific env and immediate exit target
  function runMainWithEnv(customEnv: Record<string, string | undefined>) {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      // Point DATABASE_URL to an invalid unreachable host to guarantee failure if DB is reached
      DATABASE_URL: 'postgresql://fake_user:fake_pass@127.0.0.1:54329/fake_db',
      PORT: '3001',
      ...customEnv,
    };
    // Delete any keys explicitly set to undefined
    for (const key of Object.keys(customEnv)) {
      if (customEnv[key] === undefined) {
        delete env[key];
      }
    }

    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'server/src/main.ts'],
      {
        cwd: repoRoot,
        env,
        encoding: 'utf8',
        timeout: 25_000,
      },
    );

    return {
      status: result.status,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
    };
  }

  // AUTH-BE-02-TC-004: Explicit AUTH_MODE enforcement
  it('AUTH-BE-02-TC-004: AUTH_MODE must be explicit ("dev" | "supabase") and fail before DB/listen when unset, empty, or misspelled', () => {
    // 4a: AUTH_MODE is unset (even with RECUT_DEV_TOKEN present)
    const resUnset = runMainWithEnv({
      AUTH_MODE: undefined,
      RECUT_DEV_TOKEN: 'dev-token-that-has-more-than-24-characters',
    });
    assert.notEqual(resUnset.status, 0, 'Unset AUTH_MODE must fail process exit');
    assert.match(
      resUnset.stderr,
      /AUTH_MODE.*explicit|AUTH_MODE is required/i,
      'Error message must indicate AUTH_MODE is required / explicit',
    );
    // Crucial check: must NOT have reached PostgreSQL connection
    assert.doesNotMatch(resUnset.stderr, /postgres_pool_error|ECONNREFUSED/i, 'Must fail before attempting DB connection');

    // 4b: AUTH_MODE is empty string
    const resEmpty = runMainWithEnv({
      AUTH_MODE: '',
      RECUT_DEV_TOKEN: 'dev-token-that-has-more-than-24-characters',
    });
    assert.notEqual(resEmpty.status, 0);
    assert.match(resEmpty.stderr, /AUTH_MODE/i);
    assert.doesNotMatch(resEmpty.stderr, /postgres_pool_error|ECONNREFUSED/i);

    // 4c: AUTH_MODE is misspelled or mixed-case
    for (const invalidMode of ['Supabase', 'DEV', 'development', 'production', 'supabase-dev']) {
      const resMisspelled = runMainWithEnv({
        AUTH_MODE: invalidMode,
        RECUT_DEV_TOKEN: 'dev-token-that-has-more-than-24-characters',
      });
      assert.notEqual(resMisspelled.status, 0, `AUTH_MODE="${invalidMode}" must fail`);
      assert.match(resMisspelled.stderr, /AUTH_MODE/i);
      assert.doesNotMatch(resMisspelled.stderr, /postgres_pool_error|ECONNREFUSED/i);
    }
  });

  // AUTH-BE-02-TC-005: Supabase configuration validation
  it('AUTH-BE-02-TC-005: Supabase mode with absent issuer/audience, invalid JWKS URI, or invalid tolerance fails before DB/listen', () => {
    // 5a: Missing issuer
    const resNoIssuer = runMainWithEnv({
      AUTH_MODE: 'supabase',
      SUPABASE_JWT_ISSUER: undefined,
      SUPABASE_JWT_AUDIENCE: 'authenticated',
    });
    assert.notEqual(resNoIssuer.status, 0);
    assert.match(resNoIssuer.stderr, /SUPABASE_JWT_ISSUER/i);
    assert.doesNotMatch(resNoIssuer.stderr, /postgres_pool_error|ECONNREFUSED/i);

    // 5b: Missing audience (cannot default silently)
    const resNoAudience = runMainWithEnv({
      AUTH_MODE: 'supabase',
      SUPABASE_JWT_ISSUER: 'https://example.supabase.co/auth/v1',
      SUPABASE_JWT_AUDIENCE: undefined,
    });
    assert.notEqual(resNoAudience.status, 0, 'Missing SUPABASE_JWT_AUDIENCE must fail exit');
    assert.match(resNoAudience.stderr, /SUPABASE_JWT_AUDIENCE/i);
    assert.doesNotMatch(resNoAudience.stderr, /postgres_pool_error|ECONNREFUSED/i);

    // 5c: Invalid tolerance (NaN, negative, fractional, > 5)
    for (const badTolerance of ['abc', '-1', '1.5', '6', '10', 'Infinity']) {
      const resBadTol = runMainWithEnv({
        AUTH_MODE: 'supabase',
        SUPABASE_JWT_ISSUER: 'https://example.supabase.co/auth/v1',
        SUPABASE_JWT_AUDIENCE: 'authenticated',
        AUTH_CLOCK_TOLERANCE_SECONDS: badTolerance,
      });
      assert.notEqual(resBadTol.status, 0, `Tolerance "${badTolerance}" must fail exit`);
      assert.match(resBadTol.stderr, /AUTH_CLOCK_TOLERANCE_SECONDS/i);
      assert.doesNotMatch(resBadTol.stderr, /postgres_pool_error|ECONNREFUSED/i);
    }

    // 5d: HTTP issuer rejected in real mode
    const resHttpIssuer = runMainWithEnv({
      AUTH_MODE: 'supabase',
      NODE_ENV: 'production',
      SUPABASE_JWT_ISSUER: 'http://example.supabase.co/auth/v1',
      SUPABASE_JWT_AUDIENCE: 'authenticated',
    });
    assert.notEqual(resHttpIssuer.status, 0, 'HTTP issuer in production mode must fail');
    assert.match(resHttpIssuer.stderr, /HTTPS/i);
    assert.doesNotMatch(resHttpIssuer.stderr, /postgres_pool_error|ECONNREFUSED/i);

    // 5e: HTTP JWKS rejected in real mode
    const resHttpJwks = runMainWithEnv({
      AUTH_MODE: 'supabase',
      NODE_ENV: 'production',
      SUPABASE_JWT_ISSUER: 'https://example.supabase.co/auth/v1',
      SUPABASE_JWT_AUDIENCE: 'authenticated',
      SUPABASE_JWKS_URL: 'http://example.supabase.co/auth/v1/.well-known/jwks.json',
    });
    assert.notEqual(resHttpJwks.status, 0, 'HTTP JWKS in production mode must fail');
    assert.match(resHttpJwks.stderr, /HTTPS/i);
    assert.doesNotMatch(resHttpJwks.stderr, /postgres_pool_error|ECONNREFUSED/i);

    // 5f: Cross-origin JWKS rejected
    const resCrossOriginJwks = runMainWithEnv({
      AUTH_MODE: 'supabase',
      NODE_ENV: 'production',
      SUPABASE_JWT_ISSUER: 'https://example.supabase.co/auth/v1',
      SUPABASE_JWT_AUDIENCE: 'authenticated',
      SUPABASE_JWKS_URL: 'https://attacker.evil.com/jwks.json',
    });
    assert.notEqual(resCrossOriginJwks.status, 0, 'Cross-origin JWKS must fail');
    assert.match(resCrossOriginJwks.stderr, /origin must match/i);
    assert.doesNotMatch(resCrossOriginJwks.stderr, /postgres_pool_error|ECONNREFUSED/i);
  });

  // Group B1 — Configuration trust unit tests
  it('Group B1: parseAuthConfig strictly validates URLs, HTTPS, origin equality, and tolerance bounds 0-5', () => {
    const baseValid = {
      AUTH_MODE: 'supabase',
      NODE_ENV: 'production',
      SUPABASE_JWT_ISSUER: 'https://project.supabase.co/auth/v1',
      SUPABASE_JWT_AUDIENCE: 'authenticated',
      AUTH_CLOCK_TOLERANCE_SECONDS: '5',
    };

    // 1. Valid HTTPS same-origin configuration accepted
    const validConfig = parseAuthConfig(baseValid);
    assert.equal(validConfig.mode, 'supabase');
    if (validConfig.mode === 'supabase') {
      assert.equal(validConfig.issuer, 'https://project.supabase.co/auth/v1');
      assert.equal(validConfig.audience, 'authenticated');
      assert.equal(validConfig.jwksUrl, 'https://project.supabase.co/auth/v1/.well-known/jwks.json');
      assert.equal(validConfig.clockTolerance, 5);
    }

    // 2. Tolerance 0 to 5 accepted
    for (let tol = 0; tol <= 5; tol++) {
      const cfg = parseAuthConfig({ ...baseValid, AUTH_CLOCK_TOLERANCE_SECONDS: String(tol) });
      if (cfg.mode === 'supabase') {
        assert.equal(cfg.clockTolerance, tol);
      }
    }

    // 3. Tolerance > 5 rejected
    for (const badTol of ['6', '7', '10', '100']) {
      assert.throws(
        () => parseAuthConfig({ ...baseValid, AUTH_CLOCK_TOLERANCE_SECONDS: badTol }),
        /AUTH_CLOCK_TOLERANCE_SECONDS must be a finite integer between 0 and 5/i,
      );
    }

    // 4. Invalid URLs rejected
    assert.throws(
      () => parseAuthConfig({ ...baseValid, SUPABASE_JWT_ISSUER: 'not-a-valid-url' }),
      /SUPABASE_JWT_ISSUER must be a valid URL/i,
    );
    assert.throws(
      () => parseAuthConfig({ ...baseValid, SUPABASE_JWKS_URL: 'also-not-a-url' }),
      /SUPABASE_JWKS_URL must be a valid URL/i,
    );

    // 5. HTTP issuer rejected in real mode
    assert.throws(
      () => parseAuthConfig({ ...baseValid, SUPABASE_JWT_ISSUER: 'http://project.supabase.co/auth/v1' }),
      /SUPABASE_JWT_ISSUER must use HTTPS protocol/i,
    );
    assert.throws(
      () => parseAuthConfig({ ...baseValid, NODE_ENV: 'test', SUPABASE_JWT_ISSUER: 'http://project.supabase.co/auth/v1' }),
      /SUPABASE_JWT_ISSUER must use HTTPS protocol/i,
      'NODE_ENV=test alone must not disable the Supabase HTTPS policy',
    );

    // 6. HTTP JWKS rejected in real mode
    assert.throws(
      () =>
        parseAuthConfig({
          ...baseValid,
          SUPABASE_JWKS_URL: 'http://project.supabase.co/auth/v1/.well-known/jwks.json',
        }),
      /SUPABASE_JWKS_URL must use HTTPS protocol/i,
    );
    assert.throws(
      () => parseAuthConfig({
        ...baseValid,
        NODE_ENV: 'test',
        SUPABASE_JWKS_URL: 'http://project.supabase.co/auth/v1/.well-known/jwks.json',
      }),
      /SUPABASE_JWKS_URL must use HTTPS protocol/i,
      'NODE_ENV=test alone must not disable the JWKS HTTPS policy',
    );

    // 7. Cross-origin JWKS rejected
    assert.throws(
      () =>
        parseAuthConfig({
          ...baseValid,
          SUPABASE_JWKS_URL: 'https://attacker.evil.com/auth/v1/.well-known/jwks.json',
        }),
      /origin must match/i,
    );

    // 8. Testing bypass option allowInsecureHttpForTesting
    const insecureTestingConfig = parseAuthConfig(
      {
        AUTH_MODE: 'supabase',
        NODE_ENV: 'production',
        SUPABASE_JWT_ISSUER: 'http://127.0.0.1:8080/auth/v1',
        SUPABASE_JWT_AUDIENCE: 'authenticated',
      },
      { allowInsecureHttpForTesting: true },
    );
    assert.equal(insecureTestingConfig.mode, 'supabase');
  });
});
