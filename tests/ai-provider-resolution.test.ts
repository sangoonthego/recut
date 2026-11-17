import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { describe, it, type TestContext } from 'node:test';
import { inspect } from 'node:util';
import type { RecutDatabase } from '../server/src/infrastructure/database/client';
import type { FoundationRepository } from '../server/src/modules/foundation';
import {
  CredentialConfigError,
  CredentialDecryptError,
  type AiProviderId,
} from '../server/src/modules/ai-credentials';

type AiCredentialsModule = typeof import('../server/src/modules/ai-credentials');
type BackendModule = typeof import('../server/src/app/composition/backend');

interface ProviderHealthClassifierExports {
  classifyProviderHealthResponse?: (
    provider: AiProviderId,
    status: number,
    body?: unknown,
  ) => string | undefined;
  classifyProviderHealthError?: (error: unknown) => string;
  createObservedFetch?: (
    provider: AiProviderId,
    recorder: { record(provider: AiProviderId, state: string, at: Date): Promise<void> },
    baseFetch?: typeof globalThis.fetch,
    clock?: () => Date,
  ) => typeof globalThis.fetch;
}

interface ProviderKeyResolverInstance {
  resolve(provider: AiProviderId): Promise<{ apiKey: string; source: 'db' | 'env' } | undefined>;
  invalidate(provider?: AiProviderId): void;
}

interface ProviderKeyResolverExports {
  ProviderKeyResolver?: new (deps: {
    readStored: ((provider: AiProviderId) => Promise<{ apiKey: string } | null>) | null;
    envKeys: Partial<Record<AiProviderId, string>>;
    ttlMs?: number;
    clock?: () => number;
  }) => ProviderKeyResolverInstance;
}

interface ProviderSourceContract<T> {
  readonly simulated: boolean;
  acquire(): Promise<{ readonly primary: T; readonly backups: readonly T[]; readonly routed: boolean }>;
}

interface ProviderSourceModule {
  ProviderNotConfiguredError: new (providers: readonly string[]) => Error & {
    readonly code: string;
    readonly providers: readonly string[];
  };
  fixedProviderSource: <T extends { descriptor: { simulated: boolean } }>(
    primary: T,
    backups?: readonly T[],
  ) => ProviderSourceContract<T>;
  isProviderSource: <T>(value: T | ProviderSourceContract<T>) => value is ProviderSourceContract<T>;
}

interface ProviderSourcesModule {
  createProductProviderSource: (
    env: NodeJS.ProcessEnv,
    deps: {
      resolver: Pick<ProviderKeyResolverInstance, 'resolve'>;
      healthRecorder: { record(provider: AiProviderId, state: string, at: Date): Promise<void> };
      fetch?: typeof globalThis.fetch;
      clock?: () => Date;
    },
  ) => ProviderSourceContract<{ descriptor: { provider: string; model: string; simulated: boolean } }>;
  createAngleProviderSource: (
    env: NodeJS.ProcessEnv,
    deps: {
      resolver: Pick<ProviderKeyResolverInstance, 'resolve'>;
      healthRecorder: { record(provider: AiProviderId, state: string, at: Date): Promise<void> };
      fetch?: typeof globalThis.fetch;
      clock?: () => Date;
    },
  ) => ProviderSourceContract<{ descriptor: { provider: string; model: string; simulated: boolean } }>;
  createScriptProviderSource: (
    env: NodeJS.ProcessEnv,
    deps: {
      resolver: Pick<ProviderKeyResolverInstance, 'resolve'>;
      healthRecorder: { record(provider: AiProviderId, state: string, at: Date): Promise<void> };
      fetch?: typeof globalThis.fetch;
      clock?: () => Date;
    },
  ) => ProviderSourceContract<{ descriptor: { provider: string; model: string; simulated: boolean } }>;
}

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');

function randomKey(length = 32): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  return out;
}

function randomMasterBase64(): string {
  return randomBytes(32).toString('base64');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function loadAiCredentials(): Promise<AiCredentialsModule & ProviderHealthClassifierExports & ProviderKeyResolverExports> {
  const url = new URL('../server/src/modules/ai-credentials/index.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing module server/src/modules/ai-credentials/index.ts');
  return import(url.href) as Promise<AiCredentialsModule & ProviderHealthClassifierExports & ProviderKeyResolverExports>;
}

async function loadProviderSource(): Promise<ProviderSourceModule> {
  const url = new URL('../server/src/shared/kernel/provider-source.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing shared kernel server/src/shared/kernel/provider-source.ts');
  return import(url.href) as Promise<ProviderSourceModule>;
}

async function loadProviderSources(): Promise<ProviderSourcesModule> {
  const url = new URL('../server/src/integrations/ai/provider-sources.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing integrations adapter server/src/integrations/ai/provider-sources.ts');
  return import(url.href) as Promise<ProviderSourcesModule>;
}

async function loadBackend(): Promise<BackendModule> {
  const url = new URL('../server/src/app/composition/backend.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing server/src/app/composition/backend.ts');
  return import(url.href) as Promise<BackendModule>;
}

function untouchedDbProxy(): { db: RecutDatabase; foundation: FoundationRepository } {
  const fail = (name: string) =>
    new Proxy(
      {},
      {
        get(_target, prop) {
          throw new Error(`composeBackend must not touch ${name}.${String(prop)} during construction.`);
        },
      },
    );
  return {
    db: fail('database') as RecutDatabase,
    foundation: fail('foundation') as FoundationRepository,
  };
}

function assertNoSecrets(value: unknown, secrets: readonly string[]) {
  const serialized = [
    value instanceof Error ? value.name : '',
    value instanceof Error ? value.message : '',
    value instanceof Error ? (value.stack ?? '') : '',
    JSON.stringify(value) ?? '',
    inspect(value, { showHidden: true, depth: Infinity }),
  ].join('\n');
  for (const secret of secrets) {
    if (secret.length > 0) {
      assert.equal(serialized.includes(secret), false, 'Found leaked key in inspected output');
    }
  }
}

describe('AI provider runtime resolution, health observation and D6 startup unit contract', () => {
  it('AIK-T05: resolver prioritizes DB then non-empty env then undefined, respects null store, and fails closed on CredentialDecryptError', async () => {
    const mod = await loadAiCredentials();
    assert.equal(typeof mod.ProviderKeyResolver, 'function', 'ProviderKeyResolver must be exported from ai-credentials');
    const ProviderKeyResolver = mod.ProviderKeyResolver!;

    const dbKey = randomKey();
    const envKey = randomKey();
    const trimmedEnvKey = randomKey();
    let stored: Record<string, { apiKey: string } | null> = { xkiro: { apiKey: dbKey } };
    let reads = 0;

    const resolver = new ProviderKeyResolver({
      readStored: async (provider) => {
        reads++;
        return stored[provider] ?? null;
      },
      envKeys: {
        xkiro: envKey,
        groq: '   \t\n ',
        openai: `  ${trimmedEnvKey}  `,
      },
    });

    assert.deepEqual(await resolver.resolve('xkiro'), { apiKey: dbKey, source: 'db' });

    stored = { xkiro: null };
    resolver.invalidate('xkiro');
    assert.deepEqual(await resolver.resolve('xkiro'), { apiKey: envKey, source: 'env' });

    assert.equal(await resolver.resolve('groq'), undefined);
    assert.equal(await resolver.resolve('gemini'), undefined);
    assert.deepEqual(await resolver.resolve('openai'), { apiKey: trimmedEnvKey, source: 'env' });
    assert.ok(reads >= 2);

    const disabledResolver = new ProviderKeyResolver({
      readStored: null,
      envKeys: { xkiro: envKey, groq: '   ' },
    });
    assert.deepEqual(await disabledResolver.resolve('xkiro'), { apiKey: envKey, source: 'env' });
    assert.equal(await disabledResolver.resolve('groq'), undefined);

    const decryptFailResolver = new ProviderKeyResolver({
      readStored: async () => {
        throw new CredentialDecryptError('Cannot decrypt stored credential.');
      },
      envKeys: { xkiro: envKey },
    });
    await assert.rejects(
      decryptFailResolver.resolve('xkiro'),
      (err: unknown) => err instanceof CredentialDecryptError,
    );
  });

  it('AIK-T06: resolver caches by TTL per provider, deduplicates concurrent reads, skips error caching, and guards against in-flight invalidation', async () => {
    const mod = await loadAiCredentials();
    assert.equal(typeof mod.ProviderKeyResolver, 'function', 'ProviderKeyResolver must be exported from ai-credentials');
    const ProviderKeyResolver = mod.ProviderKeyResolver!;

    let now = 1_000_000;
    const key1 = randomKey();
    const key2 = randomKey();
    const groqKey = randomKey();
    const calls: Record<string, number> = { xkiro: 0, groq: 0, openai: 0, gemini: 0 };
    let currentXkiro: string | null = key1;

    const resolver = new ProviderKeyResolver({
      readStored: async (provider) => {
        calls[provider] = (calls[provider] ?? 0) + 1;
        if (provider === 'xkiro') return currentXkiro ? { apiKey: currentXkiro } : null;
        if (provider === 'groq') return { apiKey: groqKey };
        return null;
      },
      envKeys: {},
      ttlMs: 30_000,
      clock: () => now,
    });

    assert.deepEqual(await resolver.resolve('xkiro'), { apiKey: key1, source: 'db' });
    assert.equal(calls.xkiro, 1);

    now = 1_029_999;
    assert.deepEqual(await resolver.resolve('xkiro'), { apiKey: key1, source: 'db' });
    assert.equal(calls.xkiro, 1);

    // Cache also stores undefined results within TTL
    assert.equal(await resolver.resolve('openai'), undefined);
    assert.equal(await resolver.resolve('openai'), undefined);
    assert.equal(calls.openai, 1);

    // Past TTL
    currentXkiro = key2;
    now = 1_030_001;
    assert.deepEqual(await resolver.resolve('xkiro'), { apiKey: key2, source: 'db' });
    assert.equal(calls.xkiro, 2);

    // Targeted invalidation leaves other providers cached
    assert.deepEqual(await resolver.resolve('groq'), { apiKey: groqKey, source: 'db' });
    assert.equal(calls.groq, 1);
    resolver.invalidate('xkiro');
    await resolver.resolve('xkiro');
    await resolver.resolve('groq');
    assert.equal(calls.xkiro, 3);
    assert.equal(calls.groq, 1);

    // Full invalidation clears all cached providers
    resolver.invalidate();
    await resolver.resolve('groq');
    assert.equal(calls.groq, 2);

    // Single-flight: 10 concurrent resolves trigger 1 readStored call
    let sfCalls = 0;
    const sfGate = deferred<void>();
    const sfKey = randomKey();
    const sfResolver = new ProviderKeyResolver({
      readStored: async () => {
        sfCalls++;
        await sfGate.promise;
        return { apiKey: sfKey };
      },
      envKeys: {},
      ttlMs: 30_000,
      clock: () => now,
    });
    const concurrent = Promise.all(Array.from({ length: 10 }, () => sfResolver.resolve('xkiro')));
    await Promise.resolve();
    sfGate.resolve();
    const results = await concurrent;
    assert.equal(sfCalls, 1);
    for (const r of results) assert.deepEqual(r, { apiKey: sfKey, source: 'db' });

    // Errors are never cached
    let errCalls = 0;
    const recoveredKey = randomKey();
    const errResolver = new ProviderKeyResolver({
      readStored: async () => {
        errCalls++;
        if (errCalls === 1) throw new Error('transient DB glitch');
        return { apiKey: recoveredKey };
      },
      envKeys: {},
      ttlMs: 30_000,
      clock: () => now,
    });
    await assert.rejects(errResolver.resolve('xkiro'), /transient DB glitch/);
    assert.deepEqual(await errResolver.resolve('xkiro'), { apiKey: recoveredKey, source: 'db' });
    assert.equal(errCalls, 2);

    // Invalidation while read is in-flight prevents stale result from entering cache
    const staleGate = deferred<{ apiKey: string } | null>();
    const staleKey = randomKey();
    const freshKey = randomKey();
    let inflightCount = 0;
    const raceResolver = new ProviderKeyResolver({
      readStored: async () => {
        inflightCount++;
        if (inflightCount === 1) return staleGate.promise;
        return { apiKey: freshKey };
      },
      envKeys: {},
      ttlMs: 30_000,
      clock: () => now,
    });
    const pendingStale = raceResolver.resolve('xkiro');
    await Promise.resolve();
    raceResolver.invalidate('xkiro');
    staleGate.resolve({ apiKey: staleKey });
    assert.deepEqual(await pendingStale, { apiKey: staleKey, source: 'db' });
    assert.deepEqual(await raceResolver.resolve('xkiro'), { apiKey: freshKey, source: 'db' });
    assert.equal(inflightCount, 2);
  });

  it('AIK-T11: pure health classifier and createObservedFetch map HTTP/errors accurately, clone bodies, swallow recorder failures and resolve globalThis.fetch lazily', async (t: TestContext) => {
    const mod = await loadAiCredentials();
    assert.equal(typeof mod.createObservedFetch, 'function', 'createObservedFetch must be exported from ai-credentials');
    assert.equal(typeof mod.classifyProviderHealthResponse, 'function', 'classifyProviderHealthResponse must be exported');
    assert.equal(typeof mod.classifyProviderHealthError, 'function', 'classifyProviderHealthError must be exported');
    const createObservedFetch = mod.createObservedFetch!;
    const classifyResponse = mod.classifyProviderHealthResponse!;
    const classifyError = mod.classifyProviderHealthError!;

    // Pure classification checks
    assert.equal(classifyResponse('openai', 200), 'ok');
    assert.equal(classifyResponse('openai', 201), 'ok');
    assert.equal(classifyResponse('xkiro', 401), 'auth_rejected');
    assert.equal(classifyResponse('groq', 403), 'auth_rejected');
    assert.equal(classifyResponse('openai', 429), 'quota_limited');
    for (const status of [408, 500, 502, 503]) {
      assert.equal(classifyResponse('xkiro', status), 'upstream_unavailable');
    }
    for (const status of [400, 404, 409, 422]) {
      assert.equal(classifyResponse('openai', status), undefined);
    }
    assert.equal(
      classifyResponse('gemini', 400, {
        error: { code: 400, details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] },
      }),
      'auth_rejected',
    );
    assert.equal(
      classifyResponse('gemini', 400, {
        error: { code: 400, details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'OTHER_REASON' }] },
      }),
      undefined,
    );
    assert.equal(classifyError(new TypeError('fetch failed')), 'upstream_unavailable');
    assert.equal(classifyError(new DOMException('aborted', 'AbortError')), 'upstream_unavailable');

    const events: Array<{ provider: AiProviderId; state: string; at: Date }> = [];
    const fixedDate = new Date('2026-11-17T00:00:00.000Z');
    const recorder = {
      record: async (provider: AiProviderId, state: string, at: Date) => {
        events.push({ provider, state, at });
      },
    };

    // Status matrix through createObservedFetch
    for (const [provider, status, expected] of [
      ['openai', 200, 'ok'],
      ['openai', 401, 'auth_rejected'],
      ['openai', 403, 'auth_rejected'],
      ['groq', 429, 'quota_limited'],
      ['xkiro', 408, 'upstream_unavailable'],
      ['xkiro', 500, 'upstream_unavailable'],
      ['xkiro', 502, 'upstream_unavailable'],
      ['xkiro', 503, 'upstream_unavailable'],
    ] as const) {
      events.length = 0;
      const observed = createObservedFetch(
        provider,
        recorder,
        async () => new Response('{"ok":true}', { status }),
        () => fixedDate,
      );
      const res = await observed('https://example.invalid/v1');
      assert.equal(res.status, status);
      assert.deepEqual(events, [{ provider, state: expected, at: fixedDate }]);
    }

    // Non-Gemini 4xx never calls recorder
    for (const status of [400, 404, 409, 422]) {
      events.length = 0;
      const observed = createObservedFetch(
        'openai',
        recorder,
        async () => new Response(JSON.stringify({ error: { details: [{ reason: 'API_KEY_INVALID' }] } }), { status }),
      );
      const res = await observed('https://example.invalid/v1');
      assert.equal(res.status, status);
      assert.equal(events.length, 0);
    }

    // Gemini 400 API_KEY_INVALID vs other Gemini 400; caller still reads full response body
    events.length = 0;
    const invalidKeyBody = JSON.stringify({
      error: {
        code: 400,
        status: 'INVALID_ARGUMENT',
        details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
      },
    });
    const geminiBadKeyFetch = createObservedFetch(
      'gemini',
      recorder,
      async () => new Response(invalidKeyBody, { status: 400, headers: { 'content-type': 'application/json' } }),
      () => fixedDate,
    );
    const geminiBadRes = await geminiBadKeyFetch('https://generativelanguage.googleapis.com/v1beta');
    assert.equal(await geminiBadRes.text(), invalidKeyBody);
    assert.deepEqual(events, [{ provider: 'gemini', state: 'auth_rejected', at: fixedDate }]);

    events.length = 0;
    const other400Body = JSON.stringify({ error: { code: 400, details: [{ reason: 'INVALID_ARGUMENT' }] } });
    const geminiOtherFetch = createObservedFetch(
      'gemini',
      recorder,
      async () => new Response(other400Body, { status: 400, headers: { 'content-type': 'application/json' } }),
    );
    const geminiOtherRes = await geminiOtherFetch('https://generativelanguage.googleapis.com/v1beta');
    assert.equal(await geminiOtherRes.text(), other400Body);
    assert.equal(events.length, 0);

    // Base fetch rejections rethrow original error instance and record upstream_unavailable
    for (const err of [new TypeError('network reset'), new DOMException('timed out', 'AbortError')]) {
      events.length = 0;
      const throwingFetch = createObservedFetch(
        'groq',
        recorder,
        async () => {
          throw err;
        },
        () => fixedDate,
      );
      await assert.rejects(throwingFetch('https://api.groq.com/openai/v1'), (actual: unknown) => actual === err);
      assert.deepEqual(events, [{ provider: 'groq', state: 'upstream_unavailable', at: fixedDate }]);
    }

    // Recorder throws: swallowed, original Response still returned; awaited before fetch returns
    let recordedBeforeReturn = false;
    const flakyRecorder = {
      record: async () => {
        await Promise.resolve();
        recordedBeforeReturn = true;
        throw new Error('health write unavailable');
      },
    };
    const expectedRes = new Response('{"result":"ok"}', { status: 200 });
    const resilientFetch = createObservedFetch('openai', flakyRecorder, async () => expectedRes);
    const actualRes = await resilientFetch('https://api.openai.com/v1');
    assert.equal(actualRes, expectedRes);
    assert.equal(recordedBeforeReturn, true);

    // Omitting baseFetch reads globalThis.fetch dynamically at call time (R11)
    events.length = 0;
    const lazyObservedFetch = createObservedFetch('xkiro', recorder, undefined, () => fixedDate);
    let lateCalled = 0;
    const mockFetch = t.mock.method(globalThis, 'fetch', async () => {
      lateCalled++;
      return new Response('{}', { status: 200 });
    });
    await lazyObservedFetch('https://api.xkiro.com/v1');
    mockFetch.mock.restore();
    assert.equal(lateCalled, 1);
    assert.deepEqual(events, [{ provider: 'xkiro', state: 'ok', at: fixedDate }]);
  });

  it('AIK-T09: composeBackend enforces D6 startup semantics with untouched mock DB', async () => {
    const { composeBackend } = await loadBackend();

    // (a) Store disabled: preserves exact legacy startup errors and leaves aiCredentials undefined
    for (const offValue of [undefined, '', '   \t ']) {
      const { db, foundation } = untouchedDbProxy();
      const baseEnv = offValue === undefined ? {} : { RECUT_CREDENTIAL_KEY: offValue };

      assert.throws(
        () => composeBackend(db, foundation, { ...baseEnv, RECUT_AI_PROVIDER: 'qwen' }),
        /XKIRO_API_KEY is required when RECUT_AI_PROVIDER=qwen\./,
      );
      assert.throws(
        () => composeBackend(db, foundation, { ...baseEnv, RECUT_ANGLE_PROVIDER: 'qwen' }),
        /XKIRO_API_KEY is required when RECUT_ANGLE_PROVIDER=qwen\./,
      );
      assert.throws(
        () => composeBackend(db, foundation, { ...baseEnv, RECUT_SCRIPT_PROVIDER: 'groq' }),
        /GROQ_API_KEY is required when RECUT_SCRIPT_PROVIDER=groq\./,
      );
      assert.throws(
        () => composeBackend(db, foundation, { ...baseEnv, RECUT_SCRIPT_PROVIDER: 'gemini', RECUT_GEMINI_MODEL: 'gemini-2.5-flash' }),
        /GEMINI_API_KEY is required when RECUT_SCRIPT_PROVIDER=gemini\./,
      );
      assert.throws(
        () => composeBackend(db, foundation, { ...baseEnv, RECUT_AI_PROVIDER: 'auto' }),
        /Automatic AI routing requires XKIRO_API_KEY or GROQ_API_KEY\./,
      );

      const okOff = composeBackend(db, foundation, baseEnv) as { aiCredentials?: unknown; workers: readonly unknown[] };
      assert.equal(okOff.aiCredentials, undefined);
      assert.equal(okOff.workers.length, 3);
    }

    // (b) Store enabled: missing provider keys do NOT block startup, 3 workers and aiCredentials returned
    const masterKey = randomMasterBase64();
    for (const env of [
      { RECUT_CREDENTIAL_KEY: masterKey, RECUT_AI_PROVIDER: 'qwen' },
      { RECUT_CREDENTIAL_KEY: masterKey, RECUT_ANGLE_PROVIDER: 'qwen' },
      { RECUT_CREDENTIAL_KEY: masterKey, RECUT_SCRIPT_PROVIDER: 'groq' },
      { RECUT_CREDENTIAL_KEY: masterKey, RECUT_SCRIPT_PROVIDER: 'gemini', RECUT_GEMINI_MODEL: 'gemini-2.5-flash' },
      { RECUT_CREDENTIAL_KEY: masterKey, RECUT_AI_PROVIDER: 'openai', RECUT_OPENAI_MODEL: 'gpt-4.1-mini' },
      {
        RECUT_CREDENTIAL_KEY: masterKey,
        RECUT_AI_PROVIDER: 'auto',
        RECUT_ANGLE_PROVIDER: 'auto',
        RECUT_SCRIPT_PROVIDER: 'auto',
      },
    ]) {
      const { db, foundation } = untouchedDbProxy();
      const composed = composeBackend(db, foundation, env) as {
        workers: readonly unknown[];
        aiCredentials?: { service: unknown; resolver: unknown };
      };
      assert.equal(composed.workers.length, 3);
      assert.ok(composed.aiCredentials, 'aiCredentials must be defined when RECUT_CREDENTIAL_KEY is enabled');
      assert.ok(composed.aiCredentials!.service);
      assert.ok(composed.aiCredentials!.resolver);
    }

    // (c) Malformed master key throws CredentialConfigError without echoing secret
    for (const badMaster of ['not-valid-base64!!!', randomBytes(16).toString('base64')]) {
      const { db, foundation } = untouchedDbProxy();
      assert.throws(
        () => composeBackend(db, foundation, { RECUT_CREDENTIAL_KEY: badMaster }),
        (err: unknown) => {
          assert.ok(err instanceof CredentialConfigError);
          assertNoSecrets(err, [badMaster]);
          return true;
        },
      );
    }

    // (d) Non-key configuration errors still fail startup when store is enabled
    {
      const { db, foundation } = untouchedDbProxy();
      assert.throws(
        () => composeBackend(db, foundation, { RECUT_CREDENTIAL_KEY: masterKey, RECUT_SCRIPT_PROVIDER: 'gemini' }),
        /RECUT_GEMINI_MODEL/,
      );
      assert.throws(
        () => composeBackend(db, foundation, {
          RECUT_CREDENTIAL_KEY: masterKey,
          RECUT_SCRIPT_PROVIDER: 'gemini',
          RECUT_GEMINI_MODEL: 'gemini-2.5-flash',
          RECUT_GEMINI_OUTPUT_MODE: 'invalid',
        }),
        /RECUT_GEMINI_OUTPUT_MODE/,
      );
      assert.throws(
        () => composeBackend(db, foundation, { RECUT_CREDENTIAL_KEY: masterKey, RECUT_AI_PROVIDER: 'openai' }),
        /RECUT_OPENAI_MODEL/,
      );
      assert.throws(
        () => composeBackend(db, foundation, { RECUT_CREDENTIAL_KEY: masterKey, RECUT_AI_PROVIDER: 'invalid' }),
        /RECUT_AI_PROVIDER/,
      );
    }

    // (e) simulated flag reflects mode without requiring keys or DB
    {
      const { db, foundation } = untouchedDbProxy();
      const fakeComposed = composeBackend(db, foundation, { RECUT_CREDENTIAL_KEY: masterKey });
      const qwenComposed = composeBackend(db, foundation, {
        RECUT_CREDENTIAL_KEY: masterKey,
        RECUT_AI_PROVIDER: 'qwen',
        RECUT_ANGLE_PROVIDER: 'qwen',
        RECUT_SCRIPT_PROVIDER: 'qwen',
      });
      const readSimulated = (svc: unknown): boolean => {
        const p = (svc as { provider: { simulated?: boolean; descriptor?: { simulated: boolean } } }).provider;
        return typeof p.simulated === 'boolean' ? p.simulated : Boolean(p.descriptor?.simulated);
      };
      assert.equal(readSimulated(fakeComposed.services.productProfile), true);
      assert.equal(readSimulated(fakeComposed.services.creativeAngle), true);
      assert.equal(readSimulated(fakeComposed.services.controlScript), true);

      assert.equal(readSimulated(qwenComposed.services.productProfile), false);
      assert.equal(readSimulated(qwenComposed.services.creativeAngle), false);
      assert.equal(readSimulated(qwenComposed.services.controlScript), false);
    }
  });

  it('AIK-B05: provider sources reuse instances by SHA-256 fingerprint, support fixedProviderSource, and preserve modelRouteConfigs auto order', async () => {
    const { fixedProviderSource, isProviderSource } = await loadProviderSource();
    const { createProductProviderSource, createAngleProviderSource, createScriptProviderSource } =
      await loadProviderSources();
    const { modelRouteConfigs } = await import('../server/src/integrations/ai/model-route');

    const dummyPrimary = { descriptor: { simulated: false }, id: 'primary' };
    const dummyBackup = { descriptor: { simulated: false }, id: 'backup' };

    const fixedSingle = fixedProviderSource(dummyPrimary);
    assert.equal(isProviderSource(fixedSingle), true);
    assert.equal(isProviderSource(dummyPrimary), false);
    assert.equal(fixedSingle.simulated, false);
    const selSingle = await fixedSingle.acquire();
    assert.equal(selSingle.primary, dummyPrimary);
    assert.deepEqual(selSingle.backups, []);
    assert.equal(selSingle.routed, false);

    const fixedRouted = fixedProviderSource(dummyPrimary, [dummyBackup]);
    const selRouted = await fixedRouted.acquire();
    assert.equal(selRouted.primary, dummyPrimary);
    assert.deepEqual(selRouted.backups, [dummyBackup]);
    assert.equal(selRouted.routed, true);

    const xkiroKeyA = randomKey();
    const xkiroKeyB = randomKey();
    const groqKey = randomKey();
    let keys: Partial<Record<AiProviderId, string>> = { xkiro: xkiroKeyA };
    const recorder = { record: async () => undefined };
    const deps = {
      resolver: {
        resolve: async (provider: AiProviderId) =>
          keys[provider] ? { apiKey: keys[provider]!, source: 'db' as const } : undefined,
      },
      healthRecorder: recorder,
    };

    // Single provider reuses identical object while key unchanged, creates new object when key changes
    const qwenSource = createProductProviderSource({ RECUT_AI_PROVIDER: 'qwen' }, deps);
    const s1 = await qwenSource.acquire();
    const s2 = await qwenSource.acquire();
    assert.equal(s1.routed, false);
    assert.equal(s1.primary, s2.primary, 'Identical key must reuse the same provider object');

    keys = { xkiro: xkiroKeyB };
    const s3 = await qwenSource.acquire();
    assert.notEqual(s3.primary, s1.primary, 'Changed key must construct a new provider object');

    // Auto routing: only Groq available
    const stepSpecs = [
      ['product', createProductProviderSource({ RECUT_AI_PROVIDER: 'auto' }, deps)],
      ['angle', createAngleProviderSource({ RECUT_ANGLE_PROVIDER: 'auto' }, deps)],
      ['script', createScriptProviderSource({ RECUT_SCRIPT_PROVIDER: 'auto' }, deps)],
    ] as const;

    keys = { groq: groqKey };
    for (const [step, source] of stepSpecs) {
      const expected = modelRouteConfigs(step, { GROQ_API_KEY: groqKey });
      const sel = await source.acquire();
      const acquired = [sel.primary, ...sel.backups];
      assert.equal(sel.routed, true);
      assert.deepEqual(
        acquired.map(p => p.descriptor.provider),
        expected.map(c => (c.transport === 'groq' ? 'groq' : 'xkiro-qwen')),
      );
      assert.deepEqual(
        acquired.map(p => p.descriptor.model),
        expected.map(c => (c.transport === 'groq' ? 'openai/gpt-oss-20b' : c.transport === 'max' ? 'qwen/qwen3.8-max:free' : 'qwen/qwen3.8-omni-flash:free')),
      );
    }

    // Auto routing: both xkiro and groq available -> exact same order as modelRouteConfigs
    keys = { xkiro: xkiroKeyA, groq: groqKey };
    for (const [step, source] of stepSpecs) {
      const expected = modelRouteConfigs(step, { XKIRO_API_KEY: xkiroKeyA, GROQ_API_KEY: groqKey });
      const sel = await source.acquire();
      const acquired = [sel.primary, ...sel.backups];
      assert.equal(sel.routed, true);
      assert.deepEqual(
        acquired.map(p => ({ provider: p.descriptor.provider, model: p.descriptor.model })),
        expected.map(c => ({
          provider: c.transport === 'groq' ? 'groq' : 'xkiro-qwen',
          model: c.transport === 'groq' ? 'openai/gpt-oss-20b' : c.transport === 'max' ? 'qwen/qwen3.8-max:free' : 'qwen/qwen3.8-omni-flash:free',
        })),
      );
    }
  });

  it('AIK-B06: no plaintext or encrypted key leaks from ProviderNotConfiguredError, acquire failures, inspected resolver cache, or health recorder args', async () => {
    const mod = await loadAiCredentials();
    assert.equal(typeof mod.ProviderKeyResolver, 'function');
    assert.equal(typeof mod.createObservedFetch, 'function');
    const ProviderKeyResolver = mod.ProviderKeyResolver!;
    const createObservedFetch = mod.createObservedFetch!;
    const { ProviderNotConfiguredError } = await loadProviderSource();
    const { createProductProviderSource } = await loadProviderSources();

    const secretDb = randomKey();
    const secretEnv = randomKey();
    const secrets = [secretDb, secretEnv];

    const configError = new ProviderNotConfiguredError(['xkiro', 'groq']);
    assert.equal(configError.code, 'AI_PROVIDER_NOT_CONFIGURED');
    assertNoSecrets(configError, secrets);

    // Cached keys in resolver must never appear in inspect({ showHidden: true, depth: Infinity }) or JSON
    const cachedResolver = new ProviderKeyResolver({
      readStored: async (provider) => (provider === 'xkiro' ? { apiKey: secretDb } : null),
      envKeys: { groq: secretEnv },
    });
    await cachedResolver.resolve('xkiro');
    await cachedResolver.resolve('groq');
    assertNoSecrets(cachedResolver, secrets);

    // Acquire failures (missing key & CredentialDecryptError) never expose secret keys
    const failingDecryptResolver = new ProviderKeyResolver({
      readStored: async () => {
        throw new CredentialDecryptError('Failed to decrypt key for provider.');
      },
      envKeys: { xkiro: secretEnv },
    });
    const recordedCalls: unknown[] = [];
    const spyRecorder = {
      record: async (provider: AiProviderId, state: string, at: Date) => {
        recordedCalls.push({ provider, state, at });
      },
    };

    const qwenSource = createProductProviderSource(
      { RECUT_AI_PROVIDER: 'qwen' },
      { resolver: failingDecryptResolver, healthRecorder: spyRecorder },
    );
    await assert.rejects(qwenSource.acquire(), (err: unknown) => {
      assert.ok(err instanceof CredentialDecryptError);
      assertNoSecrets(err, secrets);
      return true;
    });

    const missingKeySource = createProductProviderSource(
      { RECUT_AI_PROVIDER: 'openai', RECUT_OPENAI_MODEL: 'gpt-4.1-mini' },
      {
        resolver: { resolve: async () => undefined },
        healthRecorder: spyRecorder,
      },
    );
    await assert.rejects(missingKeySource.acquire(), (err: unknown) => {
      assert.ok(err instanceof ProviderNotConfiguredError);
      assert.equal(err.code, 'AI_PROVIDER_NOT_CONFIGURED');
      assertNoSecrets(err, secrets);
      return true;
    });

    // Observed fetch with secret header + body containing secret -> recorder args never contain secret
    const observed = createObservedFetch('openai', spyRecorder, async () =>
      new Response(JSON.stringify({ error: { message: `leaked-upstream-${secretDb}` } }), { status: 401 }),
    );
    await observed('https://api.openai.com/v1/responses?api_key=' + encodeURIComponent(secretEnv), {
      headers: { Authorization: `Bearer ${secretDb}` },
    });

    assertNoSecrets(recordedCalls, secrets);
  });
});
