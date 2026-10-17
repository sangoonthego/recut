import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, it, mock } from 'node:test';
import * as jose from 'jose';
import { validateContract } from '../contracts/runtime';
import { buildFastifyApp, type UserProvisioner } from '../server/src/fastify-app';
import { AppError } from '../server/src/shared/errors';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';

// Interface definitions per architect_guidelines.md §3
export interface VerifiedPrincipal {
  readonly subject: string;
  readonly issuerEmail?: string;
}

export type VerificationResult =
  | { readonly kind: 'verified'; readonly principal: VerifiedPrincipal }
  | { readonly kind: 'invalid'; readonly reason?: string }
  | { readonly kind: 'unavailable'; readonly reason?: string };

export interface IdentityVerifier {
  verify(accessToken: string): Promise<VerificationResult>;
}

// Dynamic loader for Coder implementation modules (evaluated at runtime)
async function loadAuthAdapters() {
  try {
    const supabasePath = '../server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier';
    const devPath = '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
    const supabaseMod = (await import(/* @vite-ignore */ `${supabasePath}`)) as {
      SupabaseJwtVerifier: {
        new (options: {
          jwksUrl?: string;
          issuer: string;
          audience: string;
          clockTolerance?: number;
          cooldownDuration?: number;
          timeoutDuration?: number;
          maxTokenAge?: number;
        }): IdentityVerifier;
      };
    };
    const devMod = (await import(/* @vite-ignore */ `${devPath}`)) as {
      DevIdentityVerifier: {
        new (identities: ReadonlyMap<string, string>): IdentityVerifier;
      };
    };
    return {
      SupabaseJwtVerifier: supabaseMod.SupabaseJwtVerifier,
      DevIdentityVerifier: devMod.DevIdentityVerifier,
    };
  } catch {
    return null;
  }
}

interface StoredProject {
  id: string;
  ownerUserId: string;
  name: string;
  createdAt: string;
}

// Mock service for Fastify HTTP route testing
function createMockService() {
  const projects = new Map<string, StoredProject>();
  return {
    createProject: async (ownerUserId: string, _idempotencyKey: string, body: { name?: string }) => {
      const proj: StoredProject = {
        id: '00000000-0000-4000-8000-000000000099',
        ownerUserId,
        name: body?.name ?? 'Test Project',
        createdAt: new Date().toISOString(),
      };
      projects.set(proj.id, proj);
      return { id: proj.id, name: proj.name, createdAt: proj.createdAt };
    },
    getProject: async (ownerUserId: string, projectId: string) => {
      const proj = projects.get(projectId);
      if (!proj || proj.ownerUserId !== ownerUserId) {
        throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
      }
      return { id: proj.id, name: proj.name, createdAt: proj.createdAt };
    },
    putProduct: async (ownerUserId: string, projectId: string, body: Record<string, unknown>) => {
      const proj = projects.get(projectId);
      if (!proj || proj.ownerUserId !== ownerUserId) {
        throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
      }
      return { id: '00000000-0000-4000-8000-000000000088', projectId, ...body };
    },
    // Test inspection helpers
    seedProject: (project: StoredProject) => {
      projects.set(project.id, project);
    },
    getStoredProject: (projectId: string) => {
      return projects.get(projectId);
    },
  } as unknown as ProductProfileApplicationService & {
    seedProject: (project: StoredProject) => void;
    getStoredProject: (projectId: string) => StoredProject | undefined;
  };
}

describe('ReCut Backend Auth (A0) Suite', () => {
  let rsaKey1: Awaited<ReturnType<typeof jose.generateKeyPair>>;
  let rsaKey2: Awaited<ReturnType<typeof jose.generateKeyPair>>;
  let foreignKey: Awaited<ReturnType<typeof jose.generateKeyPair>>;
  let jwk1: jose.JWK;
  let jwk2: jose.JWK;

  let jwksServer: http.Server;
  let jwksPort: number;
  let jwksUrl: string;
  let jwksIssuer: string;
  const audience = 'authenticated';

  let currentJwksKeys: jose.JWK[] = [];

  before(async () => {
    // Generate RSA keypairs for token signing and JWKS
    rsaKey1 = await jose.generateKeyPair('RS256', { extractable: true });
    rsaKey2 = await jose.generateKeyPair('RS256', { extractable: true });
    foreignKey = await jose.generateKeyPair('RS256', { extractable: true });

    jwk1 = await jose.exportJWK(rsaKey1.publicKey);
    jwk1.kid = 'key-1';
    jwk1.alg = 'RS256';
    jwk1.use = 'sig';

    jwk2 = await jose.exportJWK(rsaKey2.publicKey);
    jwk2.kid = 'key-2';
    jwk2.alg = 'RS256';
    jwk2.use = 'sig';

    currentJwksKeys = [jwk1];

    // Spin up local mock JWKS server
    jwksServer = http.createServer((req, res) => {
      if (req.url === '/auth/v1/.well-known/jwks.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keys: currentJwksKeys }));
        return;
      }

      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      jwksServer.listen(0, '127.0.0.1', () => {
        const addr = jwksServer.address() as { port: number };
        jwksPort = addr.port;
        jwksUrl = `http://127.0.0.1:${jwksPort}/auth/v1/.well-known/jwks.json`;
        jwksIssuer = `http://127.0.0.1:${jwksPort}/auth/v1`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
  });

  // Helper to sign JWTs with various options
  async function signToken(
    payload: Record<string, unknown>,
    key?: Awaited<ReturnType<typeof jose.generateKeyPair>>['privateKey'],
    options: {
      kid?: string;
      alg?: string;
      issuer?: string | null;
      audience?: string | null;
      expiresIn?: string | number | null;
      subject?: string;
      iat?: number | null;
      headers?: Record<string, unknown>;
    } = {},
  ): Promise<string> {
    const signingKey = key ?? rsaKey1.privateKey;
    const protectedHeader: Record<string, unknown> = {
      alg: options.alg ?? 'RS256',
      kid: options.kid ?? 'key-1',
      ...(options.headers ?? {}),
    };
    let builder = new jose.SignJWT(payload)
      .setProtectedHeader(protectedHeader as never);

    if (options.iat !== null) {
      if (typeof options.iat === 'number') {
        builder = builder.setIssuedAt(options.iat);
      } else {
        builder = builder.setIssuedAt();
      }
    }

    if (options.issuer !== null) {
      builder = builder.setIssuer(options.issuer ?? jwksIssuer);
    }
    if (options.audience !== null) {
      builder = builder.setAudience(options.audience ?? audience);
    }
    if (options.expiresIn !== null) {
      if (typeof options.expiresIn === 'number' && options.expiresIn < 1_000_000_000) {
        const base = typeof options.iat === 'number' ? options.iat : Math.floor(Date.now() / 1000);
        builder = builder.setExpirationTime(base + options.expiresIn);
      } else {
        builder = builder.setExpirationTime(options.expiresIn ?? '15m');
      }
    }
    if (options.subject !== undefined) {
      builder = builder.setSubject(options.subject);
    }

    return builder.sign(signingKey);
  }

  // AUTH-BE-TC-001: Valid JWT -> Verified Owner
  it('AUTH-BE-TC-001: Valid JWT yields verified sub as request.ownerUserId with 200/201 response', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented in server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const validSub = '00000000-0000-4000-8000-000000000001';
    const token = await signToken({ email: 'user1@example.com' }, rsaKey1.privateKey, { subject: validSub });

    // Unit port verification
    const verification = await verifier.verify(token);
    assert.equal(verification.kind, 'verified');
    if (verification.kind === 'verified') {
      assert.equal(verification.principal.subject, validSub);
      assert.equal(verification.principal.issuerEmail, 'user1@example.com');
    }

    // Fastify HTTP injection verification
    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token}`,
          'idempotency-key': 'auth-tc-001-key',
          'content-type': 'application/json',
        },
        payload: { name: 'Verified Owner Project' },
      });

      assert.equal(response.statusCode, 201);
      const body = JSON.parse(response.body);
      validateContract('Project', body);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-TC-002: Invalid / Forged / Expired JWT Rejection
  it('AUTH-BE-TC-002: Invalid, forged, expired, malformed tokens are rejected with 401 UNAUTHORIZED', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      const validSub = '00000000-0000-4000-8000-000000000002';

      // 2a: Missing Authorization header
      const res2a = await app.inject({ method: 'GET', url: '/api/v1/projects/proj-1' });
      assert.equal(res2a.statusCode, 401);
      const body2a = JSON.parse(res2a.body);
      assert.equal(body2a.code, 'UNAUTHORIZED');
      assert.deepEqual(body2a.details, {});

      // 2b: Malformed header (Basic, or Bearer without token)
      const res2b1 = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: 'Basic dXNlcjpwYXNz' },
      });
      assert.equal(res2b1.statusCode, 401);

      const res2b2 = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: 'Bearer ' },
      });
      assert.equal(res2b2.statusCode, 401);

      // 2c: Forged signature (signed with untrusted foreign key)
      const forgedToken = await signToken({ email: 'forged@example.com' }, foreignKey.privateKey, { subject: validSub });
      const res2c = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${forgedToken}` },
      });
      assert.equal(res2c.statusCode, 401);

      // 2d: Expired token (issued in past, past clock tolerance)
      const expiredToken = await new jose.SignJWT({ email: 'user@example.com' })
        .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
        .setIssuer(jwksIssuer)
        .setAudience(audience)
        .setSubject(validSub)
        .sign(rsaKey1.privateKey);

      const res2d = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${expiredToken}` },
      });
      assert.equal(res2d.statusCode, 401);

      // 2e: Wrong issuer
      const wrongIssToken = await signToken({ email: 'user@example.com' }, rsaKey1.privateKey, {
        issuer: 'https://evil-untrusted-issuer.example.com',
        subject: validSub,
      });
      const res2e = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${wrongIssToken}` },
      });
      assert.equal(res2e.statusCode, 401);

      // 2f: Wrong audience
      const wrongAudToken = await signToken({ email: 'user@example.com' }, rsaKey1.privateKey, {
        audience: 'unauthorized-audience',
        subject: validSub,
      });
      const res2f = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${wrongAudToken}` },
      });
      assert.equal(res2f.statusCode, 401);

      // 2g: Unsupported algorithm (e.g. HS256)
      const hmacKey = await jose.generateSecret('HS256');
      const hmacToken = await new jose.SignJWT({ email: 'user@example.com' })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('15m')
        .setIssuer(jwksIssuer)
        .setAudience(audience)
        .setSubject(validSub)
        .sign(hmacKey);

      const res2g = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${hmacToken}` },
      });
      assert.equal(res2g.statusCode, 401);

      // 2h: Malformed UUID sub
      const badSubToken = await signToken({ email: 'user@example.com' }, rsaKey1.privateKey, {
        subject: 'not-a-valid-uuid-string',
      });
      const res2h = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: { authorization: `Bearer ${badSubToken}` },
      });
      assert.equal(res2h.statusCode, 401);

      // 2i: Boundary timestamp tests with sub-second precision around exp and clockTolerance (5s)
      const t0 = 1_700_000_000;
      const lifetime = 60; // iat = t0, exp = t0 + 60
      const boundaryToken = await signToken(
        { email: 'boundary@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: t0, expiresIn: lifetime },
      );

      mock.timers.enable({ apis: ['Date'] });
      try {
        // Point 1: exp - 1s (t0 + 59) -> Valid, returns 201
        mock.timers.setTime((t0 + 59) * 1000);
        const resBound1 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'boundary-exp-minus-1s',
            'content-type': 'application/json',
          },
          payload: { name: 'Boundary Exp Minus 1s' },
        });
        assert.equal(resBound1.statusCode, 201, 'exp - 1s must be accepted');

        // Point 2: exactly at exp (t0 + 60) -> Valid within clock tolerance (5s), returns 201
        mock.timers.setTime((t0 + 60) * 1000);
        const resBound2 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'boundary-exp-exact',
            'content-type': 'application/json',
          },
          payload: { name: 'Boundary Exp Exact' },
        });
        assert.equal(resBound2.statusCode, 201, 'exp exact must be accepted within clock tolerance');

        // Point 3: exp + 4.999s (t0 * 1000 + 64999 ms) -> Valid (now < exp + 5s), returns 201
        mock.timers.setTime(t0 * 1000 + 64999);
        const resBound3 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'boundary-exp-plus-4999ms',
            'content-type': 'application/json',
          },
          payload: { name: 'Boundary Exp Plus 4.999s' },
        });
        assert.equal(resBound3.statusCode, 201, 'exp + 4.999s must be accepted (now < exp + 5s)');

        // Point 4: exp + 5.000s (t0 * 1000 + 65000 ms) -> Expired (now >= exp + 5s), rejected with 401 UNAUTHORIZED
        mock.timers.setTime(t0 * 1000 + 65000);
        const resBound4 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'boundary-exp-plus-5000ms',
            'content-type': 'application/json',
          },
          payload: { name: 'Boundary Exp Plus 5.000s' },
        });
        assert.equal(resBound4.statusCode, 401, 'exp + 5.000s must be rejected with 401 (now >= exp + 5s)');
        const bodyBound4 = JSON.parse(resBound4.body);
        assert.equal(bodyBound4.code, 'UNAUTHORIZED');
        assert.deepEqual(bodyBound4.details, {});

        // Point 5: exp + tolerance + 1s (t0 + 66) -> Expired beyond tolerance, rejected with 401 UNAUTHORIZED
        mock.timers.setTime((t0 + 66) * 1000);
        const resBound5 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'boundary-exp-plus-tolerance-plus-1s',
            'content-type': 'application/json',
          },
          payload: { name: 'Boundary Exp Plus Tolerance Plus 1s' },
        });
        assert.equal(resBound5.statusCode, 401, 'exp + tolerance + 1s must be rejected with 401');

        // 2j: Policy A logout window: token issued before logout (t0) remains usable until exp + tolerance
        mock.timers.setTime((t0 + 50) * 1000);
        const resLogout1 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'policy-a-before-exp',
            'content-type': 'application/json',
          },
          payload: { name: 'Policy A Before Exp' },
        });
        assert.equal(resLogout1.statusCode, 201, 'Pre-logout token must remain usable until expiry');

        // At exp + 4.999s, pre-logout token remains usable
        mock.timers.setTime(t0 * 1000 + 64999);
        const resLogoutGrace = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'policy-a-grace-4999ms',
            'content-type': 'application/json',
          },
          payload: { name: 'Policy A Grace 4.999s' },
        });
        assert.equal(resLogoutGrace.statusCode, 201, 'Pre-logout token at exp + 4.999s must remain usable');

        // At exp + 5.000s, pre-logout token is expired and rejected
        mock.timers.setTime(t0 * 1000 + 65000);
        const resLogoutExact = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'policy-a-exact-5000ms',
            'content-type': 'application/json',
          },
          payload: { name: 'Policy A Exact 5.000s' },
        });
        assert.equal(resLogoutExact.statusCode, 401, 'Pre-logout token at exp + 5.000s must be rejected');

        // At t0 + 66s (past exp + tolerance), rejected with 401
        mock.timers.setTime((t0 + 66) * 1000);
        const resLogout2 = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${boundaryToken}`,
            'idempotency-key': 'policy-a-after-tolerance',
            'content-type': 'application/json',
          },
          payload: { name: 'Policy A After Tolerance' },
        });
        assert.equal(resLogout2.statusCode, 401, 'Pre-logout token past tolerance window must be rejected');
        const bodyLogout2 = JSON.parse(resLogout2.body);
        assert.equal(bodyLogout2.code, 'UNAUTHORIZED');
        assert.deepEqual(bodyLogout2.details, {});
      } finally {
        mock.timers.reset();
      }
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-003: Required iat claim, future iat rejection, and maxTokenAge (TTL <= 900s) enforcement
  it('AUTH-BE-02-TC-003: Token missing iat, with future iat, exceeding maxTokenAge TTL (900s), or non-finite exp/iat is rejected with 401', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(adapters?.SupabaseJwtVerifier);

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
      maxTokenAge: 900,
    });

    const validSub = '00000000-0000-4000-8000-000000000003';
    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      const nowSec = Math.floor(Date.now() / 1000);

      // 3a: Missing iat claim -> verify returns invalid, Fastify returns 401 UNAUTHORIZED (details: {})
      const tokenNoIat = await signToken(
        { email: 'no-iat@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: null, expiresIn: 600 },
      );
      const res3a = await verifier.verify(tokenNoIat);
      assert.equal(res3a.kind, 'invalid', 'Token without iat must fail verification as invalid');
      const http3a = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenNoIat}`,
          'idempotency-key': 'tc-003-no-iat',
          'content-type': 'application/json',
        },
        payload: { name: 'No iat' },
      });
      assert.equal(http3a.statusCode, 401);
      const body3a = JSON.parse(http3a.body);
      assert.equal(body3a.code, 'UNAUTHORIZED');
      assert.deepEqual(body3a.details, {});

      // 3b: Future iat claim beyond clock tolerance (nowSec + 10s with 5s tolerance)
      const tokenFutureIat = await signToken(
        { email: 'future-iat@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: nowSec + 10, expiresIn: 600 },
      );
      const res3b = await verifier.verify(tokenFutureIat);
      assert.equal(res3b.kind, 'invalid', 'Token with future iat must fail verification');
      const http3b = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenFutureIat}`,
          'idempotency-key': 'tc-003-future-iat',
          'content-type': 'application/json',
        },
        payload: { name: 'Future iat' },
      });
      assert.equal(http3b.statusCode, 401);
      const body3b = JSON.parse(http3b.body);
      assert.equal(body3b.code, 'UNAUTHORIZED');
      assert.deepEqual(body3b.details, {});

      // 3c: Token lifetime TTL boundaries: 899s -> ACCEPT, 900s -> ACCEPT, 901s -> REJECT
      // 3c1: 899s -> ACCEPT
      const token899s = await signToken(
        { email: 'ttl-899s@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: nowSec, expiresIn: 899 },
      );
      const res899 = await verifier.verify(token899s);
      assert.equal(res899.kind, 'verified', 'Token with 899s lifetime must be accepted');
      const http899 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token899s}`,
          'idempotency-key': 'tc-003-899s',
          'content-type': 'application/json',
        },
        payload: { name: 'TTL 899s' },
      });
      assert.equal(http899.statusCode, 201, 'Token with 899s lifetime must return 201');

      // 3c2: 900s -> ACCEPT
      const token900s = await signToken(
        { email: 'ttl-900s@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: nowSec, expiresIn: 900 },
      );
      const res900 = await verifier.verify(token900s);
      assert.equal(res900.kind, 'verified', 'Token with 900s lifetime must be accepted');
      const http900 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token900s}`,
          'idempotency-key': 'tc-003-900s',
          'content-type': 'application/json',
        },
        payload: { name: 'TTL 900s' },
      });
      assert.equal(http900.statusCode, 201, 'Token with 900s lifetime must return 201');

      // 3c3: 901s -> REJECT
      const token901s = await signToken(
        { email: 'ttl-901s@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: nowSec, expiresIn: 901 },
      );
      const res901 = await verifier.verify(token901s);
      assert.equal(res901.kind, 'invalid', 'Token with 901s lifetime must be rejected');
      const http901 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token901s}`,
          'idempotency-key': 'tc-003-901s',
          'content-type': 'application/json',
        },
        payload: { name: 'TTL 901s' },
      });
      assert.equal(http901.statusCode, 401, 'Token with 901s lifetime must return 401');
      const body901 = JSON.parse(http901.body);
      assert.equal(body901.code, 'UNAUTHORIZED');
      assert.deepEqual(body901.details, {});

      // 3d: exp <= iat
      const tokenExpLeIat = await new jose.SignJWT({ email: 'bad-order@recut.test' })
        .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
        .setIssuedAt(nowSec)
        .setExpirationTime(nowSec) // exp === iat
        .setIssuer(jwksIssuer)
        .setAudience(audience)
        .setSubject(validSub)
        .sign(rsaKey1.privateKey);
      const res3d = await verifier.verify(tokenExpLeIat);
      assert.equal(res3d.kind, 'invalid', 'Token with exp <= iat must fail verification');
      const http3d = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenExpLeIat}`,
          'idempotency-key': 'tc-003-exp-le-iat',
          'content-type': 'application/json',
        },
        payload: { name: 'Exp LE Iat' },
      });
      assert.equal(http3d.statusCode, 401);
      const body3d = JSON.parse(http3d.body);
      assert.equal(body3d.code, 'UNAUTHORIZED');
      assert.deepEqual(body3d.details, {});

      // 3e: Non-numeric / string timestamp in claims
      const tokenStringClaims = await new jose.SignJWT({
        email: 'string-claims@recut.test',
        iat: String(nowSec),
        exp: String(nowSec + 900),
      } as never)
        .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
        .setIssuer(jwksIssuer)
        .setAudience(audience)
        .setSubject(validSub)
        .sign(rsaKey1.privateKey);
      const res3e = await verifier.verify(tokenStringClaims);
      assert.equal(res3e.kind, 'invalid', 'Token with string timestamp claims must fail verification');
      const http3e = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenStringClaims}`,
          'idempotency-key': 'tc-003-string-claims',
          'content-type': 'application/json',
        },
        payload: { name: 'String claims' },
      });
      assert.equal(http3e.statusCode, 401);
      const body3e = JSON.parse(http3e.body);
      assert.equal(body3e.code, 'UNAUTHORIZED');
      assert.deepEqual(body3e.details, {});

      // 3f: Control token with standard 900s lifetime
      const controlToken = await signToken(
        { email: 'control-900s@recut.test' },
        rsaKey1.privateKey,
        { subject: validSub, iat: nowSec, expiresIn: 900 },
      );
      const res3f = await verifier.verify(controlToken);
      assert.equal(res3f.kind, 'verified', 'Standard 900s token must verify cleanly');
      const http3f = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${controlToken}`,
          'idempotency-key': 'tc-003-control',
          'content-type': 'application/json',
        },
        payload: { name: 'Control 900s' },
      });
      assert.equal(http3f.statusCode, 201);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-014 (formerly TC-003): Cross-Owner Tenant Isolation (404 NOT_FOUND)
  it('AUTH-BE-02-TC-014: Cross-owner access returns 404 NOT_FOUND, never 403, with zero tenant leakage', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const userA = '00000000-0000-4000-8000-00000000000a';
    const userB = '00000000-0000-4000-8000-00000000000b';

    const tokenA = await signToken({ email: 'usera@example.com' }, rsaKey1.privateKey, { subject: userA });

    const service = createMockService();
    // User B owns project proj-b
    service.seedProject({
      id: '00000000-0000-4000-8000-00000000000b-proj',
      ownerUserId: userB,
      name: 'User B Secret Project',
      createdAt: new Date().toISOString(),
    });

    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      // User A requests User B's project
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/00000000-0000-4000-8000-00000000000b-proj',
        headers: { authorization: `Bearer ${tokenA}` },
      });

      assert.equal(response.statusCode, 404);
      const body = JSON.parse(response.body);
      validateContract('Error', body);
      assert.equal(body.code, 'NOT_FOUND');
      assert.notEqual(response.statusCode, 403);
      assert.deepEqual(body.details, {});
      assert.doesNotMatch(response.body, /User B Secret Project/);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-TC-006: Client Metadata Ignored (Tamper Proofing)
  it('AUTH-BE-TC-006: JWT user_metadata claims are strictly ignored; ownerUserId derived only from sub', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const realSub = '00000000-0000-4000-8000-000000000006';
    const spoofedOwner = '00000000-0000-4000-8000-999999999999';

    // Client crafts token with user_metadata attempting privilege escalation
    const token = await signToken(
      {
        email: 'attacker@example.com',
        user_metadata: {
          role: 'admin',
          ownerUserId: spoofedOwner,
          isSuperuser: true,
        },
      },
      rsaKey1.privateKey,
      { subject: realSub },
    );

    // Verify port level principal ignores user_metadata
    const verification = await verifier.verify(token);
    assert.equal(verification.kind, 'verified');
    if (verification.kind === 'verified') {
      assert.equal(verification.principal.subject, realSub);
      assert.ok(!('role' in (verification.principal as unknown as Record<string, unknown>)));
    }

    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token}`,
          'idempotency-key': 'tc-006-key',
          'content-type': 'application/json',
        },
        payload: { name: 'Metadata Test' },
      });

      assert.equal(response.statusCode, 201);
      // Project must be owned by realSub, NOT spoofedOwner
      const created = service.getStoredProject('00000000-0000-4000-8000-000000000099');
      assert.ok(created);
      assert.equal(created.ownerUserId, realSub);
      assert.notEqual(created.ownerUserId, spoofedOwner);

      // Header injection check: attacker tries to redirect key fetching via jku/x5u headers
      let attackerRequestCount = 0;
      const attackerServer = http.createServer((_req, res) => {
        attackerRequestCount++;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ keys: [] }));
      });
      await new Promise<void>((resolve) => attackerServer.listen(0, '127.0.0.1', () => resolve()));
      const attackerPort = (attackerServer.address() as { port: number }).port;
      const attackerUrl = `http://127.0.0.1:${attackerPort}`;

      try {
        const attackerKeyToken = await signToken(
          { email: 'attacker-inject@example.com' },
          foreignKey.privateKey,
          {
            kid: 'attacker-key',
            subject: realSub,
            headers: {
              jku: `${attackerUrl}/jwks.json`,
              x5u: `${attackerUrl}/cert.pem`,
            },
          },
        );

        const resAttackerKey = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${attackerKeyToken}`,
            'idempotency-key': 'tc-006-attacker-key',
            'content-type': 'application/json',
          },
          payload: { name: 'Attacker Key Test' },
        });

        assert.equal(resAttackerKey.statusCode, 401);
        const bodyAttackerKey = JSON.parse(resAttackerKey.body);
        assert.equal(bodyAttackerKey.code, 'UNAUTHORIZED');
        assert.deepEqual(bodyAttackerKey.details, {});
        assert.equal(attackerRequestCount, 0, 'Verifier must never send HTTP requests to attacker jku/x5u URLs');

        const unitVerification = await verifier.verify(attackerKeyToken);
        assert.equal(unitVerification.kind, 'invalid');
        assert.equal(attackerRequestCount, 0, 'Attacker request count must strictly remain 0');
      } finally {
        await new Promise<void>((resolve) => attackerServer.close(() => resolve()));
      }
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-TC-007: Strict Dual-Mode Enforcement (No Silent Fallback)
  it('AUTH-BE-TC-007: In AUTH_MODE=supabase, dev tokens are rejected with 401; zero fallback to dev identity', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      // Send classic dev token
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/any-project',
        headers: { authorization: 'Bearer dev-token' },
      });

      assert.equal(response.statusCode, 401);
      const body = JSON.parse(response.body);
      assert.equal(body.code, 'UNAUTHORIZED');
      assert.deepEqual(body.details, {});
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-008: JWKS Outage vs Unknown kid, Key Rotation via HTTP, and Bounded Fetch Count
  it('AUTH-BE-02-TC-008: Healthy JWKS with unknown kid returns 401, cold JWKS outage returns 503, and key rotation via HTTP injection returns 201', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    let localFetchCount = 0;
    let localOutage = false;
    let localKeys = [jwk1];

    const localServer = http.createServer((_req, res) => {
      localFetchCount++;
      if (localOutage) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'simulated outage' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ keys: localKeys }));
    });

    await new Promise<void>((resolve) => localServer.listen(0, '127.0.0.1', () => resolve()));
    const localPort = (localServer.address() as { port: number }).port;
    const localUrl = `http://127.0.0.1:${localPort}/jwks.json`;
    const localIssuer = `http://127.0.0.1:${localPort}`;

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl: localUrl,
      issuer: localIssuer,
      audience,
      clockTolerance: 5,
      cooldownDuration: 30000,
    });

    const validSub = '00000000-0000-4000-8000-000000000008';
    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      // 8a: Healthy JWKS with unknown kid -> Fastify returns 401 UNAUTHORIZED (retryable: false, code: 'UNAUTHORIZED')
      const unknownKidToken = await signToken(
        { email: 'user8-unknown@recut.test' },
        rsaKey1.privateKey,
        { issuer: localIssuer, kid: 'unknown-key-xyz', subject: validSub },
      );
      const res8a = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${unknownKidToken}`,
          'idempotency-key': 'tc-008-unknown-kid',
          'content-type': 'application/json',
        },
        payload: { name: 'Unknown Kid Project' },
      });
      assert.equal(res8a.statusCode, 401);
      const body8a = JSON.parse(res8a.body);
      validateContract('Error', body8a);
      assert.equal(body8a.code, 'UNAUTHORIZED');
      assert.equal(body8a.retryable, false);
      assert.deepEqual(body8a.details, {});

      // 8b: Bounded fetch count under cooldown: multiple unknown-kid tokens do not trigger unbounded fetches
      const fetchBefore = localFetchCount;
      for (let i = 1; i <= 3; i++) {
        const repeatUnknownToken = await signToken(
          {},
          rsaKey1.privateKey,
          { issuer: localIssuer, kid: `unknown-kid-loop-${i}`, subject: validSub },
        );
        const resRepeat = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${repeatUnknownToken}`,
            'idempotency-key': `tc-008-loop-${i}`,
            'content-type': 'application/json',
          },
          payload: { name: `Loop ${i}` },
        });
        assert.equal(resRepeat.statusCode, 401);
      }
      assert.ok(localFetchCount - fetchBefore <= 1, 'Cooldown must bound remote JWKS fetch count');

      // 8c: Cold JWKS outage (500) -> Fastify returns 503 SERVICE_UNAVAILABLE (retryable: true, code: 'SERVICE_UNAVAILABLE')
      localOutage = true;
      try {
        const outageVerifier = new adapters.SupabaseJwtVerifier({
          jwksUrl: localUrl,
          issuer: localIssuer,
          audience,
          clockTolerance: 5,
        });
        const outageApp = buildFastifyApp(
          service,
          { verifier: outageVerifier, mode: 'supabase' } as never,
          false,
        );
        try {
          const resOutage = await outageApp.inject({
            method: 'POST',
            url: '/api/v1/projects',
            headers: {
              authorization: `Bearer ${unknownKidToken}`,
              'idempotency-key': 'tc-008-outage',
              'content-type': 'application/json',
            },
            payload: { name: 'Outage Project' },
          });
          assert.equal(resOutage.statusCode, 503);
          const bodyOutage = JSON.parse(resOutage.body);
          validateContract('Error', bodyOutage);
          assert.equal(bodyOutage.code, 'SERVICE_UNAVAILABLE');
          assert.equal(bodyOutage.retryable, true);
          assert.deepEqual(bodyOutage.details, {});
        } finally {
          await outageApp.close();
        }
      } finally {
        localOutage = false;
      }

      // 8d: Key rotation with the same warm resolver and same verifier instance:
      // Warm verifier with key 1, introduce key 2 into JWKS, check at t0 + 29.999s (401, no premature refetch during cooldown),
      // and check at t0 + 30.000s (201, cooldown expires, new fetch occurs, key 2 accepted).
      const rotationVerifier = new adapters.SupabaseJwtVerifier({
        jwksUrl: localUrl,
        issuer: localIssuer,
        audience,
        clockTolerance: 5,
        cooldownDuration: 30000,
        timeoutDuration: 5000,
      });
      const rotationApp = buildFastifyApp(
        service,
        { verifier: rotationVerifier, mode: 'supabase' } as never,
        false,
      );

      mock.timers.enable({ apis: ['Date'] });
      const rotT0 = 1_700_100_000;
      mock.timers.setTime(rotT0 * 1000);
      try {
        // Step 1: Warm verifier with key 1 at rotT0
        localKeys = [jwk1];
        const tokenKey1 = await signToken(
          { email: 'user8-rot1@recut.test' },
          rsaKey1.privateKey,
          { issuer: localIssuer, kid: 'key-1', subject: validSub, iat: rotT0, expiresIn: 600 },
        );
        const resWarm = await rotationApp.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${tokenKey1}`,
            'idempotency-key': 'tc-008-warm-key1',
            'content-type': 'application/json',
          },
          payload: { name: 'Warm Key 1 Project' },
        });
        assert.equal(resWarm.statusCode, 201);
        const fetchAfterWarm = localFetchCount;

        // Step 2: Introduce key 2 into JWKS
        localKeys = [jwk1, jwk2];

        // Step 3: Sign token with key 2
        const tokenKey2 = await signToken(
          { email: 'user8-rot2@recut.test' },
          rsaKey2.privateKey,
          { issuer: localIssuer, kid: 'key-2', subject: validSub, iat: rotT0, expiresIn: 600 },
        );

        // Step 4: Check at rotT0 + 29.999s: verify no premature refetch during cooldown (returns 401)
        mock.timers.setTime(rotT0 * 1000 + 29999);
        const resEarly = await rotationApp.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${tokenKey2}`,
            'idempotency-key': 'tc-008-key2-early',
            'content-type': 'application/json',
          },
          payload: { name: 'Key 2 Early' },
        });
        assert.equal(resEarly.statusCode, 401, 'Must reject key-2 during cooldown before 30s');
        assert.equal(localFetchCount, fetchAfterWarm, 'Must not refetch remote JWKS during cooldown');

        // Step 5: Check at rotT0 + 30.000s: cooldown expires, new fetch occurs, key 2 is accepted (returns 201)
        mock.timers.setTime(rotT0 * 1000 + 30000);
        const resRotate = await rotationApp.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${tokenKey2}`,
            'idempotency-key': 'tc-008-key2-proj',
            'content-type': 'application/json',
          },
          payload: { name: 'Rotated Key Project' },
        });
        assert.equal(resRotate.statusCode, 201, 'Must accept key-2 after cooldown expires');
        assert.ok(localFetchCount > fetchAfterWarm, 'Must trigger remote JWKS fetch after cooldown');
        const bodyRotate = JSON.parse(resRotate.body);
        validateContract('Project', bodyRotate);
        assert.equal(bodyRotate.name, 'Rotated Key Project');
      } finally {
        mock.timers.reset();
        await rotationApp.close();
      }
    } finally {
      await app.close();
      await new Promise<void>((resolve) => localServer.close(() => resolve()));
    }
  });

  // AUTH-BE-TC-009: Logout Policy A Expiry Window
  it('AUTH-BE-TC-009: Policy A allows token until exp, and rejects with 401 past exp + clockTolerance', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const clockTolerance = 5;
    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance,
    });

    const validSub = '00000000-0000-4000-8000-000000000009';
    const nowSec = Math.floor(Date.now() / 1000);

    // Unexpired token (issued before user logged out in browser, exp in future)
    const validToken = await new jose.SignJWT({ email: 'user9@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
      .setIssuedAt(nowSec - 60)
      .setExpirationTime(nowSec + 300)
      .setIssuer(jwksIssuer)
      .setAudience(audience)
      .setSubject(validSub)
      .sign(rsaKey1.privateKey);

    const validResult = await verifier.verify(validToken);
    assert.equal(validResult.kind, 'verified');

    // Token past expiry and clockTolerance
    const expiredToken = await new jose.SignJWT({ email: 'user9@example.com' })
      .setProtectedHeader({ alg: 'RS256', kid: 'key-1' })
      .setIssuedAt(nowSec - 300)
      .setExpirationTime(nowSec - 10) // 10s ago, > 5s clock tolerance
      .setIssuer(jwksIssuer)
      .setAudience(audience)
      .setSubject(validSub)
      .sign(rsaKey1.privateKey);

    const expiredResult = await verifier.verify(expiredToken);
    assert.equal(expiredResult.kind, 'invalid');
  });

  // AUTH-BE-TC-011: Invalid Replacement Token Does Not Invalidate Prior Token
  it('AUTH-BE-TC-011: Sending an invalid replacement token does not taint or invalidate a valid token', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const validSub = '00000000-0000-4000-8000-000000000011';
    const tokenT1 = await signToken({ email: 'user11@example.com' }, rsaKey1.privateKey, { subject: validSub });
    const corruptedTokenT2 = 'header.corruptedPayload.badSignature';

    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      // 1. Initial request with valid T1 succeeds
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenT1}`,
          'idempotency-key': 'tc-011-p1',
          'content-type': 'application/json',
        },
        payload: { name: 'Initial Project' },
      });
      assert.equal(res1.statusCode, 201);

      // 2. Corrupted token T2 rejected with 401
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${corruptedTokenT2}`,
          'idempotency-key': 'tc-011-p2',
          'content-type': 'application/json',
        },
        payload: { name: 'Bad Project' },
      });
      assert.equal(res2.statusCode, 401);

      // 3. Immediately follow up with valid T1 -> must succeed cleanly with 201
      const res3 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenT1}`,
          'idempotency-key': 'tc-011-p3',
          'content-type': 'application/json',
        },
        payload: { name: 'Follow-up Project' },
      });
      assert.equal(res3.statusCode, 201);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-012: Error Sanitization, Envelope Schema, and Log Redaction across 401, 409, 503, 500
  it('AUTH-BE-02-TC-012: Error responses contain standard envelope with details: {}, requestId matches X-Request-Id, and secrets/SQL/stack are never logged or leaked across 401, 409, 503, and 500', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(
      adapters?.SupabaseJwtVerifier,
      'Pre-code baseline: SupabaseJwtVerifier must be implemented',
    );

    const secretBearer = 'secret-raw-bearer-token-1234567890abcdef';
    const victimEmail = 'victim-person-leak-test@recut.test';
    const internalConstraint = 'users_email_unique';
    const internalSqlQuery = 'INSERT INTO users (id, email) VALUES ($1, $2)';
    const internalTable = 'projects';

    const logs: string[] = [];
    const stream = {
      write: (msg: string) => {
        logs.push(msg);
      },
    };

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const validSub = '00000000-0000-4000-8000-000000000012';
    const validToken = await signToken({ email: 'user12@recut.test' }, rsaKey1.privateKey, { subject: validSub });

    // Custom mock user provisioner to trigger 409 IDENTITY_COLLISION
    const mockUserRepo: UserProvisioner = {
      findOrProvisionUser: async (principal: VerifiedPrincipal) => {
        if (principal.issuerEmail === 'collision@recut.test') {
          throw new AppError(409, 'IDENTITY_COLLISION', 'An account already exists for this identity provider email.', {
            internalConstraint,
            victimEmail,
            internalSqlQuery,
          });
        }
        return { id: principal.subject };
      },
    };

    const baseService = createMockService();
    const service = {
      ...baseService,
      createProject: async (ownerId: string, idempotencyKey: string, body: { name?: string }) => {
        if (body?.name === 'Trigger 500') {
          throw new Error(`Internal crash in database driver for table ${internalTable}: syntax error in ${internalSqlQuery}`);
        }
        return baseService.createProject(ownerId, idempotencyKey, { name: body?.name ?? 'Test Project' });
      },
    } as unknown as ProductProfileApplicationService;

    // Outage verifier for 503
    const outageVerifier: IdentityVerifier = {
      verify: async () => ({ kind: 'unavailable', reason: 'Remote JWKS simulated outage' }),
    };

    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase', userRepository: mockUserRepo } as never,
      { stream, level: 'info' } as never,
    );

    const outageApp = buildFastifyApp(
      service,
      { verifier: outageVerifier, mode: 'supabase' } as never,
      { stream, level: 'info' } as never,
    );

    try {
      function assertSafeEnvelope(
        res: { statusCode: number; headers: Record<string, unknown>; body: string },
        expectedStatus: number,
        expectedCode: string,
        expectedRetryable: boolean,
      ) {
        assert.equal(res.statusCode, expectedStatus);
        const body = JSON.parse(res.body);
        validateContract('Error', body);
        assert.equal(body.code, expectedCode);
        assert.equal(body.retryable, expectedRetryable);
        assert.deepEqual(body.details, {});

        const reqIdHeader = res.headers['x-request-id'];
        assert.ok(reqIdHeader, 'X-Request-Id header must be present');
        assert.equal(body.requestId, reqIdHeader, 'body.requestId must match X-Request-Id header');

        // Confidentiality assertions on response body
        assert.doesNotMatch(res.body, new RegExp(secretBearer));
        assert.doesNotMatch(res.body, new RegExp(victimEmail));
        assert.doesNotMatch(res.body, new RegExp(internalConstraint));
        assert.doesNotMatch(res.body, /INSERT INTO/i);
        assert.doesNotMatch(res.body, /\bat\s+.*\(/i, 'Response body must never contain stack trace');
        assert.doesNotMatch(res.body, /\bError:\s+/i, 'Response body must never contain raw Error trace');
      }

      // 1. Error 401 UNAUTHORIZED
      const res401 = await app.inject({
        method: 'GET',
        url: '/api/v1/projects/proj-1',
        headers: {
          authorization: `Bearer ${secretBearer}`,
          'x-request-id': 'custom-req-id-401',
        },
      });
      assertSafeEnvelope(res401, 401, 'UNAUTHORIZED', false);

      // 2. Error 409 IDENTITY_COLLISION
      const collisionToken = await signToken({ email: 'collision@recut.test' }, rsaKey1.privateKey, { subject: validSub });
      const res409 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${collisionToken}`,
          'idempotency-key': 'tc-012-coll-key',
          'content-type': 'application/json',
          'x-request-id': 'custom-req-id-409',
        },
        payload: { name: 'Collision Project' },
      });
      assertSafeEnvelope(res409, 409, 'IDENTITY_COLLISION', false);

      // 3. Error 503 SERVICE_UNAVAILABLE
      const res503 = await outageApp.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${validToken}`,
          'idempotency-key': 'tc-012-503-key',
          'content-type': 'application/json',
          'x-request-id': 'custom-req-id-503',
        },
        payload: { name: 'Outage Project' },
      });
      assertSafeEnvelope(res503, 503, 'SERVICE_UNAVAILABLE', true);

      // 4. Error 500 INTERNAL_ERROR
      const res500 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${validToken}`,
          'idempotency-key': 'tc-012-500-key',
          'content-type': 'application/json',
          'x-request-id': 'custom-req-id-500',
        },
        payload: { name: 'Trigger 500' },
      });
      assertSafeEnvelope(res500, 500, 'INTERNAL_ERROR', true);

      // Verify captured log redaction
      const combinedLogs = logs.join('\n');
      assert.doesNotMatch(combinedLogs, new RegExp(secretBearer), 'Raw Bearer token must never be logged');
      assert.doesNotMatch(combinedLogs, /authorization:\s*bearer/i, 'Authorization header must never be logged unredacted');
    } finally {
      await app.close();
      await outageApp.close();
    }
  });

  // AUTH-BE-TC-013: Existing P0 Suite Zero Regression
  it('AUTH-BE-TC-013: Dev mode and static identity maps preserve 100% backward compatibility', async () => {
    const service = createMockService();
    const identities = new Map([
      ['test-dev-token', '00000000-0000-4000-8000-000000000013'],
      ['other-dev-token', '00000000-0000-4000-8000-000000000014'],
    ]);

    const app = buildFastifyApp(service, identities, false);

    try {
      // 1. Health check works unauthenticated
      const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
      assert.equal(health.statusCode, 200);

      // 2. Dev token succeeds
      const authed = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: 'Bearer test-dev-token',
          'idempotency-key': 'tc-013-key',
          'content-type': 'application/json',
        },
        payload: { name: 'Dev Project' },
      });
      assert.equal(authed.statusCode, 201);
      const body = JSON.parse(authed.body);
      assert.equal(body.name, 'Dev Project');

      // 3. Unknown token rejected
      const unknown = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: 'Bearer unknown-token',
          'idempotency-key': 'tc-013-key-2',
          'content-type': 'application/json',
        },
        payload: { name: 'Unknown Project' },
      });
      assert.equal(unknown.statusCode, 401);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-001: Required exp claim enforcement
  it('AUTH-BE-02-TC-001: Trusted-key JWT without exp claim is rejected with 401 UNAUTHORIZED and details: {}', async () => {
    const adapters = await loadAuthAdapters();
    assert.ok(adapters?.SupabaseJwtVerifier);

    const verifier = new adapters.SupabaseJwtVerifier({
      jwksUrl,
      issuer: jwksIssuer,
      audience,
      clockTolerance: 5,
    });

    const validSub = '00000000-0000-4000-8000-000000000021';
    // Sign token with valid issuer, audience, subject, but NO exp claim (expiresIn: null)
    const tokenWithoutExp = await signToken(
      { email: 'no-exp@recut.test' },
      rsaKey1.privateKey,
      { subject: validSub, expiresIn: null },
    );

    // Control token with future exp
    const controlToken = await signToken(
      { email: 'control@recut.test' },
      rsaKey1.privateKey,
      { subject: validSub, expiresIn: 600 },
    );

    // Verifier port assertion: missing exp must be invalid
    const unitResult = await verifier.verify(tokenWithoutExp);
    assert.equal(unitResult.kind, 'invalid', 'Token without exp must fail verification as invalid');

    const controlResult = await verifier.verify(controlToken);
    assert.equal(controlResult.kind, 'verified', 'Control token with valid exp must verify');

    // HTTP route injection assertion: missing exp returns 401 with empty details
    const service = createMockService();
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase' } as never,
      false,
    );

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenWithoutExp}`,
          'idempotency-key': 'tc-001-no-exp',
          'content-type': 'application/json',
        },
        payload: { name: 'Should Not Create' },
      });
      assert.equal(res.statusCode, 401);
      const body = JSON.parse(res.body);
      assert.equal(body.code, 'UNAUTHORIZED');
      assert.deepEqual(body.details, {});

      // Control call succeeds with 201
      const controlRes = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${controlToken}`,
          'idempotency-key': 'tc-001-control',
          'content-type': 'application/json',
        },
        payload: { name: 'Control Created' },
      });
      assert.equal(controlRes.statusCode, 201);
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-007: Unknown kid fetch bounding under cooldown
  it('AUTH-BE-02-TC-007: Warm cache bounds remote JWKS fetches during cooldown for multiple unknown-kid tokens', async () => {
    let localFetchCount = 0;
    const localStub = http.createServer((req, res) => {
      localFetchCount++;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ keys: [jwk1] }));
    });

    await new Promise<void>((resolve) => localStub.listen(0, '127.0.0.1', () => resolve()));
    const stubPort = (localStub.address() as { port: number }).port;
    const stubUrl = `http://127.0.0.1:${stubPort}/jwks.json`;
    const stubIssuer = `http://127.0.0.1:${stubPort}`;

    try {
      const adapters = await loadAuthAdapters();
      assert.ok(adapters?.SupabaseJwtVerifier);

      const verifier = new adapters.SupabaseJwtVerifier({
        jwksUrl: stubUrl,
        issuer: stubIssuer,
        audience,
        clockTolerance: 5,
      });

      // Warm the cache with a known key-1 token
      const warmToken = await signToken({}, rsaKey1.privateKey, {
        issuer: stubIssuer,
        kid: 'key-1',
        subject: '00000000-0000-4000-8000-000000000071',
      });
      const warmRes = await verifier.verify(warmToken);
      assert.equal(warmRes.kind, 'verified');
      const warmFetches = localFetchCount;
      assert.ok(warmFetches >= 1, 'Cache must be warmed with at least 1 fetch');

      // Now verify 5 distinct unknown-kid tokens in rapid succession
      for (let i = 1; i <= 5; i++) {
        const unknownKidToken = await signToken({}, rsaKey1.privateKey, {
          issuer: stubIssuer,
          kid: `unknown-kid-${i}`,
          subject: '00000000-0000-4000-8000-000000000071',
        });
        const unknownRes = await verifier.verify(unknownKidToken);
        assert.equal(unknownRes.kind, 'invalid', `Unknown kid token ${i} must be invalid`);
      }

      // Assert remote JWKS fetch count did NOT increase by 5 (bounded by cooldownDuration)
      const newFetches = localFetchCount - warmFetches;
      assert.ok(
        newFetches <= 1,
        `Expected at most 1 additional fetch for 5 unknown kids during cooldown, got ${newFetches}`,
      );
    } finally {
      await new Promise<void>((resolve) => localStub.close(() => resolve()));
    }
  });
});
