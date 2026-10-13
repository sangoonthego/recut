import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, configure, render } from '@testing-library/react';
import { vi } from 'vitest';
import App from '@/App';
import { ReCutThemeProvider } from '@/components/theme/ReCutThemeProvider';
import { useReCutStore } from '@/store/useReCutStore';
import { angleState, jsonResponse, productState, requestRecord, setupState, type RequestRecord } from './baseline-fixtures';

const clients: QueryClient[] = [];
// Actual App mounts many pages/dependencies; wait for asynchronous UI rather than assuming a 1s CPU budget.
configure({ asyncUtilTimeout: 5000 });
export function resetBaseline() {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear(); sessionStorage.clear();
  useReCutStore.getState().resetDemo();
  useReCutStore.persist.clearStorage();
  document.documentElement.className = '';
}
export function browserStubs() {
  vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: false, media: query, onchange: null,
    addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })));
  class Observer { observe() {} unobserve() {} disconnect() {} }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('IntersectionObserver', Observer);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
}
export function mockPublicTransport(handle?: (request: RequestRecord) => Response | Promise<Response> | undefined) {
  const requests: RequestRecord[] = [];
  const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const request = requestRecord(url, init); requests.push(request);
    const custom = handle?.(request);
    if (custom !== undefined) return custom;
    const match = request.path.match(/^\/api\/v1\/projects\/([^/]+)\/(product-profile|creative-setup|creative-angles)$/);
    if (match && request.method === 'GET') {
      const [, id, resource] = match;
      return jsonResponse(resource === 'product-profile' ? productState(id)
        : resource === 'creative-setup' ? setupState(id) : angleState(id));
    }
    throw new Error(`Unexpected mocked request: ${request.method} ${request.path}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { requests, fetchMock };
}
export function mountApp(path: string) {
  browserStubs();
  window.history.replaceState({}, '', path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  const view = render(<QueryClientProvider client={client}><ReCutThemeProvider><App /></ReCutThemeProvider></QueryClientProvider>);
  return { ...view, client };
}
export async function visit(path: string) {
  await act(async () => { window.history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });
}
