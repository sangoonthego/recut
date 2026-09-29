import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useConfirmProductProfile, useCreateProductProfile, useProductProfileState } from '@/api/product-profile-hooks';

const json = (value: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(value), {
  status, headers: { 'Content-Type': 'application/json' },
}));

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => vi.unstubAllGlobals());

describe('Product Profile query integration', () => {
  it('submits Product input through generated paths and exposes pending then success', async () => {
    let release!: (value: Response) => void;
    const first = new Promise<Response>((resolve) => { release = resolve; });
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => first)
      .mockImplementationOnce(() => json({ id: 'product-1', projectId: 'project-1', name: 'Nuvia', brand: 'Nuvia',
        category: 'Skincare', description: 'Brief', benefits: [], ingredients: [], claims: [],
        createdAt: '2026-09-28T00:00:00.000Z', updatedAt: '2026-09-28T00:00:00.000Z' }))
      .mockImplementationOnce(() => json({ jobId: 'job-1', statusUrl: '/api/v1/jobs/job-1', simulated: true }, 202));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('crypto', { randomUUID: () => '00000000-0000-4000-8000-000000000999' });
    const { result } = renderHook(() => useCreateProductProfile(), { wrapper: wrapper() });
    act(() => result.current.mutate({ input: { name: 'Nuvia', brand: 'Nuvia', category: 'Skincare', description: 'Brief' } }));
    await waitFor(() => expect(result.current.isPending).toBe(true));
    release(new Response(JSON.stringify({ id: 'project-1', name: 'Nuvia', createdAt: '2026-09-28T00:00:00.000Z' }), {
      status: 201, headers: { 'Content-Type': 'application/json' },
    }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/projects/project-1/product');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/v1/products/product-1/product-profile-jobs');
  });

  it('restores Profile state by project identity and surfaces confirmation errors', async () => {
    const state = { product: { id: 'product-1', projectId: 'project-1', name: 'Nuvia', brand: 'Nuvia', category: 'Skincare',
      description: 'Brief', benefits: [], ingredients: [], claims: [], createdAt: '2026-09-28T00:00:00.000Z',
      updatedAt: '2026-09-28T00:00:00.000Z' } };
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => json(state))
      .mockImplementationOnce(() => json({
        code: 'CONFLICT', message: 'Cannot confirm', details: {}, requestId: 'req-1', retryable: false,
      }, 409));
    vi.stubGlobal('fetch', fetchMock);
    const Wrapper = wrapper();
    const restored = renderHook(() => useProductProfileState('project-1'), { wrapper: Wrapper });
    await waitFor(() => expect(restored.result.current.data?.product.id).toBe('product-1'));
    const confirmed = renderHook(() => useConfirmProductProfile('project-1'), { wrapper: Wrapper });
    act(() => confirmed.result.current.mutate('profile-1'));
    await waitFor(() => expect(confirmed.result.current.isError).toBe(true));
    expect(confirmed.result.current.error).toMatchObject({ code: 'CONFLICT', status: 409, requestId: 'req-1' });
  });
});
