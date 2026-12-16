import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { components as PublicComponents } from '../../contracts/generated/public';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { databaseConfig } from '../../server/src/shared/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import {
  AesGcmCredentialCipher,
  CredentialService,
  PostgresCredentialStore,
  type AiProviderId,
} from '../../server/src/modules/ai-credentials';

// Never permit an inherited shared URL to become a test fixture.
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

type PublicDto = PublicComponents['schemas'];

interface BackendCompositionRuntime {
  services: {
    productProfile: {
      createProject(userId: string, key: string, input: PublicDto['CreateProjectRequest']): Promise<PublicDto['Project']>;
      putProduct(userId: string, projectId: string, input: PublicDto['ProductInput']): Promise<PublicDto['Product']>;
      startGeneration(
        userId: string,
        productId: string,
        key: string,
        input: PublicDto['GenerateProductProfileRequest'],
      ): Promise<PublicDto['JobAccepted']>;
      getState(userId: string, projectId: string): Promise<PublicDto['ProductProfileState']>;
      getJob(userId: string, jobId: string): Promise<PublicDto['Job']>;
      retryJob(userId: string, jobId: string): Promise<PublicDto['Job']>;
      confirmProfile(userId: string, profileId: string): Promise<PublicDto['ProductProfile']>;
    };
    creativeSetup: {
      saveSetup(userId: string, projectId: string, input: Record<string, unknown>): Promise<{ id: string }>;
      confirmSetup(userId: string, setupId: string): Promise<{ id: string }>;
    };
    creativeAngle: {
      generate(userId: string, projectId: string, key: string, input: Record<string, unknown>): Promise<PublicDto['JobAccepted']>;
      getJob(userId: string, jobId: string): Promise<PublicDto['Job']>;
    };
  };
  workers: ReadonlyArray<{
    jobType: string;
    processNext(): Promise<boolean>;
  }>;
  aiCredentials?: {
    service: CredentialService;
    resolver: {
      resolve(provider: AiProviderId): Promise<{ apiKey: string; source: 'db' | 'env' } | undefined>;
      invalidate(provider?: AiProviderId): void;
    };
  };
}

interface ComposeBackendFn {
  (
    database: DatabaseContext['db'],
    foundation: unknown,
    env?: NodeJS.ProcessEnv,
    options?: { aiProviders?: { fetch?: typeof globalThis.fetch; ttlMs?: number } },
  ): BackendCompositionRuntime;
}

interface RecorderConstructor {
  new (database: DatabaseContext['db']): {
    record(provider: AiProviderId, state: string, at: Date): Promise<void>;
  };
}

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');
function randomAsciiKey(length = 32): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  return out;
}

// Copied synthetic product fixture & Qwen response pattern from tests/qwen-product-profile.test.ts (no cross-test import)
const MOC_PRODUCT_INPUT: PublicDto['ProductInput'] = {
  name: 'Moc Cream',
  brand: 'Moc',
  category: 'Skincare',
  description: 'A fictional fragrance-free cream with ceramide.',
  benefits: ['Supports the skin barrier', 'Fragrance free'],
  ingredients: ['Ceramide NP'],
  claims: ['Fragrance free'],
};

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
      : JSON.stringify({ error: { message: 'synthetic upstream status ' + status } }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

async function readAuthHeader(input: RequestInfo | URL, init?: RequestInit): Promise<string | undefined> {
  if (init?.headers) {
    const headers = new Headers(init.headers);
    return headers.get('authorization') ?? headers.get('x-goog-api-key') ?? undefined;
  }
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return input.headers.get('authorization') ?? input.headers.get('x-goog-api-key') ?? undefined;
  }
  return undefined;
}

async function loadBackendRuntime() {
  const backendUrl = new URL('../../server/src/app/composition/backend.ts', import.meta.url);
  assert.ok(existsSync(backendUrl), 'Missing server/src/app/composition/backend.ts');
  const backendMod = (await import(backendUrl.href)) as {
    composeBackend: ComposeBackendFn;
    createFoundationRepository: (db: DatabaseContext['db']) => unknown;
  };
  const credsUrl = new URL('../../server/src/modules/ai-credentials/index.ts', import.meta.url);
  const credsMod = (await import(credsUrl.href)) as {
    PostgresProviderHealthRecorder?: RecorderConstructor;
  };
  return { backendMod, credsMod };
}

let container: StartedPostgreSqlContainer;
let runtime: DatabaseContext;
const userId = randomUUID();
const adminId = randomUUID();
const masterKey = randomBytes(32);
const masterKeyBase64 = masterKey.toString('base64');

async function resetAiTables() {
  await runtime.pool.query('delete from ai_provider_health');
  await runtime.pool.query('delete from ai_provider_credentials');
  await runtime.pool.query(
    'delete from script_scenes; delete from scripts; delete from creative_angles; delete from creative_setup_versions; delete from product_profile_versions; delete from product_media; delete from product_sources; delete from products; delete from ai_runs; delete from jobs; delete from assets; delete from projects',
  );
}

describe('AI provider runtime on owned PostgreSQL (Testcontainers)', { concurrency: false, timeout: 120_000 }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_aik_runtime_test')
      .withUsername('recut_aik_runtime')
      .withPassword('owned-aik-be02-test-only')
      .start();
    const uri = new URL(container.getConnectionUri());
    runtime = createDatabaseContext(databaseConfig({ DATABASE_URL: uri.href, DATABASE_POOL_MAX: '8' }));
    await migrateDatabase(runtime);

    for (const [id, role] of [
      [userId, 'marketer'],
      [adminId, 'admin'],
    ] as const) {
      await runtime.pool.query(
        'insert into users (id, email, role, status, created_at, updated_at) values ($1, $2, $3, $4, now(), now())',
        [id, `${id}@aik-be02.test`, role, 'active'],
      );
    }
  });

  after(async () => {
    await runtime?.close();
    await container?.stop();
  });

  beforeEach(async () => {
    await resetAiTables();
  });

  it('AIK-T07: in-flight job preserves initial key across auto failover while next job uses rotated key without restart', async () => {
    const { backendMod } = await loadBackendRuntime();
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const keyA = randomAsciiKey();
    const keyB = randomAsciiKey();

    const fetchLog: Array<{ url: string; auth?: string; bodyModel?: string }> = [];
    const runtimeRef: { composition?: BackendCompositionRuntime } = {};
    let callIndex = 0;

    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      callIndex++;
      const auth = await readAuthHeader(input, init);
      const bodyModel = init?.body ? (JSON.parse(String(init.body)) as { model?: string }).model : undefined;
      fetchLog.push({ url: String(input), auth, bodyModel });

      if (callIndex === 1) {
        // Admin updates xkiro key and invalidates resolver cache mid-job!
        await runtimeRef.composition!.aiCredentials!.service.setKey({
          provider: 'xkiro',
          apiKey: keyB,
          actorUserId: adminId,
          verified: true,
          reason: 'mid-job rotation',
        });
        runtimeRef.composition!.aiCredentials!.resolver.invalidate('xkiro');
        return chatCompletionResponse('', 503);
      }
      return chatCompletionResponse('{"uspIndices":[1,0]}', 200);
    };

    const composition = backendMod.composeBackend(
      runtime.db,
      foundation,
      {
        RECUT_CREDENTIAL_KEY: masterKeyBase64,
        RECUT_AI_PROVIDER: 'auto',
      },
      { aiProviders: { fetch: fakeFetch } },
    );
    runtimeRef.composition = composition;
    assert.ok(composition.aiCredentials, 'Store must be active when RECUT_CREDENTIAL_KEY is provided');

    await composition.aiCredentials!.service.setKey({
      provider: 'xkiro',
      apiKey: keyA,
      actorUserId: adminId,
      verified: true,
      reason: 'initial key A',
    });

    const project = await composition.services.productProfile.createProject(userId, 't07-proj', { name: 'T07 Project' });
    const product = await composition.services.productProfile.putProduct(userId, project.id, MOC_PRODUCT_INPUT);
    const job1 = await composition.services.productProfile.startGeneration(userId, product.id, 't07-job-1', {
      reason: 'job 1',
    });

    assert.equal(await composition.workers[0]!.processNext(), true);
    const job1State = await composition.services.productProfile.getJob(userId, job1.jobId);
    assert.equal(job1State.state, 'SUCCEEDED');

    assert.equal(fetchLog.length, 2, 'Job 1 should failover from xkiro flash to xkiro max');
    assert.equal(fetchLog[0]!.auth, `Bearer ${keyA}`);
    assert.equal(fetchLog[1]!.auth, `Bearer ${keyA}`, 'Backup route in same job must reuse key A (D7)');

    const runs1 = await runtime.pool.query(
      'select status, model from ai_runs where job_id = $1 order by created_at asc',
      [job1.jobId],
    );
    assert.deepEqual(
      runs1.rows.map((r) => r.status),
      ['failed', 'succeeded'],
    );

    const job2 = await composition.services.productProfile.startGeneration(userId, product.id, 't07-job-2', {
      reason: 'job 2',
    });
    assert.equal(await composition.workers[0]!.processNext(), true);
    const job2State = await composition.services.productProfile.getJob(userId, job2.jobId);
    assert.equal(job2State.state, 'SUCCEEDED');

    assert.equal(fetchLog.length, 3);
    assert.equal(fetchLog[2]!.auth, `Bearer ${keyB}`, 'Next job must pick up rotated key B without restart');
  });

  it('AIK-T08: missing key fails retryable with AI_PROVIDER_NOT_CONFIGURED, creates zero runs, avoids fake fallback, then succeeds on retry after setKey', async () => {
    const { backendMod } = await loadBackendRuntime();
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const keyC = randomAsciiKey();

    const fetchAuths: Array<string | undefined> = [];
    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      fetchAuths.push(await readAuthHeader(input, init));
      return chatCompletionResponse('{"uspIndices":[1,0]}', 200);
    };

    const composition = backendMod.composeBackend(
      runtime.db,
      foundation,
      {
        RECUT_CREDENTIAL_KEY: masterKeyBase64,
        RECUT_AI_PROVIDER: 'qwen',
      },
      { aiProviders: { fetch: fakeFetch } },
    );
    assert.ok(composition.aiCredentials);

    const project = await composition.services.productProfile.createProject(userId, 't08-proj', { name: 'T08 Project' });
    const product = await composition.services.productProfile.putProduct(userId, project.id, MOC_PRODUCT_INPUT);
    const accepted = await composition.services.productProfile.startGeneration(userId, product.id, 't08-job-1', {
      reason: 'missing key first attempt',
    });
    assert.equal(accepted.simulated, false, 'JobAccepted.simulated must reflect qwen mode without needing a key');

    assert.equal(await composition.workers[0]!.processNext(), true);
    const failedJob = await composition.services.productProfile.getJob(userId, accepted.jobId);
    assert.equal(failedJob.state, 'FAILED_RETRYABLE');
    assert.equal(failedJob.error?.code, 'AI_PROVIDER_NOT_CONFIGURED');
    assert.equal(failedJob.error?.retryable, true);

    assert.equal(fetchAuths.length, 0, 'fetch must not be called when key is missing');
    const runs = await runtime.pool.query('select count(*)::int as c from ai_runs where job_id = $1', [accepted.jobId]);
    assert.equal(runs.rows[0].c, 0);
    const profiles = await runtime.pool.query(
      'select count(*)::int as c from product_profile_versions where product_id = $1',
      [product.id],
    );
    assert.equal(profiles.rows[0].c, 0, 'No simulated profile fallback may be persisted');

    const healthBefore = await runtime.pool.query('select state from ai_provider_health where provider = $1', ['xkiro']);
    assert.equal(healthBefore.rows[0]?.state, 'not_configured');

    await composition.aiCredentials!.service.setKey({
      provider: 'xkiro',
      apiKey: keyC,
      actorUserId: adminId,
      verified: true,
      reason: 'configure xkiro',
    });
    composition.aiCredentials!.resolver.invalidate('xkiro');

    await composition.services.productProfile.retryJob(userId, accepted.jobId);
    assert.equal(await composition.workers[0]!.processNext(), true);

    const succeededJob = await composition.services.productProfile.getJob(userId, accepted.jobId);
    assert.equal(succeededJob.state, 'SUCCEEDED');
    assert.deepEqual(fetchAuths, [`Bearer ${keyC}`]);

    const state = await composition.services.productProfile.getState(userId, project.id);
    assert.equal(state.profile?.provenance.simulated, false);
    assert.equal(state.profile?.provenance.provider, 'xkiro-qwen');

    const healthAfter = await runtime.pool.query('select state from ai_provider_health where provider = $1', ['xkiro']);
    assert.equal(healthAfter.rows[0]?.state, 'ok');
  });

  it('AIK-T10: Creative Angle auto mode skips missing key, fails over on 503 when both exist, and fails retryable when none exist', async () => {
    const { backendMod } = await loadBackendRuntime();
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const groqKey = randomAsciiKey();
    const xkiroKey = randomAsciiKey();

    let nextBehavior: 'valid' | 'fail-xkiro-503' = 'valid';
    const upstreamCalls: Array<{ url: string; auth?: string }> = [];
    const angleChoicesPayload = JSON.stringify({
      choices: [
        {
          angleType: 'benefit',
          whyFits: 'Lợi ích Hỗ trợ dưỡng ẩm đã khai báo tạo chủ đề cụ thể cho điểm mở đầu giới thiệu sản phẩm cho người xem.',
        },
        {
          angleType: 'demo',
          whyFits: 'Quay cận cảnh bao bì và mẫu sản phẩm giúp tạo điểm mở đầu trực quan cụ thể để người xem tự đối chiếu thông tin.',
        },
        {
          angleType: 'ingredient',
          whyFits: 'Thành phần Ceramide NP đã khai báo tạo hướng giải thích rõ ràng khi đối chiếu trực tiếp với hồ sơ sản phẩm.',
        },
      ],
    });

    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      const url = String(input);
      const auth = await readAuthHeader(input, init);
      upstreamCalls.push({ url, auth });
      if (nextBehavior === 'fail-xkiro-503' && url.includes('api.xkiro.com')) {
        return chatCompletionResponse('', 503);
      }
      return chatCompletionResponse(angleChoicesPayload, 200);
    };

    const composition = backendMod.composeBackend(
      runtime.db,
      foundation,
      {
        RECUT_CREDENTIAL_KEY: masterKeyBase64,
        RECUT_AI_PROVIDER: 'fake',
        RECUT_ANGLE_PROVIDER: 'auto',
      },
      { aiProviders: { fetch: fakeFetch } },
    );
    assert.ok(composition.aiCredentials);

    // Prepare approved Product Profile & Creative Setup
    const project = await composition.services.productProfile.createProject(userId, 't10-proj', { name: 'T10 Project' });
    const product = await composition.services.productProfile.putProduct(userId, project.id, {
      name: 'Mộc Cream',
      brand: 'Mộc',
      category: 'Skincare',
      description: 'Hồ sơ do người dùng cung cấp.',
      benefits: ['Hỗ trợ dưỡng ẩm'],
      ingredients: ['Ceramide NP'],
      claims: [],
    });
    await composition.services.productProfile.startGeneration(userId, product.id, 't10-pp', { reason: 'setup profile' });
    await composition.workers[0]!.processNext();
    const profileState = await composition.services.productProfile.getState(userId, project.id);
    await composition.services.productProfile.confirmProfile(userId, profileState.profile!.id);

    const setup = await composition.services.creativeSetup.saveSetup(userId, project.id, {
      platform: 'TikTok',
      objective: 'Nhận biết',
      durationSeconds: 15,
      aspectRatio: '9:16',
      language: 'vi',
      tone: 'Tự nhiên',
      cta: 'Tìm hiểu sản phẩm',
      creativeConstraints: ['Chỉ quay sản phẩm'],
      claimSafetyConstraints: ['Chỉ dùng thông tin cung cấp'],
      voiceConfig: { enabled: false },
    });
    await composition.services.creativeSetup.confirmSetup(userId, setup.id);

    const angleWorker = composition.workers.find((w) => w.jobType === 'CREATIVE_ANGLE')!;
    assert.ok(angleWorker);

    // (a) Only groq key exists -> routes directly to groq, marks xkiro not_configured
    await composition.aiCredentials!.service.setKey({
      provider: 'groq',
      apiKey: groqKey,
      actorUserId: adminId,
      verified: true,
      reason: 'only groq',
    });
    const angleJob1 = await composition.services.creativeAngle.generate(userId, project.id, 't10-a1', {});
    assert.equal(await angleWorker.processNext(), true);
    assert.equal((await composition.services.creativeAngle.getJob(userId, angleJob1.jobId)).state, 'SUCCEEDED');
    assert.equal(upstreamCalls.length, 1);
    assert.match(upstreamCalls[0]!.url, /api\.groq\.com/);
    assert.equal(upstreamCalls[0]!.auth, `Bearer ${groqKey}`);

    const healthA = await runtime.pool.query(
      'select provider, state from ai_provider_health where provider in ($1, $2) order by provider asc',
      ['groq', 'xkiro'],
    );
    assert.deepEqual(healthA.rows, [
      { provider: 'groq', state: 'ok' },
      { provider: 'xkiro', state: 'not_configured' },
    ]);

    // (b) Both keys exist: angle route order is max(xkiro) -> groq -> flash(xkiro); 503 on xkiro fails over to groq
    await composition.aiCredentials!.service.setKey({
      provider: 'xkiro',
      apiKey: xkiroKey,
      actorUserId: adminId,
      verified: true,
      reason: 'add xkiro',
    });
    composition.aiCredentials!.resolver.invalidate('xkiro');
    nextBehavior = 'fail-xkiro-503';
    upstreamCalls.length = 0;

    const angleJob2 = await composition.services.creativeAngle.generate(userId, project.id, 't10-a2', {});
    assert.equal(await angleWorker.processNext(), true);
    assert.equal((await composition.services.creativeAngle.getJob(userId, angleJob2.jobId)).state, 'SUCCEEDED');
    assert.equal(upstreamCalls.length, 2);
    assert.match(upstreamCalls[0]!.url, /api\.xkiro\.com/);
    assert.equal(upstreamCalls[0]!.auth, `Bearer ${xkiroKey}`);
    assert.match(upstreamCalls[1]!.url, /api\.groq\.com/);
    assert.equal(upstreamCalls[1]!.auth, `Bearer ${groqKey}`);

    const runs2 = await runtime.pool.query(
      'select provider, status from ai_runs where job_id = $1 order by created_at asc',
      [angleJob2.jobId],
    );
    assert.deepEqual(runs2.rows, [
      { provider: 'xkiro-qwen', status: 'failed' },
      { provider: 'groq', status: 'succeeded' },
    ]);

    // (c) Neither key exists -> AI_PROVIDER_NOT_CONFIGURED retryable, 0 ai_runs, 0 fetch calls
    await composition.aiCredentials!.service.removeKey({ provider: 'xkiro', actorUserId: adminId, reason: 'clear' });
    await composition.aiCredentials!.service.removeKey({ provider: 'groq', actorUserId: adminId, reason: 'clear' });
    composition.aiCredentials!.resolver.invalidate();
    upstreamCalls.length = 0;

    const angleJob3 = await composition.services.creativeAngle.generate(userId, project.id, 't10-a3', {});
    assert.equal(await angleWorker.processNext(), true);
    const job3State = await composition.services.creativeAngle.getJob(userId, angleJob3.jobId);
    assert.equal(job3State.state, 'FAILED_RETRYABLE');
    assert.equal(job3State.error?.code, 'AI_PROVIDER_NOT_CONFIGURED');
    assert.equal(upstreamCalls.length, 0);
    const runs3 = await runtime.pool.query('select count(*)::int as c from ai_runs where job_id = $1', [angleJob3.jobId]);
    assert.equal(runs3.rows[0].c, 0);
  });

  it('AIK-T11 (DB): real jobs persist auth_rejected, ok on bad output while preserving last_error_*, quota_limited, upstream_unavailable, and ignore stale timestamps', async () => {
    const { backendMod, credsMod } = await loadBackendRuntime();
    assert.equal(
      typeof credsMod.PostgresProviderHealthRecorder,
      'function',
      'PostgresProviderHealthRecorder must be exported from ai-credentials',
    );
    const Recorder = credsMod.PostgresProviderHealthRecorder!;
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const key = randomAsciiKey();

    let nextReply: () => Response = () => chatCompletionResponse('', 401);
    const composition = backendMod.composeBackend(
      runtime.db,
      foundation,
      {
        RECUT_CREDENTIAL_KEY: masterKeyBase64,
        RECUT_AI_PROVIDER: 'qwen',
      },
      { aiProviders: { fetch: async () => nextReply() } },
    );

    await composition.aiCredentials!.service.setKey({
      provider: 'xkiro',
      apiKey: key,
      actorUserId: adminId,
      verified: true,
      reason: 'health test key',
    });

    const project = await composition.services.productProfile.createProject(userId, 't11-proj', { name: 'T11 Project' });
    const product = await composition.services.productProfile.putProduct(userId, project.id, MOC_PRODUCT_INPUT);

    // 401 -> auth_rejected
    await composition.services.productProfile.startGeneration(userId, product.id, 't11-401', {});
    await composition.workers[0]!.processNext();
    const after401 = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows[0];
    assert.equal(after401.state, 'auth_rejected');
    assert.equal(after401.last_error_category, 'auth_rejected');
    assert.ok(after401.last_error_at instanceof Date);
    assert.equal(after401.last_ok_at, null);

    // 200 malformed content -> job fails on output validation, health becomes ok and keeps last_error_*!
    nextReply = () => chatCompletionResponse('not-valid-json', 200);
    const j200 = await composition.services.productProfile.startGeneration(userId, product.id, 't11-200-bad', {});
    await composition.workers[0]!.processNext();
    const j200State = await composition.services.productProfile.getJob(userId, j200.jobId);
    assert.equal(j200State.error?.code, 'AI_OUTPUT_MALFORMED');

    const after200 = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows[0];
    assert.equal(after200.state, 'ok');
    assert.ok(after200.last_ok_at instanceof Date);
    assert.equal(after200.last_error_category, 'auth_rejected');
    assert.equal(after200.last_error_at.getTime(), after401.last_error_at.getTime());

    // 429 -> quota_limited (last_ok_at preserved)
    nextReply = () => chatCompletionResponse('', 429);
    await composition.services.productProfile.startGeneration(userId, product.id, 't11-429', {});
    await composition.workers[0]!.processNext();
    const after429 = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows[0];
    assert.equal(after429.state, 'quota_limited');
    assert.equal(after429.last_error_category, 'quota_limited');
    assert.equal(after429.last_ok_at.getTime(), after200.last_ok_at.getTime());

    // 503 -> upstream_unavailable
    nextReply = () => chatCompletionResponse('', 503);
    await composition.services.productProfile.startGeneration(userId, product.id, 't11-503', {});
    await composition.workers[0]!.processNext();
    const after503 = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows[0];
    assert.equal(after503.state, 'upstream_unavailable');
    assert.equal(after503.last_error_category, 'upstream_unavailable');

    // Out-of-order older timestamp must NOT overwrite newer updated_at
    const recorder = new Recorder(runtime.db);
    const staleAt = new Date(after503.updated_at.getTime() - 60_000);
    await recorder.record('xkiro', 'ok', staleAt);
    const afterStale = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows[0];
    assert.deepEqual(afterStale, after503);
  });

  it('AIK-B07: disabled credential store ignores DB credential rows, uses env key, leaves health empty and credentials/events untouched', async () => {
    const { backendMod } = await loadBackendRuntime();
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const otherMaster = randomBytes(32);
    const dbKey = randomAsciiKey();
    const envKey = randomAsciiKey();

    const foreignService = new CredentialService(
      new AesGcmCredentialCipher(otherMaster),
      new PostgresCredentialStore(runtime.db),
    );
    await foreignService.setKey({
      provider: 'xkiro',
      apiKey: dbKey,
      actorUserId: adminId,
      verified: true,
      reason: 'pre-existing encrypted row',
    });

    const beforeCreds = (await runtime.pool.query('select * from ai_provider_credentials')).rows;
    const beforeEvents = (await runtime.pool.query('select * from ai_provider_credential_events')).rows;

    const observedAuths: Array<string | undefined> = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      observedAuths.push(await readAuthHeader(input, init));
      return chatCompletionResponse('{"uspIndices":[1,0]}', 200);
    };

    try {
      const composition = backendMod.composeBackend(runtime.db, foundation, {
        RECUT_AI_PROVIDER: 'qwen',
        XKIRO_API_KEY: envKey,
      });
      assert.equal(composition.aiCredentials, undefined);

      const project = await composition.services.productProfile.createProject(userId, 'b07-proj', { name: 'B07 Project' });
      const product = await composition.services.productProfile.putProduct(userId, project.id, MOC_PRODUCT_INPUT);
      const accepted = await composition.services.productProfile.startGeneration(userId, product.id, 'b07-job', {});
      assert.equal(await composition.workers[0]!.processNext(), true);
      assert.equal((await composition.services.productProfile.getJob(userId, accepted.jobId)).state, 'SUCCEEDED');
    } finally {
      globalThis.fetch = origFetch;
    }

    assert.deepEqual(observedAuths, [`Bearer ${envKey}`]);
    const healthCount = (await runtime.pool.query('select count(*)::int as c from ai_provider_health')).rows[0].c;
    assert.equal(healthCount, 0, 'Disabled store must never write ai_provider_health');
    assert.deepEqual((await runtime.pool.query('select * from ai_provider_credentials')).rows, beforeCreds);
    assert.deepEqual((await runtime.pool.query('select * from ai_provider_credential_events')).rows, beforeEvents);
  });

  it('AIK-B08: decrypt failure fails closed with AI_PROVIDER_NOT_CONFIGURED, avoids env key, records not_configured, and leaks zero secrets', async () => {
    const { backendMod } = await loadBackendRuntime();
    const foundation = backendMod.createFoundationRepository(runtime.db);
    const wrongMaster = randomBytes(32);
    const secretDbKey = randomAsciiKey();
    const secretEnvKey = randomAsciiKey();

    const writer = new CredentialService(
      new AesGcmCredentialCipher(wrongMaster),
      new PostgresCredentialStore(runtime.db),
    );
    await writer.setKey({
      provider: 'xkiro',
      apiKey: secretDbKey,
      actorUserId: adminId,
      verified: true,
      reason: 'encrypted with rotated key',
    });

    let fetchCalls = 0;
    const composition = backendMod.composeBackend(
      runtime.db,
      foundation,
      {
        RECUT_CREDENTIAL_KEY: masterKeyBase64,
        RECUT_AI_PROVIDER: 'qwen',
        XKIRO_API_KEY: secretEnvKey,
      },
      {
        aiProviders: {
          fetch: async () => {
            fetchCalls++;
            return chatCompletionResponse('{"uspIndices":[1,0]}', 200);
          },
        },
      },
    );

    const project = await composition.services.productProfile.createProject(userId, 'b08-proj', { name: 'B08 Project' });
    const product = await composition.services.productProfile.putProduct(userId, project.id, MOC_PRODUCT_INPUT);
    const accepted = await composition.services.productProfile.startGeneration(userId, product.id, 'b08-job', {});
    assert.equal(await composition.workers[0]!.processNext(), true);

    const jobState = await composition.services.productProfile.getJob(userId, accepted.jobId);
    assert.equal(jobState.state, 'FAILED_RETRYABLE');
    assert.equal(jobState.error?.code, 'AI_PROVIDER_NOT_CONFIGURED');
    assert.equal(jobState.error?.retryable, true);
    assert.equal(fetchCalls, 0, 'Must never fall back to .env key on decrypt error');

    const healthRows = (await runtime.pool.query('select * from ai_provider_health where provider = $1', ['xkiro'])).rows;
    assert.equal(healthRows.length, 1);
    assert.equal(healthRows[0].state, 'not_configured');

    const rawJob = (await runtime.pool.query('select error_message from jobs where id = $1', [accepted.jobId])).rows[0];
    const serialized = JSON.stringify({ rawJob, healthRows, jobState });
    for (const secret of [secretDbKey, secretEnvKey, masterKeyBase64, wrongMaster.toString('base64')]) {
      assert.equal(serialized.includes(secret), false, 'Persisted job/health rows leaked a secret');
    }
  });
});
