/// <reference types="vite/client" />
import { AuthClient } from '@supabase/supabase-js';

// Keep infrastructure independent of feature/model imports. Consumers assign this
// structural surface to the frozen provider-neutral AuthPort.
type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED';
type AuthSessionSnapshot = { subject: string; expiresAt: number | null };
type AuthPort = {
  signInWithGoogle(returnPath?: string): Promise<void>;
  getSession(): Promise<AuthSessionSnapshot | null>;
  getAccessToken(): Promise<string | null>;
  refreshSession(): Promise<AuthSessionSnapshot | null>;
  subscribe(listener: (event: AuthEvent, snapshot: AuthSessionSnapshot | null) => void): () => void;
  signOut(): Promise<void>;
};

type BrowserAuthErrorCode =
  | 'AUTH_CONFIGURATION'
  | 'AUTH_PROVIDER_UNAVAILABLE'
  | 'AUTH_SIGN_IN_FAILED'
  | 'AUTH_SESSION_FAILED'
  | 'AUTH_SIGN_OUT_FAILED';

/** Safe application-level error. Provider details and credentials never enter UI copy. */
export class BrowserAuthError extends Error {
  constructor(readonly code: BrowserAuthErrorCode) {
    super('Authentication could not be completed.');
    this.name = 'BrowserAuthError';
  }
}

type ClientSession = {
  user: { id: string };
  access_token: string;
  expires_at?: number;
};

/** Structural test seam; no SDK type or client is exposed to the rest of the app. */
interface BrowserAuthClient {
  signInWithOAuth(credentials: { provider: 'google'; options: { redirectTo: string } }): Promise<{ error: unknown | null }>;
  getSession(): Promise<{ data: { session: ClientSession | null }; error: unknown | null }>;
  refreshSession(): Promise<{ data: { session: ClientSession | null }; error: unknown | null }>;
  onAuthStateChange(callback: (event: string, session: ClientSession | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
  signOut(options: { scope: 'local' }): Promise<{ error: unknown | null }>;
}

function snapshot(session: ClientSession | null): AuthSessionSnapshot | null {
  if (!session) return null;
  if (!session.user?.id || typeof session.access_token !== 'string' || !session.access_token) {
    throw new BrowserAuthError('AUTH_SESSION_FAILED');
  }
  return { subject: session.user.id, expiresAt: session.expires_at ?? null };
}

const DEFAULT_RETURN_PATH = '/app/projects';
const RETURN_ORIGIN = 'https://recut.invalid';

/** Browser-safe destination for OAuth completion and protected-route return. */
export function safeReturnPath(value?: string | null): string {
  if (!value || !value.startsWith('/app') || (value.length > 4 && !['/', '?', '#'].includes(value[4]))) {
    return DEFAULT_RETURN_PATH;
  }
  if (/\\|\/\/|%2f|%5c|%2e|%0[0-9a-f]|%1[0-9a-f]|\s/i.test(value)) return DEFAULT_RETURN_PATH;
  try {
    const parsed = new URL(value, RETURN_ORIGIN);
    if (parsed.origin !== RETURN_ORIGIN || !/^\/app(?:\/|$)/.test(parsed.pathname)) return DEFAULT_RETURN_PATH;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return DEFAULT_RETURN_PATH;
  }
}

function callbackUrl(returnPath?: string): string {
  if (typeof window === 'undefined') throw new BrowserAuthError('AUTH_CONFIGURATION');
  const origin = new URL(window.location.href);
  if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
    throw new BrowserAuthError('AUTH_CONFIGURATION');
  }
  const callback = new URL('/auth', origin.origin);
  callback.searchParams.set('returnTo', safeReturnPath(returnPath));
  return callback.toString();
}

/** Adapter-only composition seam for deterministic tests; production uses the lazy singleton below. */
export function createAuthPortFromClient(client: BrowserAuthClient): AuthPort {
  let pendingRead: Promise<ClientSession | null> | undefined;
  let pendingRefresh: Promise<AuthSessionSnapshot | null> | undefined;
  const readSession = () => pendingRead ??= (async () => {
    const result = await client.getSession();
    if (result.error) throw new BrowserAuthError('AUTH_SESSION_FAILED');
    return result.data.session;
  })().finally(() => { pendingRead = undefined; });

  return {
    async signInWithGoogle(returnPath) {
      try {
        const result = await client.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl(returnPath) } });
        if (result.error) throw new BrowserAuthError('AUTH_SIGN_IN_FAILED');
        // This only initiates OAuth. An accepted provider and backend session are verified later.
      } catch (error) {
        if (error instanceof BrowserAuthError) throw error;
        throw new BrowserAuthError('AUTH_PROVIDER_UNAVAILABLE');
      }
    },
    async getSession() {
      try { return snapshot(await readSession()); }
      catch (error) {
        if (error instanceof BrowserAuthError) throw error;
        throw new BrowserAuthError('AUTH_SESSION_FAILED');
      }
    },
    async getAccessToken() {
      try {
        // The SDK's getSession already refreshes near expiry under its session lock.
        return (await readSession())?.access_token ?? null;
      } catch (error) {
        if (error instanceof BrowserAuthError) throw error;
        throw new BrowserAuthError('AUTH_SESSION_FAILED');
      }
    },
    async refreshSession() {
      return pendingRefresh ??= (async () => {
        try {
          const result = await client.refreshSession();
          if (result.error) throw new BrowserAuthError('AUTH_SESSION_FAILED');
          return snapshot(result.data.session);
        } catch (error) {
          if (error instanceof BrowserAuthError) throw error;
          throw new BrowserAuthError('AUTH_SESSION_FAILED');
        }
      })().finally(() => { pendingRefresh = undefined; });
    },
    subscribe(listener) {
      const { data } = client.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
          listener(event as AuthEvent, snapshot(session));
        }
      });
      return () => data.subscription.unsubscribe();
    },
    async signOut() {
      try {
        const result = await client.signOut({ scope: 'local' });
        if (result.error) throw new BrowserAuthError('AUTH_SIGN_OUT_FAILED');
      } catch (error) {
        if (error instanceof BrowserAuthError) throw error;
        throw new BrowserAuthError('AUTH_SIGN_OUT_FAILED');
      }
    },
  };
}

function browserSafeKey(value: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return false;
  try {
    const payload = JSON.parse(atob(value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: unknown };
    return payload.role === 'anon';
  } catch {
    return false;
  }
}

function browserSettings(): { url: string; key: string; storageKey: string } {
  if (typeof window === 'undefined' || import.meta.env.VITE_AUTH_MODE !== 'supabase') {
    throw new BrowserAuthError('AUTH_CONFIGURATION');
  }
  const rawUrl = String(import.meta.env.VITE_SUPABASE_URL ?? '').trim();
  const key = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
  let url: URL;
  try { url = new URL(rawUrl); }
  catch { throw new BrowserAuthError('AUTH_CONFIGURATION'); }
  const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (!(url.protocol === 'https:' || localHttp) || url.username || url.password || url.pathname !== '/'
    || url.search || url.hash || !browserSafeKey(key)) {
    throw new BrowserAuthError('AUTH_CONFIGURATION');
  }
  return { url: `${url.origin}/auth/v1`, key, storageKey: `recut-auth-${url.host}` };
}

let browserPort: AuthPort | undefined;

/** One browser AuthClient. No database, storage, or privileged Supabase client is instantiated. */
export function getBrowserAuthPort(): AuthPort {
  if (browserPort) return browserPort;
  const settings = browserSettings();
  try {
    const client: BrowserAuthClient = new AuthClient({
      url: settings.url,
      headers: { apikey: settings.key },
      storageKey: settings.storageKey,
      // Use the SDK's origin-scoped browser storage so a new tab can recover the session.
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
    });
    browserPort = createAuthPortFromClient(client);
    return browserPort;
  } catch {
    throw new BrowserAuthError('AUTH_PROVIDER_UNAVAILABLE');
  }
}
