import React, { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { components } from '../../contracts/generated/public';
import { CreativeAngleWorkspace } from '@/features/creative-angle';
import { useCreativeAngleState, useGenerateCreativeAngles, useConfirmCreativeAngle } from '@/features/creative-angle';
import { toUserFacingError, PublicApiError } from '@/api/errors';
import { facts, setup } from '../fixtures/creative-angle';

const provenance = { provider: 'deterministic-local', modelVersion: '1', promptVersion: 'none',
  configurationVersion: 'creative-angle-v1', inputDigest: 'fixture', simulated: true, createdAt: setup.createdAt };
const candidates: components['schemas']['CreativeAngle'][] = ['benefit', 'demo', 'ingredient'].map((angleType, i) => ({
  id: `angle-${i}`, projectId: 'project-1', profileId: 'profile-1', setupId: 'setup-1', generationId: 'job-1',
  batch: 1, position: i + 1, status: 'candidate', provenance,
  candidate: { angleType: angleType as components['schemas']['CreativeAngleCandidate']['angleType'],
    title: ['Lợi ích làm điểm mở đầu', 'Trải nghiệm trực quan', 'Hiểu thành phần'][i],
    targetProblem: 'Nhu cầu chăm sóc', corePromise: 'Hướng tìm hiểu: Hỗ trợ dưỡng ẩm',
    productRole: 'Giới thiệu Nuvia Cream', reasonToBelieve: 'Hồ sơ được cung cấp, không phải nghiên cứu',
    hookDirection: `Mở đầu hướng ${i}`, proofDirection: 'Thông tin đã cung cấp', emotionalDriver: 'Sự rõ ràng',
    whyFits: 'Phù hợp thiết lập đã xác nhận', grounding: [{ source: 'product-profile', field: 'name', value: facts.name }] },
}));
const snapshot: components['schemas']['CreativeAngleState'] = {
  projectId: 'project-1', profile: { id: 'profile-1', projectId: 'project-1', productId: 'product-1', version: 1,
    status: 'approved', facts, provenance }, setup, candidates, history: [], contextCurrent: true, controlScriptReady: false,
  job: { id: 'job-1', projectId: 'project-1', state: 'SUCCEEDED', attempt: 1,
    result: { kind: 'CREATIVE_ANGLE_SET', id: 'angle-0', version: 1 }, createdAt: setup.createdAt, updatedAt: setup.createdAt },
};
const json = (value: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } }));
function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('renders exactly three candidates, no default selection, only one tentative choice and explicit confirm with recovery', async () => {
  let current = snapshot;
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    if (url.endsWith('/angle-1/confirm')) {
      current = { ...snapshot, controlScriptReady: true, candidates: snapshot.candidates.map(a =>
        ({ ...a, status: a.id === 'angle-1' ? 'selected' : 'rejected', ...(a.id === 'angle-1' ? { confirmedAt: setup.createdAt } : {}) })) };
      return json(current.candidates[1]);
    }
    return json(current);
  });
  vi.stubGlobal('fetch', fetchMock);
  const view = render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('angle-context');
  expect(screen.getAllByTestId('angle-card')).toHaveLength(3);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  expect(screen.getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true')).toHaveLength(0);
  fireEvent.click(screen.getAllByRole('radio')[0]);
  fireEvent.keyDown(screen.getAllByRole('radio')[0], { key: 'ArrowRight' });
  expect(screen.getAllByRole('radio')[1]).toHaveFocus();
  expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/confirm'))).toBe(false);
  expect(screen.queryByRole('button', { name: 'Chọn hướng này' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
  expect(screen.getByTestId('angle-confirm')).toBeEnabled();
  fireEvent.click(screen.getByTestId('angle-confirm'));
  await screen.findByTestId('control-script-ready');
  expect(fetchMock.mock.calls.some(([url]) => url === '/api/v1/creative-angles/angle-1/confirm')).toBe(true);
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/confirm'))).toHaveLength(1);
  view.unmount();
  render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('control-script-ready');
  expect(screen.getAllByRole('radio')[1]).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByTestId('angle-confirm')).toBeEnabled();
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/confirm'))).toHaveLength(1);
});

it('generation hook preserves caller idempotency key, invalidates state and polls queued work', async () => {
  let current: components['schemas']['CreativeAngleState'] = { ...snapshot, candidates: [], contextCurrent: false, job: undefined };
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    if (url.endsWith('/generate')) {
      current = { ...snapshot, candidates: [], job: { ...snapshot.job!, state: 'QUEUED', attempt: 0, result: undefined } };
      return json({ jobId: 'job-1', statusUrl: '/api/v1/jobs/job-1', simulated: true });
    }
    return json(current);
  });
  vi.stubGlobal('fetch', fetchMock);
  const hook = renderHook(() => ({ state: useCreativeAngleState('project-1'), generate: useGenerateCreativeAngles('project-1') }), { wrapper: wrapper() });
  await waitFor(() => expect(hook.result.current.state.isSuccess).toBe(true));
  await act(() => hook.result.current.generate.mutateAsync('intent-key'));
  await waitFor(() => expect(hook.result.current.state.data?.job?.state).toBe('QUEUED'));
  const request = fetchMock.mock.calls.find(([url]) => url.endsWith('/generate'));
  expect(request?.[1].headers['Idempotency-Key']).toBe('intent-key');
  expect(request?.[1].body).toBe('{}');
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/creative-angles')).length).toBeGreaterThan(2), { timeout: 2000 });
});

it('secondary regeneration clears tentative selection and renders the new backend batch', async () => {
  let current = snapshot;
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
    if (url.endsWith('/generate')) {
      current = { ...snapshot, job: { ...snapshot.job!, id: 'job-2', result: { kind: 'CREATIVE_ANGLE_SET', id: 'angle-0-new', version: 2 } }, candidates: snapshot.candidates.map(a => ({ ...a, id: `${a.id}-new`, generationId: 'job-2', batch: 2 })) };
      return json({ jobId: 'job-2', statusUrl: '/api/v1/jobs/job-2', simulated: true }, 202);
    }
    return json(current);
  }));
  render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('angle-context');
  fireEvent.click(screen.getAllByRole('radio')[0]);
  expect(screen.getByTestId('angle-confirm')).toBeEnabled();
  expect(screen.getByTestId('angle-generate')).toHaveTextContent('Tạo lại 3 hướng');
  fireEvent.click(screen.getByTestId('angle-generate'));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lại 3 hướng', exact: true }));
  await waitFor(() => expect(screen.getAllByTestId('angle-card')[0]).toHaveAttribute('data-angle-id', 'angle-0-new'));
  expect(screen.getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true')).toHaveLength(0);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
});

it('failed page confirmation stays tentative and renders a safe support reference without advancing', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => url.endsWith('/confirm')
    ? json({ code: 'ANGLE_NOT_CONFIRMABLE', message: 'SQL internal', requestId: 'req-page', details: {}, retryable: false }, 409)
    : json(snapshot)));
  render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('angle-context');
  fireEvent.click(screen.getAllByRole('radio')[0]);
  fireEvent.click(screen.getByTestId('angle-confirm'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Mã hỗ trợ: req-page');
  expect(screen.getByRole('alert')).not.toHaveTextContent('SQL internal');
  expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
  expect(screen.getAllByRole('radio')[0]).toHaveAttribute('aria-checked', 'true');
});

it('queued generation and stale context cannot be confirmed; missing prerequisite shows localized recovery', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => json({ ...snapshot, contextCurrent: false })));
  const view = render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('angle-context');
  expect(screen.getAllByRole('radio').every(r => (r as HTMLButtonElement).disabled)).toBe(true);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  view.unmount();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => json({ ...snapshot, candidates: [], job: { ...snapshot.job, state: 'RUNNING' } })));
  const queued = render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  await screen.findByTestId('angle-context');
  expect(screen.getByTestId('angle-generate')).toBeDisabled();
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  queued.unmount();
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => json({ code: 'CREATIVE_SETUP_NOT_CONFIRMED', message: 'internal diagnostic',
    details: {}, requestId: 'support-1', retryable: false }, 409)));
  render(<CreativeAngleWorkspace projectId="project-1" />, { wrapper: wrapper() });
  expect(await screen.findByRole('alert')).toHaveTextContent('Bước 2');
  expect(screen.getByRole('alert')).toHaveTextContent('Mã hỗ trợ: support-1');
  expect(screen.getByRole('alert')).not.toHaveTextContent('internal diagnostic');
});

it('confirmation conflict is normalized and does not fabricate success', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => json({ code: 'ANGLE_NOT_CONFIRMABLE', message: 'SQL internal',
    requestId: 'req-confirm', details: {}, retryable: false }, 409)));
  const hook = renderHook(() => useConfirmCreativeAngle('project-1'), { wrapper: wrapper() });
  await act(async () => { try { await hook.result.current.mutateAsync('angle-old'); } catch { /* Assert normalized failure below. */ } });
  await waitFor(() => expect(hook.result.current.isError).toBe(true));
  const copy = toUserFacingError(hook.result.current.error, 'confirm-creative-angle');
  expect(copy.message).toContain('bộ đề xuất mới nhất');
  expect(copy.message).not.toContain('SQL');
});

it('Creative Angle error mapper rejects raw provider/parser text and preserves support ID', () => {
  for (const code of ['AI_SCHEMA_INVALID', 'AI_ANGLE_GROUNDING_INVALID', 'NETWORK_ERROR', 'ANGLE_CONTEXT_STALE']) {
    const error = toUserFacingError(new PublicApiError({ code, message: 'Unexpected end of JSON input', requestId: 'req-safe' }), 'generate-creative-angles');
    expect(error.message).not.toContain('JSON');
    expect(error.requestId).toBe('req-safe');
  }
});
