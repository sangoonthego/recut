import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReCutThemeProvider } from '@/components/theme/ReCutThemeProvider.tsx';
import { AppErrorBoundary } from '@/components/errors/AppErrorBoundary.tsx';
import { normalizeUnknownError } from '@/api/errors';
import { subscribeBackendAuth } from '@/api/client';
import type { AuthPort, AuthSessionSnapshot } from '@/features/auth/model/auth-port';
import { getBrowserAuthPort } from '@/infrastructure/auth/supabase-auth';
import { useReCutStore } from '@/store/useReCutStore';

type ProviderStatus = 'INITIALIZING' | 'AUTHENTICATED' | 'ANONYMOUS' | 'UNAVAILABLE';
type BackendStatus = 'UNVERIFIED' | 'ACCEPTED' | 'REJECTED' | 'UNAVAILABLE';

interface AuthContextValue {
  status: ProviderStatus;
  backendStatus: BackendStatus;
  subject: string | null;
  loginPending: boolean;
  logoutPending: boolean;
  error: string | null;
  signInWithGoogle(returnPath?: string): Promise<void>;
  signOut(): Promise<boolean>;
  retrySession?: () => void;
  retryBackend(): void;
}

interface AuthRuntime {
  status: ProviderStatus;
  backendStatus: BackendStatus;
  subject: string | null;
  epoch: number;
  queryClient: QueryClient;
  error: string | null;
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 45_000,
        retry: (failureCount, error) => normalizeUnknownError(error).retryable && failureCount < 2,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}

const AuthContext = createContext<AuthContextValue | null>(null);
const DEV_SIGNED_OUT_KEY = 'recut-dev-signed-out';

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('Auth provider is missing.');
  return context;
}

/** Provider identity and Backend acceptance are intentionally separate. */
export function AppProviders({ children, authPort, queryClient }: { children: ReactNode; authPort?: AuthPort; queryClient?: QueryClient }) {
  const mode = import.meta.env.VITE_AUTH_MODE;
  const localDemo = import.meta.env.DEV && mode === 'dev' && !authPort;
  const port = useRef<AuthPort | null>(null);
  const configError = useRef(false);
  if (!port.current && !configError.current && (authPort || mode === 'supabase')) {
    try { port.current = authPort ?? getBrowserAuthPort(); }
    catch { configError.current = true; }
  }
  const [runtime, setRuntime] = useState<AuthRuntime>(() => {
    const devAuthenticated = mode === 'dev' && !authPort
      && !(localDemo && sessionStorage.getItem(DEV_SIGNED_OUT_KEY) === 'true');
    return {
      status: devAuthenticated ? 'AUTHENTICATED' : localDemo ? 'ANONYMOUS' : 'INITIALIZING',
      backendStatus: 'UNVERIFIED',
      subject: devAuthenticated ? 'dev-local' : null,
      epoch: 0,
      queryClient: queryClient ?? createQueryClient(),
      error: null,
    };
  });
  const runtimeRef = useRef(runtime);
  const [loginPending, setLoginPending] = useState(false);
  const [logoutPending, setLogoutPending] = useState(false);
  const [hydrationAttempt, setHydrationAttempt] = useState(0);
  const eventSequence = useRef(0);

  const update = useCallback((change: Partial<Omit<AuthRuntime, 'queryClient' | 'epoch'>>) => {
    const previous = runtimeRef.current;
    const nextSubject = change.subject === undefined ? previous.subject : change.subject;
    const identityChanged = nextSubject !== previous.subject;
    if (identityChanged) {
      void previous.queryClient.cancelQueries();
      previous.queryClient.clear();
      if (previous.subject) useReCutStore.getState().resetDemo();
    }
    const next: AuthRuntime = {
      ...previous,
      ...change,
      subject: nextSubject,
      epoch: previous.epoch + (identityChanged ? 1 : 0),
      queryClient: identityChanged ? createQueryClient() : previous.queryClient,
      backendStatus: identityChanged ? 'UNVERIFIED' : (change.backendStatus ?? previous.backendStatus),
    };
    runtimeRef.current = next;
    setRuntime(next);
  }, []);

  const applySession = useCallback((session: AuthSessionSnapshot | null) => {
    update({ status: session ? 'AUTHENTICATED' : 'ANONYMOUS', subject: session?.subject ?? null, error: null });
  }, [update]);

  useEffect(() => {
    if (mode === 'dev' && !authPort) return;
    const activePort = port.current;
    if (!activePort || configError.current) {
      update({ status: 'UNAVAILABLE', subject: null, error: 'Cấu hình đăng nhập chưa sẵn sàng.' });
      return;
    }
    let mounted = true;
    const unsubscribe = activePort.subscribe((_event, session) => {
      if (!mounted) return;
      eventSequence.current += 1;
      applySession(session);
    });
    const before = eventSequence.current;
    void activePort.getSession().then(session => {
      if (mounted && eventSequence.current === before) applySession(session);
    }).catch(() => {
      if (mounted && eventSequence.current === before) update({ status: 'UNAVAILABLE', error: 'Chưa thể khôi phục phiên đăng nhập.' });
    });
    return () => { mounted = false; unsubscribe(); };
  }, [authPort, mode, update, applySession, hydrationAttempt]);

  useEffect(() => subscribeBackendAuth(event => {
    if (event.subject !== runtimeRef.current.subject) return;
    if (event.kind === 'accepted') update({ backendStatus: 'ACCEPTED', error: null });
    else if (event.kind === 'unavailable') update({ backendStatus: 'UNAVAILABLE', error: event.code === 'AUTH_UNAVAILABLE'
      ? 'Chưa thể khôi phục phiên đăng nhập.'
      : 'Máy chủ tạm thời chưa sẵn sàng.' });
    else update({ backendStatus: 'REJECTED', error: event.status === 409
      ? 'Tài khoản này đã liên kết với một danh tính khác.'
      : 'Phiên đăng nhập không được ReCut chấp nhận.' });
  }), [update]);

  const signInWithGoogle = useCallback(async (returnPath?: string) => {
    if (!port.current && !localDemo) {
      update({ status: 'UNAVAILABLE', error: 'Cấu hình đăng nhập chưa sẵn sàng.' });
      return;
    }
    setLoginPending(true);
    update({ error: null });
    try {
      if (localDemo) {
        sessionStorage.removeItem(DEV_SIGNED_OUT_KEY);
        applySession({ subject: 'dev-local', expiresAt: null });
      } else if (port.current) await port.current.signInWithGoogle(returnPath);
    }
    catch {
      update({ error: 'Không thể bắt đầu đăng nhập Google. Vui lòng thử lại.' });
      throw new Error('Google sign-in could not be started.');
    } finally { setLoginPending(false); }
  }, [localDemo, applySession, update]);

  const signOut = useCallback(async () => {
    if (!port.current && !localDemo) return false;
    setLogoutPending(true);
    try {
      if (localDemo) sessionStorage.setItem(DEV_SIGNED_OUT_KEY, 'true');
      else if (port.current) await port.current.signOut();
      applySession(null);
      return true;
    } catch {
      update({ error: 'Không thể đăng xuất. Vui lòng thử lại.' });
      return false;
    } finally { setLogoutPending(false); }
  }, [localDemo, applySession, update]);

  const retrySession = useCallback(() => {
    if (runtimeRef.current.status !== 'UNAVAILABLE') return;
    update({ status: 'INITIALIZING', error: null });
    setHydrationAttempt(attempt => attempt + 1);
  }, [update]);
  const retryBackend = useCallback(() => update({ backendStatus: 'UNVERIFIED', error: null }), [update]);

  const value: AuthContextValue = {
    status: runtime.status, backendStatus: runtime.backendStatus, subject: runtime.subject,
    loginPending, logoutPending, error: runtime.error, signInWithGoogle, signOut,
    retrySession: port.current ? retrySession : undefined, retryBackend,
  };

  return <AuthContext.Provider value={value}>
    <QueryClientProvider key={runtime.epoch} client={runtime.queryClient}>
      <ReCutThemeProvider><AppErrorBoundary>{children}</AppErrorBoundary></ReCutThemeProvider>
    </QueryClientProvider>
  </AuthContext.Provider>;
}
