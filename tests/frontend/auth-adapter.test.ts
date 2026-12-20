import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserAuthError, createAuthPortFromClient, getBrowserAuthPort, safeReturnPath } from '../../src/infrastructure/auth/supabase-auth';

const sdkConstructor = vi.hoisted(() => vi.fn());
vi.mock('@supabase/supabase-js', () => ({ AuthClient: sdkConstructor }));

type Client = Parameters<typeof createAuthPortFromClient>[0];
type Session = NonNullable<Awaited<ReturnType<Client['getSession']>>['data']['session']>;
const session = (token: string, subject = 'user-a', expiresAt?: number): Session => ({
  user: { id: subject }, access_token: token, ...(expiresAt === undefined ? {} : { expires_at: expiresAt }),
});

function fakeClient(initial: Session | null = session('provider-access-jwt')) {
  let listener: ((event: string, session: Session | null) => void) | undefined;
  const unsubscribe = vi.fn();
  const client: Client = {
    signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: initial }, error: null }),
    refreshSession: vi.fn().mockResolvedValue({ data: { session: initial }, error: null }),
    onAuthStateChange: vi.fn(callback => {
      listener = callback;
      return { data: { subscription: { unsubscribe } } };
    }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  };
  return { client, unsubscribe, emit(event: string, current: Session | null) { listener?.(event, current); } };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('OAuth return-path safety', () => {
  it('keeps only an internal application destination', () => {
    expect(safeReturnPath('/app/projects/project-a/product?tab=profile')).toBe('/app/projects/project-a/product?tab=profile');
  });

  it.each([
    undefined,
    null,
    '',
    '//attacker.example/path',
    'https://attacker.example/path',
    '/auth?returnTo=/app/projects',
    '/app\\attacker.example',
    '/app/%2F%2Fattacker.example',
    '/app/projects\nHeader: leaked',
  ])('falls back to a safe route for %s', (input) => {
    expect(safeReturnPath(input)).toBe('/app/projects');
  });
});

describe('provider-neutral Supabase Auth adapter', () => {
  it('initiates Google PKCE redirect to this origin with a validated internal return path', async () => {
    const { client } = fakeClient();
    const port = createAuthPortFromClient(client);
    await port.signInWithGoogle('https://attacker.example/path');

    expect(client.signInWithOAuth).toHaveBeenCalledTimes(1);
    const credentials = vi.mocked(client.signInWithOAuth).mock.calls[0][0];
    expect(credentials.provider).toBe('google');
    const callback = new URL(credentials.options.redirectTo);
    expect(callback.origin).toBe(window.location.origin);
    expect(callback.pathname).toBe('/auth');
    expect(callback.searchParams.get('returnTo')).toBe('/app/projects');
  });

  it('exposes subject/expiry snapshots without leaking the access JWT and retrieves JWT on demand', async () => {
    const { client } = fakeClient(session('secret-jwt', 'user-a', 2_000_000_000));
    const port = createAuthPortFromClient(client);
    await expect(port.getSession()).resolves.toEqual({ subject: 'user-a', expiresAt: 2_000_000_000 });
    await expect(port.getAccessToken()).resolves.toBe('secret-jwt');
    expect(JSON.stringify(await port.getSession())).not.toContain('secret-jwt');
  });

  it('uses the SDK session read to obtain a current Bearer token without forcing a second refresh', async () => {
    const { client } = fakeClient(session('fresh-jwt', 'user-a', Math.floor(Date.now() / 1000) + 10));
    const port = createAuthPortFromClient(client);
    await expect(port.getAccessToken()).resolves.toBe('fresh-jwt');
    expect(client.refreshSession).not.toHaveBeenCalled();
  });

  it('shares concurrent initialization reads and concurrent explicit recovery', async () => {
    const { client } = fakeClient();
    const port = createAuthPortFromClient(client);
    await Promise.all([port.getSession(), port.getSession()]);
    expect(client.getSession).toHaveBeenCalledTimes(1);
    await Promise.all([port.refreshSession(), port.refreshSession()]);
    expect(client.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('forwards only auth lifecycle events and detaches the subscription', () => {
    const fake = fakeClient();
    const port = createAuthPortFromClient(fake.client);
    const listener = vi.fn();
    const unsubscribe = port.subscribe(listener);
    fake.emit('INITIAL_SESSION', session('jwt'));
    fake.emit('SIGNED_IN', session('jwt', 'user-a'));
    fake.emit('TOKEN_REFRESHED', session('new-jwt', 'user-a'));
    fake.emit('SIGNED_OUT', null);
    expect(listener.mock.calls.map(([event]) => event)).toEqual(['SIGNED_IN', 'TOKEN_REFRESHED', 'SIGNED_OUT']);
    expect(listener.mock.calls[0][1]).toEqual({ subject: 'user-a', expiresAt: null });
    expect(JSON.stringify(listener.mock.calls)).not.toContain('jwt');
    unsubscribe();
    expect(fake.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('revokes the current browser refresh session through provider sign-out, without promising access JWT revocation', async () => {
    const { client } = fakeClient();
    await createAuthPortFromClient(client).signOut();
    expect(client.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('returns sanitized errors instead of provider details', async () => {
    const { client } = fakeClient();
    vi.mocked(client.signInWithOAuth).mockResolvedValue({ error: new Error('provider-secret') });
    await expect(createAuthPortFromClient(client).signInWithGoogle('/app')).rejects.toMatchObject({
      code: 'AUTH_SIGN_IN_FAILED', message: 'Authentication could not be completed.',
    });
  });

  it('rejects privileged or absent browser configuration before client creation', () => {
    vi.stubEnv('VITE_AUTH_MODE', 'supabase');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'service_role_secret');
    expect(() => getBrowserAuthPort()).toThrowError(BrowserAuthError);
    expect(() => getBrowserAuthPort()).toThrowError('Authentication could not be completed.');
  });

  it('creates one lazy browser client with PKCE and the SDK default durable storage', () => {
    const { client } = fakeClient();
    sdkConstructor.mockReturnValue(client);
    vi.stubEnv('VITE_AUTH_MODE', 'supabase');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://project.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'sb_publishable_test');

    const first = getBrowserAuthPort();
    expect(getBrowserAuthPort()).toBe(first);
    expect(sdkConstructor).toHaveBeenCalledTimes(1);
    expect(sdkConstructor).toHaveBeenCalledWith(expect.objectContaining({
      url: 'https://project.supabase.co/auth/v1',
      headers: { apikey: 'sb_publishable_test' },
      storageKey: 'recut-auth-project.supabase.co',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    }));
    expect(sdkConstructor.mock.calls[0][0]).not.toHaveProperty('storage');
    expect('from' in first).toBe(false);
  });
});
