import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import type { AiProviderId } from '../server/src/modules/ai-credentials';

interface ContractsScriptModule {
  scanServerRoutes: (
    rootDir: string,
    parseFn: (text: string, file?: string) => string[],
  ) => string[];
  assertRouteCoverage: (
    routes: string[],
    doc: unknown,
    freeze: unknown,
    internalDoc: unknown,
    registry: unknown,
  ) => void;
  contractDigest: (value: unknown) => string;
}

async function loadContractsScript(): Promise<ContractsScriptModule> {
  const url = new URL('../scripts/contracts.mjs', import.meta.url).href;
  return (await import(url)) as ContractsScriptModule;
}

interface AiProviderAdminExports {
  HttpKeyProbe?: new (
    fetchImpl?: typeof globalThis.fetch,
    timeoutMs?: number,
  ) => {
    probe(provider: AiProviderId, apiKey: string): Promise<{ result: string }>;
  };
  SlidingWindowRateLimiter?: new (options?: {
    max?: number;
    windowMs?: number;
    clock?: () => number;
  }) => {
    consume(key: string): boolean;
    record(key: string): void;
  };
  AI_PROVIDER_LABELS?: Readonly<Record<AiProviderId, string>>;
  resolveProviderUsage?: (
    env: NodeJS.ProcessEnv,
  ) => Readonly<Record<AiProviderId, readonly string[]>>;
}

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');
const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function randomKey(length = 28): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  return out;
}

async function loadAiCredentials(): Promise<AiProviderAdminExports> {
  const url = new URL('../server/src/modules/ai-credentials/index.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing server/src/modules/ai-credentials/index.ts');
  return import(url.href) as Promise<AiProviderAdminExports>;
}

// Copied directly from tests/governance/api-contracts.test.mjs (no cross-test file import).
function parseFastifyRoutes(text: string, file = 'routes.ts'): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const routes: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && node.expression.expression.getText(source) === 'app'
      && HTTP_METHODS.includes(node.expression.name.text)
      && ts.isStringLiteral(node.arguments[0]!)
    ) {
      routes.push(`${node.expression.name.text.toUpperCase()} ${node.arguments[0].text.replace(/:(\w+)/g, '{$1}')}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return routes;
}

describe('AI provider admin unit contract (probe, rate limiter, route discovery, usage catalog)', () => {
  it('AIK-H01: HttpKeyProbe uses fixed URLs and header auth without exposing keys in URL or errors, classifying statuses accurately', async (t: TestContext) => {
    const { HttpKeyProbe } = await loadAiCredentials();
    assert.equal(typeof HttpKeyProbe, 'function', 'HttpKeyProbe must be exported from ai-credentials');

    const captured: Array<{
      url: string;
      method: string;
      authorization: string | null;
      googApiKey: string | null;
    }> = [];
    let nextReply: (init?: RequestInit) => Promise<Response> = async () => new Response('{}', { status: 200 });

    const fakeFetch: typeof globalThis.fetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      captured.push({
        url: String(input),
        method: (init?.method ?? 'GET').toUpperCase(),
        authorization: headers.get('authorization'),
        googApiKey: headers.get('x-goog-api-key'),
      });
      return nextReply(init);
    };

    const probe = new HttpKeyProbe!(fakeFetch, 5000);
    const providerKeys = {
      xkiro: randomKey(),
      groq: randomKey(),
      openai: randomKey(),
      gemini: randomKey(),
    };
    const expectedUrls: Record<AiProviderId, string> = {
      xkiro: 'https://api.xkiro.com/v1/models',
      groq: 'https://api.groq.com/openai/v1/models',
      openai: 'https://api.openai.com/v1/models',
      gemini: 'https://generativelanguage.googleapis.com/v1beta/models',
    };

    for (const provider of ['xkiro', 'groq', 'openai', 'gemini'] as const) {
      const key = providerKeys[provider];
      const out = await probe.probe(provider, key);
      assert.equal(out.result, 'ok');
      const last = captured.at(-1)!;
      assert.equal(last.method, 'GET');
      assert.equal(last.url, expectedUrls[provider]);
      assert.equal(last.url.includes(key), false, 'API key must never appear in probe URL');
      if (provider === 'gemini') {
        assert.equal(last.googApiKey, key);
        assert.equal(last.authorization, null);
      } else {
        assert.equal(last.authorization, `Bearer ${key}`);
        assert.equal(last.googApiKey, null);
      }
    }

    const secret = randomKey();
    const cases: Array<{ provider: AiProviderId; status: number; body?: string; expected: string }> = [
      { provider: 'openai', status: 200, expected: 'ok' },
      { provider: 'xkiro', status: 401, expected: 'auth_rejected' },
      { provider: 'groq', status: 403, expected: 'auth_rejected' },
      {
        provider: 'gemini',
        status: 400,
        body: JSON.stringify({
          error: { details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] },
        }),
        expected: 'auth_rejected',
      },
      { provider: 'openai', status: 429, expected: 'quota_limited' },
      { provider: 'xkiro', status: 404, expected: 'upstream_unavailable' },
      { provider: 'gemini', status: 400, body: JSON.stringify({ error: { message: 'other' } }), expected: 'upstream_unavailable' },
      { provider: 'groq', status: 400, expected: 'upstream_unavailable' },
      { provider: 'openai', status: 500, expected: 'upstream_unavailable' },
      { provider: 'xkiro', status: 503, expected: 'upstream_unavailable' },
    ];

    for (const c of cases) {
      nextReply = async () => new Response(c.body ?? JSON.stringify({ leaked: secret }), { status: c.status });
      const res = await probe.probe(c.provider, secret);
      assert.equal(res.result, c.expected);
      assert.equal(JSON.stringify(res).includes(secret), false);
    }

    // Network TypeError
    nextReply = async () => {
      throw new TypeError(`network error containing ${secret}`);
    };
    const errRes = await probe.probe('openai', secret);
    assert.equal(errRes.result, 'upstream_unavailable');
    assert.equal(JSON.stringify(errRes).includes(secret), false);

    // Timeout / AbortError
    const shortTimeoutProbe = new HttpKeyProbe!(
      async (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException(`aborted ${secret}`, 'AbortError'));
          });
        }),
      20,
    );
    const timeoutRes = await shortTimeoutProbe.probe('groq', secret);
    assert.equal(timeoutRes.result, 'upstream_unavailable');
    assert.equal(JSON.stringify(timeoutRes).includes(secret), false);

    // Default probe resolves globalThis.fetch lazily at call time
    const lazyProbe = new HttpKeyProbe!(undefined, 5000);
    let globalCalls = 0;
    const mockFetch = t.mock.method(globalThis, 'fetch', async () => {
      globalCalls++;
      return new Response('{}', { status: 200 });
    });
    const lazyRes = await lazyProbe.probe('openai', secret);
    mockFetch.mock.restore();
    assert.equal(globalCalls, 1);
    assert.equal(lazyRes.result, 'ok');
  });

  it('AIK-H02: SlidingWindowRateLimiter allows 5 per 60s per admin, blocks 6th, isolates admins, and recovers at 60s', async () => {
    const { SlidingWindowRateLimiter } = await loadAiCredentials();
    assert.equal(typeof SlidingWindowRateLimiter, 'function', 'SlidingWindowRateLimiter must be exported');

    let now = 1_000_000;
    const limiter = new SlidingWindowRateLimiter!({ max: 5, windowMs: 60_000, clock: () => now });

    // Staggered requests: 1st at t=1_000_000, requests 2..5 at t=1_010_000
    assert.equal(limiter.consume('admin-a'), true);
    now = 1_010_000;
    for (let i = 0; i < 4; i++) {
      assert.equal(limiter.consume('admin-a'), true, `request ${i + 2} should be allowed`);
    }
    assert.equal(limiter.consume('admin-a'), false, '6th request within 60s must be blocked');

    // Another admin has an independent window
    for (let i = 0; i < 5; i++) {
      assert.equal(limiter.consume('admin-b'), true);
    }
    assert.equal(limiter.consume('admin-b'), false);

    // Just before 60s from 1st request -> still blocked
    now = 1_059_999;
    assert.equal(limiter.consume('admin-a'), false);

    // Exactly 60s after 1st request -> 1 slot recovered, next blocked until t=1_070_000
    now = 1_060_000;
    assert.equal(limiter.consume('admin-a'), true);
    assert.equal(limiter.consume('admin-a'), false);

    // After t=1_070_000 -> remaining 4 older slots expired
    now = 1_070_000;
    for (let i = 0; i < 4; i++) {
      assert.equal(limiter.consume('admin-a'), true);
    }
    assert.equal(limiter.consume('admin-a'), false);
  });

  it('AIK-H03: scanServerRoutes sees all 4 full-path admin AI routes and passes assertRouteCoverage when simulated delivered', async () => {
    const { assertRouteCoverage, contractDigest, scanServerRoutes } = await loadContractsScript();
    const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
    const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8');

    const routes = scanServerRoutes(root, parseFastifyRoutes);
    const expectedRoutes = [
      'GET /api/v1/admin/ai-providers',
      'PUT /api/v1/admin/ai-providers/{provider}/key',
      'DELETE /api/v1/admin/ai-providers/{provider}/key',
      'POST /api/v1/admin/ai-providers/{provider}/test',
    ];
    for (const route of expectedRoutes) {
      assert.ok(routes.includes(route), `scanServerRoutes missing full route: ${route}`);
    }

    const doc = JSON.parse(read('contracts/openapi/public.json'));
    const freeze = JSON.parse(read('contracts/frozen/control-script-v1.json'));
    const registry = JSON.parse(read('contracts/delivery-registry.json'));

    // Planned state on real repo must pass
    assert.doesNotThrow(() => assertRouteCoverage(routes, doc, freeze, undefined, registry));

    // Delivered simulation (like AIK-C12) must pass using the REAL scanned routes directly
    const deliveredDoc = structuredClone(doc);
    const deliveredRegistry = structuredClone(registry);
    const entry = deliveredRegistry.entries.find((e: { taskId: string }) => e.taskId === 'AIK-CONTRACT-01');
    assert.ok(entry, 'Missing AIK-CONTRACT-01 entry in delivery-registry.json');
    entry.status = 'delivered';
    for (const regOp of entry.operations as Array<{ method: string; path: string; digest: string }>) {
      const op = deliveredDoc.paths[regOp.path][regOp.method.toLowerCase()];
      delete op['x-recut-delivery'];
      regOp.digest = contractDigest(op);
    }

    assert.doesNotThrow(() => assertRouteCoverage(routes, deliveredDoc, freeze, undefined, deliveredRegistry));
  });

  it('AIK-H04: provider labels and pure usedBy calculation match environment routing modes cleanly', async () => {
    const { AI_PROVIDER_LABELS, resolveProviderUsage } = await loadAiCredentials();
    assert.ok(AI_PROVIDER_LABELS, 'AI_PROVIDER_LABELS must be exported from ai-credentials');
    assert.equal(typeof resolveProviderUsage, 'function', 'resolveProviderUsage must be exported from ai-credentials');

    assert.deepEqual(AI_PROVIDER_LABELS, {
      xkiro: 'xkiro (Qwen)',
      groq: 'Groq',
      openai: 'OpenAI',
      gemini: 'Gemini',
    });

    assert.deepEqual(
      resolveProviderUsage!({
        RECUT_AI_PROVIDER: 'auto',
        RECUT_ANGLE_PROVIDER: 'groq',
        RECUT_SCRIPT_PROVIDER: 'gemini',
      }),
      {
        xkiro: ['product_profile'],
        groq: ['product_profile', 'creative_angle'],
        openai: [],
        gemini: ['control_script'],
      },
    );

    assert.deepEqual(resolveProviderUsage!({}), {
      xkiro: [],
      groq: [],
      openai: [],
      gemini: [],
    });

    assert.deepEqual(
      resolveProviderUsage!({
        RECUT_AI_PROVIDER: 'fake',
        RECUT_ANGLE_PROVIDER: 'fake',
        RECUT_SCRIPT_PROVIDER: 'fake',
      }),
      {
        xkiro: [],
        groq: [],
        openai: [],
        gemini: [],
      },
    );

    assert.deepEqual(
      resolveProviderUsage!({
        RECUT_AI_PROVIDER: 'auto',
        RECUT_ANGLE_PROVIDER: 'auto',
        RECUT_SCRIPT_PROVIDER: 'auto',
      }),
      {
        xkiro: ['product_profile', 'creative_angle', 'control_script'],
        groq: ['product_profile', 'creative_angle', 'control_script'],
        openai: [],
        gemini: [],
      },
    );
  });
});
