import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { DatabaseContext } from '../../server/src/shared/database/client';
import { createDatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from '../../server/src/shared/persistence/postgresProductProfileRepository';
import { ProductProfileApplicationService } from '../../server/src/workflows/generate-product-profile/service';
import { productIntelligenceProvider } from '../../server/src/integrations/ai/provider-factory';
import { buildFastifyApp } from '../../server/src/fastify-app';
import type { IdentityVerifier, VerificationResult } from '../../server/src/modules/auth/domain/identityVerifier';
import { composeApp } from '../../server/src/main';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

// Injected test verifier for testing Fastify + PostgreSQL integration
class TestIdentityVerifier implements IdentityVerifier {
  private readonly tokens = new Map<string, VerificationResult>();

  register(token: string, principal: { subject: string; issuerEmail?: string }) {
    this.tokens.set(token, { kind: 'verified', principal });
  }

  registerResult(token: string, result: VerificationResult) {
    this.tokens.set(token, result);
  }

  async verify(accessToken: string): Promise<VerificationResult> {
    const res = this.tokens.get(accessToken);
    if (!res) {
      return { kind: 'invalid', reason: 'Unknown test token' };
    }
    return res;
  }
}

describe('PostgreSQL Authentication & Provisioning Suite', { concurrency: false }, () => {
  let container: StartedPostgreSqlContainer;
  let context: DatabaseContext;
  let repository: PostgresFoundationRepository;
  let verifier: TestIdentityVerifier;
  let service: ProductProfileApplicationService;

  before(async () => {
    try {
      container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
        .withDatabase('recut_test')
        .withUsername('recut_test')
        .withPassword('recut-test-password')
        .start();
    } catch (error) {
      if (error instanceof Error && error.message.includes('Could not find a working container runtime strategy')) {
        // Only a missing container runtime is unavailable. Test setup failures must fail the suite.
        return;
      }
      throw error;
    }

    context = createDatabaseContext({
      connectionString: container.getConnectionUri(),
      poolMax: 8,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 10_000,
    });

    await migrateDatabase(context);
    repository = new PostgresFoundationRepository(context.db);
    verifier = new TestIdentityVerifier();
    const productRepo = new PostgresProductProfileRepository(context.db);
    service = new ProductProfileApplicationService(repository, productRepo, productIntelligenceProvider());
  });

  after(async () => {
    if (context) await context.close();
    if (container) await container.stop();
  });

  // AUTH-BE-TC-004 & AUTH-BE-02-TC-011: Concurrent First Requests (HTTP + PostgreSQL)
  // AUTH-BE-TC-004 & AUTH-BE-02-TC-011: Concurrent First Requests with Application Barrier (HTTP + PostgreSQL)
  it('AUTH-BE-02-TC-011: Fastify provisioning request blocked by concurrent actor lock contention is observed in PostgreSQL and unblocks cleanly without duplicate or false collision', async (t) => {
    if (!container || !context) {
      t.skip('PostgreSQL container runtime unavailable');
      return;
    }
    const sub = '00000000-0000-4000-8000-000000000011';
    const email = 'concurrent-http@recut.test';
    const token1 = 'token-for-sub-11-actor-1';
    const token2 = 'token-for-sub-11-actor-2';
    verifier.register(token1, { subject: sub, issuerEmail: email });
    verifier.register(token2, { subject: sub, issuerEmail: email });

    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase', userRepository: repository } as never,
      false,
    );

    // Dedicated connections: barrier client (holds uncommitted insert) and observer client (queries pg_stat_activity)
    const barrierClient = await context.pool.connect();
    const observerClient = await context.pool.connect();
    let barrierCommitted = false;

    try {
      const barrierPid = (await barrierClient.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0].pid;

      // 1. Barrier Actor holds an uncommitted row insert in an open transaction with EXACT same subject and email
      await barrierClient.query('BEGIN');
      await barrierClient.query(
        'INSERT INTO users (id, email, role, status, created_at, updated_at) VALUES ($1, $2, $3, $4, now(), now())',
        [sub, email, 'marketer', 'active'],
      );

      // 2. Dispatch real Fastify Request 1 performing findOrProvisionUser
      let req1Finished = false;
      const req1Promise = app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token1}`,
          'idempotency-key': 'concurrent-race-key-1',
          'content-type': 'application/json',
        },
        payload: { name: 'Race Project 1' },
      }).then((res) => {
        req1Finished = true;
        return res;
      });

      // 3. Dispatch real Fastify Request 2 concurrently for the same subject
      let req2Finished = false;
      const req2Promise = app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token2}`,
          'idempotency-key': 'concurrent-race-key-2',
          'content-type': 'application/json',
        },
        payload: { name: 'Race Project 2' },
      }).then((res) => {
        req2Finished = true;
        return res;
      });

      // 4. Observable verification barrier: poll pg_stat_activity via dedicated observer connection
      // Polling observes the database catalog state; sleep is NOT used as proof of race.
      const deadline = performance.now() + 5_000;
      let observedLockContention = false;
      let blockedFastifyPid: number | null = null;

      while (performance.now() < deadline) {
        const stat = await observerClient.query<{
          pid: number;
          wait_event_type: string | null;
          blockers: number[];
        }>('SELECT pid, wait_event_type, pg_blocking_pids(pid) AS blockers FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [barrierPid]);

        if (stat.rows.length > 0 && stat.rows[0].wait_event_type === 'Lock') {
          observedLockContention = true;
          blockedFastifyPid = stat.rows[0].pid;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 20));
      }

      assert.equal(observedLockContention, true, 'At least one Fastify provisioning request must be observed blocked on the barrier transaction via pg_blocking_pids');
      assert.ok(blockedFastifyPid !== null);
      assert.equal(req1Finished, false, 'Fastify Request 1 must not complete while barrier is held');
      assert.equal(req2Finished, false, 'Fastify Request 2 must not complete while barrier is held');

      // 5. Release barrier: Barrier Actor commits transaction
      await barrierClient.query('COMMIT');
      barrierCommitted = true;

      // 6. Fastify requests unblock cleanly and complete
      const [res1, res2] = await Promise.all([req1Promise, req2Promise]);
      assert.equal(res1.statusCode, 201, `Request 1 failed: ${res1.body}`);
      assert.equal(res2.statusCode, 201, `Request 2 failed: ${res2.body}`);

      // 7. Verify authoritative database state:
      // Exactly 1 row in users table for sub
      const userResult = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM users WHERE id = $1',
        [sub],
      );
      assert.equal(Number(userResult.rows[0]?.count), 1, 'Exactly one users row must exist in database');

      // Both projects created with correct owner_user_id and no duplicate/collision errors
      const proj1Check = await context.pool.query<{ owner_user_id: string }>(
        'SELECT owner_user_id FROM projects WHERE idempotency_key = $1',
        ['concurrent-race-key-1'],
      );
      assert.equal(proj1Check.rows[0]?.owner_user_id, sub, 'Project 1 must be owned by verified sub');

      const proj2Check = await context.pool.query<{ owner_user_id: string }>(
        'SELECT owner_user_id FROM projects WHERE idempotency_key = $1',
        ['concurrent-race-key-2'],
      );
      assert.equal(proj2Check.rows[0]?.owner_user_id, sub, 'Project 2 must be owned by verified sub');
    } finally {
      if (!barrierCommitted) {
        try { await barrierClient.query('ROLLBACK'); } catch { /* ignore */ }
      }
      barrierClient.release();
      observerClient.release();
      await app.close();
    }
  });

  // AUTH-BE-TC-005 & AUTH-BE-02-TC-009: Email Collision (HTTP + PostgreSQL)
  it('AUTH-BE-02-TC-009: Email collision between distinct subjects returns 409 IDENTITY_COLLISION with no user or business rows created for B and User A unaltered', async (t) => {
    if (!container || !context) {
      t.skip('PostgreSQL container runtime unavailable');
      return;
    }
    const subA = '00000000-0000-4000-8000-00000000009a';
    const subB = '00000000-0000-4000-8000-00000000009b';
    const sharedEmail = 'colliding-http-user@recut.test';

    const tokenA = 'token-sub-9a';
    const tokenB = 'token-sub-9b';
    verifier.register(tokenA, { subject: subA, issuerEmail: sharedEmail });
    verifier.register(tokenB, { subject: subB, issuerEmail: sharedEmail });

    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase', userRepository: repository } as never,
      false,
    );

    try {
      // 1. User A calls Fastify route and provisions successfully
      const resA = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenA}`,
          'idempotency-key': 'setup-user-a-key',
          'content-type': 'application/json',
        },
        payload: { name: 'User A Project' },
      });
      assert.equal(resA.statusCode, 201);

      // Verify User A exists in DB and capture full snapshot before collision
      const userACheck = await context.pool.query<Record<string, unknown>>(
        'SELECT * FROM users WHERE id = $1',
        [subA],
      );
      assert.equal(userACheck.rowCount, 1);
      assert.equal(userACheck.rows[0]?.email, sharedEmail);
      const userABefore = userACheck.rows[0];

      // 2. User B (different sub, same email) calls Fastify route
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${tokenB}`,
          'idempotency-key': 'collide-user-b-key',
          'content-type': 'application/json',
        },
        payload: { name: 'User B Project' },
      });

      // Must return HTTP 409 IDENTITY_COLLISION with generic details, no leaked data
      assert.equal(resB.statusCode, 409);
      const bodyB = JSON.parse(resB.body);
      assert.equal(bodyB.code, 'IDENTITY_COLLISION');
      assert.deepEqual(bodyB.details, {});
      assert.doesNotMatch(resB.body, new RegExp(subA, 'i'), 'Must not leak User A sub');

      // Verify database state: User A is unaltered (identical snapshot)
      const userAAfterCheck = await context.pool.query<Record<string, unknown>>(
        'SELECT * FROM users WHERE id = $1',
        [subA],
      );
      assert.deepEqual(userAAfterCheck.rows[0], userABefore, 'User A row must remain completely unaltered after collision');

      // User B must NOT exist in users table
      const userBCheck = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM users WHERE id = $1',
        [subB],
      );
      assert.equal(Number(userBCheck.rows[0]?.count), 0, 'User B must not exist in users table');

      // Assert no business rows (projects) were created for User B or with B idempotency key
      const projBCheck = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM projects WHERE owner_user_id = $1 OR idempotency_key = $2',
        [subB, 'collide-user-b-key'],
      );
      assert.equal(Number(projBCheck.rows[0]?.count), 0, 'No business rows (projects) may be created for User B or with B idempotency key');
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-TC-010 & AUTH-BE-02-TC-010: Committed Disabled Account Rejection (HTTP + PostgreSQL)
  it('AUTH-BE-02-TC-010: Committed status=disabled in PostgreSQL rejects subsequent Fastify requests with 401 UNAUTHORIZED', async (t) => {
    if (!container || !context) {
      t.skip('PostgreSQL container runtime unavailable');
      return;
    }
    const sub = '00000000-0000-4000-8000-000000000100';
    const email = 'disable-toggle@recut.test';
    const token = 'token-disable-toggle';
    verifier.register(token, { subject: sub, issuerEmail: email });

    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase', userRepository: repository } as never,
      false,
    );

    try {
      // 1. Initial request succeeds
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token}`,
          'idempotency-key': 'before-disable-key',
          'content-type': 'application/json',
        },
        payload: { name: 'Before Disable Project' },
      });
      assert.equal(res1.statusCode, 201);

      // 2. Commit status='disabled' in PostgreSQL
      await context.pool.query('UPDATE users SET status = $1, updated_at = now() WHERE id = $2', ['disabled', sub]);

      // Verify status is indeed disabled in PostgreSQL
      const statusCheck = await context.pool.query<{ status: string }>('SELECT status FROM users WHERE id = $1', [sub]);
      assert.equal(statusCheck.rows[0]?.status, 'disabled');

      // 3. Subsequent request with the same valid JWT must be rejected with 401 UNAUTHORIZED
      const res2 = await app.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${token}`,
          'idempotency-key': 'after-disable-key',
          'content-type': 'application/json',
        },
        payload: { name: 'After Disable Project' },
      });
      assert.equal(res2.statusCode, 401);
      const body2 = JSON.parse(res2.body);
      assert.equal(body2.code, 'UNAUTHORIZED');
      assert.deepEqual(body2.details, {});
      assert.match(body2.message, /disabled/i);

      // 4. Assert zero project rows created for the rejected request after disable
      const afterDisableProjects = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM projects WHERE idempotency_key = $1',
        ['after-disable-key'],
      );
      assert.equal(Number(afterDisableProjects.rows[0]?.count), 0, 'No project row created after account disabled');

      // 5. Assert total project count for this user in DB remains exactly 1 (from Request 1 only)
      const userProjects = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM projects WHERE owner_user_id = $1',
        [sub],
      );
      assert.equal(Number(userProjects.rows[0]?.count), 1, 'Total project count for user must remain exactly 1 (from Request 1 only)');
    } finally {
      await app.close();
    }
  });

  // AUTH-BE-02-TC-013: Dev seed isolation (Supabase mode with RECUT_DEV_TOKEN present)
  it('AUTH-BE-02-TC-013: Supabase mode with RECUT_DEV_TOKEN present rejects dev token with 401 and never seeds local dev user row via production composition', async (t) => {
    if (!container || !context) {
      t.skip('PostgreSQL container runtime unavailable');
      return;
    }
    const localDevId = '00000000-0000-4000-8000-000000000001';
    const devToken = 'recut-dev-token-secret-at-least-24-characters-long';
    const issuer = 'https://supabase-auth.recut.test/auth/v1';
    const audience = 'authenticated';

    const testEnv: NodeJS.ProcessEnv = {
      AUTH_MODE: 'supabase',
      RECUT_DEV_TOKEN: devToken,
      SUPABASE_JWT_ISSUER: issuer,
      SUPABASE_JWT_AUDIENCE: audience,
      AUTH_CLOCK_TOLERANCE_SECONDS: '5', RECUT_MEDIA_STORAGE: 'memory',
    };

    // 1. Run actual production composition - production startup and test call the exact same function
    const { app: composedApp } = await composeApp({
      env: testEnv,
      database: context,
      logger: false,
    });

    try {
      // 2. Confirm in database that dev user row is NOT seeded by composeApp
      const devRow = await context.pool.query<{ id: string }>('SELECT id FROM users WHERE id = $1', [localDevId]);
      assert.equal(devRow.rowCount, 0, 'Dev user row (localOwnerId) must not be seeded in database when AUTH_MODE=supabase');

      // 3. Send request with Authorization: Bearer ${RECUT_DEV_TOKEN} to Fastify route
      const response = await composedApp.inject({
        method: 'POST',
        url: '/api/v1/projects',
        headers: {
          authorization: `Bearer ${devToken}`,
          'idempotency-key': 'tc-013-dev-token-attempt',
          'content-type': 'application/json',
        },
        payload: { name: 'Dev Token Forbidden Project' },
      });

      // 4. Assert HTTP 401 UNAUTHORIZED, error code UNAUTHORIZED, details {}
      assert.equal(response.statusCode, 401);
      const body = JSON.parse(response.body);
      assert.equal(body.code, 'UNAUTHORIZED');
      assert.deepEqual(body.details, {});

      // 5. Assert 0 project rows were created in DB
      const projCheck = await context.pool.query<{ count: string }>(
        'SELECT count(*)::int AS count FROM projects WHERE idempotency_key = $1',
        ['tc-013-dev-token-attempt'],
      );
      assert.equal(Number(projCheck.rows[0]?.count), 0, 'Zero project rows must be created for rejected dev token');
    } finally {
      await composedApp.close();
    }
  });

  // AUTH-BE-02-TC-002-003-006-008: Database 0-write verification on PostgreSQL for rejected authentication requests
  it('AUTH-BE-02-TC-002-003-006-008: Rejected requests (expired TC-002, bad iat/TTL TC-003, header injection TC-006, outage/unknown kid TC-008) cause 0 writes in PostgreSQL users and projects tables', async (t) => {
    if (!container || !context) {
      t.skip('PostgreSQL container runtime unavailable');
      return;
    }
    const app = buildFastifyApp(
      service,
      { verifier, mode: 'supabase', userRepository: repository } as never,
      false,
    );

    // Register simulated tokens for rejected scenarios
    verifier.registerResult('token-expired-tc002', { kind: 'invalid', reason: 'Token expired beyond clock tolerance' });
    verifier.registerResult('token-huge-ttl-tc003', { kind: 'invalid', reason: 'Token lifetime exceeds maximum permitted TTL' });
    verifier.registerResult('token-missing-iat-tc003', { kind: 'invalid', reason: 'Token missing required iat claim' });
    verifier.registerResult('token-header-inject-tc006', { kind: 'invalid', reason: 'Untrusted attacker jku/x5u header ignored' });
    verifier.registerResult('token-unknown-kid-tc008', { kind: 'invalid', reason: 'JWKS unknown kid' });
    verifier.registerResult('token-jwks-outage-tc008', { kind: 'unavailable', reason: 'Remote JWKS simulated outage' });

    const rejectedScenarios = [
      { name: 'TC-002: Expired token', token: 'token-expired-tc002', expectedStatus: 401, expectedCode: 'UNAUTHORIZED' },
      { name: 'TC-003: Huge TTL token', token: 'token-huge-ttl-tc003', expectedStatus: 401, expectedCode: 'UNAUTHORIZED' },
      { name: 'TC-003: Missing iat token', token: 'token-missing-iat-tc003', expectedStatus: 401, expectedCode: 'UNAUTHORIZED' },
      { name: 'TC-006: Header injection token', token: 'token-header-inject-tc006', expectedStatus: 401, expectedCode: 'UNAUTHORIZED' },
      { name: 'TC-008: Unknown kid on healthy JWKS', token: 'token-unknown-kid-tc008', expectedStatus: 401, expectedCode: 'UNAUTHORIZED' },
      { name: 'TC-008: Cold JWKS outage', token: 'token-jwks-outage-tc008', expectedStatus: 503, expectedCode: 'SERVICE_UNAVAILABLE' },
    ];

    try {
      for (const scenario of rejectedScenarios) {
        // 1. Snapshot database counts before request
        const usersBefore = await context.pool.query<{ count: string }>('SELECT count(*)::int AS count FROM users');
        const projectsBefore = await context.pool.query<{ count: string }>('SELECT count(*)::int AS count FROM projects');
        const userCountBefore = Number(usersBefore.rows[0]?.count);
        const projectCountBefore = Number(projectsBefore.rows[0]?.count);

        // 2. Dispatch rejected Fastify request
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/projects',
          headers: {
            authorization: `Bearer ${scenario.token}`,
            'idempotency-key': `rejected-0write-${scenario.token}`,
            'content-type': 'application/json',
          },
          payload: { name: `Rejected Project for ${scenario.name}` },
        });

        assert.equal(res.statusCode, scenario.expectedStatus, `${scenario.name} must return ${scenario.expectedStatus}`);
        const body = JSON.parse(res.body);
        assert.equal(body.code, scenario.expectedCode);
        assert.deepEqual(body.details, {});

        // 3. Snapshot database counts after request
        const usersAfter = await context.pool.query<{ count: string }>('SELECT count(*)::int AS count FROM users');
        const projectsAfter = await context.pool.query<{ count: string }>('SELECT count(*)::int AS count FROM projects');
        const userCountAfter = Number(usersAfter.rows[0]?.count);
        const projectCountAfter = Number(projectsAfter.rows[0]?.count);

        // 4. Assert 0 database writes occurred in both tables
        assert.equal(userCountAfter, userCountBefore, `${scenario.name} must produce exactly 0 writes in users table`);
        assert.equal(projectCountAfter, projectCountBefore, `${scenario.name} must produce exactly 0 writes in projects table`);
      }
    } finally {
      await app.close();
    }
  });
});
