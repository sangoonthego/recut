import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReCutThemeProvider } from '@/components/theme/ReCutThemeProvider.tsx';
import { AppErrorBoundary } from '@/components/errors/AppErrorBoundary.tsx';
import { normalizeUnknownError } from '@/api/errors';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (failureCount, error) => normalizeUnknownError(error).retryable && failureCount < 2,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
});

export function AppProviders({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>
    <ReCutThemeProvider><AppErrorBoundary>{children}</AppErrorBoundary></ReCutThemeProvider>
  </QueryClientProvider>;
}
