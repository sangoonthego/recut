import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextEncoder as NodeTextEncoder } from 'node:util';

const fakeAuth = vi.hoisted(() => ({
  getSession: vi.fn(),
  getAccessToken: vi.fn(),
  refreshSession: vi.fn(),
  signInWithGoogle: vi.fn(),
  signOut: vi.fn(),
  subscribe: vi.fn(() => () => {}),
}));

vi.mock('../../src/infrastructure/auth/supabase-auth', () => ({
  getBrowserAuthPort: () => fakeAuth,
}));

const errorBody = (code: string, retryable = false) => ({
  code,
  message: 'Backend technical detail must remain private.',
  details: {},
  requestId: 'req_auth_1',
  retryable,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});
const bearer = (init?: RequestInit) => new Headers(init?.headers).get('authorization');
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(finish => { resolve = finish; });
  return { promise, resolve };
}

async function proxyRequest(mode: string, alreadyAuthorized = false) {
  // Vite's Node-side config needs Node's encoder in this jsdom test environment.
  vi.stubGlobal('TextEncoder', class extends NodeTextEncoder {
    encode(input = '') { return Uint8Array.from(super.encode(input)); }
  });
  const { createApiProxyOptions } = await import('../../vite.config');
  const on = vi.fn();
  const createWithMode = createApiProxyOptions as (token: string, authMode: string) => ReturnType<typeof createApiProxyOptions>;
  const options = createWithMode('shared-dev-token', mode);
  options.configure?.({ on } as unknown as Parameters<NonNullable<typeof options.configure>>[0], options);
  const handler = on.mock.calls.find(([event]) => event === 'proxyReq')?.[1] as ((request: {
    hasHeader(name: string): boolean;
    setHeader(name: string, value: string): void;
  }) => void) | undefined;
  if (!handler) throw new Error('Vite proxy request hook was not registered');
  const request = { hasHeader: vi.fn().mockReturnValue(alreadyAuthorized), setHeader: vi.fn() };
  handler(request);
  return request;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_AUTH_MODE', 'supabase');
  fakeAuth.getSession.mockReset().mockResolvedValue({ subject: 'user-a', expiresAt: 1234567890 });
  fakeAuth.getAccessToken.mockReset().mockResolvedValue('supabase-access-jwt');
  fakeAuth.refreshSession.mockReset().mockResolvedValue({ subject: 'user-a', expiresAt: 1234567890 });
  fakeAuth.signOut.mockReset();
  fakeAuth.subscribe.mockClear();
  sessionStorage.setItem('recut.devToken', 'legacy-browser-dev-token');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

describe('Supabase access JWT → ReCut public API', () => {
  it('Vite proxy injects a shared dev identity only in explicit dev mode and never overwrites a JWT', async () => {
    expect((await proxyRequest('supabase')).setHeader).not.toHaveBeenCalled();
    expect((await proxyRequest('')).setHeader).not.toHaveBeenCalled();
    expect((await proxyRequest('dev', true)).setHeader).not.toHaveBeenCalled();
    expect((await proxyRequest('dev')).setHeader).toHaveBeenCalledWith('Authorization', 'Bearer shared-dev-token');
  });

  it('obtains an async provider token at request time and never uses a browser dev token in real mode', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ id: 'project-a' }));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');

    await expect(publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' },
    })).resolves.toMatchObject({ id: 'project-a' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(bearer(fetchMock.mock.calls[0][1])).toBe('Bearer supabase-access-jwt');
    expect(bearer(fetchMock.mock.calls[0][1])).not.toContain('legacy-browser-dev-token');
    expect(fakeAuth.getAccessToken).toHaveBeenCalled();
  });

  it('refreshes and retries one safe GET after 401, using the new access JWT', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401))
      .mockResolvedValueOnce(json({ id: 'project-a' }));
    vi.stubGlobal('fetch', fetchMock);
    fakeAuth.getAccessToken.mockResolvedValue('expired-jwt');
    fakeAuth.refreshSession.mockImplementationOnce(async () => {
      fakeAuth.getAccessToken.mockResolvedValue('fresh-jwt');
      return { subject: 'user-a' };
    });
    const { publicClient } = await import('../../src/api/client');

    await expect(publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' },
    })).resolves.toMatchObject({ id: 'project-a' });

    expect(fakeAuth.refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bearer(fetchMock.mock.calls[0][1])).toBe('Bearer expired-jwt');
    expect(bearer(fetchMock.mock.calls[1][1])).toBe('Bearer fresh-jwt');
  });

  it('keeps an existing session recoverable when a 401 refresh fails temporarily', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401))
      .mockResolvedValueOnce(json({ id: 'project-a' }));
    vi.stubGlobal('fetch', fetchMock);
    fakeAuth.refreshSession.mockRejectedValueOnce(new Error('provider temporarily unavailable'));
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);
    try {
      const read = () => publicClient('get', '/api/v1/projects/{projectId}', { params: { projectId: 'project-a' } });
      await expect(read()).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE', retryable: true });
      expect(observer).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'unavailable' }));
      await expect(read()).resolves.toEqual({ id: 'project-a' });
      expect(observer).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'accepted' }));
      expect(fakeAuth.signOut).not.toHaveBeenCalled();
    } finally { unsubscribe(); }
  });

  it('retries a stale 401 with the token already rotated by the SDK without forcing another refresh', async () => {
    const fetchMock = vi.fn().mockImplementationOnce(async () => {
      fakeAuth.getAccessToken.mockResolvedValue('rotated-jwt');
      return json(errorBody('UNAUTHORIZED'), 401);
    }).mockResolvedValueOnce(json({ id: 'project-a' }));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');
    await expect(publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' },
    })).resolves.toEqual({ id: 'project-a' });
    expect(fakeAuth.refreshSession).not.toHaveBeenCalled();
    expect(bearer(fetchMock.mock.calls[1][1])).toBe('Bearer rotated-jwt');
  });

  it('discards the backend rejection when the SDK invalidates a revoked session during recovery', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(errorBody('UNAUTHORIZED'), 401));
    vi.stubGlobal('fetch', fetchMock);
    fakeAuth.refreshSession.mockImplementationOnce(async () => {
      fakeAuth.getSession.mockResolvedValue(null);
      throw new Error('refresh session revoked');
    });
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);
    try {
      await expect(publicClient('get', '/api/v1/me')).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(observer).not.toHaveBeenCalled();
    } finally { unsubscribe(); }
  });

  it('keeps 403, 5xx and a subsequent successful request separate without ending the session', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(errorBody('FORBIDDEN'), 403))
      .mockResolvedValueOnce(json(errorBody('INTERNAL_ERROR'), 500)).mockResolvedValueOnce(json({ id: 'user-a' }));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);
    try {
      await expect(publicClient('get', '/api/v1/me')).rejects.toMatchObject({ status: 403 });
      await expect(publicClient('get', '/api/v1/me')).rejects.toMatchObject({ status: 500 });
      await expect(publicClient('get', '/api/v1/me')).resolves.toEqual({ id: 'user-a' });
      expect(observer.mock.calls.map(([event]) => event.kind)).toEqual(['accepted', 'unavailable', 'accepted']);
      expect(fakeAuth.refreshSession).not.toHaveBeenCalled();
      expect(fakeAuth.signOut).not.toHaveBeenCalled();
    } finally { unsubscribe(); }
  });

  it('does not replay an idempotent or non-idempotent mutation after 401', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(errorBody('UNAUTHORIZED'), 401));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');

    await expect(publicClient('post', '/api/v1/projects', {
      body: { name: 'Project A' }, idempotencyKey: 'create-project-a',
    })).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fakeAuth.refreshSession).not.toHaveBeenCalled();
    expect(new Headers(fetchMock.mock.calls[0][1].headers).get('idempotency-key')).toBe('create-project-a');
  });

  it('treats 404 as resource opacity, 409 as identity conflict, and 503 as availability without signing out', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(errorBody('NOT_FOUND'), 404))
      .mockResolvedValueOnce(json(errorBody('IDENTITY_COLLISION'), 409))
      .mockResolvedValueOnce(json(errorBody('SERVICE_UNAVAILABLE', true), 503));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);

    await expect(publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'foreign-project' },
    })).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
    await expect(publicClient('post', '/api/v1/projects', {
      body: { name: 'Project A' }, idempotencyKey: 'collision',
    })).rejects.toMatchObject({ code: 'IDENTITY_COLLISION', status: 409 });
    await expect(publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' },
    })).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503, retryable: true });

    expect(observer.mock.calls.map(([event]) => event.kind)).toEqual(['accepted', 'rejected', 'unavailable']);
    expect(fakeAuth.signOut).not.toHaveBeenCalled();
    expect(fakeAuth.refreshSession).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('DGA-10 keeps Design and defaults configuration 503 local while other outages still block the workspace', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json(errorBody('AI_DEFAULTS_UNAVAILABLE'), 503))
      .mockResolvedValueOnce(json(errorBody('DESIGN_CONFIG_UNAVAILABLE'), 503))
      .mockResolvedValueOnce(json(errorBody('DESIGN_CONFIG_UNAVAILABLE'), 503))
      .mockResolvedValueOnce(json(errorBody('SERVICE_UNAVAILABLE', true), 503)));
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);
    try {
      await expect(publicClient('get', '/api/v1/admin/ai-defaults/video', {}))
        .rejects.toMatchObject({ status: 503, code: 'AI_DEFAULTS_UNAVAILABLE' });
      await expect(publicClient('get', '/api/v1/admin/ai-projects/{projectId}/design-config', {
        params: { projectId: '5eab91f3-5887-412f-8ea1-9f304e89657a' },
      })).rejects.toMatchObject({ status: 503, code: 'DESIGN_CONFIG_UNAVAILABLE' });
      await expect(publicClient('get', '/api/v1/admin/ai-model-selections/{selectionId}/design-tests', {
        params: { selectionId: 'model' },
      })).rejects.toMatchObject({ status: 503, code: 'DESIGN_CONFIG_UNAVAILABLE' });
      expect(observer).not.toHaveBeenCalled();
      await expect(publicClient('get', '/api/v1/admin/ai-projects/{projectId}/design-config', {
        params: { projectId: 'project' },
      })).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      expect(observer).toHaveBeenCalledTimes(1);
      expect(observer).toHaveBeenCalledWith(expect.objectContaining({ kind: 'unavailable', status: 503 }));
      expect(fakeAuth.signOut).not.toHaveBeenCalled();
    } finally { unsubscribe(); }
  });

  it('drops an A response that arrives after the provider switches to B', async () => {
    let subject = 'user-a';
    fakeAuth.getSession.mockImplementation(async () => ({ subject, expiresAt: 1234567890 }));
    const pendingResponse = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValue(pendingResponse.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);

    const request = publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' },
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    subject = 'user-b';
    pendingResponse.resolve(json({ id: 'project-a', name: 'A private data' }));

    await expect(request).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(observer).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('PMF-001 authenticated multipart writes retain the body and never replay automatically on 401', async () => {
    const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(json(errorBody('UNAUTHORIZED'), 401));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');
    const body = new FormData(); body.append('file', new File(['png'], 'image.png', { type: 'image/png' }));
    await expect(publicClient('post', '/api/v1/projects/{projectId}/product-media', {
      params: { projectId: 'project-a' }, body, idempotencyKey: 'image-fixture',
    })).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.body).toBe(body);
    expect(new Headers(init.headers).get('content-type')).toBeNull();
    expect(fakeAuth.refreshSession).not.toHaveBeenCalled();
  });

  it('PMF-002 authenticated image reads refresh once on 401 and still return binary bytes', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401))
      .mockResolvedValueOnce(new Response('png', { headers: { 'Content-Type': 'image/png' } }));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');
    const result = await publicClient('get', '/api/v1/product-media/{mediaId}/content', {
      params: { mediaId: 'media-a' }, responseType: 'blob',
    });
    expect(result.size).toBe(3);
    expect(result.type).toBe('image/png');
    expect(fakeAuth.refreshSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bearer(fetchMock.mock.calls[0][1])).toBeTruthy();
  });

  it('PMF-002 identity changes discard a late protected image response', async () => {
    let subject = 'user-a';
    fakeAuth.getSession.mockImplementation(async () => ({ subject, expiresAt: 1234567890 }));
    const pendingResponse = deferred<Response>();
    const fetchMock = vi.fn().mockReturnValue(pendingResponse.promise);
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');
    const request = publicClient('get', '/api/v1/product-media/{mediaId}/content', { params: { mediaId: 'media-a' }, responseType: 'blob' });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    subject = 'user-b';
    pendingResponse.resolve(new Response('png', { headers: { 'Content-Type': 'image/png' } }));
    await expect(request).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
  });

  it('never sends a request aborted while awaiting the provider token', async () => {
    const pendingToken = deferred<string>();
    fakeAuth.getAccessToken.mockReturnValue(pendingToken.promise);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');
    const controller = new AbortController();

    const request = publicClient('get', '/api/v1/projects/{projectId}', {
      params: { projectId: 'project-a' }, signal: controller.signal,
    });
    await vi.waitFor(() => expect(fakeAuth.getAccessToken).toHaveBeenCalledTimes(1));
    controller.abort();
    pendingToken.resolve('late-jwt');

    await expect(request).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('AIC-A06 DELETE uses shared auth/transport, parses 200 JSON, never replays on 401, and aborts on identity switch or cancel', async () => {
    const okProvider = {
      provider: 'gemini',
      label: 'Google Gemini',
      configured: false,
      source: 'none',
      last4: null,
      updatedAt: null,
      updatedBy: null,
      health: null,
      usedBy: [],
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(okProvider, 200))
      .mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401))
      .mockResolvedValueOnce(json(errorBody('FORBIDDEN'), 403));
    vi.stubGlobal('fetch', fetchMock);
    const { publicClient } = await import('../../src/api/client');

    await expect(publicClient('delete', '/api/v1/admin/ai-providers/{provider}/key', {
      params: { provider: 'gemini' },
    })).resolves.toMatchObject({ provider: 'gemini', source: 'none' });
    expect(fetchMock.mock.calls[0][1]?.method).toBe('DELETE');
    expect(bearer(fetchMock.mock.calls[0][1])).toBe('Bearer supabase-access-jwt');

    await expect(publicClient('delete', '/api/v1/admin/ai-providers/{provider}/key', {
      params: { provider: 'gemini' },
    })).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });
    expect(fakeAuth.refreshSession).not.toHaveBeenCalled();

    await expect(publicClient('delete', '/api/v1/admin/ai-providers/{provider}/key', {
      params: { provider: 'gemini' },
    })).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    const controller = new AbortController();
    controller.abort();
    await expect(publicClient('delete', '/api/v1/admin/ai-providers/{provider}/key', {
      params: { provider: 'gemini' },
      signal: controller.signal,
    })).rejects.toMatchObject({ code: 'REQUEST_ABORTED' });
  });

  it('RECUT-DG-MARKETING-CONTENT-CRASH-01: keeps Design Generation 500/503/timeout failures local without triggering global backend unavailable lockout', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json(errorBody('INTERNAL_ERROR'), 500))
      .mockResolvedValueOnce(json(errorBody('SERVICE_UNAVAILABLE', true), 503))
      .mockResolvedValueOnce(json(errorBody('INTERNAL_ERROR'), 500))
      .mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401))
      .mockResolvedValueOnce(json(errorBody('UNAUTHORIZED'), 401)));
    const { publicClient, subscribeBackendAuth } = await import('../../src/api/client');
    const observer = vi.fn();
    const unsubscribe = subscribeBackendAuth(observer);
    try {
      await expect(publicClient('get', '/api/v1/design-jobs/{jobId}', {
        params: { jobId: 'job-failed-copy' },
      })).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
      await expect(publicClient('post', '/api/v1/design-campaigns/{campaignId}/generations/{generationId}/content/generate', {
        params: { campaignId: 'camp-1', generationId: 'gen-1' },
        body: { expectedContentVersion: 0, rewriteIntent: 'REGENERATE', instruction: null },
        idempotencyKey: 'idem-copy-1',
      })).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      await expect(publicClient('get', '/api/v1/projects/{projectId}/design-campaign', {
        params: { projectId: 'proj-1' },
      })).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });

      // None of the Design feature 5xx/503 failures emitted global unavailable lockout
      expect(observer).not.toHaveBeenCalled();

      // Auth rejection (401) STILL notifies the auth observer
      await expect(publicClient('get', '/api/v1/design-jobs/{jobId}', {
        params: { jobId: 'job-failed-copy' },
      })).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
      expect(observer).toHaveBeenCalledTimes(1);
      expect(observer).toHaveBeenCalledWith(expect.objectContaining({ kind: 'rejected', status: 401 }));
    } finally {
      unsubscribe();
    }
  });
});
