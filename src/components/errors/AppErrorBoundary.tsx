import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toUserFacingError } from '@/api/errors';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  failed: boolean;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unexpected ReCut render failure', {
      errorClass: error.name,
      message: error.message,
      componentStack: info.componentStack,
    });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const userError = toUserFacingError(undefined, 'unexpected-ui');
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
        <section role="alert" aria-live="assertive" className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-foreground">{userError.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{userError.message}</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <Button onClick={() => window.location.reload()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Tải lại trang
            </Button>
            <Button variant="outline" onClick={() => window.location.assign('/app')}>
              <Home className="mr-2 h-4 w-4" /> Về Trang chủ
            </Button>
          </div>
        </section>
      </main>
    );
  }
}
