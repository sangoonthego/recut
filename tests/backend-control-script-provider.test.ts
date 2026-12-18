import type { ProviderSource } from '../server/src/shared/kernel/provider-source';
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { composeBackend, createFoundationRepository } from '../server/src/app/composition/backend';
import { createDatabaseContext } from '../server/src/infrastructure/database/client';
import { ScriptBoundaryError, ScriptProviderFailure, createScriptSnapshot,
  createScriptResultBoundary, type ScriptProvider } from '../server/src/modules/control-script';
import type { ControlScriptProvider } from '../ai/capabilities/control-script-generation';
import frozenScript from '../contracts/fixtures/control-script-v1.json';

const key = 'offline-composition-key';
const model = 'gemini-3.5-flash-lite';
const geminiEnv = { RECUT_SCRIPT_PROVIDER: 'gemini', GEMINI_API_KEY: key, RECUT_GEMINI_MODEL: model };

function fixture(t: TestContext) {
  const database = createDatabaseContext({ connectionString: 'postgresql://localhost/recut_test',
    poolMax: 1, idleTimeoutMs: 1_000, statementTimeoutMs: 1_000 }, () => undefined);
  const foundation = createFoundationRepository(database.db);
  t.after(async () => {
    try { assert.equal(database.pool.totalCount, 0, 'Composition must not query PostgreSQL'); }
    finally { await database.close(); }
  });
  return (env: NodeJS.ProcessEnv, provider?: ControlScriptProvider) => {
    const composition = composeBackend(database.db, foundation, env,
      provider ? { controlScript: { provider, timeoutMs: 321 } } : {});
    const script = composition.services.controlScript as unknown as { provider: ProviderSource<ScriptProvider>; options: { timeoutMs: number } };
    return script.provider.acquire().then(({ primary }) => ({ composition, provider: primary, timeoutMs: script.options.timeoutMs }));
  };
}

function sdkResponse(text: string) {
  return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP',
    content: { role: 'model', parts: [{ text }] } }] }),
  { status: 200, headers: { 'content-type': 'application/json' } });
}

test('CS-GC-001: default and explicit fake ignore Gemini settings and preserve four workers without IO', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected transport'); });
  for (const env of [{}, { RECUT_SCRIPT_PROVIDER: 'fake' }, { GEMINI_API_KEY: key,
    RECUT_GEMINI_MODEL: 'invalid', RECUT_GEMINI_OUTPUT_MODE: 'invalid' },
  { ...geminiEnv, RECUT_SCRIPT_PROVIDER: 'fake' }]) {
    const { composition, provider, timeoutMs } = await compose(env);
    assert.equal(provider.descriptor.simulated, true);
    assert.notEqual(provider.descriptor.provider, 'gemini');
    assert.deepEqual(composition.workers.map(worker => worker.jobType), ['PRODUCT_PROFILE', 'CREATIVE_ANGLE', 'CONTROL_SCRIPT', 'DESIGN_GENERATION']);
    assert.equal(timeoutMs, 120000);
  }
  // RECUT_AI_PROVIDER is still exclusively the Product Profile setting.
  assert.equal((await compose({ RECUT_AI_PROVIDER: 'openai', OPENAI_API_KEY: key,
    RECUT_OPENAI_MODEL: 'gpt-4.1-mini' })).provider.descriptor.simulated, true);
  assert.equal(transport.mock.callCount(), 0);
});

test('CS-GC-002: explicit Gemini without a nonempty key fails closed with a safe configuration error', t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected transport'); });
  for (const value of [undefined, '', '   ']) {
    assert.throws(() => compose({ ...geminiEnv, GEMINI_API_KEY: value }),
      /GEMINI_API_KEY is required when RECUT_SCRIPT_PROVIDER=gemini\./);
  }
  assert.equal(transport.mock.callCount(), 0);
});

test('CS-GC-003: Gemini requires an explicit valid model without echoing credentials or invalid values', t => {
  const compose = fixture(t);
  for (const value of [undefined, '', '   ', 'private-invalid-model']) {
    assert.throws(() => compose({ ...geminiEnv, RECUT_GEMINI_MODEL: value }), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /configuration|required/);
      assert.ok(!error.message.includes(key));
      assert.ok(!error.message.includes('private-invalid-model'));
      return true;
    });
  }
});

test('CS-GC-004: unsupported Script provider or Gemini mode is rejected without reflecting environment values', t => {
  const compose = fixture(t);
  for (const env of [{ RECUT_SCRIPT_PROVIDER: 'private-invalid-provider' },
    { ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: 'private-invalid-mode' }]) {
    assert.throws(() => compose(env), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /RECUT_SCRIPT_PROVIDER|RECUT_GEMINI_OUTPUT_MODE/);
      assert.ok(!error.message.includes('private-invalid'));
      assert.ok(!error.message.includes(key));
      return true;
    });
  }
});

test('CS-GC-005: configured Gemini prompt mode sends JSON without vendor schema and passes the existing BE boundary', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async (url: unknown, init?: RequestInit) => {
    assert.equal(String(url), `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
    const body = JSON.parse(String(init?.body));
    assert.equal(init?.method, 'POST');
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.equal(Object.hasOwn(body.generationConfig, 'responseJsonSchema'), false);
    assert.match(body.systemInstruction.parts[0].text, /BEGIN_EXAMPLE_JSON/);
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), frozenScript.input);
    return sdkResponse(JSON.stringify(frozenScript.result.content));
  });
  const { provider } = await compose({ ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: 'prompt' });
  assert.equal(transport.mock.callCount(), 0, 'Constructing Gemini must not call it');
  assert.deepEqual(provider.descriptor, { provider: 'gemini', model, modelVersion: model,
    promptVersion: 'control-script-openai-v1+gemini-prompt-json-v1',
    configurationVersion: 'control-script-gemini-prompt-json-v1', simulated: false });
  const snapshot = createScriptSnapshot(frozenScript.input);
  const raw = await provider.generate(snapshot.snapshot);
  const result = createScriptResultBoundary().parseResult(raw, { snapshot, descriptor: provider.descriptor });
  assert.deepEqual(result.content, frozenScript.result.content);
  assert.equal(result.provenance.simulated, false);
  assert.equal(result.provenance.inputDigest, snapshot.inputDigest);
  assert.equal(transport.mock.callCount(), 1);
});

test('CS-GC-006: explicit Gemini schema mode preserves schema request and old versions', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.responseJsonSchema.type, 'object');
    assert.equal(body.generationConfig.responseJsonSchema.additionalProperties, false);
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.ok(!body.systemInstruction.parts[0].text.includes('BEGIN_EXAMPLE_JSON'));
    return sdkResponse(JSON.stringify(frozenScript.result.content));
  });
  for (const mode of ['schema', ' SCHEMA ']) {
    const { provider } = await compose({ ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: mode });
    assert.equal(provider.descriptor.provider, 'gemini');
    assert.equal(provider.descriptor.promptVersion, 'control-script-openai-v1+gemini-seconds-v1');
    assert.equal(provider.descriptor.configurationVersion, 'control-script-gemini-generate-content-v1');
    await provider.generate(createScriptSnapshot(frozenScript.input).snapshot);
  }
  assert.equal(transport.mock.callCount(), 2);
});

test('CS-GC-010: Gemini absent or blank output mode defaults to prompt JSON without a vendor schema', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
    assert.equal(body.generationConfig.maxOutputTokens, 8192);
    assert.equal(Object.hasOwn(body.generationConfig, 'responseJsonSchema'), false);
    assert.match(body.systemInstruction.parts[0].text, /BEGIN_EXAMPLE_JSON/);
    return sdkResponse(JSON.stringify(frozenScript.result.content));
  });
  let expected = 0;
  for (const mode of [undefined, '', '   ']) {
    const { provider } = await compose({ ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: mode });
    assert.equal(transport.mock.callCount(), expected, 'Constructing Gemini must not call it');
    assert.deepEqual(provider.descriptor, { provider: 'gemini', model, modelVersion: model,
      promptVersion: 'control-script-openai-v1+gemini-prompt-json-v1',
      configurationVersion: 'control-script-gemini-prompt-json-v1', simulated: false });
    await provider.generate(createScriptSnapshot(frozenScript.input).snapshot);
    expected++;
  }
  assert.equal(transport.mock.callCount(), 3);
});

test('CS-GC-007: explicitly injected provider wins over invalid environment and preserves timeout seam', async t => {
  const compose = fixture(t);
  const rawProvider: ControlScriptProvider = { descriptor: { provider: 'offline-injected', model: 'owned-model',
    modelVersion: 'owned-model-v1', promptVersion: 'owned-prompt-v1', configurationVersion: 'owned-config-v1', simulated: true },
  async generate(input) { return { ...frozenScript.result, taskId: input.taskId }; } };
  const { provider, timeoutMs } = await compose({ RECUT_SCRIPT_PROVIDER: 'invalid', RECUT_GEMINI_OUTPUT_MODE: 'invalid' }, rawProvider);
  assert.deepEqual(provider.descriptor, rawProvider.descriptor);
  assert.equal(timeoutMs, 321);
  assert.deepEqual(await provider.generate(createScriptSnapshot(frozenScript.input).snapshot), frozenScript.result);
});

test('CS-GC-008: configured Gemini rejects malformed and invalid content through unchanged BE error mapping', async t => {
  const compose = fixture(t);
  const invalid = { ...frozenScript.result.content, expectedRevision: 1 };
  for (const [text, code] of [['```json\n{}\n```', 'AI_SCHEMA_INVALID'],
    [JSON.stringify(invalid), 'AI_SCRIPT_OUTPUT_INVALID']]) {
    const transport = t.mock.method(globalThis, 'fetch', async () => sdkResponse(text));
    const { provider } = await compose({ ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: 'prompt' });
    await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot),
      (error: unknown) => error instanceof ScriptBoundaryError && error.code === code);
    assert.equal(transport.mock.callCount(), 1);
    transport.mock.restore();
  }
});

test('CS-GC-009: Gemini HTTP failure remains a provider error without fake fallback or SDK retry', async t => {
  const compose = fixture(t);
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    error: { code: 503, status: 'UNAVAILABLE', message: 'offline synthetic failure' },
  }), { status: 503, headers: { 'content-type': 'application/json' } }));
  const { provider } = await compose({ ...geminiEnv, RECUT_GEMINI_OUTPUT_MODE: 'prompt' });
  await assert.rejects(provider.generate(createScriptSnapshot(frozenScript.input).snapshot),
    (error: unknown) => error instanceof ScriptProviderFailure && error.code === 'AI_PROVIDER_ERROR' && error.retryable);
  assert.equal(transport.mock.callCount(), 1);
});
