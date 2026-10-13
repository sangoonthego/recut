import React, { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useProductProfileState } from '@/api/product-profile-hooks';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mockPublicTransport, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);
it.each(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'] as const)('P05 VERIFIED_PASS Profile Query polls only active/succeeded-without-artifact states: %s', async state => {
  vi.useFakeTimers();
  const { requests } = mockPublicTransport(() => jsonResponse({ product: productState().product, job: jobState(state) }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useProductProfileState('project-1'), { wrapper });
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(hook.result.current.data?.job?.state).toBe(state);
  await act(async () => { await vi.advanceTimersByTimeAsync(800); });
  expect(requests).toHaveLength(['QUEUED', 'RUNNING', 'SUCCEEDED'].includes(state) ? 3 : 1);
  hook.unmount(); const count = requests.length;
  await act(async () => { await vi.advanceTimersByTimeAsync(800); });
  expect(requests).toHaveLength(count); client.clear();
});
it('P05 VERIFIED_PASS Profile artifact presence stops polling even if job was SUCCEEDED', async () => {
  vi.useFakeTimers(); const { requests } = mockPublicTransport(() => jsonResponse({ ...productState(), job: jobState('SUCCEEDED') }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => useProductProfileState('project-1'), { wrapper });
  await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
  expect(requests).toHaveLength(1); expect(hook.result.current.data?.profile?.status).toBe('approved');
  hook.unmount(); client.clear();
});
