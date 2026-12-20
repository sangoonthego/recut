import React from 'react';
import { QueryClient, useQueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AppProviders, useAuth } from '../../src/app/providers/AppProviders';
import { AuthenticatedAppShell } from '../../src/app/router/AppRouter';
import type { AuthEvent, AuthPort, AuthSessionSnapshot } from '../../src/features/auth/model/auth-port';

vi.mock('../../src/app/layouts/AppShell', () => ({
  AppShell: () => <div data-testid="app-shell">workspace shell</div>,
}));

const backendObserver = vi.hoisted(() => ({ listener: null as null | ((event: {
  kind: 'accepted' | 'rejected' | 'unavailable'; subject: string; status?: number;
}) => void) }));
vi.mock('../../src/api/client', () => ({
  subscribeBackendAuth: (listener: typeof backendObserver.listener) => {
    backendObserver.listener = listener;
    return () => { backendObserver.listener = null; };
  },
}));

const userA = { subject: 'user-a', expiresAt: 2_000_000_000 };
const userB = { subject: 'user-b', expiresAt: 2_000_000_000 };
const cacheKey = ['owned', 'project-a'];

function fakePort(initial: Promise<AuthSessionSnapshot | null> | AuthSessionSnapshot | null) {
  let listener: ((event: AuthEvent, session: AuthSessionSnapshot | null) => void) | undefined;
  const signOut = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const port: AuthPort = {
    signInWithGoogle: vi.fn().mockResolvedValue(undefined),
    getSession: vi.fn().mockImplementation(() => Promise.resolve(initial)),
    getAccessToken: vi.fn().mockResolvedValue('test-jwt'),
    refreshSession: vi.fn().mockResolvedValue(initial),
    subscribe: vi.fn(callback => { listener = callback; return () => { listener = undefined; }; }),
    signOut,
  };
  return { port, signOut, emit(event: AuthEvent, session: AuthSessionSnapshot | null) {
    if (!listener) throw new Error('Auth subscriber is not installed');
    listener(event, session);
  } };
}

let currentClient: QueryClient;
beforeEach(() => {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })));
});
function Probe() {
  const auth = useAuth();
  const queryClient = useQueryClient();
  currentClient = queryClient;
  return <>
    <output data-testid="provider-status">{auth.status}</output>
    <output data-testid="backend-status">{auth.backendStatus}</output>
    <output data-testid="subject">{auth.subject ?? 'none'}</output>
    <output data-testid="owned-cache">{String(queryClient.getQueryData(cacheKey) ?? 'empty')}</output>
    {auth.status === 'AUTHENTICATED' && <div data-testid="private-content">private</div>}
    <button onClick={() => { queryClient.setQueryData(cacheKey, auth.subject); }} type="button">cache current user</button>
    <button onClick={() => { void auth.signOut(); }} type="button">sign out</button>
  </>;
}

function AuthDestination() {
  const location = useLocation();
  return <div data-testid="auth-destination">{location.search}</div>;
}

function RouteHarness({ authPort, path }: { authPort: AuthPort; path: string }) {
  return <AppProviders authPort={authPort}>
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app/*" element={<AuthenticatedAppShell />} />
        <Route path="/auth" element={<AuthDestination />} />
      </Routes>
    </MemoryRouter>
  </AppProviders>;
}

afterEach(() => {
  cleanup();
  backendObserver.listener = null;
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('authoritative auth lifecycle and identity cache boundary', () => {
  it('ends the local demo session, clears its cache and retains logout across provider remount', async () => {
    vi.stubEnv('DEV', true);
    vi.stubEnv('VITE_AUTH_MODE', 'dev');
    const view = render(<AppProviders><Probe /></AppProviders>);
    expect(screen.getByTestId('subject')).toHaveTextContent('dev-local');
    fireEvent.click(screen.getByText('cache current user'));
    const oldClient = currentClient;
    fireEvent.click(screen.getByText('sign out'));
    await waitFor(() => expect(screen.getByTestId('provider-status')).toHaveTextContent('ANONYMOUS'));
    expect(oldClient.getQueryData(cacheKey)).toBeUndefined();
    expect(currentClient).not.toBe(oldClient);
    view.unmount();
    render(<AppProviders><Probe /></AppProviders>);
    expect(screen.getByTestId('provider-status')).toHaveTextContent('ANONYMOUS');
    expect(screen.getByTestId('subject')).toHaveTextContent('none');
  });

  it('keeps private UI hidden during bootstrap and after an anonymous result', async () => {
    let finish!: (value: AuthSessionSnapshot | null) => void;
    const pending = new Promise<AuthSessionSnapshot | null>(resolve => { finish = resolve; });
    const auth = fakePort(pending);
    render(<AppProviders authPort={auth.port}><Probe /></AppProviders>);

    expect(screen.getByTestId('provider-status').textContent).toBe('INITIALIZING');
    expect(screen.queryByTestId('private-content')).toBeNull();
    await act(async () => { finish(null); });
    expect(screen.getByTestId('provider-status').textContent).toBe('ANONYMOUS');
    expect(screen.queryByTestId('private-content')).toBeNull();
  });

  it('discards A cache on A→B switch but preserves B cache on same-subject refresh', async () => {
    const auth = fakePort(userA);
    render(<AppProviders authPort={auth.port}><Probe /></AppProviders>);
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-a'));
    const aClient = currentClient;
    fireEvent.click(screen.getByText('cache current user'));
    expect(aClient.getQueryData(cacheKey)).toBe('user-a');

    act(() => { auth.emit('SIGNED_IN', userB); });
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-b'));
    expect(currentClient).not.toBe(aClient);
    expect(aClient.getQueryData(cacheKey)).toBeUndefined();
    expect(currentClient.getQueryData(cacheKey)).toBeUndefined();

    fireEvent.click(screen.getByText('cache current user'));
    const bClient = currentClient;
    expect(bClient.getQueryData(cacheKey)).toBe('user-b');
    act(() => { auth.emit('TOKEN_REFRESHED', userB); });
    expect(currentClient).toBe(bClient);
    expect(bClient.getQueryData(cacheKey)).toBe('user-b');
  });

  it('keeps a late A-owned query result out of B’s active cache and UI', async () => {
    const auth = fakePort(userA);
    render(<AppProviders authPort={auth.port}><Probe /></AppProviders>);
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-a'));
    const aClient = currentClient;
    let finish!: (value: string) => void;
    const pending = new Promise<string>(resolve => { finish = resolve; });
    const oldWork = aClient.fetchQuery({ queryKey: cacheKey, queryFn: () => pending });
    const oldOutcome = oldWork.then(() => 'resolved', (error: unknown) => error);

    act(() => { auth.emit('SIGNED_IN', userB); });
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-b'));
    const bClient = currentClient;
    expect(bClient).not.toBe(aClient);
    expect(bClient.getQueryData(cacheKey)).toBeUndefined();
    const cancelled = await oldOutcome;
    expect(cancelled).toBeInstanceOf(Error);
    expect((cancelled as Error).message).toBe('CancelledError');
    await act(async () => { finish('A private data'); });
    expect(currentClient).toBe(bClient);
    expect(bClient.getQueryData(cacheKey)).toBeUndefined();
    expect(screen.getByTestId('owned-cache').textContent).toBe('empty');
  });

  it('does not clear a still-active account after failed logout, then clears on success', async () => {
    const auth = fakePort(userA);
    render(<AppProviders authPort={auth.port}><Probe /></AppProviders>);
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-a'));
    fireEvent.click(screen.getByText('cache current user'));
    const aClient = currentClient;
    auth.signOut.mockRejectedValueOnce(new Error('provider unavailable'));

    fireEvent.click(screen.getByText('sign out'));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('subject').textContent).toBe('user-a');
    expect(aClient.getQueryData(cacheKey)).toBe('user-a');

    fireEvent.click(screen.getByText('sign out'));
    await waitFor(() => expect(screen.getByTestId('provider-status').textContent).toBe('ANONYMOUS'));
    expect(aClient.getQueryData(cacheKey)).toBeUndefined();
    expect(currentClient.getQueryData(cacheKey)).toBeUndefined();
  });

  it('does not convert backend unavailability into provider logout, and records rejection separately', async () => {
    const auth = fakePort(userA);
    render(<AppProviders authPort={auth.port}><Probe /></AppProviders>);
    await waitFor(() => expect(screen.getByTestId('subject').textContent).toBe('user-a'));

    act(() => { backendObserver.listener?.({ kind: 'unavailable', subject: 'user-a', status: 503 }); });
    expect(screen.getByTestId('provider-status').textContent).toBe('AUTHENTICATED');
    expect(screen.getByTestId('backend-status').textContent).toBe('UNAVAILABLE');
    expect(auth.signOut).not.toHaveBeenCalled();

    act(() => { backendObserver.listener?.({ kind: 'rejected', subject: 'user-a', status: 401 }); });
    expect(screen.getByTestId('provider-status').textContent).toBe('AUTHENTICATED');
    expect(screen.getByTestId('backend-status').textContent).toBe('REJECTED');
    expect(screen.queryByTestId('private-content')).not.toBeNull();
  });
});

describe('real workspace route guard', () => {
  it('retries temporary hydration failure on the protected route without starting OAuth', async () => {
    const auth = fakePort(userA);
    vi.mocked(auth.port.getSession).mockRejectedValueOnce(new Error('provider temporarily unavailable'));
    render(<RouteHarness authPort={auth.port} path="/app/projects" />);
    await screen.findByRole('alert');
    expect(screen.queryByTestId('auth-destination')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByTestId('app-shell');
    expect(auth.port.signInWithGoogle).not.toHaveBeenCalled();
  });

  it('ignores a late hydration result after a provider sign-out or revocation event', async () => {
    let finish!: (session: AuthSessionSnapshot) => void;
    const auth = fakePort(new Promise(resolve => { finish = resolve; }));
    render(<RouteHarness authPort={auth.port} path="/app/projects" />);
    act(() => { auth.emit('SIGNED_OUT', null); });
    await act(async () => { finish(userA); });
    expect(screen.getByTestId('auth-destination')).toHaveTextContent('return=');
    expect(screen.queryByTestId('app-shell')).toBeNull();
  });

  it('hides private shell while provider session is unresolved, then redirects anonymous user with internal return path', async () => {
    let finish!: (value: AuthSessionSnapshot | null) => void;
    const auth = fakePort(new Promise(resolve => { finish = resolve; }));
    render(<RouteHarness authPort={auth.port} path="/app/projects/project-a/product?tab=profile" />);

    expect(screen.getByRole('status').textContent).toContain('khôi phục');
    expect(screen.queryByTestId('app-shell')).toBeNull();
    await act(async () => { finish(null); });
    await waitFor(() => expect(screen.getByTestId('auth-destination')).not.toBeNull());
    expect(screen.getByTestId('auth-destination').textContent).toContain('return=');
    expect(screen.queryByTestId('app-shell')).toBeNull();
  });

  it('hides private shell after Backend 401 but shows retryable 503 without signing out the provider', async () => {
    const auth = fakePort(userA);
    render(<RouteHarness authPort={auth.port} path="/app/projects?tag=saved#bookmark" />);
    await waitFor(() => expect(screen.getByTestId('app-shell')).not.toBeNull());

    act(() => { backendObserver.listener?.({ kind: 'unavailable', subject: 'user-a', status: 503 }); });
    expect(screen.queryByTestId('app-shell')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Máy chủ');
    expect(auth.signOut).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByTestId('app-shell');
    act(() => { backendObserver.listener?.({ kind: 'accepted', subject: 'user-a' }); });

    act(() => { backendObserver.listener?.({ kind: 'rejected', subject: 'user-a', status: 401 }); });
    await waitFor(() => expect(screen.getByTestId('auth-destination')).not.toBeNull());
    const search = new URLSearchParams(screen.getByTestId('auth-destination').textContent ?? '');
    expect(search.get('return')).toBe('/app/projects?tag=saved#bookmark');
    expect(screen.queryByTestId('app-shell')).toBeNull();
  });

  it('keeps the explicit local demo route separate from private Backend resources', () => {
    const auth = fakePort(new Promise(() => {}));
    render(<RouteHarness authPort={auth.port} path="/app/projects/demo/product" />);
    expect(screen.getByTestId('app-shell')).not.toBeNull();
  });
});
