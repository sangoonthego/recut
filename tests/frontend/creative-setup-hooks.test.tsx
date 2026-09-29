import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useCreativeSetupState,
  useSaveCreativeSetup,
  useConfirmCreativeSetup,
} from '@/api/creative-setup-hooks';

const json = (value: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('Creative Setup query integration', () => {
  it('restores Creative Setup state and saves drafts through generated paths', async () => {
    const sampleSetup = {
      id: 'setup-1',
      projectId: 'project-1',
      version: 1,
      status: 'draft' as const,
      platform: 'TikTok',
      objective: 'Chuyển đổi',
      durationSeconds: 30,
      aspectRatio: '9:16',
      language: 'vi',
      tone: 'Chuyên nghiệp',
      cta: 'Mua ngay nhận ưu đãi 30%',
      createdAt: '2026-09-29T10:00:00.000Z',
    };

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() =>
        json({
          projectId: 'project-1',
          setup: sampleSetup,
          creativeAngleReady: false,
          versions: [sampleSetup],
        }),
      )
      .mockImplementationOnce(() =>
        json({
          ...sampleSetup,
          version: 2,
          tone: 'Luxury',
        }),
      )
      .mockImplementationOnce(() =>
        json({
          projectId: 'project-1',
          setup: { ...sampleSetup, version: 2, tone: 'Luxury' },
          creativeAngleReady: false,
          versions: [{ ...sampleSetup, version: 2, tone: 'Luxury' }, sampleSetup],
        }),
      );

    vi.stubGlobal('fetch', fetchMock);

    const Wrapper = wrapper();
    const stateHook = renderHook(() => useCreativeSetupState('project-1'), { wrapper: Wrapper });
    await waitFor(() => expect(stateHook.result.current.data?.setup?.id).toBe('setup-1'));
    expect(stateHook.result.current.data?.creativeAngleReady).toBe(false);

    const saveHook = renderHook(() => useSaveCreativeSetup('project-1'), { wrapper: Wrapper });
    act(() => {
      saveHook.result.current.mutate({
        platform: 'TikTok',
        objective: 'Chuyển đổi',
        durationSeconds: 30,
        aspectRatio: '9:16',
        language: 'vi',
        tone: 'Luxury',
      });
    });

    await waitFor(() => expect(saveHook.result.current.isSuccess).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/projects/project-1/creative-setup');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/v1/projects/project-1/creative-setup');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/v1/projects/project-1/creative-setup');
    await waitFor(() => expect(stateHook.result.current.data?.setup?.version).toBe(2));
  });

  it('confirms setup version and surfaces prerequisite errors', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(() =>
        json(
          {
            id: 'setup-1',
            projectId: 'project-1',
            version: 1,
            status: 'approved' as const,
            platform: 'TikTok',
            objective: 'Chuyển đổi',
            durationSeconds: 30,
            aspectRatio: '9:16',
            language: 'vi',
            tone: 'Chuyên nghiệp',
            confirmedAt: '2026-09-29T10:05:00.000Z',
            createdAt: '2026-09-29T10:00:00.000Z',
          },
        ),
      )
      .mockImplementationOnce(() =>
        json(
          {
            code: 'PROFILE_NOT_CONFIRMED',
            message: 'Product Profile must be confirmed before Creative Setup.',
            details: {},
            requestId: 'req-err-1',
            retryable: false,
          },
          409,
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const Wrapper = wrapper();
    const confirmHook = renderHook(() => useConfirmCreativeSetup('project-1'), { wrapper: Wrapper });

    act(() => confirmHook.result.current.mutate('setup-1'));
    await waitFor(() => expect(confirmHook.result.current.isSuccess).toBe(true));
    expect(confirmHook.result.current.data?.status).toBe('approved');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/creative-setups/setup-1/confirm');

    // Second mutation: prerequisite failure
    act(() => confirmHook.result.current.mutate('setup-1'));
    await waitFor(() => expect(confirmHook.result.current.isError).toBe(true));
    expect(confirmHook.result.current.error).toMatchObject({
      code: 'PROFILE_NOT_CONFIRMED',
      status: 409,
      requestId: 'req-err-1',
    });
  });
});
