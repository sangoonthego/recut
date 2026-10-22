import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import { buildFastifyApp } from '../server/src/fastify-app';
import { ProductProfileJobStateError } from '../server/src/modules/product-profile/repository';
import { AppError, errorDto } from '../server/src/shared/errors';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import { createApiProxyOptions } from '../vite.config';

const authorization = { authorization: 'Bearer test-token' };

function fakeService(overrides: Record<string, unknown> = {}) {
  return {
    createProject: async () => ({ id: 'project-1', name: 'Project', createdAt: '2026-09-29T00:00:00.000Z' }),
    getProject: async () => ({ id: 'project-1', name: 'Project', createdAt: '2026-09-29T00:00:00.000Z' }),
    ...overrides,
  } as unknown as ProductProfileApplicationService;
}

async function withApp(
  service: ProductProfileApplicationService,
  run: (app: ReturnType<typeof buildFastifyApp>) => Promise<void>,
) {
  const app = buildFastifyApp(service, new Map([['test-token', 'owner-1']]), false);
  try {
    await run(app);
  } finally {
    await app.close();
  }
}

function assertSafeEnvelope(payload: unknown, expectedCode: string, retryable: boolean) {
  validateContract('Error', payload);
  const error = payload as { code: string; message: string; details: Record<string, unknown>; requestId: string; retryable?: boolean };
  assert.equal(error.code, expectedCode);
  assert.equal(error.retryable, retryable);
  assert.deepEqual(error.details, {});
  assert.match(error.requestId, /^[a-zA-Z0-9_-]{1,100}$/);
  return error;
}

test('server error DTO keeps internal diagnostics private', () => {
  const payload = errorDto(new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', {
    schema: 'ProductProfileState',
    issues: [{ instancePath: '/facts' }],
    sql: 'select secret from users',
  }), 'req_safe_1');
  const error = assertSafeEnvelope(payload, 'INTERNAL_ERROR', true);
  assert.doesNotMatch(JSON.stringify(error), /ProductProfileState|instancePath|select secret/);
});

test('Fastify returns stable known errors with a response request ID', async () => {
  await withApp(fakeService({
    getProject: async () => { throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'Request conflicts with existing state.', {
      cause: new Error('duplicate key violates constraint jobs_idempotency_key'),
    }); },
  }), async (app) => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/projects/project-1', headers: authorization });
    assert.equal(response.statusCode, 409);
    const error = assertSafeEnvelope(response.json(), 'IDEMPOTENCY_CONFLICT', false);
    assert.equal(response.headers['x-request-id'], error.requestId);
    assert.doesNotMatch(response.body, /duplicate key|constraint/);
  });
});

test('Fastify sanitizes contract diagnostics', async () => {
  await withApp(fakeService({
    getProject: async () => { throw new ContractViolation('CreateProjectRequest', [{ schemaPath: '#/required' }]); },
  }), async (app) => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/projects/project-1', headers: authorization });
    assert.equal(response.statusCode, 422);
    const error = assertSafeEnvelope(response.json(), 'VALIDATION_ERROR', false);
    assert.equal(error.message, 'Invalid request.');
    assert.doesNotMatch(response.body, /CreateProjectRequest|schemaPath|required/);
  });
});

test('Fastify sanitizes response-schema failures', async () => {
  await withApp(fakeService({ getProject: async () => ({ id: 'missing-required-fields' }) }), async (app) => {
    const response = await app.inject({ method: 'GET', url: '/api/v1/projects/project-1', headers: authorization });
    assert.equal(response.statusCode, 500);
    const error = assertSafeEnvelope(response.json(), 'INTERNAL_ERROR', false);
    assert.equal(error.message, 'An internal error occurred.');
    assert.doesNotMatch(response.body, /Project|schema|validation/);
  });
});

for (const [label, failure] of [
  ['unknown runtime', new Error('stack and implementation detail')],
  ['provider', new Error('OpenAI 429 raw provider response')],
  ['database', new Error('password authentication failed for database recut')],
] as const) {
  test(`Fastify sanitizes ${label} failures`, async () => {
    await withApp(fakeService({ getProject: async () => { throw failure; } }), async (app) => {
      const response = await app.inject({ method: 'GET', url: '/api/v1/projects/project-1', headers: authorization });
      assert.equal(response.statusCode, 500);
      const error = assertSafeEnvelope(response.json(), 'INTERNAL_ERROR', true);
      assert.equal(error.message, 'An internal error occurred.');
      assert.doesNotMatch(response.body, new RegExp(failure.message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
    });
  });
}

test('Fastify normalizes unauthorized, not-found and invalid JSON requests', async () => {
  await withApp(fakeService(), async (app) => {
    const unauthorized = await app.inject({ method: 'GET', url: '/api/v1/projects/project-1' });
    assert.equal(unauthorized.statusCode, 401);
    assertSafeEnvelope(unauthorized.json(), 'UNAUTHORIZED', false);

    const notFound = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist', headers: authorization });
    assert.equal(notFound.statusCode, 404);
    assertSafeEnvelope(notFound.json(), 'NOT_FOUND', false);

    const invalidJson = await app.inject({
      method: 'POST', url: '/api/v1/projects', headers: { ...authorization, 'content-type': 'application/json' }, payload: '{',
    });
    assert.equal(invalidJson.statusCode, 400);
    assertSafeEnvelope(invalidJson.json(), 'INVALID_JSON', false);
  });
});

test('Fastify replaces malformed inbound request IDs', async () => {
  await withApp(fakeService(), async (app) => {
    const response = await app.inject({
      method: 'GET', url: '/api/v1/projects/project-1', headers: { ...authorization, 'x-request-id': 'invalid/request/id' },
    });
    assert.equal(response.statusCode, 200);
    assert.doesNotMatch(String(response.headers['x-request-id']), /\//);
  });
});

test('Product Profile repository state failures use stable typed codes', () => {
  const error = new ProductProfileJobStateError('JOB_NOT_RETRYABLE');
  assert.equal(error.code, 'JOB_NOT_RETRYABLE');
  assert.notEqual(error.message, error.code);
});

test('Upload and Analyze pages route application failures through the shared UI mapper', async () => {
  for (const paths of [
    ['src/features/product/pages/UploadPage.tsx', 'src/features/product/queries/use-product-submission.ts'],
    ['src/features/product/pages/AnalyzePage.tsx', 'src/features/product/queries/use-product-review.ts'],
  ]) {
    const source = (await Promise.all(paths.map(path => readFile(new URL(`../${path}`, import.meta.url), 'utf8')))).join('\n');
    assert.match(source, /toUserFacingError/);
    assert.doesNotMatch(source, /error instanceof Error \? error\.message|profileState\.error\.message|job\?\.error\?\.message/);
  }
});

test('Vite proxy produces a contract-valid 503 when Fastify is unavailable', () => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const proxy = {
    on(event: string, handler: unknown) {
      handlers.set(event, handler as (...args: unknown[]) => void);
    },
  };
  const options = createApiProxyOptions(undefined);
  options.configure?.(proxy as never, options);

  let statusCode = 0;
  let headers: Record<string, string | number> = {};
  let body = '';
  const response = {
    headersSent: false,
    writableEnded: false,
    writeHead(status: number, nextHeaders: Record<string, string | number>) {
      statusCode = status;
      headers = nextHeaders;
    },
    end(value: string) { body = value; },
  };
  handlers.get('error')?.(new Error('ECONNREFUSED'), {}, response);

  assert.equal(statusCode, 503);
  assert.equal(headers['Content-Type'], 'application/json; charset=utf-8');
  const error = assertSafeEnvelope(JSON.parse(body), 'SERVER_UNAVAILABLE', true);
  assert.equal(headers['X-Request-Id'], error.requestId);
  assert.doesNotMatch(body, /ECONNREFUSED/);
});
