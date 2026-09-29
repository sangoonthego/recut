import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from './App.tsx';
import './index.css';
import { ReCutThemeProvider } from './components/theme/ReCutThemeProvider.tsx';
import { AppErrorBoundary } from './components/errors/AppErrorBoundary.tsx';
import { normalizeUnknownError } from './api/errors.ts';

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ReCutThemeProvider>
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </ReCutThemeProvider>
    </QueryClientProvider>
  </StrictMode>
);
