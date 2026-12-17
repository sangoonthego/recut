import type { ProviderSource } from '../server/src/shared/kernel/provider-source';
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { composeBackend, createFoundationRepository } from '../server/src/app/composition/backend';
import { createDatabaseContext } from '../server/src/infrastructure/database/client';
import { createScriptResultBoundary, createScriptSnapshot, ScriptBoundaryError,
  ScriptProviderFailure, type ScriptProvider } from '../server/src/modules/control-script';
import { wrapControlScriptProvider } from '../server/src/modules/control-script/adapters/outbound/ai/provider';
import { ControlScriptError } from '../ai/capabilities/control-script-generation';
import frozenScript from '../contracts/fixtures/control-script-v1.json';
import { ContractViolation, validateContract } from '../contracts/runtime';
import { safeScriptFailureDiagnostic } from '../server/src/modules/control-script/domain/failure-diagnostic';
import { QwenChatClient, QwenChatError } from '../ai/providers/qwen-chat';

const offlineKey = 'offline-qwen-composition-test';
const env = { RECUT_SCRIPT_PROVIDER: 'qwen', XKIRO_API_KEY: offlineKey };

test('QR-001: overlapping Qwen clients share one outbound request slot', async () => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  let calls = 0;
  const fetchStub = async () => {
    calls++;
    entered();
    await hold;
    return chatResponse('{}');
  };
  const first = new QwenChatClient({ apiKey: offlineKey, fetch: fetchStub });
  const second = new QwenChatClient({ apiKey: offlineKey, fetch: fetchStub });
  const pending = first.json('script', '{}', 10);
  await started;
  const competing = second.json('angle', '{}', 10);
  try {
    assert.equal(calls, 1);
  } finally { release(); }
  await assert.rejects(competing, (error: unknown) =>
    error instanceof QwenChatError && error.diagnostic?.category === 'provider-busy');
  await pending;
  await second.json('angle', '{}', 10);
  assert.equal(calls, 2);
});

function fixture(t: TestContext) {
  const database = createDatabaseContext({ connectionString: 'postgresql://localhost/recut_test',
    poolMax: 1, idleTimeoutMs: 1000, statementTimeoutMs: 1000 }, () => undefined);
  const foundation = createFoundationRepository(database.db);
  t.after(async () => {
    try { assert.equal(database.pool.totalCount, 0, 'Composition must not connect to PostgreSQL'); }
    finally { await database.close(); }
  });
  return (settings: NodeJS.ProcessEnv) => {
    const composition = composeBackend(database.db, foundation, settings);
    const { provider } = composition.services.controlScript as unknown as { provider: ProviderSource<ScriptProvider> };
    return provider.acquire().then(({ primary }) => primary);
  };
}

function chatResponse(content: string, status = 200) {
  return new Response(status === 200 ? JSON.stringify({ id: 'offline-chat', object: 'chat.completion',
    created: 1, model: 'qwen/qwen3.8-omni-flash:free', choices: [{ index: 0,
      message: { role: 'assistant', content }, finish_reason: 'stop' }] }) : '{}',
  { status, headers: { 'content-type': 'application/json' } });
}

test('QLE-002: explicit Qwen selection is bounded and requires a nonempty server key', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected transport'); });
  const provider = await compose(env);
  assert.equal(provider.descriptor.provider, 'xkiro-qwen');
  assert.equal(provider.descriptor.simulated, false);
  assert.equal(provider.descriptor.model, 'qwen/qwen3.8-omni-flash:free');
  for (const value of [undefined, '', '   ']) {
    assert.throws(() => compose({ ...env, XKIRO_API_KEY: value }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /XKIRO_API_KEY is required/);
      assert.ok(!error.message.includes(offlineKey));
      return true;
    });
  }
  assert.equal(transport.mock.callCount(), 0, 'Composition must not call a provider');
});

test('QLE-003: Qwen Script passes its frozen output and provenance through the existing BE boundary', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    assert.equal(String(url), 'https://api.xkiro.com/v1/chat/completions');
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model, 'qwen/qwen3.8-omni-flash:free');
    return chatResponse(JSON.stringify(frozenScript.result.content));
  });
  const provider = await compose(env);
  const snapshot = createScriptSnapshot(frozenScript.input);
  const raw = await provider.generate(snapshot.snapshot);
  const result = createScriptResultBoundary().parseResult(raw, { snapshot, descriptor: provider.descriptor });
  assert.deepEqual(result.content, frozenScript.result.content);
  assert.equal(result.provenance.simulated, false);
  assert.equal(result.provenance.provider, 'xkiro-qwen');
  assert.equal(result.provenance.inputDigest, snapshot.inputDigest);
  assert.equal(transport.mock.callCount(), 1);
});

test('QLE-004a: schema-invalid Qwen Script is rejected without a Fake fallback', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse('{}'));
  const provider = await compose(env);
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot),
    (error: unknown) => error instanceof ScriptBoundaryError && error.code === 'AI_SCHEMA_INVALID');
  assert.equal(transport.mock.callCount(), 1);
});

test('QLE-004b: Qwen rate-limit failure remains retryable without an automatic network retry', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse('', 429));
  const provider = await compose(env);
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot),
    (error: unknown) => error instanceof ScriptProviderFailure && error.code === 'AI_PROVIDER_ERROR' && error.retryable);
  assert.equal(transport.mock.callCount(), 1);
});

test('QLE-004c: schema-valid Qwen output can still fail the unchanged Script semantics', async t => {
  const compose = fixture(t);
  const invalid = structuredClone(frozenScript.result.content);
  invalid.durationSeconds += 1;
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse(JSON.stringify(invalid)));
  const provider = await compose(env);
  const snapshot = createScriptSnapshot(frozenScript.input);
  const result = await provider.generate(snapshot.snapshot);
  assert.throws(() => createScriptResultBoundary().parseResult(result, { snapshot, descriptor: provider.descriptor }),
    (error: unknown) => error instanceof ScriptBoundaryError && error.code === 'AI_SCRIPT_OUTPUT_INVALID');
  assert.equal(transport.mock.callCount(), 1);
});

test('QCP-007a: HTTP 503 is retryable provider failure after exactly one transport call', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ error: { message: 'private upstream details' } }),
      { status: 503, headers: { 'content-type': 'application/json' } }));
  const provider = await compose(env);
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot), (error: unknown) => {
    assert.ok(error instanceof ScriptProviderFailure);
    assert.equal(error.code, 'AI_PROVIDER_ERROR');
    assert.equal(error.retryable, true);
    assert.doesNotMatch(error.message, /private upstream/);
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QCP-007b: parsed required/type-invalid content is AI_SCHEMA_INVALID with no fake fallback', async t => {
  const invalid = structuredClone(frozenScript.result.content) as Record<string, unknown>;
  delete invalid.title;
  const scenes = invalid.scenes as Array<Record<string, unknown>>;
  scenes[0].voiceOver = { privateValue: 'never-report-this' };
  assert.throws(() => validateContract('ControlScriptContent', invalid), (error: unknown) => {
    assert.ok(error instanceof ContractViolation);
    const keywords = new Set((error.issues as Array<{ keyword: string }>).map(issue => issue.keyword));
    assert.ok(keywords.has('required'));
    assert.ok(keywords.has('type'));
    return true;
  });
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse(JSON.stringify(invalid)));
  const provider = await compose(env);
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot), (error: unknown) => {
    assert.ok(error instanceof ScriptBoundaryError);
    assert.equal(error.code, 'AI_SCHEMA_INVALID');
    assert.doesNotMatch(error.message, /never-report-this/);
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QSM-003: malformed Qwen JSON remains AI_SCHEMA_INVALID after one call', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse('{not-json'));
  await assert.rejects((await compose(env)).generate(createScriptSnapshot(frozenScript.input).snapshot),
    (error: unknown) => error instanceof ScriptBoundaryError && error.code === 'AI_SCHEMA_INVALID');
  assert.equal(transport.mock.callCount(), 1);
});

test('QSM-004: existing non-schema invalid-output still maps to AI_SCRIPT_OUTPUT_INVALID', async () => {
  const provider = wrapControlScriptProvider({
    descriptor: { provider: 'synthetic', model: 'offline', modelVersion: 'offline',
      promptVersion: 'offline', configurationVersion: 'offline', simulated: true },
    async generate() { throw new ControlScriptError('invalid-output', 'Synthetic semantic rejection.'); },
  });
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot),
    (error: unknown) => error instanceof ScriptBoundaryError && error.code === 'AI_SCRIPT_OUTPUT_INVALID');
});

test('QSD-001: Qwen 429 carries only safe provider metadata through Backend', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    error: { code: 'rate_limit_exceeded', message: 'private-model-text-and-key' },
  }), { status: 429, headers: { 'content-type': 'application/json',
    'x-request-id': 'req_429_safe', 'retry-after': '17', 'x-private-secret': 'never-store' } }));
  await assert.rejects((await compose(env)).generate(createScriptSnapshot(frozenScript.input).snapshot), (error: unknown) => {
    assert.ok(error instanceof ScriptProviderFailure);
    assert.equal(error.code, 'AI_PROVIDER_ERROR');
    assert.equal(error.retryable, true);
    assert.deepEqual(error.diagnostic, { category: 'provider-http-error', httpStatus: 429,
      providerCode: 'rate_limit_exceeded', requestId: 'req_429_safe', retryAfterSeconds: 17 });
    assert.doesNotMatch(JSON.stringify(error.diagnostic), /private|never-store|key/);
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QSD-002: Qwen 503 drops forged identifiers and unknown provider code', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    error: { code: 'private_code_with_secret', message: 'private-message' },
  }), { status: 503, headers: { 'content-type': 'application/json',
    'x-request-id': 'secret token with spaces', 'retry-after': 'not-a-delay' } }));
  await assert.rejects((await compose(env)).generate(createScriptSnapshot(frozenScript.input).snapshot), (error: unknown) => {
    assert.ok(error instanceof ScriptProviderFailure);
    assert.deepEqual(error.diagnostic, { category: 'provider-http-error', httpStatus: 503 });
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QSD-003: parsed Qwen schema failure retains only frozen field paths and finish reason', async t => {
  const invalid = structuredClone(frozenScript.result.content) as Record<string, unknown>;
  delete invalid.title;
  (invalid.scenes as Array<Record<string, unknown>>)[0].voiceOver = { secret: 'private-value' };
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse(JSON.stringify(invalid)));
  await assert.rejects((await compose(env)).generate(createScriptSnapshot(frozenScript.input).snapshot), (error: unknown) => {
    assert.ok(error instanceof ScriptBoundaryError);
    assert.equal(error.code, 'AI_SCHEMA_INVALID');
    assert.deepEqual(error.diagnostic, { category: 'schema-invalid', finishReason: 'stop',
      fields: ['/scenes/*/voiceOver', '/title'], reasons: ['required', 'type'] });
    assert.doesNotMatch(JSON.stringify(error.diagnostic), /private-value|secret/);
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QSD-004: semantic scene order failure retains a category without issue text', async t => {
  const compose = fixture(t);
  const invalid = structuredClone(frozenScript.result.content);
  invalid.scenes[0].order = 9;
  const transport = t.mock.method(globalThis, 'fetch', async () => chatResponse(JSON.stringify(invalid)));
  const provider = await compose(env);
  const snapshot = createScriptSnapshot(frozenScript.input);
  const raw = await provider.generate(snapshot.snapshot);
  assert.throws(() => createScriptResultBoundary().parseResult(raw,
    { snapshot, descriptor: provider.descriptor }), (error: unknown) => {
    assert.ok(error instanceof ScriptBoundaryError);
    assert.equal(error.code, 'AI_SCRIPT_OUTPUT_INVALID');
    assert.deepEqual(error.diagnostic, { category: 'semantic-invalid', reasons: ['scene-order'] });
    return true;
  });
  assert.equal(transport.mock.callCount(), 1);
});

test('QSD-006: forged diagnostic values are removed before Backend persistence', () => {
  const safe = safeScriptFailureDiagnostic({ category: 'schema-invalid', httpStatus: 503,
    providerCode: 'private_vendor_code', requestId: 'sk-private-key', retryAfterSeconds: 99999999,
    finishReason: 'private_finish', fields: ['/title', '/scenes/*/voiceOver', '/scenes/*/evidence/*/action',
      '/secret/token'], reasons: ['required', 'private_keyword'], rawBody: 'never-persist-this' });
  assert.deepEqual(safe, { category: 'schema-invalid',
    fields: ['/scenes/*/voiceOver', '/title'], reasons: ['required'] });
  assert.ok(!JSON.stringify(safe).includes('never-persist-this'));
});
