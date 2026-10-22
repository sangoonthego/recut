import React, { type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useProductSubmission } from '@/features/product/queries/use-product-submission';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mockPublicTransport, resetBaseline } from './baseline-harness';

const clients: QueryClient[] = [];
afterEach(() => { resetBaseline(); clients.splice(0).forEach(client => client.clear()); });
const advance = async (time = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(time); }); };
const input = { name: 'User cream', brand: 'User brand', category: 'Skincare' as const, description: 'User supplied description' };
function harness(options: { pending?: boolean; wrongProject?: boolean; oldProfile?: boolean; wrongConfirmed?: boolean; staleLatest?: boolean; retryable?: boolean; network?: boolean; snapshotProject?: boolean; snapshotResult?: boolean } = {}) {
  vi.useFakeTimers();
  let confirmed = false; let retried = false;
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/projects') return jsonResponse({ id: 'p', name: input.name, createdAt: '2026-10-01T00:00:00.000Z' }, 201);
    if (r.method === 'PUT') return jsonResponse(productState('p').product);
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-p', statusUrl: '/api/v1/jobs/job-p', simulated: true }, 202);
    if (r.path.endsWith('/retry')) { retried = true; return jsonResponse(jobState('QUEUED', 'p')); }
    if (r.path === '/api/v1/jobs/job-p') {
      if (options.network) throw new TypeError('Private socket stack');
      return jsonResponse({ ...jobState(options.pending ? 'RUNNING' : options.retryable && !retried ? 'FAILED_RETRYABLE' : 'SUCCEEDED', 'p'),
        ...(options.wrongProject ? { projectId: 'other' } : {}) });
    }
    if (r.path.endsWith('/product-profile')) {
      const state = { ...productState('p', confirmed), job: jobState('SUCCEEDED', 'p') };
      if (options.snapshotProject) state.job.projectId = 'other-project';
      if (options.snapshotResult) state.job.result = { kind: 'PRODUCT_PROFILE', id: 'other-profile', version: 2 };
      if (options.oldProfile) state.profile = { ...state.profile!, version: 2 };
      if (options.staleLatest && confirmed) state.job = { ...state.job, id: 'newer-job' };
      return jsonResponse(state);
    }
    if (r.path.endsWith('/confirm')) {
      confirmed = true;
      return jsonResponse({ ...productState('p').profile!, ...(options.wrongConfirmed ? { version: 2 } : {}) });
    }
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); clients.push(client);
  const onConfirmed = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(({ context }) => useProductSubmission(context, onConfirmed), { initialProps: { context: 'new' }, wrapper });
  const submit = async () => { act(() => { void hook.result.current.submit(input); }); await advance(); };
  return { ...hook, requests, onConfirmed, submit };
}
describe('Phase1 public-contract lifecycle negatives', () => {
  it.each([
    ['PL07 old Profile not produced by this Job', { oldProfile: true }],
    ['PL13 wrong project Job', { wrongProject: true }],
    ['PL15 wrong confirmation version', { wrongConfirmed: true }],
    ['PL17 newer Job during confirmation', { staleLatest: true }],
    ['PL11 failed network request', { network: true }],
    ['PL19 snapshot Job project mismatch', { snapshotProject: true }],
    ['PL20 snapshot Job result mismatch', { snapshotResult: true }],
  ])('%s never advances without current approved evidence', async (_, options) => {
    const h = harness(options); await h.submit(); await advance(2500);
    expect(h.onConfirmed).not.toHaveBeenCalled();
    expect(['waiting', 'error']).toContain(h.result.current.status);
    expect(h.result.current.message).not.toContain('Private socket');
  });
  it('PL06 retryable failure retries SAME accepted Job, not a new project/user intent', async () => {
    const h = harness({ retryable: true }); await h.submit(); await advance(200);
    expect(h.result.current.status).toBe('retryable');
    act(() => { void h.result.current.resume(); }); await advance(200);
    expect(h.requests.filter(r => r.path === '/api/v1/projects')).toHaveLength(1);
    expect(h.requests.filter(r => r.path.endsWith('/retry'))).toHaveLength(1);
    expect(h.onConfirmed).toHaveBeenCalledExactlyOnceWith('p');
  });
  it('PL09/PL12 project switch invalidates late polling/navigation and resets local status', async () => {
    const h = harness(); await h.submit(); h.rerender({ context: 'other' }); await advance(3000);
    expect(h.requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
    expect(h.onConfirmed).not.toHaveBeenCalled();
    expect(h.result.current.status).toBe('idle');
  });
  it('PL02/PL18 deadline is not backend failure; check progress reuses accepted Job', async () => {
    const h = harness({ pending: true }); await h.submit(); await advance(2400);
    expect(h.result.current.status).toBe('waiting');
    act(() => { void h.result.current.resume(); }); await advance(200);
    expect(h.result.current.status).toBe('polling');
    expect(h.requests.filter(r => r.path === '/api/v1/projects')).toHaveLength(1);
    expect(h.requests.filter(r => r.path.endsWith('/retry'))).toHaveLength(0);
    expect(h.onConfirmed).not.toHaveBeenCalled();
  });
  it('PL11 client timeout is safely disclosed and does not imply confirmed progress', async () => {
    const h = harness();
    vi.stubGlobal('fetch', vi.fn((_url, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Private timeout trace', 'AbortError')), { once: true });
    })));
    await h.submit(); await advance(15_000);
    expect(h.result.current.status).toBe('error');
    expect(h.result.current.message).not.toContain('Private timeout trace');
    expect(h.onConfirmed).not.toHaveBeenCalled();
  });
});
