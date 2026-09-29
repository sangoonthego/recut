import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPublicClient, PublicApiError } from '../../src/api/client';
import { supportReference, toUserFacingError } from '../../src/api/errors';

const client = createPublicClient(() => undefined);
const jsonResponse = (value: unknown, status = 200, contentType = 'application/json') => new Response(JSON.stringify(value), {
  status,
  headers: { 'Content-Type': contentType, 'X-Request-Id': 'req_header_1' },
});
const errorEnvelope = (code: string, retryable = false) => ({
  code,
  message: 'Technical backend message that must not become UI copy.',
  details: {},
  requestId: 'req_body_1',
  retryable,
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('public API response parsing', () => {
  it('parses 200 and 201 JSON responses', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ status: 'ok', mode: 'postgresql' }))
      .mockResolvedValueOnce(jsonResponse({ id: 'project-1', name: 'Nuvia', createdAt: '2026-09-29T00:00:00.000Z' }, 201));
    vi.stubGlobal('fetch', fetchMock);

    await expect(client('get', '/api/v1/health')).resolves.toMatchObject({ status: 'ok' });
    await expect(client('post', '/api/v1/projects', {
      body: { name: 'Nuvia' }, idempotencyKey: 'project-1',
    })).resolves.toMatchObject({ id: 'project-1' });
  });

  it('accepts 204 and explicitly allowed empty success bodies', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('', { status: 200 })));

    await expect(client('get', '/api/v1/health')).resolves.toBeUndefined();
    await expect(client('get', '/api/v1/health', { allowEmptySuccess: true })).resolves.toBeUndefined();
  });

  it('normalizes unexpected empty success bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 200 })));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code: 'BAD_RESPONSE', status: 200 });
  });

  it.each([
    [400, 'EMPTY_ERROR_RESPONSE', false],
    [500, 'EMPTY_ERROR_RESPONSE', true],
  ])('normalizes an empty %i error body', async (status, code, retryable) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status })));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code, status, retryable });
  });

  it('preserves JSON application errors, retryability and request IDs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(errorEnvelope('VALIDATION_ERROR'), 400)));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR', status: 400, retryable: false, requestId: 'req_body_1',
    });
  });

  it('rejects malformed public envelopes and unsafe request IDs', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ...errorEnvelope('INTERNAL_ERROR', true), requestId: 'invalid/request/id',
    }), { status: 500, headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'also/invalid' } })));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({
      code: 'BAD_RESPONSE', status: 500, requestId: undefined,
    });
  });

  it('supports application/problem+json error envelopes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(
      errorEnvelope('INTERNAL_ERROR', true), 500, 'application/problem+json; charset=utf-8',
    )));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code: 'INTERNAL_ERROR', retryable: true });
  });

  it.each([
    [502, 'text/html', '<html>Bad gateway</html>', 'SERVER_UNAVAILABLE'],
    [400, 'text/plain', 'bad request', 'BAD_RESPONSE'],
    [500, 'application/json', '{"truncated":', 'INVALID_JSON_RESPONSE'],
    [400, 'application/json', 'not-json', 'INVALID_JSON_RESPONSE'],
    [200, '', '{"status":"ok"}', 'BAD_RESPONSE'],
  ])('normalizes status %i with %s instead of exposing parser errors', async (status, contentType, body, code) => {
    const headers = contentType ? { 'Content-Type': contentType } : undefined;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status, headers })));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code, status });
  });

  it('normalizes a body-stream connection reset', async () => {
    const stream = new ReadableStream({ start(controller) { controller.error(new TypeError('connection reset')); } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream, {
      status: 200, headers: { 'Content-Type': 'application/json' },
    })));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });
});

describe('public API transport failures', () => {
  it.each([
    ['network failure', new TypeError('Failed to fetch')],
    ['backend offline', Object.assign(new TypeError('fetch failed'), { code: 'ECONNREFUSED' })],
  ])('normalizes %s as NETWORK_ERROR', async (_label, cause) => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(cause));
    await expect(client('get', '/api/v1/health')).rejects.toMatchObject({ code: 'NETWORK_ERROR', retryable: true });
  });

  it('distinguishes caller abort from timeout', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const request = client('get', '/api/v1/health', { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toMatchObject({ code: 'REQUEST_ABORTED', retryable: false });
  });

  it('classifies an internal abort deadline as TIMEOUT', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    })));
    const request = client('get', '/api/v1/health', { timeoutMs: 10 });
    const assertion = expect(request).rejects.toMatchObject({ code: 'TIMEOUT', retryable: true });
    await vi.advanceTimersByTimeAsync(11);
    await assertion;
  });
});

describe('Vietnamese UI error mapping', () => {
  it('never exposes native, backend, schema, SQL or provider messages', () => {
    const unsafeMessages = [
      "Failed to execute 'json' on 'Response': Unexpected end of JSON input",
      'Invalid ProductProfileState at /facts',
      'duplicate key violates unique constraint projects_pkey',
      'OpenAI 429: raw provider payload',
    ];
    for (const message of unsafeMessages) {
      const mapped = toUserFacingError(new Error(message), 'load-product-profile');
      expect(mapped.message).toBe('Chưa thể tải Hồ sơ sản phẩm. Vui lòng thử lại.');
      expect(mapped.message).not.toContain(message);
    }
  });

  it('maps retryable transport failures and keeps request ID secondary', () => {
    const mapped = toUserFacingError(new PublicApiError({
      code: 'SERVER_UNAVAILABLE', status: 503, retryable: true, requestId: 'req_support_1',
    }), 'load-product-profile');
    expect(mapped.message).toContain('Máy chủ');
    expect(mapped.actionLabel).toBe('Thử lại');
    expect(supportReference(mapped)).toBe('Mã hỗ trợ: req_support_1');
  });

  it('describes update/regeneration partial success accurately', () => {
    const mapped = toUserFacingError(new PublicApiError({ code: 'NETWORK_ERROR', retryable: true }),
      'regenerate-product-profile-after-save');
    expect(mapped.title).toBe('Đã lưu một phần');
    expect(mapped.message).toContain('đã được lưu');
    expect(mapped.message).toContain('chưa thể tạo Hồ sơ sản phẩm mới');
  });

  it('maps workflow-specific validation, generation, confirm and retry failures without raw copy', () => {
    const cases = [
      ['VALIDATION_ERROR', 'update-product', false],
      ['AI_SCHEMA_INVALID', 'regenerate-product-profile', false],
      ['INTERNAL_ERROR', 'confirm-product-profile', true],
      ['JOB_NOT_RETRYABLE', 'retry-product-profile', false],
    ] as const;
    for (const [code, context, retryable] of cases) {
      const mapped = toUserFacingError(new PublicApiError({
        code, retryable, message: 'raw schema SQL provider technical detail', requestId: 'req_ui_1',
      }), context);
      expect(mapped.message).not.toContain('raw schema SQL provider technical detail');
      expect(mapped.requestId).toBe('req_ui_1');
      expect(mapped.actionLabel).toBe(retryable ? 'Thử lại' : undefined);
    }
  });
});
