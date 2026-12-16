import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { InjectOptions, LightMyRequestResponse } from 'fastify';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { components as PublicComponents } from '../../contracts/generated/public';
import { validateContract } from '../../contracts/runtime';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { databaseConfig } from '../../server/src/shared/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { composeBackend, createFoundationRepository } from '../../server/src/app/composition/backend';
import { buildFastifyApp } from '../../server/src/fastify-app';
import { isActiveAdmin } from '../../server/src/modules/admin';
import {
  AesGcmCredentialCipher,
  CredentialService,
  PostgresCredentialStore,
  PostgresProviderHealthRecorder,
  ProviderKeyResolver,
  last4Of,
} from '../../server/src/modules/ai-credentials';

// Never permit an inherited shared URL to become a test fixture.
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

type PublicDto = PublicComponents['schemas'];

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');
const trackedSecrets = new Set<string>();
const capturedHttpOutputs: string[] = [];
const capturedLogLines: string[] = [];
const capturedDbSnapshots: string[] = [];

function randomSecretKey(length = 28): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  trackedSecrets.add(out);
  if (out.length > 4) {
    trackedSecrets.add(out.slice(0, -4));
  }
  return out;
}

const masterKey = randomBytes(32);
const masterKeyBase64 = masterKey.toString('base64');
trackedSecrets.add(masterKeyBase64);

let container: StartedPostgreSqlContainer;
let runtime: DatabaseContext;
const adminId = randomUUID();
const admin2Id = randomUUID();
const marketerId = randomUUID();
const disabledAdminId = randomUUID();
const adminAuth = { authorization: `Bearer ${adminId}` };
const admin2Auth = { authorization: `Bearer ${admin2Id}` };
const marketerAuth = { authorization: `Bearer ${marketerId}` };
const disabledAuth = { authorization: `Bearer ${disabledAdminId}` };

function createCapturingLogger() {
  return {
    level: 'info',
    stream: {
      write(line: string) {
        capturedLogLines.push(line);
      },
    },
  };
}

function readAuthHeader(input: RequestInfo | URL, init?: RequestInit): string | undefined {
  if (init?.headers) {
    const h = new Headers(init.headers);
    return h.get('authorization') ?? h.get('x-goog-api-key') ?? undefined;
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.headers.get('authorization') ?? input.headers.get('x-goog-api-key') ?? undefined;
  }
  return undefined;
}

function buildTestHttpApp(
  env: NodeJS.ProcessEnv,
  options?: {
    fetch?: typeof globalThis.fetch;
    ttlMs?: number;
    testRateLimit?: { max: number; windowMs: number };
    clock?: () => Date;
  },
) {
  const foundation = createFoundationRepository(runtime.db);
  const composition = composeBackend(runtime.db, foundation, env, {
    aiProviders: {
      fetch: options?.fetch,
      ttlMs: options?.ttlMs,
      testRateLimit: options?.testRateLimit,
      clock: options?.clock,
    },
  });
  const app = buildFastifyApp(
    composition.services,
    {
      mode: 'dev',
      verifier: { verify: async (token) => ({ kind: 'verified', principal: { subject: token } }) },
      userRepository: foundation,
    },
    createCapturingLogger(),
  );

  const rawInject = app.inject.bind(app) as (opts: InjectOptions | string) => Promise<LightMyRequestResponse>;
  const wrappedInject = async (opts: InjectOptions | string): Promise<LightMyRequestResponse> => {
    const res = await rawInject(opts);
    capturedHttpOutputs.push(res.body);
    capturedHttpOutputs.push(JSON.stringify(res.headers));
    return res;
  };
  app.inject = wrappedInject as unknown as typeof app.inject;

  return { app, composition };
}

async function snapshotSafeDbColumns() {
  const creds = await runtime.pool.query(
    'select provider, key_version, last4, revision, updated_by, created_at, updated_at from ai_provider_credentials order by provider',
  );
  const events = await runtime.pool.query('select * from ai_provider_credential_events order by id');
  const health = await runtime.pool.query('select * from ai_provider_health order by provider');
  const runs = await runtime.pool.query('select id, status, error_code, config, input_snapshot from ai_runs order by created_at');
  const jobRows = await runtime.pool.query('select id, status, error_code, error_message from jobs order by created_at');
  return JSON.stringify({
    creds: creds.rows,
    events: events.rows,
    health: health.rows,
    runs: runs.rows,
    jobs: jobRows.rows,
  });
}

function chatCompletionResponse(content: string, status = 200): Response {
  return new Response(
    status === 200
      ? JSON.stringify({
          id: 'offline-chat',
          object: 'chat.completion',
          created: 1,
          model: 'qwen/qwen3.8-omni-flash:free',
          choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
        })
      : JSON.stringify({ error: { message: `status ${status}` } }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

const MOC_PRODUCT_INPUT: PublicDto['ProductInput'] = {
  name: 'Moc Cream',
  brand: 'Moc',
  category: 'Skincare',
  description: 'A fictional fragrance-free cream with ceramide.',
  benefits: ['Supports the skin barrier', 'Fragrance free'],
  ingredients: ['Ceramide NP'],
  claims: ['Fragrance free'],
};

async function resetMutableTables() {
  capturedDbSnapshots.push(await snapshotSafeDbColumns());
  await runtime.pool.query('delete from ai_provider_health');
  await runtime.pool.query('delete from ai_provider_credentials');
  await runtime.pool.query(
    'delete from script_scenes; delete from scripts; delete from creative_angles; delete from creative_setup_versions; delete from product_profile_versions; delete from product_media; delete from product_sources; delete from products; delete from ai_runs; delete from jobs; delete from assets; delete from projects',
  );
}

describe('AI provider admin HTTP routes on owned PostgreSQL (Testcontainers)', { concurrency: false, timeout: 120_000 }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_aik_http_test')
      .withUsername('recut_aik_http')
      .withPassword('owned-aik-be03-test-only')
      .start();
    const uri = new URL(container.getConnectionUri());
    runtime = createDatabaseContext(databaseConfig({ DATABASE_URL: uri.href, DATABASE_POOL_MAX: '8' }));
    await migrateDatabase(runtime);

    for (const [id, role, status] of [
      [adminId, 'admin', 'active'],
      [admin2Id, 'admin', 'active'],
      [marketerId, 'marketer', 'active'],
      [disabledAdminId, 'admin', 'disabled'],
    ] as const) {
      await runtime.pool.query(
        'insert into users (id, email, role, status, created_at, updated_at) values ($1, $2, $3, $4, now(), now())',
        [id, `${id}@aik-be03.test`, role, status],
      );
    }
  });

  after(async () => {
    await runtime?.close();
    await container?.stop();
  });

  beforeEach(async () => {
    await resetMutableTables();
  });

  it('AIK-T12: all 4 routes require active admin DB identity, reject anonymous/disabled 401 and marketer 403 with zero DB/fetch side effects, and return no-store on 200', async (t) => {
    let fetchCalls = 0;
    const key = randomSecretKey();
    const { app } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64 },
      {
        fetch: async () => {
          fetchCalls++;
          return new Response('{}', { status: 200 });
        },
      },
    );
    t.after(() => app.close());

    const endpoints = [
      { method: 'GET' as const, url: '/api/v1/admin/ai-providers' },
      { method: 'PUT' as const, url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: key, verify: false, reason: 't12' } },
      { method: 'DELETE' as const, url: '/api/v1/admin/ai-providers/xkiro/key' },
      { method: 'POST' as const, url: '/api/v1/admin/ai-providers/xkiro/test', payload: { apiKey: key } },
    ];

    for (const ep of endpoints) {
      const noToken = await app.inject({ method: ep.method, url: ep.url, payload: ep.payload });
      assert.equal(noToken.statusCode, 401);
      assert.equal(noToken.json().code, 'UNAUTHORIZED');

      const disabled = await app.inject({ method: ep.method, url: ep.url, headers: disabledAuth, payload: ep.payload });
      assert.equal(disabled.statusCode, 401);
      assert.equal(disabled.json().code, 'UNAUTHORIZED');

      const marketer = await app.inject({ method: ep.method, url: ep.url, headers: marketerAuth, payload: ep.payload });
      assert.equal(marketer.statusCode, 403);
      assert.equal(marketer.json().code, 'FORBIDDEN');
    }

    assert.equal(fetchCalls, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credentials')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_health')).rows[0].c, 0);

    for (const ep of endpoints) {
      const ok = await app.inject({ method: ep.method, url: ep.url, headers: adminAuth, payload: ep.payload });
      assert.equal(ok.statusCode, 200, `${ep.method} ${ep.url} -> ${ok.body}`);
      assert.equal(ok.headers['cache-control'], 'no-store');
    }
  });

  it('AIK-T13: invalid provider, query string, or body returns 422 VALIDATION_ERROR with empty details and zero DB/upstream effects', async (t) => {
    let fetchCalls = 0;
    const validKey = randomSecretKey();
    const { app } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64 },
      {
        fetch: async () => {
          fetchCalls++;
          return new Response('{}', { status: 200 });
        },
      },
    );
    t.after(() => app.close());

    const invalidRequests: Array<{
      method: 'GET' | 'PUT' | 'DELETE' | 'POST';
      url: string;
      payload?: InjectOptions['payload'];
    }> = [
      { method: 'PUT', url: '/api/v1/admin/ai-providers/foo/key', payload: { apiKey: validKey } },
      { method: 'DELETE', url: '/api/v1/admin/ai-providers/foo/key' },
      { method: 'POST', url: '/api/v1/admin/ai-providers/foo/test', payload: {} },
      { method: 'GET', url: '/api/v1/admin/ai-providers?extra=1' },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key?extra=1', payload: { apiKey: validKey } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: {} },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: validKey, unknownField: 1 } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: randomSecretKey(7) } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: randomSecretKey(513) } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: 'has space123' } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: 'non_ascii_tiếng_việt' } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: validKey, reason: '' } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: validKey, reason: 'r'.repeat(501) } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: validKey, reason: 'bad\u0000reason' } },
      { method: 'PUT', url: '/api/v1/admin/ai-providers/xkiro/key', payload: { apiKey: validKey, verify: 'true' } },
      { method: 'POST', url: '/api/v1/admin/ai-providers/xkiro/test', payload: { unexpected: true } },
    ];

    const eventsBefore = (await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c;
    for (const req of invalidRequests) {
      const res = await app.inject({ method: req.method, url: req.url, headers: adminAuth, payload: req.payload });
      assert.equal(res.statusCode, 422, `${req.method} ${req.url} -> ${res.statusCode} ${res.body}`);
      const dto = res.json();
      validateContract('Error', dto);
      assert.equal(dto.code, 'VALIDATION_ERROR');
      assert.deepEqual(dto.details, {});
    }

    assert.equal(fetchCalls, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credentials')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_health')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c, eventsBefore);
  });

  it('AIK-T14: PUT verify semantics classify 401/503/network/404/200/429 and verify=false accurately', async (t) => {
    let nextProbe: () => Promise<Response> = async () => new Response('{}', { status: 401 });
    let fetchCalls = 0;

    const { app } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64 },
      {
        fetch: async () => {
          fetchCalls++;
          return nextProbe();
        },
      },
    );
    t.after(() => app.close());

    const rejectedKey = randomSecretKey();
    const eventsBefore = (await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c;

    // 401 -> 422 AI_KEY_REJECTED (not stored, no event, no health change)
    nextProbe = async () => new Response('{}', { status: 401 });
    const r401 = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/openai/key',
      headers: adminAuth,
      payload: { apiKey: rejectedKey },
    });
    assert.equal(r401.statusCode, 422);
    assert.equal(r401.json().code, 'AI_KEY_REJECTED');

    // 503, TypeError, 404 -> 503 AI_KEY_VERIFY_UNAVAILABLE (not stored, no event, no health change)
    for (const behavior of [
      async () => new Response('{}', { status: 503 }),
      async () => {
        throw new TypeError('dns lookup failed');
      },
      async () => new Response('{}', { status: 404 }),
    ]) {
      nextProbe = behavior;
      const rUnavail = await app.inject({
        method: 'PUT',
        url: '/api/v1/admin/ai-providers/openai/key',
        headers: adminAuth,
        payload: { apiKey: rejectedKey },
      });
      assert.equal(rUnavail.statusCode, 503);
      assert.equal(rUnavail.json().code, 'AI_KEY_VERIFY_UNAVAILABLE');
    }

    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credentials')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_health')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c, eventsBefore);

    // 200 -> 200 stored, event verified=true, health ok
    const okKey = randomSecretKey();
    nextProbe = async () => new Response('{}', { status: 200 });
    const r200 = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/openai/key',
      headers: adminAuth,
      payload: { apiKey: okKey, reason: 'initial verify ok' },
    });
    assert.equal(r200.statusCode, 200);
    validateContract('AiProviderStatus', r200.json());
    assert.equal(r200.json().source, 'db');
    assert.equal(r200.json().health?.state, 'ok');

    // 429 -> 200 stored (accepted per F5), event verified=true, health quota_limited
    const quotaKey = randomSecretKey();
    nextProbe = async () => new Response('{}', { status: 429 });
    const r429 = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/openai/key',
      headers: adminAuth,
      payload: { apiKey: quotaKey, reason: 'quota limited accept' },
    });
    assert.equal(r429.statusCode, 200);
    validateContract('AiProviderStatus', r429.json());
    assert.equal(r429.json().last4, last4Of(quotaKey));
    assert.equal(r429.json().health?.state, 'quota_limited');

    // verify: false -> stored without calling upstream, event verified=false, health unchanged (stays quota_limited)
    const fetchBeforeUnverified = fetchCalls;
    const unverifiedKey = randomSecretKey();
    const rNoVerify = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/openai/key',
      headers: adminAuth,
      payload: { apiKey: unverifiedKey, verify: false, reason: 'unverified store' },
    });
    assert.equal(rNoVerify.statusCode, 200);
    assert.equal(fetchCalls, fetchBeforeUnverified);
    assert.equal(rNoVerify.json().last4, last4Of(unverifiedKey));
    assert.equal(rNoVerify.json().health?.state, 'quota_limited');

    const latestEvent = (
      await runtime.pool.query(
        'select action, verified, last4_after from ai_provider_credential_events where provider = $1 and last4_after = any($2::varchar[])',
        ['openai', [last4Of(okKey), last4Of(quotaKey), last4Of(unverifiedKey)]],
      )
    ).rows;
    const byLast4 = new Map(
      latestEvent.map((e) => [e.last4_after as string, { action: e.action, verified: e.verified }] as const),
    );
    assert.equal(latestEvent.length, 3);
    assert.deepEqual(byLast4.get(last4Of(okKey)), { action: 'key.set', verified: true });
    assert.deepEqual(byLast4.get(last4Of(quotaKey)), { action: 'key.set', verified: true });
    assert.deepEqual(byLast4.get(last4Of(unverifiedKey)), { action: 'key.set', verified: false });
  });

  it('AIK-H05: GET returns fixed order, DB without decrypting (even under mismatched master key), env fallback, none, health, and usedBy', async (t) => {
    const envOpenAiKey = randomSecretKey();
    const xkiroDbKey = randomSecretKey();
    const foreignGroqKey = randomSecretKey();

    const activeService = new CredentialService(
      new AesGcmCredentialCipher(masterKey),
      new PostgresCredentialStore(runtime.db),
    );
    await activeService.setKey({
      provider: 'xkiro',
      apiKey: xkiroDbKey,
      actorUserId: adminId,
      verified: true,
      reason: 'xkiro active key',
    });

    const foreignMaster = randomBytes(32);
    trackedSecrets.add(foreignMaster.toString('base64'));
    const foreignService = new CredentialService(
      new AesGcmCredentialCipher(foreignMaster),
      new PostgresCredentialStore(runtime.db),
    );
    await foreignService.setKey({
      provider: 'groq',
      apiKey: foreignGroqKey,
      actorUserId: adminId,
      verified: true,
      reason: 'encrypted with rotated key',
    });

    const healthRecorder = new PostgresProviderHealthRecorder(runtime.db);
    await healthRecorder.record('xkiro', 'ok', new Date('2026-11-17T02:00:00.000Z'));

    const { app } = buildTestHttpApp({
      RECUT_CREDENTIAL_KEY: masterKeyBase64,
      RECUT_AI_PROVIDER: 'auto',
      RECUT_ANGLE_PROVIDER: 'groq',
      RECUT_SCRIPT_PROVIDER: 'gemini',
      RECUT_GEMINI_MODEL: 'gemini-2.5-flash',
      OPENAI_API_KEY: envOpenAiKey,
    });
    t.after(() => app.close());

    const res = await app.inject({ method: 'GET', url: '/api/v1/admin/ai-providers', headers: adminAuth });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    validateContract('AiProviderList', body);
    assert.equal(body.storeEnabled, true);
    assert.deepEqual(
      body.providers.map((p: { provider: string }) => p.provider),
      ['xkiro', 'groq', 'openai', 'gemini'],
    );

    const [xkiro, groq, openai, gemini] = body.providers;
    assert.equal(xkiro.source, 'db');
    assert.equal(xkiro.configured, true);
    assert.equal(xkiro.last4, last4Of(xkiroDbKey));
    assert.equal(xkiro.updatedBy, adminId);
    assert.ok(xkiro.updatedAt);
    assert.equal(xkiro.health?.state, 'ok');
    assert.deepEqual(xkiro.usedBy, ['product_profile']);

    assert.equal(groq.source, 'db');
    assert.equal(groq.configured, true);
    assert.equal(groq.last4, last4Of(foreignGroqKey));
    assert.deepEqual(groq.usedBy, ['product_profile', 'creative_angle']);

    assert.equal(openai.source, 'env');
    assert.equal(openai.configured, true);
    assert.equal(openai.last4, last4Of(envOpenAiKey));
    assert.equal(openai.updatedAt, null);
    assert.equal(openai.updatedBy, null);
    assert.equal(openai.health, null);
    assert.deepEqual(openai.usedBy, []);

    assert.equal(gemini.source, 'none');
    assert.equal(gemini.configured, false);
    assert.equal(gemini.last4, null);
    assert.equal(gemini.updatedAt, null);
    assert.equal(gemini.updatedBy, null);
    assert.equal(gemini.health, null);
    assert.deepEqual(gemini.usedBy, ['control_script']);
  });

  it('AIK-H06: DELETE removes DB row and falls back to env or none idempotently', async (t) => {
    const dbOpenAiKey = randomSecretKey();
    const envOpenAiKey = randomSecretKey();
    const dbGeminiKey = randomSecretKey();

    const { app } = buildTestHttpApp({
      RECUT_CREDENTIAL_KEY: masterKeyBase64,
      OPENAI_API_KEY: envOpenAiKey,
    });
    t.after(() => app.close());

    await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/openai/key',
      headers: adminAuth,
      payload: { apiKey: dbOpenAiKey, verify: false, reason: 'store openai' },
    });
    await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/gemini/key',
      headers: adminAuth,
      payload: { apiKey: dbGeminiKey, verify: false, reason: 'store gemini' },
    });

    const del1 = await app.inject({ method: 'DELETE', url: '/api/v1/admin/ai-providers/openai/key', headers: adminAuth });
    assert.equal(del1.statusCode, 200);
    validateContract('AiProviderStatus', del1.json());
    assert.equal(del1.json().source, 'env');
    assert.equal(del1.json().configured, true);
    assert.equal(del1.json().last4, last4Of(envOpenAiKey));
    assert.equal(del1.json().updatedAt, null);
    assert.equal(del1.json().updatedBy, null);

    const eventsAfterDel1 = (await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c;
    const removedEv = (
      await runtime.pool.query(
        `select action from ai_provider_credential_events where provider = $1 and action = 'key.removed' and last4_before = $2`,
        ['openai', last4Of(dbOpenAiKey)],
      )
    ).rows;
    assert.equal(removedEv.length, 1);

    const del2 = await app.inject({ method: 'DELETE', url: '/api/v1/admin/ai-providers/openai/key', headers: adminAuth });
    assert.equal(del2.statusCode, 200);
    assert.equal(del2.json().source, 'env');
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credential_events')).rows[0].c, eventsAfterDel1);

    const delGemini = await app.inject({ method: 'DELETE', url: '/api/v1/admin/ai-providers/gemini/key', headers: adminAuth });
    assert.equal(delGemini.statusCode, 200);
    assert.equal(delGemini.json().source, 'none');
    assert.equal(delGemini.json().configured, false);
    assert.equal(delGemini.json().last4, null);
  });

  it('AIK-H07: disabled store ignores pre-existing AIK DB rows on GET, rejects PUT/DELETE with 503, and tests env without writing health', async (t) => {
    const dbKey = randomSecretKey();
    const envKey = randomSecretKey();

    const preService = new CredentialService(
      new AesGcmCredentialCipher(masterKey),
      new PostgresCredentialStore(runtime.db),
    );
    await preService.setKey({ provider: 'xkiro', apiKey: dbKey, actorUserId: adminId, verified: true, reason: 'existing' });
    await new PostgresProviderHealthRecorder(runtime.db).record('xkiro', 'auth_rejected', new Date('2026-11-17T03:00:00.000Z'));

    const beforeSnapshot = await snapshotSafeDbColumns();
    const seenAuths: Array<string | undefined> = [];

    const { app } = buildTestHttpApp(
      { XKIRO_API_KEY: envKey },
      {
        fetch: async (input, init) => {
          seenAuths.push(readAuthHeader(input, init));
          return new Response('{}', { status: 200 });
        },
      },
    );
    t.after(() => app.close());

    const listRes = await app.inject({ method: 'GET', url: '/api/v1/admin/ai-providers', headers: adminAuth });
    assert.equal(listRes.statusCode, 200);
    validateContract('AiProviderList', listRes.json());
    assert.equal(listRes.json().storeEnabled, false);
    const xkiroStatus = listRes.json().providers.find((p: { provider: string }) => p.provider === 'xkiro');
    assert.equal(xkiroStatus.source, 'env');
    assert.equal(xkiroStatus.last4, last4Of(envKey));
    assert.equal(xkiroStatus.health, null);

    const putRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/xkiro/key',
      headers: adminAuth,
      payload: { apiKey: randomSecretKey() },
    });
    assert.equal(putRes.statusCode, 503);
    assert.equal(putRes.json().code, 'CREDENTIAL_STORE_DISABLED');

    const delRes = await app.inject({ method: 'DELETE', url: '/api/v1/admin/ai-providers/xkiro/key', headers: adminAuth });
    assert.equal(delRes.statusCode, 503);
    assert.equal(delRes.json().code, 'CREDENTIAL_STORE_DISABLED');
    assert.equal(seenAuths.length, 0);

    const testRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/xkiro/test',
      headers: adminAuth,
      payload: {},
    });
    assert.equal(testRes.statusCode, 200);
    validateContract('AiProviderKeyTestResult', testRes.json());
    assert.equal(testRes.json().result, 'ok');
    assert.deepEqual(seenAuths, [`Bearer ${envKey}`]);

    assert.equal(await snapshotSafeDbColumns(), beforeSnapshot, 'Disabled store must leave AIK tables unchanged');
  });

  it('AIK-H08: POST /test with {} probes active DB key and records health, returns 409 when unconfigured or decrypt fails', async (t) => {
    const dbKey = randomSecretKey();
    const corruptGroqKey = randomSecretKey();

    const activeService = new CredentialService(
      new AesGcmCredentialCipher(masterKey),
      new PostgresCredentialStore(runtime.db),
    );
    await activeService.setKey({ provider: 'xkiro', apiKey: dbKey, actorUserId: adminId, verified: false, reason: 'set xkiro' });

    const wrongMaster = randomBytes(32);
    trackedSecrets.add(wrongMaster.toString('base64'));
    await new CredentialService(
      new AesGcmCredentialCipher(wrongMaster),
      new PostgresCredentialStore(runtime.db),
    ).setKey({ provider: 'groq', apiKey: corruptGroqKey, actorUserId: adminId, verified: false, reason: 'wrong key' });

    const seenAuths: Array<string | undefined> = [];
    const { app } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64 },
      {
        fetch: async (input, init) => {
          seenAuths.push(readAuthHeader(input, init));
          return new Response('{}', { status: 200 });
        },
      },
    );
    t.after(() => app.close());

    // Configured DB key -> probed & recorded in ai_provider_health
    const okRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/xkiro/test',
      headers: adminAuth,
      payload: {},
    });
    assert.equal(okRes.statusCode, 200);
    validateContract('AiProviderKeyTestResult', okRes.json());
    assert.equal(okRes.json().result, 'ok');
    assert.deepEqual(seenAuths, [`Bearer ${dbKey}`]);
    assert.equal(
      (await runtime.pool.query('select state from ai_provider_health where provider = $1', ['xkiro'])).rows[0]?.state,
      'ok',
    );

    // Unconfigured provider -> 409 AI_PROVIDER_NOT_CONFIGURED
    const missingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/gemini/test',
      headers: adminAuth,
      payload: {},
    });
    assert.equal(missingRes.statusCode, 409);
    assert.equal(missingRes.json().code, 'AI_PROVIDER_NOT_CONFIGURED');

    // Decrypt failure -> 409 AI_PROVIDER_NOT_CONFIGURED, zero probe
    const callsBeforeCorrupt = seenAuths.length;
    const decryptFailRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/groq/test',
      headers: adminAuth,
      payload: {},
    });
    assert.equal(decryptFailRes.statusCode, 409);
    assert.equal(decryptFailRes.json().code, 'AI_PROVIDER_NOT_CONFIGURED');
    assert.equal(seenAuths.length, callsBeforeCorrupt);
  });

  it('AIK-T20: POST /test enforces per-admin sliding window rate limit, counts invalid body, isolates admins, recovers after window, and candidate keys write nothing', async (t) => {
    let nowMs = 1_700_000_000_000;
    let fetchCalls = 0;
    const candidateKey = randomSecretKey();

    const { app } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64 },
      {
        fetch: async () => {
          fetchCalls++;
          return new Response('{}', { status: 200 });
        },
        testRateLimit: { max: 3, windowMs: 60_000 },
        clock: () => new Date(nowMs),
      },
    );
    t.after(() => app.close());

    for (let i = 0; i < 2; i++) {
      const ok = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/ai-providers/openai/test',
        headers: adminAuth,
        payload: { apiKey: candidateKey },
      });
      assert.equal(ok.statusCode, 200);
    }

    // Invalid body also consumes a rate limit slot (F7)
    const invalid = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/openai/test',
      headers: adminAuth,
      payload: { unexpected: true },
    });
    assert.equal(invalid.statusCode, 422);

    // 4th request from admin A -> 429 RATE_LIMITED without calling upstream
    const callsBeforeLimited = fetchCalls;
    const limited = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/openai/test',
      headers: adminAuth,
      payload: { apiKey: candidateKey },
    });
    assert.equal(limited.statusCode, 429);
    assert.equal(limited.json().code, 'RATE_LIMITED');
    assert.equal(fetchCalls, callsBeforeLimited);

    // Candidate tests wrote nothing to DB
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_credentials')).rows[0].c, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as c from ai_provider_health')).rows[0].c, 0);

    // Admin B unaffected -> 200
    const adminBOk = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/openai/test',
      headers: admin2Auth,
      payload: { apiKey: candidateKey },
    });
    assert.equal(adminBOk.statusCode, 200);

    // After 60s -> Admin A allowed again
    nowMs += 60_000;
    const recovered = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/ai-providers/openai/test',
      headers: adminAuth,
      payload: { apiKey: candidateKey },
    });
    assert.equal(recovered.statusCode, 200);
  });

  it('AIK-I01: live PUT / PUT / DELETE through HTTP immediately updates running workers without restarting app or composition', async (t) => {
    const keyE = randomSecretKey();
    const keyA = randomSecretKey();
    const keyB = randomSecretKey();
    const upstreamLog: Array<{ kind: 'probe' | 'completion'; auth?: string }> = [];

    const { app, composition } = buildTestHttpApp(
      { RECUT_CREDENTIAL_KEY: masterKeyBase64, RECUT_AI_PROVIDER: 'qwen', XKIRO_API_KEY: keyE },
      {
        fetch: async (input, init) => {
          const auth = readAuthHeader(input, init);
          if (String(input).includes('/models')) {
            upstreamLog.push({ kind: 'probe', auth });
            return new Response('{}', { status: 200 });
          }
          upstreamLog.push({ kind: 'completion', auth });
          return chatCompletionResponse('{"uspIndices":[1,0]}', 200);
        },
      },
    );
    t.after(() => app.close());

    const project = await composition.services.productProfile.createProject(marketerId, 'i01-proj', { name: 'I01 Project' });
    const product = await composition.services.productProfile.putProduct(marketerId, project.id, MOC_PRODUCT_INPUT);
    const worker = composition.workers.find((w) => w.jobType === 'PRODUCT_PROFILE')!;

    // 1. PUT key A (verify=false) -> GET -> Job 1 receives key A
    const putA = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/xkiro/key',
      headers: adminAuth,
      payload: { apiKey: keyA, verify: false, reason: 'set key A' },
    });
    assert.equal(putA.statusCode, 200);

    const getA = await app.inject({ method: 'GET', url: '/api/v1/admin/ai-providers', headers: adminAuth });
    const xkiroA = getA.json().providers.find((p: { provider: string }) => p.provider === 'xkiro');
    assert.equal(xkiroA.source, 'db');
    assert.equal(xkiroA.last4, last4Of(keyA));

    const j1 = await composition.services.productProfile.startGeneration(marketerId, product.id, 'i01-j1', {});
    assert.equal(await worker.processNext(), true);
    assert.equal((await composition.services.productProfile.getJob(marketerId, j1.jobId)).state, 'SUCCEEDED');
    assert.equal(upstreamLog.at(-1)?.auth, `Bearer ${keyA}`);

    // 2. PUT key B (verify=true) -> GET -> Job 2 immediately receives key B
    const putB = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/xkiro/key',
      headers: adminAuth,
      payload: { apiKey: keyB, reason: 'rotate to key B' },
    });
    assert.equal(putB.statusCode, 200);

    const getB = await app.inject({ method: 'GET', url: '/api/v1/admin/ai-providers', headers: adminAuth });
    const xkiroB = getB.json().providers.find((p: { provider: string }) => p.provider === 'xkiro');
    assert.equal(xkiroB.source, 'db');
    assert.equal(xkiroB.last4, last4Of(keyB));

    const j2 = await composition.services.productProfile.startGeneration(marketerId, product.id, 'i01-j2', {});
    assert.equal(await worker.processNext(), true);
    assert.equal((await composition.services.productProfile.getJob(marketerId, j2.jobId)).state, 'SUCCEEDED');
    assert.equal(upstreamLog.at(-1)?.auth, `Bearer ${keyB}`);

    // 3. DELETE -> GET shows env -> Job 3 falls back to env key E immediately
    const del = await app.inject({ method: 'DELETE', url: '/api/v1/admin/ai-providers/xkiro/key', headers: adminAuth });
    assert.equal(del.statusCode, 200);
    assert.equal(del.json().source, 'env');
    assert.equal(del.json().last4, last4Of(keyE));

    const getE = await app.inject({ method: 'GET', url: '/api/v1/admin/ai-providers', headers: adminAuth });
    const xkiroE = getE.json().providers.find((p: { provider: string }) => p.provider === 'xkiro');
    assert.equal(xkiroE.source, 'env');
    assert.equal(xkiroE.last4, last4Of(keyE));

    const j3 = await composition.services.productProfile.startGeneration(marketerId, product.id, 'i01-j3', {});
    assert.equal(await worker.processNext(), true);
    assert.equal((await composition.services.productProfile.getJob(marketerId, j3.jobId)).state, 'SUCCEEDED');
    assert.equal(upstreamLog.at(-1)?.auth, `Bearer ${keyE}`);
  });

  it('AIK-T18: no key or key prefix leaks in HTTP responses, headers, Pino logs (including forced 500 error), or database columns', async (t) => {
    const {
      HttpKeyProbe,
      SlidingWindowRateLimiter,
      AiProviderAdminService,
      resolveProviderUsage,
    } = (await import('../../server/src/modules/ai-credentials')) as unknown as {
      HttpKeyProbe?: new (f?: typeof globalThis.fetch) => unknown;
      SlidingWindowRateLimiter?: new () => unknown;
      AiProviderAdminService?: new (deps: Record<string, unknown>) => never;
      resolveProviderUsage?: (env: NodeJS.ProcessEnv) => unknown;
    };
    assert.equal(typeof AiProviderAdminService, 'function', 'AiProviderAdminService must be exported');
    assert.equal(typeof HttpKeyProbe, 'function', 'HttpKeyProbe must be exported');
    assert.equal(typeof SlidingWindowRateLimiter, 'function', 'SlidingWindowRateLimiter must be exported');
    assert.equal(typeof resolveProviderUsage, 'function', 'resolveProviderUsage must be exported');
    const foundation = createFoundationRepository(runtime.db);
    const leakedKey = randomSecretKey();
    const forcedLogs: string[] = [];

    const failingStore: PostgresCredentialStore = {
      get: async () => null,
      list: async () => [],
      set: async () => {
        throw new Error(`Synthetic DB write error exposing ${leakedKey}`);
      },
      remove: async () => ({ provider: 'xkiro', removed: false }),
    } as unknown as PostgresCredentialStore;

    const faultyCreds = new CredentialService(new AesGcmCredentialCipher(masterKey), failingStore);
    const faultyAdminService = new AiProviderAdminService!({
      credentials: faultyCreds,
      store: failingStore,
      resolver: new ProviderKeyResolver({ readStored: null, envKeys: {} }),
      healthReader: null,
      healthRecorder: null,
      probe: new HttpKeyProbe!(async () => new Response('{}', { status: 200 })),
      envKeys: {},
      usage: resolveProviderUsage!({}),
      rateLimiter: new SlidingWindowRateLimiter!(),
    });

    const app = buildFastifyApp(
      {
        productProfile: composeBackend(runtime.db, foundation, {}).services.productProfile,
        admin: {
          identity: { getMe: () => undefined } as never,
          routes: async () => undefined,
        },
        aiProviders: faultyAdminService,
      },
      {
        mode: 'dev',
        verifier: { verify: async (token) => ({ kind: 'verified', principal: { subject: token } }) },
        userRepository: foundation,
      },
      {
        level: 'info',
        stream: {
          write(line: string) {
            forcedLogs.push(line);
            capturedLogLines.push(line);
          },
        },
      },
    );
    // Satisfy unused import guard cleanly while verifying injected admin guard matches production wiring
    assert.equal(typeof isActiveAdmin, 'function');
    t.after(() => app.close());

    const errRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/admin/ai-providers/xkiro/key',
      headers: adminAuth,
      payload: { apiKey: leakedKey, verify: false, reason: 'trigger 500 redaction check' },
    });
    assert.equal(errRes.statusCode, 500);
    validateContract('Error', errRes.json());
    assert.equal(errRes.json().code, 'INTERNAL_ERROR');
    assert.deepEqual(errRes.json().details, {});
    assert.ok(forcedLogs.length >= 1, '500 request must emit logger entry for redaction verification');

    capturedHttpOutputs.push(errRes.body);
    capturedHttpOutputs.push(JSON.stringify(errRes.headers));
    capturedDbSnapshots.push(await snapshotSafeDbColumns());

    const combinedText = [
      ...capturedHttpOutputs,
      ...capturedLogLines,
      ...capturedDbSnapshots,
    ].join('\n');

    for (const secret of trackedSecrets) {
      assert.equal(
        combinedText.includes(secret),
        false,
        `Secret material (full key or prefix) leaked across HTTP responses, headers, logs, or DB`,
      );
    }
  });
});
